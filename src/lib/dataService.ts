import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, makeSafeId, OperationType } from './firebase';
import { computeTaskWeight, detectIdleGapsFromDay, getCurrentWeekKey, getTodayISO } from './bufferEngine';
import type {
  BufferZone,
  IdleBlockRecord,
  InputMode,
  NoteRecord,
  NudgeAction,
  NudgeEventRecord,
  NudgeReason,
  ParsedTaskDraft,
  ReflectionRecord,
  TaskRecord,
  UserProfile,
  WeeklySynthesisRecord,
} from '../types';

function toMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: user.uid,
      displayName: (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 120),
      email: (user.email || 'user@example.com').slice(0, 254),
      photoURL: (user.photoURL || '').slice(0, 500),
      currentStreak: 0,
      longestStreak: 0,
      totalRecoveredSessions: 0,
      totalCompletedTasks: 0,
      lastCompletedDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadAllUserData(uid: string): Promise<{
  notes: NoteRecord[];
  tasks: TaskRecord[];
  idleBlocks: IdleBlockRecord[];
  reflections: ReflectionRecord[];
  syntheses: WeeklySynthesisRecord[];
  nudges: NudgeEventRecord[];
}> {
  const [notesSnap, tasksSnap, blocksSnap, refSnap, synthSnap, nudgeSnap] = await Promise.all([
    getDocs(query(collection(db, 'notes'), where('ownerId', '==', uid), limit(60))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'notes'),
    ),
    getDocs(query(collection(db, 'tasks'), where('ownerId', '==', uid), limit(120))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'tasks'),
    ),
    getDocs(query(collection(db, 'idleBlocks'), where('ownerId', '==', uid), limit(30))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'idleBlocks'),
    ),
    getDocs(query(collection(db, 'reflections'), where('ownerId', '==', uid), limit(40))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'reflections'),
    ),
    getDocs(query(collection(db, 'weeklySyntheses'), where('ownerId', '==', uid), limit(20))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'weeklySyntheses'),
    ),
    getDocs(query(collection(db, 'nudgeEvents'), where('ownerId', '==', uid), limit(40))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'nudgeEvents'),
    ),
  ]);

  const notes: NoteRecord[] = notesSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        title: String(data.title || ''),
        rawText: String(data.rawText || ''),
        summary: String(data.summary || ''),
        inputMode: (data.inputMode === 'voice' ? 'voice' : 'text') as InputMode,
        extractedTaskCount: Number(data.extractedTaskCount || 0),
        privacySanitized: Boolean(data.privacySanitized),
        createdAtMs: toMillis(data.createdAt),
      };
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const tasks: TaskRecord[] = tasksSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        title: String(data.title || ''),
        notes: String(data.notes || ''),
        ownerName: String(data.ownerName || 'Me'),
        dueDate: String(data.dueDate || ''),
        zone: (data.zone || 'morning') as BufferZone,
        difficulty: Number(data.difficulty || 3),
        priorityLevel: (data.priorityLevel || 'medium') as TaskRecord['priorityLevel'],
        estimatedMinutes: Number(data.estimatedMinutes || 30),
        computedWeight: Number(data.computedWeight || 0),
        status: (data.status || 'pending') as TaskRecord['status'],
        sourceNoteId: String(data.sourceNoteId || ''),
        sourceNoteTitle: String(data.sourceNoteTitle || ''),
        stallCount: Number(data.stallCount || 0),
        fakeCompletionFlags: Number(data.fakeCompletionFlags || 0),
        startedAtMs: Number(data.startedAtMs || 0),
        completedAtMs: Number(data.completedAtMs || 0),
        lastInteractionMs: Number(data.lastInteractionMs || 0),
        createdAtMs: toMillis(data.createdAt),
        pinnedTop3: Boolean(data.pinnedTop3),
        sourceSummary: String(data.sourceSummary || ''),
        sourceSnippet: String(data.sourceSnippet || ''),
        priorityReason: String(data.priorityReason || ''),
        tag: String(data.tag || ''),
      };
    })
    .sort((a, b) => b.computedWeight - a.computedWeight);

  const idleBlocks: IdleBlockRecord[] = blocksSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      ownerId: String(data.ownerId || ''),
      date: String(data.date || ''),
      label: String(data.label || ''),
      startTime: String(data.startTime || ''),
      endTime: String(data.endTime || ''),
      durationMinutes: Number(data.durationMinutes || 30),
      suggestedZone: (data.suggestedZone || 'afternoon') as 'morning' | 'afternoon' | 'evening',
      assignedTaskId: String(data.assignedTaskId || ''),
      status: (data.status || 'available') as IdleBlockRecord['status'],
    };
  });

  const reflections: ReflectionRecord[] = refSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        weekKey: String(data.weekKey || ''),
        date: String(data.date || ''),
        dayLabel: String(data.dayLabel || ''),
        transcript: String(data.transcript || ''),
        moodScore: Number(data.moodScore || 3),
        energyLevel: (data.energyLevel || 'steady') as ReflectionRecord['energyLevel'],
        inputMode: (data.inputMode === 'voice' ? 'voice' : 'text') as InputMode,
        createdAtMs: toMillis(data.createdAt),
      };
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const syntheses: WeeklySynthesisRecord[] = synthSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        weekKey: String(data.weekKey || ''),
        milestoneSummary: String(data.milestoneSummary || ''),
        acquiredSkills: Array.isArray(data.acquiredSkills) ? data.acquiredSkills.map(String) : [],
        completedObjectives: Array.isArray(data.completedObjectives) ? data.completedObjectives.map(String) : [],
        wellbeingSummary: String(data.wellbeingSummary || ''),
        burnoutRisk: (data.burnoutRisk || 'low') as WeeklySynthesisRecord['burnoutRisk'],
        encouragementNote: String(data.encouragementNote || ''),
        entryCount: Number(data.entryCount || 0),
        createdAtMs: toMillis(data.createdAt),
      };
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const nudges: NudgeEventRecord[] = nudgeSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        taskId: String(data.taskId || ''),
        triggerReason: (data.triggerReason || 'stall') as NudgeReason,
        videoTitle: String(data.videoTitle || ''),
        videoUrl: String(data.videoUrl || ''),
        channelName: String(data.channelName || ''),
        actionTaken: (data.actionTaken || 'watched') as NudgeAction,
        createdAtMs: toMillis(data.createdAt),
      };
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  return { notes, tasks, idleBlocks, reflections, syntheses, nudges };
}

