import React from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BUFFER_ZONES,
  formatShortDate,
  getZoneLabel,
  isOverdue,
  suggestZoneForGap,
} from '../../lib/bufferEngine';
import { CornerBotanicalAccent } from '../CornerBotanicalAccent';
import type { BufferZone, IdleBlockRecord, NudgeReason, TaskRecord, UserProfile } from '../../types';

interface BufferDashboardViewProps {
  profile: UserProfile | null;
  tasks: TaskRecord[];
  idleBlocks: IdleBlockRecord[];
  onScanIdleBlocks: () => void;
  onClaimBlock: (block: IdleBlockRecord, task: TaskRecord) => void;
  onDismissBlock: (blockId: string) => void;
  onMoveZone: (task: TaskRecord, zone: BufferZone) => void;
  onStartFocus: (task: TaskRecord) => void;
  onToggleComplete: (task: TaskRecord) => void;
  onTogglePinTop3: (task: TaskRecord) => void;
  onAutoPickTop3: () => void;
  onOpenNudge: (task: TaskRecord | null, reason: NudgeReason) => void;
  onOpenCapture: () => void;
  onSeedSample: () => void;
  scanning: boolean;
  seeding: boolean;
}

export const BufferDashboardView: React.FC<BufferDashboardViewProps> = ({
  profile,
  tasks,
  idleBlocks,
  onScanIdleBlocks,
  onClaimBlock,
  onDismissBlock,
  onMoveZone,
  onStartFocus,
  onToggleComplete,
  onTogglePinTop3,
  onAutoPickTop3,
  onOpenNudge,
  onOpenCapture,
  onSeedSample,
  scanning,
  seeding,
}) => {
  const activeTasks = tasks.filter((t) => t.status !== 'completed' && t.status !== 'recovered');
  const overflowTasks = activeTasks.filter((t) => t.zone === 'overflow');
  const availableBlocks = idleBlocks.filter((b) => b.status === 'available');
  const pinnedTop3 = activeTasks
    .filter((t) => Boolean(t.pinnedTop3))
    .sort((a, b) => b.computedWeight - a.computedWeight)
    .slice(0, 3);

  const totalCompleted = profile?.totalCompletedTasks ?? tasks.filter((t) => t.status === 'completed' || t.status === 'recovered').length;
  const currentStreak = profile?.currentStreak ?? 0;
  const recoveredCount = profile?.totalRecoveredSessions ?? tasks.filter((t) => t.status === 'recovered').length;

  return (
    <div className="relative space-y-8">
      <CornerBotanicalAccent className="w-28 h-28 fixed top-14 right-0 z-0 hidden sm:block" />
      {/* Header row & compact KPI strip */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Today's Priority Buffer</h1>
          <p className="text-sm text-[#475569] max-w-2xl">
            A calm fallback for when rigid schedules slip: pin your Top 3 priorities, group everything else into flexible energy windows, and shift stalled tasks into open gaps without wrecking tomorrow.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onScanIdleBlocks}
            disabled={scanning}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning Gaps...' : 'Detect Idle Gaps'}
          </button>
        </div>
      </div>

      {/* Flat KPI row separated by hairlines */}
      <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E4E7EC] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E4E7EC] sf-stationery-card">
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Active Queue</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#0F172A] tabular-nums">{activeTasks.length}</div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">{overflowTasks.length} in overflow</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Daily Streak</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#0F172A] tabular-nums">{currentStreak}d</div>
          <div className="mt-1 text-xs text-[#15803D]">Consistent completion</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Recovered Sessions</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#0F172A] tabular-nums">{recoveredCount}</div>
          <div className="mt-1 text-xs text-[#64748B]">Saved from backlog</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Completed Total</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#0F172A] tabular-nums">{totalCompleted}</div>
          <div className="mt-1 text-xs text-[#64748B]">Across all captured notes</div>
        </div>
      </div>

      {/* Today's Top 3 Focus Card (Additive) */}
      <section className="relative z-10 bg-white border border-[#E4E7EC] rounded-xl overflow-hidden sf-stationery-card">
        <div className="px-6 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Today's Top 3 Focus</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Pin the 3 tasks that matter most today so you never lose clarity inside the full buffer queue.
            </p>
          </div>
          <button
            type="button"
            onClick={onAutoPickTop3}
            disabled={activeTasks.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Auto-Pick Top 3
          </button>
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {[0, 1, 2].map((slotIdx) => {
            const pinned = pinnedTop3[slotIdx];
            if (!pinned) {
              return (
                <div
                  key={`slot-${slotIdx}`}
                  className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8F9FB] px-4 py-5 flex flex-col justify-center gap-1 text-center"
                >
                  <span className="text-[11px] font-mono font-semibold text-[#64748B]">SLOT {slotIdx + 1}</span>
                  <span className="text-xs text-[#64748B]">
                    Pin a task below or click Auto-Pick Top 3
                  </span>
                </div>
              );
            }
            const overdue = isOverdue(pinned.dueDate);
            return (
              <div
                key={pinned.id}
                className="rounded-lg border border-[#E4E7EC] bg-[#FFFFFF] px-4 py-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleComplete(pinned)}
                    aria-label={`Complete pinned task ${pinned.title}`}
                    className="mt-0.5 w-5 h-5 rounded-md border border-[#CBD5E1] hover:border-[#15803D] flex items-center justify-center text-transparent hover:text-[#15803D] transition-colors shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-semibold text-[#1D4ED8] tabular-nums">
                        #{slotIdx + 1} · W {pinned.computedWeight}
                      </span>
                      <button
                        type="button"
                        onClick={() => onTogglePinTop3(pinned)}
                        aria-label={`Unpin ${pinned.title}`}
                        className="p-0.5 text-[#64748B] hover:text-[#0F172A] rounded"
                      >
                        <PinOff className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 text-sm font-medium text-[#0F172A] leading-snug line-clamp-2">{pinned.title}</p>
                  </div>
                </div>
                <div className="pl-7 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#64748B]">
                  <span className={overdue ? 'text-[#B45309] font-medium' : ''}>{formatShortDate(pinned.dueDate)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{pinned.estimatedMinutes}m</span>
                  <span aria-hidden="true">·</span>
                  <span>{getZoneLabel(pinned.zone)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Automated Catch-Up Logic & Idle-Time Detection */}
      {availableBlocks.length > 0 && (
        <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Detected Idle Gaps · Catch-Up Re-Allocation</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Spontaneous free blocks found inside today's buffer. Re-allocate stalled or overflow tasks without cascading tomorrow's schedule.
              </p>
            </div>
            <span className="text-xs font-mono text-[#B45309] tabular-nums">
              {availableBlocks.length} {availableBlocks.length === 1 ? 'gap' : 'gaps'} open
            </span>
          </div>
          <div className="divide-y divide-[#E4E7EC]">
            {availableBlocks.map((block) => {
              const suggested = suggestZoneForGap(block, tasks);
              return (
                <div key={block.id} className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-[#0F172A]">{block.label}</span>
                      <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                      <span className="font-mono text-xs text-[#475569] tabular-nums">
                        {block.startTime}–{block.endTime} ({block.durationMinutes}m)
                      </span>
                      <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                      <span className="text-xs text-[#64748B]">Target: {getZoneLabel(block.suggestedZone)}</span>
                    </div>
                    {suggested ? (
                      <p className="text-xs text-[#475569]">
                        Recommended shift: <span className="font-medium text-[#0F172A]">{suggested.title}</span>{' '}
                        <span className="text-[#64748B] tabular-nums">
                          ({suggested.estimatedMinutes}m · Weight {suggested.computedWeight})
                        </span>
                      </p>
                    ) : (
                      <p className="text-xs text-[#64748B]">
                        No overflow or stalled tasks need recovery right now. Keep this space open for rest.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {suggested && (
                      <button
                        type="button"
                        onClick={() => onClaimBlock(block, suggested)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Shift Task Here
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDismissBlock(block.id)}
                      className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F3F7] rounded-lg transition-colors"
                      aria-label="Dismiss gap"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Empty State when user has zero tasks */}
      {tasks.length === 0 ? (
        <div className="relative z-10 overflow-hidden bg-white border border-[#E4E7EC] rounded-xl p-12 text-center space-y-4 sf-stationery-card">
          <CornerBotanicalAccent className="w-28 h-28 absolute -top-2 -right-2 z-0 hidden sm:block" />
          <div className="relative z-10 mx-auto w-11 h-11 rounded-xl bg-[#F1F3F7] flex items-center justify-center text-[#1D4ED8]">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="relative z-10 max-w-md mx-auto space-y-1.5">
            <h2 className="text-lg font-semibold text-[#0F172A]">Your flexible buffer is ready</h2>
            <p className="text-sm text-[#475569]">
              Paste a messy note or dictate a voice memo to automatically extract prioritized tasks into your daily zones—or load a sample sprint to explore.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onOpenCapture}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Capture First Note
            </button>
            <button
              type="button"
              onClick={onSeedSample}
              disabled={seeding}
              className="px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {seeding ? 'Loading Sample...' : 'Load Sample Sprint'}
            </button>
          </div>
        </div>
      ) : (
        /* 4-Zone Flexible Buffer Grid */
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {BUFFER_ZONES.map((zone) => {
            const zoneTasks = activeTasks
              .filter((t) => t.zone === zone.id)
              .sort((a, b) => b.computedWeight - a.computedWeight);
            const loadMinutes = zoneTasks.reduce((sum, t) => sum + t.estimatedMinutes, 0);
            const loadPct = Math.min(100, Math.round((loadMinutes / zone.targetMinutes) * 100));
            const isOverloaded = loadMinutes > zone.targetMinutes;

            return (
              <section key={zone.id} className="bg-white border border-[#E4E7EC] rounded-xl flex flex-col">
                <div className="px-5 py-4 border-b border-[#E4E7EC] space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold text-[#0F172A]">{zone.label}</h2>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        {zone.windowLabel} · {zone.description}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`text-xs font-mono font-medium tabular-nums ${isOverloaded ? 'text-[#B45309]' : 'text-[#475569]'}`}>
                        {loadMinutes}m / {zone.targetMinutes}m
                      </div>
                      <div className="text-[11px] text-[#64748B] tabular-nums">
                        {zoneTasks.length} {zoneTasks.length === 1 ? 'task' : 'tasks'}
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-[#F1F3F7] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-transform origin-left ${
                        isOverloaded ? 'bg-[#B45309]' : zone.id === 'overflow' ? 'bg-[#64748B]' : 'bg-[#1D4ED8]'
                      }`}
                      style={{ width: `${loadPct}%` }}
                    />
                  </div>
                </div>

                {zoneTasks.length === 0 ? (
                  <div className="px-5 py-10 text-center text-xs text-[#64748B]">
                    No active tasks assigned to {zone.label.toLowerCase()}.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E4E7EC]">
                    {zoneTasks.map((task) => {
                      const overdue = isOverdue(task.dueDate);
                      const isStalled = task.stallCount > 0;
                      const inProgress = task.status === 'in_progress';

                      return (
                        <div key={task.id} className="px-5 py-4 hover:bg-[#F8F9FB]/70 transition-colors space-y-2">
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => onToggleComplete(task)}
                              aria-label={`Mark ${task.title} complete`}
                              className="mt-0.5 w-5 h-5 rounded-md border border-[#CBD5E1] hover:border-[#1D4ED8] flex items-center justify-center text-transparent hover:text-[#1D4ED8] transition-colors shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-medium text-[#0F172A] leading-snug">{task.title}</p>
                                <span
                                  className="font-mono text-xs font-medium text-[#475569] tabular-nums shrink-0"
                                  title="Algorithmic priority weight (deadline + difficulty + priority + stall boost)"
                                >
                                  W {task.computedWeight}
                                </span>
                              </div>
                              {task.notes && (
                                <p className="text-xs text-[#64748B] mt-0.5 line-clamp-1">{task.notes}</p>
                              )}

                              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B]">
                                <span className={overdue ? 'text-[#B91C1C] font-medium' : ''}>
                                  {formatShortDate(task.dueDate)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>Owner: {task.ownerName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{task.estimatedMinutes}m</span>
                                <span aria-hidden="true">·</span>
                                <span className="capitalize">{task.priorityLevel}</span>
                                {isStalled && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#B45309] font-medium tabular-nums">
                                      Stalled {task.stallCount}x
                                    </span>
                                  </>
                                )}
                                {inProgress && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#1D4ED8] font-medium">In focus</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="pl-8 flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-2">
                              {!inProgress ? (
                                <button
                                  type="button"
                                  onClick={() => onStartFocus(task)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  Start Focus
                                </button>
                              ) : (
                                <span className="text-xs text-[#1D4ED8] font-medium">Focus timer running</span>
                              )}
                              <button
                                type="button"
                                onClick={() => onTogglePinTop3(task)}
                                className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                                  task.pinnedTop3 ? 'text-[#1D4ED8]' : 'text-[#475569] hover:text-[#0F172A]'
                                }`}
                              >
                                {task.pinnedTop3 ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                                {task.pinnedTop3 ? 'Pinned' : 'Pin Top 3'}
                              </button>
                              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => onOpenNudge(task, isStalled ? 'stall' : task.zone === 'overflow' ? 'overflow' : 'manual_boost')}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] whitespace-nowrap shrink-0"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Need Nudge
                              </button>
                            </div>

                            <select
                              aria-label={`Move ${task.title} to buffer zone`}
                              value={task.zone}
                              onChange={(e) => onMoveZone(task, e.target.value as BufferZone)}
                              className="text-xs text-[#475569] bg-[#F8F9FB] border border-[#E4E7EC] rounded-md px-2 py-1 focus:outline-none focus:border-[#1D4ED8]"
                            >
                              <option value="morning">Morning Focus</option>
                              <option value="afternoon">Afternoon Deep</option>
                              <option value="evening">Evening Review</option>
                              <option value="overflow">Overflow</option>
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
