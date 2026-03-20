// drag.js — HTML5 Drag API for task reorder within and across categories
import { moveTask, reorderTasks } from './tasks.js';
import { state } from './store.js';

let draggedTaskId = null;
let dropIndicator = null;

/**
 * Initialize drag-and-drop on the task list container.
 * Uses event delegation — attach once, works for dynamically rendered cards.
 */
export function initDragAndDrop(container) {
  // Create the drop indicator element once
  dropIndicator = document.createElement('div');
  dropIndicator.className = 'drop-indicator';
  dropIndicator.style.display = 'none';
  container.appendChild(dropIndicator);

  // Use event delegation on the container
  container.addEventListener('dragstart', handleDragStart);
  container.addEventListener('dragover', handleDragOver);
  container.addEventListener('dragenter', handleDragEnter);
  container.addEventListener('dragleave', handleDragLeave);
  container.addEventListener('drop', handleDrop);
  container.addEventListener('dragend', handleDragEnd);
}

/**
 * Set up a single card element as draggable.
 * Called by ui.js for each rendered task card.
 */
export function setupCardDraggable(card) {
  card.setAttribute('draggable', 'true');
}

// ── Event Handlers ──

function handleDragStart(e) {
  // Only start drag if it originates from a .grip element
  const grip = e.target.closest('.grip');
  if (!grip) {
    e.preventDefault();
    return;
  }

  const card = e.target.closest('.card[data-task-id]');
  if (!card) {
    e.preventDefault();
    return;
  }

  draggedTaskId = card.dataset.taskId;

  // Set data transfer
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', draggedTaskId);

  // Add visual feedback — defer so the drag image captures the original look
  requestAnimationFrame(() => {
    card.classList.add('dragging');
  });
}

function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';

  positionDropIndicator(e);
}

function handleDragEnter(e) {
  e.preventDefault();
}

function handleDragLeave(e) {
  // Hide indicator only when leaving the container entirely
  const container = e.currentTarget;
  const relatedTarget = e.relatedTarget;
  if (!container.contains(relatedTarget)) {
    hideDropIndicator();
  }
}

function handleDrop(e) {
  e.preventDefault();

  const taskId = e.dataTransfer.getData('text/plain');
  if (!taskId || !draggedTaskId) {
    cleanUp();
    return;
  }

  const { targetCard, insertBefore } = getDropTarget(e);
  const targetGroup = getTargetGroup(e);

  if (!targetGroup) {
    cleanUp();
    return;
  }

  const targetCategoryId = targetGroup.dataset.categoryId || null;
  const draggedTask = state.tasks.find(t => t.id === taskId);
  if (!draggedTask) {
    cleanUp();
    return;
  }

  const sourceCategoryId = draggedTask.categoryId;

  if (sourceCategoryId === targetCategoryId) {
    // Same category: reorder
    const orderedIds = getOrderedIds(targetGroup, taskId, targetCard, insertBefore);
    reorderTasks(targetCategoryId, orderedIds);
  } else {
    // Different category: move
    const newOrder = getInsertOrder(targetGroup, taskId, targetCard, insertBefore);
    moveTask(taskId, targetCategoryId, newOrder);
  }

  cleanUp();
}

function handleDragEnd() {
  cleanUp();
}

// ── Helpers ──

/**
 * Position the drop indicator above or below the hovered card.
 */
function positionDropIndicator(e) {
  const { targetCard, insertBefore } = getDropTarget(e);

  if (!targetCard) {
    hideDropIndicator();
    return;
  }

  // Don't show indicator on the dragged card itself
  if (targetCard.dataset.taskId === draggedTaskId) {
    hideDropIndicator();
    return;
  }

  showDropIndicator();

  if (insertBefore) {
    targetCard.parentNode.insertBefore(dropIndicator, targetCard);
  } else {
    // Insert after the target card
    const nextSibling = targetCard.nextElementSibling;
    if (nextSibling) {
      targetCard.parentNode.insertBefore(dropIndicator, nextSibling);
    } else {
      targetCard.parentNode.appendChild(dropIndicator);
    }
  }
}

