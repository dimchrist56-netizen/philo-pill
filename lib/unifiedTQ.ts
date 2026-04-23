/**
 * Unified TQ Scoring System
 * Handles automated scoring, council queue, reviews, and combined score aggregation
 * Works across all content types: debate_games, chat_messages (agent_messages), created_items (decks/arena_threads)
 * 
 * Now uses the Aristocrats Council TQ Engine for unified evaluation
 */

import { supabase } from './supabase/client';
import { evaluateWithCouncil, type FinalTQResult } from './council/browser-stub';
import { isProduction } from './utils/env.js';
import { logger } from './utils/logger';
import { validateTQPayload } from './utils/validation';
import { logAndUpsertTQScore, type ContentType } from '../shared/tq/scoring';

type Axis = "Logic" | "Empathy" | "Wonder" | "Critique";
type Scores = Record<Axis, number>;

export const COUNCIL_CONFIG = {
  alpha0: 0.6,
  minReviewers: 3,
  scale: 500,
  axisWeights: { Logic: 0.4, Critique: 0.3, Empathy: 0.2, Wonder: 0.1 },
  disputeThreshold: 0.25,
  reliabilityBeta: 5.0,
};

// Use the main supabase client - it should have the user session from auth
const supabaseClient = supabase;

// Deprecated _autoScoreContent function removed - use processContentForTQ instead

/**
 * Compute content hash for idempotency using Web Crypto API
 * Compatible with both browser and Node.js environments
 */
