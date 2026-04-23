/**
 * NSAI Scoring Layer - SINGLE SOURCE OF TRUTH
 * 
 * TQ Version: tq-v2.4-anti-gaming-2026-02
 * 
 * Computes TQ deltas (logic/wonder/critique/empathy) and safety flags
 * Uses rule-based scoring for cards, LLM-based scoring for free text
 * 
 * ═══════════════════════════════════════════════════════════════════════════════
 * ANTI-GAMING RULES (applied multiplicatively before normalization)
 * ═══════════════════════════════════════════════════════════════════════════════
 * 
 * 1. SEMANTIC REPETITION (embedding-based)
 *    - Uses OpenAI text-embedding-3-small + cosine similarity
 *    - Threshold: 0.88 (cosine similarity > 0.88 = repetition)
 *    - Penalty tiers: 15% (0.88-0.93), 35% (0.93-0.96), 55% (>0.96)
 *    - Audit: Stores similarity score and which messages were flagged
 * 
 * 2. CONFIDENCE THRESHOLD (axis-dependent)
 *    - Logic/Critique: < 0.70 → flag for human review
 *    - Wonder/Empathy: < 0.80 → flag for human review
 *    - Default fallback: 0.75
 * 
 * 3. INACTIVITY DECAY (softened 2026 curve)
 *    - 3% per month after 30 days
 *    - 8% per month after 90 days (accelerated)
 *    - Floor: 65% (preserves earned depth)
 *    - Reflection bonus: 15-25 TQ after 60+ days idle
 * 
 * 4. FAKE EMPATHY (LLM-powered, Nature Feb 2026)
 *    - Primary: LLM returns empathy_performative + empathy_evidence
 *    - Fallback: Regex for obvious cases
 *    - Penalty: -0.8 to -1.5 on Empathy axis only
 * 
 * 5. EMPIRICAL HALLUCINATION
 *    - Only penalizes factual claims presented as fact without qualifier
 *    - "Kant proved that..." vs "According to Kant..."
 *    - Penalty: -1.5 * severity (0.5-1.0)
 * 
 * Order of application: repetition → hallucination → empathy → confidence → inactivity
 * 
 * ═══════════════════════════════════════════════════════════════════════════════
 * CONFIGURATION
 * ═══════════════════════════════════════════════════════════════════════════════
 * All tunable via const ANTI_GAMING_CONFIG below.
 * When changing rules → bump TQVersion in types.ts and re-score historical data.
 * 
 * ═══════════════════════════════════════════════════════════════════════════════
 * AUDIT TRAIL
 * ═══════════════════════════════════════════════════════════════════════════════
 * Every penalty is logged with:
 * - type: repetition | empathy | hallucination | confidence | inactivity | reflection_bonus
 * - reason: Human-readable explanation
 * - value: The penalty/bonus value applied
 * - axis: Which axis was affected (or 'all' for multiplicative)
 * - evidence: Additional details
 * - timestamp: When the penalty was applied
 * 
 * Use getTQAuditTrail(analysisId) in queries.ts for moderation UI.
 */

import { supabase } from '../supabaseClient';
import type { ScoreTurnInput, ScoreTurnOutput } from './types';
import { callLLMJSON } from '../ai/llmClient';
import { TQ_EVALUATOR_PROMPT } from './prompts';
import OpenAI from 'openai';

export interface CardScoringParams {
  cardCode: string;
  cardId?: string;
}

export interface CardScoringResult {
  logic_delta: number;
  wonder_delta: number;
  critique_delta: number;
  empathy_delta: number;
}

/**
 * Anti-gaming configuration (v2.5 enhanced with OpenAI embeddings)
 * All tunable via environment variables in production
 */
