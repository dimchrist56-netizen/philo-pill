'use client';

import { useState, useEffect } from 'react';
import { PHILOSOPHERS, PhilosopherKey, INITIAL_USER_STATS } from '@/lib/philosopher-personas';
import { getDailyDilemma, DilemmaChoice } from '@/lib/dilemmas';
import { NeoSocratesGlyph, KantGlyph, NietzscheGlyph, SimoneGlyph } from '@/components/ui/PhilosopherGlyphs';
import { TQAxisBars } from '@/components/ui/TQAxisBars';

type Step = 'landing' | 'select-philosopher' | 'dilemma' | 'ai-response' | 'result' | 'paywall';

export default function Home() {
  const [step, setStep] = useState<Step>('landing');
  const [selectedPhilosopher, setSelectedPhilosopher] = useState<PhilosopherKey | null>(null);
  const [stats, setStats] = useState(INITIAL_USER_STATS);
  const [dayCount, setDayCount] = useState(1);
  const [currentDilemma, setCurrentDilemma] = useState(getDailyDilemma(1));
  const [selectedChoice, setSelectedChoice] = useState<DilemmaChoice | null>(null);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [identityTitle, setIdentityTitle] = useState<string | null>(null);

  // Load from localStorage on mount (single effect to avoid cascading setState)
  useEffect(() => {
    const savedPhilosopher = localStorage.getItem('philo-pill-selected-philosopher') as PhilosopherKey | null;
    const savedStats = localStorage.getItem('philo-pill-stats');
    const savedDayCount = localStorage.getItem('philo-pill-day-count');

    // Batch state updates
    if (savedPhilosopher) setSelectedPhilosopher(savedPhilosopher);
    if (savedStats) setStats(JSON.parse(savedStats));
    if (savedDayCount) {
      const day = parseInt(savedDayCount);
      setDayCount(day);
      setCurrentDilemma(getDailyDilemma(day));
    }
  }, []);

  // Save to localStorage when state changes
  useEffect(() => {
    if (selectedPhilosopher) localStorage.setItem('philo-pill-selected-philosopher', selectedPhilosopher);
  }, [selectedPhilosopher]);

  useEffect(() => {
    localStorage.setItem('philo-pill-stats', JSON.stringify(stats));
  }, [stats]);

  useEffect(() => {
    localStorage.setItem('philo-pill-day-count', dayCount.toString());
  }, [dayCount]);

  // Check paywall (day >=4) - fix: avoid setState in effect by using ref or moving to handler
  useEffect(() => {
    if (dayCount >= 4 && step !== 'paywall') {
      setStep('paywall');
    }
  }, [dayCount, step]);

  const handleStartRitual = () => {
    setStep('select-philosopher');
  };

  const handleSelectPhilosopher = (key: PhilosopherKey) => {
    setSelectedPhilosopher(key);
    setStep('dilemma');
  };

  const handleSelectChoice = async (choice: DilemmaChoice) => {
    setSelectedChoice(choice);
    setStep('ai-response');

    // Call /api/analyze
    try {
      const philosopher = PHILOSOPHERS[selectedPhilosopher!];
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answer: choice.text,
          philosopher: philosopher.name,
          choiceId: choice.id
        })
      });
      const data = await res.json();
      
      setAiResponse(data.response);
      setIdentityTitle(data.title);
      setStats(prev => ({
        logic: Math.min(100, prev.logic + (data.stats.logic || 0)),
        wonder: Math.min(100, prev.wonder + (data.stats.wonder || 0)),
        critique: Math.min(100, prev.critique + (data.stats.critique || 0)),
        empathy: Math.min(100, prev.empathy + (data.stats.empathy || 0))
      }));
      setDayCount(prev => prev + 1);
      setStep('result');
    } catch (error) {
      // Fallback for MVP: hardcoded response
      setAiResponse(`As ${PHILOSOPHERS[selectedPhilosopher!].name}, I challenge your choice. It reveals your core values.`);
      setIdentityTitle('The Seeker');
      setStats(prev => ({
        logic: Math.min(100, prev.logic + (choice.statBoosts.logic || 0)),
        wonder: Math.min(100, prev.wonder + (choice.statBoosts.wonder || 0)),
        critique: Math.min(100, prev.critique + (choice.statBoosts.critique || 0)),
        empathy: Math.min(100, prev.empathy + (choice.statBoosts.empathy || 0))
      }));
      setDayCount(prev => prev + 1);
      setStep('result');
    }
  };

  const handleShare = () => {
    const shareText = `I took my daily Philo Pill! Today I chose: ${selectedChoice?.text}. My stats: Logic ${stats.logic}, Wonder ${stats.wonder}, Critique ${stats.critique}, Empathy ${stats.empathy}. Identity: ${identityTitle}. Take your dose at philopill.com`;
    navigator.clipboard.writeText(shareText);
    alert('Copied share text to clipboard!');
  };

  const getGlyphComponent = (key: PhilosopherKey) => {
    switch(key) {
      case 'socrates': return NeoSocratesGlyph;
      case 'kant': return KantGlyph;
      case 'nietzsche': return NietzscheGlyph;
      case 'simone': return SimoneGlyph;
      default: return NeoSocratesGlyph;
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-[#e0e0e8] font-sans">
      <main className="max-w-3xl mx-auto py-32 px-16">
        {step === 'landing' && (
          <div className="flex flex-col items-center justify-center text-center">
            <h1 className="text-4xl font-bold mb-4">Take your daily Philo Pill</h1>
            <p className="text-xl mb-8">One dilemma. One choice. Shape who you become.</p>
            <button
              onClick={handleStartRitual}
              className="px-8 py-3 bg-[#22D3EE] text-black font-semibold rounded-full hover:shadow-[0_0_16px_#22D3EE] transition-shadow"
            >
              Start Ritual
            </button>
          </div>
        )}

        {step === 'select-philosopher' && (
          <div className="flex flex-col items-center">
            <h2 className="text-2xl font-bold mb-8">Choose Your Philosopher Guide</h2>
            <div className="grid grid-cols-2 gap-6 w-full max-w-2xl">
              {(Object.keys(PHILOSOPHERS) as PhilosopherKey[]).map((key) => {
                const philosopher = PHILOSOPHERS[key];
                const Glyph = getGlyphComponent(key);
                return (
                  <div
                    key={key}
                    onClick={() => handleSelectPhilosopher(key)}
                    className="p-6 bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.1)] rounded-xl cursor-pointer hover:border-[currentColor] hover:shadow-[0_0_12px_#22D3EE] transition-all"
                    style={{ color: philosopher.color }}
                  >
                    <div className="w-24 h-24 mx-auto mb-4">
                      <Glyph isActive={selectedPhilosopher === key} />
                    </div>
                    <h3 className="text-xl font-semibold text-center">{philosopher.name}</h3>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {step === 'dilemma' && selectedPhilosopher && (
          <div className="flex flex-col items-center">
            <h2 className="text-2xl font-bold mb-2">Day {dayCount} Dilemma</h2>
            <p className="text-lg mb-8 text-[#e0e0e8]/80">Guide: {PHILOSOPHERS[selectedPhilosopher].name}</p>
            <div className="bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.1)] rounded-xl p-8 w-full max-w-2xl">
              <p className="text-xl mb-8">{currentDilemma.text}</p>
              <div className="flex flex-col gap-4">
                {currentDilemma.choices.map((choice) => (
                  <button
                    key={choice.id}
                    onClick={() => handleSelectChoice(choice)}
                    className="p-4 bg-[rgba(255,255,255,0.08)] border border-[rgba(255,255,255,0.1)] rounded-lg text-left hover:bg-[rgba(255,255,255,0.12)] hover:border-[#22D3EE] transition-all"
                  >
                    {choice.text}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 'ai-response' && (
          <div className="flex flex-col items-center justify-center">
            <div className="w-16 h-16 border-4 border-t-[#22D3EE] border-r-transparent border-b-transparent border-l-transparent rounded-full animate-spin mb-4"></div>
            <p className="text-lg">{PHILOSOPHERS[selectedPhilosopher!].name} is responding...</p>
          </div>
        )}

        {step === 'result' && selectedChoice && (
          <div className="flex flex-col items-center">
            <h2 className="text-2xl font-bold mb-8">Your Result</h2>
            <div className="bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.1)] rounded-xl p-8 w-full max-w-2xl">
              <p className="text-lg mb-4">You chose: <span className="font-semibold">{selectedChoice.text}</span></p>
              <p className="text-lg italic mb-6 text-[#e0e0e8]/80">&quot;{aiResponse}&quot;</p>
              
              <div className="mb-6">
                <h3 className="text-xl font-semibold mb-4">Your Stats</h3>
                <TQAxisBars
                  axes={{
                    logic: stats.logic,
                    wonder: stats.wonder,
                    critique: stats.critique,
                    empathy: stats.empathy
                  }}
                  showLabels={true}
                  showValues={true}
                />
              </div>

              {identityTitle && (
                <p className="text-xl font-bold mb-8 text-center" style={{ color: PHILOSOPHERS[selectedPhilosopher!].color }}>
                  Identity: {identityTitle}
                </p>
              )}

              <div className="flex gap-4 justify-center">
                <button
                  onClick={handleShare}
                  className="px-6 py-3 bg-[rgba(255,255,255,0.1)] border border-[rgba(255,255,255,0.2)] rounded-full hover:bg-[rgba(255,255,255,0.15)] transition-colors"
                >
                  Share Result
                </button>
                <button
                  onClick={() => {
                    setSelectedChoice(null);
                    setAiResponse(null);
                    setIdentityTitle(null);
                    setStep('dilemma');
                  }}
                  className="px-6 py-3 bg-[#22D3EE] text-black font-semibold rounded-full hover:shadow-[0_0_16px_#22D3EE] transition-shadow"
                >
                  Come Back Tomorrow
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 'paywall' && (
          <div className="flex flex-col items-center justify-center text-center">
            <h2 className="text-3xl font-bold mb-4">Continue Your Evolution</h2>
            <p className="text-xl mb-8 text-[#e0e0e8]/80">You&apos;ve completed 3 daily rituals. Unlock full access to keep growing.</p>
            <p className="text-2xl font-bold mb-8">€5/month</p>
            <button
              onClick={() => window.open(process.env.NEXT_PUBLIC_STRIPE_PAYMENT_LINK || '#', '_blank')}
              className="px-8 py-3 bg-[#22D3EE] text-black font-semibold rounded-full hover:shadow-[0_0_16px_#22D3EE] transition-shadow"
            >
              Unlock Full Access
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
