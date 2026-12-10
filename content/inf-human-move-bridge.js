(() => {
  const SEEN_SYM = Symbol.for('kq7z.ihm');
  if (globalThis[SEEN_SYM]) return;
  Object.defineProperty(globalThis, SEEN_SYM, {
    value: true,
    configurable: false,
    enumerable: false,
    writable: false
  });

  const TASTE_STORAGE_KEY = 'cs_board_human_taste_v1';
  const BOOT_ATTR = 'data-__c7r';
  const BOOT_EVT = '__c7r_init';

  let devMode = false;

  function logDebug(...args) {
    if (devMode) {
      console.log('[InfHumanMove:BRIDGE]', ...args);
    }
  }

  function randHex(bytes = 8) {
    const buf = new Uint8Array(bytes);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  const NOTIFY_EVENT = `_${randHex(6)}`;
  const BRIDGE_AUTH = randHex(16);

  function writeBootAttr(isDev) {
    if (!document.documentElement) return;
    document.documentElement.setAttribute(
      BOOT_ATTR,
      JSON.stringify({ e: NOTIFY_EVENT, k: BRIDGE_AUTH, d: Boolean(isDev) })
    );
  }

  writeBootAttr(false);
  document.dispatchEvent(new CustomEvent(BOOT_EVT));

  if (document.documentElement) {
    const clearBootAttr = () => {
      document.documentElement?.removeAttribute(BOOT_ATTR);
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', clearBootAttr, { once: true });
    } else {
      setTimeout(clearBootAttr, 0);
    }
  }

  chrome.storage.local
    .get('devMode')
    .then((data) => {
      devMode = Boolean(data?.devMode);
      if (devMode) {
        writeBootAttr(true);
        document.dispatchEvent(new CustomEvent(BOOT_EVT));
        logDebug('initialized (devMode=true)');
      }
    })
    .catch(() => {});

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.devMode) return;
    devMode = Boolean(changes.devMode.newValue);
    writeBootAttr(devMode);
    document.dispatchEvent(new CustomEvent(BOOT_EVT));
    logDebug('devMode changed:', devMode);
  });

  try {
    localStorage.removeItem(TASTE_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }

  document.addEventListener(
    NOTIFY_EVENT,
    async (event) => {
      const detail = event?.detail;
      if (!detail || detail.auth !== BRIDGE_AUTH) return;
      logDebug('received request notification, clearing cookies...');
      try {
        const res = await chrome.runtime.sendMessage({ type: 'CLEAR_CHESSIGMA_COOKIES' });
        logDebug('CLEAR_CHESSIGMA_COOKIES result:', res);
      } catch (err) {
        logDebug('CLEAR_CHESSIGMA_COOKIES error:', err?.message || err);
      }
    },
    true
  );
})();