export async function saveParsedNoteAndTasks(params: {
  ownerId: string;
  title: string;
  rawText: string;
  summary: string;
  inputMode: InputMode;
  privacySanitized: boolean;
  tasks: ParsedTaskDraft[];
}): Promise<{ noteId: string; taskCount: number }> {
  const noteId = makeSafeId('note');
  const nowMs = Date.now();
  const safeTasks = params.tasks.slice(0, 12);
  const safeTitle = (params.title.trim() || 'Captured Note').slice(0, 200);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'notes', noteId), {
      ownerId: params.ownerId,
      title: safeTitle,
      rawText: params.rawText.trim().slice(0, 15000),
      summary: params.summary.trim().slice(0, 3000),
      inputMode: params.inputMode,
      extractedTaskCount: safeTasks.length,
      privacySanitized: params.privacySanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const draft of safeTasks) {
      const taskId = makeSafeId('task');
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(draft.dueDate || '') ? draft.dueDate : '';
      const difficulty = Math.max(1, Math.min(5, Math.round(Number(draft.difficulty || 3))));
      const estimatedMinutes = Math.max(5, Math.min(480, Math.round(Number(draft.estimatedMinutes || 30))));
      const priorityLevel = ['low', 'medium', 'high', 'critical'].includes(draft.priorityLevel)
        ? draft.priorityLevel
        : 'medium';
      const zone = ['morning', 'afternoon', 'evening'].includes(draft.zone) ? draft.zone : 'morning';
      const computedWeight = computeTaskWeight({ priorityLevel, difficulty, dueDate, stallCount: 0 });

      batch.set(doc(db, 'tasks', taskId), {
        ownerId: params.ownerId,
        title: (draft.title.trim() || 'Untitled Task').slice(0, 240),
        notes: (draft.notes || '').slice(0, 1000),
        ownerName: (draft.ownerName.trim() || 'Me').slice(0, 100),
        dueDate,
        zone,
        difficulty,
        priorityLevel,
        estimatedMinutes,
        computedWeight,
        status: 'pending',
        sourceNoteId: noteId,
        sourceNoteTitle: safeTitle,
        stallCount: 0,
        fakeCompletionFlags: 0,
        startedAtMs: 0,
        completedAtMs: 0,
        lastInteractionMs: nowMs,
        pinnedTop3: false,
        sourceSummary: params.summary.trim().slice(0, 3000),
        sourceSnippet: (draft.sourceSnippet || draft.notes || params.rawText.trim()).slice(0, 1000),
        priorityReason: (draft.priorityReason || '').slice(0, 300),
        tag: (draft.tag || '').trim().slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { noteId, taskCount: safeTasks.length };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `notes/${noteId}`);
  }
}

