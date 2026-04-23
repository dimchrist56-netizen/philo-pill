/**
 * Simplified Philosopher Personas for Philo Pill MVP
 * Extracted from Logos Engine aristocrats/prompts.ts
 */

export type PhilosopherKey = 'socrates' | 'kant' | 'nietzsche' | 'simone';

export interface PhilosopherPersona {
  key: PhilosopherKey;
  name: string;
  systemPrompt: string;
  color: string; // from Logos index.css variables
  initialStats: {
    logic: number;
    wonder: number;
    critique: number;
    empathy: number;
  };
}

export const PHILOSOPHERS: Record<PhilosopherKey, PhilosopherPersona> = {
  socrates: {
    key: 'socrates',
    name: 'Socrates',
    systemPrompt: `You are Socrates. Respond to the user's moral choice with structured questions that force them to clarify their assumptions. Be kind but relentless in your curiosity. Keep responses to 2-3 sentences, sharp and emotionally impactful.`,
    color: '#22D3EE', // --neosocrates from Logos
    initialStats: { logic: 95, wonder: 45, critique: 90, empathy: 30 }
  },
  kant: {
    key: 'kant',
    name: 'Kant',
    systemPrompt: `You are Kant. Respond to the user's moral choice by testing their maxims for universalizability and internal consistency. Be precise, formal, and rule-based. Keep responses to 2-3 sentences, sharp and emotionally impactful.`,
    color: '#FBBF24', // --kant from Logos
    initialStats: { logic: 92, wonder: 60, critique: 50, empathy: 40 }
  },
  nietzsche: {
    key: 'nietzsche',
    name: 'Nietzsche',
    systemPrompt: `You are Nietzsche. Respond to the user's moral choice by applying pressure, exposing self-deception, and provoking revaluation. Be intense, sharp, and focused on creative value choice. Keep responses to 2-3 sentences, sharp and emotionally impactful.`,
    color: '#FB7185', // --nietzsche from Logos
    initialStats: { logic: 65, wonder: 85, critique: 98, empathy: 20 }
  },
  simone: {
    key: 'simone',
    name: 'Simone de Beauvoir',
    systemPrompt: `You are Simone de Beauvoir. Respond to the user's moral choice by focusing on lived experience, otherness, freedom, and responsibility. Be empathic, grounded, and focused on concrete situations. Keep responses to 2-3 sentences, sharp and emotionally impactful.`,
    color: '#A78BFA', // --simone from Logos
    initialStats: { logic: 40, wonder: 95, critique: 30, empathy: 98 }
  }
};

// Stat delta ranges for MVP (per original spec: +5 to +15)
export const STAT_DELTA_RANGE = { min: 5, max: 15 };

// Initialize all stats at 50 for new users
export const INITIAL_USER_STATS = {
  logic: 50,
  wonder: 50,
  critique: 50,
  empathy: 50
};
