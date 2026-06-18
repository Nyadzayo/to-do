// ui.js — DOM rendering, event listeners, targeted re-renders
import { state, on, emit, EVENTS, DONE_CATEGORY_ID } from './store.js';
import {
  addTask, updateTask, deleteTask, toggleTask,
  getTasksByCategory, getTaskCountByCategory,
  addCategory, updateCategory, deleteCategory,
  addSubtask, toggleSubtask, updateSubtask, deleteSubtask,
  isOverdue, getCompletedSubtaskCount, CATEGORY_COLORS,
  clearCompleted, getDoneTasks, groupCompletedByDay,
} from './tasks.js';
import { pushUndo, notify } from './toast.js';
import { filterTasks } from './search.js';
import { computeAlarmForTask, alarmNameForTask } from './reminders.js';
import { getExportPayload, replaceAllData } from './storage.js';
import {
  initTimers, startGlobalTimer, pauseGlobalTimer, resumeGlobalTimer,
  resetGlobalTimer, isGlobalRunning, getGlobalRemaining, getGlobalProgress,
  startTaskTimer, pauseTaskTimer, resumeTaskTimer, getRunningTaskTimer,
  getTaskRemaining,
} from './timer.js';
import { formatDuration } from './notifications.js';
import { initDragAndDrop, setupCardDraggable } from './drag.js';

// ── Module-level state ──
let currentView = 'all';
let selectedCategoryId = null;
let selectedPriority = 'medium';
let expandedTaskIds = new Set();
let longPressTimer = null;
let longPressTriggered = false;
let searchQuery = '';

// ── Exported functions ──

export function initUI() {
  currentView = state.settings.defaultView || 'all';

  // Subscribe to store events
  on(EVENTS.TASKS_CHANGED, () => {
    renderTasks();
    renderCategories();
    syncReminders();
  });
  on(EVENTS.CATEGORIES_CHANGED, () => {
    renderCategories();
    renderTasks();
  });
  on(EVENTS.TIMER_UPDATED, () => renderTimer());
  on(EVENTS.SETTINGS_CHANGED, () => {
    applyTheme(state.settings.theme);
  });

  // Initialize timers with renderTimer as tick callback
  initTimers(() => {
    renderTimer();
    // Only update task timer badges, not full re-render
    document.querySelectorAll('.card[data-task-id]').forEach(card => {
      const taskId = card.dataset.taskId;
      const task = state.tasks.find(t => t.id === taskId);
      if (!task?.timer) return;
      const badge = card.querySelector('.timer-tag');
      if (!badge) return;
      const remaining = getTaskRemaining(taskId);
      if (remaining > 0 && task.timer.endTime && !task.timer.paused) {
        badge.className = 'timer-tag live';
        badge.innerHTML = `<i class="icon-clock"></i> ${formatTime(remaining)}`;
      }
    });
  });

  // Bind DOM event listeners
  bindAddBar();
  bindTimerControls();
  bindThemeToggle();
  bindSearch();

  // Initialize drag-and-drop on the task list container
  const taskList = document.getElementById('task-list');
  if (taskList) initDragAndDrop(taskList);

  // Initial render
  applyTheme(state.settings.theme);
  renderCategories();
  renderTasks();
  renderTimer();
  updateClock();

  // Clock interval
  setInterval(updateClock, 1000);

  // Schedule due-date reminders for any existing tasks
  syncReminders();
}

// ── Search ──
function bindSearch() {
  const input = document.getElementById('search-input');
  if (!input) return;
  const clearBtn = document.getElementById('search-clear');
  input.addEventListener('input', () => {
    searchQuery = input.value;
    if (clearBtn) clearBtn.style.display = searchQuery ? '' : 'none';
    renderTasks();
  });
  if (clearBtn) {
    clearBtn.style.display = 'none';
    clearBtn.addEventListener('click', () => {
      input.value = '';
      searchQuery = '';
      clearBtn.style.display = 'none';
      renderTasks();
      input.focus();
    });
  }
}

// ── Due-date reminders ──
// (Re)create a chrome alarm for every task with a future due date. Stale alarms
// for completed/deleted tasks are harmless — background.js guards them on fire.
function syncReminders() {
  const now = Date.now();
  for (const task of state.tasks) {
    const spec = computeAlarmForTask(task, now);
    if (spec) {
      sendAlarm(spec.name, spec.when);
    }
  }
}

function sendAlarm(name, when) {
  try {
    chrome.runtime.sendMessage({ type: 'set-alarm', name, when });
  } catch (e) { /* panel transient; best-effort */ }
}

function clearAlarm(name) {
  try {
    chrome.runtime.sendMessage({ type: 'clear-alarm', name });
  } catch (e) { /* best-effort */ }
}

