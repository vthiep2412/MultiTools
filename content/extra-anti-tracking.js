(() => {
  const targetWin = window;
  const targetDoc = targetWin.document;

  const nativeToString = Function.prototype.toString;
  const maskedFns = new WeakMap();
  const maskNative = (fn, name) => {
    if (typeof fn === 'function') {
      maskedFns.set(fn, `function ${name || fn.name || ''}() { [native code] }`);
    }
    return fn;
  };
  const wrappedToString = ({
    toString() {
      if (maskedFns.has(this)) return maskedFns.get(this);
      return nativeToString.call(this);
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
    // Ignore if non-configurable.
  }

  const lockProp = (obj, prop, getter) => {
    try {
      const desc = Object.getOwnPropertyDescriptor(
        {
          get [prop]() {
            return getter();
          },
          set [prop](_) {}
        },
        prop
      );
      maskNative(desc.get, `get ${prop}`);
      maskNative(desc.set, `set ${prop}`);
      Object.defineProperty(obj, prop, {
        get: desc.get,
        set: desc.set,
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
      const desc = Object.getOwnPropertyDescriptor(
        {
          get [name]() {
            return null;
          },
          set [name](_) {}
        },
        name
      );
      maskNative(desc.get, `get ${name}`);
      maskNative(desc.set, `set ${name}`);
      Object.defineProperty(obj, name, {
        get: desc.get,
        set: desc.set,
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
  targetWin.setInterval = maskNative(
    ({
      setInterval(fn, delay, ...args) {
        const fnStr = typeof fn === 'function' ? fn.toString() : String(fn);
        if (fnStr.includes('debugger')) {
          return -1;
        }
        return nativeInterval.call(this, fn, delay, ...args);
      }
    }).setInterval,
    'setInterval'
  );
})();