async function computeContentHash(
  contentType: string,
  payload: any
): Promise<string> {
  let contentText = '';
  
  if (contentType === 'debate_game') {
    // Hash transcript (all turn content)
    const transcript = payload.transcript || payload.turns || [];
    contentText = transcript
      .map((t: any) => `${t.agentId || t.side || ''}:${t.content || t.text || ''}`)
      .join('|');
  } else if (contentType === 'chat_message') {
    // Hash message content
    contentText = payload.content || payload.text || '';
  } else if (contentType === 'artifact') {
    // Hash prompt + artifact_data
    contentText = `${payload.prompt || ''}|${JSON.stringify(payload.artifact_data || {})}`;
  } else if (contentType === 'created_item') {
    // Hash the created item data
    contentText = JSON.stringify(payload);
  } else if (contentType === 'feed_post') {
    // Hash text content + metadata for feed posts
    contentText = `${payload.text || ''}|${JSON.stringify(payload.metadata || {})}`;
  }
  
  // Use Web Crypto API for SHA-256 hash (works in both browser and Node.js)
  const encoder = new TextEncoder();
  const data = encoder.encode(contentText);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Check if content_hash already evaluated
 */
async function checkExistingEvaluation(
  contentType: string,
  contentId: string,
  contentHash: string,
  _pipelineVersion: string = 'v1'
): Promise<{ exists: boolean; evaluation?: any }> {
  try {
    // NOTE: Using type assertion because tq_evaluations table is not yet in Database type
    // Many columns may not exist in all environments (pipeline_version, confidence, evaluated_at, council_scores, etc.)
    // Use maybeSingle to avoid errors when multiple rows exist
    // Select only columns we know exist in all schema versions to avoid 42703 errors
    const { data, error } = await (supabaseClient as any)
      .from('tq_evaluations')
      .select('id, content_type, content_id, content_hash, logic_total, critique_total, empathy_total, wonder_total, tq_score')
      .eq('content_hash', contentHash)
      .limit(1)
      .maybeSingle();

    if (error) {
      console.warn('[checkExistingEvaluation] Query error (non-fatal):', error.message);
      return { exists: false };
    }
  
    if (data) {
      // Update content table with best evaluation
      const tableMap: Record<string, string> = {
        debate_game: "debate_games",
        chat_message: "agent_messages",
        created_item: "decks",
        artifact: "artifacts",
        feed_post: "feed_posts",
      };
      const tableName = tableMap[contentType] || "debate_games";
      
      // Build update payload with only fields that have values
      const updatePayload: Record<string, any> = {
        logic_total: data.logic_total,
        critique_total: data.critique_total,
        empathy_total: data.empathy_total,
        wonder_total: data.wonder_total,
        tq_score: data.tq_score,
        council_reviewed: true,
        content_hash: contentHash,
      };
      
      // Only add optional fields if they exist in the result
      if (data.council_scores !== undefined) {
        updatePayload.council_scores = data.council_scores;
      }
      if (data.combined_scores !== undefined) {
        updatePayload.combined_scores = data.combined_scores;
      }
      if (data.combined_tq !== undefined) {
        updatePayload.combined_tq = data.combined_tq;
      }
      
      try {
        await (supabaseClient as any).from(tableName as any).update(updatePayload).eq('id', contentId);
      } catch (updateError) {
        console.warn('[checkExistingEvaluation] Failed to update content table (non-fatal):', updateError);
      }
      
      return { exists: true, evaluation: data };
    }
    
    return { exists: false };
  } catch (unexpectedError) {
    console.warn('[checkExistingEvaluation] Unexpected error (non-fatal):', unexpectedError);
    return { exists: false };
  }
}


/**
 * Enqueue content for Council review
 * Uses upsert to avoid 409 conflict errors when item already exists
 */
export async function enqueueForCouncil(
  contentType: string,
  contentId: string,
  summary: any,
  autoScores: Scores
) {
  try {
    // Use upsert to insert or update in a single operation
    // This avoids 409 conflict errors when the item already exists
    // onConflict targets the unique constraint: (content_type, content_id)
    const { data, error } = await (supabaseClient
      .from("council_queue") as any)
      .upsert(
        {
          content_type: contentType,
          content_id: contentId,
          summary,
          auto_scores: autoScores,
          state: "pending",
        },
        {
          onConflict: 'content_type,content_id',
          ignoreDuplicates: false, // Update on conflict instead of ignoring
        }
      )
      .select()
      .single();

    if (error) {
      // Log but don't throw (queue errors are non-fatal)
      console.warn(`[enqueueForCouncil] Failed to upsert (non-fatal):`, {
        error,
        code: error.code,
        message: error.message,
        contentType,
        contentId,
      });
      return null;
    }

    if (!isProduction()) {
      console.log(`[enqueueForCouncil] Successfully upserted queue item for ${contentType}:${contentId}`);
    }

    return data;
  } catch (err) {
    // Catch any unexpected errors
    console.warn(`[enqueueForCouncil] Unexpected error (non-fatal):`, err);
    return null;
  }
}

/**
 * Process completed content using the Aristocrats Council TQ Engine
 * This is the unified evaluation system for all modes (Chat, Duels, Create)
 */
export async function processContentForTQ(
  contentType: string,
  contentId: string,
  payload: any,
  providedSummary?: string
) {
  const startTime = Date.now();
  logger.info('tq', 'Starting TQ processing', { contentType, contentId });
  
  try {
    // 0. Validate payload structure
    const validation = validateTQPayload(
      contentType as 'debate_game' | 'chat_message' | 'created_item' | 'artifact',
      payload
    );
    
    if (!validation.valid) {
      logger.error('tq', 'Payload validation failed', {
        contentType,
        contentId,
        error: validation.error,
      });
      throw new Error(`Invalid payload for ${contentType}: ${validation.error}`);
    }
    
    // Use validated payload (may have defaults applied)
    const validatedPayload = validation.validatedPayload || payload;
    
    // 1. Compute content hash for idempotency
    const contentHash = await computeContentHash(contentType, validatedPayload);
    const pipelineVersion = 'v1'; // Increment when pipeline changes
    const idempotencyKey = `${contentType}:${contentId}:${contentHash}:${pipelineVersion}`;
    
    logger.debug('tq', 'Computed content hash', { contentType, contentId, contentHash });
    
    // 2. Check if already evaluated (idempotency check)
    const existing = await checkExistingEvaluation(contentType, contentId, contentHash, pipelineVersion);
    if (existing.exists) {
      logger.info('tq', 'Using cached evaluation (idempotency)', {
        contentType,
        contentId,
        contentHash,
        evaluationId: existing.evaluation?.id,
      });
      return {
        queueRow: null,
        autoScores: existing.evaluation?.combined_scores || {
          Logic: existing.evaluation?.logic_total || 25,
          Critique: existing.evaluation?.critique_total || 25,
          Empathy: existing.evaluation?.empathy_total || 25,
          Wonder: existing.evaluation?.wonder_total || 25,
        },
        summary: { text: 'Cached evaluation' },
        councilResult: existing.evaluation as any,
      };
    }
    
    // Calculate turn count for length correction
    let turnCount: number | undefined;
    if (contentType === "debate_game") {
      // Handle different payload formats (use validated payload)
      const transcript = validatedPayload.transcript;
      const turns = validatedPayload.turns || validatedPayload.history || [];
      
      if (transcript && Array.isArray(transcript)) {
        turnCount = transcript.length;
      } else if (turns && Array.isArray(turns)) {
        turnCount = turns.length;
      } else {
        turnCount = 0;
      }
    } else if (contentType === "chat_message") {
      // For chat, count as 1 interaction
      turnCount = 1;
    } else if (contentType === "artifact") {
      // For artifacts, count as 1
      turnCount = 1;
    } else {
      // For created items, count as 1
      turnCount = 1;
    }

    // 3. Evaluate with Council using provided summary (if available)
    // If summary is provided, Council will use it instead of generating a new one
    logger.debug('tq', 'Calling evaluateWithCouncil', {
      contentType,
      contentId,
      hasProvidedSummary: !!providedSummary,
      providedSummaryLength: providedSummary?.length || 0,
      turnCount,
    });
    
    const councilResult: FinalTQResult = await evaluateWithCouncil(
      contentType as 'debate_game' | 'chat_message' | 'created_item' | 'artifact',
      validatedPayload,
      turnCount,
      providedSummary // Pass the summary so Council can review it
    );
    
    logger.info('tq', 'Council evaluation complete', {
      contentType,
      contentId,
      logic_total: councilResult.logic_total,
      critique_total: councilResult.critique_total,
      empathy_total: councilResult.empathy_total,
      wonder_total: councilResult.wonder_total,
      tq_score: councilResult.tq_score,
      duration: Date.now() - startTime,
    });
    
    // Validate Council results before saving (extracted to avoid duplication)
    const validateCouncilResults = (result: FinalTQResult): FinalTQResult => {
      if (result.logic_total === 0 && result.critique_total === 0 && 
          result.empathy_total === 0 && result.wonder_total === 0) {
        console.warn(`[processContentForTQ] Council returned all zeros! This might indicate an error.`, {
          councilResult: result,
          hasProvidedSummary: !!providedSummary,
          providedSummaryLength: providedSummary?.length || 0,
        });
        // Don't save zeros - use defaults instead
        return {
          ...result,
          logic_total: 25,
          critique_total: 25,
          empathy_total: 25,
          wonder_total: 25,
          tq_score: 25,
        };
      }
      return result;
    };

    const validatedCouncilResult = validateCouncilResults(councilResult);

    // 4. Map content types to table names
    const tableMap: Record<string, string> = {
      debate_game: "debate_games",
      chat_message: "agent_messages",
      created_item: "decks", // Default to decks, but could be arena_threads
      artifact: "artifacts",
    };

    const tableName = tableMap[contentType] || "debate_games";
    const idColumn = "id";
    
    // 3.5. Check existing scores before update (guard against overwriting higher scores - A4)
    // NOTE: Using type assertion because content_hash column may not be in Database type yet
    // TODO: Regenerate Database types after migration 11_add_content_hash.sql is applied
    const { data: existingRow } = await (supabaseClient as any)
      .from(tableName)
      .select('combined_tq, logic_total, council_reviewed, content_hash')
      .eq(idColumn, contentId)
      .maybeSingle();
    
    const existingTQ = existingRow?.combined_tq || 0;
    const newTQ = validatedCouncilResult.tq_score;
    const shouldUpdate = !existingRow || 
      existingRow.combined_tq === null || 
      existingRow.combined_tq === 0 ||
      newTQ > existingTQ ||
      !existingRow.council_reviewed; // Always update if not reviewed yet
    
    if (!shouldUpdate && existingRow?.council_reviewed) {
      logger.warn('tq', 'Skipping update - existing score is higher or equal', {
        contentType,
        contentId,
        existingTQ,
        newTQ,
        council_reviewed: existingRow?.council_reviewed,
      });
      // Still return success, but don't update
      return {
        queueRow: null,
        autoScores: {
          Logic: existingRow?.logic_total || validatedCouncilResult.logic_total,
          Critique: validatedCouncilResult.critique_total,
          Empathy: validatedCouncilResult.empathy_total,
          Wonder: validatedCouncilResult.wonder_total,
        },
        summary: { text: 'Evaluation skipped - higher score exists' },
        councilResult: validatedCouncilResult,
      };
    }

    // 3. Store Council scores as council_scores (for transparency)
    const councilScoresForStorage = {
      Logician: validatedCouncilResult.councilScores.Logician,
      Skeptic: validatedCouncilResult.councilScores.Skeptic,
      Dreamer: validatedCouncilResult.councilScores.Dreamer,
      Empath: validatedCouncilResult.councilScores.Empath,
    };

    // 4. Store final category scores as combined_scores (percentages 0-100)
    const combinedScoresForStorage: Scores = {
      Logic: validatedCouncilResult.logic_total,
      Critique: validatedCouncilResult.critique_total,
      Empathy: validatedCouncilResult.empathy_total,
      Wonder: validatedCouncilResult.wonder_total,
    };

    // 5. Display TQ is already in percentage (0-100), round for display
    const displayTQ = Math.round(validatedCouncilResult.tq_score);

    // 6. Dual-write evaluation to both tq_evaluations (log) and content_scores (canonical)
    try {
      // Map content type to canonical ContentType enum
      const canonicalContentType: ContentType = contentType === 'chat_message' ? 'agent_message' :
                                                 contentType === 'created_item' ? 'deck' :
                                                 contentType as ContentType;

      await logAndUpsertTQScore(supabaseClient, {
        contentType: canonicalContentType,
        contentId,
        contentHash,
        axisScores: {
          logic_total: validatedCouncilResult.logic_total,
          critique_total: validatedCouncilResult.critique_total,
          empathy_total: validatedCouncilResult.empathy_total,
          wonder_total: validatedCouncilResult.wonder_total,
        },
        tqScore: validatedCouncilResult.tq_score,
        councilScores: validatedCouncilResult.councilScores,
        combinedScores: combinedScoresForStorage,
        combinedTQ: displayTQ,
        confidence: 1.0, // TODO: Calculate from council agreement
        evaluationMethod: 'council', // Council evaluation
        pipelineVersion,
      });
      logger.debug('tq', 'Dual-wrote TQ evaluation', { contentType: canonicalContentType, contentId, idempotencyKey });
    } catch (storeError) {
      logger.warn('tq', 'Failed to dual-write TQ evaluation (non-fatal)', {
        contentType,
        contentId,
        error: storeError instanceof Error ? storeError.message : 'Unknown error',
      });
    }

    // 7. Persist to database
    // IMPORTANT: Only write Council Evaluation TQ fields - DO NOT overwrite Turn Sum TQ fields
    // Turn Sum TQ (tq_logic_score, tq_wonder_score, etc.) should ONLY be set by the database trigger
    // during active games. Council Evaluation TQ is a separate system with different fields.
    // NOTE: Using type assertion because content_hash and tq_pipeline_version columns may not be in Database type yet
    // pipeline_version column may not exist in tq_evaluations table in all environments
    const { error: updateError, data: updateData } = await (supabaseClient as any)
      .from(tableName)
      .update({
        // Council evaluation results (percentages 0-100)
        // These are SEPARATE from Turn Sum TQ fields
        council_scores: councilScoresForStorage,
        combined_scores: combinedScoresForStorage,
        combined_tq: displayTQ,
        council_reviewed: true,
        logic_total: validatedCouncilResult.logic_total,
        critique_total: validatedCouncilResult.critique_total,
        empathy_total: validatedCouncilResult.empathy_total,
        wonder_total: validatedCouncilResult.wonder_total,
        tq_score: validatedCouncilResult.tq_score, // Percentage 0-100
        content_hash: contentHash,
        // NOTE: We do NOT write to tq_logic_score, tq_wonder_score, etc.
        // Those fields are for Turn Sum TQ (from trigger) and should remain separate
      })
      .eq(idColumn, contentId)
      .select();
    
    const rowsUpdated = updateData?.length || 0;
    if (!updateError && rowsUpdated > 0) {
      logger.info('tq', `Updated ${rowsUpdated} row(s) in ${tableName}`, {
        contentType,
        contentId,
        logic_total: validatedCouncilResult.logic_total,
        critique_total: validatedCouncilResult.critique_total,
        empathy_total: validatedCouncilResult.empathy_total,
        wonder_total: validatedCouncilResult.wonder_total,
        tq_score: validatedCouncilResult.tq_score,
        duration: Date.now() - startTime,
      });
    } else if (!updateError && rowsUpdated === 0) {
      logger.warn('tq', 'UPDATE succeeded but 0 rows affected (RLS might be blocking)', {
        tableName,
        contentType,
        contentId,
        updateData,
      });
    } else if (updateError) {
      logger.error('tq', `Failed to update ${tableName}`, {
        contentType,
        contentId,
        error: updateError.message || 'Unknown error',
        updateDetails: {
          logic_total: validatedCouncilResult.logic_total,
          critique_total: validatedCouncilResult.critique_total,
          empathy_total: validatedCouncilResult.empathy_total,
          wonder_total: validatedCouncilResult.wonder_total,
          tq_score: validatedCouncilResult.tq_score,
        },
      });
    }

    if (updateError) {
      // Try to persist default scores instead of throwing
      // This prevents TQ from being reset to 0 when update fails
      const defaultScores = { Logic: 25, Critique: 25, Empathy: 25, Wonder: 25 };
      const defaultTQ = 25;
      
      const { error: fallbackError } = await (supabaseClient
        .from(tableName as any) as any)
        .update({
          // NEW fields
          combined_scores: defaultScores,
          combined_tq: defaultTQ,
          logic_total: 25,
          critique_total: 25,
          empathy_total: 25,
          wonder_total: 25,
          tq_score: 25,
          council_reviewed: true,
          // Note: has_unified_tq column doesn't exist, removed
          // OLD fields for backwards compatibility
          tq_logic_score: 1, // 25/25 = 1
          tq_wonder_score: 1,
          tq_critique_score: 1,
          tq_empathy_score: 1,
          tq_total_score: 4,
          tq_results: { logic: 1, wonder: 1, critique: 1, empathy: 1 },
        })
        .eq(idColumn, contentId);
      
      if (fallbackError) {
        console.error(`[processContentForTQ] Failed to persist default scores:`, fallbackError);
      }
      
      // Don't throw - return defaults so the flow continues
      return {
        queueRow: null,
        autoScores: defaultScores,
        summary: { text: 'TQ update failed, using default scores' },
        councilResult: null,
      };
    }

    // 7. Also enqueue for potential human review (optional, for future enhancement)
    // Store summary for queue (use NSAI summary if available)
    const summary = {
      text: payload.summary || `Content evaluated by Council`,
      councilResult: {
        logic_total: validatedCouncilResult.logic_total,
        critique_total: validatedCouncilResult.critique_total,
        empathy_total: validatedCouncilResult.empathy_total,
        wonder_total: validatedCouncilResult.wonder_total,
        tq_score: validatedCouncilResult.tq_score,
      },
    };

    const autoScores: Scores = {
      Logic: validatedCouncilResult.logic_total,
      Critique: validatedCouncilResult.critique_total,
      Empathy: validatedCouncilResult.empathy_total,
      Wonder: validatedCouncilResult.wonder_total,
    };

    // 7. Also enqueue for potential human review (optional, for future enhancement)
    try {
      await enqueueForCouncil(contentType, contentId, summary, autoScores);
    } catch (queueError) {
      // Queue error is non-fatal - Council evaluation is complete
      logger.warn('tq', 'Failed to enqueue (non-fatal)', {
        contentType,
        contentId,
        error: queueError instanceof Error ? queueError.message : 'Unknown error',
      });
    }

    logger.info('tq', 'TQ processing complete', {
      contentType,
      contentId,
      duration: Date.now() - startTime,
    });

    return {
      queueRow: null, // Not using queue for Council system
      autoScores,
      summary,
      councilResult: validatedCouncilResult,
    };
  } catch (error) {
    logger.error('tq', 'TQ processing failed', {
      contentType,
      contentId,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      hasProvidedSummary: !!providedSummary,
      providedSummaryLength: providedSummary?.length || 0,
      payloadKeys: Object.keys(payload || {}),
      duration: Date.now() - startTime,
    });
    
    // Try to save default scores to database so TQ doesn't show as 0
    try {
      const tableMap: Record<string, string> = {
        debate_game: "debate_games",
        chat_message: "agent_messages",
        created_item: "decks",
        artifact: "artifacts",
      };
      const tableName = tableMap[contentType] || "debate_games";
      const defaultScores = { Logic: 25, Critique: 25, Empathy: 25, Wonder: 25 };
      const defaultTQ = 25;
      
      await (supabaseClient.from(tableName as any) as any)
        .update({
          combined_scores: defaultScores,
          combined_tq: defaultTQ,
          logic_total: 25,
          critique_total: 25,
          empathy_total: 25,
          wonder_total: 25,
          tq_score: 25,
          council_reviewed: true,
          // Note: has_unified_tq column doesn't exist, removed
          tq_logic_score: 1,
          tq_wonder_score: 1,
          tq_critique_score: 1,
          tq_empathy_score: 1,
          tq_total_score: 4,
          tq_results: { logic: 1, wonder: 1, critique: 1, empathy: 1 },
        })
        .eq('id', contentId);
      
      console.log(`[processContentForTQ] Saved default TQ scores due to error`);
    } catch (saveError) {
      console.error(`[processContentForTQ] Failed to save default scores:`, saveError);
    }
    
    // Don't throw - return partial results to prevent TQ from being reset to 0
    // The game already has summary, so we don't want to break the flow
    return {
      queueRow: null,
      autoScores: { Logic: 25, Critique: 25, Empathy: 25, Wonder: 25 },
      summary: { text: 'TQ evaluation encountered an error, using default scores' },
      councilResult: null,
    };
  }
}

/**
 * Aggregate council reviews for a queue item and persist combined scores to the content table
 */
export async function aggregateCouncilForQueue(queueId: string) {
  // Load queue
  const { data: queue, error: queueError } = await (supabaseClient
    .from("council_queue") as any)
    .select("*")
    .eq("id", queueId)
    .single();

  if (queueError || !queue) {
    throw new Error("Queue not found");
  }

  // Load reviews
  const { data: reviews, error: reviewsError } = await (supabaseClient
    .from("council_reviews") as any)
    .select("*")
    .eq("queue_id", queueId);

  if (reviewsError) {
    throw reviewsError;
  }

  if (!reviews || reviews.length === 0) {
    return null;
  }

  // Load reviewer reliabilities
  const reviewerIds = reviews.map((r: any) => r.reviewer_id).filter(Boolean);
  const { data: reli } = await (supabaseClient
    .from("reviewer_metrics") as any)
    .select("*")
    .in("reviewer_id", reviewerIds);

  const reliMap: Record<string, number> = {};
  (reli || []).forEach((r: any) => {
    reliMap[r.reviewer_id] = r.reliability ?? 1;
  });

  // Compute weighted council aggregation
  const axes: Axis[] = ["Logic", "Empathy", "Wonder", "Critique"];
  const weightsArr = reviews.map((r: any) => reliMap[r.reviewer_id] ?? 1);
  const totalWeight = weightsArr.reduce((a: number, b: number) => a + b, 0) || 1;

  const councilAgg: any = {};
  axes.forEach((ax) => {
    councilAgg[ax] =
      reviews.reduce(
        (s: any, r: any, idx: number) =>
          s + ((r.scores?.[ax] ?? 0) * weightsArr[idx]),
        0
      ) / totalWeight;
    councilAgg[ax] = Math.max(0, Math.min(1, councilAgg[ax]));
  });

  // Agreement g (1 - normalized avg variance)
  let avgVar = 0;
  if (reviews.length > 1) {
    let varSum = 0;
    axes.forEach((ax) => {
      const mean =
        reviews.reduce((s: any, r: any) => s + (r.scores?.[ax] ?? 0), 0) /
        reviews.length;
      const v =
        reviews.reduce(
          (s: any, r: any) => s + Math.pow((r.scores?.[ax] ?? 0) - mean, 2),
          0
        ) / reviews.length;
      varSum += v;
    });
    avgVar = varSum / axes.length;
  }

  const g = 1 - Math.min(1, avgVar / 0.25);
  const reviewerFactor = Math.min(1, reviews.length / COUNCIL_CONFIG.minReviewers);
  const alpha = COUNCIL_CONFIG.alpha0 * reviewerFactor * g;

  // Combine auto + council
  const autoScores: Scores = queue.auto_scores as Scores;
  const final: Scores = {
    Logic:
      (1 - alpha) * (autoScores.Logic ?? 0) + alpha * (councilAgg.Logic ?? 0),
    Empathy:
      (1 - alpha) * (autoScores.Empathy ?? 0) +
      alpha * (councilAgg.Empathy ?? 0),
    Wonder:
      (1 - alpha) * (autoScores.Wonder ?? 0) + alpha * (councilAgg.Wonder ?? 0),
    Critique:
      (1 - alpha) * (autoScores.Critique ?? 0) +
      alpha * (councilAgg.Critique ?? 0),
  };

  // Compute raw & display TQ
  const aw = COUNCIL_CONFIG.axisWeights;
  const raw =
    final.Logic * aw.Logic +
    final.Critique * aw.Critique +
    final.Empathy * aw.Empathy +
    final.Wonder * aw.Wonder;
  const displayTQ = Math.round(raw * COUNCIL_CONFIG.scale);

  // Persist combined to the appropriate content table
  const contentType = queue.content_type;
  const contentId = queue.content_id;

  const tableMap: Record<string, string> = {
    debate_game: "debate_games",
    chat_message: "agent_messages",
    created_item: "decks",
    artifact: "artifacts",
  };

  const tableName = tableMap[contentType] || "debate_games";
  const idColumn = tableName === "debate_games" ? "id" : "id";

  const { error: persistError } = await (supabaseClient
    .from(tableName as any) as any)
    .update({
      council_scores: councilAgg,
      combined_scores: final,
      combined_tq: displayTQ,
      council_reviewed: true,
    })
    .eq(idColumn, contentId);

  if (persistError) {
    console.warn(`[aggregateCouncilForQueue] Failed to persist to ${tableName}:`, persistError);
  }

  // Update queue state
  await (supabaseClient
    .from("council_queue") as any)
    .update({ state: "reviewed" })
    .eq("id", queueId);

  // Optionally: recalc reviewer reliabilities asynchronously
  await recalcReviewerReliabilities(reviews, councilAgg);

  // Dispute check
  const dispute = axes.some(
    (ax) =>
      Math.abs((councilAgg[ax] ?? 0) - ((autoScores as any)[ax] ?? 0)) >
      COUNCIL_CONFIG.disputeThreshold
  );

  if (dispute) {
    await (supabaseClient
      .from("council_queue") as any)
      .update({ state: "escalated" })
      .eq("id", queueId);
  }

  return { councilAgg, final, alpha, displayTQ, dispute };
}

/**
 * Update reviewer reliabilities (simple EMA)
 */
async function recalcReviewerReliabilities(reviews: any[], councilAgg: Scores) {
  for (const r of reviews) {
    if (!r.reviewer_id) continue;

    const error =
      (["Logic", "Empathy", "Wonder", "Critique"] as Axis[]).reduce(
        (s, ax) =>
          s +
          Math.pow((r.scores?.[ax] ?? 0) - (councilAgg[ax] ?? 0), 2),
        0
      ) / 4;

    // Fetch current metrics
    const { data: cur } = await (supabaseClient
      .from("reviewer_metrics") as any)
      .select("*")
      .eq("reviewer_id", r.reviewer_id)
      .single();

    const prevErr = cur?.last_error ?? error;
    const emaErr = prevErr * 0.9 + error * 0.1;
    const reliability = 1 / (1 + COUNCIL_CONFIG.reliabilityBeta * emaErr);

    if (cur) {
      await (supabaseClient
        .from("reviewer_metrics") as any)
        .update({
          reliability,
          last_calculated: new Date().toISOString(),
          reviews_count: (cur.reviews_count || 0) + 1,
          last_error: emaErr,
        })
        .eq("reviewer_id", r.reviewer_id);
    } else {
      await (supabaseClient.from("reviewer_metrics") as any).insert({
        reviewer_id: r.reviewer_id,
        reliability,
        reviews_count: 1,
        last_calculated: new Date().toISOString(),
        last_error: emaErr,
      });
    }
  }
}

