// The only class that talks to the DAO (same design as LessonRepository.kt).
//
// The table is read once per app start (loadOnce). After that every screen reuses the same list,
// and each successful write changes just the affected element, so no query is repeated.

import { validateLesson } from './lesson.js';

export class StorageError extends Error {}

export class LessonRepository {
  #dao;
  #cache = null; // null = not read yet
  #listeners = new Set();
  #queue = Promise.resolve(); // only one operation at a time touches the table and the cache

  constructor(dao) {
    this.#dao = dao;
  }

  /** All lessons, or null until loadOnce() succeeds. */
  get lessons() {
    return this.#cache;
  }

  /** `listener` is called after every change of the list. Returns an unsubscribe function. */
  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  loadOnce() {
    return this.#operation('Could not load your lessons.', async () => {
      if (this.#cache === null) this.#publish(await this.#dao.getAll());
    });
  }

  /** Looks in the loaded list, without querying the database. */
  findLoaded(id) {
    return this.#cache?.find((l) => l.id === id) ?? null;
  }

  add(lesson) {
    return this.#operation('Could not add the lesson.', async () => {
      const { id, ...data } = lesson;
      const newId = await this.#dao.insert(data);
      this.#updateCache((list) => [...list, { ...data, id: newId }]);
      return newId;
    });
  }

  update(lesson) {
    return this.#operation('Could not save the changes.', async () => {
      if ((await this.#dao.update(lesson)) === 0) this.#reportMissing(lesson.id);
      this.#updateCache((list) => list.map((l) => (l.id === lesson.id ? lesson : l)));
    });
  }

  /**
   * Marks the given lessons as done and paid in one go (lessons that ended). Missing ones are skipped.
   * Paid can still be switched off by hand afterwards; this runs only once per lesson, when it ends.
   */
  markDone(ids) {
    return this.#operation('Could not mark the lessons as done.', async () => {
      const wanted = new Set(ids);
      const done = new Map();
      for (const lesson of this.#cache ?? []) {
        if (!wanted.has(lesson.id) || lesson.status === 'DONE') continue;
        const updated = { ...lesson, status: 'DONE', paid: true };
        if ((await this.#dao.update(updated)) === 1) done.set(lesson.id, updated);
      }
      if (done.size) this.#updateCache((list) => list.map((l) => done.get(l.id) ?? l));
      return done.size;
    });
  }

  delete(id) {
    return this.#operation('Could not delete the lesson.', async () => {
      if ((await this.#dao.deleteById(id)) === 0) this.#reportMissing(id);
      this.#updateCache((list) => list.filter((l) => l.id !== id));
    });
  }

  /** Everything in the table, for "Export backup". */
  exportAll() {
    return this.#operation('Could not read your lessons.', async () => {
      if (this.#cache === null) this.#publish(await this.#dao.getAll());
      return this.#cache;
    });
  }

  /** Replaces every lesson with the ones from a backup. Nothing is changed if one is invalid. */
  replaceAll(rawLessons) {
    return this.#operation('Could not import the backup.', async () => {
      if (!Array.isArray(rawLessons)) throw new StorageError('This file is not a Lesson Log backup.');
      let lessons;
      try {
        lessons = rawLessons.map((raw) => validateLesson(raw, { requireId: true }));
      } catch (e) {
        throw new StorageError(`This backup cannot be used. ${e.message}`);
      }
      if (new Set(lessons.map((l) => l.id)).size !== lessons.length) {
        throw new StorageError('This backup cannot be used. Two lessons have the same id.');
      }
      this.#publish(await this.#dao.replaceAll(lessons));
      return lessons.length;
    });
  }

  /** The row is gone from the table, so it must not stay in the list either. */
  #reportMissing(id) {
    this.#updateCache((list) => list.filter((l) => l.id !== id));
    throw new StorageError('This lesson no longer exists in the database.');
  }

  #updateCache(change) {
    // If the table was not read yet, loadOnce() will find the change there.
    if (this.#cache !== null) this.#publish(change(this.#cache));
  }

  #publish(list) {
    this.#cache = list;
    for (const listener of this.#listeners) listener(list);
  }

  /** Runs `block` after the previous operation; any failure is logged and given a user message. */
  #operation(failureMessage, block) {
    const run = this.#queue.then(async () => {
      try {
        return await block();
      } catch (e) {
        console.error(`[LessonRepository] ${failureMessage}`, e);
        if (e instanceof StorageError) throw e;
        if (e?.name === 'QuotaExceededError') {
          throw new StorageError(`${failureMessage} The phone storage is full.`, { cause: e });
        }
        throw new StorageError(`${failureMessage} Please try again.`, { cause: e });
      }
    });
    this.#queue = run.catch(() => {});
    return run;
  }
}
