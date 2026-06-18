import { state, on, emit, hydrate, EVENTS, SCHEMA_VERSION } from './store.js';
import { migrateAndValidate } from './schema.js';

const KEYS = {
  SETTINGS: 'tf_settings',
  TIMER: 'tf_timer',
  CATEGORIES: 'tf_categories',
  TASKS: 'tf_tasks',
  STORAGE_MODE: 'tf_storage_mode',
};

const MAX_ITEM_BYTES = 7168;
const DEBOUNCE_MS = 500;

let storageArea = chrome.storage.sync;
let debounceTimers = {};
let writingKeys = new Set();

export async function load() {
  // Check sync first, then local fallback for storage mode
  const syncMode = await chrome.storage.sync.get(KEYS.STORAGE_MODE);
  if (syncMode[KEYS.STORAGE_MODE] === 'local') {
    storageArea = chrome.storage.local;
  } else {
    const localMode = await chrome.storage.local.get(KEYS.STORAGE_MODE);
    if (localMode[KEYS.STORAGE_MODE] === 'local') {
      storageArea = chrome.storage.local;
    }
  }

  const keys = [KEYS.SETTINGS, KEYS.TIMER, KEYS.CATEGORIES, KEYS.TASKS];
  const raw = await storageArea.get(keys);

  let tasks = raw[KEYS.TASKS] || [];
  if (!Array.isArray(tasks) && tasks === '__chunked__') {
    tasks = await loadChunkedTasks();
  }

  // Always validate + migrate so corrupt or cross-version synced data can never
  // crash the UI. ensureDoneCategory + per-task repair happen here.
  const validated = migrateAndValidate({
    settings: raw[KEYS.SETTINGS],
    categories: raw[KEYS.CATEGORIES],
    tasks,
  });

  hydrate({
    settings: validated.settings,
    globalTimer: raw[KEYS.TIMER] || undefined,
    categories: validated.categories,
    tasks: validated.tasks,
  });
}

// --- Backup export / import ---

export function getExportPayload() {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: Date.now(),
    settings: state.settings,
    categories: state.categories,
    tasks: state.tasks,
  };
}

// Replace all data from an imported payload. Validated through the same schema
// guard used on load, then persisted and broadcast. Returns the prior snapshot
// so callers can offer Undo.
export async function replaceAllData(payload) {
  const previous = getExportPayload();
  const validated = migrateAndValidate(payload);
  state.settings = { ...state.settings, ...validated.settings };
  state.categories = validated.categories;
  state.tasks = validated.tasks;
  await saveAll();
  emit(EVENTS.SETTINGS_CHANGED);
  emit(EVENTS.CATEGORIES_CHANGED);
  emit(EVENTS.TASKS_CHANGED);
  return previous;
}

async function saveAll() {
  await Promise.all([
    save(KEYS.SETTINGS, state.settings),
    save(KEYS.CATEGORIES, state.categories),
    save(KEYS.TASKS, state.tasks),
  ]);
}

export function subscribe() {
  on(EVENTS.TASKS_CHANGED, () => debouncedSave(KEYS.TASKS, () => state.tasks));
  on(EVENTS.CATEGORIES_CHANGED, () => debouncedSave(KEYS.CATEGORIES, () => state.categories));
  on(EVENTS.TIMER_UPDATED, () => debouncedSave(KEYS.TIMER, () => state.globalTimer));
  on(EVENTS.SETTINGS_CHANGED, () => debouncedSave(KEYS.SETTINGS, () => state.settings));

  chrome.storage.onChanged.addListener((changes, area) => {
    for (const key of Object.keys(changes)) {
      if (writingKeys.has(key)) continue;
      const val = changes[key].newValue;
      if (!val) continue;
      if (key === KEYS.TIMER) {
        Object.assign(state.globalTimer, val);
      } else if (key === KEYS.TASKS && Array.isArray(val)) {
        state.tasks = val;
        emit(EVENTS.TASKS_CHANGED);
      } else if (key === KEYS.CATEGORIES && Array.isArray(val)) {
        state.categories = val;
        emit(EVENTS.CATEGORIES_CHANGED);
      } else if (key === KEYS.SETTINGS) {
        Object.assign(state.settings, val);
        emit(EVENTS.SETTINGS_CHANGED);
      }
    }
  });
}

