// app.js — Entry point: wires storage, UI, and timers together
import { load, subscribe } from './storage.js';
import { initUI } from './ui.js';

async function init() {
  // 1. Load persisted data into store
  await load();

  // 2. Subscribe storage to auto-persist on changes
  subscribe();

  // 3. Initialize UI — renders all sections, binds event listeners, starts timers and clock
  initUI();
}

init().catch(err => console.error('TaskFlow init failed:', err));
