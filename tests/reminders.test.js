import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alarmNameForTask, computeAlarmForTask, computeAllAlarms } from '../js/reminders.js';
import { DONE_CATEGORY_ID } from '../js/store.js';

const NOW = 1_000_000_000_000;
const TEN_YEARS_MS = 10 * 365 * 24 * 60 * 60 * 1000;

function makeTask(overrides = {}) {
  return {
    id: 'task_abc',
    title: 'Test',
    description: '',
    priority: 'medium',
    categoryId: null,
    completed: false,
    order: 0,
    createdAt: NOW - 5000,
    completedAt: null,
    timer: null,
    dueDate: NOW + 60_000,
    subtasks: [],
    originalCategoryId: null,
    ...overrides,
  };
}

test('alarmNameForTask returns due_<taskId>', () => {
  assert.equal(alarmNameForTask('task_abc'), 'due_task_abc');
});

test('future dueDate -> alarm at dueDate', () => {
  const task = makeTask({ dueDate: NOW + 60_000 });
  const spec = computeAlarmForTask(task, NOW);
  assert.deepEqual(spec, { name: 'due_task_abc', when: NOW + 60_000 });
});

test('past dueDate -> clamped to now + 1000', () => {
  const task = makeTask({ dueDate: NOW - 60_000 });
  const spec = computeAlarmForTask(task, NOW);
  assert.deepEqual(spec, { name: 'due_task_abc', when: NOW + 1000 });
});

test('dueDate within the next second is clamped to now + 1000', () => {
  const task = makeTask({ dueDate: NOW + 500 });
  const spec = computeAlarmForTask(task, NOW);
  assert.equal(spec.when, NOW + 1000);
});

test('completed task -> null', () => {
  const task = makeTask({ completed: true });
  assert.equal(computeAlarmForTask(task, NOW), null);
});

test('done-category task -> null', () => {
  const task = makeTask({ categoryId: DONE_CATEGORY_ID });
  assert.equal(computeAlarmForTask(task, NOW), null);
});

test('no task -> null', () => {
  assert.equal(computeAlarmForTask(null, NOW), null);
  assert.equal(computeAlarmForTask(undefined, NOW), null);
});

test('no dueDate -> null', () => {
  assert.equal(computeAlarmForTask(makeTask({ dueDate: null }), NOW), null);
});

test('NaN dueDate -> null', () => {
  assert.equal(computeAlarmForTask(makeTask({ dueDate: NaN }), NOW), null);
});

test('Infinity dueDate -> null', () => {
  assert.equal(computeAlarmForTask(makeTask({ dueDate: Infinity }), NOW), null);
  assert.equal(computeAlarmForTask(makeTask({ dueDate: -Infinity }), NOW), null);
});

test('non-number dueDate -> null', () => {
  assert.equal(computeAlarmForTask(makeTask({ dueDate: '2024' }), NOW), null);
});

test('dueDate more than 10 years out -> null', () => {
  const task = makeTask({ dueDate: NOW + TEN_YEARS_MS + 1 });
  assert.equal(computeAlarmForTask(task, NOW), null);
});

test('dueDate exactly 10 years out -> alarm', () => {
  const task = makeTask({ dueDate: NOW + TEN_YEARS_MS });
  const spec = computeAlarmForTask(task, NOW);
  assert.deepEqual(spec, { name: 'due_task_abc', when: NOW + TEN_YEARS_MS });
});

test('computeAllAlarms maps and filters nulls', () => {
  const tasks = [
    makeTask({ id: 'task_1', dueDate: NOW + 60_000 }),
    makeTask({ id: 'task_2', completed: true }),
    makeTask({ id: 'task_3', dueDate: null }),
    makeTask({ id: 'task_4', dueDate: NOW - 60_000 }),
    makeTask({ id: 'task_5', categoryId: DONE_CATEGORY_ID }),
  ];
  const specs = computeAllAlarms(tasks, NOW);
  assert.deepEqual(specs, [
    { name: 'due_task_1', when: NOW + 60_000 },
    { name: 'due_task_4', when: NOW + 1000 },
  ]);
});

test('computeAllAlarms on empty list -> empty array', () => {
  assert.deepEqual(computeAllAlarms([], NOW), []);
});
