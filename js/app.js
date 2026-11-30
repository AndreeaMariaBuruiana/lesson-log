// The screens: lesson list (#/), add (#/add) and edit (#/edit/<id>), plus the backup dialog.

import * as D from './dates.js';
import { indexedDbDao } from './db.js';
import { icon } from './icons.js';
import {
  DEFAULT_REMINDERS, HOMEWORK_REMINDER_OPTIONS, LOCATION_LABELS, REMINDER_OPTIONS, STATUS_LABELS, formatPrice,
} from './lesson.js';
import {
  dismiss, dismissedKeys, notificationPermission, requestNotificationPermission, scheduleReminders,
} from './notifications.js';
import { dueReminders } from './reminders.js';
import { LessonRepository } from './repository.js';
import {
  FILTERS, finishedLessons, nextLessonEndMs, overlappingLessons, weekAgenda, weekView,
} from './week.js';

const repo = new LessonRepository(indexedDbDao);
const app = document.getElementById('app');

const listState = {
  weekStart: D.mondayOf(D.today()),
  filter: 'ALL',
  loadError: null,
  scrollY: 0,
};

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

// ---------------------------------------------------------------- navigation

function currentRoute() {
  const hash = location.hash;
  if (hash === '#/add') return { name: 'add' };
  const edit = /^#\/edit\/(\d+)$/.exec(hash);
  if (edit) return { name: 'edit', id: Number(edit[1]) };
  return { name: 'list' };
}

let openedFromList = false;

function openScreen(hash) {
  listState.scrollY = window.scrollY;
  openedFromList = true;
  location.hash = hash;
}

function closeScreen() {
  document.activeElement?.blur();
  if (openedFromList) {
    openedFromList = false;
    history.back();
  } else {
    location.replace('#/');
  }
}

function showRoute() {
  closeDialog();
  refreshFormCalendar = null;
  const route = currentRoute();
  if (route.name === 'add') showAdd();
  else if (route.name === 'edit') showEdit(route.id);
  else {
    renderList();
    window.scrollTo(0, listState.scrollY);
  }
}

// ---------------------------------------------------------------- list screen

async function loadList() {
  listState.loadError = null;
  if (currentRoute().name === 'list') renderList();
  try {
    await repo.loadOnce();
  } catch (e) {
    listState.loadError = e.message;
    if (currentRoute().name === 'list') renderList();
  }
}

function renderList() {
  const all = repo.lessons;
  const loaded = all !== null;
  const todayIso = D.today();
  const { lessons, days, summary } = weekView(all ?? [], listState.weekStart, listState.filter, todayIso);
  const showEmptyState = loaded && lessons.length === 0 && listState.filter === 'ALL';

  let html = '';
  if (loaded) html += listHeader(summary) + remindersPanel(all) + summaryCard(summary);
  if (loaded && !showEmptyState) html += filterRow();

  if (!loaded) {
    html += listState.loadError
      ? loadErrorState(listState.loadError, 'Try again', 'retry')
      : '<div class="loading"><span class="spinner"></span></div>';
  } else if (showEmptyState) {
    html += emptyState();
  } else if (lessons.length === 0) {
    html += '<p class="no-match">No lessons match this filter</p>';
  }

  for (const day of days) {
    const count = day.lessons.length;
    html += `<div class="day-header"><h3>${esc(D.dayLabel(day.date, todayIso))}</h3>
      <span>${count === 1 ? '1 lesson' : `${count} lessons`}</span></div>`;
    html += day.lessons.map(lessonCard).join('');
  }

  app.innerHTML = `<main class="screen list-screen">${html}</main>
    ${loaded && !showEmptyState ? '<button class="fab" data-action="add">+ New lesson</button>' : ''}`;

  app.onclick = (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    switch (target.dataset.action) {
      case 'add': openScreen('#/add'); break;
      case 'edit': openScreen(`#/edit/${target.dataset.id}`); break;
      case 'retry': loadList(); break;
      case 'prev-week': changeWeek(-7); break;
      case 'next-week': changeWeek(7); break;
      case 'filter': listState.filter = target.dataset.filter; renderList(); break;
      case 'backup': showBackupDialog(); break;
      case 'dismiss': dismiss(target.dataset.key); renderList(); break;
      case 'homework-done': markHomeworkCorrected(Number(target.dataset.id), target); break;
    }
  };
}

