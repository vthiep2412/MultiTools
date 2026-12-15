/**
 * Isolated-world QOL unblocker that restores text selection, copy/cut, drag, and right-click
 * on pages that suppress them while maintaining zero MAIN-world or branded DOM signatures.
 */
(() => {
  const GUARD_SYM = Symbol.for('r8c.f');
  if (globalThis[GUARD_SYM]) return;
  Object.defineProperty(globalThis, GUARD_SYM, {
    value: true,
    configurable: false,
    enumerable: false,
    writable: false
  });

  const UNLOCKED_EVENTS = ['contextmenu', 'copy', 'cut', 'selectstart', 'dragstart'];
  const LISTENER_OPTS = { capture: true, passive: false };
  const CSS_RULES =
    '*, *::before, *::after { -webkit-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important; }';

  let active = false;
  let listenersAttached = false;
  let styleEl = null;
  let mountQueued = false;

  const COPY_GUARD_SYM = Symbol.for('r8c.cg');

  function attachListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    for (const type of UNLOCKED_EVENTS) {
      window.addEventListener(type, handleUnlockedEvent, LISTENER_OPTS);
    }
  }

  function detachListeners() {
    if (!listenersAttached) return;
    listenersAttached = false;
    for (const type of UNLOCKED_EVENTS) {
      window.removeEventListener(type, handleUnlockedEvent, LISTENER_OPTS);
    }
  }

  function handleUnlockedEvent(event) {
    if (!active) return;
    if (event.type === 'copy') {
      const copyGuard = globalThis[COPY_GUARD_SYM];
      if (typeof copyGuard === 'function') {
        try {
          copyGuard(event);
        } catch {
          // Keep copy unblocked if the guard hook throws.
        }
      }
    }
    event.stopImmediatePropagation();
  }

  function mountStyle() {
    if (!active) return;
    const container = document.head || document.documentElement;
    if (!container) {
      if (!mountQueued) {
        mountQueued = true;
        document.addEventListener(
          'readystatechange',
          () => {
            mountQueued = false;
            mountStyle();
          },
          { once: true }
        );
      }
      return;
    }

    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.textContent = CSS_RULES;
    }
    if (!styleEl.isConnected) {
      container.appendChild(styleEl);
    }
  }

  function unmountStyle() {
    if (styleEl && styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
  }

  function setEnabled(nextEnabled) {
    const enabled = Boolean(nextEnabled);
    if (enabled === active) {
      if (enabled) mountStyle();
      return;
    }
    active = enabled;

    if (enabled) {
      attachListeners();
      mountStyle();
    } else {
      detachListeners();
      unmountStyle();
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get('qol', (res) => {
      setEnabled(Boolean(res?.qol?.forceAllowCopy));
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local' && changes.qol) {
        setEnabled(Boolean(changes.qol.newValue?.forceAllowCopy));
      }
    });
  } else {
    setEnabled(true);
  }
})();