export async function createManualTask(params: {
  ownerId: string;
  title: string;
  notes?: string;
  ownerName?: string;
  dueDate?: string;
  zone: BufferZone;
  difficulty: number;
  priorityLevel: TaskRecord['priorityLevel'];
  estimatedMinutes: number;
}): Promise<string> {
  const taskId = makeSafeId('task');
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate || '') ? params.dueDate || '' : '';
  const difficulty = Math.max(1, Math.min(5, Math.round(params.difficulty)));
  const estimatedMinutes = Math.max(5, Math.min(480, Math.round(params.estimatedMinutes)));
  const computedWeight = computeTaskWeight({
    priorityLevel: params.priorityLevel,
    difficulty,
    dueDate,
    stallCount: 0,
  });

  try {
    await setDoc(doc(db, 'tasks', taskId), {
      ownerId: params.ownerId,
      title: params.title.trim().slice(0, 240),
      notes: (params.notes || '').slice(0, 1000),
      ownerName: (params.ownerName || 'Me').trim().slice(0, 100),
      dueDate,
      zone: params.zone,
      difficulty,
      priorityLevel: params.priorityLevel,
      estimatedMinutes,
      computedWeight,
      status: 'pending',
      sourceNoteId: '',
      sourceNoteTitle: 'Direct Entry',
      stallCount: 0,
      fakeCompletionFlags: 0,
      startedAtMs: 0,
      completedAtMs: 0,
      lastInteractionMs: Date.now(),
      pinnedTop3: false,
      sourceSummary: '',
      sourceSnippet: '',
      priorityReason: '',
      tag: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return taskId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tasks/${taskId}`);
  }
}

export async function updateTaskZone(task: TaskRecord, nextZone: BufferZone): Promise<void> {
  try {
    await updateDoc(doc(db, 'tasks', task.id), {
      zone: nextZone,
      lastInteractionMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

export async function updateTaskStatus(
  task: TaskRecord,
  nextStatus: TaskRecord['status'],
  extra?: Partial<Pick<TaskRecord, 'zone' | 'stallCount' | 'fakeCompletionFlags' | 'startedAtMs' | 'completedAtMs'>>,
): Promise<void> {
  const now = Date.now();
  const nextStallCount = extra?.stallCount ?? task.stallCount;
  const computedWeight = computeTaskWeight({
    priorityLevel: task.priorityLevel,
    difficulty: task.difficulty,
    dueDate: task.dueDate,
    stallCount: nextStallCount,
  });

  try {
    await updateDoc(doc(db, 'tasks', task.id), {
      zone: extra?.zone ?? task.zone,
      status: nextStatus,
      stallCount: Math.min(100, nextStallCount),
      fakeCompletionFlags: Math.min(50, extra?.fakeCompletionFlags ?? task.fakeCompletionFlags),
      startedAtMs: extra?.startedAtMs ?? task.startedAtMs,
      completedAtMs: extra?.completedAtMs ?? (nextStatus === 'completed' || nextStatus === 'recovered' ? now : 0),
      lastInteractionMs: now,
      computedWeight,
      pinnedTop3: nextStatus === 'completed' || nextStatus === 'recovered' ? false : Boolean(task.pinnedTop3),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

export async function toggleTaskPinnedTop3(task: TaskRecord, nextPinned: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'tasks', task.id), {
      pinnedTop3: nextPinned,
      lastInteractionMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

export async function setAutoTop3Tasks(allTasks: TaskRecord[], pickIds: string[]): Promise<void> {
  const pickedSet = new Set(pickIds.slice(0, 3));
  const toUpdate = allTasks.filter((t) => Boolean(t.pinnedTop3) !== pickedSet.has(t.id));
  if (toUpdate.length === 0) return;
  try {
    const batch = writeBatch(db);
    const now = Date.now();
    for (const t of toUpdate) {
      batch.update(doc(db, 'tasks', t.id), {
        pinnedTop3: pickedSet.has(t.id),
        lastInteractionMs: now,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'tasks/top3');
  }
}

export async function rescheduleTaskToToday(task: TaskRecord): Promise<string> {
  const today = getTodayISO();
  const computedWeight = computeTaskWeight({
    priorityLevel: task.priorityLevel,
    difficulty: task.difficulty,
    dueDate: today,
    stallCount: task.stallCount,
  });
  try {
    await updateDoc(doc(db, 'tasks', task.id), {
      dueDate: today,
      computedWeight,
      lastInteractionMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    return today;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

export async function incrementUserCompletionStats(
  profile: UserProfile,
  isRecoveredSession: boolean,
): Promise<void> {
  const today = getTodayISO();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);

  let nextStreak = profile.currentStreak;
  if (profile.lastCompletedDate === today) {
    nextStreak = Math.max(1, profile.currentStreak);
  } else if (profile.lastCompletedDate === yesterday) {
    nextStreak = profile.currentStreak + 1;
  } else {
    nextStreak = 1;
  }

  const nextLongest = Math.max(profile.longestStreak, nextStreak);
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      totalCompletedTasks: profile.totalCompletedTasks + 1,
      totalRecoveredSessions: profile.totalRecoveredSessions + (isRecoveredSession ? 1 : 0),
      lastCompletedDate: today,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function deleteTask(taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
  }
}

export async function deleteNote(noteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notes/${noteId}`);
  }
}