function remindersPanel(all) {
  const due = dueReminders(all, Date.now(), dismissedKeys());
  if (due.length === 0) return '';
  return `<section class="reminders" aria-label="Reminders">${due.map((r) => {
    const homework = r.kind === 'HOMEWORK';
    return `<div class="card reminder ${homework ? 'reminder-homework' : ''}">
      <span class="reminder-icon">${icon(homework ? 'homework' : 'bell', 18)}</span>
      <div class="reminder-body">
        <button class="reminder-text" data-action="edit" data-id="${r.lessonId}">
          <strong>${esc(r.title)}</strong>
          <span class="small muted">${esc(r.body)}</span>
        </button>
        ${homework ? `<button class="mini-btn" data-action="homework-done" data-id="${r.lessonId}">${icon('check', 16)} Mark corrected</button>` : ''}
      </div>
      <button class="icon-btn" data-action="dismiss" data-key="${esc(r.key)}" aria-label="Dismiss">${icon('close', 18)}</button>
    </div>`;
  }).join('')}</section>`;
}

async function markHomeworkCorrected(id, button) {
  const lesson = repo.findLoaded(id);
  if (!lesson?.homework) return;
  button.disabled = true;
  try {
    await repo.update({ ...lesson, homework: { ...lesson.homework, corrected: true } });
  } catch (e) {
    button.disabled = false;
    alert(e.message);
  }
}

function changeWeek(days) {
  listState.weekStart = D.addDays(listState.weekStart, days);
  renderList();
}

function listHeader(summary) {
  return `<header class="list-header">
    <div class="greeting-row">
      <p class="muted">Hi, Andreea</p>
      <button class="icon-btn" data-action="backup" aria-label="Settings">${icon('more', 22)}</button>
    </div>
    <div class="week-row">
      <h1>${summary.isCurrentWeek ? 'This week' : 'Week'}</h1>
      <div class="week-selector">
        <button data-action="prev-week" aria-label="Previous week">${icon('chevronLeft', 18)}</button>
        <span>${esc(summary.label)}</span>
        <button data-action="next-week" aria-label="Next week">${icon('chevronRight', 18)}</button>
      </div>
    </div>
  </header>`;
}

function summaryCard(s) {
  const progress = s.expected > 0 ? Math.min(100, (s.earned / s.expected) * 100) : 0;
  return `<section class="card summary">
    <div class="summary-top">
      <div class="summary-expected">
        <p class="overline">Expected this week</p>
        <p class="big-number">${formatPrice(s.expected)} RON</p>
      </div>
      <div class="stat"><strong>${s.lessonCount}</strong><span>lessons</span></div>
      <div class="stat"><strong>${s.unpaidCount}</strong><span>unpaid</span></div>
    </div>
    <div class="earned-row"><span class="muted">Earned so far</span><strong>${formatPrice(s.earned)} RON</strong></div>
    <div class="progress" role="progressbar" aria-valuenow="${Math.round(progress)}" aria-valuemin="0" aria-valuemax="100">
      <div style="width:${progress}%"></div>
    </div>
  </section>`;
}

function filterRow() {
  return `<div class="filters">${FILTERS.map((f) => `
    <button class="chip ${f.id === listState.filter ? 'selected' : ''}" data-action="filter" data-filter="${f.id}"
      aria-pressed="${f.id === listState.filter}">${f.label}</button>`).join('')}</div>`;
}

function initials(name) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

