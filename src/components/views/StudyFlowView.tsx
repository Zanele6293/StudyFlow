import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import * as pdfjsLib from 'pdfjs-dist';
import {
  BookOpen,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { VisualDiagramPanel } from '../VisualDiagramPanel';
import { StudyPlanPanel } from '../StudyPlanPanel';
import { CornerBotanicalAccent } from '../CornerBotanicalAccent';
import type {
  ActionItemRecord,
  PlannerThemeId,
  StudyMode,
  StudyNoteRecord,
  StudyPlanResponse,
  StudyPlanTask,
  StudySourceType,
  VisualDiagram,
} from '../../types';

// Configure pdf.js worker via unpkg CDN matching installed version (browser-only single-page reading)
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

interface StudyFlowViewProps {
  theme: PlannerThemeId;
  studyNotes: StudyNoteRecord[];
  actionItems: ActionItemRecord[];
  onSaveStudyNote: (params: {
    title: string;
    sourceType: StudySourceType;
    sourceRef: string;
    pageNumber: number;
    totalPages: number;
    mode: StudyMode;
    tag: string;
    markdown: string;
    visualDiagram: VisualDiagram;
    actionItems: Array<{ task: string; owner: string; dueDate: string }>;
  }) => Promise<string>;
  onDeleteStudyNote: (id: string) => void;
  onToggleActionItem: (item: ActionItemRecord) => void;
  onDeleteActionItem: (id: string) => void;
  onAutoSlotAction: (item: ActionItemRecord) => void;
  onCreateBlock?: (params: {
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    tag: string;
  }) => Promise<void>;
  onShowToast: (msg: string) => void;
}

const DEFAULT_TAGS = ['#WeThinkCode', '#GroupProject', '#ExamPrep', '#Standup'];
const STUDY_PLAN_STORAGE_KEY = 'studyflow_active_study_plan';

function getDefaultDeadlineISO(daysAhead = 7): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadSavedStudyPlan(): StudyPlanResponse | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STUDY_PLAN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudyPlanResponse;
    if (!parsed || !Array.isArray(parsed.schedule) || !parsed.inputs) return null;
    return parsed;
  } catch {
    return null;
  }
}

