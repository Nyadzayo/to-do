// Service worker: panel behavior, alarm management, notifications

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

// Handle messages from side panel
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'set-alarm') {
    chrome.alarms.create(msg.name, { when: msg.when });
  } else if (msg.type === 'clear-alarm') {
    chrome.alarms.clear(msg.name);
  }
});

// Read tasks from a storage area, reconstructing chunked arrays if needed.
async function readTasks(area) {
  const tasksResult = await area.get('tf_tasks');
  let tasks = tasksResult.tf_tasks || [];
  if (tasks === '__chunked__') {
    const countResult = await area.get('tf_tasks_count');
    const count = countResult.tf_tasks_count || 0;
    tasks = [];
    for (let i = 0; i < count; i++) {
      const chunkResult = await area.get(`tf_tasks_${i}`);
      tasks.push(...(chunkResult[`tf_tasks_${i}`] || []));
    }
  }
  return Array.isArray(tasks) ? tasks : [];
}

// Handle alarm fires
chrome.alarms.onAlarm.addListener(async (alarm) => {
  // Notify the panel (may fail if closed)
  try {
    await chrome.runtime.sendMessage({ type: 'alarm-fired', name: alarm.name });
  } catch (e) {
    // Panel is closed — handle notification here
  }

  // Determine correct storage area first
  const syncMode = await chrome.storage.sync.get('tf_storage_mode');
  let area = chrome.storage.sync;
  if (syncMode.tf_storage_mode === 'local') {
    area = chrome.storage.local;
  } else {
    const localMode = await chrome.storage.local.get('tf_storage_mode');
    if (localMode.tf_storage_mode === 'local') area = chrome.storage.local;
  }

  // Read settings from the correct area
  const settingsResult = await area.get('tf_settings');
  const settings = settingsResult.tf_settings;

  if (!settings?.notificationsEnabled) return;

  let title, message;
  if (alarm.name === 'session-timer') {
    // Read timer to get duration
    const timerResult = await area.get('tf_timer');
    const timer = timerResult.tf_timer;
    const durationMin = timer?.duration ? Math.round(timer.duration / 60000) : '?';
    title = 'Session Complete';
    message = `You worked for ${durationMin} minutes.`;
  } else if (alarm.name.startsWith('task-')) {
    const taskId = alarm.name.replace('task-', '');
    const task = (await readTasks(area)).find(t => t.id === taskId);
    title = "Time's Up";
    message = task ? `Time's up for: ${task.title}` : 'Task timer complete.';
  } else if (alarm.name.startsWith('due_')) {
    const taskId = alarm.name.slice('due_'.length);
    const task = (await readTasks(area)).find(t => t.id === taskId);
    // Skip if the task was completed or deleted before the alarm fired.
    if (!task || task.completed || task.categoryId === 'done') return;
    title = 'Task due';
    message = `"${task.title}" is due.`;
  } else {
    return;
  }

  const notifId = `taskflow-${alarm.name}-${Date.now()}`;
  chrome.notifications.create(notifId, {
    type: 'basic',
    iconUrl: 'icons/icon-128.png',
    title,
    message,
  });
});

// Open side panel when notification clicked
chrome.notifications.onClicked.addListener(async (notifId) => {
  if (!notifId.startsWith('taskflow-')) return;
  try {
    const window = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: window.id });
  } catch (e) {
    console.warn('Could not open side panel from notification click:', e);
  }
  chrome.notifications.clear(notifId);
});
