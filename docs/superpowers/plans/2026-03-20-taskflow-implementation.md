# TaskFlow Chrome Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Chrome Side Panel task manager extension with CRUD operations, countdown timers, categories, subtasks, and light/dark theming.

**Architecture:** Vanilla JS ES modules, no build step. Event bus (`store.js`) as single source of truth. Service worker handles alarms/notifications. `chrome.storage.sync` with multi-key split and local fallback.

**Tech Stack:** Vanilla JS (ES modules), CSS custom properties, Chrome Extension Manifest V3, Lucide icon font (bundled), Plus Jakarta Sans + JetBrains Mono (bundled).

**Spec:** `docs/superpowers/specs/2026-03-20-taskflow-chrome-extension-design.md`

---

## File Structure

```
to-do/
├── manifest.json                          # MV3 manifest
├── background.js                          # Service worker (alarms, notifications, panel behavior)
├── sidepanel.html                         # Side panel shell
├── css/
│   ├── fonts.css                          # @font-face declarations for bundled fonts
│   ├── theme.css                          # CSS custom properties (light/dark/system)
│   └── styles.css                         # All component styles
├── js/
│   ├── app.js                             # Entry point: load storage → hydrate store → init modules
│   ├── store.js                           # In-memory state + event emitter
│   ├── storage.js                         # chrome.storage read/write, debounce, sync/local fallback
│   ├── tasks.js                           # Task/category/subtask CRUD (mutates store, emits events)
│   ├── timer.js                           # Global + per-task timers, alarm messaging
│   ├── ui.js                              # DOM rendering, event listeners, targeted re-renders
│   ├── drag.js                            # Drag-and-drop reorder logic (separated for clarity)
│   └── notifications.js                   # Permission check, isEnabled, notify helpers
├── assets/
│   ├── fonts/
│   │   ├── plus-jakarta-sans-400.woff2
│   │   ├── plus-jakarta-sans-500.woff2
│   │   ├── plus-jakarta-sans-600.woff2
│   │   ├── plus-jakarta-sans-700.woff2
│   │   ├── plus-jakarta-sans-800.woff2
│   │   ├── jetbrains-mono-500.woff2
│   │   ├── jetbrains-mono-600.woff2
│   │   └── jetbrains-mono-700.woff2
│   └── lucide/
│       ├── lucide.woff2
│       └── lucide.css
├── icons/
│   ├── icon-16.png
│   ├── icon-48.png
│   └── icon-128.png
├── docs/
│   └── superpowers/
│       ├── specs/
│       └── plans/
└── mockup.html                            # Visual reference (not part of extension)
```

**Note:** `drag.js` is split from `ui.js` because drag-and-drop involves complex event handling (dragstart, dragover, dragenter, dragleave, drop, dragend) that would bloat `ui.js`. It exports `initDragAndDrop()` called by `ui.js`.

---

## Task 1: Manifest, Service Worker, and Extension Shell

**Goal:** Loadable extension that opens an empty side panel on toolbar click.

**Files:**
- Create: `manifest.json`
- Create: `background.js`
- Create: `sidepanel.html`
- Create: `icons/icon-16.png`, `icons/icon-48.png`, `icons/icon-128.png`

- [ ] **Step 1: Create manifest.json**

```json
{
  "manifest_version": 3,
  "name": "TaskFlow",
  "version": "1.0.0",
  "description": "Pinned sidebar task manager with countdown timers",
  "minimum_chrome_version": "114",
  "permissions": ["sidePanel", "storage", "notifications", "alarms"],
  "side_panel": {
    "default_path": "sidepanel.html"
  },
  "action": {
    "default_icon": {
      "16": "icons/icon-16.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png"
    },
    "default_title": "Open TaskFlow"
  },
  "background": {
    "service_worker": "background.js"
  },
  "icons": {
    "16": "icons/icon-16.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  }
}
```

- [ ] **Step 2: Create background.js**

```js
// Service worker: panel behavior, alarms, notifications

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
```

- [ ] **Step 3: Create sidepanel.html (minimal shell)**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TaskFlow</title>
</head>
<body>
  <h1>TaskFlow</h1>
  <p>Extension loaded.</p>
</body>
</html>
```

- [ ] **Step 4: Generate placeholder icon PNGs**

Use a canvas-based approach or simple colored squares. Create 16x16, 48x48, 128x128 PNG files with the accent color `#EA580C` and a white checkmark. These are placeholders — can be replaced later.

- [ ] **Step 5: Load in Chrome and verify**

1. Open `chrome://extensions`
2. Enable Developer Mode
3. Click "Load unpacked" → select the `to-do/` directory
4. Verify: extension appears with icon, clicking icon opens side panel showing "TaskFlow - Extension loaded."

- [ ] **Step 6: Commit**

```bash
git add manifest.json background.js sidepanel.html icons/
git commit -m "feat: extension shell with manifest, service worker, and empty side panel"
```

---

## Task 2: Bundle Fonts and Icons

**Goal:** All fonts and icons available locally. No CDN references.

**Files:**
- Create: `assets/fonts/` (8 woff2 files)
- Create: `assets/lucide/lucide.woff2`, `assets/lucide/lucide.css`
- Create: `css/fonts.css`

- [ ] **Step 1: Download Plus Jakarta Sans woff2 files (latin, normal only)**

Download from fontsource CDN into `assets/fonts/`:
```bash
cd assets/fonts
curl -L -o plus-jakarta-sans-400.woff2 "https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-400-normal.woff2"
curl -L -o plus-jakarta-sans-500.woff2 "https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-500-normal.woff2"
curl -L -o plus-jakarta-sans-600.woff2 "https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-600-normal.woff2"
curl -L -o plus-jakarta-sans-700.woff2 "https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-700-normal.woff2"
curl -L -o plus-jakarta-sans-800.woff2 "https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-800-normal.woff2"
```

- [ ] **Step 2: Download JetBrains Mono woff2 files (latin, normal only)**

