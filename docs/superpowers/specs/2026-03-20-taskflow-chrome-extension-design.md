# TaskFlow — Chrome Side Panel Task Manager

## Overview

A Chrome extension that provides a pinned side panel with a task checklist, countdown timers, and live current time display. Designed to keep you focused and aware of time while working.

## Architecture

### Approach: Vanilla JS + Single HTML Side Panel

- No build step, no dependencies
- ES modules for code organization
- CSS custom properties for theming
- `chrome.storage` API for persistence
- Manifest V3

### File Structure

```
to-do/
├── manifest.json          # Manifest V3, side_panel permission
├── sidepanel.html         # Main side panel UI
├── css/
│   ├── theme.css          # CSS custom properties (light/dark)
│   └── styles.css         # All component styles
├── js/
│   ├── app.js             # Entry point, initializes modules
│   ├── storage.js         # chrome.storage sync/local with fallback
│   ├── tasks.js           # Task CRUD, category/subtask logic
│   ├── timer.js           # Global session timer + per-task countdowns
│   ├── ui.js              # DOM rendering, drag-and-drop, theme toggle
│   └── notifications.js   # Browser notification handling
├── icons/
│   ├── icon-16.png
│   ├── icon-48.png
│   └── icon-128.png
└── background.js          # Service worker for alarms + notifications
```

### Permissions

`sidePanel`, `storage`, `notifications`, `alarms`

## Data Model

Single key `todoData` in `chrome.storage.sync` (local fallback):

```js
{
  settings: {
    theme: "system" | "light" | "dark",
    notificationsEnabled: true,
    defaultView: "all"
  },
  globalTimer: {
    endTime: null,           // absolute timestamp when timer expires
    duration: null,          // original duration in ms
    paused: false,
    pausedRemaining: null    // ms remaining when paused
  },
  categories: [
    { id: "cat_abc123", name: "Work", color: "#4F46E5", order: 0 }
  ],
  tasks: [
    {
      id: "task_xyz789",
      title: "Task name",
      description: "",
      priority: "high",      // "high" | "medium" | "low"
      categoryId: null,       // null = uncategorized
      completed: false,
      order: 0,
      createdAt: 1711000000000,
      completedAt: null,
      timer: {                // null if no time estimate
        duration: 2700000,
        endTime: null,
        paused: false,
        pausedRemaining: null
      },
      dueDate: null,
      subtasks: [
        { id: "sub_001", title: "Subtask", completed: false, order: 0 }
      ]
    }
  ]
}
```

### Key Data Decisions

- Timers use absolute `endTime` timestamps so they survive panel close/reopen
- IDs are prefixed random strings (`task_`, `cat_`, `sub_`)
- `order` fields enable drag-to-reorder by swapping values
- IDs generated via `crypto.randomUUID()` truncated to 8 chars with prefix

## UI Layout

Top-to-bottom, single scrollable view:

### Header Bar (fixed top)
- Logo + app name left-aligned
- Live current time (`HH:MM:SS`) right-aligned
- Theme toggle button (sun/moon icon)

### Global Session Timer (collapsible)
- Large countdown display (`02:15:33`)
- Play/Pause/Reset controls
- Quick-set buttons: 25m, 45m, 1h, 2h + custom input
- Progress bar (elapsed vs remaining)
- Red pulse animation when < 5 minutes remain

### Category Tabs (horizontal scroll)
- "All" tab + per-category tabs
- "+ New Category" button
- Task count badge per tab
- Right-click/long-press for rename/delete/change color

### Task List (main content)
- Grouped by category in "All" view, flat in category view
- Each task card:
  - Drag handle, checkbox, title, priority dot
  - Per-task timer badge (click to start/pause)
  - Subtask progress (e.g., "2/4")
  - Expand chevron
- Completed tasks collapse to bottom, faded

### Expanded Task (inline, not modal)
- Editable description text area
- Due date picker
- Timer duration setup + start
- Subtask list with add/delete/reorder/check
- Delete button with confirmation

