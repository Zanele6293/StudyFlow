import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  FileText,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatShortDate, getTodayISO, getZoneLabel, isOverdue } from '../../lib/bufferEngine';
import { CornerBotanicalAccent } from '../CornerBotanicalAccent';
import type { BufferZone, NoteRecord, NudgeReason, PriorityLevel, TaskRecord } from '../../types';

interface AllTasksViewProps {
  tasks: TaskRecord[];
  notes: NoteRecord[];
  onCreateTask: (params: {
    title: string;
    ownerName: string;
    dueDate: string;
    zone: BufferZone;
    difficulty: number;
    priorityLevel: PriorityLevel;
    estimatedMinutes: number;
  }) => Promise<void>;
  onMoveZone: (task: TaskRecord, zone: BufferZone) => void;
  onToggleComplete: (task: TaskRecord) => void;
  onTogglePinTop3: (task: TaskRecord) => void;
  onRescheduleToToday: (task: TaskRecord) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenNudge: (task: TaskRecord, reason: NudgeReason) => void;
}

export const AllTasksView: React.FC<AllTasksViewProps> = ({
  tasks,
  notes,
  onCreateTask,
  onMoveZone,
  onToggleComplete,
  onTogglePinTop3,
  onRescheduleToToday,
  onDeleteTask,
  onOpenNudge,
}) => {
  const [search, setSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [drawerTask, setDrawerTask] = useState<TaskRecord | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newOwner, setNewOwner] = useState('Me');
  const [newDue, setNewDue] = useState(getTodayISO());
  const [newZone, setNewZone] = useState<BufferZone>('morning');
  const [newPriority, setNewPriority] = useState<PriorityLevel>('medium');
  const [newMinutes, setNewMinutes] = useState(30);
  const [newDifficulty, setNewDifficulty] = useState(3);
  const [creating, setCreating] = useState(false);

  const todayISO = getTodayISO();

  const noteById = useMemo(() => {
    const map = new Map<string, NoteRecord>();
    for (const n of notes) map.set(n.id, n);
    return map;
  }, [notes]);

  const uniqueOwners = useMemo(() => {
    const set = new Set<string>(['Me']);
    for (const t of tasks) if (t.ownerName) set.add(t.ownerName);
    return Array.from(set).sort();
  }, [tasks]);

  const uniqueTags = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) if (t.tag && t.tag.trim()) set.add(t.tag.trim());
    return Array.from(set).sort();
  }, [tasks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (zoneFilter !== 'all' && t.zone !== zoneFilter) return false;
        if (ownerFilter !== 'all' && t.ownerName !== ownerFilter) return false;
        if (tagFilter !== 'all' && (t.tag || '') !== tagFilter) return false;
        if (
          q &&
          !t.title.toLowerCase().includes(q) &&
          !t.ownerName.toLowerCase().includes(q) &&
          !t.sourceNoteTitle.toLowerCase().includes(q) &&
          !(t.tag || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.computedWeight - a.computedWeight);
  }, [tasks, search, zoneFilter, ownerFilter, tagFilter]);

  const lanes = useMemo(() => {
    const mustDoToday: TaskRecord[] = [];
    const upNext: TaskRecord[] = [];
    const doneArchived: TaskRecord[] = [];

    for (const t of filtered) {
      const done = t.status === 'completed' || t.status === 'recovered';
      if (done) {
        doneArchived.push(t);
      } else if (t.pinnedTop3 || t.dueDate === todayISO || isOverdue(t.dueDate)) {
        mustDoToday.push(t);
      } else {
        upNext.push(t);
      }
    }

    return [
      {
        id: 'today',
        title: 'Must Do Today',
        subtitle: 'Pinned Top 3, due today, or overdue',
        items: mustDoToday,
      },
      {
        id: 'next',
        title: 'Up Next',
        subtitle: 'Upcoming and unscheduled items',
        items: upNext,
      },
      {
        id: 'done',
        title: 'Done & Archived',
        subtitle: 'Completed and recovered sessions',
        items: doneArchived,
      },
    ];
  }, [filtered, todayISO]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      await onCreateTask({
        title: newTitle.trim(),
        ownerName: newOwner.trim() || 'Me',
        dueDate: newDue,
        zone: newZone,
        difficulty: newDifficulty,
        priorityLevel: newPriority,
        estimatedMinutes: newMinutes,
      });
      setNewTitle('');
      setShowAdd(false);
    } finally {
      setCreating(false);
    }
  };

  const linkedNote = drawerTask?.sourceNoteId ? noteById.get(drawerTask.sourceNoteId) : undefined;
  const drawerSummary = drawerTask?.sourceSummary || linkedNote?.summary || '';
  const drawerSnippet = drawerTask?.sourceSnippet || drawerTask?.notes || linkedNote?.rawText || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Centralized Task Board</h1>
          <p className="text-sm text-[#475569]">
            Every actionable item across your notes organized into 3 calm lanes with source context and 1-click rescheduling.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAddSubmit} className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="What needs to get done?"
              className="md:col-span-5 rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
            />
            <input
              type="text"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              placeholder="Owner"
              className="md:col-span-2 rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
            />
            <input
              type="date"
              value={newDue}
              onChange={(e) => setNewDue(e.target.value)}
              className="md:col-span-2 rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
            />
            <select
              value={newZone}
              onChange={(e) => setNewZone(e.target.value as BufferZone)}
              className="md:col-span-3 rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#0F172A] bg-white focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="morning">Morning Focus</option>
              <option value="afternoon">Afternoon Deep Work</option>
              <option value="evening">Evening Review</option>
              <option value="overflow">Overflow Buffer</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#475569]">
              <label className="flex items-center gap-1.5">
                Priority
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
                  className="rounded-md border border-[#D0D5DD] px-2 py-1 bg-white text-[#0F172A]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                Difficulty (1–5)
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={newDifficulty}
                  onChange={(e) => setNewDifficulty(Number(e.target.value))}
                  className="w-14 rounded-md border border-[#D0D5DD] px-2 py-1 tabular-nums text-[#0F172A]"
                />
              </label>
              <label className="flex items-center gap-1.5">
                Est. mins
                <input
                  type="number"
                  min={5}
                  max={240}
                  step={5}
                  value={newMinutes}
                  onChange={(e) => setNewMinutes(Number(e.target.value))}
                  className="w-16 rounded-md border border-[#D0D5DD] px-2 py-1 tabular-nums text-[#0F172A]"
                />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {creating ? 'Adding...' : 'Save Task'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Toolbar (Tag, Owner, Zone, Search) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by tag"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="text-xs text-[#0F172A] bg-white border border-[#D0D5DD] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="all">All Tags</option>
            {uniqueTags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by owner"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="text-xs text-[#0F172A] bg-white border border-[#D0D5DD] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="all">All Owners</option>
            {uniqueOwners.map((owner) => (
              <option key={owner} value={owner}>
                {owner}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by buffer zone"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="text-xs text-[#0F172A] bg-white border border-[#D0D5DD] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="all">All Zones</option>
            <option value="morning">Morning Focus</option>
            <option value="afternoon">Afternoon Deep</option>
            <option value="evening">Evening Review</option>
            <option value="overflow">Overflow</option>
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, owners, tags..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D0D5DD] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>
      </div>

      {/* 3-Lane Board */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {lanes.map((lane) => (
          <section
            key={lane.id}
            className="bg-white border border-[#E4E7EC] rounded-xl flex flex-col min-h-[260px] sf-stationery-card"
          >
            <div className="px-4 py-3.5 border-b border-[#E4E7EC] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#0F172A]">{lane.title}</h2>
                <p className="text-[11px] text-[#64748B]">{lane.subtitle}</p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#475569] tabular-nums shrink-0">
                {lane.items.length}
              </span>
            </div>

            {lane.items.length === 0 ? (
              <div className="relative overflow-hidden p-8 text-center text-xs text-[#64748B] flex-1 flex items-center justify-center">
                <CornerBotanicalAccent className="w-20 h-20 absolute -top-1 -right-1 z-0" />
                <span className="relative z-10">No tasks in {lane.title.toLowerCase()}.</span>
              </div>
            ) : (
              <div className="divide-y divide-[#E4E7EC]">
                {lane.items.map((task) => {
                  const done = task.status === 'completed' || task.status === 'recovered';
                  const overdue = !done && isOverdue(task.dueDate);
                  return (
                    <article key={task.id} className="p-4 space-y-2.5 hover:bg-[#F8F9FB]/70 transition-colors">
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => onToggleComplete(task)}
                          aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
                          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                            done
                              ? 'bg-[#15803D] border-[#15803D] text-white'
                              : 'border-[#CBD5E1] text-transparent hover:border-[#1D4ED8]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className={`text-sm font-medium leading-snug ${done ? 'line-through text-[#94A3B8]' : 'text-[#0F172A]'}`}>
                              {task.title}
                            </p>
                            <span className="font-mono text-[11px] font-medium text-[#64748B] tabular-nums shrink-0">
                              W {task.computedWeight}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#64748B]">
                            <span className={overdue ? 'text-[#B45309] font-medium' : ''}>
                              {formatShortDate(task.dueDate)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{task.ownerName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{task.estimatedMinutes}m</span>
                            {task.tag && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#1D4ED8] font-medium">{task.tag}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Overdue Needs Reschedule banner + 1-click Move to Today */}
                      {overdue && (
                        <div className="ml-7 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#FEF3C7] border border-[#FDE68A] text-[11px]">
                          <span className="font-semibold text-[#B45309]">Needs Reschedule</span>
                          <button
                            type="button"
                            onClick={() => onRescheduleToToday(task)}
                            className="inline-flex items-center gap-1 font-semibold text-[#92400E] hover:underline whitespace-nowrap"
                          >
                            <CalendarPlus className="w-3 h-3" />
                            Move to Today
                          </button>
                        </div>
                      )}

                      <div className="pl-7 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setDrawerTask(task)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#475569] hover:text-[#1D4ED8] bg-[#F1F3F7] rounded-md transition-colors max-w-[180px] truncate"
                          title="Open source note context"
                        >
                          <FileText className="w-3 h-3 shrink-0" />
                          <span className="truncate">{task.sourceNoteTitle || 'Direct Entry'}</span>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <select
                            aria-label={`Zone for ${task.title}`}
                            value={task.zone}
                            onChange={(e) => onMoveZone(task, e.target.value as BufferZone)}
                            className="text-[11px] text-[#475569] bg-[#F8F9FB] border border-[#E4E7EC] rounded-md px-1.5 py-0.5"
                          >
                            <option value="morning">Morning</option>
                            <option value="afternoon">Afternoon</option>
                            <option value="evening">Evening</option>
                            <option value="overflow">Overflow</option>
                          </select>
                          {!done && (
                            <button
                              type="button"
                              onClick={() => onTogglePinTop3(task)}
                              className={`p-1 rounded-md transition-colors ${
                                task.pinnedTop3 ? 'text-[#1D4ED8]' : 'text-[#64748B] hover:text-[#0F172A]'
                              }`}
                              aria-label={task.pinnedTop3 ? `Unpin ${task.title}` : `Pin ${task.title} to Top 3`}
                            >
                              {task.pinnedTop3 ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                            </button>
                          )}
                          {!done && (
                            <button
                              type="button"
                              onClick={() => onOpenNudge(task, task.stallCount > 0 ? 'stall' : 'manual_boost')}
                              className="p-1 text-[#64748B] hover:text-[#1D4ED8] rounded-md transition-colors"
                              aria-label={`Get focus nudge for ${task.title}`}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteTask(task.id)}
                            className="p-1 text-[#64748B] hover:text-[#B91C1C] rounded-md transition-colors"
                            aria-label={`Delete ${task.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>

      {/* Slide-Over Source Context Drawer */}
      {drawerTask && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Task source context">
          <div className="fixed inset-0 bg-black/35" onClick={() => setDrawerTask(null)} />
          <aside className="relative w-full max-w-md bg-white h-full border-l border-[#E4E7EC] shadow-xl flex flex-col z-10 overflow-y-auto">
            <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-start justify-between gap-3 sticky top-0 bg-white">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#64748B] uppercase tracking-wider">Source Context</div>
                <h2 className="text-base font-semibold text-[#0F172A] mt-0.5 leading-snug">
                  {drawerTask.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerTask(null)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg"
                aria-label="Close context drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              <div className="grid grid-cols-2 gap-3 text-xs border-b border-[#E4E7EC] pb-4">
                <div>
                  <div className="text-[#64748B]">Owner</div>
                  <div className="font-medium text-[#0F172A] mt-0.5">{drawerTask.ownerName}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Due Date</div>
                  <div className="font-medium text-[#0F172A] mt-0.5 tabular-nums">{formatShortDate(drawerTask.dueDate)}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Buffer Zone</div>
                  <div className="font-medium text-[#0F172A] mt-0.5">{getZoneLabel(drawerTask.zone)}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Weight &amp; Estimate</div>
                  <div className="font-mono font-medium text-[#0F172A] mt-0.5 tabular-nums">
                    W {drawerTask.computedWeight} · {drawerTask.estimatedMinutes}m
                  </div>
                </div>
              </div>

              {drawerTask.priorityReason && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#0F172A]">Priority Reason</div>
                  <p className="text-xs text-[#475569] leading-relaxed">{drawerTask.priorityReason}</p>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#0F172A]">Source Note</div>
                <div className="text-xs font-medium text-[#1D4ED8]">{drawerTask.sourceNoteTitle || 'Direct Entry'}</div>
                {drawerSummary ? (
                  <p className="text-xs text-[#475569] leading-relaxed">{drawerSummary}</p>
                ) : (
                  <p className="text-xs text-[#64748B]">No parent note summary stored for this task.</p>
                )}
              </div>

              {drawerSnippet && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#0F172A]">Source Snippet</div>
                  <blockquote className="text-xs text-[#475569] leading-relaxed bg-[#F8F9FB] border border-[#E4E7EC] rounded-lg p-3 whitespace-pre-wrap">
                    {drawerSnippet}
                  </blockquote>
                </div>
              )}

              {drawerTask.status !== 'completed' && drawerTask.status !== 'recovered' && isOverdue(drawerTask.dueDate) && (
                <button
                  type="button"
                  onClick={() => {
                    onRescheduleToToday(drawerTask);
                    setDrawerTask(null);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-[#92400E] bg-[#FEF3C7] border border-[#FDE68A] hover:bg-[#FDE68A]/60 rounded-lg transition-colors"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Move to Today
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
