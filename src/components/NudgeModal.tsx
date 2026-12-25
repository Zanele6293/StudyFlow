import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Play, Volume2, X, CheckCircle2 } from 'lucide-react';
import type { NudgeAction, NudgeReason, NudgeRecommendation, TaskRecord } from '../types';

interface NudgeModalProps {
  isOpen: boolean;
  task: TaskRecord | null;
  reason: NudgeReason;
  onClose: (action: NudgeAction, rec: NudgeRecommendation | null) => void;
}

const REASON_LABELS: Record<NudgeReason, { title: string; subtitle: string }> = {
  stall: {
    title: 'Gentle Focus Reset',
    subtitle: 'This task has been waiting without momentum. Take two quiet minutes to reboot.',
  },
  fake_completion: {
    title: 'Quick Integrity Check',
    subtitle: 'That task was checked off almost immediately. Pause and confirm whether it deserves one honest step.',
  },
  overflow: {
    title: 'Overflow Reset',
    subtitle: 'Let us shift gears gently without pressure—no cascading backlog needed.',
  },
  manual_boost: {
    title: 'Momentum Boost',
    subtitle: 'A curated nudge and audio coaching note to help you lock back into deep work.',
  },
};

export const NudgeModal: React.FC<NudgeModalProps> = ({ isOpen, task, reason, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [recommendation, setRecommendation] = useState<NudgeRecommendation | null>(null);
  const [error, setError] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setRecommendation(null);
      setAudioUrl(null);
      setError('');
      return;
    }

    let cancelled = false;
    const loadRecommendation = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await fetch('/api/nudge/recommend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            triggerReason: reason,
            taskTitle: task?.title || 'your study block',
            zone: task?.zone || 'morning',
            generateAudio: false,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load nudge.');
        if (!cancelled) setRecommendation(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to fetch encouragement right now.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadRecommendation();
    return () => {
      cancelled = true;
    };
  }, [isOpen, task?.title, task?.zone, reason]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const handlePlayCoachingAudio = async () => {
    setAudioLoading(true);
    setError('');
    try {
      const res = await fetch('/api/nudge/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          triggerReason: reason,
          taskTitle: task?.title || 'your study block',
          zone: task?.zone || 'morning',
          generateAudio: true,
        }),
      });
      const data: NudgeRecommendation = await res.json();
      if (!res.ok) throw new Error('Could not generate coaching audio.');
      setRecommendation(data);

      if (data.audioBase64) {
        const bytes = Uint8Array.from(atob(data.audioBase64), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);
        const audio = new Audio(url);
        void audio.play();
      } else if (data.audioError) {
        setError(data.audioError);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio note could not be generated.');
    } finally {
      setAudioLoading(false);
    }
  };

  if (!isOpen) return null;

  const meta = REASON_LABELS[reason];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nudge-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-[#E4E7EC] rounded-xl overflow-hidden shadow-xl max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="nudge-modal-title" className="text-lg font-semibold text-[#0F172A]">
              {meta.title}
            </h2>
            <p className="text-sm text-[#475569] mt-0.5">{meta.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => onClose('dismissed', recommendation)}
            className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F3F7] rounded-lg transition-colors shrink-0"
            aria-label="Close nudge"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {task && (
            <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#0F172A]">{task.title}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{task.zone} buffer</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Weight {task.computedWeight}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-sm text-[#64748B]">
              <Loader2 className="w-5 h-5 animate-spin text-[#1D4ED8]" />
              <span>Selecting a focused encouragement clip...</span>
            </div>
          ) : recommendation ? (
            <>
              <div className="p-4 bg-[#F8F9FB] border border-[#E4E7EC] rounded-lg space-y-3">
                <p className="text-sm text-[#0F172A] leading-relaxed">{recommendation.coachingMessage}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handlePlayCoachingAudio}
                    disabled={audioLoading}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1D4ED8] bg-white border border-[#BFDBFE] hover:bg-[#EFF6FF] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {audioLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                    {audioLoading ? 'Generating Audio Note...' : 'Play AI Audio Note'}
                  </button>
                  {audioUrl && <audio src={audioUrl} controls className="h-8 max-w-full" />}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#0F172A] truncate">{recommendation.video.title}</h3>
                    <p className="text-xs text-[#64748B]">
                      {recommendation.video.channelName} · {recommendation.video.duration}
                    </p>
                  </div>
                  <a
                    href={recommendation.video.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                  >
                    Open on YouTube
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="aspect-video w-full rounded-lg overflow-hidden bg-[#0F172A] border border-[#E4E7EC]">
                  <iframe
                    src={recommendation.video.embedUrl}
                    title={recommendation.video.title}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
                <p className="text-xs text-[#475569]">{recommendation.video.description}</p>
              </div>
            </>
          ) : null}

          {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-[#E4E7EC] bg-[#F8F9FB] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onClose('dismissed', recommendation)}
            className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Dismiss for now
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onClose('watched', recommendation)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F1F3F7] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Logged Watch
            </button>
            <button
              type="button"
              onClick={() => onClose('refocused', recommendation)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              Back to Task
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
