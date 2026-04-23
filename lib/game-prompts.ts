/**
 * NSAI Prompts for Philosophical Card Battle
 * Generates move text and opponent reactions
 */

import type { MoveContext, OpponentReaction, CardEffect } from '../../types/game';

/**
 * Prompt A: Generate player move text
 * Uses the card's ai_prompt field for more specific guidance
 */
export function generateMovePrompt(
  context: MoveContext,
  cardPrompt?: string
): string {
  const basePrompt = cardPrompt || context.effect_summary;
  
  return `You are the LogOS Battle Engine. The user has played a philosophical move card.

Context:
- Current Debate Topic: ${context.current_topic || 'Philosophical Duel'}
- Opponent's Last Point: "${context.previous_argument}"
- Card Played: ${context.card_played} (${getCardSuit(context.card_played)})
- Card Intent: ${basePrompt}

Task: Write a single, sharp sentence (max 20 words) representing this move in a debate.

Style Guidelines:
- If Logic: Be clinical, cite a fallacy, or state a definition.
- If Critique: Be biting, expose a motive, or mock the premise.
- If Empathy: Be softening, bridge the gap, or acknowledge pain.
- If Wonder: Be mysterious, question reality, or present a paradox.

Style: Minimalist, intellectual, Sorkin-esque dialogue.

Output: strictly the dialogue string, no quotes, no explanation.`;
}

/**
 * Prompt B: Generate opponent reaction
 */
export function generateOpponentReactionPrompt(
  aristocratName: string,
  aristocratPersonality: string,
  playerMoveText: string,
  effectDescription: string,
  opponentHP: number,
  opponentMaxHP: number
): string {
  const healthPercent = (opponentHP / opponentMaxHP) * 100;
  const stance = healthPercent > 60 ? 'Aggressive' : healthPercent > 30 ? 'Defensive' : 'Desperate';

  return `You are playing the role of ${aristocratName} in a philosophical duel.

Your Personality: ${aristocratPersonality}

Current Stats:
- Health: ${opponentHP}/${opponentMaxHP} (${Math.round(healthPercent)}%)
- Stance: ${stance}

Input:
- Player's Move: "${playerMoveText}"
- Effect Taken: ${effectDescription}

Task: Generate your counter-move.

Select a reaction type based on your health and personality:
- Defensive: If health < 40% or you're playing a defensive Aristocrat
- Counter-Attack: If health > 40% and you're aggressive
- Dismissive: If the move was weak or you're arrogant
- Questioning: If you're Socratic or the move raises questions

Write your dialogue: A short, evocative response (1-2 sentences) that embodies your specific philosophical style.

Personality Guidelines:
- Socrates/NEOSOCRATES: Questioning, feigning ignorance, annoying, always asking "What do you mean?"
- Nietzsche/NIETZSCHE_VOID: Fiery, arrogant, focusing on will and power, dismissive of "slave morality"
- Kant/KANT_EXE: Dry, systematic, obsessed with duty and categories, formal logic
- Simone/SIMONE_VOICE: Empathic, focused on lived experience, relational, concrete situations

Output format JSON only:
{
  "reaction_type": "Counter-Attack",
  "dialogue": "Your example response here."
}`;
}

/**
 * Helper to get card suit from card name/code
 */
function getCardSuit(cardName: string): string {
  if (cardName.includes('LOG_') || cardName.includes('LOGIC') || cardName.includes('Logic')) return 'Logic';
  if (cardName.includes('CRI_') || cardName.includes('CRITIQUE') || cardName.includes('Critique')) return 'Critique';
  if (cardName.includes('EMP_') || cardName.includes('EMPATHY') || cardName.includes('Empathy')) return 'Empathy';
  if (cardName.includes('WON_') || cardName.includes('WONDER') || cardName.includes('Wonder')) return 'Wonder';
  return 'Unknown';
}

/**
 * Generate effect description for opponent prompt
 */
export function formatEffectDescription(effect: CardEffect): string {
  if ('action' in effect) {
    switch (effect.action) {
      case 'damage':
        return `You took ${effect.value} ${effect.type} damage.`;
      case 'heal':
        return `They healed ${effect.value} HP.`;
      case 'heal_full':
        return `They fully restored their HP.`;
      case 'buff':
        return `They gained +${effect.value} to ${effect.stat}.`;
      case 'debuff':
        return `You lost ${Math.abs(effect.value)} ${effect.stat} points.`;
      case 'stun':
        return `You are stunned for ${effect.duration} turn(s).`;
      case 'shield':
        return `They gained ${effect.value} shield.`;
      case 'discard':
        return `You must discard ${effect.count} card(s).`;
      case 'steal_resource':
        return `They stole ${effect.value} ${effect.resource}.`;
      case 'damage_aoe':
        return `Everyone took ${effect.value} damage.`;
      case 'remove_buff':
        return `They removed ${effect.count || 1} of your buff(s).`;
      default:
        return `Effect: ${effect.action}`;
    }
  }
  return 'Effect applied.';
}

/**
 * Parse opponent reaction from AI response
 */
export function parseOpponentReaction(response: string): OpponentReaction {
  try {
    // Try to extract JSON from response
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        reaction_type: parsed.reaction_type || 'Counter-Attack',
        dialogue: parsed.dialogue || '...',
        card_played: parsed.card_played,
      };
    }
  } catch (e) {
    console.error('Failed to parse opponent reaction:', e);
  }

  // Fallback: treat entire response as dialogue
  return {
    reaction_type: 'Counter-Attack',
    dialogue: response.trim(),
  };
}

