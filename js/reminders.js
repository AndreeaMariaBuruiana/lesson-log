// Which reminders exist, and when they fire. Pure functions: no browser APIs, so they can be tested.
//
// Two kinds, both attached to one lesson:
//   LESSON   - "Lesson with Maria tomorrow at 17:00", N minutes before the start (several per lesson).
//   HOMEWORK - "Have you corrected Maria's homework?", up to a day before the lesson,
//              and only while the homework is not marked as corrected.

import { dayLabel, parseIso, toIso } from './dates.js';

const MINUTE = 60_000;

/** The moment the lesson starts, in milliseconds (local time). */
export function lessonStartMs(lesson) {
  const [h, m] = lesson.startTime.split(':').map(Number);
  const start = parseIso(lesson.date);
  start.setHours(h, m, 0, 0);
  return start.getTime();
}

/**
 * "tomorrow at 17:00" or "on Thu 3 Dec at 17:00". A reminder that already fired is described from
 * now (it may be shown hours later in the app), one that fires later from the moment it fires.
 */
function whenText(lesson, atMs, nowMs) {
  const label = dayLabel(lesson.date, toIso(new Date(Math.max(atMs, nowMs))));
  const day = label === 'Today' || label === 'Tomorrow' ? label.toLowerCase() : `on ${label}`;
  return `${day} at ${lesson.startTime}`;
}

/**
 * Every reminder of every lesson that can still matter: the lesson is not cancelled or done
 * and has not started yet. The key changes when the lesson moves, so a moved lesson reminds again.
 */
export function allReminders(lessons, nowMs) {
  const result = [];
  for (const lesson of lessons) {
    if (lesson.status !== 'SCHEDULED') continue;
    const startMs = lessonStartMs(lesson);
    if (startMs <= nowMs) continue;
    const slot = `${lesson.date}T${lesson.startTime}`;

    for (const minutes of lesson.reminders ?? []) {
      const atMs = startMs - minutes * MINUTE;
      result.push({
        key: `${lesson.id}:L:${minutes}:${slot}`,
        kind: 'LESSON',
        lessonId: lesson.id,
        atMs,
        startMs,
        title: `${lesson.studentName} · ${lesson.subject}`,
        body: `Lesson ${whenText(lesson, atMs, nowMs)}.`,
      });
    }

    const hw = lesson.homework;
    if (hw && !hw.corrected) {
      const atMs = startMs - hw.remindMinutesBefore * MINUTE;
      result.push({
        key: `${lesson.id}:H:${hw.remindMinutesBefore}:${slot}`,
        kind: 'HOMEWORK',
        lessonId: lesson.id,
        atMs,
        startMs,
        title: `Homework to correct · ${lesson.studentName}`,
        body: `Have you corrected it? Lesson ${whenText(lesson, atMs, nowMs)}.${hw.notes ? ` ${hw.notes}` : ''}`,
      });
    }
  }
  return result.sort((a, b) => a.atMs - b.atMs || a.startMs - b.startMs);
}

/** Reminders whose time has come and that were not dismissed: shown at the top of the list. */
export function dueReminders(lessons, nowMs, dismissedKeys = new Set()) {
  return allReminders(lessons, nowMs).filter((r) => r.atMs <= nowMs && !dismissedKeys.has(r.key));
}

/** Reminders that fire later, within `horizonMs`: the app sets a timer for each while it is open. */
export function upcomingReminders(lessons, nowMs, horizonMs) {
  return allReminders(lessons, nowMs).filter((r) => r.atMs > nowMs && r.atMs <= nowMs + horizonMs);
}