export async function scanAndCreateIdleBlocks(
  ownerId: string,
  tasks: TaskRecord[],
  existingBlocks: IdleBlockRecord[],
): Promise<number> {
  const today = getTodayISO();
  const existingTodayLabels = new Set(existingBlocks.filter((b) => b.date === today).map((b) => b.label));

  const busy = { morning: 0, afternoon: 0, evening: 0 };
  for (const t of tasks) {
    if (t.status === 'completed' || t.status === 'recovered') continue;
    if (t.zone === 'morning' || t.zone === 'afternoon' || t.zone === 'evening') {
      busy[t.zone] += t.estimatedMinutes;
    }
  }

  const suggestions = detectIdleGapsFromDay(ownerId, busy).filter((s) => !existingTodayLabels.has(s.label));
  if (suggestions.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const block of suggestions) {
      const id = makeSafeId('gap');
      batch.set(doc(db, 'idleBlocks', id), {
        ...block,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return suggestions.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'idleBlocks');
  }
}

export async function claimIdleBlockForTask(block: IdleBlockRecord, task: TaskRecord): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'idleBlocks', block.id), {
      assignedTaskId: task.id,
      status: 'claimed',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tasks', task.id), {
      zone: block.suggestedZone,
      status: 'in_progress',
      startedAtMs: Date.now(),
      lastInteractionMs: Date.now(),
      computedWeight: computeTaskWeight({
        priorityLevel: task.priorityLevel,
        difficulty: task.difficulty,
        dueDate: task.dueDate,
        stallCount: task.stallCount,
      }),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `idleBlocks/${block.id}`);
  }
}

