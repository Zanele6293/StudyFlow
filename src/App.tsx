import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  LayoutGrid,
  LogOut,
  Menu,
  Mic,
  Palette,
  Plus,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { auth, googleProvider, testFirestoreConnection } from './lib/firebase';
import {
  claimIdleBlockForTask,
  createManualTask,
  deleteNote,
  deleteReflection,
  deleteTask,
  dismissIdleBlock,
  ensureUserProfile,
  incrementUserCompletionStats,
  loadAllUserData,
  logNudgeEvent,
  rescheduleTaskToToday,
  saveParsedNoteAndTasks,
  saveReflection,
  saveWeeklySynthesis,
  scanAndCreateIdleBlocks,
  seedSampleWorkspace,
  setAutoTop3Tasks,
  toggleTaskPinnedTop3,
  updateTaskStatus,
  updateTaskZone,
} from './lib/dataService';
import { isOverdue } from './lib/bufferEngine';
import {
  computeFreeSlotsForDate,
  createStudyBlock,
  deleteActionItem,
  deleteStudyBlock,
  deleteStudyNote,
  loadStudyFlowData,
  minutesToTime,
  saveCalendarSettings,
  saveStudyNoteWithActions,
  timeToMinutes,
  toggleActionItem,
  updateStudyBlock,
} from './lib/studyflowService';
import { PLANNER_THEMES, applyTheme, getSavedTheme } from './lib/themes';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NudgeModal } from './components/NudgeModal';
import { StudyFlowView } from './components/views/StudyFlowView';
import { SmartTimetableView } from './components/views/SmartTimetableView';
import { BufferDashboardView } from './components/views/BufferDashboardView';
import { CaptureParseView } from './components/views/CaptureParseView';
import { AllTasksView } from './components/views/AllTasksView';
import { ProgressView } from './components/views/ProgressView';
import { FridayReflectionView } from './components/views/FridayReflectionView';
import { SchemaPrivacyView } from './components/views/SchemaPrivacyView';
import type {
  ActionItemRecord,
  BufferZone,
  CalendarSettingsRecord,
  EnergyLevel,
  ExternalAllDayEvent,
  ExternalCalendarEvent,
  IdleBlockRecord,
  InputMode,
  NavTab,
  NoteRecord,
  NudgeAction,
  NudgeEventRecord,
  NudgeReason,
  NudgeRecommendation,
  ParsedTaskDraft,
  PlannerThemeId,
  PriorityLevel,
  ReflectionRecord,
  StudyBlockRecord,
  StudyMode,
  StudyNoteRecord,
  StudySourceType,
  TaskRecord,
  UserProfile,
  VisualDiagram,
  WeeklySynthesisRecord,
} from './types';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'studyflow', label: 'StudyFlow Notes', icon: Sparkles },
  { id: 'timetable', label: 'Smart Timetable', icon: Calendar },
  { id: 'buffer', label: "Today's Buffer", icon: LayoutGrid },
  { id: 'capture', label: 'Capture & Parse', icon: Mic },
  { id: 'tasks', label: 'All Tasks', icon: CheckSquare },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'reflection', label: 'Friday Reflection', icon: BookOpen },
  { id: 'schema', label: 'Schema & Privacy', icon: Shield },
];

