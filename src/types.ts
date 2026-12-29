export type BufferZone = 'morning' | 'afternoon' | 'evening' | 'overflow';
export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'recovered';
export type InputMode = 'text' | 'voice';
export type EnergyLevel = 'low' | 'steady' | 'high';
export type BurnoutRisk = 'low' | 'moderate' | 'elevated';
export type NudgeReason = 'stall' | 'fake_completion' | 'overflow' | 'manual_boost';
export type NudgeAction = 'watched' | 'dismissed' | 'refocused';

export type NavTab =
  | 'studyflow'
  | 'timetable'
  | 'buffer'
  | 'capture'
  | 'tasks'
  | 'progress'
  | 'reflection'
  | 'schema';

export type PlannerThemeId =
  | 'sage'
  | 'palm'
  | 'blush'
  | 'coral'
  | 'lavender'
  | 'pastel'
  | 'mauve'
  | 'slate'
  | 'espresso';
export type StudySourceType = 'pdf' | 'url' | 'photo' | 'voice' | 'text';
export type StudyMode = 'concept' | 'spec' | 'actions';
export type StudyPlanPriority = 'HIGH' | 'FLEX';

export interface StudyPlanTaskReminder {
  trigger_mins_before: number;
  message: string;
}

export interface StudyPlanTask {
  id: string;
  title: string;
  priority: StudyPlanPriority;
  start_time: string;
  end_time: string;
  duration_mins: number;
  is_editable: boolean;
  source_anchor: string;
  reminder: StudyPlanTaskReminder;
  scheduled?: boolean;
}

export interface StudyPlanDay {
  date: string;
  tasks: StudyPlanTask[];
}

export interface StudyPlanResponse {
  summary: string;
  schedule: StudyPlanDay[];
  inputs: {
    deadline: string;
    study_window: string;
    max_block_mins: number;
    daily_cap_hours: number;
    known_topics: string;
  };
}

export interface DiagramZone {
  id: string;
  label: string;
}

export interface DiagramNode {
  id: string;
  zone_id: string;
  title: string;
  subtitle: string;
}

export interface DiagramConnection {
  from: string;
  to: string;
  label: string;
}

export interface DiagramStep {
  step: number;
  node_id: string;
  explanation: string;
}

export interface VisualDiagram {
  title: string;
  zones: DiagramZone[];
  nodes: DiagramNode[];
  connections: DiagramConnection[];
  step_by_step_trace: DiagramStep[];
}

export interface StudyNoteRecord {
  id: string;
  ownerId: string;
  title: string;
  sourceType: StudySourceType;
  sourceRef: string;
  pageNumber: number;
  totalPages: number;
  mode: StudyMode;
  tag: string;
  markdown: string;
  visualDiagram: VisualDiagram;
  createdAtMs: number;
}

export interface ActionItemRecord {
  id: string;
  ownerId: string;
  task: string;
  owner: string;
  dueDate: string;
  sourceNoteId: string;
  sourceNoteTitle: string;
  tag: string;
  isCompleted: boolean;
  scheduledBlockId: string;
  createdAtMs: number;
}

export interface StudyBlockRecord {
  id: string;
  ownerId: string;
  title: string;
  linkedNoteId: string;
  linkedActionItemId: string;
  date: string;
  startTime: string;
  endTime: string;
  tag: string;
  isCompleted: boolean;
  createdAtMs: number;
}

export interface ExternalCalendarEvent {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  readOnly: true;
}

export interface ExternalAllDayEvent {
  id: string;
  title: string;
  date: string;
  location: string;
  readOnly: true;
}

export interface CalendarSettingsRecord {
  uid: string;
  icsUrl: string;
  studyStartHour: string;
  studyEndHour: string;
  timezone: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  currentStreak: number;
  longestStreak: number;
  totalRecoveredSessions: number;
  totalCompletedTasks: number;
  lastCompletedDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NoteRecord {
  id: string;
  ownerId: string;
  title: string;
  rawText: string;
  summary: string;
  inputMode: InputMode;
  extractedTaskCount: number;
  privacySanitized: boolean;
  createdAtMs: number;
}

export interface TaskRecord {
  id: string;
  ownerId: string;
  title: string;
  notes: string;
  ownerName: string;
  dueDate: string;
  zone: BufferZone;
  difficulty: number;
  priorityLevel: PriorityLevel;
  estimatedMinutes: number;
  computedWeight: number;
  status: TaskStatus;
  sourceNoteId: string;
  sourceNoteTitle: string;
  stallCount: number;
  fakeCompletionFlags: number;
  startedAtMs: number;
  completedAtMs: number;
  lastInteractionMs: number;
  createdAtMs: number;
  pinnedTop3?: boolean;
  sourceSummary?: string;
  sourceSnippet?: string;
  priorityReason?: string;
  tag?: string;
}

export interface IdleBlockRecord {
  id: string;
  ownerId: string;
  date: string;
  label: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  suggestedZone: 'morning' | 'afternoon' | 'evening';
  assignedTaskId: string;
  status: 'available' | 'claimed' | 'dismissed';
}

export interface ReflectionRecord {
  id: string;
  ownerId: string;
  weekKey: string;
  date: string;
  dayLabel: string;
  transcript: string;
  moodScore: number;
  energyLevel: EnergyLevel;
  inputMode: InputMode;
  createdAtMs: number;
}

export interface WeeklySynthesisRecord {
  id: string;
  ownerId: string;
  weekKey: string;
  milestoneSummary: string;
  acquiredSkills: string[];
  completedObjectives: string[];
  wellbeingSummary: string;
  burnoutRisk: BurnoutRisk;
  encouragementNote: string;
  entryCount: number;
  createdAtMs: number;
}

export interface NudgeEventRecord {
  id: string;
  ownerId: string;
  taskId: string;
  triggerReason: NudgeReason;
  videoTitle: string;
  videoUrl: string;
  channelName: string;
  actionTaken: NudgeAction;
  createdAtMs: number;
}

export interface ParsedTaskDraft {
  title: string;
  notes: string;
  ownerName: string;
  dueDate: string;
  zone: 'morning' | 'afternoon' | 'evening';
  difficulty: number;
  priorityLevel: PriorityLevel;
  estimatedMinutes: number;
  sourceSnippet?: string;
  priorityReason?: string;
  tag?: string;
}

export interface NudgeRecommendation {
  coachingMessage: string;
  video: {
    videoId: string;
    title: string;
    channelName: string;
    duration: string;
    description: string;
    embedUrl: string;
    watchUrl: string;
  };
  audioBase64: string | null;
  audioMimeType: string | null;
  audioError: string | null;
}