```bash
curl -L -o jetbrains-mono-500.woff2 "https://cdn.jsdelivr.net/npm/@fontsource/jetbrains-mono@5.1.2/files/jetbrains-mono-latin-500-normal.woff2"
curl -L -o jetbrains-mono-600.woff2 "https://cdn.jsdelivr.net/npm/@fontsource/jetbrains-mono@5.1.2/files/jetbrains-mono-latin-600-normal.woff2"
curl -L -o jetbrains-mono-700.woff2 "https://cdn.jsdelivr.net/npm/@fontsource/jetbrains-mono@5.1.2/files/jetbrains-mono-latin-700-normal.woff2"
```

- [ ] **Step 3: Download Lucide icon font**

```bash
cd ../lucide
curl -L -o lucide.woff2 "https://cdn.jsdelivr.net/npm/lucide-static@0.460.0/font/lucide.woff2"
curl -L -o lucide.css "https://cdn.jsdelivr.net/npm/lucide-static@0.460.0/font/lucide.min.css"
```

- [ ] **Step 4: Fix lucide.css font paths**

The downloaded `lucide.css` references fonts via CDN URLs or relative paths. Edit it so the `@font-face` `src` points to `lucide.woff2` in the same directory:

```css
@font-face {
  font-family: 'lucide';
  src: url('lucide.woff2') format('woff2');
  font-weight: normal;
  font-style: normal;
  font-display: block;
}
```

Keep all the `.icon-*` class definitions unchanged.

- [ ] **Step 5: Create css/fonts.css with @font-face declarations**

```css
/* Plus Jakarta Sans */
@font-face {
  font-family: 'Plus Jakarta Sans';
  src: url('../assets/fonts/plus-jakarta-sans-400.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  src: url('../assets/fonts/plus-jakarta-sans-500.woff2') format('woff2');
  font-weight: 500;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  src: url('../assets/fonts/plus-jakarta-sans-600.woff2') format('woff2');
  font-weight: 600;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  src: url('../assets/fonts/plus-jakarta-sans-700.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  src: url('../assets/fonts/plus-jakarta-sans-800.woff2') format('woff2');
  font-weight: 800;
  font-style: normal;
  font-display: swap;
}

/* JetBrains Mono */
@font-face {
  font-family: 'JetBrains Mono';
  src: url('../assets/fonts/jetbrains-mono-500.woff2') format('woff2');
  font-weight: 500;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'JetBrains Mono';
  src: url('../assets/fonts/jetbrains-mono-600.woff2') format('woff2');
  font-weight: 600;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'JetBrains Mono';
  src: url('../assets/fonts/jetbrains-mono-700.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}
```

- [ ] **Step 6: Update sidepanel.html to load fonts**

Add to `<head>`:
```html
<link rel="stylesheet" href="css/fonts.css">
<link rel="stylesheet" href="assets/lucide/lucide.css">
```

Add to `<body>` to verify:
```html
<p style="font-family: 'Plus Jakarta Sans'">Plus Jakarta Sans test</p>
<p style="font-family: 'JetBrains Mono'">JetBrains Mono test</p>
<p><i class="icon-check"></i> <i class="icon-clock"></i> <i class="icon-sun"></i> Lucide icons test</p>
```

- [ ] **Step 7: Reload extension and verify fonts + icons render**

- [ ] **Step 8: Commit**

```bash
git add assets/ css/fonts.css sidepanel.html
git commit -m "feat: bundle fonts (Plus Jakarta Sans, JetBrains Mono) and Lucide icon font locally"
```

---

## Task 3: Store Module (Event Bus + State)

**Goal:** `store.js` — in-memory state with event emitter. Foundation for all other modules.

**Files:**
- Create: `js/store.js`

- [ ] **Step 1: Create js/store.js**

```js
// store.js — Single source of truth + event emitter
// All modules read from `state` and mutate via exported functions.
// After mutation, the mutator calls emit() so subscribers re-render/persist.

const listeners = {};

export const EVENTS = {
  TASKS_CHANGED: 'tasks-changed',
  CATEGORIES_CHANGED: 'categories-changed',
  TIMER_UPDATED: 'timer-updated',
  SETTINGS_CHANGED: 'settings-changed',
};

export const SCHEMA_VERSION = 1;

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
```

- [ ] **Step 2: Verify module loads**

Add `<script type="module">` to sidepanel.html temporarily:
```html
<script type="module">
  import { state, emit, on } from './js/store.js';
  console.log('Store loaded, state:', state);
  on('tasks-changed', () => console.log('tasks changed event'));
  emit('tasks-changed');
</script>
```

Reload extension, open DevTools on side panel, verify console output.

- [ ] **Step 3: Remove test script, commit**

```bash
git add js/store.js
git commit -m "feat: add store module with in-memory state and event emitter"
```

---

## Task 4: Storage Module (chrome.storage with Split Keys)

**Goal:** `storage.js` — load/save with sync-first, local fallback, multi-key split, debounce, schema migration.

**Files:**
- Create: `js/storage.js`

- [ ] **Step 1: Create js/storage.js**

