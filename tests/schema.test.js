import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SCHEMA_VERSION, DONE_CATEGORY_ID } from '../js/store.js';
import { validateTask, ensureDoneCategory, migrateAndValidate } from '../js/schema.js';

// --- validateTask ---

test('validateTask passes a fully valid task through unchanged in shape', () => {
  const raw = {
    id: 'task_abc',
    title: 'Write tests',
    description: 'Do it first',
    priority: 'high',
    categoryId: 'cat_1',
    completed: true,
    order: 5,
    createdAt: 1000,
    completedAt: 2000,
    timer: { running: false },
    dueDate: 3000,
    subtasks: [{ id: 'sub_1', title: 'a', completed: false, order: 0 }],
    originalCategoryId: 'cat_orig',
  };
  const out = validateTask(raw);
  assert.equal(out.id, 'task_abc');
  assert.equal(out.title, 'Write tests');
  assert.equal(out.description, 'Do it first');
  assert.equal(out.priority, 'high');
  assert.equal(out.categoryId, 'cat_1');
  assert.equal(out.completed, true);
  assert.equal(out.order, 5);
  assert.equal(out.createdAt, 1000);
  assert.equal(out.completedAt, 2000);
  assert.deepEqual(out.timer, { running: false });
  assert.equal(out.dueDate, 3000);
  assert.deepEqual(out.subtasks, [{ id: 'sub_1', title: 'a', completed: false, order: 0 }]);
  assert.equal(out.originalCategoryId, 'cat_orig');
});

test('validateTask returns null for unrecoverable input (no id and no title)', () => {
  assert.equal(validateTask({}), null);
  assert.equal(validateTask({ priority: 'high', completed: true }), null);
  assert.equal(validateTask(null), null);
  assert.equal(validateTask(undefined), null);
  assert.equal(validateTask('garbage'), null);
  assert.equal(validateTask(42), null);
  assert.equal(validateTask([]), null);
});

test('validateTask generates an id when missing but title present', () => {
  const out = validateTask({ title: 'No id here' });
  assert.equal(typeof out.id, 'string');
  assert.ok(out.id.length > 0);
  assert.equal(out.title, 'No id here');
});

test('validateTask keeps id when present even without title', () => {
  const out = validateTask({ id: 'task_keep' });
  assert.equal(out.id, 'task_keep');
  assert.equal(out.title, '');
});

test('validateTask repairs invalid priority to medium', () => {
  assert.equal(validateTask({ id: 'a', priority: 'urgent' }).priority, 'medium');
  assert.equal(validateTask({ id: 'a', priority: null }).priority, 'medium');
  assert.equal(validateTask({ id: 'a', priority: 5 }).priority, 'medium');
  assert.equal(validateTask({ id: 'a' }).priority, 'medium');
  assert.equal(validateTask({ id: 'a', priority: 'low' }).priority, 'low');
  assert.equal(validateTask({ id: 'a', priority: 'high' }).priority, 'high');
});

test('validateTask repairs invalid/missing subtasks to []', () => {
  assert.deepEqual(validateTask({ id: 'a' }).subtasks, []);
  assert.deepEqual(validateTask({ id: 'a', subtasks: null }).subtasks, []);
  assert.deepEqual(validateTask({ id: 'a', subtasks: 'nope' }).subtasks, []);
  assert.deepEqual(validateTask({ id: 'a', subtasks: 42 }).subtasks, []);
  const valid = [{ id: 's', title: 't', completed: true, order: 1 }];
  assert.deepEqual(validateTask({ id: 'a', subtasks: valid }).subtasks, valid);
});

test('validateTask defaults missing originalCategoryId to null', () => {
  assert.equal(validateTask({ id: 'a' }).originalCategoryId, null);
  assert.equal(validateTask({ id: 'a', originalCategoryId: 'cat_x' }).originalCategoryId, 'cat_x');
});

test('validateTask coerces completed to boolean', () => {
  assert.equal(validateTask({ id: 'a', completed: 1 }).completed, true);
  assert.equal(validateTask({ id: 'a', completed: 0 }).completed, false);
  assert.equal(validateTask({ id: 'a', completed: 'yes' }).completed, true);
  assert.equal(validateTask({ id: 'a', completed: '' }).completed, false);
  assert.equal(validateTask({ id: 'a' }).completed, false);
});

