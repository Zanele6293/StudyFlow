import React, { useState } from 'react';
import { Loader2, Sparkles, Trash2 } from 'lucide-react';
import { VoiceInputButton } from '../VoiceInputButton';
import { BotanicalDivider, CornerBotanicalAccent } from '../CornerBotanicalAccent';
import { getCurrentWeekKey } from '../../lib/bufferEngine';
import type { EnergyLevel, InputMode, ReflectionRecord, TaskRecord, WeeklySynthesisRecord } from '../../types';

interface FridayReflectionViewProps {
  reflections: ReflectionRecord[];
  syntheses: WeeklySynthesisRecord[];
  tasks: TaskRecord[];
  onSaveReflection: (params: {
    transcript: string;
    moodScore: number;
    energyLevel: EnergyLevel;
    inputMode: InputMode;
  }) => Promise<void>;
  onDeleteReflection: (id: string) => void;
  onSaveSynthesis: (params: {
    weekKey: string;
    milestoneSummary: string;
    acquiredSkills: string[];
    completedObjectives: string[];
    wellbeingSummary: string;
    burnoutRisk: WeeklySynthesisRecord['burnoutRisk'];
    encouragementNote: string;
    entryCount: number;
  }) => Promise<void>;
}

export const FridayReflectionView: React.FC<FridayReflectionViewProps> = ({
  reflections,
  syntheses,
  tasks,
  onSaveReflection,
  onDeleteReflection,
  onSaveSynthesis,
}) => {
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [moodScore, setMoodScore] = useState(4);
  const [energyLevel, setEnergyLevel] = useState<EnergyLevel>('steady');
  const [inputMode, setInputMode] = useState<InputMode>('text');
  const [saving, setSaving] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [error, setError] = useState('');

  const weekKey = getCurrentWeekKey();
  const weekReflections = reflections.filter((r) => r.weekKey === weekKey);
  const activeEntries = weekReflections.length > 0 ? weekReflections : reflections.slice(0, 7);

  const handleVoice = (chunk: string, isFinal: boolean) => {
    setInputMode('voice');
    if (isFinal) {
      setInterimText('');
      setTranscript((prev) => `${prev}${prev.trim() ? ' ' : ''}${chunk}`);
    } else {
      setInterimText(chunk);
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transcript.trim().length < 5) {
      setError('Speak or write a short reflection before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSaveReflection({
        transcript: transcript.trim(),
        moodScore,
        energyLevel,
        inputMode,
      });
      setTranscript('');
      setInterimText('');
      setInputMode('text');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reflection.');
    } finally {
      setSaving(false);
    }
  };

  const handleSynthesize = async () => {
    if (activeEntries.length === 0) {
      setError('Log at least one voice or text reflection first.');
      return;
    }
    setSynthesizing(true);
    setError('');
    try {
      const completedTitles = tasks
        .filter((t) => t.status === 'completed' || t.status === 'recovered')
        .slice(0, 20)
        .map((t) => t.title);

      const res = await fetch('/api/ai/synthesize-week', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weekKey,
          reflections: activeEntries,
          completedTaskTitles: completedTitles,
          sanitizePII: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Weekly synthesis failed.');

      await onSaveSynthesis({
        weekKey,
        milestoneSummary: data.milestoneSummary,
        acquiredSkills: data.acquiredSkills,
        completedObjectives: data.completedObjectives,
        wellbeingSummary: data.wellbeingSummary,
        burnoutRisk: data.burnoutRisk,
        encouragementNote: data.encouragementNote,
        entryCount: activeEntries.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not synthesize weekly summary.');
    } finally {
      setSynthesizing(false);
    }
  };

  const latestSynthesis = syntheses[0] ?? null;

  return (
    <div className="relative space-y-8">
      <CornerBotanicalAccent className="w-28 h-28 fixed top-14 right-0 z-0 hidden sm:block" />
      <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Friday Wind-Down Reflection</h1>
          <p className="text-sm text-[#475569] max-w-2xl">
            Record quick voice thoughts across the week. On Friday afternoon, synthesize your rolling 7-day memory into skills gained, objectives met, and a burnout check.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSynthesize}
          disabled={synthesizing || activeEntries.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          {synthesizing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {synthesizing ? 'Synthesizing Week...' : 'Generate Friday Summary'}
        </button>
      </div>

      {/* Latest AI Synthesis Spotlight */}
      {latestSynthesis && (
        <section className="relative z-10 overflow-hidden bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5 sf-stationery-card">
          <CornerBotanicalAccent className="w-28 h-28 absolute -top-2 -right-2 z-0 hidden sm:block" />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7EC] pb-4">
            <div>
              <h2 className="text-lg font-semibold text-[#0F172A]">Weekly Milestone Summary · {latestSynthesis.weekKey}</h2>
              <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                Synthesized from {latestSynthesis.entryCount} rolling {latestSynthesis.entryCount === 1 ? 'entry' : 'entries'}
              </p>
            </div>
            <div className="text-xs font-medium capitalize">
              Burnout risk:{' '}
              <span
                className={
                  latestSynthesis.burnoutRisk === 'elevated'
                    ? 'text-[#B91C1C]'
                    : latestSynthesis.burnoutRisk === 'moderate'
                      ? 'text-[#B45309]'
                      : 'text-[#15803D]'
                }
              >
                {latestSynthesis.burnoutRisk}
              </span>
            </div>
          </div>

          <p className="text-sm text-[#0F172A] leading-relaxed">{latestSynthesis.milestoneSummary}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[#475569]">Acquired Skills</h3>
              <ul className="space-y-1.5 text-sm text-[#0F172A]">
                {latestSynthesis.acquiredSkills.map((skill, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-[#1D4ED8] mt-1">·</span>
                    <span>{skill}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[#475569]">Completed Learning Objectives</h3>
              <ul className="space-y-1.5 text-sm text-[#0F172A]">
                {latestSynthesis.completedObjectives.map((obj, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-[#15803D] mt-1">·</span>
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <BotanicalDivider className="relative z-10 my-1" />
          <div className="relative z-10 space-y-2">
            <h3 className="text-xs font-semibold text-[#475569]">Well-Being & Energy Check</h3>
            <p className="text-sm text-[#475569] leading-relaxed">{latestSynthesis.wellbeingSummary}</p>
            <p className="text-sm font-medium text-[#0F172A] pt-1">{latestSynthesis.encouragementNote}</p>
          </div>
        </section>
      )}

      {/* Voice-first journaling composer */}
      <form onSubmit={handleSaveEntry} className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[#0F172A]">Log Today's Reflection</h2>
            <p className="text-xs text-[#64748B]">
              Prompt: What clicked this week, what drained your energy, and what deserves rest?
            </p>
          </div>
          <VoiceInputButton
            compact
            idleLabel="Speak Reflection"
            onTranscript={handleVoice}
            onError={setError}
          />
        </div>

        <div className="p-6 space-y-4">
          <textarea
            value={transcript + (interimText ? ` ${interimText}` : '')}
            onChange={(e) => {
              setInterimText('');
              setTranscript(e.target.value);
            }}
            rows={4}
            maxLength={8000}
            placeholder="Share what you learned, where you felt stuck, or how your energy held up..."
            className="w-full rounded-lg border border-[#D0D5DD] p-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1D4ED8]"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569]">
              <label className="flex items-center gap-2">
                Mood (1–5)
                <select
                  value={moodScore}
                  onChange={(e) => setMoodScore(Number(e.target.value))}
                  className="rounded-md border border-[#D0D5DD] px-2 py-1 bg-white text-[#0F172A] tabular-nums"
                >
                  <option value={1}>1 · Drained</option>
                  <option value={2}>2 · Tense</option>
                  <option value={3}>3 · Neutral</option>
                  <option value={4}>4 · Good</option>
                  <option value={5}>5 · Energized</option>
                </select>
              </label>

              <label className="flex items-center gap-2">
                Energy
                <select
                  value={energyLevel}
                  onChange={(e) => setEnergyLevel(e.target.value as EnergyLevel)}
                  className="rounded-md border border-[#D0D5DD] px-2 py-1 bg-white text-[#0F172A]"
                >
                  <option value="low">Low</option>
                  <option value="steady">Steady</option>
                  <option value="high">High</option>
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving || transcript.trim().length < 5}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : 'Save Reflection'}
            </button>
          </div>
          {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        </div>
      </form>

      {/* Rolling 7-Day Memory Log */}
      <section className="relative z-10 space-y-3">
        <h2 className="text-base font-semibold text-[#0F172A]">Rolling Weekly Memory ({activeEntries.length})</h2>
        {activeEntries.length === 0 ? (
          <div className="relative overflow-hidden bg-white border border-[#E4E7EC] rounded-xl p-8 text-center text-sm text-[#64748B] sf-stationery-card">
            <CornerBotanicalAccent className="w-24 h-24 absolute -top-2 -right-2 z-0" />
            <span className="relative z-10">No reflections recorded yet. Add your first voice or text note above.</span>
          </div>
        ) : (
          <div className="bg-white border border-[#E4E7EC] rounded-xl divide-y divide-[#E4E7EC]">
            {activeEntries.map((entry) => (
              <div key={entry.id} className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                    <span className="font-semibold text-[#0F172A] text-sm">{entry.dayLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{entry.date}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Mood {entry.moodScore}/5</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">Energy: {entry.energyLevel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{entry.inputMode}</span>
                  </div>
                  <p className="text-sm text-[#475569] leading-relaxed">{entry.transcript}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteReflection(entry.id)}
                  className="p-2 text-[#64748B] hover:text-[#B91C1C] rounded-lg transition-colors shrink-0"
                  aria-label="Delete reflection"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