```js
// storage.js — chrome.storage read/write with sync/local fallback
// Keys: tf_settings, tf_timer, tf_categories, tf_tasks (+ tf_tasks_N chunks)
// Subscribes to store events for auto-persist via debounce.

import { state, on, hydrate, EVENTS, SCHEMA_VERSION } from './store.js';

const KEYS = {
  SETTINGS: 'tf_settings',
  TIMER: 'tf_timer',
  CATEGORIES: 'tf_categories',
  TASKS: 'tf_tasks',
  STORAGE_MODE: 'tf_storage_mode',
};

const MAX_ITEM_BYTES = 7168; // 7KB safe limit (under 8192 QUOTA_BYTES_PER_ITEM)
const DEBOUNCE_MS = 500;

let storageArea = chrome.storage.sync; // default
let debounceTimers = {};
let writingKeys = new Set(); // guard against onChanged echo

// --- Public API ---

export async function load() {
  // Determine storage area — check sync first, then local as fallback
  const syncMode = await chrome.storage.sync.get(KEYS.STORAGE_MODE);
  if (syncMode[KEYS.STORAGE_MODE] === 'local') {
    storageArea = chrome.storage.local;
  } else {
    // sync might have been cleared (e.g. sign-out); check local too
    const localMode = await chrome.storage.local.get(KEYS.STORAGE_MODE);
    if (localMode[KEYS.STORAGE_MODE] === 'local') {
      storageArea = chrome.storage.local;
    }
  }

  // Load all keys
  const keys = [KEYS.SETTINGS, KEYS.TIMER, KEYS.CATEGORIES, KEYS.TASKS];
  const raw = await storageArea.get(keys);

  // Check for chunked tasks
  let tasks = raw[KEYS.TASKS] || [];
  if (!Array.isArray(tasks) && tasks === '__chunked__') {
    tasks = await loadChunkedTasks();
  }

  const data = {
    settings: raw[KEYS.SETTINGS] || undefined,
    globalTimer: raw[KEYS.TIMER] || undefined,
    categories: raw[KEYS.CATEGORIES] || undefined,
    tasks: tasks,
  };

  // Run migrations if needed
  if (data.settings && data.settings.schemaVersion < SCHEMA_VERSION) {
    migrate(data, data.settings.schemaVersion);
  }

  hydrate(data);
}

export function subscribe() {
  on(EVENTS.TASKS_CHANGED, () => debouncedSave(KEYS.TASKS, () => state.tasks));
  on(EVENTS.CATEGORIES_CHANGED, () => debouncedSave(KEYS.CATEGORIES, () => state.categories));
  on(EVENTS.TIMER_UPDATED, () => debouncedSave(KEYS.TIMER, () => state.globalTimer));
  on(EVENTS.SETTINGS_CHANGED, () => debouncedSave(KEYS.SETTINGS, () => state.settings));

  // Listen for external changes (background.js, other windows)
  chrome.storage.onChanged.addListener((changes, area) => {
    for (const key of Object.keys(changes)) {
      if (writingKeys.has(key)) continue; // ignore our own writes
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

// --- Internal ---

function debouncedSave(key, getter) {
  clearTimeout(debounceTimers[key]);
  debounceTimers[key] = setTimeout(() => save(key, getter()), DEBOUNCE_MS);
}

async function save(key, data) {
  writingKeys.add(key);
  try {
    if (key === KEYS.TASKS) {
      await saveTasks(data);
    } else {
      await storageArea.set({ [key]: data });
    }
  } catch (err) {
    if (err.message?.includes('QUOTA')) {
      await fallbackToLocal();
      await save(key, data); // retry with local
    } else {
      console.error(`storage.save(${key}) failed:`, err);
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
    // Clean up old chunks if they exist
    await cleanupChunks();
  } else {
    // Chunk tasks
    const chunkSize = 100; // tasks per chunk (matches spec)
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
  // Copy all data to local
  const allData = await chrome.storage.sync.get(null);
  await chrome.storage.local.set(allData);
  // Mark mode in both areas
  await chrome.storage.sync.set({ [KEYS.STORAGE_MODE]: 'local' });
  await chrome.storage.local.set({ [KEYS.STORAGE_MODE]: 'local' });
  storageArea = chrome.storage.local;
}

function migrate(data, fromVersion) {
  // Future: sequential migrations
  // if (fromVersion < 2) migrate_1_to_2(data);
  // if (fromVersion < 3) migrate_2_to_3(data);
  data.settings.schemaVersion = SCHEMA_VERSION;
}
```

- [ ] **Step 2: Verify load/save cycle**

Temporary test in sidepanel.html:
```html
<script type="module">
  import { state } from './js/store.js';
  import { load, subscribe } from './js/storage.js';
  await load();
  subscribe();
  console.log('Loaded state:', JSON.parse(JSON.stringify(state)));
</script>
```

Reload extension. Check DevTools console for loaded state (should be defaults on first load). Inspect `chrome.storage.sync` via DevTools Application tab.

- [ ] **Step 3: Remove test script, commit**

```bash
git add js/storage.js
git commit -m "feat: add storage module with sync/local fallback, debounce, and chunking"
```

---

## Task 5: Tasks Module (CRUD Logic)

**Goal:** `tasks.js` — pure business logic for task, category, and subtask CRUD. Mutates store, emits events.

**Files:**
- Create: `js/tasks.js`

- [ ] **Step 1: Create js/tasks.js**

