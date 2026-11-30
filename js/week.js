// What the list screen shows for one week: the same rules as LessonListViewModel.

import { addDays, formatDay, formatDayMonth, mondayOf, parseIso } from './dates.js';

export const FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'UPCOMING', label: 'Upcoming' },
  { id: 'DONE', label: 'Done' },
  { id: 'UNPAID', label: 'Unpaid' },
];

export function matchesFilter(lesson, filter, todayIso) {
  switch (filter) {
    case 'UPCOMING': return lesson.status === 'SCHEDULED' && lesson.date >= todayIso;
    case 'DONE': return lesson.status === 'DONE';
    case 'UNPAID': return !lesson.paid && lesson.status !== 'CANCELLED';
    default: return true;
  }
}

const byDateAndTime = (a, b) =>
  a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime);

export function weekView(allLessons, weekStart, filter, todayIso) {
  const weekEnd = addDays(weekStart, 6);
  const weekLessons = allLessons.filter((l) => l.date >= weekStart && l.date <= weekEnd);
  const shown = weekLessons.filter((l) => matchesFilter(l, filter, todayIso)).sort(byDateAndTime);

  const days = [];
  for (const lesson of shown) {
    const last = days[days.length - 1];
    if (last && last.date === lesson.date) last.lessons.push(lesson);
    else days.push({ date: lesson.date, lessons: [lesson] });
  }

  const active = weekLessons.filter((l) => l.status !== 'CANCELLED');
  const sum = (list) => list.reduce((total, l) => total + l.price, 0);

  return {
    lessons: shown,
    days,
    summary: {
      label: `${formatDay(weekStart)}–${formatDayMonth(weekEnd)}`,
      isCurrentWeek: weekStart === mondayOf(todayIso),
      expected: sum(active),
      // Earned = lessons already taught (done), paid or not; "unpaid" keeps track of the money.
      earned: sum(active.filter((l) => l.status === 'DONE')),
      lessonCount: active.length,
      unpaidCount: active.filter((l) => !l.paid).length,
    },
  };
}

/**
 * The week calendar shown on the add / edit screen: all seven days, Monday first, each with its
 * lessons in time order. `draft` (the lesson being edited) replaces its saved version, so the
 * calendar shows where the lesson will be once it is saved.
 */
export function weekAgenda(allLessons, weekStart, draft = null) {
  const weekEnd = addDays(weekStart, 6);
  const others = draft?.id === undefined ? allLessons : allLessons.filter((l) => l.id !== draft.id);
  const entries = others
    .filter((l) => l.date >= weekStart && l.date <= weekEnd)
    .map((lesson) => ({ lesson, isDraft: false }));
  if (draft && draft.date >= weekStart && draft.date <= weekEnd) entries.push({ lesson: draft, isDraft: true });
  entries.sort((a, b) => byDateAndTime(a.lesson, b.lesson));

  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    return { date, entries: entries.filter((e) => e.lesson.date === date) };
  });
}

const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Lessons (not cancelled) that overlap in time with `draft` on the same day. */
export function overlappingLessons(allLessons, draft) {
  const start = minutesOf(draft.startTime);
  const end = start + draft.durationMinutes;
  return allLessons
    .filter((l) => l.id !== draft.id && l.date === draft.date && l.status !== 'CANCELLED')
    .filter((l) => {
      const s = minutesOf(l.startTime);
      return s < end && start < s + l.durationMinutes;
    })
    .sort(byDateAndTime);
}

/** The moment the lesson starts, in milliseconds (local time). */
export function lessonStartMs(lesson) {
  const [h, m] = lesson.startTime.split(':').map(Number);
  const start = parseIso(lesson.date);
  start.setHours(h, m, 0, 0);
  return start.getTime();
}

export const lessonEndMs = (lesson) => lessonStartMs(lesson) + lesson.durationMinutes * 60_000;

/** Scheduled lessons that have ended: the app marks them as done by itself. */
export function finishedLessons(allLessons, nowMs) {
  return allLessons.filter((l) => l.status === 'SCHEDULED' && lessonEndMs(l) <= nowMs);
}

/** When the next scheduled lesson ends, or null if there is none. */
export function nextLessonEndMs(allLessons, nowMs) {
  const ends = allLessons.filter((l) => l.status === 'SCHEDULED').map(lessonEndMs).filter((end) => end > nowMs);
  return ends.length ? Math.min(...ends) : null;
}