test('validateTask normalizes completedAt to number|null', () => {
  assert.equal(validateTask({ id: 'a', completedAt: 999 }).completedAt, 999);
  assert.equal(validateTask({ id: 'a', completedAt: 'nope' }).completedAt, null);
  assert.equal(validateTask({ id: 'a' }).completedAt, null);
  assert.equal(validateTask({ id: 'a', completedAt: null }).completedAt, null);
});

test('validateTask normalizes categoryId to string|null', () => {
  assert.equal(validateTask({ id: 'a', categoryId: 'cat_1' }).categoryId, 'cat_1');
  assert.equal(validateTask({ id: 'a', categoryId: 5 }).categoryId, null);
  assert.equal(validateTask({ id: 'a' }).categoryId, null);
  assert.equal(validateTask({ id: 'a', categoryId: null }).categoryId, null);
});

test('validateTask normalizes dueDate to number|null', () => {
  assert.equal(validateTask({ id: 'a', dueDate: 5000 }).dueDate, 5000);
  assert.equal(validateTask({ id: 'a', dueDate: 'soon' }).dueDate, null);
  assert.equal(validateTask({ id: 'a' }).dueDate, null);
});

test('validateTask normalizes order to number (default 0)', () => {
  assert.equal(validateTask({ id: 'a', order: 7 }).order, 7);
  assert.equal(validateTask({ id: 'a', order: 'x' }).order, 0);
  assert.equal(validateTask({ id: 'a' }).order, 0);
});

test('validateTask defaults createdAt to a number', () => {
  assert.equal(validateTask({ id: 'a', createdAt: 1234 }).createdAt, 1234);
  const out = validateTask({ id: 'a', createdAt: 'bad' });
  assert.equal(typeof out.createdAt, 'number');
  assert.ok(out.createdAt > 0);
  assert.equal(typeof validateTask({ id: 'a' }).createdAt, 'number');
});

test('validateTask defaults description to string', () => {
  assert.equal(validateTask({ id: 'a' }).description, '');
  assert.equal(validateTask({ id: 'a', description: 5 }).description, '');
  assert.equal(validateTask({ id: 'a', description: 'hi' }).description, 'hi');
});

test('validateTask normalizes timer to object|null', () => {
  assert.equal(validateTask({ id: 'a' }).timer, null);
  assert.equal(validateTask({ id: 'a', timer: 'nope' }).timer, null);
  assert.equal(validateTask({ id: 'a', timer: 5 }).timer, null);
  assert.deepEqual(validateTask({ id: 'a', timer: { running: true } }).timer, { running: true });
});

test('validateTask repairs a heavily corrupted but recoverable task', () => {
  const out = validateTask({
    title: 'Survivor',
    priority: 'whatever',
    subtasks: 'broken',
    completed: 'truthy',
    completedAt: 'x',
    categoryId: 99,
    dueDate: {},
    order: undefined,
  });
  assert.notEqual(out, null);
  assert.equal(out.title, 'Survivor');
  assert.equal(typeof out.id, 'string');
  assert.equal(out.priority, 'medium');
  assert.deepEqual(out.subtasks, []);
  assert.equal(out.completed, true);
  assert.equal(out.completedAt, null);
  assert.equal(out.categoryId, null);
  assert.equal(out.dueDate, null);
  assert.equal(out.order, 0);
  assert.equal(out.originalCategoryId, null);
});

// --- ensureDoneCategory ---

const RESERVED = { id: 'done', name: 'Done', color: '#6B7280', order: 9999, reserved: true };

test('ensureDoneCategory adds the reserved Done category when missing', () => {
  const out = ensureDoneCategory([{ id: 'cat_1', name: 'Work', color: '#000', order: 0 }]);
  const done = out.filter(c => c.id === DONE_CATEGORY_ID);
  assert.equal(done.length, 1);
  assert.deepEqual(done[0], RESERVED);
  assert.equal(out.length, 2);
});

test('ensureDoneCategory returns a NEW array', () => {
  const input = [];
  const out = ensureDoneCategory(input);
  assert.notEqual(out, input);
});

test('ensureDoneCategory does not duplicate an existing Done category', () => {
  const input = [
    { id: 'done', name: 'Done', color: '#6B7280', order: 9999, reserved: true },
    { id: 'cat_1', name: 'Work', color: '#000', order: 0 },
  ];
  const out = ensureDoneCategory(input);
  assert.equal(out.filter(c => c.id === DONE_CATEGORY_ID).length, 1);
});