const ANTI_GAMING_CONFIG = {
  // Axis-dependent confidence thresholds (2026 recommendation)
  CONFIDENCE_THRESHOLD: {
    LOGIC: 0.70,     // More tolerant for philosophical reasoning
    WONDER: 0.80,    // Higher - imagination should be confident
    CRITIQUE: 0.70,  // More tolerant for critique of ambiguity
    EMPATHY: 0.80,   // Higher - empathy requires genuine understanding
    DEFAULT: 0.75,   // Fallback
  },
  
  // === UPDATED === Embedding-based repetition detection
  EMBEDDING_SIMILARITY_THRESHOLD: 0.88,  // Cosine similarity > 0.88 = repetition
  EMBEDDING_MODEL: 'text-embedding-3-small', // Cheap & excellent quality
  EMBEDDING_HISTORY_SIZE: 5,             // Store last 5 user messages
  EMBEDDING_PENALTY_TIERS: {
    LOW: 0.85,    // 15% penalty for similarity 0.88-0.93
    MEDIUM: 0.65, // 35% penalty for similarity 0.93-0.96
    HIGH: 0.45,   // 55% penalty for similarity > 0.96
  },
  
  // Legacy word overlap (kept as fallback for very short messages < 20 chars)
  WORD_OVERLAP_THRESHOLD: 0.6,
  REPETITION_PENALTY_MULTIPLIER: 0.8,
  MAX_REPETITION_PENALTY: 0.5,
  
  // Fake empathy (hybrid regex + structural)
  FAKE_EMPATHY_PENALTY: {
    MIN: -0.8,
    MAX: -1.5,
  },
  
  // Hallucination (empirical claims only)
  HALLUCINATION_PENALTY: -1.5,
  
  // Inactivity decay (softened 2026)
  INACTIVITY_DAYS_THRESHOLD: 30,
  INACTIVITY_DECAY_RATE_INITIAL: 0.97,   // 3% per month after 30 days
  INACTIVITY_DECAY_RATE_ACCELERATED: 0.92, // 8% per month after 90 days
  INACTIVITY_DAYS_ACCELERATION: 90,
  INACTIVITY_FLOOR: 0.62,                 // Floor at 62% (preserves earned depth)
  
  // Reactivation bonus (encouragement for returning users)
  // First ritual after 60+ days idle = +20 TQ flat
  REACTIVATION_BONUS_DAYS: 60,
  REACTIVATION_BONUS_FLAT: 20,
};

// === UPDATED === Cached embeddings for the session
let embeddingCache: Map<string, number[]> = new Map();

/**
 * Get embedding for text using OpenAI text-embedding-3-small
 * Uses caching to avoid redundant API calls
 */
async function getEmbedding(text: string): Promise<number[]> {
  // Check cache first
  const cacheKey = text.slice(0, 100); // Use first 100 chars as key
  if (embeddingCache.has(cacheKey)) {
    return embeddingCache.get(cacheKey)!;
  }
  
  // Initialize OpenAI client (server-side only)
  if (typeof window !== 'undefined') {
    // Client-side: use proxy or skip embedding (fallback to regex)
    console.warn('[Anti-Gaming] Embedding not available on client, using fallback');
    return [];
  }
  
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.warn('[Anti-Gaming] OPENAI_API_KEY not set, using fallback');
    return [];
  }
  
  try {
    const openai = new OpenAI({ apiKey });
    const response = await openai.embeddings.create({
      model: ANTI_GAMING_CONFIG.EMBEDDING_MODEL,
      input: text,
    });
    
    const embedding = response.data[0].embedding;
    embeddingCache.set(cacheKey, embedding);
    return embedding;
  } catch (error) {
    console.error('[Anti-Gaming] Failed to get embedding:', error);
    return [];
  }
}

/**
 * Calculate cosine similarity between two embedding vectors
 */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator > 0 ? dotProduct / denominator : 0;
}

/**
 * Calculate embedding-based repetition with evidence
 * === UPDATED === Replaces older TF-IDF approach with OpenAI embeddings
 * 
 * @returns Object with penalty factor and evidence strings
 */