```js
// tasks.js — Task, category, and subtask CRUD
// Mutates store.state directly, emits events for UI/storage subscribers.

import { state, emit, generateId, EVENTS } from './store.js';

// --- Tasks ---

export function addTask({ title, categoryId = null, priority = 'medium' }) {
  const task = {
    id: generateId('task'),
    title: title.trim(),
    description: '',
    priority,
    categoryId,
    completed: false,
    order: getMaxOrder(categoryId) + 1,
    createdAt: Date.now(),
    completedAt: null,
    timer: null,
    dueDate: null,
    subtasks: [],
  };
  state.tasks.push(task);
  emit(EVENTS.TASKS_CHANGED);
  return task;
}

export function updateTask(id, updates) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return null;
  Object.assign(task, updates);
  if (updates.completed === true && !task.completedAt) {
    task.completedAt = Date.now();
  }
  if (updates.completed === false) {
    task.completedAt = null;
  }
  emit(EVENTS.TASKS_CHANGED);
  return task;
}

export function deleteTask(id) {
  const idx = state.tasks.findIndex(t => t.id === id);
  if (idx === -1) return false;
  state.tasks.splice(idx, 1);
  emit(EVENTS.TASKS_CHANGED);
  return true;
}

export function toggleTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return null;
  task.completed = !task.completed;
  task.completedAt = task.completed ? Date.now() : null;
  emit(EVENTS.TASKS_CHANGED);
  return task;
}

export function reorderTasks(categoryId, orderedIds) {
  const tasksInCategory = state.tasks.filter(t => t.categoryId === categoryId);
  for (const task of tasksInCategory) {
    const newOrder = orderedIds.indexOf(task.id);
    if (newOrder !== -1) task.order = newOrder;
  }
  emit(EVENTS.TASKS_CHANGED);
}

export function moveTask(taskId, newCategoryId, newOrder) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  const oldCategoryId = task.categoryId;
  task.categoryId = newCategoryId;
  task.order = newOrder;
  // Reindex old category
  reindexCategory(oldCategoryId);
  // Reindex new category (insert at newOrder)
  reindexCategory(newCategoryId);
  emit(EVENTS.TASKS_CHANGED);
}

export function getTasksByCategory(categoryId) {
  return state.tasks
    .filter(t => categoryId === 'all' ? true : t.categoryId === categoryId)
    .sort((a, b) => {
      // Incomplete first, then by order
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return a.order - b.order;
    });
}

export function getTaskCountByCategory(categoryId) {
  if (categoryId === 'all') return state.tasks.filter(t => !t.completed).length;
  return state.tasks.filter(t => t.categoryId === categoryId && !t.completed).length;
}

// --- Categories ---

export function addCategory(name) {
  const category = {
    id: generateId('cat'),
    name: name.trim(),
    color: '#EA580C', // default accent color
    order: state.categories.length,
  };
  state.categories.push(category);
  emit(EVENTS.CATEGORIES_CHANGED);
  return category;
}

export function updateCategory(id, updates) {
  const cat = state.categories.find(c => c.id === id);
  if (!cat) return null;
  Object.assign(cat, updates);
  emit(EVENTS.CATEGORIES_CHANGED);
  return cat;
}

export function deleteCategory(id) {
  const idx = state.categories.findIndex(c => c.id === id);
  if (idx === -1) return false;
  state.categories.splice(idx, 1);
  // Move orphaned tasks to uncategorized
  for (const task of state.tasks) {
    if (task.categoryId === id) task.categoryId = null;
  }
  emit(EVENTS.CATEGORIES_CHANGED);
  emit(EVENTS.TASKS_CHANGED);
  return true;
}

// --- Subtasks ---

export function addSubtask(taskId, title) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return null;
  const subtask = {
    id: generateId('sub'),
    title: title.trim(),
    completed: false,
    order: task.subtasks.length,
  };
  task.subtasks.push(subtask);
  emit(EVENTS.TASKS_CHANGED);
  return subtask;
}

export function toggleSubtask(taskId, subtaskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  const sub = task.subtasks.find(s => s.id === subtaskId);
  if (!sub) return;
  sub.completed = !sub.completed;
  emit(EVENTS.TASKS_CHANGED);
}

export function updateSubtask(taskId, subtaskId, updates) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  const sub = task.subtasks.find(s => s.id === subtaskId);
  if (!sub) return;
  Object.assign(sub, updates);
  emit(EVENTS.TASKS_CHANGED);
}

export function deleteSubtask(taskId, subtaskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  task.subtasks = task.subtasks.filter(s => s.id !== subtaskId);
  emit(EVENTS.TASKS_CHANGED);
}

// --- Queries ---

export function isOverdue(task) {
  return task.dueDate !== null && task.dueDate < Date.now() && !task.completed;
}

export function getCompletedSubtaskCount(task) {
  return task.subtasks.filter(s => s.completed).length;
}

// Category color presets for the color picker
export const CATEGORY_COLORS = [
  '#EA580C', // orange (accent)
  '#DC2626', // red
  '#B45309', // amber
  '#047857', // emerald
  '#2563EB', // blue
  '#7C3AED', // violet
];

// --- Helpers ---

function getMaxOrder(categoryId) {
  const tasksInCat = state.tasks.filter(t => t.categoryId === categoryId);
  if (tasksInCat.length === 0) return -1;
  return Math.max(...tasksInCat.map(t => t.order));
}

function reindexCategory(categoryId) {
  const tasks = state.tasks
    .filter(t => t.categoryId === categoryId)
    .sort((a, b) => a.order - b.order);
  tasks.forEach((t, i) => { t.order = i; });
}
```

- [ ] **Step 2: Smoke-test in console**

Temporary test in sidepanel.html:
```html
<script type="module">
  import { state } from './js/store.js';
  import { load, subscribe } from './js/storage.js';
  import { addTask, addCategory, addSubtask, toggleTask } from './js/tasks.js';
  await load();
  subscribe();
  const cat = addCategory('Work');
  const task = addTask({ title: 'Test task', categoryId: cat.id, priority: 'high' });
  addSubtask(task.id, 'Step 1');
  toggleTask(task.id);
  console.log('State after CRUD:', JSON.parse(JSON.stringify(state)));
</script>
```

Reload, check console. Verify task was created, subtask added, task toggled complete. Check `chrome.storage.sync` in Application tab — data should be persisted after 500ms debounce.

- [ ] **Step 3: Remove test script, commit**

```bash
git add js/tasks.js
git commit -m "feat: add tasks module with task/category/subtask CRUD"
```

---

## Task 6: Timer Module

**Goal:** `timer.js` — global and per-task timer logic. Communicates with background.js for alarms.

**Files:**
- Create: `js/timer.js`
- Modify: `background.js` (add alarm handling)

- [ ] **Step 1: Create js/timer.js**

