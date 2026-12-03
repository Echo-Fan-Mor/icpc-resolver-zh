export function enableHudWindows(workspace) {
  const byShortcut = new Map();
  const stack = [];
  let drag;

  function updateStack() {
    const front = stack.findLast(window => !window.panel.hidden);
    stack.forEach((window, index) => {
      window.panel.style.zIndex = index + 1;
      window.panel.toggleAttribute('data-front', window === front);
    });
  }

  function raise(window) {
    if (stack.at(-1) === window) return;
    stack.splice(stack.indexOf(window), 1);
    stack.push(window);
    updateStack();
  }

  function place(window, x, y) {
    const area = workspace.getBoundingClientRect();
    const bounds = window.panel.getBoundingClientRect();
    const left = bounds.left - window.x;
    const top = bounds.top - window.y;
    const nextX = Math.max(area.left - left, Math.min(x, area.right - left - bounds.width));
    const nextY = Math.max(area.top - top, Math.min(y, area.bottom - top - bounds.height));
    if (nextX === window.x && nextY === window.y) return;
    window.x = nextX;
    window.y = nextY;
    window.panel.style.translate = `${nextX}px ${nextY}px`;
  }

  function stopDrag(pointerId) {
    if (!drag || drag.pointerId !== pointerId) return;
    const { window } = drag;
    drag = undefined;
    window.panel.removeAttribute('data-dragging');
    if (window.handle.hasPointerCapture(pointerId)) window.handle.releasePointerCapture(pointerId);
  }

  function toggle(window) {
    const { panel, button } = window;
    const open = panel.hidden;
    const hadFocus = panel.contains(document.activeElement);
    if (drag?.window === window) stopDrag(drag.pointerId);
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      place(window, window.x, window.y);
      raise(window);
      panel.focus({ preventScroll: true });
    } else if (hadFocus) {
      const target = button.getClientRects().length ? button : stack.findLast(item => !item.panel.hidden)?.panel;
      target?.focus({ preventScroll: true });
    }
    updateStack();
  }

  for (const button of document.querySelectorAll('.window-controls button')) {
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    const handle = panel.querySelector('[data-window-title]');
    const window = { panel, handle, button, x: 0, y: 0 };
    byShortcut.set(button.getAttribute('aria-keyshortcuts'), window);
    stack.push(window);

    button.addEventListener('click', () => toggle(window));
    panel.addEventListener('focusin', () => raise(window));
    panel.addEventListener('pointerdown', () => raise(window));
    handle.addEventListener('pointerdown', event => {
      if (drag || !event.isPrimary || event.button !== 0 || event.target.closest('button, a, input, select, textarea')) return;
      event.preventDefault();
      panel.focus({ preventScroll: true });
      drag = { window, pointerId: event.pointerId, x: window.x, y: window.y, startX: event.clientX, startY: event.clientY };
      panel.setAttribute('data-dragging', '');
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      place(window, drag.x + event.clientX - drag.startX, drag.y + event.clientY - drag.startY);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      handle.addEventListener(name, event => stopDrag(event.pointerId));
    }
  }
  updateStack();

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return;
    const window = byShortcut.get(event.key);
    if (!window) return;
    event.preventDefault();
    toggle(window);
  });

  const observer = new ResizeObserver(() => {
    for (const window of stack) {
      if (!window.panel.hidden) place(window, window.x, window.y);
    }
  });
  observer.observe(workspace);
}
