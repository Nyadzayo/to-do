import { DONE_CATEGORY_ID } from './store.js';

// search.js — pure task filtering (no DOM, no chrome.*)

function toText(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

export function filterTasks(tasks, query, opts = {}) {
  const list = Array.isArray(tasks) ? tasks : [];
  const { scope = 'all', includeDescription = false } = opts;

  const scoped = scope === 'active'
    ? list.filter(t => t && t.categoryId !== DONE_CATEGORY_ID)
    : list.slice();

  const needle = toText(query).trim().toLowerCase();
  if (needle === '') return scoped;

  return scoped.filter(task => {
    if (!task) return false;
    if (toText(task.title).toLowerCase().includes(needle)) return true;
    if (includeDescription &&
        toText(task.description).toLowerCase().includes(needle)) return true;
    return false;
  });
}
