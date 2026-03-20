# TaskFlow — Chrome Side Panel Task Manager

## Overview

A Chrome extension that provides a pinned side panel with a task checklist, countdown timers, and live current time display. Designed to keep you focused and aware of time while working.

Requires Chrome 114+ (Side Panel API).

## Architecture

### Approach: Vanilla JS + Single HTML Side Panel

- No build step
- ES modules via `<script type="module">` (all scripts loaded from local extension files, not CDN)
- CSS custom properties for theming
- `chrome.storage` API for persistence
- Manifest V3
- Fonts (Plus Jakarta Sans, JetBrains Mono) and icons (Lucide) bundled locally in `assets/` for offline use

### Manifest V3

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

No `host_permissions` needed — extension only uses Chrome APIs.

### Side Panel Opening

`background.js` sets `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` on install. Clicking the toolbar icon opens the side panel.

### File Structure

```
to-do/
├── manifest.json
├── sidepanel.html
├── background.js              # Service worker: alarms, notifications, panel behavior
├── css/
│   ├── theme.css              # CSS custom properties (light/dark)
│   └── styles.css             # All component styles
├── js/
│   ├── app.js                 # Entry point, initializes modules, event bus
│   ├── store.js               # In-memory state + event emitter (single source of truth)
│   ├── storage.js             # chrome.storage sync/local with fallback
│   ├── tasks.js               # Task CRUD, category/subtask logic
│   ├── timer.js               # Global session timer + per-task countdowns
│   ├── ui.js                  # DOM rendering, drag-and-drop, theme toggle
│   └── notifications.js       # Browser notification handling
├── assets/
│   ├── fonts/                 # Bundled Plus Jakarta Sans + JetBrains Mono
│   └── lucide/                # Bundled Lucide icon font files
├── icons/
│   ├── icon-16.png
│   ├── icon-48.png
│   └── icon-128.png
└── docs/
```

## Module Communication

### Event Bus Pattern

`store.js` is the single source of truth. All modules communicate through it:

```
User action → ui.js calls tasks.js/timer.js → mutates store.js → store emits event → ui.js re-renders → storage.js persists
```

- `store.js` exports `state` (the in-memory data object) and `emit(event, data)` / `on(event, callback)`
- Events: `tasks-changed`, `categories-changed`, `timer-updated`, `settings-changed`, `subtasks-changed`
- `ui.js` subscribes to events and does targeted DOM updates (not full re-renders) for performance
- `storage.js` subscribes to all change events and debounce-saves to chrome.storage
- Timer updates (every second) only touch the timer display element, not the full task list

### Service Worker Communication

`background.js` ↔ side panel communicate via `chrome.runtime.sendMessage` / `chrome.runtime.onMessage`:

- Panel → Background: `{ type: "set-alarm", name, when }`, `{ type: "clear-alarm", name }`
- Background → Panel: `{ type: "alarm-fired", name }`
- When an alarm fires and the panel is closed, background.js reads `todoData` from storage to check `settings.notificationsEnabled` before creating a notification
- Notification click handler: `chrome.notifications.onClicked` calls `chrome.sidePanel.open({ windowId })` — requires the `windowId` from `chrome.windows.getCurrent()`

### notifications.js API

```js
export function requestPermission()     // calls Notification.requestPermission if needed
export function notifyTimerComplete(type, label)  // type: "session" | "task"
export function isEnabled()             // reads settings.notificationsEnabled
```

## Data Model

### Storage Key Strategy

Data is split across multiple keys to respect `chrome.storage.sync`'s 8KB per-item limit (`QUOTA_BYTES_PER_ITEM`):

- `tf_settings` — settings object (~100 bytes)
- `tf_timer` — globalTimer object (~100 bytes)
- `tf_categories` — categories array (~1KB typical)
- `tf_tasks` — tasks array (variable, most likely to hit quota)

If `tf_tasks` exceeds 8KB, storage.js splits into `tf_tasks_0`, `tf_tasks_1`, etc. (100 tasks per chunk). If total exceeds 102KB, falls back to `chrome.storage.local`.

Schema version field for future migrations:

