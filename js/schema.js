// schema.js — pure validation + migration (no DOM, no chrome.* APIs)
import { SCHEMA_VERSION, DONE_CATEGORY_ID, generateId } from './store.js';

const VALID_PRIORITIES = ['high', 'medium', 'low'];

const DONE_CATEGORY = {
  id: DONE_CATEGORY_ID,
  name: 'Done',
  color: '#6B7280',
  order: 9999,
  reserved: true,
};

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumberOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toStringOrNull(value) {
  return typeof value === 'string' ? value : null;
}

export function validateTask(raw) {
  if (!isPlainObject(raw)) return null;

  const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : null;
  const title = typeof raw.title === 'string' ? raw.title : '';

  // Unrecoverable: no usable id AND no title.
  if (!id && !title) return null;

  const priority = VALID_PRIORITIES.includes(raw.priority) ? raw.priority : 'medium';
  const subtasks = Array.isArray(raw.subtasks) ? raw.subtasks : [];
  const createdAt = toNumberOrNull(raw.createdAt);

  return {
    id: id || generateId('task'),
    title,
    description: typeof raw.description === 'string' ? raw.description : '',
    priority,
    categoryId: toStringOrNull(raw.categoryId),
    completed: Boolean(raw.completed),
    order: toNumberOrNull(raw.order) ?? 0,
    createdAt: createdAt ?? Date.now(),
    completedAt: toNumberOrNull(raw.completedAt),
    timer: isPlainObject(raw.timer) ? raw.timer : null,
    dueDate: toNumberOrNull(raw.dueDate),
    subtasks,
    originalCategoryId: toStringOrNull(raw.originalCategoryId),
  };
}

export function ensureDoneCategory(categories) {
  const list = Array.isArray(categories) ? categories : [];
  const others = list.filter(
    c => isPlainObject(c) && c.id !== DONE_CATEGORY_ID,
  );
  return [...others, { ...DONE_CATEGORY }];
}

export function migrateAndValidate(rawData) {
  const data = isPlainObject(rawData) ? rawData : {};

  const settings = {
    ...(isPlainObject(data.settings) ? data.settings : {}),
    schemaVersion: SCHEMA_VERSION,
  };

  const categories = ensureDoneCategory(data.categories);

  const rawTasks = Array.isArray(data.tasks) ? data.tasks : [];
  const tasks = rawTasks.map(validateTask).filter(t => t !== null);

  return { settings, categories, tasks };
}
