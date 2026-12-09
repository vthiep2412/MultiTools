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
    observers: new Set(),
    docs: new Set(),
    styles: new Set(),
    hiddenEls: new Map(),
    pipHooked: false
  };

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

  const hideElement = (el) => {
    if (!el || state.hiddenEls.has(el)) return;
    state.hiddenEls.set(el, {
      display: el.style.getPropertyValue('display'),
      priority: el.style.getPropertyPriority('display')
    });
    el.style.setProperty('display', 'none', 'important');
  };

  const hideByClass = (doc) => {
    if (!doc || !state.enabled) return;
    const elements = doc.querySelectorAll('._MzIqkUqvXnFzs6PC5GL');
    for (const el of elements) {
      hideElement(el);
    }
  };

  const hideUpsellByText = (doc) => {
    if (!doc || !state.enabled) return;
    const spans = doc.querySelectorAll('span');
    for (const span of spans) {
      if (span.textContent && span.textContent.includes('You discovered a Premium feature')) {
        const target = span.parentElement && span.parentElement.parentElement;
        if (target) hideElement(target);
      }
    }
  };

  const applyRemover = (doc) => {
    if (!state.enabled) return;
    injectStyles(doc);
    hideByClass(doc);
    hideUpsellByText(doc);
  };

  const setupCleaner = (doc) => {
    if (!doc || !state.enabled) return;
    state.docs.add(doc);

    const start = () => {
      if (!state.enabled) return;
      setTimeout(() => {
        if (!state.enabled) return;
        applyRemover(doc);

        const observer = new MutationObserver(() => {
          applyRemover(doc);
        });

        const targetNode = doc.documentElement || doc;
        if (targetNode) {
          observer.observe(targetNode, { childList: true, subtree: true });
          state.observers.add(observer);
        }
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
      for (const observer of state.observers) {
        observer.disconnect();
      }
      state.observers.clear();

      setupCleaner(document);
      hookPip();
      if (window.documentPictureInPicture?.window?.document) {
        setupCleaner(window.documentPictureInPicture.window.document);
      }
    },
    disable() {
      state.enabled = false;
      for (const observer of state.observers) {
        observer.disconnect();
      }
      state.observers.clear();

      for (const doc of state.docs) {
        restoreDoc(doc);
      }
      restoreDoc(document);
      if (window.documentPictureInPicture?.window?.document) {
        restoreDoc(window.documentPictureInPicture.window.document);
      }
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
