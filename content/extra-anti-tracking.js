(() => {
  const SEEN_SYM = Symbol.for('kq7z.a');
  if (globalThis[SEEN_SYM]) return;
  Object.defineProperty(globalThis, SEEN_SYM, {
    value: true,
    configurable: false,
    enumerable: false,
    writable: false
  });

  const targetWin = window;
  const targetDoc = targetWin.document;

  const lockProp = (obj, prop, getter) => {
    try {
      Object.defineProperty(obj, prop, {
        get: getter,
        set: () => {},
        configurable: true
      });
    } catch {
      // Ignore non-configurable properties.
    }
  };

  // 1. Spoof tab visibility and focus state
  lockProp(targetDoc, 'hidden', () => false);
  lockProp(targetDoc, 'visibilityState', () => 'visible');
  lockProp(targetDoc, 'webkitHidden', () => false);
  lockProp(targetDoc, 'webkitVisibilityState', () => 'visible');

  // 2. Spoof fullscreen properties
  const getDocEl = () => targetDoc.documentElement;
  lockProp(targetDoc, 'fullscreenElement', getDocEl);
  lockProp(targetDoc, 'webkitFullscreenElement', getDocEl);
  lockProp(targetDoc, 'mozFullScreenElement', getDocEl);

  // 3. Match window bounds so devtools docking goes undetected
  lockProp(targetWin, 'outerWidth', () => targetWin.innerWidth);
  lockProp(targetWin, 'outerHeight', () => targetWin.innerHeight);

  // 4. Drop telemetry and surveillance events at capture phase
  const blockedEvents = [
    'mousemove',
    'pointermove',
    'pointerrawupdate',
    'visibilitychange',
    'webkitvisibilitychange',
    'blur',
    'focusout',
    'fullscreenchange',
    'webkitfullscreenchange'
  ];

  const stopEvent = (e) => {
    e.stopImmediatePropagation();
  };

  for (const evt of blockedEvents) {
    targetWin.addEventListener(evt, stopEvent, true);
    targetDoc.addEventListener(evt, stopEvent, true);
  }

  // 5. Neutralize inline event setters
  const killHandler = (obj, name) => {
    try {
      Object.defineProperty(obj, name, {
        get: () => null,
        set: () => {},
        configurable: true
      });
    } catch {
      // Ignore non-configurable properties.
    }
  };

  const handlers = [
    'onblur',
    'onfocus',
    'onvisibilitychange',
    'onfullscreenchange',
    'onmousemove',
    'onpointermove'
  ];

  for (const h of handlers) {
    killHandler(targetWin, h);
    killHandler(targetDoc, h);
  }

  // 6. Neutralize debugger freeze loops inside intervals
  const nativeInterval = targetWin.setInterval;
  targetWin.setInterval = function (fn, delay, ...args) {
    const fnStr = typeof fn === 'function' ? fn.toString() : String(fn);
    if (fnStr.includes('debugger')) {
      return -1;
    }
    return nativeInterval.call(this, fn, delay, ...args);
  };
})();
