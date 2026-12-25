import type { BufferZone, IdleBlockRecord, PriorityLevel, TaskRecord } from '../types';

export const BUFFER_ZONES: Array<{
  id: BufferZone;
  label: string;
  windowLabel: string;
  description: string;
  targetMinutes: number;
}> = [
  {
    id: 'morning',
    label: 'Morning Focus',
    windowLabel: '08:00 – 12:00',
    description: 'High-clarity analytical work, tough problem sets, and first drafts.',
    targetMinutes: 180,
  },
  {
    id: 'afternoon',
    label: 'Afternoon Deep Work',
    windowLabel: '13:00 – 17:00',
    description: 'Sustained coding, labs, group deliverables, and structured execution.',
    targetMinutes: 180,
  },
  {
    id: 'evening',
    label: 'Evening Review',
    windowLabel: '18:00 – 21:00',
    description: 'Light reading, flashcard review, note synthesis, and next-day prep.',
    targetMinutes: 120,
  },
  {
    id: 'overflow',
    label: 'Overflow Buffer',
    windowLabel: 'Unscheduled Catch-Up',
    description: 'Tasks held safely here until an idle gap opens—never cascading your day.',
    targetMinutes: 90,
  },
];

const PRIORITY_BASE: Record<PriorityLevel, number> = {
  low: 12,
  medium: 28,
  high: 46,
  critical: 64,
};

/**
 * Algorithmic weight engine (0–200):
 * Combines base priority, deadline proximity, task difficulty, and gentle stall boost
 * so tasks automatically surface in the right order within their flexible buffer zone.
 */
export function computeTaskWeight(params: {
  priorityLevel: PriorityLevel;
  difficulty: number;
  dueDate: string;
  stallCount?: number;
}): number {
  const base = PRIORITY_BASE[params.priorityLevel] ?? 28;
  const diffScore = Math.max(1, Math.min(5, Math.round(params.difficulty))) * 7;

  let urgency = 8;
  if (params.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate)) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(`${params.dueDate}T00:00:00`);
    const daysAway = Math.floor((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (daysAway < 0) urgency = 72;
    else if (daysAway === 0) urgency = 60;
    else if (daysAway === 1) urgency = 48;
    else if (daysAway <= 3) urgency = 34;
    else if (daysAway <= 7) urgency = 20;
    else urgency = 10;
  }

  const stallBoost = Math.min(24, (params.stallCount ?? 0) * 6);
  return Math.max(0, Math.min(200, Math.round(base + diffScore + urgency + stallBoost)));
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentWeekKey(): string {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  const week = Math.ceil((days + start.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function formatShortDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'No due date';
  const today = getTodayISO();
  if (iso === today) return 'Due today';

  const dToday = new Date(`${today}T00:00:00`);
  const dTarget = new Date(`${iso}T00:00:00`);
  const diffDays = Math.round((dTarget.getTime() - dToday.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === -1) return 'Overdue · 1d';
  if (diffDays < -1) return `Overdue · ${Math.abs(diffDays)}d`;
  if (diffDays === 1) return 'Due tomorrow';
  return dTarget.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function isOverdue(iso: string): boolean {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  return iso < getTodayISO();
}

export function suggestZoneForGap(block: IdleBlockRecord, tasks: TaskRecord[]): TaskRecord | null {
  const candidates = tasks
    .filter((t) => t.status !== 'completed' && t.status !== 'recovered')
    .filter((t) => t.zone === 'overflow' || t.stallCount > 0 || isOverdue(t.dueDate))
    .filter((t) => t.estimatedMinutes <= block.durationMinutes + 15)
    .sort((a, b) => b.computedWeight - a.computedWeight);
  return candidates[0] ?? null;
}

export function getZoneLabel(zone: BufferZone): string {
  return BUFFER_ZONES.find((z) => z.id === zone)?.label ?? zone;
}

export function detectIdleGapsFromDay(ownerId: string, busyMinutesByZone: Record<'morning' | 'afternoon' | 'evening', number>): Array<Omit<IdleBlockRecord, 'id'>> {
  const today = getTodayISO();
  const blocks: Array<Omit<IdleBlockRecord, 'id'>> = [];

  if (busyMinutesByZone.morning < 135) {
    blocks.push({
      ownerId,
      date: today,
      label: 'Morning Open Buffer',
      startTime: '10:45',
      endTime: '11:30',
      durationMinutes: 45,
      suggestedZone: 'morning',
      assignedTaskId: '',
      status: 'available',
    });
  }
  if (busyMinutesByZone.afternoon < 150) {
    blocks.push({
      ownerId,
      date: today,
      label: 'Mid-Afternoon Free Gap',
      startTime: '15:15',
      endTime: '16:15',
      durationMinutes: 60,
      suggestedZone: 'afternoon',
      assignedTaskId: '',
      status: 'available',
    });
  }
  if (busyMinutesByZone.evening < 90) {
    blocks.push({
      ownerId,
      date: today,
      label: 'Early Evening Catch-Up Window',
      startTime: '18:30',
      endTime: '19:15',
      durationMinutes: 45,
      suggestedZone: 'evening',
      assignedTaskId: '',
      status: 'available',
    });
  }

  return blocks;
}
