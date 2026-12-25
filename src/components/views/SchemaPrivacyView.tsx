import React from 'react';
import { ShieldCheck, Mic, Database, ArrowRight } from 'lucide-react';

export const SchemaPrivacyView: React.FC = () => {
  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Buffer Schema & Voice Flow</h1>
        <p className="text-sm text-[#475569] max-w-2xl">
          How Cadence translates messy thoughts into structured Firestore records, runs dual-path voice transcription, and safeguards personal data during AI processing.
        </p>
      </div>

      {/* Voice-to-Text Integration Flow */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Mic className="w-4 h-4 text-[#1D4ED8]" />
          <h2 className="text-base font-semibold text-[#0F172A]">Voice-to-Text Integration Flow</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-stretch">
          {[
            {
              step: '01. Capture',
              detail: 'Live browser dictation via Web Speech API streams interim & final text with zero latency.',
            },
            {
              step: '02. Audio Fallback',
              detail: 'If unavailable, MediaRecorder sends a compressed clip to POST /api/ai/transcribe (Gemini 3.5 Transcribe).',
            },
            {
              step: '03. Privacy Gate',
              detail: 'Emails, phone numbers, and ID patterns are redacted before text leaves the server for AI parsing.',
            },
            {
              step: '04. Buffer Commit',
              detail: 'Gemini returns structured JSON tasks weighted by urgency, difficulty, and zone—written atomically to Firestore.',
            },
          ].map((item, idx) => (
            <div key={item.step} className="relative p-4 bg-[#F8F9FB] border border-[#E4E7EC] rounded-lg space-y-1.5">
              <div className="text-xs font-mono font-semibold text-[#1D4ED8]">{item.step}</div>
              <p className="text-xs text-[#475569] leading-relaxed">{item.detail}</p>
              {idx < 3 && (
                <ArrowRight className="hidden md:block w-3.5 h-3.5 text-[#94A3B8] absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 bg-white rounded-full" />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Flexible Buffer Data Schema */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-center gap-2">
          <Database className="w-4 h-4 text-[#1D4ED8]" />
          <h2 className="text-base font-semibold text-[#0F172A]">Firestore Data Schema (Flexible Buffer System)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px] text-sm">
            <thead>
              <tr className="border-b border-[#E4E7EC] bg-[#F8F9FB] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-6">Collection</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-6">Key Buffer & Integrity Fields</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC] text-xs">
              <tr>
                <td className="py-3 px-6 font-mono text-[#0F172A]">/users/{'{uid}'}</td>
                <td className="py-3 px-4 text-[#475569]">Owner-only profile & streaks</td>
                <td className="py-3 px-6 font-mono text-[#475569]">currentStreak, longestStreak, totalRecoveredSessions, lastCompletedDate</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-mono text-[#0F172A]">/notes/{'{noteId}'}</td>
                <td className="py-3 px-4 text-[#475569]">Parsed raw input & summary</td>
                <td className="py-3 px-6 font-mono text-[#475569]">title, rawText, summary, inputMode, privacySanitized, extractedTaskCount</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-mono text-[#0F172A]">/tasks/{'{taskId}'}</td>
                <td className="py-3 px-4 text-[#475569]">Centralized weighted tasks</td>
                <td className="py-3 px-6 font-mono text-[#475569]">zone (morning|afternoon|evening|overflow), difficulty (1–5), computedWeight, stallCount, fakeCompletionFlags</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-mono text-[#0F172A]">/idleBlocks/{'{blockId}'}</td>
                <td className="py-3 px-4 text-[#475569]">Catch-up free time gaps</td>
                <td className="py-3 px-6 font-mono text-[#475569]">date, startTime, endTime, durationMinutes, suggestedZone, assignedTaskId, status</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-mono text-[#0F172A]">/reflections/{'{id}'}</td>
                <td className="py-3 px-4 text-[#475569]">Rolling 7-day voice log</td>
                <td className="py-3 px-6 font-mono text-[#475569]">weekKey, dayLabel, transcript, moodScore (1–5), energyLevel, inputMode</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-mono text-[#0F172A]">/weeklySyntheses/{'{id}'}</td>
                <td className="py-3 px-4 text-[#475569]">Friday milestone output</td>
                <td className="py-3 px-6 font-mono text-[#475569]">weekKey, acquiredSkills (max 12), completedObjectives (max 12), burnoutRisk</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-mono text-[#0F172A]">/nudgeEvents/{'{id}'}</td>
                <td className="py-3 px-4 text-[#475569]">Immutable nudge audit log</td>
                <td className="py-3 px-6 font-mono text-[#475569]">taskId, triggerReason, videoTitle, videoUrl, actionTaken</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Weight Formula & Privacy Guarantees */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#0F172A]">Algorithmic Weight Formula</h2>
          <pre className="p-4 bg-[#F8F9FB] border border-[#E4E7EC] rounded-lg text-xs font-mono text-[#0F172A] overflow-x-auto leading-relaxed">
{`computedWeight = clamp(0, 200,
  priorityBase (low:12 | med:28 | high:46 | crit:64)
  + difficulty (1..5) * 7
  + deadlineUrgency (overdue:72 | today:60 | tomorrow:48 | 3d:34 | 7d:20 | later:10)
  + min(24, stallCount * 6)
)`}
          </pre>
        </section>

        <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#15803D]" />
            <h2 className="text-base font-semibold text-[#0F172A]">Data Privacy Safeguards</h2>
          </div>
          <ul className="space-y-2 text-xs text-[#475569] leading-relaxed">
            <li>All Gemini calls run server-side with <span className="font-mono text-[#0F172A]">store: false</span> so notes and voice entries are not retained by the model API.</li>
            <li>Optional pre-AI redaction strips email addresses, phone numbers, and ID patterns before prompts are sent.</li>
            <li>Every Firestore collection enforces strict <span className="font-mono text-[#0F172A]">ownerId == request.auth.uid</span> isolation and verified-email writes.</li>
            <li>Friday syntheses send only the rolling 7-day window rather than full historical archives.</li>
          </ul>
        </section>
      </div>
    </div>
  );
};