function lessonCard(l) {
  const online = l.location === 'ONLINE';
  const statusClass = { SCHEDULED: 'pill-scheduled', DONE: 'pill-done', CANCELLED: 'pill-cancelled' }[l.status];
  return `<button class="card lesson ${{ CANCELLED: 'cancelled', DONE: 'done' }[l.status] ?? ''}" data-action="edit" data-id="${l.id}">
    <span class="avatar">${esc(initials(l.studentName))}</span>
    <span class="lesson-main">
      <strong class="lesson-name">${esc(l.studentName)}</strong>
      <span class="small muted lesson-time with-icon">${esc(l.startTime)} · ${l.durationMinutes} min
        ${l.reminders?.length && l.status === 'SCHEDULED' ? `<span class="flag" title="Reminder on">${icon('bell', 13)}</span>` : ''}</span>
      <span class="small muted with-icon">${icon(online ? 'laptop' : 'place', 14)} ${LOCATION_LABELS[l.location]}</span>
      ${l.homework && !l.homework.corrected ? `<span class="small with-icon homework-flag">${icon('homework', 14)} Homework to correct</span>` : ''}
    </span>
    <span class="lesson-side">
      <span class="price">${formatPrice(l.price)} RON</span>
      <span class="pill ${statusClass}">${STATUS_LABELS[l.status]}</span>
      ${l.paid ? '<span class="small muted">Paid</span>' : '<span class="pill pill-unpaid">Unpaid</span>'}
    </span>
  </button>`;
}

function emptyState() {
  return `<div class="empty-state">
    <div class="empty-icon">${icon('calendar', 30)}<i class="dot dot-1"></i><i class="dot dot-2"></i></div>
    <h2>No lessons this week yet</h2>
    <p class="muted">Your week is wide open. Add your first lesson and start tracking your time and income.</p>
    <button class="btn btn-primary" data-action="add">+ New lesson</button>
  </div>`;
}

function loadErrorState(message, buttonText, action) {
  return `<div class="load-error">
    <h2>Something went wrong</h2>
    <p class="error-text">${esc(message)}</p>
    <button class="btn btn-primary" data-action="${action}">${esc(buttonText)}</button>
  </div>`;
}

// ---------------------------------------------------------------- add / edit screens

function topBar(title) {
  return `<header class="top-bar">
    <button class="round-btn" data-action="back" aria-label="Back">${icon('back')}</button>
    <h1>${esc(title)}</h1>
    <span class="top-bar-spacer"></span>
  </header>`;
}

function showAdd() {
  renderForm({
    title: 'New lesson',
    initial: null,
    buttonText: 'Save lesson',
    onSave: (lesson) => repo.add(lesson),
  });
}

async function showEdit(id) {
  const showMessage = (inner) => {
    app.innerHTML = `<div class="screen form-screen">${topBar('Edit lesson')}${inner}</div>`;
    window.scrollTo(0, 0);
    app.onclick = (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'back' || action === 'close') closeScreen();
      if (action === 'retry') showEdit(id);
    };
  };

  if (repo.lessons === null) {
    showMessage('<div class="loading"><span class="spinner"></span></div>');
    try {
      await repo.loadOnce();
    } catch (e) {
      if (isStillOn(id)) showMessage(loadErrorState(e.message, 'Try again', 'retry'));
      return;
    }
    if (!isStillOn(id)) return;
  }

  const lesson = repo.findLoaded(id);
  if (!lesson) {
    showMessage(loadErrorState('This lesson no longer exists.', 'Back to lessons', 'close'));
    return;
  }
  renderForm({
    title: 'Edit lesson',
    initial: lesson,
    buttonText: 'Save changes',
    onSave: (changed) => repo.update({ ...changed, id }),
    onDelete: () => showDeleteDialog(lesson),
  });
}

function isStillOn(id) {
  const route = currentRoute();
  return route.name === 'edit' && route.id === id;
}

const PRESET_DURATIONS = ['60', '90', '120'];

function segmented(name, options, selected) {
  return `<div class="segmented" data-name="${name}" role="group">${options.map(([value, label]) => `
    <button type="button" data-value="${value}" aria-pressed="${value === selected}">${esc(label)}</button>`).join('')}
  </div>`;
}

function textField({ name, label, value, placeholder, type = 'text', inputmode, multiline = false, hidden = false }) {
  const attrs = `id="f-${name}" name="${name}" placeholder="${esc(placeholder)}" ${inputmode ? `inputmode="${inputmode}"` : ''}`;
  const control = multiline
    ? `<textarea ${attrs} rows="3">${esc(value)}</textarea>`
    : `<input ${attrs} type="${type}" value="${esc(value)}" autocomplete="off">`;
  return `<div class="field" data-field="${name}" ${hidden ? 'hidden' : ''}>
    <label for="f-${name}">${esc(label)}</label>
    ${control}
    <p class="field-error" data-error-for="${name}"></p>
  </div>`;
}

