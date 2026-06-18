# TaskFlow

A Chrome browser extension with a pinned sidebar for task management with countdown timers and persistent storage. Built with Chrome Manifest V3.

## Features

- Sidebar task management with categories, priorities, and subtasks
- **Done view** — completed tasks move to a dedicated tab, grouped by day (Today / Yesterday / Earlier); un-check to restore, or clear all
- **Search** — filter tasks as you type
- **Undo** — one-tap undo for completing, deleting, clearing, and importing
- **Due-date reminders** — desktop notifications when a task is due
- **Backup** — export/import all data as JSON
- Countdown timers (session + per-task)
- Persistent storage via Chrome Storage API (sync with local fallback)

## Tech Stack

- Vanilla JavaScript (ES modules, no build step)
- Chrome Manifest V3
- HTML5 / CSS3

## Installation

1. Open `chrome://extensions/` in Chrome
2. Enable "Developer mode"
3. Click "Load unpacked" and select this folder
4. Pin the extension via the extensions menu

## Development

```bash
npm test          # run the test suite (Node built-in runner, no deps)
npm run package   # build dist/taskflow-<version>.zip for the Chrome Web Store
```
