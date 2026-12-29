import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CornerBotanicalAccent, PaperclipBadge, SpiralHolesBar } from '../CornerBotanicalAccent';
import { computeFreeSlotsForDate, minutesToTime, timeToMinutes } from '../../lib/studyflowService';
import type {
  ActionItemRecord,
  CalendarSettingsRecord,
  ExternalAllDayEvent,
  ExternalCalendarEvent,
  PlannerThemeId,
  StudyBlockRecord,
} from '../../types';

interface SmartTimetableViewProps {
  theme: PlannerThemeId;
  settings: CalendarSettingsRecord;
  studyBlocks: StudyBlockRecord[];
  actionItems: ActionItemRecord[];
  latestSourceTitle?: string;
  externalTimed: ExternalCalendarEvent[];
  externalAllDay: ExternalAllDayEvent[];
  syncing: boolean;
  onSaveSettings: (next: CalendarSettingsRecord) => Promise<void>;
  onSyncCalendar: (opts: { icsUrl?: string; icsContent?: string; startDate: string; endDate: string }) => Promise<void>;
  onCreateBlock: (params: {
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    tag: string;
    linkedActionItemId?: string;
  }) => Promise<void>;
  onUpdateBlock: (
    id: string,
    updates: Partial<Pick<StudyBlockRecord, 'title' | 'date' | 'startTime' | 'endTime' | 'tag' | 'isCompleted'>>,
  ) => Promise<void>;
  onDeleteBlock: (id: string) => Promise<void>;
  onAutoSlotAction: (item: ActionItemRecord) => void;
  onShowToast: (msg: string) => void;
}

