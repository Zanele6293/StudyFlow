import React, { useState } from 'react';
import { Bell, CalendarPlus, Check, Copy, Download, MapPin } from 'lucide-react';
import { minutesToTime, timeToMinutes } from '../lib/studyflowService';
import type { StudyPlanPriority, StudyPlanResponse, StudyPlanTask } from '../types';

interface StudyPlanPanelProps {
  plan: StudyPlanResponse;
  onUpdatePlan: (next: StudyPlanResponse) => void;
  onAddTaskToTimetable: (date: string, task: StudyPlanTask) => Promise<void>;
  onAddAllToTimetable: () => Promise<void>;
  onShowToast: (msg: string) => void;
}

function buildReminderMessage(task: StudyPlanTask): string {
  return `Up next at ${task.start_time} (${task.duration_mins}m): ${task.title}. Ends at ${task.end_time}. Open ${task.source_anchor} to begin.`;
}

function toCleanExportJson(plan: StudyPlanResponse): string {
  const payload = {
    summary: plan.summary,
    schedule: plan.schedule.map((day) => ({
      date: day.date,
      tasks: day.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        start_time: t.start_time,
        end_time: t.end_time,
        duration_mins: t.duration_mins,
        is_editable: true,
        source_anchor: t.source_anchor,
        reminder: {
          trigger_mins_before: 5,
          message: t.reminder.message,
        },
      })),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export const StudyPlanPanel: React.FC<StudyPlanPanelProps> = ({
  plan,
  onUpdatePlan,
  onAddTaskToTimetable,
  onAddAllToTimetable,
  onShowToast,
}) => {
  const [schedulingId, setSchedulingId] = useState<string | null>(null);
  const [schedulingAll, setSchedulingAll] = useState(false);

  const patchTask = (
    date: string,
    taskId: string,
    updater: (t: StudyPlanTask) => StudyPlanTask,
  ) => {
    const nextSchedule = plan.schedule.map((day) => {
      if (day.date !== date) return day;
      return {
        ...day,
        tasks: day.tasks.map((t) => (t.id === taskId ? updater(t) : t)),
      };
    });
    onUpdatePlan({ ...plan, schedule: nextSchedule });
  };

  const handleStartChange = (date: string, task: StudyPlanTask, nextStart: string) => {
    if (!/^\d{2}:\d{2}$/.test(nextStart)) return;
    const nextEnd = minutesToTime(timeToMinutes(nextStart) + task.duration_mins);
    patchTask(date, task.id, (cur) => {
      const updated: StudyPlanTask = {
        ...cur,
        start_time: nextStart,
        end_time: nextEnd,
        is_editable: true,
      };
      return { ...updated, reminder: { trigger_mins_before: 5, message: buildReminderMessage(updated) } };
    });
  };

  const handleEndChange = (date: string, task: StudyPlanTask, nextEnd: string) => {
    if (!/^\d{2}:\d{2}$/.test(nextEnd)) return;
    const diff = timeToMinutes(nextEnd) - timeToMinutes(task.start_time);
    const nextDuration = Math.max(15, Math.min(120, diff > 0 ? diff : task.duration_mins));
    patchTask(date, task.id, (cur) => {
      const updated: StudyPlanTask = {
        ...cur,
        end_time: nextEnd,
        duration_mins: nextDuration,
        is_editable: true,
      };
      return { ...updated, reminder: { trigger_mins_before: 5, message: buildReminderMessage(updated) } };
    });
  };

  const handleDurationChange = (date: string, task: StudyPlanTask, rawMins: number) => {
    const nextDuration = Math.max(15, Math.min(plan.inputs.max_block_mins || 60, Math.round(rawMins || 15)));
    const nextEnd = minutesToTime(timeToMinutes(task.start_time) + nextDuration);
    patchTask(date, task.id, (cur) => {
      const updated: StudyPlanTask = {
        ...cur,
        duration_mins: nextDuration,
        end_time: nextEnd,
        is_editable: true,
      };
      return { ...updated, reminder: { trigger_mins_before: 5, message: buildReminderMessage(updated) } };
    });
  };

  const handleTogglePriority = (date: string, task: StudyPlanTask) => {
    const nextPriority: StudyPlanPriority = task.priority === 'HIGH' ? 'FLEX' : 'HIGH';
    patchTask(date, task.id, (cur) => ({ ...cur, priority: nextPriority }));
  };

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(toCleanExportJson(plan));
    onShowToast('Copied Study Plan JSON to clipboard.');
  };

  const handleDownloadJson = () => {
    const blob = new Blob([toCleanExportJson(plan)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyflow-plan-${plan.inputs.deadline}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const unscheduledDays = plan.schedule
    .map((day) => ({
      ...day,
      tasks: day.tasks.filter((t) => !t.scheduled),
    }))
    .filter((day) => day.tasks.length > 0);
  const totalTasks = plan.schedule.reduce((acc, d) => acc + d.tasks.length, 0);
  const totalScheduled = plan.schedule.reduce(
    (acc, d) => acc + d.tasks.filter((t) => t.scheduled).length,
    0,
  );
  const totalRemaining = totalTasks - totalScheduled;
  const capMinutes = Math.round(plan.inputs.daily_cap_hours * 60);

  return (
    <div className="space-y-5">
      {/* Header & Summary Card */}
      <section
        className="rounded-xl border overflow-hidden sf-stationery-card"
        style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
      >
        <div
          className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
        >
          <div className="min-w-0">
            <h2 className="text-base font-bold" style={{ color: 'var(--sf-ink)' }}>
              Day-by-Day Smart Study Plan
            </h2>
            <p className="text-[11px] tabular-nums" style={{ color: 'var(--sf-muted)' }}>
              Window {plan.inputs.study_window} · Max {plan.inputs.max_block_mins}m blocks · Cap {plan.inputs.daily_cap_hours}h/day · 15–20% calm buffer reserved
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap"
              style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
            >
              <Copy className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap"
              style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
            >
              <Download className="w-3.5 h-3.5" />
              .json
            </button>
            <button
              type="button"
              disabled={schedulingAll || totalScheduled === totalTasks}
              onClick={async () => {
                setSchedulingAll(true);
                try {
                  await onAddAllToTimetable();
                } finally {
                  setSchedulingAll(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-60 whitespace-nowrap"
              style={{ backgroundColor: 'var(--sf-accent)', color: 'var(--sf-accent-ink)' }}
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              {totalScheduled === totalTasks
                ? 'All Added to Timetable'
                : schedulingAll
                  ? 'Sending...'
                  : 'Send All to Timetable'}
            </button>
          </div>
        </div>
        <div className="px-5 py-4 space-y-2">
          <p className="text-sm leading-relaxed" style={{ color: 'var(--sf-ink)' }}>
            {plan.summary}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--sf-muted)' }}>
            <span>Deadline: {plan.inputs.deadline}</span>
            <span aria-hidden="true">·</span>
            <span>Mastered (light review only): {plan.inputs.known_topics}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {totalRemaining} remaining · {totalScheduled} scheduled
            </span>
          </div>
        </div>
      </section>

      {/* Day-by-Day Editable Cards (Unscheduled Only) */}
      {unscheduledDays.length === 0 ? (
        <section
          className="rounded-xl border p-8 text-center space-y-2 sf-stationery-card"
          style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
        >
          <Check className="w-6 h-6 mx-auto" style={{ color: 'var(--sf-accent)' }} />
          <h3 className="text-sm font-semibold" style={{ color: 'var(--sf-ink)' }}>
            All study blocks are scheduled
          </h3>
          <p className="text-xs leading-relaxed max-w-md mx-auto" style={{ color: 'var(--sf-muted)' }}>
            Every block from this plan has been moved to your Smart Timetable. You can still copy or download the full JSON plan above.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {unscheduledDays.map((day) => {
            const dayMins = day.tasks.reduce((sum, t) => sum + t.duration_mins, 0);
            return (
              <section
                key={day.date}
                className="rounded-xl border overflow-hidden sf-stationery-card"
                style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
              >
                <div
                  className="px-5 py-3 border-b flex items-center justify-between gap-2"
                  style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
                >
                  <span className="text-sm font-semibold tabular-nums font-mono" style={{ color: 'var(--sf-ink)' }}>
                    {day.date}
                  </span>
                  <span className="text-xs tabular-nums font-mono" style={{ color: 'var(--sf-muted)' }}>
                    {dayMins}m remaining / {capMinutes}m cap · {day.tasks.length} {day.tasks.length === 1 ? 'block' : 'blocks'}
                  </span>
                </div>

                <div className="divide-y" style={{ borderColor: 'var(--sf-border)' }}>
                  {day.tasks.map((task) => {
                    const isHigh = task.priority === 'HIGH';
                    return (
                      <div key={task.id} className="p-4 space-y-3" style={{ borderColor: 'var(--sf-border)' }}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold" style={{ color: 'var(--sf-ink)' }}>
                                {task.title}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleTogglePriority(day.date, task)}
                                title="Click to toggle HIGH / FLEX priority"
                                className="px-2 py-0.5 text-[10px] font-semibold tracking-wider rounded border transition-colors"
                                style={{
                                  backgroundColor: isHigh ? 'var(--sf-accent-tint)' : 'var(--sf-cell)',
                                  borderColor: isHigh ? 'var(--sf-accent-soft)' : 'var(--sf-border)',
                                  color: isHigh ? 'var(--sf-accent)' : 'var(--sf-muted)',
                                }}
                              >
                                {task.priority}
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--sf-muted)' }}>
                              <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--sf-accent)' }} />
                              <span>{task.source_anchor}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={schedulingId === task.id}
                            onClick={async () => {
                              setSchedulingId(task.id);
                              try {
                                await onAddTaskToTimetable(day.date, task);
                              } finally {
                                setSchedulingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 disabled:opacity-70"
                            style={{
                              backgroundColor: 'var(--sf-surface)',
                              borderColor: 'var(--sf-border)',
                              color: 'var(--sf-ink)',
                            }}
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            {schedulingId === task.id ? 'Adding...' : 'Add to Timetable'}
                          </button>
                        </div>

                        {/* Editable Start Time, End Time & Duration */}
                        <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--sf-muted)' }}>
                          <label className="inline-flex items-center gap-1.5">
                            Start
                            <input
                              type="time"
                              value={task.start_time}
                              onChange={(e) => handleStartChange(day.date, task, e.target.value)}
                              className="rounded-md border px-2 py-1 text-xs font-mono tabular-nums"
                              style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                            />
                          </label>
                          <label className="inline-flex items-center gap-1.5">
                            End
                            <input
                              type="time"
                              value={task.end_time}
                              onChange={(e) => handleEndChange(day.date, task, e.target.value)}
                              className="rounded-md border px-2 py-1 text-xs font-mono tabular-nums"
                              style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                            />
                          </label>
                          <label className="inline-flex items-center gap-1.5">
                            Mins
                            <input
                              type="number"
                              min={15}
                              max={plan.inputs.max_block_mins || 60}
                              step={5}
                              value={task.duration_mins}
                              onChange={(e) => handleDurationChange(day.date, task, Number(e.target.value))}
                              className="w-16 rounded-md border px-2 py-1 text-xs font-mono tabular-nums"
                              style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                            />
                          </label>
                        </div>

                        {/* Smart GPS Reminder Nudge (5 min before) */}
                        <div
                          className="rounded-lg border px-3 py-2 flex items-start gap-2 text-xs leading-relaxed"
                          style={{ backgroundColor: 'var(--sf-cell)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
                        >
                          <Bell className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: 'var(--sf-accent)' }} />
                          <div>
                            <span className="font-medium" style={{ color: 'var(--sf-muted)' }}>
                              GPS reminder ({task.reminder.trigger_mins_before}m before):{' '}
                            </span>
                            <span>{task.reminder.message}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
