// store.js — Single source of truth + event emitter
const listeners = {};

export const EVENTS = {
  TASKS_CHANGED: 'tasks-changed',
  CATEGORIES_CHANGED: 'categories-changed',
  TIMER_UPDATED: 'timer-updated',
  SETTINGS_CHANGED: 'settings-changed',
};

export const SCHEMA_VERSION = 2;

// Reserved category id for completed tasks. Always exists; not user-editable.
export const DONE_CATEGORY_ID = 'done';

export const state = {
  settings: {
    schemaVersion: SCHEMA_VERSION,
    theme: 'system',
    notificationsEnabled: true,
    defaultView: 'all',
  },
  globalTimer: {
    endTime: null,
    duration: null,
    paused: false,
    pausedRemaining: null,
  },
  categories: [],
  tasks: [],
};

export function on(event, callback) {
  if (!listeners[event]) listeners[event] = [];
  listeners[event].push(callback);
}

export function off(event, callback) {
  if (!listeners[event]) return;
  listeners[event] = listeners[event].filter(cb => cb !== callback);
}

export function emit(event, data) {
  if (!listeners[event]) return;
  for (const cb of listeners[event]) {
    cb(data);
  }
}

export function hydrate(data) {
  if (data.settings) Object.assign(state.settings, data.settings);
  if (data.globalTimer) Object.assign(state.globalTimer, data.globalTimer);
  if (data.categories) state.categories = data.categories;
  if (data.tasks) state.tasks = data.tasks;
}

export function generateId(prefix) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}
