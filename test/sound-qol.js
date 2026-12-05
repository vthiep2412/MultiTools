(() => {
  let ctx = null;
  let osc = null;
  let gain = null;
  const audioStatus = document.getElementById('audioStatus');
  const ctrlSLog = document.getElementById('ctrlSLog');
  const ctrlDLog = document.getElementById('ctrlDLog');
  const mouseNavLog = document.getElementById('mouseNavLog');

  document.getElementById('playToneBtn')?.addEventListener('click', () => {
    if (osc) return;
    ctx = new AudioContext();
    osc = ctx.createOscillator();
    gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 330;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    audioStatus.textContent = 'Playing 330 Hz sine wave. Adjust volume in MultiTools popup.';
  });

  document.getElementById('stopToneBtn')?.addEventListener('click', () => {
    if (osc) {
      osc.stop();
      osc.disconnect();
      osc = null;
    }
    if (ctx) {
      ctx.close();
      ctx = null;
    }
    audioStatus.textContent = 'Stopped.';
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      ctrlSLog.textContent = `Keydown observed: defaultPrevented=${e.defaultPrevented} at ${new Date().toLocaleTimeString()}`;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      ctrlDLog.textContent = `Keydown observed: defaultPrevented=${e.defaultPrevented} at ${new Date().toLocaleTimeString()}`;
    }
  });

  document.getElementById('pushHistoryBtn')?.addEventListener('click', () => {
    history.pushState({ step: Date.now() }, '', '#history-' + Math.floor(Math.random() * 1000));
    mouseNavLog.textContent = `History state pushed (${location.hash}). Try mouse side Back button now.`;
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 3 || e.button === 4) {
      mouseNavLog.textContent = `Mouse button ${e.button} observed: defaultPrevented=${e.defaultPrevented}`;
    }
  });

  function runAllAutoTests() {
    // 1. Sound Control requires interacting with the MultiTools popup (tabCapture/offscreen)
    window.MTTest.setStatus('sound-control', 'manual');

    // 2. Tab Freeze (manual context menu)
    window.MTTest.setStatus('tab-freeze', 'manual');

    // 3. Block Ctrl+S (synthetic keydown probe)
    const ctrlSEv = new KeyboardEvent('keydown', {
      key: 's',
      code: 'KeyS',
      ctrlKey: true,
      cancelable: true,
      bubbles: true
    });
    window.dispatchEvent(ctrlSEv);
    ctrlSLog.textContent = `Auto probe: Ctrl+S defaultPrevented=${ctrlSEv.defaultPrevented}`;
    window.MTTest.setStatus('ctrl-s', ctrlSEv.defaultPrevented ? 'pass' : 'fail');

    // 4. Block Ctrl+D (synthetic keydown probe)
    const ctrlDEv = new KeyboardEvent('keydown', {
      key: 'd',
      code: 'KeyD',
      ctrlKey: true,
      cancelable: true,
      bubbles: true
    });
    window.dispatchEvent(ctrlDEv);
    ctrlDLog.textContent = `Auto probe: Ctrl+D defaultPrevented=${ctrlDEv.defaultPrevented}`;
    window.MTTest.setStatus('ctrl-d', ctrlDEv.defaultPrevented ? 'pass' : 'fail');

    // 4. Block Mouse Side Nav (synthetic mousedown/mouseup button 3 & 4)
    const btn3Ev = new MouseEvent('mousedown', { button: 3, cancelable: true, bubbles: true });
    const btn4Ev = new MouseEvent('mouseup', { button: 4, cancelable: true, bubbles: true });
    window.dispatchEvent(btn3Ev);
    window.dispatchEvent(btn4Ev);
    const mouseBlocked = btn3Ev.defaultPrevented && btn4Ev.defaultPrevented;
    mouseNavLog.textContent = `Auto probe: button3 defaultPrevented=${btn3Ev.defaultPrevented}, button4 defaultPrevented=${btn4Ev.defaultPrevented}`;
    window.MTTest.setStatus('mouse-nav', mouseBlocked ? 'pass' : 'fail');

    // 5. Spotify Unlocker (external origin)
    window.MTTest.setStatus('spotify', 'manual');
  }

  window.MTTest.ensureSummaryBar(runAllAutoTests);
  runAllAutoTests();
})();
