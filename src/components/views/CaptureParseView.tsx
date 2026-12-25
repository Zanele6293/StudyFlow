import React, { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck, Trash2, Wand2, Plus } from 'lucide-react';
import { VoiceInputButton } from '../VoiceInputButton';
import { redactSensitiveText } from '../../lib/privacy';
import { getTodayISO } from '../../lib/bufferEngine';
import type { InputMode, NoteRecord, ParsedTaskDraft, PriorityLevel } from '../../types';

interface CaptureParseViewProps {
  notes: NoteRecord[];
  onSaveParsed: (params: {
    title: string;
    rawText: string;
    summary: string;
    inputMode: InputMode;
    privacySanitized: boolean;
    tasks: ParsedTaskDraft[];
  }) => Promise<void>;
  onDeleteNote: (noteId: string) => void;
}

const SAMPLE_PROMPT =
  'Meeting with Liam and Priya about CS301 database project. I need to write the B-tree indexing benchmarks by Friday and fix the broken seed script tomorrow morning. Ask Priya (priya@university.edu) to review our ER diagram by Thursday. Also skim Chapter 6 before next Monday seminar.';

export const CaptureParseView: React.FC<CaptureParseViewProps> = ({
  notes,
  onSaveParsed,
  onDeleteNote,
}) => {
  const [rawText, setRawText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [inputMode, setInputMode] = useState<InputMode>('text');
  const [sanitizePII, setSanitizePII] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [draftTitle, setDraftTitle] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftTasks, setDraftTasks] = useState<ParsedTaskDraft[]>([]);
  const [hasDraft, setHasDraft] = useState(false);

  const privacyPreview = useMemo(() => redactSensitiveText(rawText), [rawText]);

  const handleVoiceTranscript = (chunk: string, isFinal: boolean) => {
    setInputMode('voice');
    if (isFinal) {
      setInterimText('');
      setRawText((prev) => `${prev}${prev.trim() ? ' ' : ''}${chunk}`);
    } else {
      setInterimText(chunk);
    }
  };

  const handleParse = async () => {
    const text = rawText.trim();
    if (text.length < 5) {
      setError('Enter or dictate a short note before parsing.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setParsing(true);
    try {
      const res = await fetch('/api/ai/parse-note', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: text,
          inputMode,
          sanitizePII,
          currentDate: getTodayISO(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not parse note.');

      setDraftTitle(data.title || 'Captured Note');
      setDraftSummary(data.summary || '');
      setDraftTasks(Array.isArray(data.tasks) ? data.tasks : []);
      setHasDraft(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse note right now.');
    } finally {
      setParsing(false);
    }
  };

  const handleUpdateDraftTask = <K extends keyof ParsedTaskDraft>(
    idx: number,
    key: K,
    value: ParsedTaskDraft[K],
  ) => {
    setDraftTasks((prev) => prev.map((item, i) => (i === idx ? { ...item, [key]: value } : item)));
  };

  const handleRemoveDraftTask = (idx: number) => {
    setDraftTasks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddEmptyDraftTask = () => {
    setDraftTasks((prev) => [
      ...prev,
      {
        title: '',
        notes: '',
        ownerName: 'Me',
        dueDate: getTodayISO(),
        zone: 'morning',
        difficulty: 3,
        priorityLevel: 'medium',
        estimatedMinutes: 30,
        sourceSnippet: '',
        priorityReason: '',
        tag: '',
      },
    ]);
  };

  const handleCommit = async () => {
    const cleaned = draftTasks.filter((t) => t.title.trim().length > 0);
    setSaving(true);
    setError('');
    try {
      await onSaveParsed({
        title: draftTitle || 'Captured Note',
        rawText: rawText.trim(),
        summary: draftSummary,
        inputMode,
        privacySanitized: sanitizePII,
        tasks: cleaned,
      });
      setRawText('');
      setInterimText('');
      setHasDraft(false);
      setDraftTasks([]);
      setDraftSummary('');
      setDraftTitle('');
      setInputMode('text');
      setSuccessMsg(`Saved note and centralized ${cleaned.length} actionable ${cleaned.length === 1 ? 'task' : 'tasks'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save note and tasks.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Capture & Parse Notes</h1>
        <p className="text-sm text-[#475569] max-w-2xl">
          Dump messy lecture transcripts, study chats, or voice notes. Gemini extracts a concise summary and structured tasks with owners, due dates, and suggested buffer zones.
        </p>
      </div>

      {/* Main input panel */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <VoiceInputButton
              compact
              idleLabel="Dictate Note"
              onTranscript={handleVoiceTranscript}
              onError={setError}
            />
            <button
              type="button"
              onClick={() => {
                setRawText(SAMPLE_PROMPT);
                setInputMode('text');
                setError('');
              }}
              className="px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F3F7] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Try Sample Text
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={sanitizePII}
              onChange={(e) => setSanitizePII(e.target.checked)}
              className="rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
            />
            <ShieldCheck className="w-4 h-4 text-[#15803D]" />
            <span>Redact emails & phone numbers before AI</span>
          </label>
        </div>

        <div className="p-6 space-y-4">
          <textarea
            value={rawText + (interimText ? ` ${interimText}` : '')}
            onChange={(e) => {
              setInterimText('');
              setRawText(e.target.value);
            }}
            rows={5}
            maxLength={15000}
            placeholder="Paste meeting notes, group chat dumps, or click Dictate Note to speak naturally..."
            className="w-full rounded-lg border border-[#D0D5DD] p-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-2">
              <span className="tabular-nums">{rawText.length} / 15,000 chars</span>
              {sanitizePII && privacyPreview.count > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#15803D] font-medium tabular-nums">
                    {privacyPreview.count} sensitive {privacyPreview.count === 1 ? 'identifier' : 'identifiers'} will be redacted
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Processed with store: false</span>
            </div>

            <button
              type="button"
              onClick={handleParse}
              disabled={parsing || rawText.trim().length < 5}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {parsing ? 'Parsing Note...' : 'Parse into Tasks'}
            </button>
          </div>

          {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
          {successMsg && (
            <div className="flex items-center gap-2 text-xs text-[#15803D] font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>
      </section>

      {/* Review & Edit Parsed Draft */}
      {hasDraft && (
        <section className="bg-white border border-[#1D4ED8]/30 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#0F172A]">Review Extracted Summary & Tasks</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddEmptyDraftTask}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Task
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Save Note & {draftTasks.length} Tasks
              </button>
            </div>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#475569]">Note Title</label>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div className="lg:col-span-2 space-y-1.5">
                <label className="text-xs font-medium text-[#475569]">Executive Summary</label>
                <textarea
                  value={draftSummary}
                  onChange={(e) => setDraftSummary(e.target.value)}
                  rows={2}
                  className="w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div className="border-t border-[#E4E7EC] pt-4 space-y-3">
              <div className="text-xs font-medium text-[#64748B]">Actionable Tasks Extracted</div>
              {draftTasks.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4">No tasks extracted yet. You can add one manually above.</p>
              ) : (
                <div className="divide-y divide-[#E4E7EC] border border-[#E4E7EC] rounded-lg">
                  {draftTasks.map((task, idx) => (
                    <div key={idx} className="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <div className="md:col-span-4 space-y-1">
                        <input
                          type="text"
                          value={task.title}
                          onChange={(e) => handleUpdateDraftTask(idx, 'title', e.target.value)}
                          placeholder="Task title"
                          className="w-full text-sm font-medium text-[#0F172A] border border-[#E4E7EC] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#1D4ED8]"
                        />
                        <input
                          type="text"
                          value={task.notes}
                          onChange={(e) => handleUpdateDraftTask(idx, 'notes', e.target.value)}
                          placeholder="Brief context"
                          className="w-full text-xs text-[#475569] border border-[#E4E7EC] rounded-md px-2.5 py-1 focus:outline-none focus:border-[#1D4ED8]"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <input
                            type="text"
                            value={task.tag || ''}
                            onChange={(e) => handleUpdateDraftTask(idx, 'tag', e.target.value)}
                            placeholder="#Tag"
                            className="w-24 text-[11px] text-[#475569] border border-[#E4E7EC] rounded-md px-2 py-0.5 focus:outline-none focus:border-[#1D4ED8]"
                          />
                          <input
                            type="text"
                            value={task.priorityReason || ''}
                            onChange={(e) => handleUpdateDraftTask(idx, 'priorityReason', e.target.value)}
                            placeholder="Priority reason (optional)"
                            className="flex-1 min-w-[140px] text-[11px] text-[#475569] border border-[#E4E7EC] rounded-md px-2 py-0.5 focus:outline-none focus:border-[#1D4ED8]"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={task.ownerName}
                        onChange={(e) => handleUpdateDraftTask(idx, 'ownerName', e.target.value)}
                        placeholder="Owner"
                        className="md:col-span-2 text-xs text-[#0F172A] border border-[#E4E7EC] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <input
                        type="date"
                        value={task.dueDate}
                        onChange={(e) => handleUpdateDraftTask(idx, 'dueDate', e.target.value)}
                        className="md:col-span-2 text-xs text-[#0F172A] border border-[#E4E7EC] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <select
                        value={task.zone}
                        onChange={(e) =>
                          handleUpdateDraftTask(idx, 'zone', e.target.value as 'morning' | 'afternoon' | 'evening')
                        }
                        className="md:col-span-2 text-xs text-[#0F172A] border border-[#E4E7EC] rounded-md px-2 py-1.5 bg-white focus:outline-none focus:border-[#1D4ED8]"
                      >
                        <option value="morning">Morning</option>
                        <option value="afternoon">Afternoon</option>
                        <option value="evening">Evening</option>
                      </select>
                      <div className="md:col-span-2 flex items-center justify-end gap-2">
                        <select
                          value={task.priorityLevel}
                          onChange={(e) =>
                            handleUpdateDraftTask(idx, 'priorityLevel', e.target.value as PriorityLevel)
                          }
                          className="text-xs text-[#0F172A] border border-[#E4E7EC] rounded-md px-2 py-1.5 bg-white focus:outline-none focus:border-[#1D4ED8]"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Med</option>
                          <option value="high">High</option>
                          <option value="critical">Crit</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftTask(idx)}
                          className="p-1.5 text-[#64748B] hover:text-[#B91C1C] rounded-md transition-colors"
                          aria-label="Remove task draft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Parsed Notes Archive */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#0F172A]">Captured Notes History</h2>
        {notes.length === 0 ? (
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 text-center text-sm text-[#64748B]">
            Your parsed summaries will appear here once you save your first note.
          </div>
        ) : (
          <div className="bg-white border border-[#E4E7EC] rounded-xl divide-y divide-[#E4E7EC]">
            {notes.map((note) => (
              <div key={note.id} className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#0F172A]">{note.title}</h3>
                    <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                    <span className="text-xs text-[#64748B] capitalize">{note.inputMode} input</span>
                    <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                    <span className="text-xs text-[#64748B] tabular-nums">
                      {note.extractedTaskCount} {note.extractedTaskCount === 1 ? 'task' : 'tasks'}
                    </span>
                    {note.privacySanitized && (
                      <>
                        <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                        <span className="text-xs text-[#15803D]">PII redacted</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm text-[#475569] leading-relaxed">{note.summary}</p>
                  <p className="text-xs text-[#64748B]">
                    {new Date(note.createdAtMs).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteNote(note.id)}
                  className="p-2 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors shrink-0"
                  aria-label={`Delete ${note.title}`}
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