function downloadMarkdown(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const StudyFlowView: React.FC<StudyFlowViewProps> = ({
  theme,
  studyNotes,
  actionItems,
  onSaveStudyNote,
  onDeleteStudyNote,
  onToggleActionItem,
  onDeleteActionItem,
  onAutoSlotAction,
  onCreateBlock,
  onShowToast,
}) => {
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedTagFilter, setSelectedTagFilter] = useState('all');

  // Input source state
  const [sourceType, setSourceType] = useState<StudySourceType>('pdf');
  const [mode, setMode] = useState<StudyMode>('concept');
  const [tag, setTag] = useState('#ExamPrep');
  const [titleHint, setTitleHint] = useState('');

  // Single-page PDF state
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfName, setPdfName] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [pdfText, setPdfText] = useState('');
  const [pdfScannedPngBase64, setPdfScannedPngBase64] = useState('');
  const [pdfScannedPreviewUrl, setPdfScannedPreviewUrl] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);

  // URL state
  const [urlInput, setUrlInput] = useState('');
  const [urlText, setUrlText] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);

  // Photo / Voice state
  const [photoBase64, setPhotoBase64] = useState('');
  const [photoMime, setPhotoMime] = useState('image/png');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [audioBase64, setAudioBase64] = useState('');
  const [audioMime, setAudioMime] = useState('audio/webm');
  const [audioPreviewUrl, setAudioPreviewUrl] = useState('');
  const [mediaFileName, setMediaFileName] = useState('');

  // Messy text state
  const [messyText, setMessyText] = useState('');

  // Active note / generation state
  const [activeNote, setActiveNote] = useState<StudyNoteRecord | null>(studyNotes[0] ?? null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Smart Study Plan Engine state (safe defaults matching prompt spec)
  const [isPlanMode, setIsPlanMode] = useState(false);
  const [planDeadline, setPlanDeadline] = useState(() => getDefaultDeadlineISO(7));
  const [planWindow, setPlanWindow] = useState('18:00 - 20:00');
  const [planMaxBlockMins, setPlanMaxBlockMins] = useState(35);
  const [planDailyCapHours, setPlanDailyCapHours] = useState(2);
  const [planKnownTopics, setPlanKnownTopics] = useState('');
  const [studyPlan, setStudyPlan] = useState<StudyPlanResponse | null>(() => loadSavedStudyPlan());

  const persistStudyPlan = (next: StudyPlanResponse | null) => {
    setStudyPlan(next);
    try {
      if (next) {
        window.localStorage.setItem(STUDY_PLAN_STORAGE_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(STUDY_PLAN_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  };

  // Keep activeNote synced to the most recent note when Firestore loads or when deleted
  useEffect(() => {
    if (studyNotes.length === 0) {
      if (activeNote !== null) setActiveNote(null);
      return;
    }
    if (!activeNote || !studyNotes.some((n) => n.id === activeNote.id)) {
      setActiveNote(studyNotes[0]);
    }
  }, [studyNotes, activeNote]);

  const activeSourceNote = activeNote ?? studyNotes[0] ?? null;

  const visibleActionItems = useMemo(() => {
    if (isPlanMode && studyPlan) return [];
    if (!activeSourceNote) return [];
    return actionItems.filter(
      (a) => !a.isCompleted && !a.scheduledBlockId && a.sourceNoteId === activeSourceNote.id,
    );
  }, [actionItems, activeSourceNote, isPlanMode, studyPlan]);

  const availableTags = useMemo(() => {
    const set = new Set<string>(DEFAULT_TAGS);
    for (const n of studyNotes) if (n.tag) set.add(n.tag);
    return Array.from(set);
  }, [studyNotes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return studyNotes.filter((n) => {
      if (selectedTagFilter !== 'all' && n.tag !== selectedTagFilter) return false;
      if (q && !n.title.toLowerCase().includes(q) && !n.markdown.toLowerCase().includes(q) && !n.tag.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [studyNotes, search, selectedTagFilter]);

  const loadSinglePdfPage = async (docProxy: pdfjsLib.PDFDocumentProxy, targetPage: number, fileName: string) => {
    setPdfLoading(true);
    setError('');
    try {
      const page = await docProxy.getPage(targetPage);
      const textContent = await page.getTextContent();
      const extracted = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      setPageNumber(targetPage);
      setPdfText(extracted);

      // Automatic single-page PNG rendering fallback when page is scanned / image-only
      if (extracted.length < 40) {
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          const dataUrl = canvas.toDataURL('image/png');
          setPdfScannedPreviewUrl(dataUrl);
          setPdfScannedPngBase64(dataUrl.split(',')[1] || '');
        }
      } else {
        setPdfScannedPreviewUrl('');
        setPdfScannedPngBase64('');
      }

      // If a saved note already exists for this PDF page, show it automatically
      const existing = studyNotes.find(
        (n) => n.sourceType === 'pdf' && n.sourceRef === fileName && n.pageNumber === targetPage,
      );
      if (existing) setActiveNote(existing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read that PDF page.');
    } finally {
      setPdfLoading(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfLoading(true);
    setError('');
    try {
      const buffer = await file.arrayBuffer();
      const docProxy = await pdfjsLib.getDocument({ data: buffer }).promise;
      pdfDocRef.current = docProxy;
      setPdfName(file.name);
      setTotalPages(docProxy.numPages);
      setTitleHint(file.name.replace(/\.pdf$/i, ''));
      await loadSinglePdfPage(docProxy, 1, file.name);
      onShowToast(`Loaded ${file.name} (${docProxy.numPages} pages · reading 1 page at a time).`);
    } catch {
      setError('Could not open that PDF. Please choose a valid, unencrypted PDF file.');
    } finally {
      setPdfLoading(false);
    }
  };

  const handleFetchUrl = async () => {
    if (!urlInput.trim()) return;
    setUrlLoading(true);
    setError('');
    try {
      const res = await fetch('/api/extract/url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not extract URL text.');
      setUrlText(data.text || '');
      if (!titleHint) setTitleHint(data.title || '');
      onShowToast(`Extracted ${data.wordCount} clean words from article.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch that URL.');
    } finally {
      setUrlLoading(false);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceType('photo');
    setMediaFileName(file.name);
    setPhotoMime(file.type || 'image/png');
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      setPhotoPreviewUrl(dataUrl);
      setPhotoBase64(dataUrl.split(',')[1] || '');
    };
    reader.readAsDataURL(file);
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceType('voice');
    setMediaFileName(file.name);
    setAudioMime(file.type || 'audio/mp3');
    const url = URL.createObjectURL(file);
    setAudioPreviewUrl(url);
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      setAudioBase64(dataUrl.split(',')[1] || '');
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async () => {
    setError('');
    const payload: Record<string, unknown> = {
      sourceType,
      mode,
      title: titleHint,
      tag,
      sanitizePII: true,
    };

    if (sourceType === 'pdf') {
      if (!pdfName || (!pdfText && !pdfScannedPngBase64)) {
        setError('Upload a PDF file first so the current page can be read.');
        return;
      }
      payload.textContent = pdfText;
      payload.pageNumber = pageNumber;
      if (pdfScannedPngBase64) {
        payload.imageBase64 = pdfScannedPngBase64;
        payload.imageMimeType = 'image/png';
      }
    } else if (sourceType === 'url') {
      if (!urlText.trim()) {
        setError('Fetch a web URL first before generating notes.');
        return;
      }
      payload.textContent = urlText;
    } else if (sourceType === 'photo') {
      if (!photoBase64) {
        setError('Upload a photo of handwritten notes or slides first.');
        return;
      }
      payload.imageBase64 = photoBase64;
      payload.imageMimeType = photoMime;
    } else if (sourceType === 'voice') {
      if (!audioBase64) {
        setError('Upload a voice note or lecture recording first.');
        return;
      }
      payload.audioBase64 = audioBase64;
      payload.audioMimeType = audioMime;
    } else {
      if (messyText.trim().length < 8) {
        setError('Paste your messy notes or meeting transcript first.');
        return;
      }
      payload.textContent = messyText.trim();
    }

    setGenerating(true);
    try {
      if (isPlanMode) {
        const planRes = await fetch('/api/studyflow/study-plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            deadline: planDeadline || getDefaultDeadlineISO(7),
            studyWindow: planWindow.trim() || '18:00 - 20:00',
            maxBlockMins: Number(planMaxBlockMins) || 35,
            dailyCapHours: Number(planDailyCapHours) || 2,
            knownTopics: planKnownTopics.trim() || 'None',
          }),
        });
        const planData = await planRes.json();
        if (!planRes.ok) throw new Error(planData.error || 'Could not generate study plan.');
        persistStudyPlan(planData as StudyPlanResponse);
        const count = (planData.schedule || []).reduce(
          (sum: number, d: { tasks?: unknown[] }) => sum + (d.tasks?.length || 0),
          0,
        );
        onShowToast(`Generated calm study plan with ${count} bite-sized blocks.`);
        return;
      }

      const res = await fetch('/api/studyflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate grounded study notes.');

      const chosenTag = tag || data.suggestedTag || '#ExamPrep';
      const sourceRef =
        sourceType === 'pdf'
          ? pdfName
          : sourceType === 'url'
            ? urlInput.trim()
            : sourceType === 'photo' || sourceType === 'voice'
              ? mediaFileName
              : 'Direct Paste';

      const newId = await onSaveStudyNote({
        title: data.title,
        sourceType,
        sourceRef,
        pageNumber: sourceType === 'pdf' ? pageNumber : 0,
        totalPages: sourceType === 'pdf' ? totalPages : 0,
        mode,
        tag: chosenTag,
        markdown: data.markdown,
        visualDiagram: data.visualDiagram,
        actionItems: data.actionItems || [],
      });

      setActiveNote({
        id: newId,
        ownerId: '',
        title: data.title,
        sourceType,
        sourceRef,
        pageNumber: sourceType === 'pdf' ? pageNumber : 0,
        totalPages: sourceType === 'pdf' ? totalPages : 0,
        mode,
        tag: chosenTag,
        markdown: data.markdown,
        visualDiagram: data.visualDiagram,
        createdAtMs: Date.now(),
      });
      onShowToast(
        data.actionItems?.length
          ? `Saved note & added ${data.actionItems.length} action items to your inbox.`
          : 'Grounded study note & diagram saved.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate study note.');
    } finally {
      setGenerating(false);
    }
  };

  const handleAddPlanTaskToTimetable = async (date: string, task: StudyPlanTask) => {
    if (!onCreateBlock) {
      onShowToast('Timetable scheduling is unavailable right now.');
      return;
    }
    await onCreateBlock({
      title: `${task.title} (${task.priority})`,
      date,
      startTime: task.start_time,
      endTime: task.end_time,
      tag: tag || '#ExamPrep',
    });
    if (studyPlan) {
      persistStudyPlan({
        ...studyPlan,
        schedule: studyPlan.schedule.map((d) =>
          d.date !== date
            ? d
            : { ...d, tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, scheduled: true } : t)) },
        ),
      });
    }
    onShowToast(`Added "${task.title}" to Smart Timetable (${date} ${task.start_time}).`);
  };

  const handleAddAllPlanTasksToTimetable = async () => {
    if (!onCreateBlock || !studyPlan) return;
    let added = 0;
    const nextSchedule = [];
    for (const day of studyPlan.schedule) {
      const nextTasks = [];
      for (const task of day.tasks) {
        if (!task.scheduled) {
          await onCreateBlock({
            title: `${task.title} (${task.priority})`,
            date: day.date,
            startTime: task.start_time,
            endTime: task.end_time,
            tag: tag || '#ExamPrep',
          });
          added++;
          nextTasks.push({ ...task, scheduled: true });
        } else {
          nextTasks.push(task);
        }
      }
      nextSchedule.push({ ...day, tasks: nextTasks });
    }
    persistStudyPlan({ ...studyPlan, schedule: nextSchedule });
    onShowToast(
      added > 0
        ? `Added ${added} bite-sized study ${added === 1 ? 'block' : 'blocks'} to Smart Timetable.`
        : 'All study blocks are already on your timetable.',
    );
  };

  const handleCopyMarkdown = async () => {
    if (!activeNote) return;
    await navigator.clipboard.writeText(`# ${activeNote.title}\n\n${activeNote.markdown}`);
    onShowToast('Copied Markdown notes to clipboard.');
  };

  const handleExportCurrent = () => {
    if (!activeNote) return;
    const suffix = activeNote.pageNumber > 0 ? `-page-${activeNote.pageNumber}` : '';
    downloadMarkdown(
      `${activeNote.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${suffix}.md`,
      `# ${activeNote.title}\n\nSource: ${activeNote.sourceRef}${activeNote.pageNumber > 0 ? ` (Page ${activeNote.pageNumber})` : ''} · Tag: ${activeNote.tag}\n\n${activeNote.markdown}`,
    );
  };

  const handleExportAllPdfPages = () => {
    const targetRef = activeNote?.sourceType === 'pdf' ? activeNote.sourceRef : pdfName;
    if (!targetRef) {
      onShowToast('Select or upload a PDF with saved pages first.');
      return;
    }
    const pages = studyNotes
      .filter((n) => n.sourceType === 'pdf' && n.sourceRef === targetRef)
      .sort((a, b) => a.pageNumber - b.pageNumber);
    if (pages.length === 0) {
      onShowToast('No saved pages found for that PDF yet.');
      return;
    }
    const combined = pages
      .map((p) => `# Page ${p.pageNumber}: ${p.title}\n\n${p.markdown}`)
      .join('\n\n---\n\n');
    downloadMarkdown(`${targetRef.replace(/\.pdf$/i, '')}-study-guide.md`, combined);
    onShowToast(`Exported ${pages.length} saved PDF pages as one Markdown guide.`);
  };

  const handleExportFiltered = () => {
    if (filteredNotes.length === 0) {
      onShowToast('No filtered notes to export.');
      return;
    }
    const combined = filteredNotes
      .map((n) => `# ${n.title}\n*Tag: ${n.tag} · Mode: ${n.mode}*\n\n${n.markdown}`)
      .join('\n\n---\n\n');
    downloadMarkdown(`studyflow-notes-${selectedTagFilter.replace('#', '')}.md`, combined);
    onShowToast(`Exported ${filteredNotes.length} notes.`);
  };

  return (
    <div className="relative space-y-6">
      <CornerBotanicalAccent theme={theme} className="w-28 h-28 fixed top-14 right-0 z-0 hidden sm:block" />

      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 relative z-10">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLibraryOpen((v) => !v)}
              className="p-1.5 rounded-lg border transition-colors"
              style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              aria-label="Toggle library sidebar"
              title="Toggle Library & Action Inbox"
            >
              {libraryOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: 'var(--sf-ink)' }}>
              StudyFlow Companion
            </h1>
          </div>
          <p className="text-sm" style={{ color: 'var(--sf-muted)' }}>
            One-page-at-a-time grounded study notes, automatic SVG concept diagrams, and extracted action items.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportAllPdfPages}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF Guide
          </button>
          <button
            type="button"
            onClick={handleExportFiltered}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
          >
            <Download className="w-3.5 h-3.5" />
            Export Filtered
          </button>
        </div>
      </div>

      {/* Main Layout: Collapsible Library + Split Reader / Study Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 relative z-10 items-start">
        {libraryOpen && (
          <aside className="lg:col-span-3 space-y-4">
            {/* Search & Subject Tags */}
            <div
              className="rounded-xl border p-4 space-y-3"
              style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
            >
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--sf-muted)' }} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search saved notes..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border focus:outline-none"
                  style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedTagFilter('all')}
                  className="px-2 py-1 text-[11px] font-medium rounded-md border transition-colors"
                  style={{
                    backgroundColor: selectedTagFilter === 'all' ? 'var(--sf-accent)' : 'var(--sf-elevated)',
                    color: selectedTagFilter === 'all' ? 'var(--sf-accent-ink)' : 'var(--sf-muted)',
                    borderColor: selectedTagFilter === 'all' ? 'var(--sf-accent)' : 'var(--sf-border)',
                  }}
                >
                  All
                </button>
                {availableTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSelectedTagFilter(t)}
                    className="px-2 py-1 text-[11px] font-medium rounded-md border transition-colors"
                    style={{
                      backgroundColor: selectedTagFilter === t ? 'var(--sf-accent)' : 'var(--sf-elevated)',
                      color: selectedTagFilter === t ? 'var(--sf-accent-ink)' : 'var(--sf-muted)',
                      borderColor: selectedTagFilter === t ? 'var(--sf-accent)' : 'var(--sf-border)',
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                {filteredNotes.length === 0 ? (
                  <p className="text-xs py-4 text-center" style={{ color: 'var(--sf-muted)' }}>
                    No saved notes yet.
                  </p>
                ) : (
                  filteredNotes.map((n) => (
                    <div
                      key={n.id}
                      className="group flex items-start justify-between gap-2 p-2 rounded-lg border cursor-pointer transition-colors"
                      style={{
                        backgroundColor: !isPlanMode && activeNote?.id === n.id ? 'var(--sf-accent-tint)' : 'var(--sf-elevated)',
                        borderColor: !isPlanMode && activeNote?.id === n.id ? 'var(--sf-accent)' : 'var(--sf-border)',
                      }}
                      onClick={() => {
                        setActiveNote(n);
                        setIsPlanMode(false);
                      }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate" style={{ color: 'var(--sf-ink)' }}>
                          {n.title}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--sf-muted)' }}>
                          {n.tag} {n.pageNumber > 0 ? `· p.${n.pageNumber}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteStudyNote(n.id);
                          if (activeNote?.id === n.id) setActiveNote(null);
                        }}
                        className="p-1 opacity-60 hover:opacity-100 rounded"
                        style={{ color: 'var(--sf-muted)' }}
                        aria-label={`Delete ${n.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Unscheduled Action Items Inbox (Latest / Active Source Only) */}
            <div
              className="rounded-xl border p-4 space-y-3"
              style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
            >
              <div className="space-y-0.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--sf-muted)' }}>
                    Action Items Inbox
                  </h2>
                  <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--sf-accent)' }}>
                    {visibleActionItems.length}
                  </span>
                </div>
                {!isPlanMode && activeSourceNote && (
                  <p className="text-[11px] truncate" style={{ color: 'var(--sf-muted)' }}>
                    From: {activeSourceNote.title}
                  </p>
                )}
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {visibleActionItems.length === 0 ? (
                  <p className="text-xs py-3 text-center" style={{ color: 'var(--sf-muted)' }}>
                    {isPlanMode && studyPlan
                      ? 'Scheduled study blocks clear from your plan automatically.'
                      : activeSourceNote
                        ? 'No unscheduled action items left for this source.'
                        : 'Tasks extracted from your latest source appear here automatically.'}
                  </p>
                ) : (
                  visibleActionItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg border space-y-1.5"
                      style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleActionItem(item)}
                          className="mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'transparent',
                            borderColor: 'var(--sf-border)',
                            color: 'transparent',
                          }}
                          aria-label={`Complete ${item.task}`}
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-xs font-medium leading-snug"
                            style={{ color: 'var(--sf-ink)' }}
                          >
                            {item.task}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>
                            {item.owner} · {item.dueDate}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteActionItem(item.id)}
                          className="p-0.5 opacity-60 hover:opacity-100"
                          style={{ color: 'var(--sf-muted)' }}
                          aria-label="Delete action item"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAutoSlotAction(item)}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-1 text-[11px] font-medium rounded-md border transition-colors"
                        style={{
                          backgroundColor: 'var(--sf-surface)',
                          color: 'var(--sf-accent)',
                          borderColor: 'var(--sf-border)',
                        }}
                      >
                        <CalendarPlus className="w-3 h-3" />
                        Auto-Slot into Free Time
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>
        )}

        {/* Center/Right Workspace Split */}
        <div className={`${libraryOpen ? 'lg:col-span-9' : 'lg:col-span-12'} grid grid-cols-1 xl:grid-cols-12 gap-5`}>
          {/* Input Reader Panel */}
          <section
            className="xl:col-span-5 rounded-xl border overflow-hidden flex flex-col"
            style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
          >
            {/* Source Type Tabs */}
            <div
              className="p-2 border-b grid grid-cols-4 gap-1"
              style={{ borderColor: 'var(--sf-border)', backgroundColor: 'var(--sf-cell)' }}
            >
              {(
                [
                  { id: 'pdf', label: 'PDF 1p', icon: FileText },
                  { id: 'url', label: 'URL', icon: Globe },
                  { id: 'photo', label: 'Media', icon: ImageIcon },
                  { id: 'text', label: 'Text', icon: BookOpen },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = sourceType === tab.id || (tab.id === 'photo' && sourceType === 'voice');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setSourceType(tab.id);
                      setError('');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'var(--sf-elevated)' : 'transparent',
                      color: active ? 'var(--sf-ink)' : 'var(--sf-muted)',
                    }}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 space-y-4 flex-1 flex flex-col">
              {/* Source Reader Body */}
              {sourceType === 'pdf' && (
                <div className="space-y-3 flex-1 flex flex-col">
                  <label
                    className="flex flex-col items-center justify-center gap-1.5 p-4 border border-dashed rounded-lg cursor-pointer text-center"
                    style={{ borderColor: 'var(--sf-accent-soft)', backgroundColor: 'var(--sf-elevated)' }}
                  >
                    <Upload className="w-4 h-4" style={{ color: 'var(--sf-accent)' }} />
                    <span className="text-xs font-medium" style={{ color: 'var(--sf-ink)' }}>
                      {pdfName ? `${pdfName} (Replace PDF)` : 'Upload Study PDF (1 Page at a Time)'}
                    </span>
                    <input type="file" accept="application/pdf" className="hidden" onChange={handlePdfUpload} />
                  </label>

                  {totalPages > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={pageNumber <= 1 || pdfLoading}
                        onClick={() => pdfDocRef.current && void loadSinglePdfPage(pdfDocRef.current, pageNumber - 1, pdfName)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border disabled:opacity-40"
                        style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Previous
                      </button>
                      <span className="text-xs font-mono font-semibold tabular-nums" style={{ color: 'var(--sf-ink)' }}>
                        Page {pageNumber} of {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={pageNumber >= totalPages || pdfLoading}
                        onClick={() => pdfDocRef.current && void loadSinglePdfPage(pdfDocRef.current, pageNumber + 1, pdfName)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border disabled:opacity-40"
                        style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {pdfLoading ? (
                    <div className="py-8 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--sf-muted)' }}>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Reading single page...
                    </div>
                  ) : pdfScannedPreviewUrl ? (
                    <div className="space-y-2">
                      <div className="text-[11px]" style={{ color: 'var(--sf-accent)' }}>
                        Scanned page detected — rendered image fallback ready for multimodal reading.
                      </div>
                      <img
                        src={pdfScannedPreviewUrl}
                        alt={`PDF page ${pageNumber}`}
                        className="w-full max-h-64 object-contain rounded-lg border"
                        style={{ borderColor: 'var(--sf-border)' }}
                      />
                    </div>
                  ) : (
                    <textarea
                      value={pdfText}
                      onChange={(e) => setPdfText(e.target.value)}
                      rows={8}
                      placeholder="Extracted text for the active single PDF page appears here..."
                      className="w-full flex-1 rounded-lg border p-3 text-xs leading-relaxed focus:outline-none"
                      style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                    />
                  )}
                </div>
              )}

              {sourceType === 'url' && (
                <div className="space-y-3 flex-1 flex flex-col">
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://docs.python.org/3/..."
                      className="flex-1 rounded-lg border px-3 py-2 text-xs focus:outline-none"
                      style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                    />
                    <button
                      type="button"
                      onClick={handleFetchUrl}
                      disabled={urlLoading}
                      className="px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
                      style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
                    >
                      {urlLoading ? 'Fetching...' : 'Read URL'}
                    </button>
                  </div>
                  <textarea
                    value={urlText}
                    onChange={(e) => setUrlText(e.target.value)}
                    rows={9}
                    placeholder="Clean article or documentation text (ads & menus stripped) appears here..."
                    className="w-full flex-1 rounded-lg border p-3 text-xs leading-relaxed focus:outline-none"
                    style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                  />
                </div>
              )}

              {(sourceType === 'photo' || sourceType === 'voice') && (
                <div className="space-y-3 flex-1">
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className="flex flex-col items-center justify-center gap-1 p-3 border border-dashed rounded-lg cursor-pointer text-center"
                      style={{
                        borderColor: sourceType === 'photo' ? 'var(--sf-accent)' : 'var(--sf-border)',
                        backgroundColor: 'var(--sf-elevated)',
                      }}
                    >
                      <ImageIcon className="w-4 h-4" style={{ color: 'var(--sf-accent)' }} />
                      <span className="text-[11px] font-medium" style={{ color: 'var(--sf-ink)' }}>
                        Upload Photo
                      </span>
                      <span className="text-[10px]" style={{ color: 'var(--sf-muted)' }}>JPG, PNG, WEBP</span>
                      <input type="file" accept=".jpg,.jpeg,.png,.webp" className="hidden" onChange={handlePhotoUpload} />
                    </label>
                    <label
                      className="flex flex-col items-center justify-center gap-1 p-3 border border-dashed rounded-lg cursor-pointer text-center"
                      style={{
                        borderColor: sourceType === 'voice' ? 'var(--sf-accent)' : 'var(--sf-border)',
                        backgroundColor: 'var(--sf-elevated)',
                      }}
                    >
                      <Mic className="w-4 h-4" style={{ color: 'var(--sf-accent)' }} />
                      <span className="text-[11px] font-medium" style={{ color: 'var(--sf-ink)' }}>
                        Upload Audio
                      </span>
                      <span className="text-[10px]" style={{ color: 'var(--sf-muted)' }}>MP3, WAV, M4A, WEBM</span>
                      <input type="file" accept=".mp3,.wav,.m4a,.ogg,.webm,audio/*" className="hidden" onChange={handleAudioUpload} />
                    </label>
                  </div>

                  {photoPreviewUrl && sourceType === 'photo' && (
                    <img
                      src={photoPreviewUrl}
                      alt="Uploaded study note preview"
                      className="w-full max-h-60 object-contain rounded-lg border"
                      style={{ borderColor: 'var(--sf-border)' }}
                    />
                  )}

                  {audioPreviewUrl && sourceType === 'voice' && (
                    <div
                      className="p-3 rounded-lg border space-y-2"
                      style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
                    >
                      <div className="text-xs font-medium truncate" style={{ color: 'var(--sf-ink)' }}>
                        {mediaFileName}
                      </div>
                      <audio controls src={audioPreviewUrl} className="w-full h-9" />
                    </div>
                  )}
                </div>
              )}

              {sourceType === 'text' && (
                <textarea
                  value={messyText}
                  onChange={(e) => setMessyText(e.target.value)}
                  rows={10}
                  placeholder="Paste raw stand-up transcripts, messy lecture notes, or meeting brain dumps..."
                  className="w-full flex-1 rounded-lg border p-3 text-xs leading-relaxed focus:outline-none"
                  style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                />
              )}

              {/* Mode, Tag & Generate Controls */}
              <div className="pt-3 border-t space-y-3" style={{ borderColor: 'var(--sf-border)' }}>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--sf-cell)' }}>
                  {(
                    [
                      { id: 'concept', label: 'Concept' },
                      { id: 'spec', label: 'Spec & Code' },
                      { id: 'actions', label: 'Actions' },
                    ] as const
                  ).map((m) => {
                    const active = !isPlanMode && mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setIsPlanMode(false);
                          setMode(m.id);
                        }}
                        className="py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap"
                        style={{
                          backgroundColor: active ? 'var(--sf-elevated)' : 'transparent',
                          color: active ? 'var(--sf-ink)' : 'var(--sf-muted)',
                        }}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setIsPlanMode(true)}
                    className="py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: isPlanMode ? 'var(--sf-elevated)' : 'transparent',
                      color: isPlanMode ? 'var(--sf-accent)' : 'var(--sf-muted)',
                    }}
                  >
                    Study Plan
                  </button>
                </div>

                {isPlanMode && (
                  <div
                    className="rounded-lg border p-3 space-y-2.5 text-xs"
                    style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>Target Deadline</span>
                        <input
                          type="date"
                          value={planDeadline}
                          onChange={(e) => setPlanDeadline(e.target.value)}
                          className="w-full rounded-md border px-2 py-1 text-xs tabular-nums"
                          style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>Study Window</span>
                        <input
                          type="text"
                          value={planWindow}
                          onChange={(e) => setPlanWindow(e.target.value)}
                          placeholder="18:00 - 20:00"
                          className="w-full rounded-md border px-2 py-1 text-xs font-mono"
                          style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>Max Block (mins)</span>
                        <input
                          type="number"
                          min={15}
                          max={60}
                          value={planMaxBlockMins}
                          onChange={(e) => setPlanMaxBlockMins(Number(e.target.value))}
                          className="w-full rounded-md border px-2 py-1 text-xs font-mono tabular-nums"
                          style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>Daily Cap (hours)</span>
                        <input
                          type="number"
                          min={0.5}
                          max={8}
                          step={0.5}
                          value={planDailyCapHours}
                          onChange={(e) => setPlanDailyCapHours(Number(e.target.value))}
                          className="w-full rounded-md border px-2 py-1 text-xs font-mono tabular-nums"
                          style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                        />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>Already Mastered (Light Review Only)</span>
                      <input
                        type="text"
                        value={planKnownTopics}
                        onChange={(e) => setPlanKnownTopics(e.target.value)}
                        placeholder="None"
                        className="w-full rounded-md border px-2 py-1 text-xs"
                        style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                      />
                    </label>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={titleHint}
                    onChange={(e) => setTitleHint(e.target.value)}
                    placeholder="Optional title hint"
                    className="rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                  />
                  <select
                    value={tag}
                    onChange={(e) => setTag(e.target.value)}
                    className="rounded-lg border px-2 py-1.5 text-xs focus:outline-none"
                    style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                  >
                    {availableTags.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                {error && <p className="text-xs text-[#B91C1C]">{error}</p>}

                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={generating}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold rounded-lg transition-opacity disabled:opacity-60"
                  style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
                >
                  {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {generating
                    ? isPlanMode
                      ? 'Building Calm Study Plan...'
                      : 'Generating Grounded Note & Diagram...'
                    : isPlanMode
                      ? 'Generate Day-by-Day Study Plan'
                      : 'Generate Note & SVG Diagram'}
                </button>
              </div>
            </div>
          </section>

          {/* Grounded Markdown Output + Interactive Visual Diagram */}
          <section className="xl:col-span-7 space-y-5">
            {isPlanMode && studyPlan ? (
              <StudyPlanPanel
                plan={studyPlan}
                onUpdatePlan={persistStudyPlan}
                onAddTaskToTimetable={handleAddPlanTaskToTimetable}
                onAddAllToTimetable={handleAddAllPlanTasksToTimetable}
                onShowToast={onShowToast}
              />
            ) : isPlanMode ? (
              <div
                className="rounded-xl border p-12 text-center space-y-3"
                style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
              >
                <CalendarPlus className="w-6 h-6 mx-auto" style={{ color: 'var(--sf-accent)' }} />
                <div className="space-y-1 max-w-md mx-auto">
                  <h2 className="text-base font-semibold" style={{ color: 'var(--sf-ink)' }}>
                    Ready to build a calm study plan
                  </h2>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--sf-muted)' }}>
                    Provide a PDF page, URL, photo, voice memo, or notes on the left, tweak your deadline and daily cap (safe defaults prefilled), and generate bite-sized blocks with 5-minute GPS reminders.
                  </p>
                </div>
              </div>
            ) : activeNote ? (
              <>
                <div
                  className="rounded-xl border overflow-hidden"
                  style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
                >
                  <div
                    className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2"
                    style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
                  >
                    <div className="min-w-0">
                      <h2 className="text-base font-bold truncate" style={{ color: 'var(--sf-ink)' }}>
                        {activeNote.title}
                      </h2>
                      <div className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>
                        {activeNote.tag} · {activeNote.mode} mode · {activeNote.sourceType.toUpperCase()}
                        {activeNote.pageNumber > 0 ? ` · Page ${activeNote.pageNumber}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyMarkdown}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border"
                        style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={handleExportCurrent}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border"
                        style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                      >
                        <Download className="w-3.5 h-3.5" />
                        .md
                      </button>
                    </div>
                  </div>
                  <div className="p-5 sf-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeNote.markdown}</ReactMarkdown>
                  </div>
                </div>

                <VisualDiagramPanel diagram={activeNote.visualDiagram} onDownloadNotice={onShowToast} />
              </>
            ) : (
              <div
                className="rounded-xl border p-12 text-center space-y-3"
                style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
              >
                <BookOpen className="w-6 h-6 mx-auto" style={{ color: 'var(--sf-accent)' }} />
                <div className="space-y-1 max-w-md mx-auto">
                  <h2 className="text-base font-semibold" style={{ color: 'var(--sf-ink)' }}>
                    Ready for grounded study notes
                  </h2>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--sf-muted)' }}>
                    Choose a PDF page, web article URL, handwritten photo, voice memo, or messy transcript on the left, then pick Concept, Spec & Code, or Action Items mode.
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
