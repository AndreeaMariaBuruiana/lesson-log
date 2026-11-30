// Delivers reminders on the phone. There is no server, so:
//  - reminders that came due while the app was closed are shown at the top of the list (app.js);
//  - while the app is open, a timer shows a system notification at the right minute.
// iOS only allows notifications for the app installed on the home screen (iOS 16.4 or later).

import { upcomingReminders } from './reminders.js';

const DISMISSED_KEY = 'lesson-log-dismissed-reminders';
const NOTIFIED_KEY = 'lesson-log-notified-reminders';
const HORIZON_MS = 24 * 60 * 60 * 1000; // timers further away are set again on the next launch

// Browser storage can be missing (private mode, cleared data); then reminders still work for this run.
function readSet(name) {
  try {
    return new Set(JSON.parse(localStorage.getItem(name) ?? '[]'));
  } catch {
    return new Set();
  }
}

function writeSet(name, set) {
  try {
    localStorage.setItem(name, JSON.stringify([...set].slice(-500)));
  } catch { /* nothing to do: the reminder may show again */ }
}

const dismissed = readSet(DISMISSED_KEY);
const notified = readSet(NOTIFIED_KEY);

export const dismissedKeys = () => dismissed;

export function dismiss(key) {
  dismissed.add(key);
  writeSet(DISMISSED_KEY, dismissed);
}

export function notificationsSupported() {
  return 'Notification' in globalThis && 'serviceWorker' in navigator;
}

/** 'granted', 'denied', 'default' or 'unsupported'. */
export function notificationPermission() {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

/** Must be called from a tap: iOS refuses the request otherwise. */
export async function requestNotificationPermission() {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.requestPermission();
}

async function showSystemNotification(reminder) {
  if (notificationPermission() !== 'granted' || notified.has(reminder.key)) return;
  notified.add(reminder.key);
  writeSet(NOTIFIED_KEY, notified);
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(reminder.title, {
      body: reminder.body,
      tag: reminder.key,
      icon: 'icons/icon-192.png',
      data: { url: `#/edit/${reminder.lessonId}` },
    });
  } catch (e) {
    console.warn('Notification not shown', e);
  }
}

let timers = [];

/**
 * Sets one timer per reminder of the next 24 hours, replacing the previous timers.
 * Call it after every change of the lessons and whenever the app comes back to the foreground
 * (iOS pauses timers in the background). `onFire` lets the list show the new reminder.
 */
export function scheduleReminders(lessons, onFire) {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
  const now = Date.now();
  for (const reminder of upcomingReminders(lessons, now, HORIZON_MS)) {
    timers.push(setTimeout(() => {
      showSystemNotification(reminder);
      onFire();
    }, reminder.atMs - now));
  }
}