export async function dismissIdleBlock(blockId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'idleBlocks', blockId), {
      assignedTaskId: '',
      status: 'dismissed',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `idleBlocks/${blockId}`);
  }
}

export async function saveReflection(params: {
  ownerId: string;
  transcript: string;
  moodScore: number;
  energyLevel: ReflectionRecord['energyLevel'];
  inputMode: InputMode;
  dayLabel?: string;
}): Promise<string> {
  const id = makeSafeId('refl');
  const today = getTodayISO();
  const dayLabel = params.dayLabel || new Date().toLocaleDateString('en-US', { weekday: 'long' });
  try {
    await setDoc(doc(db, 'reflections', id), {
      ownerId: params.ownerId,
      weekKey: getCurrentWeekKey(),
      date: today,
      dayLabel: dayLabel.slice(0, 20),
      transcript: params.transcript.trim().slice(0, 8000),
      moodScore: Math.max(1, Math.min(5, Math.round(params.moodScore))),
      energyLevel: params.energyLevel,
      inputMode: params.inputMode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reflections/${id}`);
  }
}

export async function deleteReflection(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reflections', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reflections/${id}`);
  }
}

export async function saveWeeklySynthesis(params: {
  ownerId: string;
  weekKey: string;
  milestoneSummary: string;
  acquiredSkills: string[];
  completedObjectives: string[];
  wellbeingSummary: string;
  burnoutRisk: WeeklySynthesisRecord['burnoutRisk'];
  encouragementNote: string;
  entryCount: number;
}): Promise<string> {
  const id = makeSafeId('synth');
  try {
    await setDoc(doc(db, 'weeklySyntheses', id), {
      ownerId: params.ownerId,
      weekKey: params.weekKey.slice(0, 16),
      milestoneSummary: params.milestoneSummary.slice(0, 4000),
      acquiredSkills: params.acquiredSkills.slice(0, 12).map((s) => s.slice(0, 200)),
      completedObjectives: params.completedObjectives.slice(0, 12).map((s) => s.slice(0, 200)),
      wellbeingSummary: params.wellbeingSummary.slice(0, 2000),
      burnoutRisk: params.burnoutRisk,
      encouragementNote: params.encouragementNote.slice(0, 1000),
      entryCount: Math.max(0, Math.min(50, params.entryCount)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `weeklySyntheses/${id}`);
  }
}

export async function logNudgeEvent(params: {
  ownerId: string;
  taskId: string;
  triggerReason: NudgeReason;
  videoTitle: string;
  videoUrl: string;
  channelName: string;
  actionTaken: NudgeAction;
}): Promise<void> {
  const id = makeSafeId('nudge');
  try {
    await setDoc(doc(db, 'nudgeEvents', id), {
      ownerId: params.ownerId,
      taskId: params.taskId.slice(0, 128),
      triggerReason: params.triggerReason,
      videoTitle: params.videoTitle.slice(0, 200),
      videoUrl: params.videoUrl.slice(0, 300),
      channelName: params.channelName.slice(0, 120),
      actionTaken: params.actionTaken,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `nudgeEvents/${id}`);
  }
}

// Explicit user-triggered starter dataset (<= 10 docs) for immediate hands-on exploration
export async function seedSampleWorkspace(ownerId: string): Promise<void> {
  const today = getTodayISO();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowISO = tomorrow.toISOString().slice(0, 10);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayISO = yesterday.toISOString().slice(0, 10);

  const noteId = makeSafeId('note');
  const now = Date.now();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'notes', noteId), {
      ownerId,
      title: 'Distributed Systems Sprint Check-in',
      rawText:
        'Synced with Maya and Sam on the raft consensus lab. Need to finish leader election unit tests by tomorrow evening. Also review Chapter 4 lecture slides before quiz next week, and ask Maya to upload benchmark CSV results. Refactor RPC timeout helper stuck from yesterday.',
      summary:
        'Team aligned on the Raft consensus lab deliverables. Immediate focus is leader election tests, reviewing Chapter 4 slides, collecting benchmark data from Maya, and unblocking the RPC timeout refactor.',
      inputMode: 'text',
      extractedTaskCount: 4,
      privacySanitized: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const sampleTasks: Array<{
      title: string;
      notes: string;
      ownerName: string;
      dueDate: string;
      zone: BufferZone;
      difficulty: number;
      priorityLevel: TaskRecord['priorityLevel'];
      estimatedMinutes: number;
      stallCount: number;
    }> = [
      {
        title: 'Finish leader election unit tests',
        notes: 'Covers split-vote and stale leader heartbeat scenarios.',
        ownerName: 'Me',
        dueDate: tomorrowISO,
        zone: 'morning',
        difficulty: 4,
        priorityLevel: 'critical',
        estimatedMinutes: 60,
        stallCount: 0,
      },
      {
        title: 'Refactor RPC timeout helper',
        notes: 'Carried over from yesterday—switch to exponential backoff.',
        ownerName: 'Me',
        dueDate: yesterdayISO,
        zone: 'overflow',
        difficulty: 4,
        priorityLevel: 'high',
        estimatedMinutes: 45,
        stallCount: 2,
      },
      {
        title: 'Collect benchmark CSV from Maya',
        notes: 'Follow up in lab thread after afternoon stand-up.',
        ownerName: 'Maya',
        dueDate: today,
        zone: 'afternoon',
        difficulty: 2,
        priorityLevel: 'high',
        estimatedMinutes: 20,
        stallCount: 0,
      },
      {
        title: 'Review Chapter 4 consensus slides',
        notes: 'Summarize failure recovery diagrams for Friday reflection.',
        ownerName: 'Me',
        dueDate: tomorrowISO,
        zone: 'evening',
        difficulty: 3,
        priorityLevel: 'medium',
        estimatedMinutes: 40,
        stallCount: 0,
      },
    ];

    for (const item of sampleTasks) {
      const tid = makeSafeId('task');
      batch.set(doc(db, 'tasks', tid), {
        ownerId,
        title: item.title,
        notes: item.notes,
        ownerName: item.ownerName,
        dueDate: item.dueDate,
        zone: item.zone,
        difficulty: item.difficulty,
        priorityLevel: item.priorityLevel,
        estimatedMinutes: item.estimatedMinutes,
        computedWeight: computeTaskWeight({
          priorityLevel: item.priorityLevel,
          difficulty: item.difficulty,
          dueDate: item.dueDate,
          stallCount: item.stallCount,
        }),
        status: 'pending',
        sourceNoteId: noteId,
        sourceNoteTitle: 'Distributed Systems Sprint Check-in',
        stallCount: item.stallCount,
        fakeCompletionFlags: 0,
        startedAtMs: 0,
        completedAtMs: 0,
        lastInteractionMs: now,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'idleBlocks', makeSafeId('gap')), {
      ownerId,
      date: today,
      label: 'Mid-Afternoon Free Gap',
      startTime: '15:15',
      endTime: '16:15',
      durationMinutes: 60,
      suggestedZone: 'afternoon',
      assignedTaskId: '',
      status: 'available',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'reflections', makeSafeId('refl')), {
      ownerId,
      weekKey: getCurrentWeekKey(),
      date: today,
      dayLabel: new Date().toLocaleDateString('en-US', { weekday: 'long' }),
      transcript:
        'Felt focused during the morning consensus walkthrough. Still getting tripped up by RPC timeout edge cases, but breaking the tests into smaller cases helped calm the overwhelm.',
      moodScore: 4,
      energyLevel: 'steady',
      inputMode: 'voice',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedSampleWorkspace');
  }
}
