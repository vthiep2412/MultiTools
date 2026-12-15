(() => {
  const flags = {
    clickfix: false,
    postMessageMode: 'off',
    reverseTabnab: false,
    ...(globalThis.__k9g || {})
  };

  try {
    delete globalThis.__k9g;
  } catch {
    // Ignore non-configurable property.
  }

  const NativeCustomEvent = globalThis.CustomEvent;
  const nativeDispatch = EventTarget.prototype.dispatchEvent;
  const nativeAddEventListener = EventTarget.prototype.addEventListener;
  const nativeRemoveEventListener = EventTarget.prototype.removeEventListener;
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

  const pendingPrompts = new Map();
  let promptEventName = null;
  let decisionEventName = null;
  let configEventName = null;
  let bridgeAuth = null;

  function randomId() {
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function bindBridge(ch) {
    if (!ch || bridgeAuth || !ch.p || !ch.d || !ch.c || !ch.k) return;
    promptEventName = ch.p;
    decisionEventName = ch.d;
    configEventName = ch.c;
    bridgeAuth = ch.k;

    nativeAddEventListener.call(document, decisionEventName, (event) => {
      const detail = event?.detail;
      if (!detail || detail.auth !== bridgeAuth || typeof detail.id !== 'string') return;
      const resolver = pendingPrompts.get(detail.id);
      if (!resolver) return;
      pendingPrompts.delete(detail.id);
      resolver(Boolean(detail.allow));
    }, true);

    nativeAddEventListener.call(document, configEventName, (event) => {
      const detail = event?.detail;
      if (!detail || typeof detail !== 'object' || detail.auth !== bridgeAuth) return;
      if (typeof detail.clickfix === 'boolean') flags.clickfix = detail.clickfix;
      if (typeof detail.postMessageMode === 'string') flags.postMessageMode = detail.postMessageMode;
      if (typeof detail.reverseTabnab === 'boolean') flags.reverseTabnab = detail.reverseTabnab;
    }, true);
  }

  const BOOT_ATTR = 'data-__mgb';
  const BOOT_EVT = '__mgb_init';
  function readBootAttr() {
    const bootRaw = document.documentElement?.getAttribute?.(BOOT_ATTR);
    if (!bootRaw) return false;
    document.documentElement.removeAttribute(BOOT_ATTR);
    try {
      bindBridge(JSON.parse(bootRaw));
      return Boolean(bridgeAuth);
    } catch {
      return false;
    }
  }

  if (!readBootAttr()) {
    const onBoot = () => {
      if (readBootAttr()) {
        nativeRemoveEventListener.call(document, BOOT_EVT, onBoot, true);
      }
    };
    nativeAddEventListener.call(document, BOOT_EVT, onBoot, true);
  }

  function requestUserDecision(detail) {
    if (!promptEventName) return Promise.resolve(false);
    return new Promise((resolve) => {
      const id = randomId();
      const timer = setTimeout(() => {
        if (pendingPrompts.delete(id)) resolve(false);
      }, 60000);
      pendingPrompts.set(id, (allow) => {
        clearTimeout(timer);
        resolve(allow);
      });
      nativeDispatch.call(document, new NativeCustomEvent(promptEventName, {
        detail: { ...detail, id }
      }));
    });
  }

  // --- #1 ClickFix / Fake CAPTCHA Payload Guard ---
  const CLICKFIX_CMD_RE = /(?:powershell(?:\.exe)?|pwsh(?:\.exe)?|mshta(?:\.exe)?|cmd(?:\.exe)?\s+\/c|wscript(?:\.exe)?|cscript(?:\.exe)?|rundll32(?:\.exe)?|regsvr32(?:\.exe)?|certutil(?:\.exe)?\s+-urlcache|bitsadmin(?:\.exe)?|curl\s+[^\n]*\|\s*(?:sh|bash|zsh|iex)|wget\s+[^\n]*\|\s*(?:sh|bash|zsh)|invoke-expression|\biex\s*\(|frombase64string|\b(?:bash|sh)\s+-c\s+['"])/i;
  const BASE64_BLOB_RE = /(?:^|[\s"'=])(?:[A-Za-z0-9+/]{48,}={0,2})(?:$|[\s"'])/;
  const LOADER_HINT_RE = /(?:powershell|pwsh|-enc\b|-encodedcommand|iex|eval\(|base64|mshta|cmd|http:\/\/|https:\/\/)/i;

  function isSuspiciousClickfixPayload(text) {
    const str = String(text || '');
    if (!str.trim()) return false;
    if (CLICKFIX_CMD_RE.test(str)) return true;
    if (BASE64_BLOB_RE.test(str) && LOADER_HINT_RE.test(str)) return true;
    return false;
  }

  if (globalThis.Clipboard && Clipboard.prototype) {
    const nativeWriteText = Clipboard.prototype.writeText;
    const nativeWrite = Clipboard.prototype.write;

    if (typeof nativeWriteText === 'function') {
      Clipboard.prototype.writeText = maskAsNative(
        ({
          async writeText(text) {
            const str = String(text ?? '');
            if (flags.clickfix && isSuspiciousClickfixPayload(str)) {
              const allow = await requestUserDecision({
                kind: 'clickfix',
                payload: str
              });
              if (!allow) {
                throw new DOMException('Blocked by browser security policy.', 'NotAllowedError');
              }
            }
            return nativeWriteText.call(this, str);
          }
        }).writeText,
        'writeText'
      );
    }

    if (typeof nativeWrite === 'function') {
      Clipboard.prototype.write = maskAsNative(
        ({
          async write(items) {
            if (flags.clickfix && Array.isArray(items)) {
              let suspiciousText = '';
              for (const item of items) {
                if (item && typeof item.getType === 'function' && item.types?.includes('text/plain')) {
                  try {
                    const blob = await item.getType('text/plain');
                    const txt = await blob.text();
                    if (isSuspiciousClickfixPayload(txt)) {
                      suspiciousText = txt;
                      break;
                    }
                  } catch {
                    // Ignore unreadable clipboard item.
                  }
                }
              }
              if (suspiciousText) {
                const allow = await requestUserDecision({
                  kind: 'clickfix',
                  payload: suspiciousText
                });
                if (!allow) {
                  throw new DOMException('Blocked by browser security policy.', 'NotAllowedError');
                }
              }
            }
            return nativeWrite.call(this, items);
          }
        }).write,
        'write'
      );
    }
  }

  // --- #5 Wildcard postMessage Token Leak Guard ---
  const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
  const TOKEN_VALUE_RE = /\b(?:Bearer\s+[A-Za-z0-9._~+/=-]{16,}|(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g;
  const SENSITIVE_KEY_RE = /^(?:access_?token|id_?token|refresh_?token|auth_?token|token|secret|api_?key|authorization|password|client_?secret|session_?token)$/i;

  function redactTokensInValue(value, depth = 0, seen = new WeakMap()) {
    if (depth > 6 || value === null || value === undefined) {
      return { value, changed: false, preview: '' };
    }
    if (typeof value === 'string') {
      let changed = false;
      let preview = '';
      const next = value
        .replace(JWT_RE, (m) => {
          changed = true;
          if (!preview) preview = m;
          return '[REDACTED_JWT]';
        })
        .replace(TOKEN_VALUE_RE, (m) => {
          changed = true;
          if (!preview) preview = m;
          return '[REDACTED_TOKEN]';
        });
      return { value: next, changed, preview };
    }
    if (typeof value !== 'object') {
      return { value, changed: false, preview: '' };
    }
    if (
      value instanceof ArrayBuffer ||
      ArrayBuffer.isView(value) ||
      (typeof MessagePort !== 'undefined' && value instanceof MessagePort) ||
      (typeof Blob !== 'undefined' && value instanceof Blob)
    ) {
      return { value, changed: false, preview: '' };
    }
    if (seen.has(value)) {
      return { value: seen.get(value), changed: false, preview: '' };
    }

    if (Array.isArray(value)) {
      const out = [];
      seen.set(value, out);
      let changed = false;
      let preview = '';
      for (const item of value) {
        const res = redactTokensInValue(item, depth + 1, seen);
        if (res.changed) {
          changed = true;
          if (!preview) preview = res.preview;
        }
        out.push(res.value);
      }
      return { value: changed ? out : value, changed, preview };
    }

    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null && proto?.constructor?.name !== 'Object') {
      return { value, changed: false, preview: '' };
    }

    const out = {};
    seen.set(value, out);
    let changed = false;
    let preview = '';
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k) && typeof v === 'string' && v.length >= 12) {
        changed = true;
        if (!preview) preview = `${k}: ${v}`;
        out[k] = '[REDACTED]';
      } else {
        const res = redactTokensInValue(v, depth + 1, seen);
        if (res.changed) {
          changed = true;
          if (!preview) preview = res.preview;
        }
        out[k] = res.value;
      }
    }
    return { value: changed ? out : value, changed, preview };
  }

  function wrapPostMessage(nativeFn) {
    return maskAsNative(
      ({
        postMessage(message, targetOriginOrOptions) {
          const mode = flags.postMessageMode;
          if (mode !== 'silent' && mode !== 'modal') {
            return nativeFn.apply(this, arguments);
          }

          const targetOrigin =
            typeof targetOriginOrOptions === 'string'
              ? targetOriginOrOptions
              : targetOriginOrOptions?.targetOrigin;

          if (targetOrigin !== '*') {
            return nativeFn.apply(this, arguments);
          }

          const args = Array.from(arguments);
          try {
            const result = redactTokensInValue(message);
            if (result.changed) {
              if (mode === 'silent') {
                const redactedArgs = args.slice();
                redactedArgs[0] = result.value;
                return nativeFn.apply(this, redactedArgs);
              }
              const targetWin = this;
              requestUserDecision({
                kind: 'postmessage',
                preview: result.preview
              }).then((allow) => {
                if (allow) {
                  nativeFn.apply(targetWin, args);
                }
              });
              return;
            }
          } catch {
            // If inspection fails on exotic objects, fall through to native.
          }

          return nativeFn.apply(this, args);
        }
      }).postMessage,
      'postMessage'
    );
  }

  const nativeWinPostMessage = window.postMessage;
  if (typeof nativeWinPostMessage === 'function') {
    const wrappedWinPostMessage = wrapPostMessage(nativeWinPostMessage);
    try {
      window.postMessage = wrappedWinPostMessage;
    } catch {
      try {
        Object.defineProperty(window, 'postMessage', {
          value: wrappedWinPostMessage,
          configurable: true,
          writable: true
        });
      } catch {
        // Ignore if non-configurable.
      }
    }
  }

  const nativeProtoPostMessage = Window.prototype.postMessage;
  if (typeof nativeProtoPostMessage === 'function' && nativeProtoPostMessage !== nativeWinPostMessage) {
    try {
      Window.prototype.postMessage = wrapPostMessage(nativeProtoPostMessage);
    } catch {
      // Ignore if non-writable.
    }
  } else if (typeof nativeProtoPostMessage === 'function' && window.postMessage === nativeWinPostMessage) {
    try {
      Window.prototype.postMessage = wrapPostMessage(nativeProtoPostMessage);
    } catch {
      // Ignore if non-writable.
    }
  }

  // --- #6 Reverse Tabnabbing (Client Side) ---
  function isCrossOriginUrl(rawUrl) {
    if (!rawUrl || rawUrl === 'about:blank') return false;
    try {
      const parsed = new URL(String(rawUrl), location.href);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin !== location.origin;
    } catch {
      return false;
    }
  }

  if (flags.reverseTabnab) {
    try {
      if (window.opener && document.referrer && isCrossOriginUrl(document.referrer)) {
        const openerDesc = Object.getOwnPropertyDescriptor(
          {
            get opener() {
              return null;
            }
          },
          'opener'
        );
        if (openerDesc?.get) {
          Object.defineProperty(window, 'opener', {
            get: maskAsNative(openerDesc.get, 'get opener'),
            configurable: true
          });
        }
      }
    } catch {
      // Ignore if window.opener cannot be redefined.
    }
  }

  const nativeWindowOpen = window.open;
  if (typeof nativeWindowOpen === 'function') {
    window.open = maskAsNative(
      ({
        open(url, target, features) {
          let nextFeatures = features;
          if (flags.reverseTabnab && isCrossOriginUrl(url)) {
            const featStr = typeof features === 'string' ? features.trim() : '';
            if (!/\bnoopener\b/i.test(featStr)) {
              nextFeatures = featStr ? `${featStr},noopener` : 'noopener';
            }
          }
          return nativeWindowOpen.call(this, url, target, nextFeatures);
        }
      }).open,
      'open'
    );
  }

  nativeAddEventListener.call(document, 'click', (event) => {
    if (!flags.reverseTabnab) return;
    const anchor = event.target?.closest?.('a[target="_blank"]');
    if (!anchor) return;
    const rel = String(anchor.getAttribute('rel') || '');
    if (/\bopener\b/i.test(rel) && isCrossOriginUrl(anchor.href)) {
      const cleaned = rel
        .split(/\s+/)
        .filter((token) => token && token.toLowerCase() !== 'opener')
        .concat('noopener');
      anchor.setAttribute('rel', Array.from(new Set(cleaned)).join(' '));
    }
  }, true);
})();
