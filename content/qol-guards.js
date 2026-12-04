/**
 * Isolated-world QOL input guards (Ctrl+S browser save blocker & mouse side-button navigation blocker).
 */
(() => {
  const GUARD_SYM = Symbol.for('multitools.qolGuards');
  const seededCfg =
    globalThis.__mtQolCfg && typeof globalThis.__mtQolCfg === 'object'
      ? { ...globalThis.__mtQolCfg }
      : {};
  try {
    delete globalThis.__mtQolCfg;
  } catch {
    globalThis.__mtQolCfg = undefined;
  }

  if (globalThis[GUARD_SYM]) return;
  Object.defineProperty(globalThis, GUARD_SYM, {
    value: true,
    configurable: false,
    enumerable: false,
    writable: false
  });

  const state = {
    blockCtrlSSave: Boolean(seededCfg.blockCtrlSSave),
    blockMouseSideNav: Boolean(seededCfg.blockMouseSideNav)
  };

  function applyQolState(raw) {
    if (!raw || typeof raw !== 'object') return;
    state.blockCtrlSSave = Boolean(raw.blockCtrlSSave);
    state.blockMouseSideNav = Boolean(raw.blockMouseSideNav);
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get('qol', (res) => {
      if (res?.qol) applyQolState(res.qol);
    });
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local' && changes.qol) {
        applyQolState(changes.qol.newValue);
      }
    });
  }

  function handleKeyDown(event) {
    if (!state.blockCtrlSSave) return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const isSKey =
      event.code === 'KeyS' || String(event.key || '').toLowerCase() === 's';
    if (!isSKey) return;
    // Only prevent the browser "Save Page As" dialog; let web apps still handle Ctrl+S.
    event.preventDefault();
  }

  function handleMouseSideButton(event) {
    if (!state.blockMouseSideNav) return;
    if (event.button !== 3 && event.button !== 4) return;
    event.preventDefault();
  }

  const listenerOpts = { capture: true, passive: false };
  window.addEventListener('keydown', handleKeyDown, listenerOpts);
  window.addEventListener('mousedown', handleMouseSideButton, listenerOpts);
  window.addEventListener('mouseup', handleMouseSideButton, listenerOpts);
  window.addEventListener('auxclick', handleMouseSideButton, listenerOpts);
})();
