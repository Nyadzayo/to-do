// toast.js — transient "undo" toast. One active toast at a time.
// Pure DOM; no app-state coupling. Label is rendered via textContent (XSS-safe).

let container = null;
let activeTimer = null;
let activeEl = null;

function ensureContainer() {
  if (container && document.body.contains(container)) return container;
  container = document.createElement('div');
  container.className = 'toast-container';
  container.setAttribute('role', 'status');
  container.setAttribute('aria-live', 'polite');
  document.body.appendChild(container);
  return container;
}

function dismiss() {
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
  if (activeEl) {
    activeEl.remove();
    activeEl = null;
  }
}

/**
 * Show an undo toast.
 * @param {string} label   Human text, e.g. "'Pay rent' completed".
 * @param {() => void} undoFn  Invoked if the user clicks Undo.
 * @param {{ timeout?: number }} [opts]
 */
export function pushUndo(label, undoFn, opts = {}) {
  const timeout = typeof opts.timeout === 'number' ? opts.timeout : 5000;
  // Replacing an existing toast simply commits it (no undo fired).
  dismiss();

  const root = ensureContainer();
  const toast = document.createElement('div');
  toast.className = 'toast';

  const text = document.createElement('span');
  text.className = 'toast-label';
  text.textContent = label;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'toast-undo';
  btn.textContent = 'Undo';
  btn.addEventListener('click', () => {
    dismiss();
    try {
      undoFn();
    } catch (e) {
      console.error('Undo failed:', e);
    }
  });

  toast.appendChild(text);
  toast.appendChild(btn);
  root.appendChild(toast);
  activeEl = toast;

  activeTimer = setTimeout(dismiss, timeout);
}

export function dismissToast() {
  dismiss();
}

/** Show a transient message with no action button. */
export function notify(message, opts = {}) {
  const timeout = typeof opts.timeout === 'number' ? opts.timeout : 4000;
  dismiss();
  const root = ensureContainer();
  const toast = document.createElement('div');
  toast.className = 'toast';
  const text = document.createElement('span');
  text.className = 'toast-label';
  text.textContent = message;
  toast.appendChild(text);
  root.appendChild(toast);
  activeEl = toast;
  activeTimer = setTimeout(dismiss, timeout);
}