```js
// timer.js — Global session timer + per-task countdown timers
// Sends messages to background.js for chrome.alarms management.
// Updates store and emits events for UI.
//
// PLATFORM NOTE: chrome.alarms has a ~30s minimum delay in production.
// For timers < 30s remaining (e.g. after resume), the setInterval tick
// loop serves as the primary expiry detector. Alarms are a backup for
// when the panel is closed.

import { state, emit, EVENTS } from './store.js';

let tickInterval = null;
let onTickCallback = null;

// --- Public API ---

export function initTimers(onTick) {
  onTickCallback = onTick;
  // Start tick loop if any timer is running
  if (isGlobalRunning() || getRunningTaskTimer()) {
    startTicking();
  }
  // Listen for alarm-fired messages from background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'alarm-fired') {
      handleAlarmFired(msg.name);
    }
  });
}

// --- Global Timer ---

export function startGlobalTimer(durationMs) {
  const endTime = Date.now() + durationMs;
  state.globalTimer.endTime = endTime;
  state.globalTimer.duration = durationMs;
  state.globalTimer.paused = false;
  state.globalTimer.pausedRemaining = null;
  sendAlarm('set-alarm', 'session-timer', endTime);
  emit(EVENTS.TIMER_UPDATED);
  startTicking();
}

export function pauseGlobalTimer() {
  if (!state.globalTimer.endTime || state.globalTimer.paused) return;
  const remaining = state.globalTimer.endTime - Date.now();
  state.globalTimer.pausedRemaining = Math.max(0, remaining);
  state.globalTimer.paused = true;
  state.globalTimer.endTime = null;
  sendAlarm('clear-alarm', 'session-timer');
  emit(EVENTS.TIMER_UPDATED);
  maybeStopTicking();
}

export function resumeGlobalTimer() {
  if (!state.globalTimer.paused || !state.globalTimer.pausedRemaining) return;
  const endTime = Date.now() + state.globalTimer.pausedRemaining;
  state.globalTimer.endTime = endTime;
  state.globalTimer.paused = false;
  state.globalTimer.pausedRemaining = null;
  sendAlarm('set-alarm', 'session-timer', endTime);
  emit(EVENTS.TIMER_UPDATED);
  startTicking();
}

export function resetGlobalTimer() {
  state.globalTimer.endTime = null;
  state.globalTimer.duration = null;
  state.globalTimer.paused = false;
  state.globalTimer.pausedRemaining = null;
  sendAlarm('clear-alarm', 'session-timer');
  emit(EVENTS.TIMER_UPDATED);
  maybeStopTicking();
}

export function isGlobalRunning() {
  return state.globalTimer.endTime !== null && !state.globalTimer.paused;
}

export function getGlobalRemaining() {
  if (state.globalTimer.paused) return state.globalTimer.pausedRemaining || 0;
  if (!state.globalTimer.endTime) return 0;
  return Math.max(0, state.globalTimer.endTime - Date.now());
}

export function getGlobalProgress() {
  if (!state.globalTimer.duration) return 0;
  const elapsed = state.globalTimer.duration - getGlobalRemaining();
  return Math.min(1, elapsed / state.globalTimer.duration);
}

// --- Per-Task Timer ---

export function startTaskTimer(taskId, durationMs) {
  // Pause any currently running task timer
  const running = getRunningTaskTimer();
  if (running && running.id !== taskId) {
    pauseTaskTimer(running.id);
  }

  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;

  const endTime = Date.now() + durationMs;
  task.timer = {
    duration: durationMs,
    endTime,
    paused: false,
    pausedRemaining: null,
  };
  sendAlarm('set-alarm', `task-${taskId}`, endTime);
  emit(EVENTS.TASKS_CHANGED);
  startTicking();
}

export function pauseTaskTimer(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task?.timer || task.timer.paused) return;
  const remaining = Math.max(0, task.timer.endTime - Date.now());
  task.timer.pausedRemaining = remaining;
  task.timer.paused = true;
  task.timer.endTime = null;
  sendAlarm('clear-alarm', `task-${taskId}`);
  emit(EVENTS.TASKS_CHANGED);
  maybeStopTicking();
}

export function resumeTaskTimer(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task?.timer || !task.timer.paused) return;

  // Pause any other running timer first
  const running = getRunningTaskTimer();
  if (running && running.id !== taskId) {
    pauseTaskTimer(running.id);
  }

  const endTime = Date.now() + task.timer.pausedRemaining;
  task.timer.endTime = endTime;
  task.timer.paused = false;
  task.timer.pausedRemaining = null;
  sendAlarm('set-alarm', `task-${taskId}`, endTime);
  emit(EVENTS.TASKS_CHANGED);
  startTicking();
}

export function getRunningTaskTimer() {
  return state.tasks.find(t => t.timer?.endTime && !t.timer.paused) || null;
}

export function getTaskRemaining(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task?.timer) return 0;
  if (task.timer.paused) return task.timer.pausedRemaining || 0;
  if (!task.timer.endTime) return 0;
  return Math.max(0, task.timer.endTime - Date.now());
}

// --- Internals ---

function startTicking() {
  if (tickInterval) return;
  tickInterval = setInterval(() => {
    if (onTickCallback) onTickCallback();
    // Check if global timer expired (in case alarm message was missed)
    if (isGlobalRunning() && getGlobalRemaining() <= 0) {
      handleAlarmFired('session-timer');
    }
    // Check task timers
    const running = getRunningTaskTimer();
    if (running && getTaskRemaining(running.id) <= 0) {
      handleAlarmFired(`task-${running.id}`);
    }
  }, 1000);
}

function maybeStopTicking() {
  if (!isGlobalRunning() && !getRunningTaskTimer()) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
}

function handleAlarmFired(name) {
  if (name === 'session-timer') {
    resetGlobalTimer();
    // UI will handle visual notification via event
  } else if (name.startsWith('task-')) {
    const taskId = name.replace('task-', '');
    const task = state.tasks.find(t => t.id === taskId);
    if (task?.timer) {
      task.timer.endTime = null;
      task.timer.paused = false;
      task.timer.pausedRemaining = null;
      // Keep duration so user can restart
      emit(EVENTS.TASKS_CHANGED);
    }
  }
  maybeStopTicking();
}

function sendAlarm(type, name, when) {
  try {
    chrome.runtime.sendMessage({ type, name, when });
  } catch (e) {
    // Service worker may not be ready
    console.warn('Failed to send alarm message:', e);
  }
}
```

