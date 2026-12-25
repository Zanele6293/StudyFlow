import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BUFFER_ZONES } from '../../lib/bufferEngine';
import type { NudgeEventRecord, ReflectionRecord, TaskRecord, UserProfile } from '../../types';

interface ProgressViewProps {
  profile: UserProfile | null;
  tasks: TaskRecord[];
  nudges: NudgeEventRecord[];
  reflections: ReflectionRecord[];
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  profile,
  tasks,
  nudges,
  reflections,
}) => {
  const completedTasks = useMemo(
    () => tasks.filter((t) => t.status === 'completed' || t.status === 'recovered'),
    [tasks],
  );

  // Build real 7-day completion & recovery series from persisted task timestamps
  const dailyData = useMemo(() => {
    const days: Array<{ key: string; label: string; completed: number; recovered: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      days.push({ key, label, completed: 0, recovered: 0 });
    }

    for (const task of completedTasks) {
      const ts = task.completedAtMs || task.lastInteractionMs || task.createdAtMs;
      if (!ts) continue;
      const key = new Date(ts).toISOString().slice(0, 10);
      const bucket = days.find((d) => d.key === key);
      if (!bucket) continue;
      if (task.status === 'recovered') bucket.recovered += 1;
      else bucket.completed += 1;
    }

    return days;
  }, [completedTasks]);

  const zoneBreakdown = useMemo(() => {
    return BUFFER_ZONES.map((z) => {
      const zTasks = tasks.filter((t) => t.zone === z.id);
      const done = zTasks.filter((t) => t.status === 'completed' || t.status === 'recovered').length;
      const open = zTasks.length - done;
      return {
        zone: z.label.replace(' Focus', '').replace(' Deep Work', '').replace(' Review', '').replace(' Buffer', ''),
        open,
        done,
      };
    });
  }, [tasks]);

  const averageMood = useMemo(() => {
    if (reflections.length === 0) return '—';
    const avg = reflections.reduce((s, r) => s + r.moodScore, 0) / reflections.length;
    return `${avg.toFixed(1)} / 5`;
  }, [reflections]);

  const refocusedNudges = nudges.filter((n) => n.actionTaken === 'refocused').length;

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Progress & Recovery Analytics</h1>
        <p className="text-sm text-[#475569] max-w-2xl">
          Track real completion streaks, sessions rescued from overflow, and how evenly your workload sits across daily buffer zones.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E4E7EC] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E4E7EC]">
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Current Streak</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#0F172A] tabular-nums">
            {profile?.currentStreak ?? 0}d
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            Best: {profile?.longestStreak ?? 0}d
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Recovered Sessions</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#15803D] tabular-nums">
            {profile?.totalRecoveredSessions ?? tasks.filter((t) => t.status === 'recovered').length}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">Cleared without backlog</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Nudges Refocused</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#0F172A] tabular-nums">
            {refocusedNudges}
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">Of {nudges.length} total nudges</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Avg Reflection Mood</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#0F172A] tabular-nums">{averageMood}</div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            {reflections.length} {reflections.length === 1 ? 'entry' : 'entries'}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">7-Day Completion Momentum</h2>
            <p className="text-xs text-[#64748B] mt-0.5">Standard completions vs. recovered overflow sessions.</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E7EC" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E4E7EC',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="completed" name="Completed" stackId="a" fill="#1D4ED8" radius={[0, 0, 0, 0]} />
                <Bar dataKey="recovered" name="Recovered" stackId="a" fill="#15803D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">Buffer Zone Distribution</h2>
            <p className="text-xs text-[#64748B] mt-0.5">Open vs. completed tasks across daily energy windows.</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={zoneBreakdown} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E7EC" vertical={false} />
                <XAxis dataKey="zone" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E4E7EC',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="open" name="Open" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="done" name="Completed" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Recent Accountability Nudge Log */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E7EC]">
          <h2 className="text-base font-semibold text-[#0F172A]">Accountability Nudge History</h2>
          <p className="text-xs text-[#64748B] mt-0.5">Recent engagement resets triggered when tasks stalled or completed rapidly.</p>
        </div>
        {nudges.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            No nudges logged yet. Use Focus Boost whenever you need a quick mental reset.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E7EC]">
            {nudges.slice(0, 10).map((n) => (
              <div key={n.id} className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <div className="font-medium text-[#0F172A] truncate">{n.videoTitle}</div>
                  <div className="text-xs text-[#64748B]">
                    {n.channelName} · Reason: {n.triggerReason.replace('_', ' ')}
                  </div>
                </div>
                <div className="text-xs text-[#475569] capitalize shrink-0">
                  {n.actionTaken} ·{' '}
                  {new Date(n.createdAtMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
