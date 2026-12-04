(() => {
  const eventCounts = {
    mousemove: 0,
    pointermove: 0,
    visibilitychange: 0,
    blur: 0,
    focusout: 0
  };

  for (const evt of Object.keys(eventCounts)) {
    window.addEventListener(evt, () => {
      eventCounts[evt] += 1;
      renderEvents();
    });
  }

  function runAllAutoTests() {
    // 1. Visibility spoofing
    const hiddenDesc = Object.getOwnPropertyDescriptor(document, 'hidden');
    const visSpoofed = Boolean(hiddenDesc?.get) && document.hidden === false && document.visibilityState === 'visible';
    document.getElementById('visOut').textContent = JSON.stringify({
      hiddenGetterPatched: Boolean(hiddenDesc?.get),
      hidden: document.hidden,
      visibilityState: document.visibilityState,
      webkitHidden: document.webkitHidden,
      webkitVisibilityState: document.webkitVisibilityState
    }, null, 2);
    window.MTTest.setStatus('visibility', visSpoofed ? 'pass' : 'fail', visSpoofed ? 'Visibility getters spoofed.' : 'Native visibility (Extra Anti-Tracking is OFF for this site).');

    // 2. Fullscreen spoofing
    const fsSpoofed =
      document.fullscreenElement === document.documentElement &&
      document.webkitFullscreenElement === document.documentElement &&
      document.mozFullScreenElement === document.documentElement;
    document.getElementById('fsOut').textContent = JSON.stringify({
      fullscreenElementIsHtml: document.fullscreenElement === document.documentElement,
      webkitFullscreenElementIsHtml: document.webkitFullscreenElement === document.documentElement,
      mozFullScreenElementIsHtml: document.mozFullScreenElement === document.documentElement
    }, null, 2);
    window.MTTest.setStatus('fullscreen', fsSpoofed ? 'pass' : 'fail', fsSpoofed ? 'All fullscreen properties spoofed to <html>.' : 'Not spoofed.');

    // 3. Window bounds match
    const outerDesc = Object.getOwnPropertyDescriptor(window, 'outerWidth');
    const boundsSpoofed =
      Boolean(outerDesc?.get) &&
      window.outerWidth === window.innerWidth &&
      window.outerHeight === window.innerHeight;
    document.getElementById('boundsOut').textContent = JSON.stringify({
      outerWidthGetterPatched: Boolean(outerDesc?.get),
      innerWidth: window.innerWidth,
      outerWidth: window.outerWidth,
      widthMatches: window.outerWidth === window.innerWidth,
      innerHeight: window.innerHeight,
      outerHeight: window.outerHeight,
      heightMatches: window.outerHeight === window.innerHeight
    }, null, 2);
    window.MTTest.setStatus('bounds', boundsSpoofed ? 'pass' : 'fail', boundsSpoofed ? 'outerWidth/Height locked to innerWidth/Height.' : 'Window bounds not locked.');

    // 4. Inline handler + synthetic telemetry event drop
    window.onmousemove = () => {};
    const inlineSetterBlocked = window.onmousemove === null;
    const before = { ...eventCounts };
    window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    window.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    window.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    const syntheticLeaked =
      eventCounts.mousemove > before.mousemove ||
      eventCounts.visibilitychange > before.visibilitychange ||
      eventCounts.blur > before.blur;
    renderEvents(inlineSetterBlocked);
    const eventsPass = inlineSetterBlocked && !syntheticLeaked;
    window.MTTest.setStatus('events', eventsPass ? 'pass' : 'fail', eventsPass ? 'Inline handlers & telemetry events blocked.' : 'Events or inline handlers not blocked.');

    // 5. Debugger interval neutralizer
    const id = window.setInterval(function () {
      // debugger
    }, 5000);
    const dbgBlocked = id === -1;
    if (!dbgBlocked && id > 0) clearInterval(id);
    document.getElementById('debuggerOut').textContent = JSON.stringify({
      returnedIntervalId: id,
      blocked: dbgBlocked
    }, null, 2);
    window.MTTest.setStatus('debugger', dbgBlocked ? 'pass' : 'fail', dbgBlocked ? 'Debugger interval neutralized (returned -1).' : 'Interval was scheduled normally.');
  }

  function renderEvents(inlineSetterBlocked) {
    if (typeof inlineSetterBlocked !== 'boolean') {
      window.onmousemove = () => {};
      inlineSetterBlocked = window.onmousemove === null;
    }
    document.getElementById('eventsOut').textContent = JSON.stringify({
      inlineOnMouseMoveBlocked: inlineSetterBlocked,
      receivedCounts: eventCounts
    }, null, 2);
  }

  document.getElementById('testDebuggerBtn')?.addEventListener('click', runAllAutoTests);
  window.MTTest.ensureSummaryBar(runAllAutoTests);
  runAllAutoTests();
})();