/**
 * Determine which card the cursor is over and whether it's in the top or bottom half.
 */
function getDropTarget(e) {
  const cards = getAllVisibleCards(e.currentTarget);
  let targetCard = null;
  let insertBefore = true;

  for (const card of cards) {
    // Skip the dragged card
    if (card.dataset.taskId === draggedTaskId) continue;
    // Skip completed/faded cards
    if (card.closest('.faded')) continue;

    const rect = card.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;

    if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
      targetCard = card;
      insertBefore = e.clientY < midY;
      break;
    }
  }

  // If no card matched (cursor between cards or at edges), find nearest
  if (!targetCard) {
    let minDist = Infinity;
    for (const card of cards) {
      if (card.dataset.taskId === draggedTaskId) continue;
      if (card.closest('.faded')) continue;

      const rect = card.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const dist = Math.abs(e.clientY - midY);

      if (dist < minDist) {
        minDist = dist;
        targetCard = card;
        insertBefore = e.clientY < midY;
      }
    }
  }

  return { targetCard, insertBefore };
}

/**
 * Determine the target .group container from the event.
 */
function getTargetGroup(e) {
  // Try from the element under the cursor
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el) return null;

  // Walk up to find a .group element
  const group = el.closest('.group[data-category-id]');
  if (group) return group;

  // Fallback: find the group from the drop target card
  const card = el.closest('.card[data-task-id]');
  if (card) {
    return card.closest('.group[data-category-id]') || card.closest('.group');
  }

  // Last fallback: find any group in the container
  return el.closest('.group') || null;
}

/**
 * Get all visible .card elements in the container.
 */
function getAllVisibleCards(container) {
  return Array.from(container.querySelectorAll('.card[data-task-id]'));
}

/**
 * Build the new ordered ID array for same-category reorder.
 */
function getOrderedIds(group, draggedId, targetCard, insertBefore) {
  // Get current card order from the DOM (excluding completed/faded cards)
  const cards = Array.from(group.querySelectorAll(':scope > .card[data-task-id]'));
  const ids = cards.map(c => c.dataset.taskId).filter(id => id !== draggedId);

  if (!targetCard) {
    // Append at end
    ids.push(draggedId);
    return ids;
  }

  const targetId = targetCard.dataset.taskId;
  const targetIdx = ids.indexOf(targetId);

  if (targetIdx === -1) {
    ids.push(draggedId);
    return ids;
  }

  if (insertBefore) {
    ids.splice(targetIdx, 0, draggedId);
  } else {
    ids.splice(targetIdx + 1, 0, draggedId);
  }

  return ids;
}

/**
 * Calculate the order position for cross-category move.
 */
function getInsertOrder(group, draggedId, targetCard, insertBefore) {
  const cards = Array.from(group.querySelectorAll(':scope > .card[data-task-id]'));
  const ids = cards.map(c => c.dataset.taskId).filter(id => id !== draggedId);

  if (!targetCard || ids.length === 0) {
    return 0;
  }

  const targetId = targetCard.dataset.taskId;
  const targetIdx = ids.indexOf(targetId);

  if (targetIdx === -1) {
    return ids.length;
  }

  return insertBefore ? targetIdx : targetIdx + 1;
}

function showDropIndicator() {
  if (dropIndicator) {
    dropIndicator.style.display = 'block';
  }
}

function hideDropIndicator() {
  if (dropIndicator) {
    dropIndicator.style.display = 'none';
  }
}

function cleanUp() {
  // Remove .dragging class from all cards
  const dragging = document.querySelectorAll('.card.dragging');
  dragging.forEach(card => card.classList.remove('dragging'));

  // Hide drop indicator and move it back to the container
  hideDropIndicator();
  if (dropIndicator && dropIndicator.parentNode) {
    const container = document.getElementById('task-list');
    if (container && dropIndicator.parentNode !== container) {
      container.appendChild(dropIndicator);
    }
  }

  // Reset state
  draggedTaskId = null;
}
