(() => {
  const cfg = globalThis.__k9c && typeof globalThis.__k9c === 'object'
    ? { ...globalThis.__k9c }
    : {};
  try {
    delete globalThis.__k9c;
  } catch {
    globalThis.__k9c = undefined;
  }

  const nativeStringMap = new WeakMap();
  const origToString = Function.prototype.toString;
  const origDocAddListener = Document.prototype.addEventListener;
  const origDocRemoveListener = Document.prototype.removeEventListener;

  function markNative(fn, name) {
    if (typeof fn === 'function') {
      nativeStringMap.set(fn, `function ${name || fn.name || ''}() { [native code] }`);
    }
    return fn;
  }

  const wrappedToString = markNative(
    ({
      toString() {
        if (nativeStringMap.has(this)) {
          return nativeStringMap.get(this);
        }
        return origToString.call(this);
      }
    }).toString,
    'toString'
  );

  try {
    Object.defineProperty(Function.prototype, 'toString', {
      value: wrappedToString,
      configurable: true,
      writable: true
    });
  } catch {
    // Ignore if Function.prototype.toString is non-configurable.
  }

  function patchGetter(proto, prop, getterFn) {
    if (!proto) return;
    const desc = Object.getOwnPropertyDescriptor(proto, prop);
    if (desc && desc.configurable === false) return;
    const wrapped = markNative(
      Object.getOwnPropertyDescriptor(
        {
          get [prop]() {
            return getterFn.call(this);
          }
        },
        prop
      ).get,
      `get ${prop}`
    );
    try {
      Object.defineProperty(proto, prop, {
        get: wrapped,
        enumerable: desc ? desc.enumerable : true,
        configurable: true
      });
    } catch {
      // Ignore locked properties.
    }
  }

  function patchMethod(proto, prop, factory) {
    if (!proto || typeof proto[prop] !== 'function') return;
    const desc = Object.getOwnPropertyDescriptor(proto, prop);
    if (desc && desc.configurable === false) return;
    const orig = proto[prop];
    const next = markNative(factory(orig), prop);
    try {
      Object.defineProperty(proto, prop, {
        value: next,
        writable: desc ? desc.writable : true,
        enumerable: desc ? desc.enumerable : false,
        configurable: true
      });
    } catch {
      // Ignore locked methods.
    }
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  let sessionSeed = null;
  let lockedDocSeed = null;
  let seedEventName = null;
  const BOOT_ATTR = 'data-__fsb';
  const BOOT_EVT = '__fsb_init';

  const bindSeedListener = (evtName) => {
    if (!evtName || seedEventName === evtName) return;
    seedEventName = evtName;
    const onSeedSync = (event) => {
      const incoming = event?.detail;
      if (typeof incoming === 'string' && incoming.length > 0 && sessionSeed === null) {
        sessionSeed = incoming;
      }
      origDocRemoveListener.call(document, evtName, onSeedSync, true);
    };
    origDocAddListener.call(document, evtName, onSeedSync, true);
  };

  function readBootAttr() {
    const bootRaw = document.documentElement?.getAttribute?.(BOOT_ATTR);
    if (!bootRaw) return false;
    document.documentElement.removeAttribute(BOOT_ATTR);
    bindSeedListener(bootRaw);
    return Boolean(seedEventName);
  }

  if (!readBootAttr()) {
    const onBoot = () => {
      if (readBootAttr()) {
        origDocRemoveListener.call(document, BOOT_EVT, onBoot, true);
      }
    };
    origDocAddListener.call(document, BOOT_EVT, onBoot, true);
  }

  function getDocumentSeed() {
    if (lockedDocSeed !== null) return lockedDocSeed;
    const origin = globalThis.location?.origin || 'null';
    const base = sessionSeed || new Date().toDateString();
    lockedDocSeed = hashString(`${base}|${origin}`);
    return lockedDocSeed;
  }

  // 1. Hardware, Battery & Connection Blending
  if (cfg.navigatorClamp) {
    patchGetter(Navigator.prototype, 'hardwareConcurrency', () => 8);
    patchGetter(Navigator.prototype, 'maxTouchPoints', () => 0);

    const staticBattery = Object.freeze({
      charging: true,
      chargingTime: 0,
      dischargingTime: Infinity,
      level: 1,
      onchargingchange: null,
      onchargingtimechange: null,
      ondischargingtimechange: null,
      onlevelchange: null,
      addEventListener: markNative(() => {}, 'addEventListener'),
      removeEventListener: markNative(() => {}, 'removeEventListener'),
      dispatchEvent: markNative(() => true, 'dispatchEvent')
    });

    patchMethod(Navigator.prototype, 'getBattery', () => ({
      getBattery() {
        return Promise.resolve(staticBattery);
      }
    }).getBattery);

    if (typeof NetworkInformation !== 'undefined') {
      patchGetter(NetworkInformation.prototype, 'effectiveType', () => '4g');
      patchGetter(NetworkInformation.prototype, 'rtt', () => 50);
      patchGetter(NetworkInformation.prototype, 'downlink', () => 10);
      patchGetter(NetworkInformation.prototype, 'saveData', () => false);
    }
  }

  // 2. Media Devices Count Masking (generic 1+1+1 until permission is granted)
  if (cfg.mediaDevicesMask && typeof MediaDevices !== 'undefined') {
    const makeGenericDevice = (kind) => {
      const dev = {
        deviceId: '',
        kind,
        label: '',
        groupId: '',
        toJSON: markNative(() => ({
          deviceId: '',
          kind,
          label: '',
          groupId: ''
        }), 'toJSON')
      };
      return Object.freeze(dev);
    };

    const GENERIC_DEVICES = Object.freeze([
      makeGenericDevice('audioinput'),
      makeGenericDevice('audiooutput'),
      makeGenericDevice('videoinput')
    ]);

    patchMethod(MediaDevices.prototype, 'enumerateDevices', (orig) => ({
      async enumerateDevices() {
        const list = await orig.call(this);
        const hasGrantedLabel = Array.isArray(list) && list.some(
          (item) => item && typeof item.label === 'string' && item.label.length > 0
        );
        if (hasGrantedLabel) return list;
        return [...GENERIC_DEVICES];
      }
    }).enumerateDevices);
  }

  // 3. WebRTC Local Candidate Guard
  if (cfg.webrtcIpGuard && typeof RTCPeerConnection !== 'undefined') {
    const isPrivateOrLocalHostCandidate = (candidateStr) => {
      if (typeof candidateStr !== 'string') return false;
      if (!/\btyp\s+host\b/i.test(candidateStr)) return false;
      if (/\.local\b/i.test(candidateStr)) return true;
      if (/\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/.test(candidateStr)) {
        return true;
      }
      if (/\b(?:fc[0-9a-f]{2}|fd[0-9a-f]{2}|fe80):/i.test(candidateStr)) {
        return true;
      }
      return false;
    };

    const sanitizeSdp = (desc) => {
      if (!desc || typeof desc.sdp !== 'string') return desc;
      const filteredSdp = desc.sdp
        .split('\r\n')
        .filter((line) => !(line.startsWith('a=candidate:') && isPrivateOrLocalHostCandidate(line)))
        .join('\r\n');
      return new RTCSessionDescription({ type: desc.type, sdp: filteredSdp });
    };

    for (const prop of ['localDescription', 'currentLocalDescription', 'pendingLocalDescription']) {
      const desc = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, prop);
      if (desc && typeof desc.get === 'function' && desc.configurable !== false) {
        const origGet = desc.get;
        patchGetter(RTCPeerConnection.prototype, prop, function () {
          return sanitizeSdp(origGet.call(this));
        });
      }
    }

    const wrapIceListener = (listener) => {
      if (typeof listener !== 'function') return listener;
      return function (event) {
        if (event?.candidate && isPrivateOrLocalHostCandidate(event.candidate.candidate)) {
          return;
        }
        return listener.call(this, event);
      };
    };

    const listenerMap = new WeakMap();
    patchMethod(RTCPeerConnection.prototype, 'addEventListener', (orig) => ({
      addEventListener(type, listener, options) {
        if (type === 'icecandidate' && typeof listener === 'function') {
          let wrapped = listenerMap.get(listener);
          if (!wrapped) {
            wrapped = wrapIceListener(listener);
            listenerMap.set(listener, wrapped);
          }
          return orig.call(this, type, wrapped, options);
        }
        return orig.call(this, type, listener, options);
      }
    }).addEventListener);

    patchMethod(RTCPeerConnection.prototype, 'removeEventListener', (orig) => ({
      removeEventListener(type, listener, options) {
        if (type === 'icecandidate' && listenerMap.has(listener)) {
          return orig.call(this, type, listenerMap.get(listener), options);
        }
        return orig.call(this, type, listener, options);
      }
    }).removeEventListener);

    const onIceDesc = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, 'onicecandidate');
    if (onIceDesc && onIceDesc.configurable !== false && typeof onIceDesc.set === 'function') {
      const rawHandlers = new WeakMap();
      const iceDesc = Object.getOwnPropertyDescriptor(
        {
          get onicecandidate() {
            return rawHandlers.get(this) || null;
          },
          set onicecandidate(fn) {
            rawHandlers.set(this, typeof fn === 'function' ? fn : null);
            onIceDesc.set.call(this, typeof fn === 'function' ? wrapIceListener(fn) : fn);
          }
        },
        'onicecandidate'
      );
      Object.defineProperty(RTCPeerConnection.prototype, 'onicecandidate', {
        get: markNative(iceDesc.get, 'get onicecandidate'),
        set: markNative(iceDesc.set, 'set onicecandidate'),
        enumerable: onIceDesc.enumerable,
        configurable: true
      });
    }
  }

  // 4. Screen Normalization & Resolution Bucketing
  if (cfg.screenNormalize || cfg.screenResolutionClamp) {
    if (cfg.screenNormalize) {
      patchGetter(Screen.prototype, 'colorDepth', () => 24);
      patchGetter(Screen.prototype, 'pixelDepth', () => 24);
      patchGetter(Screen.prototype, 'availTop', () => 0);
      patchGetter(Screen.prototype, 'availLeft', () => 0);
      patchGetter(globalThis, 'outerWidth', () => globalThis.innerWidth);
      patchGetter(globalThis, 'outerHeight', () => globalThis.innerHeight);
    }

    if (cfg.screenResolutionClamp) {
      patchGetter(Screen.prototype, 'width', () => 1920);
      patchGetter(Screen.prototype, 'height', () => 1080);
      patchGetter(Screen.prototype, 'availWidth', () => 1920);
      patchGetter(Screen.prototype, 'availHeight', () => 1080);
    } else if (cfg.screenNormalize) {
      const widthDesc = Object.getOwnPropertyDescriptor(Screen.prototype, 'width');
      const heightDesc = Object.getOwnPropertyDescriptor(Screen.prototype, 'height');
      if (widthDesc?.get) {
        patchGetter(Screen.prototype, 'availWidth', function () {
          return widthDesc.get.call(this);
        });
      }
      if (heightDesc?.get) {
        patchGetter(Screen.prototype, 'availHeight', function () {
          return heightDesc.get.call(this);
        });
      }
    }
  }

  // 5. WebGL Common GPU Profile Blending (OS-matched)
  if (cfg.webglNormalize) {
    const plat = String(navigator.platform || '').toLowerCase();
    let gpuVendor = 'Google Inc. (NVIDIA)';
    let gpuRenderer =
      'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F82) Direct3D11 vs_5_0 ps_5_0, D3D11)';

    if (plat.includes('mac')) {
      gpuVendor = 'Google Inc. (Apple)';
      gpuRenderer = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)';
    } else if (plat.includes('linux')) {
      gpuVendor = 'Google Inc. (Intel)';
      gpuRenderer = 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL 4.6)';
    }

    const wrapWebGLGetParam = (proto) => {
      if (!proto) return;
      patchMethod(proto, 'getParameter', (orig) => ({
        getParameter(pname) {
          if (pname === 0x9245) return gpuVendor;
          if (pname === 0x9246) return gpuRenderer;
          const val = orig.call(this, pname);
          if ((pname === 0x0d33 || pname === 0x84e8) && typeof val === 'number' && val > 16384) {
            return 16384;
          }
          if (pname === 0x0d3a && val && val.length === 2) {
            const clamped = new Int32Array(2);
            clamped[0] = Math.min(val[0], 16384);
            clamped[1] = Math.min(val[1], 16384);
            return clamped;
          }
          return val;
        }
      }).getParameter);
    };

    if (typeof WebGLRenderingContext !== 'undefined') {
      wrapWebGLGetParam(WebGLRenderingContext.prototype);
    }
    if (typeof WebGL2RenderingContext !== 'undefined') {
      wrapWebGLGetParam(WebGL2RenderingContext.prototype);
    }
  }

  // 6. Session-Consistent Canvas Farbling (non-destructive clone on readback)
  if (cfg.canvasFarble) {
    const perturbBuffer = (data, width, height) => {
      const len = data.length;
      if (len < 4) return;
      const rand = mulberry32(getDocumentSeed() ^ Math.imul(width, 73856093) ^ Math.imul(height, 19349663));
      const pixelCount = len >>> 2;
      const step = Math.max(1, Math.floor(pixelCount / 32));
      for (let p = Math.floor(rand() * step); p < pixelCount; p += step) {
        const idx = p * 4;
        if (data[idx + 3] === 0) continue;
        const ch = Math.floor(rand() * 3);
        const delta = rand() < 0.5 ? -1 : 1;
        data[idx + ch] = Math.max(0, Math.min(255, data[idx + ch] + delta));
      }
    };

    const origCreateElement = Document.prototype.createElement;
    const origGetContext2d = HTMLCanvasElement.prototype.getContext;
    const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    const origPutImageData = CanvasRenderingContext2D.prototype.putImageData;

    const releaseCanvas = (c) => {
      try {
        c.width = 0;
        c.height = 0;
      } catch {
        // Ignore cleanup errors.
      }
    };

    const makeFarbledCanvasClone = (sourceCanvas) => {
      const width = sourceCanvas.width;
      const height = sourceCanvas.height;
      if (!width || !height) return null;
      const clone = origCreateElement.call(document, 'canvas');
      clone.width = width;
      clone.height = height;
      const cloneCtx = origGetContext2d.call(clone, '2d', { willReadFrequently: true });
      if (!cloneCtx) {
        releaseCanvas(clone);
        return null;
      }
      cloneCtx.drawImage(sourceCanvas, 0, 0);
      const imageData = origGetImageData.call(cloneCtx, 0, 0, width, height);
      perturbBuffer(imageData.data, width, height);
      origPutImageData.call(cloneCtx, imageData, 0, 0);
      return clone;
    };

    patchMethod(CanvasRenderingContext2D.prototype, 'getImageData', (orig) => ({
      getImageData(sx, sy, sw, sh, settings) {
        const res = orig.call(this, sx, sy, sw, sh, settings);
        try {
          perturbBuffer(res.data, res.width, res.height);
        } catch {
          // Ignore unexpected readback errors.
        }
        return res;
      }
    }).getImageData);

    patchMethod(HTMLCanvasElement.prototype, 'toDataURL', (orig) => ({
      toDataURL(type, quality) {
        let clone = null;
        try {
          clone = makeFarbledCanvasClone(this);
          if (clone) return orig.call(clone, type, quality);
        } catch {
          // Tainted canvas or non-2D failure: fall back to native call.
        } finally {
          if (clone) releaseCanvas(clone);
        }
        return orig.call(this, type, quality);
      }
    }).toDataURL);

    patchMethod(HTMLCanvasElement.prototype, 'toBlob', (orig) => ({
      toBlob(callback, type, quality) {
        if (typeof callback === 'function') {
          let clone = null;
          try {
            clone = makeFarbledCanvasClone(this);
            if (clone) {
              return orig.call(
                clone,
                (blob) => {
                  releaseCanvas(clone);
                  callback(blob);
                },
                type,
                quality
              );
            }
          } catch {
            if (clone) releaseCanvas(clone);
            // Fall back to native call.
          }
        }
        return orig.call(this, callback, type, quality);
      }
    }).toBlob);

    if (typeof OffscreenCanvas !== 'undefined') {
      patchMethod(OffscreenCanvas.prototype, 'convertToBlob', (orig) => ({
        async convertToBlob(options) {
          let clone = null;
          try {
            if (this.width > 0 && this.height > 0 && typeof OffscreenCanvasRenderingContext2D !== 'undefined') {
              clone = new OffscreenCanvas(this.width, this.height);
              const ctx = clone.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(this, 0, 0);
                const img = ctx.getImageData(0, 0, this.width, this.height);
                perturbBuffer(img.data, this.width, this.height);
                ctx.putImageData(img, 0, 0);
                return await orig.call(clone, options);
              }
            }
          } catch {
            // Fall back to native call.
          } finally {
            if (clone) releaseCanvas(clone);
          }
          return orig.call(this, options);
        }
      }).convertToBlob);
    }
  }

  // 7. Session-Consistent Audio Farbling
  if (cfg.audioFarble) {
    if (typeof AudioBuffer !== 'undefined') {
      const perturbedChannels = new WeakMap();
      patchMethod(AudioBuffer.prototype, 'getChannelData', (orig) => ({
        getChannelData(channel) {
          const data = orig.call(this, channel);
          let seenSet = perturbedChannels.get(this);
          if (!seenSet) {
            seenSet = new Set();
            perturbedChannels.set(this, seenSet);
          }
          if (!seenSet.has(channel) && data && data.length > 0) {
            seenSet.add(channel);
            const rand = mulberry32(getDocumentSeed() ^ Math.imul(data.length, 2654435761) ^ (channel + 1));
            const step = Math.max(1, Math.floor(data.length / 24));
            for (let i = Math.floor(rand() * step); i < data.length; i += step) {
              if (data[i] !== 0) {
                data[i] += (rand() - 0.5) * 2e-7;
              }
            }
          }
          return data;
        }
      }).getChannelData);
    }

    if (typeof AnalyserNode !== 'undefined') {
      patchMethod(AnalyserNode.prototype, 'getFloatFrequencyData', (orig) => ({
        getFloatFrequencyData(array) {
          orig.call(this, array);
          if (array && array.length > 0) {
            const rand = mulberry32(getDocumentSeed() ^ array.length);
            const idx = Math.floor(rand() * array.length);
            if (Number.isFinite(array[idx])) {
              array[idx] += (rand() - 0.5) * 1e-4;
            }
          }
        }
      }).getFloatFrequencyData);
    }
  }

  // 8. Local Font Probing Restriction (Strict / Custom)
  if (cfg.fontRestrict && typeof FontFaceSet !== 'undefined') {
    const SAFE_FONTS = new Set([
      'arial', 'helvetica', 'times new roman', 'times', 'courier new', 'courier',
      'verdana', 'georgia', 'trebuchet ms', 'segoe ui', 'roboto', 'san francisco',
      'sf pro text', 'sf pro display', 'system-ui', 'sans-serif', 'serif',
      'monospace', 'cursive', 'fantasy', 'ui-sans-serif', 'ui-serif', 'ui-monospace'
    ]);

    const extractFamilyNames = (fontStr) => {
      const m = String(fontStr || '').match(/(?:\d+(?:\.\d+)?(?:px|pt|rem|em|%)\s+)(.+)$/i);
      const raw = m ? m[1] : String(fontStr || '');
      return raw
        .split(',')
        .map((part) => part.replace(/['"]/g, '').trim().toLowerCase())
        .filter(Boolean);
    };

    const fontSetCache = new WeakMap();
    const getLoadedPageFonts = (fontSet) => {
      const size = fontSet.size;
      const status = fontSet.status;
      const cached = fontSetCache.get(fontSet);
      if (cached && cached.size === size && cached.status === status) {
        return cached.fonts;
      }
      if (!cached && typeof fontSet.addEventListener === 'function') {
        try {
          fontSet.addEventListener('loadingdone', () => fontSetCache.delete(fontSet));
        } catch {
          // Ignore if addEventListener is unavailable.
        }
      }
      const loadedPageFonts = new Set();
      for (const face of fontSet) {
        if (face && face.status === 'loaded' && face.family) {
          loadedPageFonts.add(face.family.replace(/['"]/g, '').trim().toLowerCase());
        }
      }
      fontSetCache.set(fontSet, { size, status, fonts: loadedPageFonts });
      return loadedPageFonts;
    };

    patchMethod(FontFaceSet.prototype, 'check', (orig) => ({
      check(font, text) {
        const families = extractFamilyNames(font);
        if (families.some((name) => SAFE_FONTS.has(name))) {
          return orig.call(this, font, text);
        }
        const loadedPageFonts = getLoadedPageFonts(this);
        if (!families.some((name) => loadedPageFonts.has(name))) {
          return false;
        }
        return orig.call(this, font, text);
      }
    }).check);
  }
})();