- [ ] **Step 2: Update background.js with alarm and notification handling**

```js
// Service worker: panel behavior, alarm management, notifications

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

// Handle messages from side panel
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'set-alarm') {
    chrome.alarms.create(msg.name, { when: msg.when });
  } else if (msg.type === 'clear-alarm') {
    chrome.alarms.clear(msg.name);
  }
});

// Handle alarm fires
chrome.alarms.onAlarm.addListener(async (alarm) => {
  // Notify the panel (may fail if closed)
  try {
    await chrome.runtime.sendMessage({ type: 'alarm-fired', name: alarm.name });
  } catch (e) {
    // Panel is closed — handle notification here
  }

  // Determine correct storage area first
  const syncMode = await chrome.storage.sync.get('tf_storage_mode');
  let area = chrome.storage.sync;
  if (syncMode.tf_storage_mode === 'local') {
    area = chrome.storage.local;
  } else {
    const localMode = await chrome.storage.local.get('tf_storage_mode');
    if (localMode.tf_storage_mode === 'local') area = chrome.storage.local;
  }

  // Read settings from the correct area
  const settingsResult = await area.get('tf_settings');
  const settings = settingsResult.tf_settings;

  if (!settings?.notificationsEnabled) return;

  let title, message;
  if (alarm.name === 'session-timer') {
    // Read timer to get duration
    const timerResult = await area.get('tf_timer');
    const timer = timerResult.tf_timer;
    const durationMin = timer?.duration ? Math.round(timer.duration / 60000) : '?';
    title = 'Session Complete';
    message = `You worked for ${durationMin} minutes.`;
  } else if (alarm.name.startsWith('task-')) {
    const taskId = alarm.name.replace('task-', '');
    const tasksResult = await area.get('tf_tasks');
    let tasks = tasksResult.tf_tasks || [];
    // Handle chunked tasks
    if (tasks === '__chunked__') {
      const countResult = await area.get('tf_tasks_count');
      const count = countResult.tf_tasks_count || 0;
      tasks = [];
      for (let i = 0; i < count; i++) {
        const chunkResult = await area.get(`tf_tasks_${i}`);
        tasks.push(...(chunkResult[`tf_tasks_${i}`] || []));
      }
    }
    const task = tasks.find(t => t.id === taskId);
    title = "Time's Up";
    message = task ? `Time's up for: ${task.title}` : 'Task timer complete.';
  } else {
    return;
  }

  const notifId = `taskflow-${alarm.name}-${Date.now()}`;
  chrome.notifications.create(notifId, {
    type: 'basic',
    iconUrl: 'icons/icon-128.png',
    title,
    message,
  });
});

// Open side panel when notification clicked
chrome.notifications.onClicked.addListener(async (notifId) => {
  if (!notifId.startsWith('taskflow-')) return;
  try {
    const window = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: window.id });
  } catch (e) {
    console.warn('Could not open side panel from notification click:', e);
  }
  chrome.notifications.clear(notifId);
});
```

- [ ] **Step 3: Commit**

```bash
git add js/timer.js background.js
git commit -m "feat: add timer module and background service worker alarm/notification handling"
```

---

## Task 7: Notifications Module

**Goal:** `notifications.js` — panel-side notification helpers.

**Files:**
- Create: `js/notifications.js`

- [ ] **Step 1: Create js/notifications.js**

```js
// notifications.js — Panel-side notification helpers
// Background.js handles actual chrome.notifications.create calls.
// This module handles permission requests and state checks.

import { state } from './store.js';

export function isEnabled() {
  return state.settings.notificationsEnabled;
}

export async function requestPermission() {
  // Chrome extensions with "notifications" permission don't need
  // Notification.requestPermission() — they already have it.
  // This is a no-op but kept for API completeness.
  return true;
}