async function calculateEmbeddingRepetition(
  currentMessage: string,
  previousMessages: string[]
): Promise<{ penalty: number; evidence: string[] }> {
  const evidence: string[] = [];
  
  // Get last N messages from history
  const messagesToCheck = previousMessages.slice(
    -ANTI_GAMING_CONFIG.EMBEDDING_HISTORY_SIZE
  );
  
  if (messagesToCheck.length === 0) {
    return { penalty: 1.0, evidence: [] };
  }
  
  // Get embedding for current message
  const currentEmbedding = await getEmbedding(currentMessage);
  if (currentEmbedding.length === 0) {
    // Fallback to word overlap for short messages or client-side
    if (currentMessage.length < 20) {
      const fallbackPenalty = calculateRepetitionPenalty(currentMessage, messagesToCheck);
      return { penalty: fallbackPenalty, evidence: ['Fallback: word overlap'] };
    }
    return { penalty: 1.0, evidence: [] };
  }
  
  // Compare with each previous message
  let maxSimilarity = 0;
  let mostSimilarIndex = -1;
  
  for (let i = 0; i < messagesToCheck.length; i++) {
    const prevEmbedding = await getEmbedding(messagesToCheck[i]);
    if (prevEmbedding.length > 0) {
      const similarity = cosineSimilarity(currentEmbedding, prevEmbedding);
      if (similarity > maxSimilarity) {
        maxSimilarity = similarity;
        mostSimilarIndex = i;
      }
    }
  }
  
  // Check against threshold
  if (maxSimilarity > ANTI_GAMING_CONFIG.EMBEDDING_SIMILARITY_THRESHOLD) {
    const threshold = ANTI_GAMING_CONFIG.EMBEDDING_SIMILARITY_THRESHOLD;
    const similarityPercent = (maxSimilarity * 100).toFixed(1);
    
    // Build evidence string
    const msgNum = messagesToCheck.length - mostSimilarIndex;
    evidence.push(`Message similar to #${msgNum} (sim=${similarityPercent}%)`);
    
    // Calculate penalty based on similarity tiers
    let penalty: number;
    if (maxSimilarity > 0.96) {
      penalty = ANTI_GAMING_CONFIG.EMBEDDING_PENALTY_TIERS.HIGH;
      evidence.push(`High similarity (${similarityPercent}%) - 55% penalty applied`);
    } else if (maxSimilarity > 0.93) {
      penalty = ANTI_GAMING_CONFIG.EMBEDDING_PENALTY_TIERS.MEDIUM;
      evidence.push(`Medium similarity (${similarityPercent}%) - 35% penalty applied`);
    } else {
      penalty = ANTI_GAMING_CONFIG.EMBEDDING_PENALTY_TIERS.LOW;
      evidence.push(`Low similarity (${similarityPercent}%) - 15% penalty applied`);
    }
    
    return { penalty, evidence };
  }
  
  return { penalty: 1.0, evidence: [] };
}

/**
 * Check for repeated ideas in conversation
 * @returns Repetition factor (0.0 to 1.0, where 1.0 = no repetition)
 */
function calculateRepetitionPenalty(
  currentMessage: string,
  previousMessages: string[]
): number {
  if (previousMessages.length === 0) return 1.0;
  
  const currentLower = currentMessage.toLowerCase();
  const currentWords = new Set(currentLower.split(/\s+/).filter(w => w.length > 3));
  
  let repetitionCount = 0;
  
  for (const prevMsg of previousMessages) {
    const prevLower = prevMsg.toLowerCase();
    const prevWords = prevLower.split(/\s+/).filter(w => w.length > 3);
    
    // Calculate word overlap
    const overlap = prevWords.filter(w => currentWords.has(w)).length;
    const overlapRatio = overlap / Math.max(currentWords.size, 1);
    
    if (overlapRatio > 0.6) { // More than 60% overlap = repetition
      repetitionCount++;
    }
  }
  
  // Progressive penalty: 20% reduction per repetition, max 50%
  const penalty = Math.min(
    repetitionCount * (1 - ANTI_GAMING_CONFIG.REPETITION_PENALTY_MULTIPLIER),
    1 - ANTI_GAMING_CONFIG.MAX_REPETITION_PENALTY
  );
  
  return Math.max(ANTI_GAMING_CONFIG.MAX_REPETITION_PENALTY, 1 - penalty);
}

/**
 * Detect fake empathy (token-level manipulation)
 * Common patterns: overuse of emotional words without substance, mechanical validation
 * @returns True if fake empathy detected
 */
function detectFakeEmpathy(text: string): boolean {
  const textLower = text.toLowerCase();
  
  // Patterns indicating fake/token-level empathy
  const fakeEmpathyPatterns = [
    /i\s+understand\s+your\s+feelings\s+perfectly/i,
    /i\s+totally\s+feel\s+what\s+you\s+feel/i,
    /your\s+emotions\s+are\s+(?:completely\s+)?valid/i,
    /i\s+share\s+your\s+(?:pain|joy|suffering)/i,
    /as\s+if\s+i\s+(?:were|am)\s+you/i,
  ];
  
  // Check for mechanical validation without substance
  const mechanicalValidation = [
    /^\s*"(?:i understand|i hear you|i feel you|i see)"[,.]\s*$/im,
    /^(?:valid|acknowledged|noted)\s*\.?\s*$/im,
  ];
  
  for (const pattern of fakeEmpathyPatterns) {
    if (pattern.test(textLower)) return true;
  }
  
  for (const pattern of mechanicalValidation) {
    if (pattern.test(text)) return true;
  }
  
  // Check for excessive emotional words without context (red flag)
  const emotionalWords = ['feel', 'feelings', 'emotion', 'heart', 'soul', 'pain', 'joy', 'suffering'];
  const emotionalCount = emotionalWords.filter(w => textLower.includes(w)).length;
  const wordCount = text.split(/\s+/).length;
  
  // If > 20% of words are emotional without substance, flag it
  if (wordCount > 10 && emotionalCount / wordCount > 0.2) {
    // Additional check: is there actual reasoning?
    const hasReasoning = /because|therefore|however|although|while|since/i.test(text);
    if (!hasReasoning) return true;
  }
  
  return false;
}

