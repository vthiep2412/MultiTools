(() => {
  const CTRL_EVENT = '__spu_ctrl';
  const nativeAddListener = Document.prototype.addEventListener;
  const nativeDispatch = EventTarget.prototype.dispatchEvent;
  const NativeCustomEvent = globalThis.CustomEvent;

  const pingEvent = new NativeCustomEvent(CTRL_EVENT, { detail: 'ping', cancelable: true });
  if (!nativeDispatch.call(document, pingEvent)) {
    return;
  }

  const nativeToString = Function.prototype.toString;
  const maskedFns = new WeakMap();
  const maskNative = (fn, name) => {
    if (typeof fn === 'function') {
      maskedFns.set(fn, `function ${name || fn.name || ''}() { [native code] }`);
    }
    return fn;
  };
  const toStringProxy = ({
    toString() {
      if (maskedFns.has(this)) return maskedFns.get(this);
      return nativeToString.call(this);
    }
  }).toString;
  maskedFns.set(toStringProxy, 'function toString() { [native code] }');
  try {
    Object.defineProperty(Function.prototype, 'toString', {
      value: toStringProxy,
      configurable: true,
      writable: true
    });
  } catch {
    // Ignore if non-configurable.
  }

  const state = {
    enabled: true,
    cleaners: new Map(),
    docs: new Set(),
    styles: new Set(),
    hiddenEls: new Map(),
    pipHooked: false
  };

  const UPSELL_TEXT = 'You discovered a Premium feature';

  const injectStyles = (doc) => {
    if (!doc || !state.enabled) return;
    const head = doc.head || doc.documentElement;
    if (!head) return;
    for (const existing of state.styles) {
      if (existing.ownerDocument === doc && existing.isConnected) return;
    }

    const style = doc.createElement('style');
    style.textContent = `
      ._MzIqkUqvXnFzs6PC5GL {
        display: none !important;
      }
    `;
    head.appendChild(style);
    state.styles.add(style);
  };

  const pruneHiddenEls = () => {
    if (state.hiddenEls.size <= 32) return;
    for (const el of state.hiddenEls.keys()) {
      if (!el.isConnected) {
        state.hiddenEls.delete(el);
      }
    }
  };

  const hideElement = (el) => {
    if (!el || state.hiddenEls.has(el)) return;
    state.hiddenEls.set(el, {
      display: el.style.getPropertyValue('display'),
      priority: el.style.getPropertyPriority('display')
    });
    el.style.setProperty('display', 'none', 'important');
    pruneHiddenEls();
  };

  const checkUpsellSpan = (span) => {
    if (span?.textContent && span.textContent.includes(UPSELL_TEXT)) {
      const target = span.parentElement && span.parentElement.parentElement;
      if (target) hideElement(target);
    }
  };

  const hideUpsellInRoot = (root) => {
    if (!root || !state.enabled) return;
    if (root.nodeType === 1 && root.tagName === 'SPAN') {
      checkUpsellSpan(root);
      return;
    }
    if (typeof root.querySelectorAll === 'function') {
      const spans = root.querySelectorAll('span');
      for (const span of spans) {
        checkUpsellSpan(span);
      }
    }
  };

  const applyRemover = (doc) => {
    if (!state.enabled || !doc) return;
    injectStyles(doc);
    hideUpsellInRoot(doc);
  };

  const disconnectDocCleaner = (doc) => {
    const cleaner = state.cleaners.get(doc);
    if (!cleaner) return;
    cleaner.observer.disconnect();
    if (cleaner.rafId) {
      const win = doc.defaultView || window;
      win.cancelAnimationFrame(cleaner.rafId);
    }
    cleaner.pendingRoots.clear();
    state.cleaners.delete(doc);
  };

  const disconnectAllCleaners = () => {
    for (const doc of Array.from(state.cleaners.keys())) {
      disconnectDocCleaner(doc);
    }
  };

  const setupCleaner = (doc) => {
    if (!doc || !state.enabled) return;
    state.docs.add(doc);
    disconnectDocCleaner(doc);

    const start = () => {
      if (!state.enabled) return;
      setTimeout(() => {
        if (!state.enabled) return;
        disconnectDocCleaner(doc);
        applyRemover(doc);

        const targetNode = doc.documentElement || doc;
        if (!targetNode) return;

        const cleaner = {
          observer: null,
          pendingRoots: new Set(),
          rafId: 0
        };

        const flushAddedNodes = () => {
          cleaner.rafId = 0;
          if (!state.enabled) {
            cleaner.pendingRoots.clear();
            return;
          }
          const roots = Array.from(cleaner.pendingRoots);
          cleaner.pendingRoots.clear();
          injectStyles(doc);
          for (const root of roots) {
            if (root.isConnected) {
              hideUpsellInRoot(root);
            }
          }
        };

        const scheduleFlush = () => {
          if (cleaner.rafId || !state.enabled) return;
          const win = doc.defaultView || window;
          cleaner.rafId = win.requestAnimationFrame(flushAddedNodes);
        };

        cleaner.observer = new MutationObserver((mutations) => {
          if (!state.enabled) return;
          for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
              if (node.nodeType === 1) {
                cleaner.pendingRoots.add(node);
              }
            }
          }
          if (cleaner.pendingRoots.size > 0) {
            scheduleFlush();
          }
        });

        cleaner.observer.observe(targetNode, { childList: true, subtree: true });
        state.cleaners.set(doc, cleaner);
      }, 100);
    };

    if (doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
      start();
    }
  };

  const restoreDoc = (doc) => {
    if (!doc) return;
    try {
      for (const style of state.styles) {
        if (style.ownerDocument === doc) {
          style.remove();
          state.styles.delete(style);
        }
      }

      for (const [el, prev] of state.hiddenEls) {
        if (!el.isConnected) {
          state.hiddenEls.delete(el);
          continue;
        }
        if (el.ownerDocument !== doc) continue;
        if (prev.display) {
          el.style.setProperty('display', prev.display, prev.priority);
        } else {
          el.style.removeProperty('display');
        }
        state.hiddenEls.delete(el);
      }
    } catch {
      // Ignore closed PiP documents.
    }
  };

  const handlePipWindow = (pipWindow) => {
    if (!pipWindow || !pipWindow.document) return;
    if (state.enabled) {
      setupCleaner(pipWindow.document);
    }
  };

  const hookPip = () => {
    if (state.pipHooked || !('documentPictureInPicture' in window)) return;
    state.pipHooked = true;

    if (window.documentPictureInPicture.window) {
      handlePipWindow(window.documentPictureInPicture.window);
    }

    window.documentPictureInPicture.addEventListener('enter', (event) => {
      handlePipWindow(event.window);
    });

    const originalRequestWindow = window.documentPictureInPicture.requestWindow;
    if (typeof originalRequestWindow === 'function') {
      window.documentPictureInPicture.requestWindow = maskNative(
        ({
          async requestWindow(...args) {
            const pipWindow = await originalRequestWindow.apply(this, args);
            handlePipWindow(pipWindow);
            return pipWindow;
          }
        }).requestWindow,
        'requestWindow'
      );
    }
  };

  const controller = {
    enable() {
      state.enabled = true;
      disconnectAllCleaners();

      setupCleaner(document);
      hookPip();
      if (window.documentPictureInPicture?.window?.document) {
        setupCleaner(window.documentPictureInPicture.window.document);
      }
    },
    disable() {
      state.enabled = false;
      disconnectAllCleaners();

      for (const doc of state.docs) {
        restoreDoc(doc);
      }
      restoreDoc(document);
      if (window.documentPictureInPicture?.window?.document) {
        restoreDoc(window.documentPictureInPicture.window.document);
      }
      state.hiddenEls.clear();
    }
  };

  nativeAddListener.call(
    document,
    CTRL_EVENT,
    (event) => {
      if (event.detail === 'ping') {
        event.preventDefault();
        controller.enable();
      } else if (event.detail === 'disable') {
        controller.disable();
      }
    },
    true
  );
  controller.enable();
})();
