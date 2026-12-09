(() => {
  const STYLE_ID = 'sk9s';
  const HIDDEN_ATTR = 'data-sk9';
  const CONTROLLER_KEY = '__sk9';

  if (window[CONTROLLER_KEY]) {
    window[CONTROLLER_KEY].enable();
    return;
  }

  const state = {
    enabled: true,
    observers: new Set(),
    docs: new Set(),
    pipHooked: false
  };

  const injectStyles = (doc) => {
    if (!doc || !state.enabled) return;
    const head = doc.head || doc.documentElement;
    if (!head || doc.getElementById(STYLE_ID)) return;

    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      ._MzIqkUqvXnFzs6PC5GL {
        display: none !important;
      }
    `;
    head.appendChild(style);
  };

  const hideElement = (el) => {
    if (!el || el.getAttribute(HIDDEN_ATTR) === 'true') return;
    el.setAttribute(HIDDEN_ATTR, 'true');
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
      const style = doc.getElementById(STYLE_ID);
      if (style) style.remove();

      const hiddenEls = doc.querySelectorAll(`[${HIDDEN_ATTR}="true"]`);
      for (const el of hiddenEls) {
        el.removeAttribute(HIDDEN_ATTR);
        el.style.removeProperty('display');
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
      window.documentPictureInPicture.requestWindow = async function (...args) {
        const pipWindow = await originalRequestWindow.apply(this, args);
        handlePipWindow(pipWindow);
        return pipWindow;
      };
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

  Object.defineProperty(window, CONTROLLER_KEY, {
    value: controller,
    configurable: true,
    enumerable: false,
    writable: true
  });
  controller.enable();
})();
