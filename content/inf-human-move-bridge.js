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

  function clearBootAttr() {
    document.documentElement?.removeAttribute(BOOT_ATTR);
  }

  function writeBootAttr(isDev) {
    if (!document.documentElement) return false;
    document.documentElement.setAttribute(
      BOOT_ATTR,
      JSON.stringify({ e: NOTIFY_EVENT, k: BRIDGE_AUTH, d: Boolean(isDev) })
    );
    document.dispatchEvent(new CustomEvent(BOOT_EVT));
    queueMicrotask(clearBootAttr);
    return true;
  }

  let bootPublished = writeBootAttr(false);
  if (!bootPublished) {
    const tryPublish = () => {
      if (bootPublished || !document.documentElement) return;
      bootPublished = writeBootAttr(devMode);
      if (bootPublished) {
        observer.disconnect();
        document.removeEventListener('DOMContentLoaded', tryPublish, true);
      }
    };
    const observer = new MutationObserver(tryPublish);
    observer.observe(document, { childList: true });
    document.addEventListener('DOMContentLoaded', tryPublish, true);
  }

  chrome.storage.local
    .get('devMode')
    .then((data) => {
      devMode = Boolean(data?.devMode);
      if (devMode) {
        logDebug('initialized (devMode=true)');
      }
    })
    .catch(() => {});

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.devMode) return;
    devMode = Boolean(changes.devMode.newValue);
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
