(() => {
  const CTRL_KEY = Symbol.for('mt.bu.ctrl');
  if (globalThis[CTRL_KEY]) {
    globalThis[CTRL_KEY].enable();
    return;
  }

  const MAX_BLUR_PX = 2.5;
  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'META',
    'LINK',
    'HEAD',
    'TITLE',
    'NOSCRIPT',
    'BR',
    'PATH',
    'DEFS',
    'CLIPPATH',
    'LINEARGRADIENT',
    'RADIALGRADIENT',
    'STOP',
    'MASK',
    'SYMBOL',
    'METADATA'
  ]);
  const BLUR_FN_RE = /blur\(\s*([0-9]*\.?[0-9]+)\s*(px|rem|em)?\s*\)/gi;

  let enabled = false;
  let isApplying = false;
  let rafId = 0;
  let observer = null;
  let visibilityBound = false;
  const pendingEls = new Set();
  const modified = new Map();

  const parseBlurPx = (numStr, unit) => {
    const num = Number.parseFloat(numStr);
    if (!Number.isFinite(num)) return 0;
    if (unit === 'rem' || unit === 'em') return num * 16;
    return num;
  };

  const stripBlurOverLimit = (value) => {
    if (!value || value === 'none') return null;
    BLUR_FN_RE.lastIndex = 0;
    let hasExcessiveBlur = false;
    const cleaned = value.replace(BLUR_FN_RE, (full, numStr, unit) => {
      if (parseBlurPx(numStr, unit) > MAX_BLUR_PX) {
        hasExcessiveBlur = true;
        return '';
      }
      return full;
    });
    if (!hasExcessiveBlur) return null;
    const normalized = cleaned.replace(/\s+/g, ' ').trim();
    return normalized || 'none';
  };

  const saveOriginalStyles = (el) => {
    if (modified.has(el)) return;
    modified.set(el, {
      filter: el.style.getPropertyValue('filter'),
      filterPriority: el.style.getPropertyPriority('filter'),
      backdropFilter: el.style.getPropertyValue('backdrop-filter'),
      backdropFilterPriority: el.style.getPropertyPriority('backdrop-filter'),
      webkitBackdropFilter: el.style.getPropertyValue('-webkit-backdrop-filter'),
      webkitBackdropFilterPriority: el.style.getPropertyPriority('-webkit-backdrop-filter')
    });
  };

  const readElementUpdate = (el) => {
    if (!el || !el.isConnected || el.nodeType !== 1 || SKIP_TAGS.has(el.tagName)) {
      return null;
    }
    let computed;
    try {
      computed = getComputedStyle(el);
    } catch {
      return null;
    }

    const nextFilter = stripBlurOverLimit(computed.filter);
    const nextBackdrop = stripBlurOverLimit(
      computed.backdropFilter || computed.webkitBackdropFilter
    );
    if (nextFilter === null && nextBackdrop === null) return null;
    return { el, nextFilter, nextBackdrop };
  };

  const flushPending = () => {
    rafId = 0;
    if (!enabled || document.hidden || pendingEls.size === 0) return;

    if (modified.size > 64) {
      for (const el of modified.keys()) {
        if (!el.isConnected) modified.delete(el);
      }
    }

    const batch = Array.from(pendingEls);
    pendingEls.clear();

    // Read phase: measure all pending nodes before writing styles to avoid interleaved layout thrash.
    const updates = [];
    for (const el of batch) {
      const update = readElementUpdate(el);
      if (update) updates.push(update);
    }

    if (updates.length === 0) return;

    // Write phase: apply inline overrides and discard synchronous self-mutations from the observer queue.
    isApplying = true;
    try {
      for (const { el, nextFilter, nextBackdrop } of updates) {
        saveOriginalStyles(el);
        if (nextFilter !== null) {
          el.style.setProperty('filter', nextFilter, 'important');
        }
        if (nextBackdrop !== null) {
          el.style.setProperty('backdrop-filter', nextBackdrop, 'important');
          el.style.setProperty('-webkit-backdrop-filter', nextBackdrop, 'important');
        }
      }
    } finally {
      observer?.takeRecords();
      isApplying = false;
    }
  };

  const scheduleFlush = () => {
    if (!enabled || document.hidden || rafId) return;
    rafId = requestAnimationFrame(flushPending);
  };

  const onVisibilityChange = () => {
    if (!document.hidden && enabled && pendingEls.size > 0) {
      scheduleFlush();
    }
  };

  const queueElement = (el) => {
    if (!el || el.nodeType !== 1 || SKIP_TAGS.has(el.tagName)) return;
    pendingEls.add(el);
  };

  const queueSubtree = (root) => {
    if (!root) return;
    if (root.nodeType === 1) {
      queueElement(root);
    }
    if (typeof root.querySelectorAll === 'function') {
      const descendants = root.querySelectorAll('*');
      for (const el of descendants) {
        queueElement(el);
      }
    }
  };

  const restoreProp = (el, prop, value, priority) => {
    if (value) {
      el.style.setProperty(prop, value, priority);
    } else {
      el.style.removeProperty(prop);
    }
  };

  const restoreAll = () => {
    isApplying = true;
    try {
      for (const [el, prev] of modified) {
        if (!el || !el.style) continue;
        restoreProp(el, 'filter', prev.filter, prev.filterPriority);
        restoreProp(el, 'backdrop-filter', prev.backdropFilter, prev.backdropFilterPriority);
        restoreProp(
          el,
          '-webkit-backdrop-filter',
          prev.webkitBackdropFilter,
          prev.webkitBackdropFilterPriority
        );
      }
      modified.clear();
    } finally {
      observer?.takeRecords();
      isApplying = false;
    }
  };

  const startObserver = () => {
    if (observer) return;
    const target = document.documentElement || document;
    if (!target) return;
    observer = new MutationObserver((mutations) => {
      if (!enabled || isApplying) return;
      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          queueElement(mutation.target);
        } else if (mutation.type === 'childList') {
          for (const node of mutation.addedNodes) {
            queueSubtree(node);
          }
        }
      }
      if (pendingEls.size > 0) {
        scheduleFlush();
      }
    });
    observer.observe(target, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class']
    });
  };

  const controller = {
    enable() {
      if (enabled) return;
      enabled = true;
      if (!visibilityBound) {
        visibilityBound = true;
        document.addEventListener('visibilitychange', onVisibilityChange);
      }
      startObserver();
      queueSubtree(document.documentElement || document);
      scheduleFlush();
    },
    disable() {
      enabled = false;
      if (visibilityBound) {
        visibilityBound = false;
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      pendingEls.clear();
      restoreAll();
    }
  };

  globalThis[CTRL_KEY] = controller;

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === 'DISABLE_BLUR_UNLOCKER') {
        controller.disable();
      }
    });
  }

  controller.enable();

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        if (!enabled) return;
        startObserver();
        queueSubtree(document.documentElement || document);
        scheduleFlush();
      },
      { once: true }
    );
  }
})();