function getWeekBoundsISO(ref: Date): { startDate: string; endDate: string } {
  const d = new Date(ref);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  const start = new Date(d);
  const end = new Date(d);
  end.setDate(end.getDate() + 6);
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return { startDate: fmt(start), endDate: fmt(end) };
}

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function WorkspaceShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [theme, setTheme] = useState<PlannerThemeId>(() => getSavedTheme());
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('studyflow');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Cadence collections
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [idleBlocks, setIdleBlocks] = useState<IdleBlockRecord[]>([]);
  const [reflections, setReflections] = useState<ReflectionRecord[]>([]);
  const [syntheses, setSyntheses] = useState<WeeklySynthesisRecord[]>([]);
  const [nudges, setNudges] = useState<NudgeEventRecord[]>([]);

  // StudyFlow Companion collections
  const [studyNotes, setStudyNotes] = useState<StudyNoteRecord[]>([]);
  const [actionItems, setActionItems] = useState<ActionItemRecord[]>([]);
  const [studyBlocks, setStudyBlocks] = useState<StudyBlockRecord[]>([]);
  const [calendarSettings, setCalendarSettings] = useState<CalendarSettingsRecord>({
    uid: '',
    icsUrl: '',
    studyStartHour: '08:00',
    studyEndHour: '23:59',
    timezone: 'Africa/Johannesburg',
  });
  const [externalTimed, setExternalTimed] = useState<ExternalCalendarEvent[]>([]);
  const [externalAllDay, setExternalAllDay] = useState<ExternalAllDayEvent[]>([]);
  const [calendarSyncing, setCalendarSyncing] = useState(false);
  const lastAutoSyncRef = useRef<string>('');

  const [dataLoading, setDataLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [nudgeState, setNudgeState] = useState<{
    open: boolean;
    task: TaskRecord | null;
    reason: NudgeReason;
  }>({ open: false, task: null, reason: 'manual_boost' });

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3600);
  }, []);

  // Apply selected planner theme immediately & persist in localStorage
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Close theme menu on outside click
  useEffect(() => {
    if (!themeMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [themeMenuOpen]);

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshWorkspace = useCallback(async (currentUser: User) => {
    setDataLoading(true);
    try {
      const [userProfile, cadenceData, sfData] = await Promise.all([
        ensureUserProfile(currentUser),
        loadAllUserData(currentUser.uid),
        loadStudyFlowData(currentUser.uid),
      ]);
      setProfile(userProfile);
      setNotes(cadenceData.notes);
      setTasks(cadenceData.tasks);
      setIdleBlocks(cadenceData.idleBlocks);
      setReflections(cadenceData.reflections);
      setSyntheses(cadenceData.syntheses);
      setNudges(cadenceData.nudges);

      setStudyNotes(sfData.studyNotes);
      setActionItems(sfData.actionItems);
      setStudyBlocks(sfData.studyBlocks);
      setCalendarSettings(sfData.calendarSettings);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (user) {
      void refreshWorkspace(user);
    } else {
      lastAutoSyncRef.current = '';
      setProfile(null);
      setNotes([]);
      setTasks([]);
      setIdleBlocks([]);
      setReflections([]);
      setSyntheses([]);
      setNudges([]);
      setStudyNotes([]);
      setActionItems([]);
      setStudyBlocks([]);
      setCalendarSettings({
        uid: '',
        icsUrl: '',
        studyStartHour: '08:00',
        studyEndHour: '23:59',
        timezone: 'Africa/Johannesburg',
      });
      setExternalTimed([]);
      setExternalAllDay([]);
    }
  }, [authReady, user, refreshWorkspace]);

  const handleSyncCalendar = useCallback(
    async (opts: { icsUrl?: string; icsContent?: string; startDate: string; endDate: string }, silent = false) => {
      setCalendarSyncing(true);
      try {
        const res = await fetch('/api/calendar/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            icsUrl: opts.icsUrl ?? (opts.icsContent ? undefined : calendarSettings.icsUrl),
            icsContent: opts.icsContent,
            startDate: opts.startDate,
            endDate: opts.endDate,
            timezone: calendarSettings.timezone || 'Africa/Johannesburg',
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          timedEvents?: ExternalCalendarEvent[];
          allDayEvents?: ExternalAllDayEvent[];
        };
        if (!res.ok) {
          throw new Error(data.error || 'Could not sync calendar feed.');
        }
        const timed = Array.isArray(data.timedEvents) ? data.timedEvents : [];
        const allDay = Array.isArray(data.allDayEvents) ? data.allDayEvents : [];
        setExternalTimed(timed);
        setExternalAllDay(allDay);
        if (!silent) {
          if (timed.length === 0 && allDay.length === 0) {
            showToast('Calendar synced, but 0 events fall in this date range. Try another week.');
          } else {
            showToast(`Synced ${timed.length} timed and ${allDay.length} all-day calendar events.`);
          }
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Calendar sync failed.');
        }
      } finally {
        setCalendarSyncing(false);
      }
    },
    [calendarSettings.icsUrl, calendarSettings.timezone, showToast],
  );

  const handleManualCalendarSync = useCallback(
    (opts: { icsUrl?: string; icsContent?: string; startDate: string; endDate: string }) =>
      handleSyncCalendar(opts, false),
    [handleSyncCalendar],
  );

  // Automatically sync saved .ics URL once per session for current week
  useEffect(() => {
    if (!user || !calendarSettings.icsUrl) return;
    const { startDate, endDate } = getWeekBoundsISO(new Date());
    const key = `${user.uid}|${calendarSettings.icsUrl}|${startDate}|${endDate}`;
    if (lastAutoSyncRef.current === key) return;
    lastAutoSyncRef.current = key;
    void handleSyncCalendar({ icsUrl: calendarSettings.icsUrl, startDate, endDate }, true);
  }, [user, calendarSettings.icsUrl, handleSyncCalendar]);

  const handleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveTab('studyflow');
  };

  // --- StudyFlow Companion Handlers ---
  const handleSaveStudyNote = async (params: {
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
  }): Promise<string> => {
    if (!user) return '';
    const noteId = await saveStudyNoteWithActions({ ownerId: user.uid, ...params });
    await refreshWorkspace(user);
    showToast(
      params.actionItems.length > 0
        ? `Saved note & extracted ${params.actionItems.length} action ${params.actionItems.length === 1 ? 'item' : 'items'}.`
        : 'Study note saved to your library.',
    );
    return noteId;
  };

  const handleDeleteStudyNote = async (id: string) => {
    if (!user) return;
    await deleteStudyNote(id);
    setStudyNotes((prev) => prev.filter((n) => n.id !== id));
    showToast('Study note deleted.');
  };

  const handleToggleActionItem = async (item: ActionItemRecord) => {
    if (!user) return;
    await toggleActionItem(item);
    setActionItems((prev) => prev.map((a) => (a.id === item.id ? { ...a, isCompleted: !a.isCompleted } : a)));
  };

  const handleDeleteActionItem = async (id: string) => {
    if (!user) return;
    await deleteActionItem(id);
    setActionItems((prev) => prev.filter((a) => a.id !== id));
    showToast('Action item removed.');
  };

  const handleSaveCalendarSettings = async (next: CalendarSettingsRecord) => {
    if (!user) return;
    const record: CalendarSettingsRecord = { ...next, uid: user.uid };
    await saveCalendarSettings(record);
    setCalendarSettings(record);
    showToast('Timetable settings saved.');
  };

  const handleCreateStudyBlock = async (params: {
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    tag: string;
    linkedActionItemId?: string;
    linkedNoteId?: string;
  }) => {
    if (!user) return;
    await createStudyBlock({ ownerId: user.uid, ...params });
    await refreshWorkspace(user);
    showToast(`Added "${params.title}" to ${params.date}.`);
  };

  const handleUpdateStudyBlock = async (
    id: string,
    updates: Partial<Pick<StudyBlockRecord, 'title' | 'date' | 'startTime' | 'endTime' | 'tag' | 'isCompleted'>>,
  ) => {
    if (!user) return;
    await updateStudyBlock(id, updates);
    setStudyBlocks((prev) =>
      prev
        .map((b) => (b.id === id ? { ...b, ...updates } : b))
        .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date))),
    );
  };

  const handleDeleteStudyBlock = async (id: string) => {
    if (!user) return;
    await deleteStudyBlock(id);
    setStudyBlocks((prev) => prev.filter((b) => b.id !== id));
    showToast('Study block removed.');
  };

  const handleAutoSlotAction = async (item: ActionItemRecord) => {
    if (!user) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let offset = 0; offset < 7; offset += 1) {
      const candidate = new Date(today);
      candidate.setDate(today.getDate() + offset);
      const dateStr = toISODate(candidate);
      const freeSlots = computeFreeSlotsForDate(
        dateStr,
        calendarSettings.studyStartHour || '08:00',
        calendarSettings.studyEndHour || '23:59',
        externalTimed,
        studyBlocks,
        45,
      );
      if (freeSlots.length > 0) {
        const slot = freeSlots[0];
        const duration = Math.min(60, slot.durationMinutes);
        const endTime = minutesToTime(timeToMinutes(slot.startTime) + duration);
        const createdBlockId = await createStudyBlock({
          ownerId: user.uid,
          title: item.task,
          linkedNoteId: item.sourceNoteId,
          linkedActionItemId: item.id,
          date: dateStr,
          startTime: slot.startTime,
          endTime,
          tag: item.tag || '#Standup',
        });
        setActionItems((prev) =>
          prev.map((a) => (a.id === item.id ? { ...a, scheduledBlockId: createdBlockId } : a)),
        );
        await refreshWorkspace(user);
        showToast(`Auto-slotted into ${dateStr} · ${slot.startTime}–${endTime}.`);
        return;
      }
    }
    showToast('No open 45+ minute study gap found in the next 7 days.');
  };

  // --- Existing Cadence Handlers ---
  const handleSaveParsed = async (params: {
    title: string;
    rawText: string;
    summary: string;
    inputMode: InputMode;
    privacySanitized: boolean;
    tasks: ParsedTaskDraft[];
  }) => {
    if (!user) return;
    await saveParsedNoteAndTasks({ ownerId: user.uid, ...params });
    await refreshWorkspace(user);
    showToast(`Centralized ${params.tasks.length} tasks into your buffer zones.`);
  };

  const handleCreateTask = async (params: {
    title: string;
    ownerName: string;
    dueDate: string;
    zone: BufferZone;
    difficulty: number;
    priorityLevel: PriorityLevel;
    estimatedMinutes: number;
  }) => {
    if (!user) return;
    await createManualTask({ ownerId: user.uid, ...params });
    await refreshWorkspace(user);
    showToast('Task added to your buffer queue.');
  };

  const handleMoveZone = async (task: TaskRecord, nextZone: BufferZone) => {
    if (!user) return;
    await updateTaskZone(task, nextZone);
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, zone: nextZone } : t)));
    showToast(`Moved to ${nextZone} buffer.`);
  };

  const handleStartFocus = async (task: TaskRecord) => {
    if (!user) return;
    const now = Date.now();
    await updateTaskStatus(task, 'in_progress', { startedAtMs: now });
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: 'in_progress', startedAtMs: now, lastInteractionMs: now } : t)),
    );
    showToast(`Focus started for "${task.title}".`);
  };

  const handleToggleComplete = async (task: TaskRecord) => {
    if (!user || !profile) return;
    const isDone = task.status === 'completed' || task.status === 'recovered';

    if (isDone) {
      await updateTaskStatus(task, 'pending', { completedAtMs: 0 });
      await refreshWorkspace(user);
      return;
    }

    const now = Date.now();
    const rapidAfterStart = task.startedAtMs > 0 && now - task.startedAtMs < 4000;
    if (rapidAfterStart) {
      const nextFlags = task.fakeCompletionFlags + 1;
      await updateTaskStatus(task, 'pending', {
        fakeCompletionFlags: nextFlags,
        stallCount: task.stallCount + 1,
        startedAtMs: 0,
      });
      await refreshWorkspace(user);
      setNudgeState({ open: true, task: { ...task, fakeCompletionFlags: nextFlags }, reason: 'fake_completion' });
      return;
    }

    const wasOverflowOrStalled = task.zone === 'overflow' || task.stallCount > 0;
    const nextStatus = wasOverflowOrStalled ? 'recovered' : 'completed';

    await updateTaskStatus(task, nextStatus, { completedAtMs: now });
    await incrementUserCompletionStats(profile, wasOverflowOrStalled);
    await refreshWorkspace(user);
    showToast(wasOverflowOrStalled ? 'Session recovered from overflow!' : 'Task completed. Streak updated.');
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!user) return;
    await deleteTask(taskId);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    showToast('Task removed.');
  };

  const handleTogglePinTop3 = async (task: TaskRecord) => {
    if (!user) return;
    const isCurrentlyPinned = Boolean(task.pinnedTop3);
    if (!isCurrentlyPinned) {
      const currentPinnedCount = tasks.filter(
        (t) => t.status !== 'completed' && t.status !== 'recovered' && Boolean(t.pinnedTop3),
      ).length;
      if (currentPinnedCount >= 3) {
        showToast('Unpin one task first (maximum 3 Top Focus pins).');
        return;
      }
    }
    const nextPinned = !isCurrentlyPinned;
    await toggleTaskPinnedTop3(task, nextPinned);
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, pinnedTop3: nextPinned } : t)));
    showToast(nextPinned ? `Pinned "${task.title}" to Today's Top 3.` : `Removed "${task.title}" from Top 3.`);
  };

  const handleAutoPickTop3 = async () => {
    if (!user) return;
    const active = tasks
      .filter((t) => t.status !== 'completed' && t.status !== 'recovered')
      .sort((a, b) => {
        const aOver = isOverdue(a.dueDate) ? 1 : 0;
        const bOver = isOverdue(b.dueDate) ? 1 : 0;
        if (aOver !== bOver) return bOver - aOver;
        return b.computedWeight - a.computedWeight;
      });
    const pickIds = active.slice(0, 3).map((t) => t.id);
    await setAutoTop3Tasks(tasks, pickIds);
    const pickedSet = new Set(pickIds);
    setTasks((prev) => prev.map((t) => ({ ...t, pinnedTop3: pickedSet.has(t.id) })));
    showToast(`Pinned your top ${pickIds.length} focus ${pickIds.length === 1 ? 'task' : 'tasks'}.`);
  };

  const handleRescheduleToToday = async (task: TaskRecord) => {
    if (!user) return;
    await rescheduleTaskToToday(task);
    await refreshWorkspace(user);
    showToast(`Moved "${task.title}" to today.`);
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!user) return;
    await deleteNote(noteId);
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    showToast('Note deleted.');
  };

  const handleScanIdleBlocks = async () => {
    if (!user) return;
    setScanning(true);
    try {
      const created = await scanAndCreateIdleBlocks(user.uid, tasks, idleBlocks);
      await refreshWorkspace(user);
      showToast(
        created > 0
          ? `Found ${created} free catch-up ${created === 1 ? 'gap' : 'gaps'} in today's buffer.`
          : 'No new idle gaps detected right now.',
      );
    } finally {
      setScanning(false);
    }
  };

  const handleClaimBlock = async (block: IdleBlockRecord, task: TaskRecord) => {
    if (!user) return;
    await claimIdleBlockForTask(block, task);
    await refreshWorkspace(user);
    showToast(`Shifted "${task.title}" into ${block.label}.`);
  };

  const handleDismissBlock = async (blockId: string) => {
    if (!user) return;
    await dismissIdleBlock(blockId);
    setIdleBlocks((prev) => prev.map((b) => (b.id === blockId ? { ...b, status: 'dismissed' } : b)));
  };

  const handleSaveReflection = async (params: {
    transcript: string;
    moodScore: number;
    energyLevel: EnergyLevel;
    inputMode: InputMode;
  }) => {
    if (!user) return;
    await saveReflection({ ownerId: user.uid, ...params });
    await refreshWorkspace(user);
    showToast('Reflection saved to your rolling weekly memory.');
  };

  const handleDeleteReflection = async (id: string) => {
    if (!user) return;
    await deleteReflection(id);
    setReflections((prev) => prev.filter((r) => r.id !== id));
    showToast('Reflection deleted.');
  };

  const handleSaveSynthesis = async (params: {
    weekKey: string;
    milestoneSummary: string;
    acquiredSkills: string[];
    completedObjectives: string[];
    wellbeingSummary: string;
    burnoutRisk: WeeklySynthesisRecord['burnoutRisk'];
    encouragementNote: string;
    entryCount: number;
  }) => {
    if (!user) return;
    await saveWeeklySynthesis({ ownerId: user.uid, ...params });
    await refreshWorkspace(user);
    showToast('Friday milestone summary synthesized.');
  };

  const handleSeedSample = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedSampleWorkspace(user.uid);
      await refreshWorkspace(user);
      showToast('Loaded sample sprint into your buffer.');
    } finally {
      setSeeding(false);
    }
  };

  const handleCloseNudge = async (action: NudgeAction, rec: NudgeRecommendation | null) => {
    const current = nudgeState;
    setNudgeState({ open: false, task: null, reason: 'manual_boost' });
    if (user && rec) {
      await logNudgeEvent({
        ownerId: user.uid,
        taskId: current.task?.id || '',
        triggerReason: current.reason,
        videoTitle: rec.video.title,
        videoUrl: rec.video.watchUrl,
        channelName: rec.video.channelName,
        actionTaken: action,
      });
      await refreshWorkspace(user);
    }
  };

  const activeThemeMeta = PLANNER_THEMES.find((t) => t.id === theme) ?? PLANNER_THEMES[0];

  const renderThemePicker = () => (
    <div className="relative" ref={themeMenuRef}>
      <button
        type="button"
        onClick={() => setThemeMenuOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0"
        style={{
          backgroundColor: 'var(--sf-elevated)',
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-ink)',
        }}
        aria-haspopup="listbox"
        aria-expanded={themeMenuOpen}
      >
        <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--sf-accent)' }} />
        <span
          className="w-2.5 h-2.5 rounded-full border shrink-0"
          style={{ backgroundColor: activeThemeMeta.swatchAccent, borderColor: 'var(--sf-border)' }}
        />
        <span className="hidden sm:inline">{activeThemeMeta.name.split(' ')[0]}</span>
      </button>

      {themeMenuOpen && (
        <div
          role="listbox"
          aria-label="Planner theme"
          className="absolute right-0 mt-2 w-64 rounded-xl border shadow-lg p-1.5 z-50"
          style={{
            backgroundColor: 'var(--sf-surface)',
            borderColor: 'var(--sf-border)',
          }}
        >
          <div
            className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider"
            style={{ color: 'var(--sf-muted)' }}
          >
            Planner Theme
          </div>
          {PLANNER_THEMES.map((t) => {
            const selected = t.id === theme;
            return (
              <button
                key={t.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setTheme(t.id);
                  setThemeMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors"
                style={{
                  backgroundColor: selected ? 'var(--sf-accent-tint)' : 'transparent',
                  color: 'var(--sf-ink)',
                }}
              >
                <span
                  className="w-6 h-6 rounded-md border flex items-center justify-center shrink-0"
                  style={{ backgroundColor: t.swatchBg, borderColor: 'var(--sf-border)' }}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.swatchAccent }} />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate">{t.name}</div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--sf-muted)' }}>
                    {t.mood}
                  </div>
                </div>
                {selected && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--sf-accent)' }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  // Boot state
  if (!authReady) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: 'var(--sf-bg)', color: 'var(--sf-muted)' }}
      >
        <div className="text-sm">Loading StudyFlow Companion...</div>
      </div>
    );
  }

  // Signed-out landing state
  if (!user) {
    const isDarkTheme = theme === 'slate' || theme === 'espresso';
    const heroImage = isDarkTheme
      ? {
          src: '/assets/aistudio/image_871589e1_30eab0ad.jpg',
          alt: 'Dark slate study desk with brass lamp, leather planner, sticky notes, espresso cup, and laptop showing a calendar schedule',
        }
      : {
          src: '/assets/aistudio/image_bc77d967_b618a57f.jpg',
          alt: 'Monthly Study Board on warm linen paper with pinned pastel sticky notes and soft botanical leaf shadow',
        };
    const showcaseCards = [
      {
        src: '/assets/aistudio/image_2f151eb2_4060d7b1.jpg',
        alt: 'Open dot-grid notebook with clipped pastel sticky notes next to a tablet displaying a clean flow diagram',
        title: 'Grounded Notes & Diagrams',
        description:
          'Turn single PDF pages, articles, and whiteboard photos into concise study guides and interactive vector flowcharts.',
        objectPosition: 'object-center',
      },
      {
        src: '/assets/aistudio/image_90393265_c7c1ab1b.jpg',
        alt: 'Student recording a voice reflection on her phone beside an open notebook and warm mug by a sunny window',
        title: 'Friday Voice Reflections',
        description:
          'Capture quick voice memos as the week winds down and synthesize acquired skills, completed goals, and well-being.',
        objectPosition: 'object-[50%_18%]',
      },
      isDarkTheme
        ? {
            src: '/assets/aistudio/image_bc77d967_b618a57f.jpg',
            alt: 'Warm linen Monthly Study Board with pinned pastel sticky notes',
            title: 'Light & Dark Stationery Themes',
            description:
              'Switch anytime between pastel dot-grid paper, lavender, dusty mauve, and calm matte dark desks.',
            objectPosition: 'object-center',
          }
        : {
            src: '/assets/aistudio/image_871589e1_30eab0ad.jpg',
            alt: 'Dark slate study desk with brass lamp, planner, and evening calendar view on a laptop',
            title: 'Day & Night Study Modes',
            description:
              'Switch seamlessly from warm pastel stationery paper to focused matte dark desks for late-evening study.',
            objectPosition: 'object-center',
          },
    ];

    return (
      <div className="min-h-screen flex flex-col" style={{ color: 'var(--sf-ink)' }}>
        <header
          className="h-16 px-6 lg:px-10 border-b flex items-center justify-between gap-6 sticky top-0 z-30"
          style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
        >
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <span
              className="text-lg font-semibold tracking-tight"
              style={{ fontFamily: 'var(--sf-display-font)', color: 'var(--sf-ink)' }}
            >
              StudyFlow Companion
            </span>
          </div>
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium"
            style={{ color: 'var(--sf-muted)' }}
          >
            <a href="#highlights" className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
              Grounded Notes
            </a>
            <a href="#highlights" className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
              Smart Timetable
            </a>
            <a href="#highlights" className="hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
              Voice Reflection
            </a>
          </nav>
          <div className="flex items-center gap-2.5 shrink-0">
            {renderThemePicker()}
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
            >
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full">
          {/* Above the fold: calm hero with a single focal photograph */}
          <section className="max-w-6xl mx-auto w-full px-6 py-14 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-5 space-y-6">
              <h1
                className="text-4xl lg:text-5xl font-semibold tracking-tight leading-[1.12]"
                style={{ fontFamily: 'var(--sf-display-font)', color: 'var(--sf-ink)' }}
              >
                Study one focused page at a time, with a calm smart timetable.
              </h1>
              <p className="text-base leading-relaxed max-w-md" style={{ color: 'var(--sf-muted)' }}>
                Turn PDF pages, articles, whiteboard photos, and voice notes into grounded study guides, interactive flow diagrams, and flexible daily blocks around your read-only calendar.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="px-6 py-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                  style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
                >
                  {signingIn ? 'Connecting Google Account...' : 'Continue with Google'}
                </button>
              </div>
              <p className="text-xs" style={{ color: 'var(--sf-muted)' }}>
                Private Firestore workspace · Read-only .ics sync · Zero AI prompt retention
              </p>
              {authError && <p className="text-xs text-[#B91C1C]">{authError}</p>}
            </div>

            <div className="lg:col-span-7">
              <div
                className="rounded-2xl border overflow-hidden aspect-[4/3] sf-stationery-card"
                style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
              >
                <img
                  src={heroImage.src}
                  alt={heroImage.alt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </section>

          {/* Below the fold: airy 3-column feature showcase */}
          <section
            id="highlights"
            className="border-t"
            style={{ borderColor: 'var(--sf-border)' }}
          >
            <div className="max-w-6xl mx-auto w-full px-6 py-16 lg:py-20 space-y-10">
              <div className="max-w-xl space-y-2">
                <h2
                  className="text-2xl lg:text-3xl font-semibold tracking-tight"
                  style={{ fontFamily: 'var(--sf-display-font)', color: 'var(--sf-ink)' }}
                >
                  Designed around how students actually study
                </h2>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--sf-muted)' }}>
                  Everything stays organized in one quiet planner—notes, open gaps, and weekly reflections without clutter.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
                {showcaseCards.map((card) => (
                  <article key={card.title} className="flex flex-col space-y-4">
                    <div
                      className="rounded-xl border overflow-hidden aspect-[4/3] sf-stationery-card"
                      style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
                    >
                      <img
                        src={card.src}
                        alt={card.alt}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className={`w-full h-full object-cover ${card.objectPosition}`}
                      />
                    </div>
                    <div className="space-y-1.5 px-0.5">
                      <h3
                        className="text-base font-semibold tracking-tight"
                        style={{ fontFamily: 'var(--sf-display-font)', color: 'var(--sf-ink)' }}
                      >
                        {card.title}
                      </h3>
                      <p className="text-sm leading-relaxed" style={{ color: 'var(--sf-muted)' }}>
                        {card.description}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        </main>

        <footer
          className="border-t py-6 px-6 lg:px-10"
          style={{ borderColor: 'var(--sf-border)' }}
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs" style={{ color: 'var(--sf-muted)' }}>
            <span>StudyFlow Companion</span>
            <span>SAST-aware smart timetable · Private per-user data</span>
          </div>
        </footer>
      </div>
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'StudyFlow Notes';
  const wideView = activeTab === 'studyflow' || activeTab === 'timetable';

  return (
    <div
      className="min-h-screen flex transition-colors duration-200"
      style={{ backgroundColor: 'var(--sf-bg)', color: 'var(--sf-ink)' }}
    >
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex w-60 shrink-0 flex-col border-r"
        style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
      >
        <div
          className="h-14 px-5 border-b flex items-center"
          style={{ borderColor: 'var(--sf-border)' }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('studyflow')}
            className="text-lg font-semibold tracking-tight whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--sf-display-font)', color: 'var(--sf-ink)' }}
          >
            StudyFlow
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          <div
            className="px-3 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--sf-muted)' }}
          >
            Study &amp; Planner
          </div>
          {NAV_ITEMS.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: active ? 'var(--sf-accent-tint)' : 'transparent',
                  color: active ? 'var(--sf-accent)' : 'var(--sf-muted)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div
            className="px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--sf-muted)' }}
          >
            Cadence Organiser
          </div>
          {NAV_ITEMS.slice(2).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: active ? 'var(--sf-accent-tint)' : 'transparent',
                  color: active ? 'var(--sf-accent)' : 'var(--sf-muted)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t space-y-3" style={{ borderColor: 'var(--sf-border)' }}>
          <div className="flex items-center gap-2.5 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account avatar'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border shrink-0"
                style={{ borderColor: 'var(--sf-border)' }}
              />
            ) : (
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
                style={{ backgroundColor: 'var(--sf-accent-tint)', color: 'var(--sf-accent)' }}
              >
                {(user.displayName || user.email || 'S').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-medium truncate" style={{ color: 'var(--sf-ink)' }}>
                {user.displayName || 'Student'}
              </div>
              <div className="text-[11px] truncate" style={{ color: 'var(--sf-muted)' }}>
                {user.email}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0"
            style={{
              backgroundColor: 'var(--sf-elevated)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-muted)',
            }}
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileNavOpen(false)} />
          <div
            className="relative w-64 max-w-[80vw] h-full border-r flex flex-col z-10"
            style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
          >
            <div
              className="h-14 px-5 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--sf-border)' }}
            >
              <span
                className="text-lg font-semibold"
                style={{ fontFamily: 'var(--sf-display-font)', color: 'var(--sf-ink)' }}
              >
                StudyFlow
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-2"
                style={{ color: 'var(--sf-muted)' }}
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg"
                    style={{
                      backgroundColor: active ? 'var(--sf-accent-tint)' : 'transparent',
                      color: active ? 'var(--sf-accent)' : 'var(--sf-muted)',
                    }}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t" style={{ borderColor: 'var(--sf-border)' }}>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border rounded-lg"
                style={{ borderColor: 'var(--sf-border)', color: 'var(--sf-muted)' }}
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header
          className="h-14 px-4 sm:px-6 lg:px-8 border-b flex items-center justify-between gap-4 sticky top-0 z-20"
          style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg"
              style={{ color: 'var(--sf-muted)' }}
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm truncate" style={{ color: 'var(--sf-muted)' }}>
              <span>Workspace</span>
              <span className="mx-2 opacity-50" aria-hidden="true">/</span>
              <span className="font-medium" style={{ color: 'var(--sf-ink)' }}>
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {renderThemePicker()}
            <button
              type="button"
              onClick={() => setActiveTab('studyflow')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              New Study Note
            </button>
          </div>
        </header>

        <main
          className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 ${
            wideView ? 'max-w-7xl' : 'max-w-6xl'
          }`}
        >
          {dataLoading && tasks.length === 0 && studyNotes.length === 0 ? (
            <div className="py-16 text-center text-sm" style={{ color: 'var(--sf-muted)' }}>
              Syncing your workspace...
            </div>
          ) : activeTab === 'studyflow' ? (
            <StudyFlowView
              theme={theme}
              studyNotes={studyNotes}
              actionItems={actionItems}
              onSaveStudyNote={handleSaveStudyNote}
              onDeleteStudyNote={handleDeleteStudyNote}
              onToggleActionItem={handleToggleActionItem}
              onDeleteActionItem={handleDeleteActionItem}
              onAutoSlotAction={handleAutoSlotAction}
              onCreateBlock={handleCreateStudyBlock}
              onShowToast={showToast}
            />
          ) : activeTab === 'timetable' ? (
            <SmartTimetableView
              theme={theme}
              settings={calendarSettings}
              studyBlocks={studyBlocks}
              actionItems={actionItems}
              externalTimed={externalTimed}
              externalAllDay={externalAllDay}
              syncing={calendarSyncing}
              onSaveSettings={handleSaveCalendarSettings}
              onSyncCalendar={handleManualCalendarSync}
              onCreateBlock={handleCreateStudyBlock}
              onUpdateBlock={handleUpdateStudyBlock}
              onDeleteBlock={handleDeleteStudyBlock}
              onAutoSlotAction={handleAutoSlotAction}
              onShowToast={showToast}
            />
          ) : activeTab === 'buffer' ? (
            <BufferDashboardView
              profile={profile}
              tasks={tasks}
              idleBlocks={idleBlocks}
              onScanIdleBlocks={handleScanIdleBlocks}
              onClaimBlock={handleClaimBlock}
              onDismissBlock={handleDismissBlock}
              onMoveZone={handleMoveZone}
              onStartFocus={handleStartFocus}
              onToggleComplete={handleToggleComplete}
              onTogglePinTop3={handleTogglePinTop3}
              onAutoPickTop3={handleAutoPickTop3}
              onOpenNudge={(task, reason) => setNudgeState({ open: true, task, reason })}
              onOpenCapture={() => setActiveTab('capture')}
              onSeedSample={handleSeedSample}
              scanning={scanning}
              seeding={seeding}
            />
          ) : activeTab === 'capture' ? (
            <CaptureParseView
              notes={notes}
              onSaveParsed={handleSaveParsed}
              onDeleteNote={handleDeleteNote}
            />
          ) : activeTab === 'tasks' ? (
            <AllTasksView
              tasks={tasks}
              notes={notes}
              onCreateTask={handleCreateTask}
              onMoveZone={handleMoveZone}
              onToggleComplete={handleToggleComplete}
              onTogglePinTop3={handleTogglePinTop3}
              onRescheduleToToday={handleRescheduleToToday}
              onDeleteTask={handleDeleteTask}
              onOpenNudge={(task, reason) => setNudgeState({ open: true, task, reason })}
            />
          ) : activeTab === 'progress' ? (
            <ProgressView
              profile={profile}
              tasks={tasks}
              nudges={nudges}
              reflections={reflections}
            />
          ) : activeTab === 'reflection' ? (
            <FridayReflectionView
              reflections={reflections}
              syntheses={syntheses}
              tasks={tasks}
              onSaveReflection={handleSaveReflection}
              onDeleteReflection={handleDeleteReflection}
              onSaveSynthesis={handleSaveSynthesis}
            />
          ) : (
            <SchemaPrivacyView />
          )}
        </main>
      </div>

      {/* Behavioral Accountability Nudge Modal */}
      <NudgeModal
        isOpen={nudgeState.open}
        task={nudgeState.task}
        reason={nudgeState.reason}
        onClose={handleCloseNudge}
      />

      {/* Quiet Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-xs font-medium rounded-lg shadow-lg border"
          style={{
            backgroundColor: 'var(--sf-ink)',
            color: 'var(--sf-bg)',
            borderColor: 'var(--sf-border)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceShell />
    </ErrorBoundary>
  );
}
