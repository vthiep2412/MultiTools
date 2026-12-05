/**
 * Isolated-world QOL input guards (Ctrl+S save, Ctrl+D favorite/bookmark, & mouse side-button navigation blockers).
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
    blockCtrlDFavorite: Boolean(seededCfg.blockCtrlDFavorite),
    blockMouseSideNav: Boolean(seededCfg.blockMouseSideNav)
  };

  function applyQolState(raw) {
    if (!raw || typeof raw !== 'object') return;
    state.blockCtrlSSave = Boolean(raw.blockCtrlSSave);
    state.blockCtrlDFavorite = Boolean(raw.blockCtrlDFavorite);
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
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const key = String(event.key || '').toLowerCase();
    const isSKey = event.code === 'KeyS' || key === 's';
    const isDKey = event.code === 'KeyD' || key === 'd';

    if (isSKey && state.blockCtrlSSave) {
      // Only prevent the browser "Save Page As" dialog; let web apps still handle Ctrl+S.
      event.preventDefault();
      return;
    }

    if (isDKey && state.blockCtrlDFavorite) {
      // Only prevent the browser bookmark/favorite dialog; let web apps still handle Ctrl+D.
      event.preventDefault();
    }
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
