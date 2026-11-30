// The shape of one lesson, and the checks used for backups.

import { isValidIsoDate, isValidTime } from './dates.js';

export const LOCATIONS = ['IN_PERSON', 'ONLINE'];
export const STATUSES = ['SCHEDULED', 'DONE', 'CANCELLED'];

export const LOCATION_LABELS = { IN_PERSON: 'In person', ONLINE: 'Online' };
export const STATUS_LABELS = { SCHEDULED: 'Scheduled', DONE: 'Done', CANCELLED: 'Cancelled' };

export const GRADES = [5, 6, 7, 8];

/** Lessons saved before homework existed have none: missing homework means null. */
export function cleanHomework(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return { notes: String(raw.notes ?? '').trim(), corrected: raw.corrected === true };
}

/**
 * Returns a clean lesson object, or throws an Error saying what is wrong.
 * `requireId` is true for backups, where every lesson already has its id.
 */
export function validateLesson(raw, { requireId = false } = {}) {
  const fail = (what) => { throw new Error(`Invalid lesson: ${what}.`); };
  if (!raw || typeof raw !== 'object') fail('not an object');

  const lesson = {
    studentName: String(raw.studentName ?? '').trim(),
    // Older lessons have no grade (null); a grade that is there must be one of GRADES.
    grade: raw.grade === undefined || raw.grade === null || raw.grade === '' ? null : Number(raw.grade),
    date: raw.date,
    startTime: raw.startTime,
    durationMinutes: Number(raw.durationMinutes),
    price: Number(raw.price),
    paid: raw.paid === true,
    location: raw.location,
    status: raw.status,
    notes: String(raw.notes ?? '').trim(),
    homework: cleanHomework(raw.homework),
  };

  if (!lesson.studentName) fail('missing student name');
  if (lesson.grade !== null && !GRADES.includes(lesson.grade)) fail('bad grade');
  if (!isValidIsoDate(lesson.date)) fail('bad date');
  if (!isValidTime(lesson.startTime)) fail('bad start time');
  if (!Number.isInteger(lesson.durationMinutes) || lesson.durationMinutes <= 0) fail('bad duration');
  if (!Number.isFinite(lesson.price) || lesson.price <= 0) fail('bad price');
  if (!LOCATIONS.includes(lesson.location)) fail('bad location');
  if (!STATUSES.includes(lesson.status)) fail('bad status');

  if (requireId) {
    if (!Number.isInteger(raw.id) || raw.id <= 0) fail('bad id');
    lesson.id = raw.id;
  } else if (raw.id !== undefined) {
    lesson.id = raw.id;
  }
  return lesson;
}

export function formatPrice(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}
