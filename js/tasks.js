import { state, emit, generateId, EVENTS } from './store.js';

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

export function toggleTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return null;
  task.completed = !task.completed;
  task.completedAt = task.completed ? Date.now() : null;
  emit(EVENTS.TASKS_CHANGED);
  return task;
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
    .filter(t => categoryId === 'all' ? true : t.categoryId === categoryId)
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