test('ensureDoneCategory normalizes an existing Done entry to the reserved shape', () => {
  const input = [{ id: 'done', name: 'Completed', color: '#fff', order: 1 }];
  const out = ensureDoneCategory(input);
  const done = out.filter(c => c.id === DONE_CATEGORY_ID);
  assert.equal(done.length, 1);
  assert.deepEqual(done[0], RESERVED);
});

test('ensureDoneCategory handles garbage input without throwing', () => {
  assert.deepEqual(ensureDoneCategory(null), [RESERVED]);
  assert.deepEqual(ensureDoneCategory(undefined), [RESERVED]);
  assert.deepEqual(ensureDoneCategory('garbage'), [RESERVED]);
  assert.deepEqual(ensureDoneCategory(42), [RESERVED]);
});

test('ensureDoneCategory drops junk entries that are not valid category objects', () => {
  const out = ensureDoneCategory([null, 'x', 5, { id: 'cat_1', name: 'Work', color: '#000', order: 0 }]);
  assert.ok(out.some(c => c.id === 'cat_1'));
  assert.ok(out.some(c => c.id === DONE_CATEGORY_ID));
});

test('ensureDoneCategory preserves other categories', () => {
  const input = [
    { id: 'cat_1', name: 'Work', color: '#000', order: 0 },
    { id: 'cat_2', name: 'Home', color: '#111', order: 1 },
  ];
  const out = ensureDoneCategory(input);
  assert.ok(out.some(c => c.id === 'cat_1'));
  assert.ok(out.some(c => c.id === 'cat_2'));
});

// --- migrateAndValidate ---

test('migrateAndValidate sets schemaVersion to SCHEMA_VERSION', () => {
  const out = migrateAndValidate({ settings: { schemaVersion: 1, theme: 'dark' } });
  assert.equal(out.settings.schemaVersion, SCHEMA_VERSION);
  assert.equal(out.settings.theme, 'dark');
});

test('migrateAndValidate runs categories through ensureDoneCategory', () => {
  const out = migrateAndValidate({ categories: [{ id: 'cat_1', name: 'Work', color: '#000', order: 0 }] });
  assert.equal(out.categories.filter(c => c.id === DONE_CATEGORY_ID).length, 1);
});

test('migrateAndValidate maps tasks through validateTask and drops unrecoverable ones', () => {
  const out = migrateAndValidate({
    tasks: [
      { id: 'task_1', title: 'Keep me' },
      {},                       // unrecoverable -> dropped
      { title: 'Also keep' },   // recoverable (gets id)
      null,                     // dropped
      'garbage',                // dropped
    ],
  });
  assert.equal(out.tasks.length, 2);
  assert.ok(out.tasks.every(t => typeof t.id === 'string' && t.id.length > 0));
});

test('migrateAndValidate never throws on garbage top-level input', () => {
  for (const junk of [null, undefined, 'string', 42, [], { tasks: 'x', categories: 5, settings: 9 }]) {
    const out = migrateAndValidate(junk);
    assert.equal(out.settings.schemaVersion, SCHEMA_VERSION);
    assert.ok(Array.isArray(out.categories));
    assert.ok(Array.isArray(out.tasks));
    assert.ok(out.categories.some(c => c.id === DONE_CATEGORY_ID));
  }
});

test('migrateAndValidate is idempotent', () => {
  const raw = {
    settings: { schemaVersion: 1, theme: 'dark', notificationsEnabled: false, defaultView: 'all' },
    categories: [{ id: 'cat_1', name: 'Work', color: '#000', order: 0 }],
    tasks: [
      { title: 'No id', priority: 'bogus', subtasks: 'x' },
      { id: 'task_2', title: 'Has id', completed: 1 },
    ],
  };
  const once = migrateAndValidate(raw);
  const twice = migrateAndValidate(once);
  // ids generated in first pass must be stable on second pass
  assert.deepEqual(twice, once);
});

test('migrateAndValidate result feeding into itself preserves Done count', () => {
  const once = migrateAndValidate({ categories: [] });
  const twice = migrateAndValidate(once);
  assert.equal(twice.categories.filter(c => c.id === DONE_CATEGORY_ID).length, 1);
});
