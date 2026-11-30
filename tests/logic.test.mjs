// Run with: npm test
// The same cases as LessonRepositoryTest.kt and ViewModelTest.kt, against a fake DAO.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayLabel, mondayOf } from '../js/dates.js';
import { validateLesson } from '../js/lesson.js';
import { LessonRepository, StorageError } from '../js/repository.js';
import { allReminders, dueReminders, lessonStartMs, upcomingReminders } from '../js/reminders.js';
import { finishedLessons, nextLessonEndMs, overlappingLessons, weekAgenda, weekView } from '../js/week.js';

class FakeDao {
  rows = new Map();
  nextId = 1;
  getAllCalls = 0;
  failNext = null;

  #maybeFail() {
    if (this.failNext) { const e = this.failNext; this.failNext = null; throw e; }
  }
  async getAll() { this.getAllCalls++; this.#maybeFail(); return [...this.rows.values()]; }
  async insert(lesson) { this.#maybeFail(); const id = this.nextId++; this.rows.set(id, { ...lesson, id }); return id; }
  async update(lesson) { this.#maybeFail(); if (!this.rows.has(lesson.id)) return 0; this.rows.set(lesson.id, lesson); return 1; }
  async deleteById(id) { this.#maybeFail(); return this.rows.delete(id) ? 1 : 0; }
  async replaceAll(list) { this.#maybeFail(); this.rows = new Map(list.map((l) => [l.id, l])); return [...this.rows.values()]; }
}

const lesson = (over = {}) => ({
  studentName: 'Maria Pop', date: '2026-11-30', startTime: '17:00',
  durationMinutes: 60, price: 80, paid: false, location: 'IN_PERSON', status: 'SCHEDULED', notes: '', ...over,
});

test('dates: week starts on Monday, labels are relative to today', () => {
  assert.equal(mondayOf('2026-11-30'), '2026-11-30'); // a Monday
  assert.equal(mondayOf('2026-12-06'), '2026-11-30'); // Sunday of the same week
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dayLabel('2026-12-01', '2026-11-30'), 'Tomorrow');
  assert.equal(dayLabel('2026-12-03', '2026-11-30'), 'Thu 3 Dec');
});

test('repository reads the table only once', async () => {
  const dao = new FakeDao();
  const repo = new LessonRepository(dao);
  await repo.loadOnce();
  await repo.loadOnce();
  assert.equal(dao.getAllCalls, 1);
  assert.deepEqual(repo.lessons, []);
});

test('add, update and delete change the cached list without new queries', async () => {
  const dao = new FakeDao();
  const repo = new LessonRepository(dao);
  await repo.loadOnce();
  let notified = 0;
  repo.subscribe(() => notified++);

  const id = await repo.add(lesson());
  assert.equal(repo.findLoaded(id).studentName, 'Maria Pop');

  await repo.update({ ...repo.findLoaded(id), paid: true });
  assert.equal(repo.findLoaded(id).paid, true);
  assert.equal(dao.rows.get(id).paid, true);

  await repo.delete(id);
  assert.equal(repo.findLoaded(id), null);
  assert.equal(dao.rows.size, 0);
  assert.equal(dao.getAllCalls, 1);
  assert.equal(notified, 3);
});

test('a failed write leaves the list unchanged and gives a message for the user', async () => {
  const dao = new FakeDao();
  const repo = new LessonRepository(dao);
  await repo.loadOnce();
  dao.failNext = Object.assign(new Error('disk'), { name: 'QuotaExceededError' });
  await assert.rejects(repo.add(lesson()), (e) =>
    e instanceof StorageError && e.message === 'Could not add the lesson. The phone storage is full.');
  assert.deepEqual(repo.lessons, []);
});

test('updating a lesson that is gone removes it from the list', async () => {
  const dao = new FakeDao();
  const repo = new LessonRepository(dao);
  await repo.loadOnce();
  const id = await repo.add(lesson());
  dao.rows.delete(id);
  await assert.rejects(repo.update({ ...lesson(), id }), /no longer exists/);
  assert.equal(repo.findLoaded(id), null);
});

test('import replaces everything, and rejects a bad backup without changing anything', async () => {
  const dao = new FakeDao();
  const repo = new LessonRepository(dao);
  await repo.loadOnce();
  await repo.add(lesson());

  await assert.rejects(repo.replaceAll([{ ...lesson(), id: 1, price: -5 }]), /bad price/);
  assert.equal(repo.lessons.length, 1);

  const count = await repo.replaceAll([{ ...lesson(), id: 7 }, { ...lesson({ studentName: 'Ion' }), id: 9 }]);
  assert.equal(count, 2);
  assert.deepEqual(repo.lessons.map((l) => l.id), [7, 9]);
});

test('week view: summary ignores cancelled lessons, filters and sorting', () => {
  const all = [
    lesson({ id: 1, date: '2026-12-01', startTime: '18:00', price: 100, paid: true, status: 'DONE' }),
    lesson({ id: 2, date: '2026-12-01', startTime: '09:00', price: 80 }),
    lesson({ id: 3, date: '2026-12-02', price: 50, status: 'CANCELLED' }),
    lesson({ id: 4, date: '2026-12-08', price: 70 }), // next week
  ];
  const view = weekView(all, '2026-11-30', 'ALL', '2026-11-30');
  assert.deepEqual(view.lessons.map((l) => l.id), [2, 1, 3]);
  assert.equal(view.days.length, 2);
  assert.deepEqual(view.summary, {
    label: '30–6 Dec', isCurrentWeek: true, expected: 180, earned: 100, lessonCount: 2, unpaidCount: 1,
  });
  assert.deepEqual(weekView(all, '2026-11-30', 'UNPAID', '2026-11-30').lessons.map((l) => l.id), [2]);
  assert.deepEqual(weekView(all, '2026-11-30', 'DONE', '2026-11-30').lessons.map((l) => l.id), [1]);
  assert.deepEqual(weekView(all, '2026-11-30', 'UPCOMING', '2026-12-02').lessons.map((l) => l.id), []);
});

test('validateLesson rejects impossible dates', () => {
  assert.throws(() => validateLesson(lesson({ date: '2026-02-30' })), /bad date/);
  assert.equal(validateLesson(lesson()).price, 80);
});

test('validateLesson keeps reminders and homework, and accepts old lessons without them', () => {
  const old = validateLesson(lesson());
  assert.deepEqual(old.reminders, []);
  assert.equal(old.homework, null);

  const withAll = validateLesson(lesson({
    reminders: [60, 1440, 60, 7],
    homework: { notes: ' ex. 3-7 ', corrected: false, remindMinutesBefore: 99999 },
  }));
  assert.deepEqual(withAll.reminders, [1440, 60]); // unknown and repeated values are dropped
  assert.deepEqual(withAll.homework, { notes: 'ex. 3-7', corrected: false, remindMinutesBefore: 1440 });
});

const at = (date, time) => lessonStartMs({ date, startTime: time });
const HOUR = 3_600_000;

test('reminders: lesson and homework reminders fire before the start, in time order', () => {
  const all = [
    lesson({ id: 1, date: '2026-12-02', startTime: '17:00', reminders: [1440, 60] }),
    lesson({ id: 2, date: '2026-12-02', startTime: '10:00', reminders: [],
      homework: { notes: 'p. 42', corrected: false, remindMinutesBefore: 720 } }),
  ];
  const now = at('2026-11-30', '12:00');
  const list = allReminders(all, now);
  assert.deepEqual(list.map((r) => [r.lessonId, r.kind, r.atMs]), [
    [1, 'LESSON', at('2026-12-01', '17:00')],
    [2, 'HOMEWORK', at('2026-12-01', '22:00')],
    [1, 'LESSON', at('2026-12-02', '16:00')],
  ]);
  assert.equal(list[0].body, 'Lesson tomorrow at 17:00.');
  assert.equal(list[1].body, 'Have you corrected it? Lesson tomorrow at 10:00. p. 42');
});

test('reminders: due, dismissed, corrected, cancelled and past lessons', () => {
  const hw = { notes: '', corrected: false, remindMinutesBefore: 1440 };
  const all = [
    lesson({ id: 1, date: '2026-12-01', startTime: '17:00', reminders: [1440], homework: hw }),
    lesson({ id: 2, date: '2026-12-01', startTime: '17:00', reminders: [1440], homework: { ...hw, corrected: true } }),
    lesson({ id: 3, date: '2026-12-01', startTime: '17:00', reminders: [1440], status: 'CANCELLED' }),
    lesson({ id: 4, date: '2026-11-30', startTime: '09:00', reminders: [60] }), // already started
  ];
  const now = at('2026-11-30', '18:00');
  const due = dueReminders(all, now);
  assert.deepEqual(due.map((r) => [r.lessonId, r.kind]), [[1, 'LESSON'], [1, 'HOMEWORK'], [2, 'LESSON']]);

  const dismissed = new Set([due[0].key]);
  assert.equal(dueReminders(all, now, dismissed).length, 2);

  // Moving the lesson gives new keys, so the reminder comes back for the new time.
  const moved = [{ ...all[0], startTime: '18:00' }];
  assert.equal(dueReminders(moved, now, dismissed).length, 2);

  // Shown the next morning, the text follows the day it is read.
  assert.equal(dueReminders(all, at('2026-12-01', '08:00'))[0].body, 'Lesson today at 17:00.');
});

test('reminders: upcoming within the horizon only', () => {
  const all = [lesson({ id: 1, date: '2026-12-03', startTime: '17:00', reminders: [2880, 1440, 60] })];
  const now = at('2026-12-01', '18:00');
  assert.deepEqual(upcomingReminders(all, now, 24 * HOUR).map((r) => r.atMs), [at('2026-12-02', '17:00')]);
});

test('week agenda: seven days, the edited lesson replaces its saved version', () => {
  const all = [
    lesson({ id: 1, date: '2026-12-01', startTime: '18:00' }),
    lesson({ id: 2, date: '2026-12-01', startTime: '09:00' }),
    lesson({ id: 3, date: '2026-12-08' }),
  ];
  const draft = { ...all[0], date: '2026-12-04' };
  const days = weekAgenda(all, '2026-11-30', draft);
  assert.equal(days.length, 7);
  assert.equal(days[0].date, '2026-11-30');
  assert.equal(days[6].date, '2026-12-06');
  assert.deepEqual(days[1].entries.map((e) => e.lesson.id), [2]);
  assert.deepEqual(days[4].entries.map((e) => [e.lesson.id, e.isDraft]), [[1, true]]);

  const newLesson = lesson({ date: '2026-12-01', startTime: '12:00' });
  assert.deepEqual(weekAgenda(all, '2026-11-30', newLesson)[1].entries.map((e) => e.lesson.startTime),
    ['09:00', '12:00', '18:00']);
});

test('overlapping lessons: same day, times cross, cancelled and itself ignored', () => {
  const all = [
    lesson({ id: 1, date: '2026-12-01', startTime: '17:00', durationMinutes: 60 }),
    lesson({ id: 2, date: '2026-12-01', startTime: '18:00', durationMinutes: 60 }),
    lesson({ id: 3, date: '2026-12-01', startTime: '17:30', status: 'CANCELLED' }),
  ];
  const draft = lesson({ date: '2026-12-01', startTime: '17:30', durationMinutes: 45 });
  assert.deepEqual(overlappingLessons(all, draft).map((l) => l.id), [1, 2]);
  assert.deepEqual(overlappingLessons(all, { ...draft, startTime: '19:00' }), []);
  assert.deepEqual(overlappingLessons(all, { ...all[0] }).map((l) => l.id), []); // 17:00-18:00 just touches 18:00
});

test('finished lessons: scheduled ones whose end has passed', () => {
  const all = [
    lesson({ id: 1, date: '2026-11-30', startTime: '16:00', durationMinutes: 60 }), // ended 17:00
    lesson({ id: 2, date: '2026-11-30', startTime: '16:30', durationMinutes: 90 }), // ends 18:00
    lesson({ id: 3, date: '2026-11-30', startTime: '10:00', status: 'CANCELLED' }),
    lesson({ id: 4, date: '2026-11-29', startTime: '10:00', status: 'DONE' }),
  ];
  const now = at('2026-11-30', '17:00');
  assert.deepEqual(finishedLessons(all, now).map((l) => l.id), [1]);
  assert.equal(nextLessonEndMs(all, now), at('2026-11-30', '18:00'));
  assert.equal(nextLessonEndMs(all, at('2026-11-30', '18:00')), null);
});

test('markDone updates the table and the list once, and skips missing lessons', async () => {
  const dao = new FakeDao();
  const repo = new LessonRepository(dao);
  await repo.loadOnce();
  const a = await repo.add(lesson());
  const b = await repo.add(lesson({ studentName: 'Ion' }));
  dao.rows.delete(b); // gone from the table meanwhile
  let notified = 0;
  repo.subscribe(() => notified++);
  assert.equal(await repo.markDone([a, b, 99]), 1);
  assert.equal(repo.findLoaded(a).status, 'DONE');
  assert.equal(dao.rows.get(a).status, 'DONE');
  assert.equal(notified, 1);
});

test('earned so far counts done lessons, paid or not', () => {
  const all = [
    lesson({ id: 1, date: '2026-12-01', price: 100, status: 'DONE', paid: false }),
    lesson({ id: 2, date: '2026-12-02', price: 80, paid: true }), // paid in advance, not taught yet
  ];
  const { summary } = weekView(all, '2026-11-30', 'ALL', '2026-11-30');
  assert.equal(summary.earned, 100);
  assert.equal(summary.unpaidCount, 1);
});