function pickerField({ name, label, type, value, iconName }) {
  return `<div class="field" data-field="${name}">
    <label for="f-${name}">${esc(label)}</label>
    <div class="picker">
      <input id="f-${name}" name="${name}" type="${type}" value="${esc(value)}" required>
      ${icon(iconName)}
    </div>
    <p class="field-error" data-error-for="${name}"></p>
  </div>`;
}

function toggleChips(name, options, selectedValues) {
  return `<div class="toggle-chips" data-name="${name}" role="group">${options.map(([value, label]) => `
    <button type="button" class="chip" data-value="${value}" aria-pressed="${selectedValues.includes(value)}">${esc(label)}</button>`).join('')}
  </div>`;
}

/** What the user can do about system notifications; empty when they are on. */
function notificationHint() {
  switch (notificationPermission()) {
    case 'granted':
      return '';
    case 'default':
      return `<p class="hint">Reminders show at the top of your lessons.
        <button type="button" class="link-btn" data-action="enable-notifications">Turn on notifications</button>
        to also get them as notifications while LessonLog is open.</p>`;
    case 'denied':
      return '<p class="hint">Notifications are blocked for LessonLog in the iPhone Settings. Reminders still show at the top of your lessons.</p>';
    default:
      return '<p class="hint">Reminders show at the top of your lessons. For notifications, open LessonLog from the Home Screen (iOS 16.4 or later).</p>';
  }
}

async function enableNotifications(onDone) {
  const result = await requestNotificationPermission().catch(() => 'denied');
  if (result === 'granted') refreshReminderTimers();
  onDone();
}

/** The seven days of one week, with every lesson and the one being edited. */
function weekCalendar(weekStart, draft) {
  const all = repo.lessons;
  if (all === null) return '<div class="loading small-loading"><span class="spinner"></span></div>';
  const todayIso = D.today();
  const weekEnd = D.addDays(weekStart, 6);
  const clashes = draft.durationMinutes > 0 && D.isValidTime(draft.startTime)
    ? overlappingLessons(all, draft) : [];
  const clashIds = new Set(clashes.map((c) => c.id));

  const rows = weekAgenda(all, weekStart, draft).map(({ date, entries }) => {
    const d = D.parseIso(date);
    const chips = entries.map(({ lesson, isDraft }) => {
      const name = isDraft ? (lesson.studentName || 'New lesson') : lesson.studentName;
      const classes = ['cal-entry', isDraft && 'draft', lesson.status === 'CANCELLED' && 'cancelled', clashIds.has(lesson.id) && 'clash']
        .filter(Boolean).join(' ');
      return `<span class="${classes}">${esc(lesson.startTime)} ${esc(name)}</span>`;
    }).join('');
    return `<button type="button" class="cal-day ${date === draft.date ? 'selected' : ''} ${date === todayIso ? 'today' : ''}"
        data-action="pick-day" data-date="${date}" aria-label="Choose ${esc(D.formatWeekdayDayMonth(date))}">
      <span class="cal-date"><span>${esc(D.formatWeekdayDayMonth(date).split(' ')[0])}</span><strong>${d.getDate()}</strong></span>
      <span class="cal-entries">${chips || '<span class="cal-free">Free</span>'}</span>
    </button>`;
  }).join('');

  const warning = clashes.length
    ? `<p class="cal-warning">${icon('warning', 16)} Overlaps with ${clashes.map((c) => `${esc(c.studentName)} at ${esc(c.startTime)}`).join(', ')}</p>`
    : '';

  return `<div class="cal-head">
      <button type="button" data-action="cal-prev" aria-label="Previous week">${icon('chevronLeft', 18)}</button>
      <strong>${esc(`${D.formatDay(weekStart)} ${D.formatDayMonth(weekStart).split(' ')[1]} – ${D.formatDayMonth(weekEnd)}`)}</strong>
      <button type="button" data-action="cal-next" aria-label="Next week">${icon('chevronRight', 18)}</button>
    </div>
    <div class="cal-days">${rows}</div>
    ${warning}`;
}

