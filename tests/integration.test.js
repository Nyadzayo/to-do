// Cross-module integration: load → complete → Done → export → re-import.
// Exercises the wiring the browser UI depends on, without DOM or chrome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { state, hydrate, DONE_CATEGORY_ID, SCHEMA_VERSION } from '../js/store.js';
import { migrateAndValidate } from '../js/schema.js';
import {
  completeTask, uncompleteTask, clearCompleted,
  getDoneTasks, getTasksByCategory,
} from '../js/tasks.js';
import { filterTasks } from '../js/search.js';
import { computeAlarmForTask, alarmNameForTask } from '../js/reminders.js';

function loadFixture(raw) {
  const validated = migrateAndValidate(raw);
  hydrate({ settings: validated.settings, categories: validated.categories, tasks: validated.tasks });
}

test('messy stored data loads, validates, and ensures Done category', () => {
  loadFixture({
    settings: { theme: 'dark' },
    categories: [{ id: 'work', name: 'Work', color: '#000', order: 0 }],
    tasks: [
      { id: 't1', title: 'Write spec', categoryId: 'work', priority: 'nonsense' }, // bad priority repaired
      { id: 't2', title: 'Pay rent', categoryId: null },
      'garbage',                       // dropped
      { title: 'No id but has title' },// id generated
      { foo: 'bar' },                  // unrecoverable, dropped
    ],
  });
  assert.equal(state.settings.theme, 'dark', 'preserves user setting');
  assert.equal(state.settings.schemaVersion, SCHEMA_VERSION);
  assert.ok(state.categories.some(c => c.id === DONE_CATEGORY_ID), 'Done category created');
  assert.equal(state.tasks.length, 3, 'two junk entries dropped');
  assert.equal(state.tasks.find(t => t.id === 't1').priority, 'medium', 'bad priority repaired');
});

test('complete moves to Done with original stashed; uncomplete restores', () => {
  loadFixture({
    categories: [{ id: 'work', name: 'Work', color: '#000', order: 0 }],
    tasks: [{ id: 't1', title: 'Ship it', categoryId: 'work' }],
  });
  completeTask('t1');
  const done = getDoneTasks();
  assert.equal(done.length, 1);
  assert.equal(done[0].categoryId, DONE_CATEGORY_ID);
  assert.equal(done[0].originalCategoryId, 'work');
  assert.equal(getTasksByCategory('all').length, 0, 'all view excludes done');

  uncompleteTask('t1');
  const t1 = state.tasks.find(t => t.id === 't1');
  assert.equal(t1.categoryId, 'work', 'restored to original category');
  assert.equal(t1.completed, false);
  assert.equal(getDoneTasks().length, 0);
});

test('search filters by title across the active list', () => {
  loadFixture({
    categories: [],
    tasks: [
      { id: 'a', title: 'Buy milk', categoryId: null },
      { id: 'b', title: 'Read book', categoryId: null },
    ],
  });
  assert.deepEqual(filterTasks(state.tasks, 'milk').map(t => t.id), ['a']);
  assert.equal(filterTasks(state.tasks, '').length, 2, 'empty query returns all');
});

test('due reminder is computed for an active dated task, skipped once done', () => {
  const now = 1_000_000_000_000;
  loadFixture({
    categories: [{ id: 'work', name: 'Work', color: '#000', order: 0 }],
    tasks: [{ id: 't1', title: 'Submit', categoryId: 'work', dueDate: now + 3_600_000 }],
  });
  const spec = computeAlarmForTask(state.tasks[0], now);
  assert.equal(spec.name, alarmNameForTask('t1'));
  assert.equal(spec.when, now + 3_600_000);

  completeTask('t1');
  assert.equal(computeAlarmForTask(state.tasks[0], now), null, 'no reminder once in Done');
});

test('export payload round-trips through import validator unchanged', () => {
  loadFixture({
    settings: { theme: 'light', notificationsEnabled: false },
    categories: [{ id: 'work', name: 'Work', color: '#000', order: 0 }],
    tasks: [{ id: 't1', title: 'A', categoryId: 'work' }, { id: 't2', title: 'B', categoryId: null }],
  });
  const payload = { schemaVersion: SCHEMA_VERSION, settings: state.settings, categories: state.categories, tasks: state.tasks };
  const reimported = migrateAndValidate(payload);
  assert.equal(reimported.tasks.length, 2);
  assert.equal(reimported.settings.notificationsEnabled, false);
  assert.ok(reimported.categories.some(c => c.id === DONE_CATEGORY_ID));
  // idempotent
  assert.deepEqual(migrateAndValidate(reimported), reimported);
});

test('clearCompleted empties Done and returns removed tasks for undo', () => {
  loadFixture({
    categories: [{ id: 'work', name: 'Work', color: '#000', order: 0 }],
    tasks: [{ id: 't1', title: 'A', categoryId: 'work' }, { id: 't2', title: 'B', categoryId: 'work' }],
  });
  completeTask('t1');
  completeTask('t2');
  const removed = clearCompleted();
  assert.equal(removed.length, 2);
  assert.equal(getDoneTasks().length, 0);
});