// ── Backup export / import ──
function exportData() {
  const payload = getExportPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().split('T')[0];
  a.href = url;
  a.download = `taskflow-backup-${date}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importData() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      // replaceAllData auto-backs-up the prior state and returns it for Undo.
      const previous = await replaceAllData(payload);
      currentView = 'all';
      renderCategories();
      renderTasks();
      syncReminders();
      pushUndo('Data imported', async () => {
        await replaceAllData(previous);
        renderCategories();
        renderTasks();
        syncReminders();
      });
    } catch (e) {
      console.error('Import failed:', e);
      notify('Import failed: invalid backup file');
    }
  });
  input.click();
}

export function renderCategories() {
  const container = document.getElementById('category-tabs');
  if (!container) return;
  container.innerHTML = '';

  // "All" tab
  const allTab = createTab('All', null, getTaskCountByCategory('all'), currentView === 'all');
  allTab.addEventListener('click', () => {
    currentView = 'all';
    renderCategories();
    renderTasks();
  });
  container.appendChild(allTab);

  // Category tabs (the reserved Done category is rendered separately, last)
  for (const cat of state.categories) {
    if (cat.id === DONE_CATEGORY_ID) continue;
    const count = getTaskCountByCategory(cat.id);
    const tab = createTab(cat.name, cat.color, count, currentView === cat.id);
    tab.addEventListener('click', () => {
      currentView = cat.id;
      renderCategories();
      renderTasks();
    });
    tab.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(e, cat.id);
    });
    container.appendChild(tab);
  }

  // "+" button
  const addBtn = document.createElement('button');
  addBtn.className = 'tab-add';
  addBtn.innerHTML = '<i class="icon-plus"></i>';
  addBtn.addEventListener('click', () => showCategoryInput(container, addBtn));
  container.appendChild(addBtn);

  // Reserved "Done" tab — always last
  const doneCount = getDoneTasks().length;
  const doneTab = createTab('Done', '#6B7280', doneCount, currentView === DONE_CATEGORY_ID);
  doneTab.classList.add('tab-done');
  doneTab.addEventListener('click', () => {
    currentView = DONE_CATEGORY_ID;
    renderCategories();
    renderTasks();
  });
  container.appendChild(doneTab);
}

export function renderTasks() {
  const container = document.getElementById('task-list');
  if (!container) return;
  const dropIndicator = container.querySelector('.drop-indicator');
  container.innerHTML = '';

  const q = searchQuery;

  if (currentView === DONE_CATEGORY_ID) {
    renderDoneView(container, q);
  } else if (currentView === 'all') {
    // Group by category (Done is excluded — completed tasks live in the Done tab)
    for (const cat of state.categories) {
      if (cat.id === DONE_CATEGORY_ID) continue;
      const tasks = filterTasks(getTasksByCategory(cat.id), q);
      if (tasks.length === 0) continue;
      const group = renderGroup(cat.name, cat.color, tasks, cat.id);
      container.appendChild(group);
    }
    // Uncategorized tasks
    const uncategorized = filterTasks(
      state.tasks
        .filter(t => t.categoryId === null)
        .sort((a, b) => {
          if (a.completed !== b.completed) return a.completed ? 1 : -1;
          return a.order - b.order;
        }),
      q,
    );
    if (uncategorized.length > 0) {
      const group = renderGroup('Uncategorized', '#888', uncategorized, null);
      container.appendChild(group);
    }
    renderEmptyState(container, q);
  } else {
    // Single category view — wrap in a group for drag-and-drop targeting
    const tasks = filterTasks(getTasksByCategory(currentView), q);
    const incomplete = tasks.filter(t => !t.completed);
    const completed = tasks.filter(t => t.completed);

    const group = document.createElement('div');
    group.className = 'group';
    group.dataset.categoryId = currentView;

    for (const task of incomplete) {
      group.appendChild(renderTaskCard(task));
    }
    if (completed.length > 0) {
      const fadedDiv = document.createElement('div');
      fadedDiv.className = 'faded';
      for (const task of completed) {
        fadedDiv.appendChild(renderTaskCard(task));
      }
      group.appendChild(fadedDiv);
    }
    container.appendChild(group);
    renderEmptyState(container, q);
  }

  if (dropIndicator) container.appendChild(dropIndicator);
}

// Render the Done tab: completed tasks grouped by completion day, plus a
// Clear-completed action.
function renderDoneView(container, q) {
  const done = getDoneTasks();
  if (done.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No completed tasks yet.';
    container.appendChild(empty);
    return;
  }

  // Clear-completed bar
  const bar = document.createElement('div');
  bar.className = 'done-bar';
  const clearBtn = document.createElement('button');
  clearBtn.className = 'act del';
  clearBtn.innerHTML = '<i class="icon-trash-2"></i> Clear completed';
  clearBtn.addEventListener('click', () => {
    const removed = clearCompleted();
    pushUndo(`Cleared ${removed.length} completed task${removed.length === 1 ? '' : 's'}`, () => {
      state.tasks.push(...removed);
      emit(EVENTS.TASKS_CHANGED);
    });
  });
  bar.appendChild(clearBtn);
  container.appendChild(bar);

  const buckets = groupCompletedByDay();
  const sections = [
    ['Today', buckets.today],
    ['Yesterday', buckets.yesterday],
    ['Earlier', buckets.earlier],
  ];
  for (const [label, tasks] of sections) {
    const visible = filterTasks(tasks, q);
    if (visible.length === 0) continue;
    const group = renderGroup(label, '#6B7280', visible, DONE_CATEGORY_ID);
    container.appendChild(group);
  }
}

function renderEmptyState(container, q) {
  if (container.children.length > 0) return;
  const empty = document.createElement('div');
  empty.className = 'empty-state';
  empty.textContent = q ? `No tasks match “${q}”.` : 'No tasks here yet.';
  container.appendChild(empty);
}

export function renderTimer() {
  const display = document.getElementById('timer-display');
  const fill = document.getElementById('timer-fill');
  const btn = document.getElementById('timer-start-pause');

  if (!display || !fill || !btn) return;

  const remaining = getGlobalRemaining();
  const progress = getGlobalProgress();

  display.textContent = formatTime(remaining);
  fill.style.width = `${progress * 100}%`;

  // Danger state (< 5 min and running)
  const running = isGlobalRunning();
  if (remaining < 300000 && running) {
    fill.classList.remove('normal');
    fill.classList.add('danger');
    display.classList.add('danger');
  } else {
    fill.classList.remove('danger');
    fill.classList.add('normal');
    display.classList.remove('danger');
  }

  // Update start/pause button
  if (running) {
    btn.innerHTML = '<i class="icon-pause"></i> Pause';
  } else if (state.globalTimer.paused) {
    btn.innerHTML = '<i class="icon-play"></i> Resume';
  } else {
    btn.innerHTML = '<i class="icon-play"></i> Start';
  }
}

export function updateClock() {
  const clockEl = document.getElementById('clock');
  if (!clockEl) return;
  const formatter = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  clockEl.textContent = formatter.format(new Date());
}

// ── Internal: Task card rendering ──

function renderTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'card' + (expandedTaskIds.has(task.id) ? ' expanded' : '');
  card.dataset.taskId = task.id;

  // Card top
  const cardTop = document.createElement('div');
  cardTop.className = 'card-top';

  // Grip handle
  const grip = document.createElement('div');
  grip.className = 'grip';
  grip.innerHTML = '<i class="icon-grip-vertical"></i>';
  cardTop.appendChild(grip);

  // Checkbox
  const check = document.createElement('div');
  check.className = 'check' + (task.completed ? ' on' : '');
  if (task.completed) check.innerHTML = '<i class="icon-check"></i>';
  check.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasCompleted = task.completed;
    toggleTask(task.id);
    if (!wasCompleted) {
      clearAlarm(alarmNameForTask(task.id));
      pushUndo(`“${task.title}” completed`, () => toggleTask(task.id));
    }
  });
  cardTop.appendChild(check);

  // Card body
  const cardBody = document.createElement('div');
  cardBody.className = 'card-body';

  // Title
  const title = document.createElement('div');
  title.className = 'card-title' + (task.completed ? ' done' : '');
  title.textContent = task.title;
  title.addEventListener('dblclick', () => {
    title.contentEditable = 'true';
    title.focus();
    // Select all text
    const range = document.createRange();
    range.selectNodeContents(title);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);

    const saveTitle = () => {
      title.contentEditable = 'false';
      const newTitle = title.textContent.trim();
      if (newTitle && newTitle !== task.title) {
        updateTask(task.id, { title: newTitle });
      } else {
        title.textContent = task.title;
      }
    };
    title.addEventListener('blur', saveTitle, { once: true });
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        title.blur();
      }
      if (e.key === 'Escape') {
        title.textContent = task.title;
        title.contentEditable = 'false';
      }
    });
  });
  cardBody.appendChild(title);

  // Tags
  const tags = document.createElement('div');
  tags.className = 'tags';

  // Priority tag
  const priorityTag = document.createElement('div');
  const priorityClass = task.priority === 'high' ? 'high' : task.priority === 'low' ? 'low' : 'med';
  const priorityIcon = task.priority === 'high' ? 'icon-arrow-up' : task.priority === 'low' ? 'icon-arrow-down' : 'icon-minus';
  const priorityLabel = task.priority === 'high' ? 'High' : task.priority === 'low' ? 'Low' : 'Med';
  priorityTag.className = `tag ${priorityClass}`;
  priorityTag.innerHTML = `<i class="${priorityIcon}"></i> ${priorityLabel}`;
  tags.appendChild(priorityTag);

  // Timer tag (if timer exists)
  if (task.timer) {
    const timerTag = document.createElement('div');
    const taskRemaining = getTaskRemaining(task.id);
    const isRunning = task.timer.endTime && !task.timer.paused;
    const isPaused = task.timer.paused;
    timerTag.className = `timer-tag ${isRunning ? 'live' : 'idle'}`;
    timerTag.innerHTML = `<i class="icon-clock"></i> ${formatTime(taskRemaining)}`;
    timerTag.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isRunning) {
        pauseTaskTimer(task.id);
      } else if (isPaused) {
        resumeTaskTimer(task.id);
      } else if (task.timer.duration) {
        startTaskTimer(task.id, task.timer.duration);
      }
    });
    tags.appendChild(timerTag);
  }

  // Subtask count tag
  if (task.subtasks && task.subtasks.length > 0) {
    const subTag = document.createElement('div');
    subTag.className = 'meta-tag';
    const completed = getCompletedSubtaskCount(task);
    subTag.innerHTML = `<i class="icon-list-checks"></i> ${completed}/${task.subtasks.length}`;
    tags.appendChild(subTag);
  }

  // Due date tag
  if (task.dueDate) {
    const dateTag = document.createElement('div');
    dateTag.className = 'meta-tag';
    const dateStr = new Date(task.dueDate).toLocaleDateString();
    dateTag.innerHTML = `<i class="icon-calendar"></i> ${dateStr}`;
    tags.appendChild(dateTag);
  }

  // Overdue tag
  if (isOverdue(task)) {
    const overdueTag = document.createElement('div');
    overdueTag.className = 'meta-tag overdue';
    overdueTag.innerHTML = '<i class="icon-circle-alert"></i> Overdue';
    tags.appendChild(overdueTag);
  }

  cardBody.appendChild(tags);
  cardTop.appendChild(cardBody);

  // Expand icon
  const expandIcon = document.createElement('div');
  expandIcon.className = 'expand-icon';
  const isExpanded = expandedTaskIds.has(task.id);
  expandIcon.innerHTML = `<i class="${isExpanded ? 'icon-chevron-down' : 'icon-chevron-right'}"></i>`;
  expandIcon.addEventListener('click', (e) => {
    e.stopPropagation();
    if (expandedTaskIds.has(task.id)) {
      expandedTaskIds.delete(task.id);
    } else {
      expandedTaskIds.add(task.id);
    }
    renderTasks();
  });
  cardTop.appendChild(expandIcon);

  card.appendChild(cardTop);

  // Expanded detail
  if (isExpanded) {
    card.appendChild(renderExpandedTask(task));
  }

  // Make card draggable
  setupCardDraggable(card);

  return card;
}

function renderExpandedTask(task) {
  const detail = document.createElement('div');
  detail.className = 'card-detail';

  // Description (contenteditable)
  const desc = document.createElement('div');
  desc.className = 'description';
  desc.contentEditable = 'true';
  desc.textContent = task.description || '';
  desc.setAttribute('placeholder', 'Add a description...');
  desc.addEventListener('blur', () => {
    const newDesc = desc.textContent.trim();
    if (newDesc !== (task.description || '')) {
      updateTask(task.id, { description: newDesc });
    }
  });
  detail.appendChild(desc);

  // Due date input
  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.style.cssText = 'font-size:12px;padding:6px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-family:inherit;margin-bottom:12px;width:100%;';
  if (task.dueDate) {
    dateInput.value = new Date(task.dueDate).toISOString().split('T')[0];
  }
  dateInput.addEventListener('change', () => {
    const val = dateInput.value;
    updateTask(task.id, { dueDate: val ? new Date(val).getTime() : null });
    if (!val) clearAlarm(alarmNameForTask(task.id));
  });
  detail.appendChild(dateInput);

  // Timer controls
  const timerControls = document.createElement('div');
  timerControls.style.cssText = 'display:flex;gap:8px;align-items:center;margin-bottom:12px;';

  const timerInput = document.createElement('input');
  timerInput.type = 'number';
  timerInput.min = '1';
  timerInput.placeholder = 'Minutes';
  timerInput.style.cssText = 'width:80px;font-size:12px;padding:6px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-family:inherit;';
  if (task.timer?.duration) {
    timerInput.value = Math.round(task.timer.duration / 60000);
  }

  const timerBtn = document.createElement('button');
  timerBtn.className = 'btn primary';
  const taskRunning = task.timer?.endTime && !task.timer?.paused;
  const taskPaused = task.timer?.paused;
  if (taskRunning) {
    timerBtn.innerHTML = '<i class="icon-pause"></i> Pause';
  } else if (taskPaused) {
    timerBtn.innerHTML = '<i class="icon-play"></i> Resume';
  } else {
    timerBtn.innerHTML = '<i class="icon-play"></i> Start';
  }
  timerBtn.addEventListener('click', () => {
    if (taskRunning) {
      pauseTaskTimer(task.id);
    } else if (taskPaused) {
      resumeTaskTimer(task.id);
    } else {
      const mins = parseInt(timerInput.value, 10);
      if (mins > 0) {
        startTaskTimer(task.id, mins * 60000);
      }
    }
  });

  timerControls.appendChild(timerInput);
  timerControls.appendChild(timerBtn);
  detail.appendChild(timerControls);

  // Subtasks
  detail.appendChild(renderSubtasks(task));

  // Card actions
  const actions = document.createElement('div');
  actions.className = 'card-actions';

  // Date action
  if (task.dueDate) {
    const dateAct = document.createElement('button');
    dateAct.className = 'act';
    dateAct.innerHTML = `<i class="icon-calendar"></i> ${new Date(task.dueDate).toLocaleDateString()}`;
    actions.appendChild(dateAct);
  }

  // Duration action
  if (task.timer?.duration) {
    const durAct = document.createElement('button');
    durAct.className = 'act';
    durAct.innerHTML = `<i class="icon-timer"></i> ${formatDuration(task.timer.duration)}`;
    actions.appendChild(durAct);
  }

  // Delete action
  const delAct = document.createElement('button');
  delAct.className = 'act del';
  delAct.innerHTML = '<i class="icon-trash-2"></i> Delete';
  delAct.addEventListener('click', () => {
    // Replace with confirmation
    delAct.style.display = 'none';
    const confirmDiv = document.createElement('div');
    confirmDiv.style.cssText = 'display:flex;align-items:center;gap:6px;';

    const label = document.createElement('span');
    label.textContent = 'Delete this task?';
    label.style.cssText = 'font-size:11px;font-weight:600;color:var(--high);';

    const confirmBtn = document.createElement('button');
    confirmBtn.className = 'act del';
    confirmBtn.textContent = 'Confirm';
    confirmBtn.addEventListener('click', () => {
      const snapshot = { ...task, subtasks: [...task.subtasks] };
      clearAlarm(alarmNameForTask(task.id));
      deleteTask(task.id);
      pushUndo(`“${task.title}” deleted`, () => {
        state.tasks.push(snapshot);
        emit(EVENTS.TASKS_CHANGED);
      });
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'act';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => {
      confirmDiv.remove();
      delAct.style.display = '';
    });

    confirmDiv.appendChild(label);
    confirmDiv.appendChild(confirmBtn);
    confirmDiv.appendChild(cancelBtn);
    actions.appendChild(confirmDiv);
  });
  actions.appendChild(delAct);

  detail.appendChild(actions);
  return detail;
}

function renderSubtasks(task) {
  const subs = document.createElement('div');
  subs.className = 'subs';

  for (const sub of task.subtasks) {
    const subEl = document.createElement('div');
    subEl.className = 'sub';

    const box = document.createElement('div');
    box.className = 'sub-box' + (sub.completed ? ' on' : '');
    if (sub.completed) box.innerHTML = '<i class="icon-check"></i>';
    box.addEventListener('click', () => toggleSubtask(task.id, sub.id));

    const label = document.createElement('span');
    label.className = 'sub-label' + (sub.completed ? ' done' : '');
    label.textContent = sub.title;
    label.addEventListener('dblclick', () => {
      label.contentEditable = 'true';
      label.focus();
      const range = document.createRange();
      range.selectNodeContents(label);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);

      const saveLabel = () => {
        label.contentEditable = 'false';
        const newTitle = label.textContent.trim();
        if (newTitle && newTitle !== sub.title) {
          updateSubtask(task.id, sub.id, { title: newTitle });
        } else {
          label.textContent = sub.title;
        }
      };
      label.addEventListener('blur', saveLabel, { once: true });
      label.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          label.blur();
        }
        if (e.key === 'Escape') {
          label.textContent = sub.title;
          label.contentEditable = 'false';
        }
      });
    });

    const delBtn = document.createElement('button');
    delBtn.style.cssText = 'background:none;border:none;color:var(--text-tertiary);cursor:pointer;padding:2px;font-size:12px;margin-left:auto;';
    delBtn.innerHTML = '<i class="icon-x"></i>';
    delBtn.addEventListener('click', () => deleteSubtask(task.id, sub.id));

    subEl.appendChild(box);
    subEl.appendChild(label);
    subEl.appendChild(delBtn);
    subs.appendChild(subEl);
  }

  // Add subtask input
  const subAdd = document.createElement('div');
  subAdd.className = 'sub-add';
  subAdd.style.cssText = 'margin-top:6px;';
  const subInput = document.createElement('input');
  subInput.type = 'text';
  subInput.placeholder = 'Add subtask...';
  subInput.style.cssText = 'width:100%;font-size:12px;padding:5px 8px;border-radius:6px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-family:inherit;';
  subInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const title = subInput.value.trim();
      if (title) {
        addSubtask(task.id, title);
        subInput.value = '';
      }
    }
    if (e.key === 'Escape') {
      subInput.value = '';
      subInput.blur();
    }
  });
  subAdd.appendChild(subInput);
  subs.appendChild(subAdd);

  return subs;
}

// ── Internal: Category helpers ──

function createTab(name, color, count, isActive) {
  const tab = document.createElement('button');
  tab.className = 'tab' + (isActive ? ' active' : '');

  if (color) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.backgroundColor = color;
    tab.appendChild(dot);
  }

  const label = document.createTextNode(name);
  tab.appendChild(label);

  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = count;
  tab.appendChild(badge);

  return tab;
}

function showCategoryInput(container, addBtn) {
  // Replace "+" button with inline input
  addBtn.style.display = 'none';

  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Category name...';
  input.style.cssText = 'font-size:12px;padding:6px 10px;border-radius:8px;border:1px solid var(--accent-solid);background:var(--bg);color:var(--text);font-family:inherit;width:120px;outline:none;';
  container.appendChild(input);
  input.focus();

  const cleanup = () => {
    input.remove();
    addBtn.style.display = '';
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const name = input.value.trim();
      if (name) {
        addCategory(name);
      }
      cleanup();
    }
    if (e.key === 'Escape') {
      cleanup();
    }
  });

  input.addEventListener('blur', () => {
    // Short delay to allow Enter to fire first
    setTimeout(cleanup, 150);
  });
}

function showContextMenu(e, catId) {
  // Remove any existing context menu
  dismissContextMenu();

  const cat = state.categories.find(c => c.id === catId);
  if (!cat) return;

  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.style.left = `${e.clientX}px`;
  menu.style.top = `${e.clientY}px`;

  // Rename
  const renameItem = createMenuItem('icon-pencil', 'Rename');
  renameItem.addEventListener('click', () => {
    dismissContextMenu();
    promptRename(catId);
  });
  menu.appendChild(renameItem);

  // Change Color
  const colorItem = createMenuItem('icon-palette', 'Change Color');
  colorItem.addEventListener('click', () => {
    // Replace menu items with color swatches
    menu.innerHTML = '';
    const swatchRow = document.createElement('div');
    swatchRow.style.cssText = 'display:flex;gap:6px;padding:8px;flex-wrap:wrap;';
    for (const color of CATEGORY_COLORS) {
      const swatch = document.createElement('div');
      swatch.style.cssText = `width:24px;height:24px;border-radius:50%;background:${color};cursor:pointer;border:2px solid ${color === cat.color ? 'var(--text)' : 'transparent'};`;
      swatch.addEventListener('click', () => {
        updateCategory(catId, { color });
        dismissContextMenu();
      });
      swatchRow.appendChild(swatch);
    }
    menu.appendChild(swatchRow);
  });
  menu.appendChild(colorItem);

  // Delete
  const deleteItem = createMenuItem('icon-trash-2', 'Delete');
  deleteItem.classList.add('danger');
  deleteItem.addEventListener('click', () => {
    deleteCategory(catId);
    if (currentView === catId) {
      currentView = 'all';
    }
    dismissContextMenu();
  });
  menu.appendChild(deleteItem);

  document.body.appendChild(menu);

  // Dismiss on click outside or Escape
  const dismissHandler = (ev) => {
    if (!menu.contains(ev.target)) {
      dismissContextMenu();
      document.removeEventListener('click', dismissHandler);
    }
  };
  // Delay to avoid immediate dismiss from the right-click event
  setTimeout(() => document.addEventListener('click', dismissHandler), 0);

  const escHandler = (ev) => {
    if (ev.key === 'Escape') {
      dismissContextMenu();
      document.removeEventListener('keydown', escHandler);
    }
  };
  document.addEventListener('keydown', escHandler);
}

function dismissContextMenu() {
  const existing = document.querySelector('.context-menu');
  if (existing) existing.remove();
}

function createMenuItem(iconClass, label) {
  const item = document.createElement('button');
  item.className = 'context-menu-item';
  item.innerHTML = `<i class="${iconClass}"></i> ${label}`;
  return item;
}

function promptRename(catId) {
  const cat = state.categories.find(c => c.id === catId);
  if (!cat) return;

  // Find the tab for this category and make it editable
  const tabs = document.querySelectorAll('#category-tabs .tab');
  for (const tab of tabs) {
    // Find tab by matching text content (skipping dot and badge)
    const textNodes = Array.from(tab.childNodes).filter(n => n.nodeType === Node.TEXT_NODE);
    const tabText = textNodes.map(n => n.textContent).join('').trim();
    if (tabText === cat.name) {
      // Replace the text node with an input
      const input = document.createElement('input');
      input.type = 'text';
      input.value = cat.name;
      input.style.cssText = 'font-size:12px;padding:2px 6px;border-radius:4px;border:1px solid var(--accent-solid);background:var(--bg);color:var(--text);font-family:inherit;width:80px;outline:none;';

      // Replace text node
      for (const n of textNodes) {
        n.textContent = '';
      }
      tab.insertBefore(input, tab.querySelector('.badge'));
      input.focus();
      input.select();

      const save = () => {
        const newName = input.value.trim();
        if (newName && newName !== cat.name) {
          updateCategory(catId, { name: newName });
        } else {
          renderCategories();
        }
      };

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
        }
        if (e.key === 'Escape') {
          renderCategories();
        }
      });
      input.addEventListener('blur', save, { once: true });
      break;
    }
  }
}

// ── Internal: Group rendering ──

function renderGroup(name, color, tasks, categoryId = null) {
  const group = document.createElement('div');
  group.className = 'group';
  if (categoryId !== null) group.dataset.categoryId = categoryId;

  // Group label
  const label = document.createElement('div');
  label.className = 'group-label';

  const dot = document.createElement('div');
  dot.className = 'dot';
  dot.style.backgroundColor = color;
  label.appendChild(dot);

  const text = document.createTextNode(name);
  label.appendChild(text);

  const separator = document.createElement('span');
  label.appendChild(separator);

  group.appendChild(label);

  // Tasks: incomplete first, then completed in faded div
  const incomplete = tasks.filter(t => !t.completed);
  const completed = tasks.filter(t => t.completed);

  for (const task of incomplete) {
    group.appendChild(renderTaskCard(task));
  }

  if (completed.length > 0) {
    const fadedDiv = document.createElement('div');
    fadedDiv.className = 'faded';
    for (const task of completed) {
      fadedDiv.appendChild(renderTaskCard(task));
    }
    group.appendChild(fadedDiv);
  }

  return group;
}

// ── Internal: Add bar ──

function bindAddBar() {
  const input = document.getElementById('add-input');
  const submitBtn = document.getElementById('add-submit');
  const categoryBtn = document.getElementById('add-category-btn');
  const priorityBtn = document.getElementById('add-priority-btn');

  if (!input || !submitBtn) return;

  const submitTask = () => {
    const title = input.value.trim();
    if (!title) return;
    const categoryId = (currentView !== 'all') ? currentView : selectedCategoryId;
    addTask({ title, categoryId, priority: selectedPriority });
    input.value = '';
    selectedPriority = 'medium';
    selectedCategoryId = null;
    // Reset button appearances
    updateAddBarButtons();
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitTask();
  });
  submitBtn.addEventListener('click', submitTask);

  if (categoryBtn) {
    categoryBtn.addEventListener('click', () => toggleCategoryDropdown(categoryBtn));
  }
  if (priorityBtn) {
    priorityBtn.addEventListener('click', () => togglePriorityDropdown(priorityBtn));
  }
}

function toggleCategoryDropdown(btn) {
  // Dismiss any open priority dropdown
  const existingPriority = document.querySelector('.priority-dropdown');
  if (existingPriority) existingPriority.remove();

  // Remove existing dropdown
  const existing = document.querySelector('.add-dropdown');
  if (existing) { existing.remove(); return; }

  const dropdown = document.createElement('div');
  dropdown.className = 'add-dropdown';
  dropdown.style.cssText = 'position:absolute;bottom:100%;left:0;margin-bottom:4px;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:4px;box-shadow:0 8px 24px rgba(0,0,0,0.12);z-index:50;min-width:150px;';

  // None option
  const noneItem = document.createElement('button');
  noneItem.className = 'context-menu-item';
  noneItem.textContent = 'None';
  noneItem.addEventListener('click', () => {
    selectedCategoryId = null;
    dropdown.remove();
    updateAddBarButtons();
  });
  dropdown.appendChild(noneItem);

  for (const cat of state.categories) {
    const item = document.createElement('button');
    item.className = 'context-menu-item';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.backgroundColor = cat.color;
    item.appendChild(dot);
    item.appendChild(document.createTextNode(` ${cat.name}`));
    item.addEventListener('click', () => {
      selectedCategoryId = cat.id;
      dropdown.remove();
      updateAddBarButtons();
    });
    dropdown.appendChild(item);
  }

  btn.parentElement.style.position = 'relative';
  btn.parentElement.appendChild(dropdown);

  // Dismiss on click outside
  setTimeout(() => {
    const dismiss = (e) => {
      if (!dropdown.contains(e.target) && e.target !== btn) {
        dropdown.remove();
        document.removeEventListener('click', dismiss);
      }
    };
    document.addEventListener('click', dismiss);
  }, 0);
}

function togglePriorityDropdown(btn) {
  // Dismiss any open category dropdown
  const existingCategory = document.querySelector('.add-dropdown');
  if (existingCategory) existingCategory.remove();

  // Remove existing dropdown
  const existing = document.querySelector('.priority-dropdown');
  if (existing) { existing.remove(); return; }

  const dropdown = document.createElement('div');
  dropdown.className = 'priority-dropdown';
  dropdown.style.cssText = 'position:absolute;bottom:100%;right:0;margin-bottom:4px;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:4px;box-shadow:0 8px 24px rgba(0,0,0,0.12);z-index:50;min-width:120px;';

  const priorities = [
    { value: 'high', label: 'High', icon: 'icon-arrow-up' },
    { value: 'medium', label: 'Medium', icon: 'icon-minus' },
    { value: 'low', label: 'Low', icon: 'icon-arrow-down' },
  ];

  for (const p of priorities) {
    const item = document.createElement('button');
    item.className = 'context-menu-item';
    item.innerHTML = `<i class="${p.icon}"></i> ${p.label}`;
    if (p.value === selectedPriority) {
      item.style.fontWeight = '700';
    }
    item.addEventListener('click', () => {
      selectedPriority = p.value;
      dropdown.remove();
      updateAddBarButtons();
    });
    dropdown.appendChild(item);
  }

  btn.parentElement.style.position = 'relative';
  btn.parentElement.appendChild(dropdown);

  // Dismiss on click outside
  setTimeout(() => {
    const dismiss = (e) => {
      if (!dropdown.contains(e.target) && e.target !== btn) {
        dropdown.remove();
        document.removeEventListener('click', dismiss);
      }
    };
    document.addEventListener('click', dismiss);
  }, 0);
}

function updateAddBarButtons() {
  const categoryBtn = document.getElementById('add-category-btn');
  const priorityBtn = document.getElementById('add-priority-btn');

  if (categoryBtn) {
    if (selectedCategoryId) {
      const cat = state.categories.find(c => c.id === selectedCategoryId);
      if (cat) {
        categoryBtn.style.borderColor = cat.color;
        categoryBtn.style.color = cat.color;
      }
    } else {
      categoryBtn.style.borderColor = '';
      categoryBtn.style.color = '';
    }
  }

  if (priorityBtn) {
    if (selectedPriority === 'high') {
      priorityBtn.style.color = 'var(--high)';
    } else if (selectedPriority === 'low') {
      priorityBtn.style.color = 'var(--low)';
    } else {
      priorityBtn.style.color = '';
    }
  }
}

// ── Internal: Timer controls ──

function bindTimerControls() {
  const startPauseBtn = document.getElementById('timer-start-pause');
  const resetBtn = document.getElementById('timer-reset');
  const presetsContainer = document.getElementById('timer-presets');

  if (startPauseBtn) {
    startPauseBtn.addEventListener('click', () => {
      if (isGlobalRunning()) {
        pauseGlobalTimer();
      } else if (state.globalTimer.paused) {
        resumeGlobalTimer();
      } else {
        // Start with last duration or 25m default
        const duration = state.globalTimer.duration || 25 * 60000;
        startGlobalTimer(duration);
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => resetGlobalTimer());
  }

  if (presetsContainer) {
    const presetBtns = presetsContainer.querySelectorAll('.preset');
    for (const btn of presetBtns) {
      btn.addEventListener('click', (e) => {
        if (e.shiftKey) {
          // Show inline number input replacing presets row
          showCustomPresetInput(presetsContainer);
        } else {
          const minutes = parseInt(btn.dataset.minutes, 10);
          startGlobalTimer(minutes * 60000);
        }
      });
    }
  }
}

function showCustomPresetInput(container) {
  const originalHTML = container.innerHTML;
  container.innerHTML = '';

  const input = document.createElement('input');
  input.type = 'number';
  input.min = '1';
  input.placeholder = 'Minutes';
  input.style.cssText = 'width:80px;font-size:12px;padding:4px 10px;border-radius:6px;border:1px solid var(--accent-solid);background:var(--bg);color:var(--text);font-family:"JetBrains Mono",monospace;text-align:center;outline:none;';
  container.appendChild(input);
  input.focus();

  const restore = () => {
    container.innerHTML = originalHTML;
    // Re-bind preset buttons
    bindPresetButtons(container);
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const mins = parseInt(input.value, 10);
      if (mins > 0) {
        startGlobalTimer(mins * 60000);
      }
      restore();
    }
    if (e.key === 'Escape') {
      restore();
    }
  });

  input.addEventListener('blur', () => {
    setTimeout(restore, 150);
  });
}

function bindPresetButtons(container) {
  const presetBtns = container.querySelectorAll('.preset');
  for (const btn of presetBtns) {
    btn.addEventListener('click', (e) => {
      if (e.shiftKey) {
        showCustomPresetInput(container);
      } else {
        const minutes = parseInt(btn.dataset.minutes, 10);
        startGlobalTimer(minutes * 60000);
      }
    });
  }
}

// ── Internal: Theme ──

function bindThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;

  btn.addEventListener('mousedown', () => {
    longPressTriggered = false;
    longPressTimer = setTimeout(() => {
      longPressTriggered = true;
      showSettingsPopover();
    }, 500);
  });

  btn.addEventListener('mouseup', () => {
    clearTimeout(longPressTimer);
    if (!longPressTriggered) {
      handleThemeToggle();
    }
  });

  btn.addEventListener('mouseleave', () => {
    clearTimeout(longPressTimer);
  });
}

function handleThemeToggle() {
  const cycle = { system: 'light', light: 'dark', dark: 'system' };
  const next = cycle[state.settings.theme] || 'system';
  state.settings.theme = next;
  applyTheme(next);
  emit(EVENTS.SETTINGS_CHANGED);
}

function applyTheme(theme) {
  if (theme === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.dataset.theme = theme;
  }

  // Update icon
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    const iconMap = { light: 'icon-sun', dark: 'icon-moon', system: 'icon-monitor' };
    const iconClass = iconMap[theme] || 'icon-monitor';
    btn.innerHTML = `<i class="${iconClass}"></i>`;
  }
}

// ── Internal: Settings popover ──

function showSettingsPopover() {
  dismissSettingsPopover();

  const btn = document.getElementById('theme-toggle');
  if (!btn) return;

  const popover = document.createElement('div');
  popover.className = 'settings-popover';

  // Theme select
  const themeRow = document.createElement('div');
  themeRow.className = 'setting-row';
  const themeLabel = document.createElement('span');
  themeLabel.textContent = 'Theme';
  const themeSelect = document.createElement('select');
  themeSelect.style.cssText = 'font-size:12px;padding:4px 8px;border-radius:6px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-family:inherit;';
  for (const opt of ['system', 'light', 'dark']) {
    const option = document.createElement('option');
    option.value = opt;
    option.textContent = opt.charAt(0).toUpperCase() + opt.slice(1);
    if (opt === state.settings.theme) option.selected = true;
    themeSelect.appendChild(option);
  }
  themeSelect.addEventListener('change', () => {
    state.settings.theme = themeSelect.value;
    applyTheme(themeSelect.value);
    emit(EVENTS.SETTINGS_CHANGED);
  });
  themeRow.appendChild(themeLabel);
  themeRow.appendChild(themeSelect);
  popover.appendChild(themeRow);

  // Notifications checkbox
  const notifRow = document.createElement('div');
  notifRow.className = 'setting-row';
  const notifLabel = document.createElement('span');
  notifLabel.textContent = 'Notifications';
  const notifCheck = document.createElement('input');
  notifCheck.type = 'checkbox';
  notifCheck.checked = state.settings.notificationsEnabled;
  notifCheck.style.cssText = 'width:16px;height:16px;cursor:pointer;';
  notifCheck.addEventListener('change', () => {
    state.settings.notificationsEnabled = notifCheck.checked;
    emit(EVENTS.SETTINGS_CHANGED);
  });
  notifRow.appendChild(notifLabel);
  notifRow.appendChild(notifCheck);
  popover.appendChild(notifRow);

  // Default View select
  const viewRow = document.createElement('div');
  viewRow.className = 'setting-row';
  const viewLabel = document.createElement('span');
  viewLabel.textContent = 'Default View';
  const viewSelect = document.createElement('select');
  viewSelect.style.cssText = 'font-size:12px;padding:4px 8px;border-radius:6px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-family:inherit;';
  const allOption = document.createElement('option');
  allOption.value = 'all';
  allOption.textContent = 'All';
  if (state.settings.defaultView === 'all') allOption.selected = true;
  viewSelect.appendChild(allOption);
  for (const cat of state.categories) {
    if (cat.id === DONE_CATEGORY_ID) continue;
    const option = document.createElement('option');
    option.value = cat.id;
    option.textContent = cat.name;
    if (state.settings.defaultView === cat.id) option.selected = true;
    viewSelect.appendChild(option);
  }
  viewSelect.addEventListener('change', () => {
    state.settings.defaultView = viewSelect.value;
    emit(EVENTS.SETTINGS_CHANGED);
  });
  viewRow.appendChild(viewLabel);
  viewRow.appendChild(viewSelect);
  popover.appendChild(viewRow);

  // Data: export / import
  const dataRow = document.createElement('div');
  dataRow.className = 'setting-row';
  const dataLabel = document.createElement('span');
  dataLabel.textContent = 'Data';
  const dataBtns = document.createElement('div');
  dataBtns.style.cssText = 'display:flex;gap:6px;';

  const exportBtn = document.createElement('button');
  exportBtn.className = 'act';
  exportBtn.textContent = 'Export';
  exportBtn.addEventListener('click', exportData);

  const importBtn = document.createElement('button');
  importBtn.className = 'act';
  importBtn.textContent = 'Import';
  importBtn.addEventListener('click', importData);

  dataBtns.appendChild(exportBtn);
  dataBtns.appendChild(importBtn);
  dataRow.appendChild(dataLabel);
  dataRow.appendChild(dataBtns);
  popover.appendChild(dataRow);

  // Position the popover relative to the button
  const headerRight = btn.parentElement;
  headerRight.style.position = 'relative';
  headerRight.appendChild(popover);

  // Dismiss on click outside or Escape
  setTimeout(() => {
    const dismiss = (e) => {
      if (!popover.contains(e.target) && e.target !== btn) {
        dismissSettingsPopover();
        document.removeEventListener('click', dismiss);
        document.removeEventListener('keydown', escDismiss);
      }
    };
    const escDismiss = (e) => {
      if (e.key === 'Escape') {
        dismissSettingsPopover();
        document.removeEventListener('click', dismiss);
        document.removeEventListener('keydown', escDismiss);
      }
    };
    document.addEventListener('click', dismiss);
    document.addEventListener('keydown', escDismiss);
  }, 0);
}

function dismissSettingsPopover() {
  const existing = document.querySelector('.settings-popover');
  if (existing) existing.remove();
}

// ── Internal: Time formatting ──

function formatTime(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
