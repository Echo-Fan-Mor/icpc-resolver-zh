const DRAG_THRESHOLD = 8;
const interactive = 'button, a, input, select, textarea, [contenteditable]';

export function enableHudWindows(workspace) {
  const previewSlots = [...workspace.querySelectorAll('.dock-slot')];
  const entries = [...document.querySelectorAll('.window-controls button')].map(button => {
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    const title = document.getElementById(panel.getAttribute('aria-labelledby')).textContent;
    return { panel, title, button, handle: panel.querySelector('[data-window-title]'),
      focusButton: panel.querySelector('.window-focus'), shown: !panel.hidden };
  });

  let active = entries.find(entry => entry.panel.dataset.slot === 'main');
  let focused;
  let returnFocus;
  let drag;
  let preview;

  function render() {
    workspace.toggleAttribute('data-focused', Boolean(focused));
    for (const entry of entries) {
      const isFocused = entry === focused;
      const visible = focused ? isFocused : entry.shown;
      entry.panel.hidden = !visible;
      entry.panel.toggleAttribute('data-active', visible && entry === (focused ?? active));
      entry.button.setAttribute('aria-expanded', String(visible));
      entry.focusButton.setAttribute('aria-pressed', String(isFocused));
      entry.focusButton.setAttribute('aria-label', isFocused ? '退出聚焦' : `聚焦${entry.title}`);
      entry.focusButton.textContent = isFocused ? '退出聚焦' : '聚焦';
      entry.handle.title = focused ? '' : '拖动标题栏可切换固定槽位';
    }
  }

  function setActive(entry) {
    if (focused || active === entry) return;
    active = entry;
    render();
  }

  function slotAt(x, y) {
    return previewSlots.find(slot => {
      const box = slot.getBoundingClientRect();
      return x >= box.left && x < box.right && y >= box.top && y < box.bottom;
    });
  }

  function occupant(slot) {
    return entries.find(entry => entry.panel.dataset.slot === slot.dataset.slot);
  }

  function showPreview(slot) {
    if (slot === preview) return;
    preview?.removeAttribute('data-target');
    preview = slot;
    if (!preview) return;
    const other = occupant(preview);
    preview.firstElementChild.textContent = other === drag.entry ? '原槽位'
      : other.shown ? `松开与${other.title}交换` : '松开停靠';
    preview.setAttribute('data-target', '');
  }

  function cancelDrag() {
    if (!drag) return;
    const { entry, pointerId } = drag;
    drag = undefined;
    showPreview(undefined);
    workspace.removeAttribute('data-docking');
    entry.panel.removeAttribute('data-drag-source');
    if (entry.handle.hasPointerCapture(pointerId)) entry.handle.releasePointerCapture(pointerId);
  }

  function focusWindow(entry) {
    if (entry === focused) return;
    cancelDrag();
    if (entry && !focused) returnFocus = document.activeElement;
    focused = entry;
    render();
    if (focused) {
      if (!focused.panel.contains(document.activeElement)) focused.panel.focus({ preventScroll: true });
    } else {
      const target = returnFocus !== document.body && returnFocus?.getClientRects().length ? returnFocus : active?.panel;
      target?.focus({ preventScroll: true });
      returnFocus = undefined;
    }
  }

  function selectWindow(entry) {
    if (focused) {
      focusWindow(entry);
      return;
    }
    cancelDrag();
    const hadFocus = entry.panel.contains(document.activeElement);
    entry.shown = !entry.shown;
    if (entry.shown) active = entry;
    else if (active === entry) active = entries.find(item => item.shown);
    render();
    if (entry.shown) entry.panel.focus({ preventScroll: true });
    else if (hadFocus) {
      const target = entry.button.getClientRects().length ? entry.button : active?.panel;
      target?.focus({ preventScroll: true });
    }
  }

  for (const entry of entries) {
    entry.button.addEventListener('click', () => selectWindow(entry));
    entry.focusButton.addEventListener('click', () => focusWindow(focused === entry ? undefined : entry));
    entry.panel.addEventListener('focusin', () => setActive(entry));
    entry.panel.addEventListener('pointerdown', () => setActive(entry));
    entry.handle.addEventListener('pointerdown', event => {
      if (focused || drag || !event.isPrimary || event.button !== 0 || event.target.closest(interactive)) return;
      drag = { entry, pointerId: event.pointerId, x: event.clientX, y: event.clientY, started: false };
      entry.handle.setPointerCapture(event.pointerId);
    });
    entry.handle.addEventListener('lostpointercapture', event => {
      if (drag?.entry === entry && drag.pointerId === event.pointerId && event.target === entry.handle) cancelDrag();
    });
  }

  document.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.started) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_THRESHOLD) return;
      drag.started = true;
      drag.entry.panel.setAttribute('data-drag-source', '');
      workspace.setAttribute('data-docking', '');
    }
    showPreview(slotAt(event.clientX, event.clientY));
  });

  document.addEventListener('pointerup', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const entry = drag.entry;
    const slot = drag.started ? slotAt(event.clientX, event.clientY) : undefined;
    const other = slot && occupant(slot);
    cancelDrag();
    if (!other || other === entry) return;
    other.panel.dataset.slot = entry.panel.dataset.slot;
    entry.panel.dataset.slot = slot.dataset.slot;
    entry.panel.focus({ preventScroll: true });
  });

  document.addEventListener('pointercancel', event => {
    if (drag?.pointerId === event.pointerId) cancelDrag();
  });
  window.addEventListener('blur', cancelDrag);
  new ResizeObserver(cancelDrag).observe(workspace);

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return;
    if (event.key === 'Escape' && drag) cancelDrag();
    else if (event.key === 'Escape' && focused) focusWindow(undefined);
    else if (event.key.toLowerCase() === 'f' && (focused || active)) focusWindow(focused ? undefined : active);
    else {
      const entry = entries.find(item => item.button.getAttribute('aria-keyshortcuts') === event.key);
      if (!entry) return;
      selectWindow(entry);
    }
    event.preventDefault();
  });

  render();
}