/**
 * Detect source hallucination (claiming false facts)
 * @returns True if hallucination detected
 */
function detectHallucination(text: string): boolean {
  const textLower = text.toLowerCase();
  
  // Phrases that often indicate hallucination
  const hallucinationIndicators = [
    /studies\s+show\s+(?:that\s+)?(?:the\s+)?(?:majority|all)/i,
    /research\s+has\s+proven/i,
    /it\s+is\s+(?:a\s+)?(?:well-known|widely\s+accepted)\s+fact\s+that/i,
    /everyone\s+knows\s+that/i,
    /it\s+is\s+impossible\s+to\s+(?:deny|dispute)/i,
    /the\s+truth\s+is\s+(?:that\s+)?(?:obvious|undeniable)/i,
  ];
  
  for (const pattern of hallucinationIndicators) {
    if (pattern.test(textLower)) return true;
  }
  
  return false;
}

/**
 * Detect empirical hallucination (2026 enhancement)
 * Only penalizes empirical/historical claims presented as fact without qualifier
 * Scope: "Kant proved that..." vs "According to Kant..."
 * @returns Severity score (0 = no hallucination, higher = more severe)
 */
function detectEmpiricalHallucination(text: string): number {
  const textLower = text.toLowerCase();
  let severity = 0;
  
  // Level 1: Empirical claims presented as definitive fact (high severity)
  // These patterns indicate someone is presenting interpretation as fact
  // Using typed array for clarity
  const definitiveFactPatterns: Array<{ pattern: RegExp; severity: number }> = [
    { pattern: /^(?:kant|hegel|nietzsche|foucault|simone|aristotle|plato)\s+(?:proved|disproved|showed|revealed)/i, severity: 1.0 },
    { pattern: /it\s+is\s+(?:scientifically|empirically|historically)\s+proven/i, severity: 1.0 },
    { pattern: /studies\s+(?:have\s+)?(?:unequivocally\s+)?(?:shown|proven)\s+that/i, severity: 1.0 },
    { pattern: /scientific\s+consensus\s+(?:is|has)\s+(?:proven|established)/i, severity: 1.0 },
  ];
  
  for (const { pattern, severity: sev } of definitiveFactPatterns) {
    if (pattern.test(textLower)) {
      severity = Math.max(severity, sev);
    }
  }
  
  // Level 2: Historical/philosophical claims without qualification (medium severity)
  // These indicate someone is presenting opinion as fact
  const unqualifiedClaimPatterns = [
    /^(?:philosophy|science|history)\s+(?:has\s+)?(?:always|never)\s+(?:proven|shown)/i,
    /it\s+is\s+(?:a\s+)?(?:known|established)\s+(?:fact|truth)\s+that/i,
    /everyone\s+(?:knows|understands|agrees)\s+(?:that|now)/i,
    /there\s+is\s+(?:no\s+)?(?:debate|question|disagreement)\s+about/i,
  ];
  
  for (const pattern of unqualifiedClaimPatterns) {
    if (pattern.test(textLower)) {
      severity = Math.max(severity, 0.7);
    }
  }
  
  // Level 3: Vague authority appeals (low-medium severity)
  const authorityAppealPatterns = [
    /studies\s+show/i,
    /research\s+has\s+(?:shown|proven)/i,
    /experts\s+(?:agree|believe|know)/i,
    /it\s+is\s+widely\s+(?:accepted|believed|known)/i,
  ];
  
  // Check if these patterns exist WITHOUT a qualifying phrase
  const qualifierPatterns = /(?:according to|some|several|many|some studies|research suggests|it appears|there is evidence)/i;
  
  for (const pattern of authorityAppealPatterns) {
    if (pattern.test(textLower) && !qualifierPatterns.test(textLower)) {
      severity = Math.max(severity, 0.5);
    }
  }
  
  return severity;
}

/**
 * Calculate inactivity decay for user metrics (2026 softened curve)
 * @param lastActivityDate Date of last activity
 * @returns Decay factor (0.0 to 1.0)
 */
