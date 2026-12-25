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
import { db, handleFirestoreError, makeSafeId, OperationType } from './firebase';
import type {
  ActionItemRecord,
  CalendarSettingsRecord,
  ExternalCalendarEvent,
  StudyBlockRecord,
  StudyMode,
  StudyNoteRecord,
  StudySourceType,
  VisualDiagram,
} from '../types';

function toMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (typeof (ts as Timestamp).toMillis === 'function') return (ts as Timestamp).toMillis();
  return Date.now();
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface FreeSlot {
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

/**
 * Computes open study gaps between configurable study hours (default 08:00–20:00)
 * given locked external .ics events and editable app-owned study blocks.
 */
export function computeFreeSlotsForDate(
  date: string,
  studyStartHour: string,
  studyEndHour: string,
  externalEvents: ExternalCalendarEvent[],
  studyBlocks: StudyBlockRecord[],
  minDurationMinutes = 30,
): FreeSlot[] {
  const dayStart = timeToMinutes(studyStartHour || '08:00');
  const dayEnd = timeToMinutes(studyEndHour || '20:00');
  if (dayEnd <= dayStart) return [];

  const busy: Array<[number, number]> = [];
  for (const ev of externalEvents) {
    if (ev.date !== date) continue;
    const s = Math.max(dayStart, timeToMinutes(ev.startTime));
    const e = Math.min(dayEnd, timeToMinutes(ev.endTime));
    if (e > s) busy.push([s, e]);
  }
  for (const b of studyBlocks) {
    if (b.date !== date) continue;
    const s = Math.max(dayStart, timeToMinutes(b.startTime));
    const e = Math.min(dayEnd, timeToMinutes(b.endTime));
    if (e > s) busy.push([s, e]);
  }

  busy.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const interval of busy) {
    const last = merged[merged.length - 1];
    if (!last || interval[0] > last[1]) {
      merged.push([interval[0], interval[1]]);
    } else {
      last[1] = Math.max(last[1], interval[1]);
    }
  }

  const slots: FreeSlot[] = [];
  let cursor = dayStart;
  for (const [bStart, bEnd] of merged) {
    if (bStart - cursor >= minDurationMinutes) {
      slots.push({
        date,
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(bStart),
        durationMinutes: bStart - cursor,
      });
    }
    cursor = Math.max(cursor, bEnd);
  }
  if (dayEnd - cursor >= minDurationMinutes) {
    slots.push({
      date,
      startTime: minutesToTime(cursor),
      endTime: minutesToTime(dayEnd),
      durationMinutes: dayEnd - cursor,
    });
  }
  return slots;
}

export async function loadStudyFlowData(uid: string): Promise<{
  studyNotes: StudyNoteRecord[];
  actionItems: ActionItemRecord[];
  studyBlocks: StudyBlockRecord[];
  calendarSettings: CalendarSettingsRecord;
}> {
  const [notesSnap, actionsSnap, blocksSnap, settingsSnap] = await Promise.all([
    getDocs(query(collection(db, 'studyNotes'), where('ownerId', '==', uid), limit(80))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'studyNotes'),
    ),
    getDocs(query(collection(db, 'actionItems'), where('ownerId', '==', uid), limit(120))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'actionItems'),
    ),
    getDocs(query(collection(db, 'studyBlocks'), where('ownerId', '==', uid), limit(120))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'studyBlocks'),
    ),
    getDoc(doc(db, 'calendarSettings', uid)).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `calendarSettings/${uid}`),
    ),
  ]);

  const studyNotes: StudyNoteRecord[] = notesSnap.docs
    .map((d) => {
      const data = d.data();
      const vd = (data.visualDiagram ?? {}) as Partial<VisualDiagram>;
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        title: String(data.title || 'Untitled Note'),
        sourceType: (data.sourceType || 'text') as StudySourceType,
        sourceRef: String(data.sourceRef || ''),
        pageNumber: Number(data.pageNumber || 0),
        totalPages: Number(data.totalPages || 0),
        mode: (data.mode || 'concept') as StudyMode,
        tag: String(data.tag || '#ExamPrep'),
        markdown: String(data.markdown || ''),
        visualDiagram: {
          title: String(vd.title || 'Concept Flow'),
          zones: Array.isArray(vd.zones) ? vd.zones : [],
          nodes: Array.isArray(vd.nodes) ? vd.nodes : [],
          connections: Array.isArray(vd.connections) ? vd.connections : [],
          step_by_step_trace: Array.isArray(vd.step_by_step_trace) ? vd.step_by_step_trace : [],
        },
        createdAtMs: toMillis(data.createdAt),
      };
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const actionItems: ActionItemRecord[] = actionsSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        task: String(data.task || ''),
        owner: String(data.owner || 'Unassigned'),
        dueDate: String(data.dueDate || 'Not specified'),
        sourceNoteId: String(data.sourceNoteId || ''),
        sourceNoteTitle: String(data.sourceNoteTitle || ''),
        tag: String(data.tag || '#Standup'),
        isCompleted: Boolean(data.isCompleted),
        scheduledBlockId: String(data.scheduledBlockId || ''),
        createdAtMs: toMillis(data.createdAt),
      };
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const studyBlocks: StudyBlockRecord[] = blocksSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        title: String(data.title || ''),
        linkedNoteId: String(data.linkedNoteId || ''),
        linkedActionItemId: String(data.linkedActionItemId || ''),
        date: String(data.date || ''),
        startTime: String(data.startTime || '09:00'),
        endTime: String(data.endTime || '10:00'),
        tag: String(data.tag || '#ExamPrep'),
        isCompleted: Boolean(data.isCompleted),
        createdAtMs: toMillis(data.createdAt),
      };
    })
    .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)));

  const settingsData = settingsSnap.exists() ? settingsSnap.data() : null;
  const calendarSettings: CalendarSettingsRecord = {
    uid,
    icsUrl: String(settingsData?.icsUrl || ''),
    studyStartHour: String(settingsData?.studyStartHour || '08:00'),
    studyEndHour: String(settingsData?.studyEndHour || '23:59'),
    timezone: String(settingsData?.timezone || 'Africa/Johannesburg'),
  };

  return { studyNotes, actionItems, studyBlocks, calendarSettings };
}

