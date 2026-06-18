import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { state, DONE_CATEGORY_ID } from '../js/store.js';
import {
  addTask,
  completeTask,
  uncompleteTask,
  toggleTask,
  clearCompleted,
  getDoneTasks,
  groupCompletedByDay,
  getTasksByCategory,
} from '../js/tasks.js';

const WORK_CAT = { id: 'cat_work', name: 'Work', color: '#EA580C', order: 0 };
const DONE_CAT = {
  id: DONE_CATEGORY_ID,
  name: 'Done',
  color: '#6B7280',
  order: 9999,
  reserved: true,
};

beforeEach(() => {
  state.tasks = [];
  state.categories = [
    { ...WORK_CAT },
    { ...DONE_CAT },
  ];
});

test('addTask sets originalCategoryId to null', () => {
  const task = addTask({ title: 'Hello', categoryId: 'cat_work' });
  assert.equal(task.originalCategoryId, null);
});

test('completeTask moves task to done and stashes original category', () => {
  const task = addTask({ title: 'Do thing', categoryId: 'cat_work' });
  const result = completeTask(task.id);
  assert.equal(result.completed, true);
  assert.equal(result.categoryId, DONE_CATEGORY_ID);
  assert.equal(result.originalCategoryId, 'cat_work');
  assert.equal(typeof result.completedAt, 'number');
});

test('completeTask returns null for missing task', () => {
  assert.equal(completeTask('nope'), null);
});

test('completeTask on already-completed task returns it unchanged', () => {
  const task = addTask({ title: 'Do thing', categoryId: 'cat_work' });
  completeTask(task.id);
  const before = { ...task };
  const again = completeTask(task.id);
  assert.equal(again, task);
  assert.equal(again.categoryId, before.categoryId);
  assert.equal(again.completedAt, before.completedAt);
  assert.equal(again.originalCategoryId, before.originalCategoryId);
});

test('completeTask order is max done order + 1', () => {
  const a = addTask({ title: 'A', categoryId: 'cat_work' });
  const b = addTask({ title: 'B', categoryId: 'cat_work' });
  completeTask(a.id);
  completeTask(b.id);
  assert.equal(b.order, a.order + 1);
});

test('toggleTask delegates to completeTask when not completed', () => {
  const task = addTask({ title: 'X', categoryId: 'cat_work' });
  const result = toggleTask(task.id);
  assert.equal(result.completed, true);
  assert.equal(result.categoryId, DONE_CATEGORY_ID);
  assert.equal(result.originalCategoryId, 'cat_work');
});

test('toggleTask delegates to uncompleteTask when completed', () => {
  const task = addTask({ title: 'X', categoryId: 'cat_work' });
  toggleTask(task.id);
  const result = toggleTask(task.id);
  assert.equal(result.completed, false);
  assert.equal(result.categoryId, 'cat_work');
  assert.equal(result.completedAt, null);
});

test('uncompleteTask restores to original category', () => {
  const task = addTask({ title: 'X', categoryId: 'cat_work' });
  completeTask(task.id);
  const result = uncompleteTask(task.id);
  assert.equal(result.completed, false);
  assert.equal(result.categoryId, 'cat_work');
  assert.equal(result.completedAt, null);
  assert.equal(result.originalCategoryId, null);
});

test('uncompleteTask returns null for missing task', () => {
  assert.equal(uncompleteTask('nope'), null);
});

test('uncompleteTask sets categoryId null when original category deleted', () => {
  const task = addTask({ title: 'X', categoryId: 'cat_work' });
  completeTask(task.id);
  // remove the original category
  state.categories = state.categories.filter(c => c.id !== 'cat_work');
  const result = uncompleteTask(task.id);
  assert.equal(result.categoryId, null);
  assert.equal(result.completed, false);
});

test('uncompleteTask order is max order in restored category + 1', () => {
  const existing = addTask({ title: 'Existing', categoryId: 'cat_work' });
  const task = addTask({ title: 'X', categoryId: 'cat_work' });
  completeTask(task.id);
  const result = uncompleteTask(task.id);
  assert.equal(result.order, existing.order + 1);
});

test('clearCompleted returns removed tasks and empties done', () => {
  const a = addTask({ title: 'A', categoryId: 'cat_work' });
  const b = addTask({ title: 'B', categoryId: 'cat_work' });
  const c = addTask({ title: 'C', categoryId: 'cat_work' });
  completeTask(a.id);
  completeTask(b.id);
  const removed = clearCompleted();
  assert.equal(removed.length, 2);
  const ids = removed.map(t => t.id).sort();
  assert.deepEqual(ids, [a.id, b.id].sort());
  assert.equal(getDoneTasks().length, 0);
  // non-done task remains
  assert.ok(state.tasks.find(t => t.id === c.id));
});

test('getDoneTasks sorted by completedAt DESC', () => {
  const a = addTask({ title: 'A', categoryId: 'cat_work' });
  const b = addTask({ title: 'B', categoryId: 'cat_work' });
  completeTask(a.id);
  a.completedAt = 1000;
  completeTask(b.id);
  b.completedAt = 2000;
  const done = getDoneTasks();
  assert.deepEqual(done.map(t => t.id), [b.id, a.id]);
});

test('groupCompletedByDay buckets correctly', () => {
  const now = new Date('2026-06-18T12:00:00').getTime();
  const today = new Date('2026-06-18T08:00:00').getTime();
  const yesterday = new Date('2026-06-17T08:00:00').getTime();
  const earlier = new Date('2026-06-10T08:00:00').getTime();

  const t1 = addTask({ title: 'today', categoryId: 'cat_work' });
  const t2 = addTask({ title: 'yesterday', categoryId: 'cat_work' });
  const t3 = addTask({ title: 'earlier', categoryId: 'cat_work' });
  completeTask(t1.id);
  completeTask(t2.id);
  completeTask(t3.id);
  t1.completedAt = today;
  t2.completedAt = yesterday;
  t3.completedAt = earlier;

  const groups = groupCompletedByDay(now);
  assert.deepEqual(groups.today.map(t => t.id), [t1.id]);
  assert.deepEqual(groups.yesterday.map(t => t.id), [t2.id]);
  assert.deepEqual(groups.earlier.map(t => t.id), [t3.id]);
});

test('getTasksByCategory all excludes done tasks', () => {
  const a = addTask({ title: 'A', categoryId: 'cat_work' });
  const b = addTask({ title: 'B', categoryId: 'cat_work' });
  completeTask(b.id);
  const all = getTasksByCategory('all');
  assert.equal(all.length, 1);
  assert.equal(all[0].id, a.id);
});

test('getTasksByCategory for specific category still works', () => {
  const a = addTask({ title: 'A', categoryId: 'cat_work' });
  const done = getTasksByCategory(DONE_CATEGORY_ID);
  assert.equal(done.length, 0);
  completeTask(a.id);
  assert.equal(getTasksByCategory(DONE_CATEGORY_ID).length, 1);
});