### Add Task Bar (fixed bottom)
- Text input with placeholder
- Category selector dropdown
- Priority selector
- Add button (Enter to add with defaults)

### Interactions
- HTML5 Drag API for reorder within and across categories
- Double-click title for inline rename

## Timer System

### Global Session Timer
- `chrome.alarms` API creates alarm at `endTime`
- Service worker (`background.js`) listens for `chrome.alarms.onAlarm`
- Panel UI updates display every second via `setInterval` when open
- On reopen, reads `endTime` from storage and recalculates
- Pause: stores `pausedRemaining`, clears alarm
- Resume: sets new `endTime`, creates new alarm

### Per-Task Timers
- Each running task timer creates a named alarm (`task_xyz789_timer`)
- Only one task timer runs at a time (starting one pauses the previous)
- Badge shows live countdown when running, static duration when idle

### Notifications
- Global: "Session complete! You worked for 2 hours."
- Task: "Time's up for: [task title]"
- `chrome.notifications.create` with extension icon
- Click notification opens side panel via `chrome.sidePanel.open()`
- Disable-able in settings

### Current Time
- `setInterval` every second, `HH:MM:SS` in header
- Respects system 12h/24h via `Intl.DateTimeFormat`

## Storage Strategy

### Writes
- Debounced: batch changes within 500ms
- Single `save()` function tries sync first, catches `QUOTA_BYTES_PER_ITEM`, falls back to local
- `storageMode` flag tracks active backend

### Reads
- Full load into memory on panel open
- All reads hit in-memory object
- `chrome.storage.onChanged` listener keeps memory fresh

### Sync/Local Fallback
- Default: `chrome.storage.sync` (100KB limit, cross-device)
- Quota error: migrate to `chrome.storage.local`, set `storageMode: "local"` in both
- Future opens check `storageMode` to know where to read

### Data Integrity
- Validate structure on load, initialize defaults if corrupt
- ID generation: `crypto.randomUUID()` truncated with prefix

## Theming

### Implementation
- CSS custom properties in `theme.css`
- Three scopes: `:root` (light), `[data-theme="dark"]`, `@media (prefers-color-scheme: dark)`
- Toggle cycles: system -> light -> dark -> system
- `data-theme` attribute on `<html>`

### Light Palette
- Background: `#FAFAFA`, Surface: `#FFFFFF`, Text: `#1A1A1A`
- Accent: `#4F46E5` (indigo)
- Priority: High `#DC2626`, Medium `#F59E0B`, Low `#16A34A`
- Timer warning: `#DC2626` with pulse
- Borders: `#E5E7EB`

### Dark Palette
- Background: `#0F0F0F`, Surface: `#1A1A1A`, Text: `#E5E5E5`
- Accent: `#6366F1`
- Priority: High `#EF4444`, Medium `#FBBF24`, Low `#22C55E`
- Borders: `#2A2A2A`

### Typography
- UI: `-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
- Timers: `'SF Mono', 'Cascadia Code', 'Consolas', monospace`
- Sizes: 13px base, 11px labels, 24px timer, 14px titles

### Polish
- 200ms transitions on theme switch
- Hover/active states on all interactive elements
- Focus-visible outlines for keyboard accessibility
- Checkbox scale bounce animation on check

## CRUD Operations

### Tasks
- **Create**: Add task bar at bottom, Enter for quick-add, fields for details
- **Read**: Task list with expand for full details
- **Update**: Inline title edit (double-click), expand for description/priority/category/timer/due date
- **Delete**: Delete button in expanded view with confirmation dialog

### Categories
- **Create**: "+" button in category tabs
- **Read**: Tab bar with count badges
- **Update**: Right-click/long-press for rename and color change
- **Delete**: Right-click/long-press menu, moves tasks to uncategorized

### Subtasks
- **Create**: Add button in expanded task subtask list
- **Read**: Inline checklist in expanded view, count badge on card
- **Update**: Click to toggle, inline edit text
- **Delete**: Delete button per subtask

## Visual Reference

See `mockup.html` in project root for the approved visual design showing both light and dark themes.
