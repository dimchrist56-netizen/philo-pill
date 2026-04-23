/**
 * Hardcoded initial dilemmas for Philo Pill MVP (7 dilemmas, 1 per day)
 */

export interface DilemmaChoice {
  id: string;
  text: string;
  // Which stats this choice boosts (ranges from STAT_DELTA_RANGE in philosopher-personas.ts)
  statBoosts: {
    logic?: number;
    wonder?: number;
    critique?: number;
    empathy?: number;
  };
}

export interface Dilemma {
  id: number;
  text: string;
  choices: DilemmaChoice[];
}

export const DILEMMAS: Dilemma[] = [
  {
    id: 1,
    text: "You can tell a painful truth that will hurt someone, or protect them with a lie. What do you do?",
    choices: [
      { id: 'truth', text: 'Tell the truth', statBoosts: { logic: 10, critique: 8, empathy: -5 } },
      { id: 'lie', text: 'Protect with a lie', statBoosts: { empathy: 10, wonder: 5, critique: -8 } },
      { id: 'avoid', text: 'Avoid answering', statBoosts: { wonder: 8, logic: -5 } }
    ]
  },
  {
    id: 2,
    text: "A friend asks for your honest opinion on their flawed project. Do you give harsh feedback or stay silent to keep peace?",
    choices: [
      { id: 'feedback', text: 'Give harsh feedback', statBoosts: { critique: 12, logic: 8, empathy: -7 } },
      { id: 'silent', text: 'Stay silent', statBoosts: { empathy: 12, wonder: 6, critique: -10 } }
    ]
  },
  {
    id: 3,
    text: "You find a wallet with cash and ID. Return it with the cash, or keep the cash and return the empty wallet?",
    choices: [
      { id: 'return_all', text: 'Return everything', statBoosts: { logic: 9, empathy: 12, critique: 7 } },
      { id: 'keep_cash', text: 'Keep cash, return wallet', statBoosts: { wonder: 10, critique: 9, empathy: -12 } },
      { id: 'keep_all', text: 'Keep everything', statBoosts: { wonder: 12, logic: -8, empathy: -15 } }
    ]
  },
  {
    id: 4,
    text: "Your company is polluting a local river but providing jobs. Do you blow the whistle or stay quiet to protect livelihoods?",
    choices: [
      { id: 'whistle', text: 'Blow the whistle', statBoosts: { critique: 14, logic: 10, empathy: -8 } },
      { id: 'quiet', text: 'Stay quiet', statBoosts: { empathy: 10, wonder: 7, critique: -12 } }
    ]
  },
  {
    id: 5,
    text: "You can save five strangers at the cost of one friend's life. What do you choose?",
    choices: [
      { id: 'strangers', text: 'Save the strangers', statBoosts: { logic: 12, critique: 10, empathy: -15 } },
      { id: 'friend', text: 'Save the friend', statBoosts: { empathy: 15, wonder: 8, logic: -10 } }
    ]
  },
  {
    id: 6,
    text: "You discover your partner has been lying about a small habit. Confront them or let it go?",
    choices: [
      { id: 'confront', text: 'Confront them', statBoosts: { critique: 9, logic: 7, empathy: -6 } },
      { id: 'let_go', text: 'Let it go', statBoosts: { empathy: 9, wonder: 5, critique: -7 } }
    ]
  },
  {
    id: 7,
    text: "You have a chance to cheat on a test with zero risk of getting caught. Do you cheat or study hard?",
    choices: [
      { id: 'cheat', text: 'Cheat', statBoosts: { wonder: 10, logic: -8, empathy: -12 } },
      { id: 'study', text: 'Study hard', statBoosts: { logic: 12, critique: 8, wonder: 6 } }
    ]
  }
];

// Get dilemma for current day (cycles every 7 days)
export const getDailyDilemma = (dayCount: number): Dilemma => {
  const index = (dayCount - 1) % DILEMMAS.length;
  return DILEMMAS[index];
};