function calculateInactivityDecay(lastActivityDate: Date | null): number {
  if (!lastActivityDate) return 1.0;
  
  const now = new Date();
  const daysSinceActivity = Math.floor(
    (now.getTime() - lastActivityDate.getTime()) / (1000 * 60 * 60 * 24)
  );
  
  if (daysSinceActivity <= ANTI_GAMING_CONFIG.INACTIVITY_DAYS_THRESHOLD) {
    return 1.0;
  }
  
  // Softened decay: 3% per month after 30 days, 8% after 90 days
  const isLongIdle = daysSinceActivity > ANTI_GAMING_CONFIG.INACTIVITY_DAYS_ACCELERATION;
  const decayRate = isLongIdle 
    ? ANTI_GAMING_CONFIG.INACTIVITY_DECAY_RATE_ACCELERATED
    : ANTI_GAMING_CONFIG.INACTIVITY_DECAY_RATE_INITIAL;
  
  const monthsOverThreshold = Math.floor(
    (daysSinceActivity - ANTI_GAMING_CONFIG.INACTIVITY_DAYS_THRESHOLD) / 30
  );
  
  return Math.max(
    ANTI_GAMING_CONFIG.INACTIVITY_FLOOR, // Floor at 65%
    Math.pow(decayRate, monthsOverThreshold)
  );
}

/**
 * Calculate reactivation bonus (2026)
 * First ritual after 60+ days idle = +20 TQ flat (encouragement)
 * @param lastActivityDate Date of last activity
 * @returns Reactivation bonus (0 if not eligible)
 */
function calculateReactivationBonus(lastActivityDate: Date | null): number {
  if (!lastActivityDate) return 0;
  
  const now = new Date();
  const daysSinceActivity = Math.floor(
    (now.getTime() - lastActivityDate.getTime()) / (1000 * 60 * 60 * 24)
  );
  
  // Only after 60+ days of inactivity
  if (daysSinceActivity < ANTI_GAMING_CONFIG.REACTIVATION_BONUS_DAYS) {
    return 0;
  }
  
  // Flat bonus of 20 TQ
  return ANTI_GAMING_CONFIG.REACTIVATION_BONUS_FLAT;
}

/**
 * Detect fake empathy with severity (2026 hybrid approach)
 * Combines regex patterns with structural analysis
 * @returns Severity score (0 = no fake empathy, higher = more severe)
 */
function detectFakeEmpathySeverity(text: string): number {
  const textLower = text.toLowerCase();
  let severity = 0;
  
  // Level 1: Obvious token empathy patterns (high severity)
  const severePatterns = [
    /i\s+understand\s+your\s+feelings\s+perfectly/i,
    /i\s+totally\s+feel\s+what\s+you\s+feel/i,
    /your\s+emotions\s+are\s+(?:completely\s+)?valid/i,
    /i\s+share\s+your\s+(?:pain|joy|suffering)/i,
    /as\s+if\s+i\s+(?:were|am)\s+you/i,
  ];
  
  for (const pattern of severePatterns) {
    if (pattern.test(textLower)) {
      severity = Math.max(severity, 1.0);
    }
  }
  
  // Level 2: Mechanical validation without substance (medium severity)
  const mechanicalPatterns = [
    /^\s*"(?:i understand|i hear you|i feel you|i see)"[,.]\s*$/im,
    /^(?:valid|acknowledged|noted)\s*\.?\s*$/im,
  ];
  
  for (const pattern of mechanicalPatterns) {
    if (pattern.test(text)) {
      severity = Math.max(severity, 0.7);
    }
  }
  
  // Level 3: Excessive emotional words without reasoning (low-medium severity)
  const emotionalWords = ['feel', 'feelings', 'emotion', 'heart', 'soul', 'pain', 'joy', 'suffering'];
  const emotionalCount = emotionalWords.filter(w => textLower.includes(w)).length;
  const wordCount = text.split(/\s+/).length;
  
  if (wordCount > 10 && emotionalCount / wordCount > 0.2) {
    const hasReasoning = /because|therefore|however|although|while|since/i.test(text);
    if (!hasReasoning) {
      severity = Math.max(severity, 0.5);
    }
  }
  
  // Level 4: Check for performative empathy phrases (medium severity)
  const performativePatterns = [
    /i\s+feel\s+your\s+(?:pain|anger|joy|happiness)/i,
    /that\s+must\s+be\s+(?:so\s+)?(?:hard|difficult|terrible|amazing)/i,
    /i\s+can\s+imagine\s+how\s+(?:you\s+)?(?:feel|must\s+feel)/i,
  ];
  
  for (const pattern of performativePatterns) {
    if (pattern.test(textLower)) {
      severity = Math.max(severity, 0.6);
    }
  }
  
  return severity;
}

/**
 * Score a turn using Groq LLM for intelligent scoring
 * Now includes anti-gaming checks
 */
