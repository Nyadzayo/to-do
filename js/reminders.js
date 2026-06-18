import { DONE_CATEGORY_ID } from './store.js';

// reminders.js — Pure reminder-scheduling decisions (no DOM, no chrome.*)

const MIN_LEAD_MS = 1000;
const TEN_YEARS_MS = 10 * 365 * 24 * 60 * 60 * 1000;

export function alarmNameForTask(taskId) {
  return `due_${taskId}`;
}

export function computeAlarmForTask(task, now) {
  if (!task) return null;
  if (task.completed) return null;
  if (task.categoryId === DONE_CATEGORY_ID) return null;

  const dueDate = task.dueDate;
  if (typeof dueDate !== 'number' || !Number.isFinite(dueDate)) return null;

  // Reject absurd far-future values (> 10 years out).
  if (dueDate > now + TEN_YEARS_MS) return null;

  // Never schedule in the past: clamp to at least now + 1000.
  const when = Math.max(dueDate, now + MIN_LEAD_MS);

  return { name: alarmNameForTask(task.id), when };
}

export function computeAllAlarms(tasks, now) {
  return tasks
    .map(task => computeAlarmForTask(task, now))
    .filter(spec => spec !== null);
}
