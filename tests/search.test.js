import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterTasks } from '../js/search.js';
import { DONE_CATEGORY_ID } from '../js/store.js';

function makeTask(over = {}) {
  return {
    id: 'task_1',
    title: 'Buy milk',
    description: '',
    priority: 'medium',
    categoryId: null,
    completed: false,
    order: 0,
    createdAt: 0,
    completedAt: null,
    timer: null,
    dueDate: null,
    subtasks: [],
    originalCategoryId: null,
    ...over,
  };
}

test('matches substring case-insensitively in title', () => {
  const tasks = [
    makeTask({ id: 'a', title: 'Buy Milk' }),
    makeTask({ id: 'b', title: 'Walk the dog' }),
  ];
  const result = filterTasks(tasks, 'MILK');
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'a');
});

test('empty query returns all tasks unchanged in order', () => {
  const tasks = [
    makeTask({ id: 'a', title: 'First' }),
    makeTask({ id: 'b', title: 'Second' }),
  ];
  assert.deepEqual(filterTasks(tasks, '').map(t => t.id), ['a', 'b']);
  assert.deepEqual(filterTasks(tasks, '   ').map(t => t.id), ['a', 'b']);
  assert.deepEqual(filterTasks(tasks, undefined).map(t => t.id), ['a', 'b']);
});

test('no match returns empty array', () => {
  const tasks = [makeTask({ id: 'a', title: 'Buy milk' })];
  assert.deepEqual(filterTasks(tasks, 'xyz'), []);
});

test('trims query before matching', () => {
  const tasks = [makeTask({ id: 'a', title: 'Buy milk' })];
  const result = filterTasks(tasks, '  milk  ');
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'a');
});

test('scope active excludes done-category tasks', () => {
  const tasks = [
    makeTask({ id: 'a', title: 'Task one', categoryId: 'work' }),
    makeTask({ id: 'b', title: 'Task two', categoryId: DONE_CATEGORY_ID }),
  ];
  const result = filterTasks(tasks, 'task', { scope: 'active' });
  assert.deepEqual(result.map(t => t.id), ['a']);
});

test('scope all (default) includes done-category tasks', () => {
  const tasks = [
    makeTask({ id: 'a', title: 'Task one', categoryId: 'work' }),
    makeTask({ id: 'b', title: 'Task two', categoryId: DONE_CATEGORY_ID }),
  ];
  assert.deepEqual(filterTasks(tasks, 'task').map(t => t.id), ['a', 'b']);
  assert.deepEqual(
    filterTasks(tasks, 'task', { scope: 'all' }).map(t => t.id),
    ['a', 'b'],
  );
});

test('does not mutate input array', () => {
  const tasks = [
    makeTask({ id: 'a', title: 'Buy milk' }),
    makeTask({ id: 'b', title: 'Walk dog' }),
  ];
  const snapshot = tasks.slice();
  filterTasks(tasks, 'milk');
  assert.deepEqual(tasks, snapshot);
  assert.equal(tasks.length, 2);
});

test('matches description only when includeDescription is set', () => {
  const tasks = [
    makeTask({ id: 'a', title: 'Errand', description: 'pick up milk' }),
  ];
  assert.deepEqual(filterTasks(tasks, 'milk'), []);
  const result = filterTasks(tasks, 'milk', { includeDescription: true });
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'a');
});

test('handles missing or odd titles without throwing', () => {
  const tasks = [
    makeTask({ id: 'a', title: undefined }),
    makeTask({ id: 'b', title: null }),
    makeTask({ id: 'c', title: 12345 }),
    makeTask({ id: 'd' }),
  ];
  delete tasks[3].title;
  assert.doesNotThrow(() => filterTasks(tasks, 'milk'));
  assert.deepEqual(filterTasks(tasks, 'milk'), []);
  assert.deepEqual(filterTasks(tasks, '234').map(t => t.id), ['c']);
});

test('handles missing description gracefully with includeDescription', () => {
  const tasks = [makeTask({ id: 'a', title: 'X' })];
  delete tasks[0].description;
  assert.doesNotThrow(() =>
    filterTasks(tasks, 'milk', { includeDescription: true }),
  );
  assert.deepEqual(filterTasks(tasks, 'milk', { includeDescription: true }), []);
});
