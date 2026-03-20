// timer.js — Global session timer + per-task countdown timers
// Sends messages to background.js for chrome.alarms management.
// Updates store and emits events for UI.
//
// PLATFORM NOTE: chrome.alarms has a ~30s minimum delay in production.
// For timers < 30s remaining (e.g. after resume), the setInterval tick
// loop serves as the primary expiry detector. Alarms are a backup for
// when the panel is closed.

import { state, emit, EVENTS } from './store.js';

let tickInterval = null;
let onTickCallback = null;

// --- Public API ---

export function initTimers(onTick) {
  onTickCallback = onTick;
  // Start tick loop if any timer is running
  if (isGlobalRunning() || getRunningTaskTimer()) {
    startTicking();
  }
  // Listen for alarm-fired messages from background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'alarm-fired') {
      handleAlarmFired(msg.name);
    }
  });
}

// --- Global Timer ---

export function startGlobalTimer(durationMs) {
  const endTime = Date.now() + durationMs;
  state.globalTimer.endTime = endTime;
  state.globalTimer.duration = durationMs;
  state.globalTimer.paused = false;
  state.globalTimer.pausedRemaining = null;
  sendAlarm('set-alarm', 'session-timer', endTime);
  emit(EVENTS.TIMER_UPDATED);
  startTicking();
}

export function pauseGlobalTimer() {
  if (!state.globalTimer.endTime || state.globalTimer.paused) return;
  const remaining = state.globalTimer.endTime - Date.now();
  state.globalTimer.pausedRemaining = Math.max(0, remaining);
  state.globalTimer.paused = true;
  state.globalTimer.endTime = null;
  sendAlarm('clear-alarm', 'session-timer');
  emit(EVENTS.TIMER_UPDATED);
  maybeStopTicking();
}

export function resumeGlobalTimer() {
  if (!state.globalTimer.paused || !state.globalTimer.pausedRemaining) return;
  const endTime = Date.now() + state.globalTimer.pausedRemaining;
  state.globalTimer.endTime = endTime;
  state.globalTimer.paused = false;
  state.globalTimer.pausedRemaining = null;
  sendAlarm('set-alarm', 'session-timer', endTime);
  emit(EVENTS.TIMER_UPDATED);
  startTicking();
}

export function resetGlobalTimer() {
  state.globalTimer.endTime = null;
  state.globalTimer.duration = null;
  state.globalTimer.paused = false;
  state.globalTimer.pausedRemaining = null;
  sendAlarm('clear-alarm', 'session-timer');
  emit(EVENTS.TIMER_UPDATED);
  maybeStopTicking();
}

export function isGlobalRunning() {
  return state.globalTimer.endTime !== null && !state.globalTimer.paused;
}

export function getGlobalRemaining() {
  if (state.globalTimer.paused) return state.globalTimer.pausedRemaining || 0;
  if (!state.globalTimer.endTime) return 0;
  return Math.max(0, state.globalTimer.endTime - Date.now());
}

export function getGlobalProgress() {
  if (!state.globalTimer.duration) return 0;
  const elapsed = state.globalTimer.duration - getGlobalRemaining();
  return Math.min(1, elapsed / state.globalTimer.duration);
}

// --- Per-Task Timer ---

export function startTaskTimer(taskId, durationMs) {
  // Pause any currently running task timer
  const running = getRunningTaskTimer();
  if (running && running.id !== taskId) {
    pauseTaskTimer(running.id);
  }

  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;

  const endTime = Date.now() + durationMs;
  task.timer = {
    duration: durationMs,
    endTime,
    paused: false,
    pausedRemaining: null,
  };
  sendAlarm('set-alarm', `task-${taskId}`, endTime);
  emit(EVENTS.TASKS_CHANGED);
  startTicking();
}

export function pauseTaskTimer(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task?.timer || task.timer.paused) return;
  const remaining = Math.max(0, task.timer.endTime - Date.now());
  task.timer.pausedRemaining = remaining;
  task.timer.paused = true;
  task.timer.endTime = null;
  sendAlarm('clear-alarm', `task-${taskId}`);
  emit(EVENTS.TASKS_CHANGED);
  maybeStopTicking();
}

export function resumeTaskTimer(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task?.timer || !task.timer.paused) return;

  // Pause any other running timer first
  const running = getRunningTaskTimer();
  if (running && running.id !== taskId) {
    pauseTaskTimer(running.id);
  }

  const endTime = Date.now() + task.timer.pausedRemaining;
  task.timer.endTime = endTime;
  task.timer.paused = false;
  task.timer.pausedRemaining = null;
  sendAlarm('set-alarm', `task-${taskId}`, endTime);
  emit(EVENTS.TASKS_CHANGED);
  startTicking();
}

export function getRunningTaskTimer() {
  return state.tasks.find(t => t.timer?.endTime && !t.timer.paused) || null;
}

export function getTaskRemaining(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task?.timer) return 0;
  if (task.timer.paused) return task.timer.pausedRemaining || 0;
  if (!task.timer.endTime) return 0;
  return Math.max(0, task.timer.endTime - Date.now());
}

// --- Internals ---

function startTicking() {
  if (tickInterval) return;
  tickInterval = setInterval(() => {
    if (onTickCallback) onTickCallback();
    // Check if global timer expired (in case alarm message was missed)
    if (isGlobalRunning() && getGlobalRemaining() <= 0) {
      handleAlarmFired('session-timer');
    }
    // Check task timers
    const running = getRunningTaskTimer();
    if (running && getTaskRemaining(running.id) <= 0) {
      handleAlarmFired(`task-${running.id}`);
    }
  }, 1000);
}

function maybeStopTicking() {
  if (!isGlobalRunning() && !getRunningTaskTimer()) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
}

function handleAlarmFired(name) {
  if (name === 'session-timer') {
    resetGlobalTimer();
    // UI will handle visual notification via event
  } else if (name.startsWith('task-')) {
    const taskId = name.replace('task-', '');
    const task = state.tasks.find(t => t.id === taskId);
    if (task?.timer) {
      task.timer.endTime = null;
      task.timer.paused = false;
      task.timer.pausedRemaining = null;
      // Keep duration so user can restart
      emit(EVENTS.TASKS_CHANGED);
    }
  }
  maybeStopTicking();
}

function sendAlarm(type, name, when) {
  try {
    chrome.runtime.sendMessage({ type, name, when });
  } catch (e) {
    // Service worker may not be ready
    console.warn('Failed to send alarm message:', e);
  }
}
