(() => {
  const TASTE_STORAGE_KEY = 'cs_board_human_taste_v1';
  const TARGET_PATH = '/api/board/human-moves';
  const BOOT_ATTR = 'data-__c7r';
  const BOOT_EVT = '__c7r_init';

  const NativeCustomEvent = globalThis.CustomEvent;
  const nativeDispatch = EventTarget.prototype.dispatchEvent;
  const nativeAddEventListener = EventTarget.prototype.addEventListener;
  const nativeFnToString = Function.prototype.toString;
  const maskedFns = new WeakMap();

  function maskAsNative(fn, name) {
    if (typeof fn !== 'function') return fn;
    maskedFns.set(fn, `function ${name || fn.name || ''}() { [native code] }`);
    return fn;
  }

  const wrappedToString = ({
    toString() {
      if (maskedFns.has(this)) return maskedFns.get(this);
      return nativeFnToString.call(this);
    }
  }).toString;
  maskedFns.set(wrappedToString, 'function toString() { [native code] }');
  try {
    Object.defineProperty(Function.prototype, 'toString', {
      value: wrappedToString,
      configurable: true,
      writable: true
    });
  } catch {
    // Ignore if non-writable.
  }

  let notifyEventName = null;
  let bridgeAuth = null;
  let devMode = false;

  function logDebug(...args) {
    if (devMode) {
      console.log('[InfHumanMove:MAIN]', ...args);
    }
  }

  function readBootAttr() {
    const bootRaw = document.documentElement?.getAttribute?.(BOOT_ATTR);
    if (!bootRaw) return false;
    document.documentElement.removeAttribute(BOOT_ATTR);
    try {
      const ch = JSON.parse(bootRaw);
      if (ch && ch.e && ch.k) {
        notifyEventName = ch.e;
        bridgeAuth = ch.k;
        devMode = Boolean(ch.d);
        logDebug('bridge bound (devMode=true)');
        return true;
      }
    } catch {
      // Ignore malformed bootstrap payload.
    }
    return false;
  }

  readBootAttr();
  nativeAddEventListener.call(
    document,
    BOOT_EVT,
    () => {
      readBootAttr();
    },
    true
  );

  function notifyBridge(source) {
    if (!notifyEventName || !bridgeAuth) {
      readBootAttr();
    }
    if (!notifyEventName || !bridgeAuth) {
      logDebug('bridge not bound yet, skipped notify from', source);
      return;
    }
    logDebug('notifying bridge from', source);
    nativeDispatch.call(
      document,
      new NativeCustomEvent(notifyEventName, {
        detail: { auth: bridgeAuth }
      })
    );
  }

  function isTargetUrl(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl || ''), location.origin);
      return parsed.pathname === TARGET_PATH;
    } catch {
      return false;
    }
  }

  // Block client-side localStorage tracking of cs_board_human_taste_v1
  const origGetItem = Storage.prototype.getItem;
  const origSetItem = Storage.prototype.setItem;

  const wrappedGetItem = maskAsNative(
    ({
      getItem(key) {
        if (key === TASTE_STORAGE_KEY) {
          logDebug('blocked localStorage.getItem', key);
          return null;
        }
        return origGetItem.call(this, key);
      }
    }).getItem,
    'getItem'
  );

  const wrappedSetItem = maskAsNative(
    ({
      setItem(key, value) {
        if (key === TASTE_STORAGE_KEY) {
          logDebug('blocked localStorage.setItem', key);
          return;
        }
        return origSetItem.call(this, key, value);
      }
    }).setItem,
    'setItem'
  );

  try {
    Object.defineProperty(Storage.prototype, 'getItem', {
      value: wrappedGetItem,
      configurable: true,
      writable: true
    });
    Object.defineProperty(Storage.prototype, 'setItem', {
      value: wrappedSetItem,
      configurable: true,
      writable: true
    });
  } catch {
    // Ignore if Storage.prototype methods are non-configurable.
  }

  // Hook fetch
  const origFetch = globalThis.fetch;
  if (typeof origFetch === 'function') {
    const wrappedFetch = maskAsNative(
      ({
        fetch(...args) {
          const reqUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url;
          const promise = origFetch.apply(this, args);
          if (isTargetUrl(reqUrl)) {
            logDebug('intercepted fetch:', reqUrl);
            promise.then(
              (res) => {
                logDebug('fetch completed:', res?.status);
                notifyBridge('fetch');
              },
              () => notifyBridge('fetch-err')
            );
          }
          return promise;
        }
      }).fetch,
      'fetch'
    );
    try {
      Object.defineProperty(globalThis, 'fetch', {
        value: wrappedFetch,
        configurable: true,
        writable: true
      });
    } catch {
      // Ignore if fetch is non-configurable.
    }
  }

  // Hook XMLHttpRequest
  const xhrUrls = new WeakMap();
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  const wrappedOpen = maskAsNative(
    ({
      open(method, url, ...rest) {
        xhrUrls.set(this, url);
        return origOpen.call(this, method, url, ...rest);
      }
    }).open,
    'open'
  );

  const wrappedSend = maskAsNative(
    ({
      send(...args) {
        const trackedUrl = xhrUrls.get(this);
        if (isTargetUrl(trackedUrl)) {
          logDebug('intercepted XHR:', trackedUrl);
          nativeAddEventListener.call(this, 'loadend', () => notifyBridge('xhr'), { once: true });
        }
        return origSend.apply(this, args);
      }
    }).send,
    'send'
  );

  try {
    Object.defineProperty(XMLHttpRequest.prototype, 'open', {
      value: wrappedOpen,
      configurable: true,
      writable: true
    });
    Object.defineProperty(XMLHttpRequest.prototype, 'send', {
      value: wrappedSend,
      configurable: true,
      writable: true
    });
  } catch {
    // Ignore if XMLHttpRequest.prototype methods are non-configurable.
  }
})();