```js
tf_settings: {
  schemaVersion: 1,
  theme: "system" | "light" | "dark",
  notificationsEnabled: true,
  defaultView: "all"
}

tf_timer: {
  endTime: null,           // absolute timestamp (ms) when timer expires
  duration: null,          // original duration in ms
  paused: false,
  pausedRemaining: null    // ms remaining when paused
}

tf_categories: [
  { id: "cat_abc123", name: "Work", color: "#EA580C", order: 0 }
]

tf_tasks: [
  {
    id: "task_xyz789",
    title: "Task name",
    description: "",
    priority: "high",        // "high" | "medium" | "low"
    categoryId: null,         // null = uncategorized
    completed: false,
    order: 0,
    createdAt: 1711000000000, // absolute timestamp
    completedAt: null,        // absolute timestamp
    timer: {                  // null if no time estimate
      duration: 2700000,      // ms
      endTime: null,          // absolute timestamp when running
      paused: false,
      pausedRemaining: null
    },
    dueDate: null,            // absolute timestamp (midnight of due day, UTC)
    subtasks: [
      { id: "sub_001", title: "Subtask", completed: false, order: 0 }
    ]
  }
]
```

### Key Decisions

- All timestamps are absolute (ms since epoch) for timer survival across panel close/reopen
- IDs: `crypto.randomUUID()` truncated to 8 chars with prefix (`task_`, `cat_`, `sub_`)
- `dueDate` stored as midnight UTC timestamp of the due day. Overdue = `dueDate < Date.now() && !completed`
- `order` fields use array-index-based reordering: on drag-drop, reindex all items in the affected category from 0..n

## UI Layout

Top-to-bottom, single scrollable view:

### Header Bar (fixed top)
- Logo + app name left-aligned
- Live current time (`HH:MM:SS`) in a chip, right-aligned
- Theme toggle button (sun/moon/auto icon)

### Global Session Timer
- Large countdown display (38px JetBrains Mono)
- Play/Pause/Reset buttons
- Quick-set buttons: 25m, 45m, 1h, 2h
- Custom duration: clicking a preset while holding Shift opens an inline number input replacing the presets row (type minutes, Enter to set)
- Progress bar fills left-to-right as time elapses (93% filled = 93% of time used)
- Timer text + progress bar turn red with pulse animation when < 5 minutes remain

### Category Tabs (horizontal scroll)
- "All" tab + per-category tabs with count badges
- "+" button creates new category: shows inline text input replacing the "+" button, Enter to confirm, Escape to cancel
- Right-click opens context menu: Rename, Change Color (6 preset swatches), Delete
- Deleting a category moves its tasks to uncategorized

### Task List (main content, scrollable)
- Grouped by category in "All" view, flat in specific category view
- Each task card shows: drag handle, round checkbox, title, priority tag, per-task timer badge, subtask count, expand chevron
- Completed tasks collapse to bottom of group at 35% opacity

### Expanded Task (inline, not modal)
- Editable description (click to focus textarea)
- Due date: native `<input type="date">`
- Timer: duration input (minutes) + start/pause button
- Subtask list with individual checkboxes, inline edit, delete button per subtask, "+ Add subtask" at bottom
- Delete task: red "Delete" button → inline confirmation ("Delete this task?" with Confirm/Cancel replacing the button)

### Add Task Bar (fixed bottom)
- Text input with placeholder "Add a task..."
- Folder icon button → dropdown of categories
- Flag icon button → dropdown of priority levels (High/Med/Low)
- Plus button to submit (or press Enter)

### Interactions
- HTML5 Drag API for reorder: `dragstart` sets `dataTransfer` with task ID, `dragover` on cards calls `preventDefault()`, `drop` reorders and updates `categoryId` if dropped in different group. Drop target shows a 2px accent-colored line between cards.
- Double-click task title → inline `contenteditable` edit, blur or Enter to save

### Settings
- Accessed via long-press on the theme toggle button (opens a small popover)
- Settings: theme (system/light/dark), notifications (on/off), default view (All or a category)
- Minimal — not a full settings page

## Timer System

### Global Session Timer
- `chrome.alarms` API: `chrome.alarms.create("session-timer", { when: endTime })` — one-shot alarm using absolute timestamp (no minimum interval issue)
- Service worker listens for `chrome.alarms.onAlarm`, checks alarm name
- Panel UI updates display every second via `setInterval` when open
- On panel reopen, reads timer state from storage and recalculates remaining time
- Pause: stores `pausedRemaining`, clears alarm via `chrome.alarms.clear("session-timer")`
- Resume: computes new `endTime = Date.now() + pausedRemaining`, creates new alarm

### Per-Task Timers
- Named alarms: `chrome.alarms.create("task-{id}", { when: endTime })`
- Only one task timer runs at a time — starting one pauses the previously running one
- Badge shows live countdown when running (accent bg, pulse animation), static duration when idle