export async function saveStudyNoteWithActions(params: {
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
  actionItems: Array<{ task: string; owner: string; dueDate: string }>;
}): Promise<string> {
  const noteId = makeSafeId('snote');
  const safeTitle = (params.title.trim() || 'Study Note').slice(0, 200);
  const safeTag = (params.tag.trim() || '#ExamPrep').slice(0, 60);
  const diagram: VisualDiagram = {
    title: String(params.visualDiagram?.title || 'Concept Flow').slice(0, 160),
    zones: Array.isArray(params.visualDiagram?.zones) ? params.visualDiagram.zones.slice(0, 8) : [],
    nodes: Array.isArray(params.visualDiagram?.nodes) ? params.visualDiagram.nodes.slice(0, 18) : [],
    connections: Array.isArray(params.visualDiagram?.connections) ? params.visualDiagram.connections.slice(0, 24) : [],
    step_by_step_trace: Array.isArray(params.visualDiagram?.step_by_step_trace)
      ? params.visualDiagram.step_by_step_trace.slice(0, 16)
      : [],
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'studyNotes', noteId), {
      ownerId: params.ownerId,
      title: safeTitle,
      sourceType: params.sourceType,
      sourceRef: params.sourceRef.slice(0, 300),
      pageNumber: Math.max(0, Math.min(5000, Math.round(params.pageNumber))),
      totalPages: Math.max(0, Math.min(5000, Math.round(params.totalPages))),
      mode: params.mode,
      tag: safeTag,
      markdown: params.markdown.slice(0, 25000),
      visualDiagram: diagram,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const item of params.actionItems.slice(0, 15)) {
      if (!item.task.trim()) continue;
      const itemId = makeSafeId('act');
      batch.set(doc(db, 'actionItems', itemId), {
        ownerId: params.ownerId,
        task: item.task.trim().slice(0, 240),
        owner: (item.owner || 'Unassigned').trim().slice(0, 100) || 'Unassigned',
        dueDate: (item.dueDate || 'Not specified').trim().slice(0, 60) || 'Not specified',
        sourceNoteId: noteId,
        sourceNoteTitle: safeTitle,
        tag: safeTag,
        isCompleted: false,
        scheduledBlockId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return noteId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `studyNotes/${noteId}`);
  }
}

export async function deleteStudyNote(noteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'studyNotes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `studyNotes/${noteId}`);
  }
}

export async function toggleActionItem(item: ActionItemRecord): Promise<void> {
  try {
    await updateDoc(doc(db, 'actionItems', item.id), {
      isCompleted: !item.isCompleted,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `actionItems/${item.id}`);
  }
}

export async function deleteActionItem(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'actionItems', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `actionItems/${itemId}`);
  }
}

export async function createStudyBlock(params: {
  ownerId: string;
  title: string;
  linkedNoteId?: string;
  linkedActionItemId?: string;
  date: string;
  startTime: string;
  endTime: string;
  tag?: string;
}): Promise<string> {
  const id = makeSafeId('sblk');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'studyBlocks', id), {
      ownerId: params.ownerId,
      title: params.title.trim().slice(0, 200) || 'Study Block',
      linkedNoteId: (params.linkedNoteId || '').slice(0, 128),
      linkedActionItemId: (params.linkedActionItemId || '').slice(0, 128),
      date: params.date,
      startTime: params.startTime,
      endTime: params.endTime,
      tag: (params.tag || '#ExamPrep').slice(0, 60),
      isCompleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (params.linkedActionItemId) {
      batch.update(doc(db, 'actionItems', params.linkedActionItemId), {
        scheduledBlockId: id,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `studyBlocks/${id}`);
  }
}

export async function updateStudyBlock(
  id: string,
  updates: Partial<Pick<StudyBlockRecord, 'title' | 'date' | 'startTime' | 'endTime' | 'tag' | 'isCompleted'>>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'studyBlocks', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `studyBlocks/${id}`);
  }
}

export async function deleteStudyBlock(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'studyBlocks', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `studyBlocks/${id}`);
  }
}

export async function saveCalendarSettings(params: CalendarSettingsRecord): Promise<void> {
  const ref = doc(db, 'calendarSettings', params.uid);
  try {
    await setDoc(ref, {
      uid: params.uid,
      icsUrl: params.icsUrl.trim().slice(0, 1000),
      studyStartHour: params.studyStartHour,
      studyEndHour: params.studyEndHour,
      timezone: params.timezone || 'Africa/Johannesburg',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `calendarSettings/${params.uid}`);
  }
}