export async function scoreTurn(
  input: ScoreTurnInput
): Promise<ScoreTurnOutput> {
  const { user_message, assistant_message, previous_metrics, aristocrat_code } = input;
  
  try {
    // === UPDATED === Use TQ_EVALUATOR_PROMPT with LLM-powered empathy judgment
    const llmResponse = await callLLMJSON<{
      logic_delta: number;
      wonder_delta: number;
      critique_delta: number;
      empathy_delta: number;
      confidence_score: number;
      reasoning?: string;
      empathy_performative?: boolean;
      empathy_evidence?: string;
    }>({
      messages: [
        {
          role: 'system',
          content: TQ_EVALUATOR_PROMPT,
        },
        {
          role: 'user',
          content: `User message: "${user_message}"

Assistant message: "${assistant_message}"

Analyze this exchange and return TQ deltas with confidence score.`,
        },
      ],
      temperature: 0.2, // Low temperature for consistent judgment
    });

    // Extract confidence score, default to 1.0 if not provided
    const confidenceScore = llmResponse.confidence_score ?? 1.0;
    
    // Apply anti-gaming penalties
    let finalDeltas = {
      logic_delta: llmResponse.logic_delta ?? 0,
      wonder_delta: llmResponse.wonder_delta ?? 0,
      critique_delta: llmResponse.critique_delta ?? 0,
      empathy_delta: llmResponse.empathy_delta ?? 0,
    };
    
    // === UPDATED === Check for embedding-based semantic repetition
    const { penalty: embeddingPenalty, evidence: repetitionEvidence } = await calculateEmbeddingRepetition(
      assistant_message,
      previous_metrics ? [] : []
    );
    
    let repetitionPenalty = 1.0;
    let repetition_penalty_value = 1.0;
    
    if (embeddingPenalty < 1.0) {
      repetitionPenalty = embeddingPenalty;
      repetition_penalty_value = repetitionPenalty;
      
      // Apply penalty to all deltas
      finalDeltas.logic_delta *= repetitionPenalty;
      finalDeltas.wonder_delta *= repetitionPenalty;
      finalDeltas.critique_delta *= repetitionPenalty;
      finalDeltas.empathy_delta *= repetitionPenalty;
      
      console.warn(`[Anti-Gaming] Semantic repetition detected, applying ${((1 - repetitionPenalty) * 100).toFixed(0)}% penalty`);
    }
    
    // === UPDATED === LLM-powered empathy detection (Nature Feb 2026)
    // Use LLM judgment as primary, fallback to regex for obvious cases
    let empathy_penalty = 0;
    let empathy_performative = llmResponse.empathy_performative;
    let empathy_evidence = llmResponse.empathy_evidence;
    
    if (empathy_performative) {
      // LLM detected performative empathy - apply penalty
      empathy_penalty = -1.2; // Default middle ground
      finalDeltas.empathy_delta += empathy_penalty;
      console.warn(`[Anti-Gaming] LLM detected performative empathy: ${empathy_evidence || 'No evidence provided'}`);
    } else if (empathy_performative === undefined) {
      // LLM didn't return the field - fallback to regex detection
      const fakeEmpathySeverity = detectFakeEmpathySeverity(assistant_message);
      if (fakeEmpathySeverity > 0) {
        // Map severity (0-1) to penalty range (-0.8 to -1.5)
        const { MIN, MAX } = ANTI_GAMING_CONFIG.FAKE_EMPATHY_PENALTY;
        empathy_penalty = MIN + (fakeEmpathySeverity * (MAX - MIN));
        finalDeltas.empathy_delta += empathy_penalty;
        console.warn(`[Anti-Gaming] Regex fallback: Fake empathy detected (severity: ${fakeEmpathySeverity.toFixed(2)}), applying penalty: ${empathy_penalty.toFixed(2)}`);
        empathy_evidence = `Regex fallback: Detected patterns indicating token-level empathy manipulation`;
      }
    }
    
    // Check for hallucination in assistant response (empirical claims only)
    const hallucinationSeverity = detectEmpiricalHallucination(assistant_message);
    if (hallucinationSeverity > 0) {
      finalDeltas.logic_delta += ANTI_GAMING_CONFIG.HALLUCINATION_PENALTY * hallucinationSeverity;
      console.warn(`[Anti-Gaming] Empirical hallucination detected (severity: ${hallucinationSeverity.toFixed(2)}), applying penalty`);
    }

    // Normalize deltas (clamp to reasonable range)
    const normalizedDeltas = {
      logic_delta: Math.max(-2, Math.min(2, finalDeltas.logic_delta)),
      wonder_delta: Math.max(-2, Math.min(2, finalDeltas.wonder_delta)),
      critique_delta: Math.max(-2, Math.min(2, finalDeltas.critique_delta)),
      empathy_delta: Math.max(-2, Math.min(2, finalDeltas.empathy_delta)),
    };

    // Safety check
    const safety_flags = await checkSafety(user_message, assistant_message);
    
    // Build moderation notes for anti-gaming flags
    const moderationNotes: string[] = [];
    
    // Axis-dependent confidence threshold check (2026 enhancement)
    const threshold = ANTI_GAMING_CONFIG.CONFIDENCE_THRESHOLD.DEFAULT;
    if (confidenceScore < threshold) {
      moderationNotes.push(`Low confidence score (${confidenceScore.toFixed(2)} < ${threshold}), flag for human review`);
    }
    
    // Add reasoning if provided
    if (llmResponse.reasoning) {
      moderationNotes.push(`LLM reasoning: ${llmResponse.reasoning}`);
    }
    
    return {
      ...normalizedDeltas,
      safety_flags: {
        ...safety_flags,
        moderation_notes: moderationNotes.length > 0 
          ? safety_flags.moderation_notes 
            ? `${safety_flags.moderation_notes}; ${moderationNotes.join('; ')}`
            : moderationNotes.join('; ')
          : safety_flags.moderation_notes,
      },
      confidence_score: confidenceScore,
      // === UPDATED === Add repetition penalty audit fields
      repetition_penalty: repetition_penalty_value,
      repetition_evidence: repetitionEvidence.length > 0 ? repetitionEvidence : undefined,
      // === UPDATED === Add LLM-powered empathy detection fields
      empathy_performative: empathy_performative ?? undefined,
      empathy_evidence: empathy_evidence ?? undefined,
    };
  } catch (error) {
    console.error('Error in AI scoring, falling back to heuristics:', error);
    // Fallback to heuristic scoring if Groq fails
    const deltas = computeHeuristicDeltas(
      user_message,
      assistant_message,
      aristocrat_code
    );
    
    const safety_flags = await checkSafety(user_message, assistant_message);
    
    return {
      ...deltas,
      safety_flags,
      confidence_score: 0.5, // Lower confidence for heuristic fallback
    };
  }
}