function debouncedSave(key, getter) {
  clearTimeout(debounceTimers[key]);
  debounceTimers[key] = setTimeout(() => save(key, getter()), DEBOUNCE_MS);
}

function isQuotaError(err) {
  const msg = (err && err.message ? err.message : '').toUpperCase();
  return msg.includes('QUOTA') || msg.includes('MAX_') || msg.includes('EXCEED');
}

async function save(key, data, retried = false) {
  writingKeys.add(key);
  try {
    if (key === KEYS.TASKS) {
      await saveTasks(data);
    } else {
      await storageArea.set({ [key]: data });
    }
  } catch (err) {
    if (isQuotaError(err) && !retried && storageArea !== chrome.storage.local) {
      // One-shot fallback to local storage, then a single retry. No unbounded recursion.
      await fallbackToLocal();
      await save(key, data, true);
    } else {
      console.error(`storage.save(${key}) failed${retried ? ' after local fallback' : ''}:`, err);
    }
  } finally {
    setTimeout(() => writingKeys.delete(key), DEBOUNCE_MS + 100);
  }
}

async function saveTasks(tasks) {
  const serialized = JSON.stringify(tasks);
  const byteSize = new TextEncoder().encode(serialized).byteLength;
  if (byteSize <= MAX_ITEM_BYTES) {
    await storageArea.set({ [KEYS.TASKS]: tasks });
    await cleanupChunks();
  } else {
    const chunkSize = 100;
    const chunks = [];
    for (let i = 0; i < tasks.length; i += chunkSize) {
      chunks.push(tasks.slice(i, i + chunkSize));
    }
    const writes = { [KEYS.TASKS]: '__chunked__' };
    for (let i = 0; i < chunks.length; i++) {
      writes[`${KEYS.TASKS}_${i}`] = chunks[i];
    }
    writes[`${KEYS.TASKS}_count`] = chunks.length;
    await storageArea.set(writes);
  }
}

async function loadChunkedTasks() {
  const countResult = await storageArea.get(`${KEYS.TASKS}_count`);
  const count = countResult[`${KEYS.TASKS}_count`] || 0;
  const chunkKeys = [];
  for (let i = 0; i < count; i++) {
    chunkKeys.push(`${KEYS.TASKS}_${i}`);
  }
  const chunks = await storageArea.get(chunkKeys);
  const tasks = [];
  for (let i = 0; i < count; i++) {
    const chunk = chunks[`${KEYS.TASKS}_${i}`];
    if (Array.isArray(chunk)) tasks.push(...chunk);
  }
  return tasks;
}

async function cleanupChunks() {
  const countResult = await storageArea.get(`${KEYS.TASKS}_count`);
  const count = countResult[`${KEYS.TASKS}_count`];
  if (count) {
    const keysToRemove = [`${KEYS.TASKS}_count`];
    for (let i = 0; i < count; i++) {
      keysToRemove.push(`${KEYS.TASKS}_${i}`);
    }
    await storageArea.remove(keysToRemove);
  }
}

async function fallbackToLocal() {
  console.warn('Storage quota exceeded, falling back to chrome.storage.local');
  const allData = await chrome.storage.sync.get(null);
  await chrome.storage.local.set(allData);
  await chrome.storage.sync.set({ [KEYS.STORAGE_MODE]: 'local' });
  await chrome.storage.local.set({ [KEYS.STORAGE_MODE]: 'local' });
  storageArea = chrome.storage.local;
}
