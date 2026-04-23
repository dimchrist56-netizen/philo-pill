import { NextResponse } from 'next/server';
import { llm } from '@/lib/unifiedLLM';
import { PHILOSOPHERS } from '@/lib/philosopher-personas';
import { DILEMMAS } from '@/lib/dilemmas';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { answer, philosopher, choiceId } = body;

    if (!philosopher || !answer) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Find philosopher key from name
    const philosopherKey = Object.keys(PHILOSOPHERS).find(key => 
      PHILOSOPHERS[key as keyof typeof PHILOSOPHERS].name.toLowerCase() === philosopher.toLowerCase()
    ) as keyof typeof PHILOSOPHERS | undefined;

    if (!philosopherKey) {
      return NextResponse.json({ error: 'Invalid philosopher' }, { status: 400 });
    }

    const philosopherData = PHILOSOPHERS[philosopherKey];

    // Generate AI response using unifiedLLM
    let aiResponse = '';
    try {
      const messages = [
        { role: 'system' as const, content: philosopherData.systemPrompt },
        { role: 'user' as const, content: `The user chose: "${answer}". Respond in your philosophical style (2-3 sentences, sharp and emotionally impactful).` }
      ];
      const response = await llm.chat({
        messages,
        maxTokens: 150,
        temperature: 0.7
      });
      aiResponse = response.content || `As ${philosopherData.name}, I challenge your choice. It reveals your core values.`;
    } catch (error) {
      console.error('AI call failed:', error);
      aiResponse = `As ${philosopherData.name}, I reflect on your choice. It shows your path.`;
    }

    // Get stat deltas from choiceId (if provided)
    let statDeltas = { logic: 0, wonder: 0, critique: 0, empathy: 0 };
    if (choiceId) {
      for (const dilemma of DILEMMAS) {
        const choice = dilemma.choices.find(c => c.id === choiceId);
        if (choice) {
          statDeltas = {
            logic: choice.statBoosts.logic || 0,
            wonder: choice.statBoosts.wonder || 0,
            critique: choice.statBoosts.critique || 0,
            empathy: choice.statBoosts.empathy || 0
          };
          break;
        }
      }
    }

    // Generate identity title based on dominant stat
    const stats = {
      logic: 50 + statDeltas.logic, // In real app, use user's current stats
      wonder: 50 + statDeltas.wonder,
      critique: 50 + statDeltas.critique,
      empathy: 50 + statDeltas.empathy
    };
    const dominantStat = Object.keys(stats).reduce((a, b) => stats[a as keyof typeof stats] > stats[b as keyof typeof stats] ? a : b);
    const titleMap: Record<string, string> = {
      logic: 'The Rational Protector',
      wonder: 'The Curious Seeker',
      critique: 'The Sharp Critic',
      empathy: 'The Compassionate Listener'
    };
    const title = titleMap[dominantStat] || 'The Philo Pill Pioneer';

    return NextResponse.json({
      response: aiResponse,
      stats: statDeltas,
      title
    });

  } catch (error) {
    console.error('Analyze endpoint error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
