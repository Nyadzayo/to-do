# TaskFlow — Done Category + Features + Robustness Hardening

**Date:** 2026-06-18
**Status:** Approved for implementation

## Overview

Extends the TaskFlow Chrome side-panel extension with a "Done" category and four
companion features, while folding in audit-driven robustness fixes. Built with TDD
against a new lightweight test harness, in dependency order so each phase is
independently testable and shippable.

## Goals

- Completed tasks move to a dedicated, reserved **Done** category and can be restored.
- Make the app safer to use (undo) and easier to navigate (search) at scale.
- Reuse existing alarm/notification plumbing for due-date reminders.
- Provide data portability and a safety net (backup export/import).
- Close high/medium-severity issues from the code audit.

## Non-Goals

- No build tooling, bundler, or framework migration (stays vanilla ES modules).
- No keyboard-accessible drag-and-drop rework (tracked separately; low severity).
- No multi-device conflict resolution beyond existing sync/local fallback.

## Data Model Changes

### Reserved `done` category
- Always exists with a fixed id `done`. Created by migration if missing.
- Not user-deletable, not renamable. Rendered as the **last** tab with a ✓ glyph
  and a live count.

### Task field: `originalCategoryId`
- Added to the task shape. `null` for active tasks.
- Set to the prior `categoryId` when a task is completed; used to restore on un-complete.

### Schema migration + validation (`storage.js`)
- Bump `settings.schemaVersion`.
- On load, run a migration that:
  1. Ensures the `done` category exists.
  2. Validates every task against a schema. Repairs recoverable issues
     (missing `subtasks` → `[]`, missing `priority` → `'medium'`, missing
     `originalCategoryId` → `null`); drops entries with no usable `id`/`title`.
- The same validator is reused by Import.

## Features

### 1. Done category
- **Complete:** checkbox tick → `completed=true`, `originalCategoryId=categoryId`,
  `categoryId='done'`, `completedAt=now`. Card animates out into the Done tab.
- **Done tab:** groups completed tasks by completion day — **Today / Yesterday / Earlier**.
- **Un-complete:** un-tick in Done → restore `categoryId` from `originalCategoryId`
  (fall back to uncategorized `null` if that category was deleted), clear
  `completed`/`completedAt`/`originalCategoryId`.
- **Clear completed:** button in the Done tab; removes all done tasks (Undo-able).
- **Drag-and-drop:** completed cards remain non-draggable; no drops into/out of Done.

### 2. Undo toast (`js/toast.js`, new)
- Generic `pushUndo(label, undoFn)` renders a transient toast (~5s) with an Undo action.
- Wired to: complete, delete, clear-completed, and import.
- Single active toast at a time; new action replaces and commits the previous.

### 3. Search / quick filter
- Header search input. As-you-type, case-insensitive title match.
- Filters the current view; toggle to search across all categories including Done.
- Match rendering uses `textContent` (no `innerHTML`).

### 4. Due-date reminders
- When a task has a `dueDate`, schedule a `chrome.alarms` alarm via `background.js`.
- On fire: notification "Task due: <title>". Reschedule on edit; cancel on
  completion/delete. Alarm times bounds-checked (no past/absurd times).

### 5. Backup export / import
- **Export:** serialize `{ schemaVersion, settings, categories, tasks }` to a
  downloaded JSON file (`taskflow-backup-YYYY-MM-DD.json`).
- **Import:** file picker → parse → run through schema validator → **replace** all
  data, after auto-saving a pre-import backup and pushing an Undo.

## Robustness Fixes (from audit)

- **XSS:** replace `innerHTML` with `textContent` + element creation in all
  user-data render paths (`ui.js`).
- **Load validation:** handled by the migration/validator above (High).
- **Timer race:** guard concurrent task-timer starts (`timer.js:94-114`).
- **Listener leaks:** centralize the click-outside dismiss pattern so dropdown/
  popover listeners are always removed (`ui.js`).
- **Storage quota:** retry cap + user-visible warning in local fallback (`storage.js`).
- **Timer bounds:** clamp durations/due times to sane ranges.

## Architecture & Boundaries

- `tasks.js` — pure CRUD + completion/restore + the migration/validation helpers
  (no DOM). Primary unit under test.
- `toast.js` — self-contained undo toast; depends only on the DOM and a callback.
- `search.js` (new, optional split) or a `ui.js` function — pure filter predicate
  is unit-tested independent of the DOM.
- `background.js` / `timer.js` — alarm scheduling for due dates.
- `ui.js` — render + wiring; the shared integration point.

## Testing Strategy

- New `tests/` folder, run with `node --test` (built-in test runner, no deps).
- Pure-logic units are extracted/exported so they can be imported under Node:
  - completion → Done and un-complete → restore
  - migration: creates Done category, repairs/drops tasks
  - schema validator (shared by load + import)
  - search filter predicate
  - due-date alarm scheduling decision (pure function: given task → alarm spec)
- DOM-coupled code (`ui.js` render) is verified manually in the extension; logic is
  factored out so the risky parts are covered by tests.
- TDD: red test → implement to green → refactor, per phase.

## Build Order (each phase independently testable)

0. Test harness + schema migration/validator + robustness foundation.
1. Done category (complete/restore/clear, Done tab, day-grouping).
2. Undo toast (+ retrofit complete/delete).
3. Search / quick filter.
4. Due-date reminders.
5. Backup export / import.

## Risks

- `ui.js` is large (1257 lines) and the shared integration point — changes are
  serialized there to avoid conflicts; pure logic is pulled out to keep edits small.
- Chrome alarms have a ~30s minimum in production; due reminders are best-effort,
  consistent with existing timer behavior.