### Notifications
- `background.js` reads `tf_settings` from storage on alarm fire, checks `notificationsEnabled`
- If enabled: `chrome.notifications.create({ type: "basic", title, message, iconUrl: "icons/icon-128.png" })`
- Session complete: "Session complete! You worked for {duration}."
- Task timer: "Time's up for: {task title}"
- `chrome.notifications.onClicked`: get current window via `chrome.windows.getCurrent()`, then `chrome.sidePanel.open({ windowId: window.id })`

### Current Time
- `setInterval` every second updates `HH:MM:SS` in header chip
- Uses `Intl.DateTimeFormat` with `hour`, `minute`, `second` options (respects system 12h/24h)

## Storage Strategy

### Writes
- Debounced: batch changes within 500ms before writing to chrome.storage
- `storage.js` exports `save(key, data)` which tries sync first
- On `QUOTA_BYTES_PER_ITEM` error: split data or fall back to local
- `storageMode` persisted in both sync and local to track active backend

### Reads
- Full load of all keys into memory on panel open
- All reads during session hit in-memory `store.js` state
- `chrome.storage.onChanged` listener keeps memory fresh (handles background.js timer state updates)

### Sync/Local Fallback
- Default: `chrome.storage.sync` (8KB per key, 102KB total, syncs across devices)
- If any key write fails with quota error: migrate all data to `chrome.storage.local`, set `storageMode: "local"`
- Future panel opens check `storageMode` to know where to read
- If user is not signed into Chrome, `chrome.storage.sync` behaves like local storage (no error)

### Data Integrity
- Validate structure on load — if missing or corrupt, initialize with defaults
- `schemaVersion` field enables future migrations

## Theming

### Implementation
- CSS custom properties in `theme.css`
- Three scopes: `:root` (light), `[data-theme="dark"]`, `@media (prefers-color-scheme: dark)` for system mode
- Toggle cycles: system → light → dark → system
- `data-theme` attribute set on `<html>` by `app.js`

### Light Palette (warm stone tones)
- Background: `#F5F5F4`, Surface: `#FFFFFF`, Text: `#1C1917`
- Secondary text: `#78716C`, Tertiary: `#A8A29E`
- Accent: `#EA580C` (orange-600), Accent bg: `#FFF7ED`, Accent border: `#FDBA74`
- Priority: High `#DC2626` on `#FEF2F2`, Medium `#B45309` on `#FFFBEB`, Low `#047857` on `#ECFDF5`
- Borders: `#E7E5E4`

### Dark Palette (warm black)
- Background: `#0C0A09`, Surface: `#1C1917`, Text: `#F5F5F4`
- Accent: `#FB923C`, Accent bg: `rgba(251,146,60,0.08)`, Accent border: `rgba(251,146,60,0.2)`
- Priority: High `#F87171`, Medium `#FBBF24`, Low `#34D399` — translucent tinted backgrounds
- Borders: `#292524`

### Typography
- UI: `'Plus Jakarta Sans', sans-serif` (bundled in `assets/fonts/`)
- Timers/monospace: `'JetBrains Mono', monospace` (bundled)
- Sizes: 13px base, 10px labels/tags, 38px timer, 13px task titles, 15px app name

### Icons
- Lucide icon font bundled in `assets/lucide/`
- Key icons: clock, calendar, trash-2, folder, flag, grip-vertical, chevron-right/down, check, plus, pause, rotate-ccw, list-checks, alert-circle, arrow-up/down, minus, sun, moon

### Polish
- Subtle SVG noise texture overlay on bg surfaces
- Warm-toned shadows (light), deep shadows (dark)
- Round checkboxes
- Priority tags with tinted borders
- Group labels with line separator
- Accent-tinted glow on card hover
- Focus ring: accent color + accent-bg shadow
- Completed tasks at 35% opacity, reveal on hover

## CRUD Operations

### Tasks
- **Create**: Add task bar, Enter for quick-add with defaults (no category, medium priority)
- **Read**: Task list with expand for full details
- **Update**: Double-click title for inline rename, expand for description/priority/category/timer/due date
- **Delete**: Red delete button in expanded view → inline confirmation (Confirm/Cancel replaces button)

### Categories
- **Create**: "+" button → inline text input in tab bar, Enter to confirm
- **Read**: Tab bar with count badges
- **Update**: Right-click → context menu with Rename, Change Color (6 preset swatches)
- **Delete**: Right-click → Delete option, moves tasks to uncategorized

### Subtasks
- **Create**: "+ Add subtask" link at bottom of subtask list in expanded view
- **Read**: Inline checklist in expanded view, count badge on card
- **Update**: Click checkbox to toggle, click text for inline edit
- **Delete**: X button per subtask (no confirmation needed for subtasks)

## Visual Reference

See `mockup.html` in project root for the approved visual design showing both light and dark themes.