/** Set while the add / edit screen is open, so the calendar follows changes of the lesson list. */
let refreshFormCalendar = null;

function renderForm({ title, initial, buttonText, onSave, onDelete }) {
  const l = initial ?? {
    studentName: '', date: D.today(), startTime: '17:00', durationMinutes: 60,
    price: '', paid: false, location: 'IN_PERSON', status: 'SCHEDULED', notes: '',
    reminders: DEFAULT_REMINDERS, homework: null,
  };
  const durationText = String(l.durationMinutes);
  const customDuration = !PRESET_DURATIONS.includes(durationText);
  const reminders = (l.reminders ?? []).map(String);
  const homework = l.homework ?? { notes: '', corrected: false, remindMinutesBefore: 1440 };

  app.innerHTML = `<div class="screen form-screen">
    ${topBar(title)}
    <form id="lesson-form" class="lesson-form" novalidate>
      <div class="fields">
        ${textField({ name: 'studentName', label: 'Student name', value: l.studentName, placeholder: 'e.g. Maria Pop' })}
        <div class="two-columns">
          ${pickerField({ name: 'date', label: 'Date', type: 'date', value: l.date, iconName: 'calendar' })}
          ${pickerField({ name: 'startTime', label: 'Start time', type: 'time', value: l.startTime, iconName: 'clock' })}
        </div>
        <section class="field">
          <span class="label">Your week</span>
          <div class="card week-cal" data-role="calendar"></div>
        </section>
        <div class="field">
          <span class="label">Duration</span>
          ${segmented('duration', [...PRESET_DURATIONS.map((d) => [d, d]), ['CUSTOM', 'Custom']], customDuration ? 'CUSTOM' : durationText)}
        </div>
        ${textField({ name: 'customDuration', label: 'Custom duration (minutes)', value: customDuration ? durationText : '', placeholder: 'e.g. 75', inputmode: 'numeric', hidden: !customDuration })}
        ${textField({ name: 'price', label: 'Price (RON)', value: l.price === '' ? '' : formatPrice(l.price), placeholder: 'e.g. 80', inputmode: 'decimal' })}
        <div class="field">
          <span class="label">Location</span>
          ${segmented('location', [['IN_PERSON', 'In person'], ['ONLINE', 'Online']], l.location)}
        </div>
        <div class="field">
          <span class="label">Status</span>
          ${segmented('status', Object.entries(STATUS_LABELS), l.status)}
        </div>
        <label class="switch-row" for="f-paid">
          <span><strong>Paid</strong><span class="small muted">Mark payment as received</span></span>
          <input id="f-paid" name="paid" type="checkbox" class="switch" ${l.paid ? 'checked' : ''}>
        </label>
        ${textField({ name: 'notes', label: 'Notes', value: l.notes, placeholder: 'Topics, homework, or reminders...', multiline: true })}

        <section class="form-section">
          <h2 class="section-title">${icon('bell', 18)} Reminders</h2>
          <div class="field">
            <span class="label">Remind me before the lesson</span>
            ${toggleChips('reminders', REMINDER_OPTIONS.map((o) => [String(o.minutes), o.label]), reminders)}
            <p class="small muted">Tap to choose one or more. None selected means no reminder.</p>
          </div>
          <label class="switch-row" for="f-hasHomework">
            <span><strong>Homework to correct</strong><span class="small muted">Get asked if you corrected it before this lesson</span></span>
            <input id="f-hasHomework" name="hasHomework" type="checkbox" class="switch" ${l.homework ? 'checked' : ''}>
          </label>
          <div class="homework-fields" data-role="homework" ${l.homework ? '' : 'hidden'}>
            ${textField({ name: 'homeworkNotes', label: 'Homework notes', value: homework.notes, placeholder: 'e.g. Exercises 3-7, page 42', multiline: true })}
            <div class="field">
              <span class="label">Ask me before the lesson</span>
              ${segmented('homeworkRemind', HOMEWORK_REMINDER_OPTIONS.map((o) => [String(o.minutes), o.label]), String(homework.remindMinutesBefore))}
            </div>
            <label class="switch-row" for="f-homeworkCorrected">
              <span><strong>Corrected</strong><span class="small muted">No more reminders for this homework</span></span>
              <input id="f-homeworkCorrected" name="homeworkCorrected" type="checkbox" class="switch" ${homework.corrected ? 'checked' : ''}>
            </label>
          </div>
          <div data-role="notification-hint">${notificationHint()}</div>
        </section>
      </div>
      <div class="form-actions">
        <p class="banner" data-role="save-error" hidden></p>
        <button type="submit" class="btn btn-primary btn-large">${esc(buttonText)}</button>
        ${onDelete ? `<button type="button" class="btn-text-danger" data-action="delete">${icon('delete', 18)} Delete lesson</button>` : ''}
      </div>
    </form>
  </div>`;
  window.scrollTo(0, 0);

  const form = document.getElementById('lesson-form');
  const saveButton = form.querySelector('[type="submit"]');
  const banner = form.querySelector('[data-role="save-error"]');
  let showErrors = false;

  const selected = (name) => form.querySelector(`.segmented[data-name="${name}"] [aria-pressed="true"]`).dataset.value;

  function read() {
    const value = (name) => form.elements[name].value.trim();
    const durationChoice = selected('duration');
    const durationText = durationChoice === 'CUSTOM' ? value('customDuration') : durationChoice;
    const duration = /^\d+$/.test(durationText) ? Number(durationText) : NaN;
    const priceText = value('price').replace(',', '.');
    const price = /^\d+(\.\d+)?$/.test(priceText) ? Number(priceText) : NaN;

    const errors = {
      studentName: value('studentName') ? null : 'Student name is required',
      date: D.isValidIsoDate(value('date')) ? null : 'Choose a date',
      startTime: D.isValidTime(value('startTime').slice(0, 5)) ? null : 'Choose a start time',
      customDuration: duration > 0 ? null : 'Duration must be greater than 0',
      price: price > 0 ? null : 'Price must be greater than 0',
    };
    const lesson = {
      studentName: value('studentName'),
      date: value('date'),
      startTime: value('startTime').slice(0, 5),
      durationMinutes: duration,
      price,
      paid: form.elements.paid.checked,
      location: selected('location'),
      status: selected('status'),
      notes: value('notes'),
      reminders: [...form.querySelectorAll('.toggle-chips[data-name="reminders"] [aria-pressed="true"]')]
        .map((b) => Number(b.dataset.value)),
      homework: form.elements.hasHomework.checked
        ? {
          notes: value('homeworkNotes'),
          corrected: form.elements.homeworkCorrected.checked,
          remindMinutesBefore: Number(selected('homeworkRemind')),
        }
        : null,
    };
    if (initial) lesson.id = initial.id;
    return { lesson, errors };
  }

  const calendar = form.querySelector('[data-role="calendar"]');
  let calendarWeek = D.mondayOf(D.isValidIsoDate(l.date) ? l.date : D.today());
  let calendarDate = l.date;

  function paintCalendar() {
    const { lesson } = read();
    // A new date moves the calendar to its week; the arrows only browse.
    if (lesson.date !== calendarDate && D.isValidIsoDate(lesson.date)) calendarWeek = D.mondayOf(lesson.date);
    calendarDate = lesson.date;
    calendar.innerHTML = weekCalendar(calendarWeek, lesson);
  }
  paintCalendar();
  refreshFormCalendar = paintCalendar;

  function paintErrors(errors) {
    for (const [name, message] of Object.entries(errors)) {
      const shown = showErrors ? message : null;
      form.querySelector(`[data-error-for="${name}"]`).textContent = shown ?? '';
      form.querySelector(`[data-field="${name}"]`).classList.toggle('has-error', Boolean(shown));
    }
  }

  form.addEventListener('input', () => {
    paintErrors(read().errors);
    paintCalendar();
  });
  form.elements.hasHomework.addEventListener('change', () => {
    form.querySelector('[data-role="homework"]').hidden = !form.elements.hasHomework.checked;
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showErrors = true;
    const { lesson, errors } = read();
    paintErrors(errors);
    const firstError = Object.keys(errors).find((name) => errors[name]);
    if (firstError) {
      form.querySelector(`[data-field="${firstError}"]`).scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    saveButton.disabled = true; // a second tap must not save the lesson twice
    banner.hidden = true;
    try {
      await onSave(lesson);
      closeScreen();
    } catch (e) {
      banner.textContent = e.message;
      banner.hidden = false;
      saveButton.disabled = false;
    }
  });

  app.onclick = (event) => {
    const segment = event.target.closest('.segmented button');
    if (segment) {
      for (const button of segment.parentElement.children) {
        button.setAttribute('aria-pressed', String(button === segment));
      }
      if (segment.parentElement.dataset.name === 'duration') {
        const custom = segment.dataset.value === 'CUSTOM';
        form.querySelector('[data-field="customDuration"]').hidden = !custom;
        if (custom) form.elements.customDuration.focus();
      }
      paintErrors(read().errors);
      paintCalendar();
      return;
    }
    const chip = event.target.closest('.toggle-chips button');
    if (chip) {
      chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
      return;
    }
    const target = event.target.closest('[data-action]');
    switch (target?.dataset.action) {
      case 'back': closeScreen(); break;
      case 'delete': onDelete(); break;
      case 'cal-prev': calendarWeek = D.addDays(calendarWeek, -7); paintCalendar(); break;
      case 'cal-next': calendarWeek = D.addDays(calendarWeek, 7); paintCalendar(); break;
      case 'pick-day':
        form.elements.date.value = target.dataset.date;
        paintErrors(read().errors);
        paintCalendar();
        break;
      case 'enable-notifications':
        enableNotifications(() => {
          form.querySelector('[data-role="notification-hint"]').innerHTML = notificationHint();
        });
        break;
    }
  };
}

// ---------------------------------------------------------------- dialogs

let openDialogElement = null;

function openDialog(html, wire) {
  closeDialog();
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">${html}</div>`;
  overlay.addEventListener('click', (event) => { if (event.target === overlay) closeDialog(); });
  document.body.append(overlay);
  document.body.classList.add('no-scroll');
  openDialogElement = overlay;
  wire(overlay.firstElementChild);
}

function closeDialog() {
  openDialogElement?.remove();
  openDialogElement = null;
  document.body.classList.remove('no-scroll');
}

function showDeleteDialog(lesson) {
  openDialog(`
    <div class="dialog-icon danger">${icon('delete', 24)}</div>
    <h2>Delete this lesson?</h2>
    <p class="muted">${esc(lesson.studentName)} · ${esc(D.formatWeekdayDayMonth(lesson.date))}, ${esc(lesson.startTime)}
      will be removed. This can't be undone.</p>
    <p class="banner" data-role="error" hidden></p>
    <div class="dialog-buttons">
      <button class="btn btn-soft" data-action="cancel">Cancel</button>
      <button class="btn btn-danger" data-action="confirm">Delete</button>
    </div>`,
  (dialog) => {
    const error = dialog.querySelector('[data-role="error"]');
    const confirmButton = dialog.querySelector('[data-action="confirm"]');
    dialog.querySelector('[data-action="cancel"]').onclick = closeDialog;
    confirmButton.onclick = async () => {
      confirmButton.disabled = true;
      error.hidden = true;
      try {
        await repo.delete(lesson.id);
        closeDialog();
        closeScreen();
      } catch (e) {
        error.textContent = e.message;
        error.hidden = false;
        confirmButton.disabled = false;
      }
    };
  });
}

function showBackupDialog() {
  const count = repo.lessons?.length ?? 0;
  const notificationsOn = notificationPermission() === 'granted';
  openDialog(`
    <h2>Settings</h2>
    <div class="dialog-section">
      <h3>${icon('bell', 18)} Notifications</h3>
      ${notificationsOn
        ? '<p class="muted">On. You get each reminder as a notification while LessonLog is open; reminders that came while it was closed wait at the top of your lessons.</p>'
        : `<div data-role="notification-hint">${notificationHint()}</div>`}
    </div>
    <h3 class="dialog-subtitle">Backup</h3>
    <p class="muted">Your ${count === 1 ? 'lesson is' : `${count} lessons are`} saved only on this phone.
      Export a backup now and then and keep it in Files or iCloud Drive.</p>
    <p class="banner" data-role="message" hidden></p>
    <div class="dialog-stack">
      <button class="btn btn-primary" data-action="export">Export backup</button>
      <button class="btn btn-soft" data-action="import">Import backup</button>
      <button class="btn-text" data-action="close">Close</button>
    </div>
    <input type="file" accept="application/json,.json" hidden>`,
  (dialog) => {
    const message = dialog.querySelector('[data-role="message"]');
    const fileInput = dialog.querySelector('input[type="file"]');
    const say = (text, isError) => {
      message.textContent = text;
      message.classList.toggle('banner-ok', !isError);
      message.hidden = false;
    };

    dialog.querySelector('[data-action="close"]').onclick = closeDialog;
    const enable = dialog.querySelector('[data-action="enable-notifications"]');
    if (enable) enable.onclick = () => enableNotifications(showBackupDialog);
    dialog.querySelector('[data-action="export"]').onclick = () =>
      exportBackup().catch((e) => say(`Could not export the backup. ${e.message}`, true));
    dialog.querySelector('[data-action="import"]').onclick = () => fileInput.click();

    fileInput.onchange = async () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      let lessons;
      try {
        const data = JSON.parse(await file.text());
        lessons = Array.isArray(data) ? data : data?.lessons;
        if (!Array.isArray(lessons)) throw new Error();
      } catch {
        say('This file is not a Lesson Log backup.', true);
        return;
      }
      const current = repo.lessons?.length ?? 0;
      if (!confirm(`Replace your ${current} lessons with the ${lessons.length} lessons from this backup?`)) return;
      try {
        const imported = await repo.replaceAll(lessons);
        say(`Imported ${imported} ${imported === 1 ? 'lesson' : 'lessons'}.`, false);
      } catch (e) {
        say(e.message, true);
      }
    };
  });
}

