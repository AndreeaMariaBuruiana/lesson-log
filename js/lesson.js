// The shape of one lesson, and the checks used for backups.

import { isValidIsoDate, isValidTime } from './dates.js';

export const LOCATIONS = ['IN_PERSON', 'ONLINE'];
export const STATUSES = ['SCHEDULED', 'DONE', 'CANCELLED'];

export const LOCATION_LABELS = { IN_PERSON: 'In person', ONLINE: 'Online' };
export const STATUS_LABELS = { SCHEDULED: 'Scheduled', DONE: 'Done', CANCELLED: 'Cancelled' };

/** When a lesson reminder can fire, in minutes before the start. */
export const REMINDER_OPTIONS = [
  { minutes: 2880, label: '2 days' },
  { minutes: 1440, label: '1 day' },
  { minutes: 180, label: '3 hours' },
  { minutes: 60, label: '1 hour' },
  { minutes: 15, label: '15 min' },
];

/** The homework reminder comes at most one day before the lesson. */
export const HOMEWORK_REMINDER_OPTIONS = [
  { minutes: 1440, label: '1 day' },
  { minutes: 720, label: '12 hours' },
  { minutes: 180, label: '3 hours' },
  { minutes: 60, label: '1 hour' },
];

export const DEFAULT_REMINDERS = [1440];

/**
 * Lessons saved before reminders existed have no `reminders` / `homework`, so both are optional
 * everywhere: missing reminders means none, missing homework means null.
 */
export function cleanReminders(raw) {
  if (!Array.isArray(raw)) return [];
  const allowed = REMINDER_OPTIONS.map((o) => o.minutes);
  return [...new Set(raw.map(Number).filter((m) => allowed.includes(m)))].sort((a, b) => b - a);
}

export function cleanHomework(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const allowed = HOMEWORK_REMINDER_OPTIONS.map((o) => o.minutes);
  const minutes = Number(raw.remindMinutesBefore);
  return {
    notes: String(raw.notes ?? '').trim(),
    corrected: raw.corrected === true,
    remindMinutesBefore: allowed.includes(minutes) ? minutes : 1440,
  };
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
    subject: String(raw.subject ?? '').trim(),
    date: raw.date,
    startTime: raw.startTime,
    durationMinutes: Number(raw.durationMinutes),
    price: Number(raw.price),
    paid: raw.paid === true,
    location: raw.location,
    status: raw.status,
    notes: String(raw.notes ?? '').trim(),
    reminders: cleanReminders(raw.reminders),
    homework: cleanHomework(raw.homework),
  };

  if (!lesson.studentName) fail('missing student name');
  if (!lesson.subject) fail('missing subject');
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