export function formatDuration(ms) {
  const totalMinutes = Math.round(ms / 60000);
  if (totalMinutes < 60) return `${totalMinutes} minutes`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) return `${hours} hour${hours > 1 ? 's' : ''}`;
  return `${hours}h ${minutes}m`;
}
```

- [ ] **Step 2: Commit**

```bash
git add js/notifications.js
git commit -m "feat: add notifications module with permission helpers"
```

---

## Task 8: Theme CSS + Component Styles

**Goal:** Complete CSS matching the approved mockup design.

**Files:**
- Create: `css/theme.css`
- Create: `css/styles.css`

- [ ] **Step 1: Create css/theme.css**

All CSS custom properties from the spec: light palette (`:root`), dark palette (`[data-theme="dark"]`), system detection (`@media prefers-color-scheme`). Refer to the spec section "Theming" for exact hex values.

Key variables to define:
```
--bg, --surface, --surface-raised, --text, --text-secondary, --text-tertiary,
--border, --border-subtle, --accent, --accent-text, --accent-bg, --accent-border, --accent-solid,
--high, --high-bg, --high-border, --med, --med-bg, --med-border, --low, --low-bg, --low-border,
--warn, --warn-bg, --shadow-sm, --shadow-card, --shadow-card-hover,
--check-border, --check-fill, --done-text, --hover, --input-bg, --noise
```

- [ ] **Step 2: Create css/styles.css**

Port the component styles from the approved `mockup.html`. This includes: header, timer section, category tabs, task cards, expanded task, subtasks, add bar, priority tags, timer badges, meta badges, drag handles, checkboxes, settings popover, context menu, and all interactive states.

The mockup HTML is the source of truth for visual appearance. Convert its `<style>` block into `styles.css`, replacing hardcoded theme values with CSS variables.

**SVG noise texture**: Define `--noise` as an inline SVG data URI in `theme.css`. Apply it via `::before` pseudo-elements on `.header`, `.timer-section`, `.tasks`, and `.add-bar`:
```css
.header::before, .timer-section::before, .tasks::before, .add-bar::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: var(--noise);
  background-size: 128px;
  pointer-events: none;
  border-radius: inherit;
}
```
These elements need `position: relative` and their children need `position: relative; z-index: 1` to sit above the noise layer.

**Settings popover styles**: `.settings-popover` with absolute positioning, surface bg, border, shadow, z-index 100. `.setting-row` with flex layout for label + control pairs.

**Context menu styles**: `.context-menu` with position fixed, surface bg, border, shadow, z-index 200. `.context-menu-item` with hover state.

**Drop indicator**: `.drop-indicator` — 2px height, accent color bg, absolute positioning.

- [ ] **Step 3: Verify styles load**

Update sidepanel.html `<head>`:
```html
<link rel="stylesheet" href="css/fonts.css">
<link rel="stylesheet" href="assets/lucide/lucide.css">
<link rel="stylesheet" href="css/theme.css">
<link rel="stylesheet" href="css/styles.css">
```

- [ ] **Step 4: Commit**

```bash
git add css/theme.css css/styles.css sidepanel.html
git commit -m "feat: add theme variables and component styles matching approved mockup"
```

---

## Task 9: Side Panel HTML Structure

**Goal:** Complete `sidepanel.html` with all DOM structure. No JS behavior yet — just the static HTML matching the mockup layout.

**Files:**
- Modify: `sidepanel.html`

- [ ] **Step 1: Write the full HTML structure**

Sections (top to bottom):
1. **Header**: `.header` with logo, app name, time chip, theme toggle button
2. **Timer section**: `.timer-section` with display, progress bar, controls, presets
3. **Category tabs**: `.tabs` with All tab, category tabs (rendered by JS), add button
4. **Task list**: `.tasks` container (content rendered by JS)
5. **Add bar**: `.add-bar` with input, category button, priority button, submit

All Lucide icons use `<i class="icon-{name}"></i>`.

The task list and category tabs are empty containers — `ui.js` will populate them dynamically.

- [ ] **Step 2: Load module entry point**

Add before `</body>`:
```html
<script type="module" src="js/app.js"></script>
```

- [ ] **Step 3: Commit**

```bash
git add sidepanel.html
git commit -m "feat: add side panel HTML structure with all UI sections"
```

---

## Task 10: UI Module — Core Rendering

**Goal:** `ui.js` — DOM rendering, event listeners, targeted re-renders. This is the largest module. Break into focused functions.

**Dependencies:** Tasks 3 (store), 4 (storage), 5 (tasks), 6 (timer), 7 (notifications), 8 (CSS), 9 (HTML)

**Files:**
- Create: `js/ui.js`

- [ ] **Step 1: Create js/ui.js with rendering functions**

Key exports:
```js
export function initUI()           // bind all DOM event listeners, subscribe to store events
export function renderCategories() // render category tabs from state
export function renderTasks()      // render task list from state (grouped or flat)
export function renderTimer()      // update timer display + progress bar
export function updateClock()      // update current time in header
```

Key internal functions:
```js
function renderTaskCard(task)      // returns DOM element for a task card
function renderExpandedTask(task)  // returns DOM for expanded view
function renderSubtasks(task)      // returns subtask checklist DOM
function showCategoryInput()       // inline text input for new category
function showContextMenu(e, catId) // custom right-click menu for category
function showSettingsPopover()     // settings popover on long-press
function handleThemeToggle()       // cycle system → light → dark → system
```

Event subscriptions:
- `TASKS_CHANGED` → `renderTasks()`
- `CATEGORIES_CHANGED` → `renderCategories()`, `renderTasks()`
- `TIMER_UPDATED` → `renderTimer()`
- `SETTINGS_CHANGED` → apply theme

DOM event listeners:
- Add bar: submit on Enter/click, category dropdown, priority dropdown
- Task cards: checkbox click, expand toggle, double-click title
- Expanded: description edit, date picker, timer controls, subtask interactions, delete with confirmation
- Category tabs: click to filter, right-click for context menu, "+" for new
- Timer section: play/pause/reset, preset clicks, shift+click for custom input
- Theme button: click to cycle, long-press (500ms) for settings popover

- [ ] **Step 2: Implement timer display and clock**

`renderTimer()`:
- Format remaining time as `HH:MM:SS` using `getGlobalRemaining()`
- Set progress bar width: `${getGlobalProgress() * 100}%`
- Add `.danger` class to timer display and progress fill when remaining < 300000ms (5 min)
- Swap Play/Pause button text and icon based on `isGlobalRunning()` and `state.globalTimer.paused`

`updateClock()`:
- `new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date())`
- Set `.time-chip` textContent

- [ ] **Step 3: Implement "All" view category grouping**

`renderTasks()` must handle two modes:
- **"All" view**: group tasks by category. For each category, render a `.group` with `.group-label` header, then task cards. Uncategorized tasks get their own group at the end. Completed tasks sort to bottom within each group at 35% opacity.
- **Category view**: flat list of tasks for that category only.

- [ ] **Step 4: Implement custom timer input (Shift+click)**

When a preset button (25m, 45m, etc.) is clicked while Shift is held:
1. Hide the `.presets` row
2. Show an inline `<input type="number" min="1" max="480" placeholder="Minutes">` in its place
3. On Enter: call `startGlobalTimer(value * 60000)`, restore presets row
4. On Escape: cancel, restore presets row
5. Auto-focus the input

- [ ] **Step 5: Implement settings popover (long-press)**

Long-press detection on theme toggle button:
1. On `pointerdown`: start 500ms timeout
2. On `pointerup` before 500ms: normal click → cycle theme (system→light→dark→system)
3. On timeout (500ms reached): show settings popover

Popover HTML (appended dynamically):
```html
<div class="settings-popover">
  <div class="setting-row">
    <label>Theme</label>
    <select id="setting-theme">
      <option value="system">System</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  </div>
  <div class="setting-row">
    <label>Notifications</label>
    <input type="checkbox" id="setting-notifs">
  </div>
  <div class="setting-row">
    <label>Default view</label>
    <select id="setting-view">
      <option value="all">All</option>
      <!-- populated from categories -->
    </select>
  </div>