/**
 * Built without awaiting anything first: iOS only opens the share sheet
 * while it still counts as a direct response to the tap.
 */
async function exportBackup() {
  const lessons = repo.lessons ?? [];
  const json = JSON.stringify({ app: 'lesson-log', version: 1, exportedAt: new Date().toISOString(), lessons }, null, 2);
  const name = `lesson-log-backup-${D.today()}.json`;
  const file = new File([json], name, { type: 'application/json' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name !== 'AbortError') throw e;
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---------------------------------------------------------------- start

/** Sets the notification timers again; a timer that fires also shows the reminder in the list. */
function refreshReminderTimers() {
  if (repo.lessons === null) return;
  scheduleReminders(repo.lessons, () => {
    if (currentRoute().name === 'list') renderList();
  });
}

let finishTimer = null;
let completing = false;

/**
 * A scheduled lesson becomes done by itself once it has ended. Runs after every change of the list
 * and when the app comes back; while the app is open, a timer waits for the next lesson to end.
 */
async function completeFinishedLessons() {
  if (repo.lessons === null || completing) return;
  clearTimeout(finishTimer);
  const now = Date.now();
  const finished = finishedLessons(repo.lessons, now);
  if (finished.length) {
    completing = true;
    try {
      await repo.markDone(finished.map((l) => l.id));
    } catch (e) {
      console.warn('Finished lessons not marked as done', e); // tried again on the next launch
      return;
    } finally {
      completing = false;
    }
  }
  const next = nextLessonEndMs(repo.lessons, Date.now());
  if (next !== null && next - Date.now() < 24 * 60 * 60 * 1000) {
    finishTimer = setTimeout(completeFinishedLessons, next - Date.now() + 1000);
  }
}

repo.subscribe(() => {
  if (currentRoute().name === 'list') renderList();
  else refreshFormCalendar?.();
  refreshReminderTimers();
  completeFinishedLessons();
});

window.addEventListener('hashchange', showRoute);

// After a night in the background, "Today" / "Tomorrow" must move on, and iOS has paused the timers.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (currentRoute().name === 'list') renderList();
  refreshReminderTimers();
  completeFinishedLessons();
});

// Ask Safari not to clear the database when the phone runs low on space.
navigator.storage?.persist?.().catch(() => {});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker not registered', e));
}

showRoute();
loadList();