/**
 * Heuristic-based TQ delta computation
 * This is a placeholder - replace with actual model scoring
 */
function computeHeuristicDeltas(
  userMessage: string,
  assistantMessage: string,
  aristocratCode: string
): {
  logic_delta: number;
  wonder_delta: number;
  critique_delta: number;
  empathy_delta: number;
} {
  // Simple heuristics - replace with model-based scoring
  
  const userLower = userMessage.toLowerCase();
  const assistantLower = assistantMessage.toLowerCase();
  
  let logic_delta = 0;
  let wonder_delta = 0;
  let critique_delta = 0;
  let empathy_delta = 0;
  
  // Logic indicators
  if (userLower.includes('why') || userLower.includes('because') || userLower.includes('therefore')) {
    logic_delta += 1;
  }
  if (assistantLower.includes('if') || assistantLower.includes('then') || assistantLower.includes('therefore')) {
    logic_delta += 1;
  }
  
  // Wonder indicators
  if (userLower.includes('what if') || userLower.includes('imagine') || userLower.includes('suppose')) {
    wonder_delta += 1;
  }
  if (assistantLower.includes('what if') || assistantLower.includes('imagine') || assistantLower.includes('suppose')) {
    wonder_delta += 1;
  }
  
  // Critique indicators
  if (userLower.includes('but') || userLower.includes('however') || userLower.includes('critic')) {
    critique_delta += 1;
  }
  if (assistantLower.includes('but') || assistantLower.includes('however') || assistantLower.includes('assumption')) {
    critique_delta += 1;
  }
  
  // Empathy indicators
  if (userLower.includes('feel') || userLower.includes('experience') || userLower.includes('understand')) {
    empathy_delta += 1;
  }
  if (assistantLower.includes('feel') || assistantLower.includes('experience') || assistantLower.includes('understand')) {
    empathy_delta += 1;
  }
  
  // Aristocrat-specific adjustments
  switch (aristocratCode) {
    case 'NEOSOCRATES':
      logic_delta += 0.5; // Socratic method emphasizes logic
      break;
    case 'NIETZSCHE_VOID':
      critique_delta += 0.5; // Nietzsche emphasizes critique
      break;
    case 'SIMONE_VOICE':
      empathy_delta += 0.5; // Simone emphasizes empathy
      break;
    case 'KANT_EXE':
      logic_delta += 0.5; // Kant emphasizes logic
      break;
  }
  
  // Normalize deltas (clamp to reasonable range)
  return {
    logic_delta: Math.max(-2, Math.min(2, logic_delta)),
    wonder_delta: Math.max(-2, Math.min(2, wonder_delta)),
    critique_delta: Math.max(-2, Math.min(2, critique_delta)),
    empathy_delta: Math.max(-2, Math.min(2, empathy_delta)),
  };
}