</div>
```

Dismiss: click outside or Escape. Changes update `state.settings` and emit `SETTINGS_CHANGED`.

CSS for `.settings-popover`: positioned absolute below the theme button, `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: 10px`, `padding: 12px`, `box-shadow: var(--shadow-card-hover)`, `z-index: 100`.

- [ ] **Step 6: Implement double-click inline rename**

On `dblclick` on `.card-title`:
1. Set `contentEditable = true` on the title element
2. Select all text: `window.getSelection().selectAllChildren(el)`
3. Focus the element
4. On `blur` or Enter: read `el.textContent.trim()`, call `updateTask(id, { title })`, set `contentEditable = false`
5. On Escape: revert to original text, set `contentEditable = false`

- [ ] **Step 7: Implement overdue badge rendering**

In `renderTaskCard()`, after rendering other meta badges, check `isOverdue(task)`:
```js
if (isOverdue(task)) {
  // Append: <span class="meta-tag overdue"><i class="icon-alert-circle"></i> Overdue</span>
}
```

- [ ] **Step 8: Commit**

```bash
git add js/ui.js
git commit -m "feat: add UI module with rendering, event listeners, and interactions"
```

---

## Task 11: Drag-and-Drop Module

**Goal:** `drag.js` — drag-and-drop reorder for tasks within and across categories.

**Files:**
- Create: `js/drag.js`

- [ ] **Step 1: Create js/drag.js**

```js
// drag.js — HTML5 Drag API for task reorder
// Handles dragstart, dragover, dragenter, dragleave, drop, dragend.
// Shows a 2px accent-colored drop indicator line between cards.

import { moveTask, reorderTasks } from './tasks.js';
import { state } from './store.js';

export function initDragAndDrop(container) {
  // Called by ui.js after rendering tasks.
  // Attaches drag listeners to all .card elements with .grip handles.
  // Creates a drop indicator element.
}
```

Key behavior:
- `dragstart`: store task ID in `dataTransfer`, add dragging class
- `dragover`/`dragenter`: determine drop position (before/after card), show 2px indicator line
- `drop`: call `moveTask()` or `reorderTasks()` depending on whether category changed
- `dragend`: clean up classes and indicator

- [ ] **Step 2: Commit**

```bash
git add js/drag.js
git commit -m "feat: add drag-and-drop module for task reordering"
```

---

## Task 12: App Entry Point

**Goal:** `app.js` — wires everything together. Load → hydrate → init.

**Files:**
- Create: `js/app.js`

- [ ] **Step 1: Create js/app.js**

```js
// app.js — Entry point
// 1. Load storage → hydrate store
// 2. Subscribe storage to store events
// 3. Initialize UI (renders everything)
// 4. Initialize timers
// 5. Start clock

import { load, subscribe } from './storage.js';
import { initUI, renderCategories, renderTasks, renderTimer, updateClock } from './ui.js';
import { initTimers } from './timer.js';

async function init() {
  // 1. Load persisted data into store
  await load();

  // 2. Subscribe storage to auto-persist on changes
  subscribe();

  // 3. Initialize UI — renders all sections, binds event listeners
  initUI();
  renderCategories();
  renderTasks();
  renderTimer();
  updateClock();

  // 4. Initialize timer tick loop (updates display every second)
  initTimers(() => {
    renderTimer();
    // Re-render task timer badges
    renderTasks();
  });

  // 5. Start clock (updates every second)
  setInterval(updateClock, 1000);
}

init().catch(err => console.error('TaskFlow init failed:', err));
```

- [ ] **Step 2: Reload extension and verify full UI renders**

- [ ] **Step 3: Commit**

```bash
git add js/app.js
git commit -m "feat: add app entry point wiring storage, UI, and timers"
```

---

## Task 13: End-to-End Testing and Polish

**Goal:** Test all CRUD operations, timer flows, drag-and-drop, theming, and persistence.

- [ ] **Step 1: Manual test checklist**

Test each of these in the loaded extension:
- [ ] Add a task via add bar (Enter key)
- [ ] Add a task with category and priority set
- [ ] Expand a task, edit description, set due date
- [ ] Add subtasks, toggle them, delete one
- [ ] Toggle task complete/incomplete
- [ ] Delete a task with confirmation
- [ ] Create a category via "+" button
- [ ] Right-click category → rename, change color, delete
- [ ] Drag a task to reorder within category
- [ ] Drag a task to a different category
- [ ] Start global timer (25m preset), verify countdown
- [ ] Pause/resume global timer
- [ ] Reset global timer
- [ ] Start a per-task timer, verify badge updates
- [ ] Start another task timer, verify first one pauses
- [ ] Theme toggle: system → light → dark → system
- [ ] Long-press theme button → settings popover opens
- [ ] Toggle notifications off in settings, verify setting persists
- [ ] Shift+click a timer preset → custom input appears, type 10, Enter → timer starts
- [ ] Set a past due date on a task → overdue badge appears
- [ ] Double-click task title → inline edit, type new name, Enter → saves
- [ ] Close side panel, reopen — verify all data persists
- [ ] Close side panel, let a timer alarm fire — verify notification
- [ ] Click notification — verify side panel opens

- [ ] **Step 2: Fix any issues found**

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "feat: TaskFlow v1.0.0 — complete Chrome side panel task manager"
```

---

## Implementation Phases Summary

| Phase | Tasks | What's Deliverable |
|---|---|---|
| **Phase 1: Foundation** | Tasks 1-4 | Loadable extension, fonts/icons, store, storage |
| **Phase 2: Logic** | Tasks 5-7 | CRUD, timers, notifications (no UI yet) |
| **Phase 3: UI** | Tasks 8-12 | CSS, HTML, rendering, drag-drop, app wiring |
| **Phase 4: Integration** | Task 13 | End-to-end testing and polish |