function getMondayOfWeek(refDate: Date): Date {
  const d = new Date(refDate);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const WEEK_DAY_LABELS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

function getNoteColorClass(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return `sf-note-${hash % 5}`;
}

export const SmartTimetableView: React.FC<SmartTimetableViewProps> = ({
  theme,
  settings,
  studyBlocks,
  actionItems,
  latestSourceTitle = '',
  externalTimed,
  externalAllDay,
  syncing,
  onSaveSettings,
  onSyncCalendar,
  onCreateBlock,
  onUpdateBlock,
  onDeleteBlock,
  onAutoSlotAction,
  onShowToast,
}) => {
  const [viewMode, setViewMode] = useState<'week' | 'day'>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());

  // Settings bar state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [icsDraft, setIcsDraft] = useState('');
  const [startHourDraft, setStartHourDraft] = useState(settings.studyStartHour || '08:00');
  const [endHourDraft, setEndHourDraft] = useState(settings.studyEndHour || '23:59');
  const [savingSettings, setSavingSettings] = useState(false);
  const autoSyncedRangesRef = useRef<Set<string>>(new Set());

  // Sync local time inputs when Firestore calendarSettings finishes loading
  useEffect(() => {
    setStartHourDraft(settings.studyStartHour || '08:00');
    setEndHourDraft(settings.studyEndHour || '23:59');
  }, [settings.studyStartHour, settings.studyEndHour]);

  // Modal for adding/editing app-owned study block
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [blockTitle, setBlockTitle] = useState('');
  const [blockDate, setBlockDate] = useState(toISODate(new Date()));
  const [blockStart, setBlockStart] = useState('09:00');
  const [blockEnd, setBlockEnd] = useState('10:00');
  const [blockTag, setBlockTag] = useState('#ExamPrep');

  // Read-only detail modal when clicking locked .ics event
  const [lockedInfo, setLockedInfo] = useState<ExternalCalendarEvent | null>(null);

  const weekMonday = useMemo(() => getMondayOfWeek(anchorDate), [anchorDate]);
  const weekDays = useMemo(() => {
    return WEEK_DAY_LABELS.map((label, idx) => {
      const d = new Date(weekMonday);
      d.setDate(weekMonday.getDate() + idx);
      return { label, date: toISODate(d), shortDate: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
    });
  }, [weekMonday]);

  const activeDayISO = toISODate(anchorDate);
  const rangeStart = viewMode === 'week' ? weekDays[0].date : activeDayISO;
  const rangeEnd = viewMode === 'week' ? weekDays[6].date : activeDayISO;

  // Automatically sync saved .ics feed when navigating to a new week/day range
  useEffect(() => {
    if (!settings.icsUrl) return;
    const key = `${settings.icsUrl}|${rangeStart}|${rangeEnd}`;
    if (autoSyncedRangesRef.current.has(key)) return;
    autoSyncedRangesRef.current.add(key);
    void onSyncCalendar({ icsUrl: settings.icsUrl, startDate: rangeStart, endDate: rangeEnd });
  }, [settings.icsUrl, rangeStart, rangeEnd, onSyncCalendar]);

  // Expand visible hour bounds so no synced event or study block is ever silently hidden
  const visibleWeekTimedCount = useMemo(
    () => externalTimed.filter((e) => e.date >= rangeStart && e.date <= rangeEnd).length,
    [externalTimed, rangeStart, rangeEnd],
  );
  const visibleWeekAllDayCount = useMemo(
    () => externalAllDay.filter((e) => e.date >= rangeStart && e.date <= rangeEnd).length,
    [externalAllDay, rangeStart, rangeEnd],
  );

  const effectiveStartHour = useMemo(() => {
    const prefStart = Math.max(0, Math.min(22, Math.floor(timeToMinutes(settings.studyStartHour || '08:00') / 60)));
    let minHour = prefStart;
    for (const ev of externalTimed) {
      if (ev.date >= rangeStart && ev.date <= rangeEnd) {
        minHour = Math.min(minHour, Math.floor(timeToMinutes(ev.startTime) / 60));
      }
    }
    for (const b of studyBlocks) {
      if (b.date >= rangeStart && b.date <= rangeEnd) {
        minHour = Math.min(minHour, Math.floor(timeToMinutes(b.startTime) / 60));
      }
    }
    return minHour;
  }, [settings.studyStartHour, externalTimed, studyBlocks, rangeStart, rangeEnd]);

  const effectiveEndTime = settings.studyEndHour && timeToMinutes(settings.studyEndHour) > 0 ? settings.studyEndHour : '23:59';

  const hours = useMemo(() => {
    const startH = effectiveStartHour;
    const endMins = timeToMinutes(effectiveEndTime);
    let endInclusiveH = endMins >= 23 * 60 ? 23 : Math.max(startH, Math.ceil(endMins / 60) - 1);
    for (const ev of externalTimed) {
      if (ev.date >= rangeStart && ev.date <= rangeEnd) {
        endInclusiveH = Math.max(endInclusiveH, Math.floor(timeToMinutes(ev.startTime) / 60));
      }
    }
    for (const b of studyBlocks) {
      if (b.date >= rangeStart && b.date <= rangeEnd) {
        endInclusiveH = Math.max(endInclusiveH, Math.floor(timeToMinutes(b.startTime) / 60));
      }
    }
    endInclusiveH = Math.min(23, endInclusiveH);
    const list: string[] = [];
    for (let h = startH; h <= endInclusiveH; h++) {
      list.push(`${String(h).padStart(2, '0')}:00`);
    }
    return list;
  }, [effectiveStartHour, effectiveEndTime, externalTimed, studyBlocks, rangeStart, rangeEnd]);

  const dayFreeSlots = useMemo(
    () =>
      computeFreeSlotsForDate(
        activeDayISO,
        `${String(effectiveStartHour).padStart(2, '0')}:00`,
        effectiveEndTime,
        externalTimed,
        studyBlocks,
        30,
      ),
    [activeDayISO, effectiveStartHour, effectiveEndTime, externalTimed, studyBlocks],
  );

  const dayAllDay = useMemo(() => externalAllDay.filter((e) => e.date === activeDayISO), [externalAllDay, activeDayISO]);
  const unscheduledActions = useMemo(
    () => actionItems.filter((a) => !a.isCompleted && !a.scheduledBlockId),
    [actionItems],
  );

  const shiftPeriod = (dir: -1 | 0 | 1) => {
    if (dir === 0) {
      setAnchorDate(new Date());
      return;
    }
    const next = new Date(anchorDate);
    next.setDate(next.getDate() + (viewMode === 'week' ? dir * 7 : dir));
    setAnchorDate(next);
  };

  const openAddModal = (date: string, start: string, end?: string) => {
    setEditingBlockId(null);
    setBlockTitle('');
    setBlockDate(date);
    setBlockStart(start);
    setBlockEnd(end || minutesToTime(timeToMinutes(start) + 60));
    setBlockTag('#ExamPrep');
    setModalOpen(true);
  };

  const openEditModal = (block: StudyBlockRecord) => {
    setEditingBlockId(block.id);
    setBlockTitle(block.title);
    setBlockDate(block.date);
    setBlockStart(block.startTime);
    setBlockEnd(block.endTime);
    setBlockTag(block.tag);
    setModalOpen(true);
  };

  const handleSaveBlockModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockTitle.trim()) return;
    if (editingBlockId) {
      await onUpdateBlock(editingBlockId, {
        title: blockTitle.trim(),
        date: blockDate,
        startTime: blockStart,
        endTime: blockEnd,
        tag: blockTag,
      });
      onShowToast('Study block updated.');
    } else {
      await onCreateBlock({
        title: blockTitle.trim(),
        date: blockDate,
        startTime: blockStart,
        endTime: blockEnd,
        tag: blockTag,
      });
      onShowToast('Added editable study block.');
    }
    setModalOpen(false);
  };

  const handleSaveCalendarConfig = async () => {
    setSavingSettings(true);
    try {
      const nextUrl = icsDraft.trim() ? icsDraft.trim() : settings.icsUrl;
      await onSaveSettings({
        ...settings,
        icsUrl: nextUrl,
        studyStartHour: startHourDraft || '08:00',
        studyEndHour: endHourDraft || '23:59',
        timezone: 'Africa/Johannesburg',
      });
      setIcsDraft('');
      if (nextUrl) {
        autoSyncedRangesRef.current.add(`${nextUrl}|${rangeStart}|${rangeEnd}`);
        await onSyncCalendar({ icsUrl: nextUrl, startDate: rangeStart, endDate: rangeEnd });
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleLocalIcsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    await onSyncCalendar({ icsContent: text, startDate: rangeStart, endDate: rangeEnd });
    e.target.value = '';
  };

  const handleLoadSampleIcs = async () => {
    const mon = weekDays[0].date;
    const wed = weekDays[2].date;
    const sun = weekDays[6].date;
    const sampleIcs = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//StudyFlow//Sample//EN',
      'BEGIN:VEVENT',
      'UID:sample-allday-1',
      `DTSTART;VALUE=DATE:${mon.replace(/-/g, '')}`,
      'SUMMARY:Semester Sprint Milestone (All Day)',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:sample-standup-1',
      `DTSTART:${mon.replace(/-/g, '')}T080000Z`,
      `DTEND:${mon.replace(/-/g, '')}T090000Z`,
      'RRULE:FREQ=DAILY;COUNT=5',
      'SUMMARY:Morning Cohort Stand-up',
      'LOCATION:Campus Room 2B',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:sample-lecture-2',
      `DTSTART:${wed.replace(/-/g, '')}T193000Z`,
      `DTEND:${wed.replace(/-/g, '')}T210000Z`,
      'SUMMARY:Late Evening Study Session',
      'LOCATION:Library Quiet Wing',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:sample-sunday-1',
      `DTSTART:${sun.replace(/-/g, '')}T140000Z`,
      `DTEND:${sun.replace(/-/g, '')}T153000Z`,
      'SUMMARY:Sunday Weekly Planning Review',
      'LOCATION:Home Desk',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    await onSyncCalendar({ icsContent: sampleIcs, startDate: rangeStart, endDate: rangeEnd });
  };

  return (
    <div className="relative space-y-6">
      <CornerBotanicalAccent theme={theme} className="w-28 h-28 fixed top-14 right-0 z-0 hidden sm:block" />

      {/* Top Heading + View Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 relative z-10">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: 'var(--sf-ink)' }}>
            Smart Student Timetable
          </h1>
          <p className="text-sm" style={{ color: 'var(--sf-muted)' }}>
            Locked read-only calendar events alongside editable study blocks · Timezone: Africa/Johannesburg (SAST).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex p-1 rounded-lg border" style={{ backgroundColor: 'var(--sf-cell)', borderColor: 'var(--sf-border)' }}>
            {(['week', 'day'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className="px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: viewMode === m ? 'var(--sf-elevated)' : 'transparent',
                  color: viewMode === m ? 'var(--sf-ink)' : 'var(--sf-muted)',
                }}
              >
                {m === 'week' ? 'Weekly Grid' : 'Day Timeline'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border whitespace-nowrap"
            style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
          >
            <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--sf-accent)' }} />
            Calendar Setup
            {settingsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Collapsible One-Time Read-Only .ics Settings */}
      {settingsOpen && (
        <section
          className="rounded-xl border p-5 space-y-4 relative z-10"
          style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--sf-ink)' }}>
                Connect Your Calendar (Read-Only)
              </h2>
              <p className="text-xs" style={{ color: 'var(--sf-muted)' }}>
                {settings.icsUrl
                  ? 'Private .ics feed connected (URL hidden for privacy).'
                  : 'Paste a private Google/Outlook .ics URL or upload a local .ics file for offline testing.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGuideOpen((v) => !v)}
              className="text-xs font-medium underline"
              style={{ color: 'var(--sf-accent)' }}
            >
              How to find my .ics link?
            </button>
          </div>

          {guideOpen && (
            <ol
              className="text-xs space-y-1 p-3 rounded-lg border list-decimal list-inside"
              style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-muted)' }}
            >
              <li>Open Google Calendar Settings → click your calendar under &ldquo;Settings for my calendars&rdquo;.</li>
              <li>Scroll to &ldquo;Integrate calendar&rdquo; and copy the <strong style={{ color: 'var(--sf-ink)' }}>Secret address in iCal format</strong>.</li>
              <li>Paste it below — StudyFlow only reads busy times and never modifies your calendar.</li>
            </ol>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-6 space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--sf-muted)' }}>
                Private Secret iCal (.ics) URL
              </label>
              <input
                type="password"
                value={icsDraft}
                onChange={(e) => setIcsDraft(e.target.value)}
                placeholder={settings.icsUrl ? '•••••••••••••••• (paste new URL to replace)' : 'https://calendar.google.com/calendar/ical/.../basic.ics'}
                className="w-full rounded-lg border px-3 py-2 text-xs focus:outline-none"
                style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--sf-muted)' }}>Study Start</label>
              <input
                type="time"
                value={startHourDraft}
                onChange={(e) => setStartHourDraft(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs tabular-nums"
                style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--sf-muted)' }}>Study End</label>
              <input
                type="time"
                value={endHourDraft}
                onChange={(e) => setEndHourDraft(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs tabular-nums"
                style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              />
            </div>
            <button
              type="button"
              onClick={handleSaveCalendarConfig}
              disabled={savingSettings}
              className="md:col-span-2 py-2 px-3 text-xs font-semibold rounded-lg whitespace-nowrap"
              style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
            >
              {savingSettings ? 'Saving...' : 'Save & Sync'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <label
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer"
              style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Local .ics
              <input type="file" accept=".ics,text/calendar" className="hidden" onChange={handleLocalIcsUpload} />
            </label>
            <button
              type="button"
              onClick={handleLoadSampleIcs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border"
              style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-accent)' }}
            >
              Load Sample .ics Events
            </button>
            {settings.icsUrl && (
              <button
                type="button"
                onClick={() => void onSyncCalendar({ icsUrl: settings.icsUrl, startDate: rangeStart, endDate: rangeEnd })}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border"
                style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Refresh Feed
              </button>
            )}
          </div>
        </section>
      )}

      {/* Navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 relative z-10">
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shiftPeriod(-1)}
            className="p-1.5 rounded-lg border"
            style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
            aria-label={viewMode === 'week' ? 'Previous week' : 'Previous day'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => shiftPeriod(0)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border"
            style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
          >
            {viewMode === 'week' ? 'This Week' : 'Today'}
          </button>
          <button
            type="button"
            onClick={() => shiftPeriod(1)}
            className="p-1.5 rounded-lg border"
            style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
            aria-label={viewMode === 'week' ? 'Next week' : 'Next day'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <span className="ml-2 text-sm font-semibold tabular-nums" style={{ color: 'var(--sf-ink)' }}>
            {viewMode === 'week'
              ? `${weekDays[0].shortDate} – ${weekDays[6].shortDate}`
              : anchorDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          </span>
          {(settings.icsUrl || externalTimed.length > 0 || externalAllDay.length > 0) && (
            <span className="ml-2 text-xs tabular-nums" style={{ color: 'var(--sf-muted)' }}>
              · {syncing ? 'Syncing calendar…' : `${visibleWeekTimedCount} timed, ${visibleWeekAllDayCount} all-day in view`}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => openAddModal(activeDayISO, '09:00', '10:00')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap"
          style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          New Study Block
        </button>
      </div>

      {/* Main Content: Week Grid OR Day Timeline + Unscheduled Inbox */}
      {viewMode === 'week' ? (
        <div
          className="rounded-xl border overflow-hidden relative z-10 sf-stationery-card"
          style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
        >
          {/* All-day banners across the week */}
          {externalAllDay.some((e) => weekDays.some((w) => w.date === e.date)) && (
            <div className="px-4 py-2 border-b flex flex-wrap gap-2 text-xs" style={{ borderColor: 'var(--sf-border)', backgroundColor: 'var(--sf-locked-bg)' }}>
              {externalAllDay
                .filter((e) => weekDays.some((w) => w.date === e.date))
                .map((ev) => (
                  <span key={ev.id} className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--sf-locked-ink)' }}>
                    <Lock className="w-3 h-3" />
                    {ev.date.slice(5)} · {ev.title}
                  </span>
                ))}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[960px] table-fixed">
              <thead>
                <tr>
                  <th
                    className="w-24 py-3 px-2 text-center text-[11px] font-bold tracking-wider border-b border-r"
                    style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)', borderColor: 'var(--sf-border)' }}
                  >
                    TIME
                  </th>
                  {weekDays.map((d) => (
                    <th
                      key={d.date}
                      className="p-1.5 text-center border-b border-r last:border-r-0 align-bottom"
                      style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
                    >
                      <div className="sf-daytab-card px-1.5 pt-1.5 pb-2">
                        <SpiralHolesBar count={4} className="mb-1" />
                        <div className="text-[10.5px] font-bold tracking-wider">{d.label}</div>
                        <div className="text-[10px] opacity-75 tabular-nums font-mono">{d.shortDate}</div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {hours.map((hhmm, rowIdx) => {
                  const rowHour = Number(hhmm.slice(0, 2));
                  const nextHHMM = rowHour === 23 ? '23:59' : `${String(rowHour + 1).padStart(2, '0')}:00`;
                  const isAlt = rowIdx % 2 === 1;
                  return (
                    <tr key={hhmm} className="h-16">
                      <td
                        className="px-2 py-1 text-center align-middle border-b border-r"
                        style={{ borderColor: 'var(--sf-border)', backgroundColor: 'var(--sf-surface)' }}
                      >
                        <span
                          className="inline-block px-2 py-1 rounded-md text-[11px] font-mono font-semibold tabular-nums"
                          style={{
                            backgroundColor: isAlt ? 'var(--sf-time-b)' : 'var(--sf-time-a)',
                            color: isAlt ? 'var(--sf-time-b-ink)' : 'var(--sf-time-a-ink)',
                          }}
                        >
                          {rowHour === 23 ? '23:00' : hhmm}
                        </span>
                        {rowHour === 23 && (
                          <div className="text-[9px] font-mono tabular-nums mt-0.5" style={{ color: 'var(--sf-muted)' }}>
                            to 23:59
                          </div>
                        )}
                      </td>
                      {weekDays.map((d) => {
                        const lockedHere = externalTimed.filter((ev) => {
                          if (ev.date !== d.date) return false;
                          const sH = Math.floor(timeToMinutes(ev.startTime) / 60);
                          return sH === rowHour;
                        });
                        const blocksHere = studyBlocks.filter((b) => {
                          if (b.date !== d.date) return false;
                          const sH = Math.floor(timeToMinutes(b.startTime) / 60);
                          return sH === rowHour;
                        });
                        const isEmpty = lockedHere.length === 0 && blocksHere.length === 0;

                        return (
                          <td
                            key={d.date}
                            className="px-1.5 pt-3 pb-1.5 align-top border-b border-r last:border-r-0 group relative"
                            style={{ borderColor: 'var(--sf-border)', backgroundColor: 'var(--sf-elevated)' }}
                          >
                            {lockedHere.map((ev) => (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={() => setLockedInfo(ev)}
                                className="sf-vellum-slip w-full text-left p-1.5 mb-2 text-[11px] leading-tight cursor-pointer"
                              >
                                <SpiralHolesBar count={4} className="mb-1" />
                                <div className="sf-vellum-inner px-1.5 py-1 space-y-0.5">
                                  <div className="flex items-center gap-1 font-semibold truncate">
                                    <Lock className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{ev.title}</span>
                                  </div>
                                  <div className="sf-vellum-meta text-[10px] font-mono tabular-nums">
                                    {ev.startTime}–{ev.endTime} · Read-Only
                                  </div>
                                </div>
                              </button>
                            ))}

                            {blocksHere.map((b) => (
                              <div
                                key={b.id}
                                className={`sf-notebook-card ${getNoteColorClass(b.id)} px-2 pt-2.5 pb-1.5 mb-2 text-[11px] leading-tight space-y-0.5`}
                              >
                                <PaperclipBadge className="w-3.5 h-5 absolute -top-2.5 left-1.5 z-10" />
                                <SpiralHolesBar count={4} className="mb-1 pl-3" />
                                <div className="flex items-start justify-between gap-1">
                                  <span className={`font-semibold truncate ${b.isCompleted ? 'line-through opacity-60' : ''}`}>
                                    {b.title}
                                  </span>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(b)}
                                      className="p-0.5 opacity-75 hover:opacity-100 rounded"
                                      aria-label={`Edit ${b.title}`}
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteBlock(b.id)}
                                      className="p-0.5 opacity-75 hover:opacity-100 rounded"
                                      aria-label={`Delete ${b.title}`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                                <div className="sf-note-meta text-[10px] font-mono tabular-nums">
                                  {b.startTime}–{b.endTime}
                                </div>
                              </div>
                            ))}

                            {isEmpty && (
                              <button
                                type="button"
                                onClick={() => openAddModal(d.date, hhmm, nextHHMM)}
                                aria-label={`Add study block on ${d.label} at ${hhmm}`}
                                className="w-full h-14 rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                                style={{ backgroundColor: 'var(--sf-cell)', color: 'var(--sf-muted)' }}
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Day Timeline + Unscheduled Action Items Tray */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 relative z-10">
          <section
            className="lg:col-span-8 rounded-xl border p-5 space-y-4 sf-stationery-card"
            style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
          >
            {dayAllDay.length > 0 && (
              <div className="space-y-1.5">
                {dayAllDay.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-3 py-2 rounded-lg border flex items-center gap-2 text-xs font-medium"
                    style={{ backgroundColor: 'var(--sf-locked-bg)', borderColor: 'var(--sf-border)', color: 'var(--sf-locked-ink)' }}
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>All-day (Read-Only): {ev.title}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2.5">
              {/* Combine locked events, study blocks, and open free slots sorted chronologically */}
              {[
                ...externalTimed
                  .filter((e) => e.date === activeDayISO)
                  .map((e) => ({ kind: 'locked' as const, start: e.startTime, end: e.endTime, ev: e })),
                ...studyBlocks
                  .filter((b) => b.date === activeDayISO)
                  .map((b) => ({ kind: 'block' as const, start: b.startTime, end: b.endTime, block: b })),
                ...dayFreeSlots.map((f) => ({ kind: 'free' as const, start: f.startTime, end: f.endTime, slot: f })),
              ]
                .sort((a, b) => a.start.localeCompare(b.start))
                .map((row, idx) => {
                  if (row.kind === 'locked') {
                    return (
                      <div key={`lk-${idx}`} className="sf-vellum-slip p-2 pt-2">
                        <SpiralHolesBar count={8} className="mb-1.5" />
                        <div className="sf-vellum-inner px-3 py-2 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
                              {row.start}–{row.end}
                            </span>
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span className="text-sm font-medium truncate">{row.ev.title}</span>
                          </div>
                          <span className="sf-vellum-meta text-[11px] font-medium shrink-0">Read-Only</span>
                        </div>
                      </div>
                    );
                  }
                  if (row.kind === 'free') {
                    return (
                      <button
                        key={`fr-${idx}`}
                        type="button"
                        onClick={() => openAddModal(activeDayISO, row.start, minutesToTime(Math.min(timeToMinutes(row.end), timeToMinutes(row.start) + 60)))}
                        className="w-full p-3.5 rounded-lg border border-dashed flex items-center justify-between gap-3 text-left transition-opacity hover:opacity-90"
                        style={{ backgroundColor: 'var(--sf-free-bg)', borderColor: 'var(--sf-accent-soft)', color: 'var(--sf-free-ink)' }}
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-xs font-semibold tabular-nums">
                            {row.start}–{row.end}
                          </span>
                          <span className="text-xs font-semibold">
                            Free Slot · {row.slot.durationMinutes} min open
                          </span>
                        </div>
                        <span className="text-xs font-medium inline-flex items-center gap-1 shrink-0">
                          <Plus className="w-3.5 h-3.5" />
                          Schedule Here
                        </span>
                      </button>
                    );
                  }
                  return (
                    <div
                      key={`bl-${row.block.id}`}
                      className={`sf-notebook-card ${getNoteColorClass(row.block.id)} px-3.5 pt-3 pb-3 mt-2`}
                    >
                      <PaperclipBadge className="w-4 h-6 absolute -top-3 left-3 z-10" />
                      <SpiralHolesBar count={8} className="mb-1.5 pl-6" />
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => onUpdateBlock(row.block.id, { isCompleted: !row.block.isCompleted })}
                            className="w-5 h-5 rounded border flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: row.block.isCompleted ? 'var(--sf-accent)' : 'rgba(255,255,255,0.7)',
                              borderColor: 'var(--sf-paper-border)',
                              color: row.block.isCompleted ? 'var(--sf-accent-ink)' : 'transparent',
                            }}
                            aria-label="Toggle block complete"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
                            {row.start}–{row.end}
                          </span>
                          <span className={`text-sm font-semibold truncate ${row.block.isCompleted ? 'line-through opacity-60' : ''}`}>
                            {row.block.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(row.block)}
                            className="p-1.5 rounded hover:opacity-75"
                            aria-label="Edit study block"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBlock(row.block.id)}
                            className="p-1.5 rounded hover:opacity-75"
                            aria-label="Delete study block"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>

          <aside
            className="relative overflow-hidden lg:col-span-4 rounded-xl border p-4 space-y-3 self-start sf-stationery-card"
            style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
          >
            <div className="relative z-10 space-y-0.5">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--sf-ink)' }}>
                Unscheduled Action Items
              </h2>
              {latestSourceTitle && (
                <p className="text-[11px] truncate" style={{ color: 'var(--sf-muted)' }}>
                  From: {latestSourceTitle}
                </p>
              )}
            </div>
            {unscheduledActions.length === 0 ? (
              <div className="relative py-4 text-center">
                <CornerBotanicalAccent theme={theme} className="w-16 h-16 absolute -bottom-3 -right-3 z-0" />
                <p className="relative z-10 text-xs" style={{ color: 'var(--sf-muted)' }}>
                  {latestSourceTitle
                    ? 'All action items for your latest source are scheduled.'
                    : 'Extract tasks in StudyFlow Companion to auto-slot them here.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {unscheduledActions.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg border space-y-2"
                    style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
                  >
                    <div className="text-xs font-medium" style={{ color: 'var(--sf-ink)' }}>{item.task}</div>
                    <div className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>
                      {item.owner} · {item.dueDate}
                    </div>
                    <button
                      type="button"
                      onClick={() => onAutoSlotAction(item)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md border"
                      style={{ backgroundColor: 'var(--sf-free-bg)', color: 'var(--sf-free-ink)', borderColor: 'var(--sf-border)' }}
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      Auto-Slot into Next Free Gap
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Editable Study Block Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveBlockModal}
            className="w-full max-w-md rounded-xl border p-6 space-y-4 shadow-xl"
            style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold" style={{ color: 'var(--sf-ink)' }}>
                {editingBlockId ? 'Edit Study Block' : 'Add Editable Study Block'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} style={{ color: 'var(--sf-muted)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={blockTitle}
              onChange={(e) => setBlockTitle(e.target.value)}
              placeholder="e.g. Revise B-Tree page 14"
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                required
                value={blockDate}
                onChange={(e) => setBlockDate(e.target.value)}
                className="rounded-lg border px-2 py-2 text-xs tabular-nums"
                style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              />
              <input
                type="time"
                required
                value={blockStart}
                onChange={(e) => setBlockStart(e.target.value)}
                className="rounded-lg border px-2 py-2 text-xs tabular-nums"
                style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              />
              <input
                type="time"
                required
                value={blockEnd}
                onChange={(e) => setBlockEnd(e.target.value)}
                className="rounded-lg border px-2 py-2 text-xs tabular-nums"
                style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              />
            </div>
            <input
              type="text"
              value={blockTag}
              onChange={(e) => setBlockTag(e.target.value)}
              placeholder="#ExamPrep"
              className="w-full rounded-lg border px-3 py-2 text-xs"
              style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border"
                style={{ borderColor: 'var(--sf-border)', color: 'var(--sf-muted)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg"
                style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
              >
                {editingBlockId ? 'Update Block' : 'Save Block'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Read-Only External Calendar Event Info Modal */}
      {lockedInfo && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div
            className="w-full max-w-sm rounded-xl border p-5 space-y-3 shadow-xl"
            style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--sf-muted)' }}>
                <Lock className="w-3.5 h-3.5" />
                External Calendar Event (Read-Only)
              </div>
              <button type="button" onClick={() => setLockedInfo(null)} style={{ color: 'var(--sf-muted)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-base font-bold" style={{ color: 'var(--sf-ink)' }}>{lockedInfo.title}</h3>
            <p className="text-xs tabular-nums" style={{ color: 'var(--sf-muted)' }}>
              {lockedInfo.date} · {lockedInfo.startTime}–{lockedInfo.endTime} (SAST)
            </p>
            {lockedInfo.location && <p className="text-xs" style={{ color: 'var(--sf-ink)' }}>Location: {lockedInfo.location}</p>}
            <p className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>
              Synced from your external .ics feed. Edit or delete this event inside your Google or Outlook calendar.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
