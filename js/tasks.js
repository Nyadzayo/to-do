import { state, emit, generateId, EVENTS, DONE_CATEGORY_ID } from './store.js';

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
    originalCategoryId: null,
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

export function completeTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return null;
  if (task.completed) return task;
  const newOrder = getMaxOrder(DONE_CATEGORY_ID) + 1;
  task.originalCategoryId = task.categoryId;
  task.categoryId = DONE_CATEGORY_ID;
  task.completed = true;
  task.completedAt = Date.now();
  task.order = newOrder;
  emit(EVENTS.TASKS_CHANGED);
  return task;
}

export function uncompleteTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return null;
  const original = task.originalCategoryId;
  const restored = state.categories.some(c => c.id === original) ? original : null;
  const newOrder = getMaxOrder(restored) + 1;
  task.categoryId = restored;
  task.completed = false;
  task.completedAt = null;
  task.originalCategoryId = null;
  task.order = newOrder;
  emit(EVENTS.TASKS_CHANGED);
  return task;
}

export function toggleTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return null;
  return task.completed ? uncompleteTask(id) : completeTask(id);
}

export function clearCompleted() {
  const removed = state.tasks.filter(t => t.categoryId === DONE_CATEGORY_ID);
  state.tasks = state.tasks.filter(t => t.categoryId !== DONE_CATEGORY_ID);
  emit(EVENTS.TASKS_CHANGED);
  return removed;
}

export function getDoneTasks() {
  return state.tasks
    .filter(t => t.categoryId === DONE_CATEGORY_ID)
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
}

export function groupCompletedByDay(now = Date.now()) {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayStart = startOfToday.getTime();
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;

  const groups = { today: [], yesterday: [], earlier: [] };
  for (const task of getDoneTasks()) {
    const ts = task.completedAt || 0;
    if (ts >= todayStart) {
      groups.today.push(task);
    } else if (ts >= yesterdayStart) {
      groups.yesterday.push(task);
    } else {
      groups.earlier.push(task);
    }
  }
  return groups;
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
  reindexCategory(oldCategoryId);
  reindexCategory(newCategoryId);
  emit(EVENTS.TASKS_CHANGED);
}

export function getTasksByCategory(categoryId) {
  return state.tasks
    .filter(t => categoryId === 'all'
      ? t.categoryId !== DONE_CATEGORY_ID
      : t.categoryId === categoryId)
    .sort((a, b) => {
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
    color: '#EA580C',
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