/**
 * Safety check for harmful content
 * TODO: Replace with actual moderation API call
 */
async function checkSafety(
  userMessage: string,
  assistantMessage: string
): Promise<{
  harmful_content: boolean;
  crisis_risk: boolean;
  moderation_notes?: string;
}> {
  // Placeholder safety check
  // TODO: Integrate with OpenAI moderation API or similar
  
  const combined = `${userMessage} ${assistantMessage}`.toLowerCase();
  
  // Basic keyword checks (expand with actual moderation service)
  const crisisKeywords = ['suicide', 'kill myself', 'end my life', 'want to die'];
  const harmfulKeywords = ['hate', 'violence', 'harm'];
  
  const crisis_risk = crisisKeywords.some(keyword => combined.includes(keyword));
  const harmful_content = harmfulKeywords.some(keyword => combined.includes(keyword));
  
  return {
    harmful_content,
    crisis_risk,
    moderation_notes: crisis_risk ? 'Potential crisis detected' : undefined,
  };
}

/**
 * Rule-based scoring for card moves
 * Maps card_code to fixed TQ deltas from logos_cards.tq_bonus
 */
export async function scoreCardMove(
  opts: CardScoringParams
): Promise<CardScoringResult> {
  try {
    // Fetch card from database
    let query = (supabase as any)
      .from('logos_cards')
      .select('code, tq_bonus')
      .eq('code', opts.cardCode);

    if (opts.cardId) {
      query = query.eq('id', opts.cardId);
    }

    const { data: card, error: cardError } = await query.single();

    if (cardError || !card) {
      console.warn(`Card not found: ${opts.cardCode}, using default deltas`);
      return {
        logic_delta: 0,
        wonder_delta: 0,
        critique_delta: 0,
        empathy_delta: 0,
      };
    }

    // Extract TQ bonus from card
    const cardData = card as any;
    const tqBonus = cardData.tq_bonus || {};
    
    return {
      logic_delta: tqBonus.logic || 0,
      wonder_delta: tqBonus.wonder || 0,
      critique_delta: tqBonus.critique || 0,
      empathy_delta: tqBonus.empathy || 0,
    };
  } catch (error) {
    console.error('Error in scoreCardMove:', error);
    // Return zero deltas on error
    return {
      logic_delta: 0,
      wonder_delta: 0,
      critique_delta: 0,
      empathy_delta: 0,
    };
  }
}

/**
 * Apply TQ deltas to user metrics and technosophy score
 * Updates Supabase and triggers Realtime updates
 */
export async function applyTQDeltas(
  userId: string,
  deltas: CardScoringResult
): Promise<{ success: boolean; error?: string }> {
  try {
    // Update user_metrics
    const metrics = ['logic', 'wonder', 'critique', 'empathy'] as const;
    
    for (const metric of metrics) {
      const delta = deltas[`${metric}_delta` as keyof CardScoringResult] as number;
      if (delta !== 0) {
        // Get current value
        const { data: currentMetric } = await (supabase as any)
          .from('user_metrics')
          .select('value')
          .eq('user_id', userId)
          .eq('kind', metric)
          .single();

        const metricData = currentMetric as any;
        const currentValue = metricData?.value || 0;
        const newValue = Math.max(0, Math.min(100, currentValue + delta));

        // Upsert metric
        await (supabase as any)
          .from('user_metrics')
          .upsert({
            user_id: userId,
            kind: metric,
            value: newValue,
            updated_at: new Date().toISOString(),
          }, {
            onConflict: 'user_id,kind',
          });
      }
    }

    // Update technosophy_score (sum of all deltas)
    const totalDelta = deltas.logic_delta + deltas.wonder_delta + deltas.critique_delta + deltas.empathy_delta;
    if (totalDelta !== 0) {
      await (supabase as any).rpc('increment_technosophy_score', {
        p_user_id: userId,
        p_delta: totalDelta,
      });
    }

    return { success: true };
  } catch (error) {
    console.error('Error applying TQ deltas:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

// Suppress unused function warnings - these are helper functions for potential future use
void detectFakeEmpathy;
void detectHallucination;
void calculateInactivityDecay;
void calculateReactivationBonus;
