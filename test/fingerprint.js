(() => {
  function hashBytes(arr) {
    let h = 2166136261;
    for (let i = 0; i < arr.length; i++) {
      h ^= arr[i];
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function renderCanvasHash() {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 40;
    const cctx = canvas.getContext('2d');
    cctx.fillStyle = '#3688c9';
    cctx.fillRect(0, 0, 160, 40);
    cctx.fillStyle = '#ffffff';
    cctx.font = '16px sans-serif';
    cctx.fillText('MultiTools FP', 10, 26);
    const imgData = cctx.getImageData(0, 0, 160, 40).data;
    return hashBytes(imgData);
  }

  async function runProbes() {
    // 1. Navigator & Battery
    const navInfo = {
      hardwareConcurrency: navigator.hardwareConcurrency,
      maxTouchPoints: navigator.maxTouchPoints,
      connection: navigator.connection ? {
        effectiveType: navigator.connection.effectiveType,
        downlink: navigator.connection.downlink,
        rtt: navigator.connection.rtt,
        saveData: navigator.connection.saveData
      } : null
    };
    if (navigator.getBattery) {
      try {
        const bat = await navigator.getBattery();
        navInfo.battery = {
          charging: bat.charging,
          level: bat.level,
          chargingTime: bat.chargingTime,
          dischargingTime: bat.dischargingTime
        };
      } catch (e) {
        navInfo.batteryError = e.message;
      }
    }
    document.getElementById('navOut').textContent = JSON.stringify(navInfo, null, 2);
    const navClamped = navInfo.hardwareConcurrency <= 8 && navInfo.maxTouchPoints === 0;
    window.MTTest.setStatus('navigator', navClamped ? 'pass' : 'warn');

    // 2. Media Devices
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mapped = devices.map((d) => ({ kind: d.kind, label: d.label, deviceId: d.deviceId }));
      document.getElementById('mediaOut').textContent = JSON.stringify(mapped, null, 2);
      const noRealLabels = mapped.every((d) => !d.label);
      window.MTTest.setStatus('media', noRealLabels ? 'pass' : 'warn');
    } catch (e) {
      document.getElementById('mediaOut').textContent = e.message;
      window.MTTest.setStatus('media', 'fail');
    }

    // 3. WebRTC
    const webrtcOut = document.getElementById('webrtcOut');
    window.MTTest.setStatus('webrtc', 'pending');
    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      const candidates = [];
      let settled = false;
      const finishWebRTC = () => {
        if (settled) return;
        settled = true;
        const hasLocalLeak = candidates.some((c) => /\b(?:\d{1,3}\.){3}\d{1,3}\b|\.local\b/i.test(c));
        if (candidates.length === 0) {
          webrtcOut.textContent = 'No local/mDNS ICE candidates exposed.';
          window.MTTest.setStatus('webrtc', 'pass');
        } else {
          webrtcOut.textContent = candidates.join('\n');
          window.MTTest.setStatus('webrtc', hasLocalLeak ? 'fail' : 'pass');
        }
        try { pc.close(); } catch {}
      };
      pc.createDataChannel('test');
      pc.onicecandidate = (e) => {
        if (e.candidate) {
          candidates.push(e.candidate.candidate);
        } else {
          finishWebRTC();
        }
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      setTimeout(finishWebRTC, 1200);
    } catch (e) {
      webrtcOut.textContent = e.message;
      window.MTTest.setStatus('webrtc', 'pass');
    }

    // 4. Screen
    const screenInfo = {
      width: screen.width,
      height: screen.height,
      availWidth: screen.availWidth,
      availHeight: screen.availHeight,
      colorDepth: screen.colorDepth,
      pixelDepth: screen.pixelDepth,
      devicePixelRatio: window.devicePixelRatio
    };
    document.getElementById('screenOut').textContent = JSON.stringify(screenInfo, null, 2);
    window.MTTest.setStatus('screen', screenInfo.colorDepth === 24 && screenInfo.pixelDepth === 24 ? 'pass' : 'warn');

    // 5. WebGL
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const webglInfo = {
        VENDOR: gl.getParameter(gl.VENDOR),
        RENDERER: gl.getParameter(gl.RENDERER),
        UNMASKED_VENDOR_WEBGL: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
        UNMASKED_RENDERER_WEBGL: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
        MAX_TEXTURE_SIZE: gl.getParameter(gl.MAX_TEXTURE_SIZE)
      };
      document.getElementById('webglOut').textContent = JSON.stringify(webglInfo, null, 2);
      const masked = !dbg || /Google|Intel|Generic|ANGLE/i.test(String(webglInfo.UNMASKED_RENDERER_WEBGL || ''));
      window.MTTest.setStatus('webgl', masked ? 'pass' : 'warn');
    } catch (e) {
      document.getElementById('webglOut').textContent = e.message;
      window.MTTest.setStatus('webgl', 'fail');
    }

    // 6. Canvas & Audio (deterministic check)
    const canvasHash1 = renderCanvasHash();
    const canvasHash2 = renderCanvasHash();
    let audioHash = 'unavailable';
    let audioOk = false;
    try {
      const oac = new OfflineAudioContext(1, 4410, 44100);
      const osc = oac.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 1000;
      osc.connect(oac.destination);
      osc.start(0);
      const buf = await oac.startRendering();
      const ch = buf.getChannelData(0);
      const bytes = new Uint8Array(ch.buffer, 0, 512);
      audioHash = hashBytes(bytes);
      audioOk = true;
    } catch (e) {
      audioHash = e.message;
    }
    const deterministic = canvasHash1 === canvasHash2;
    document.getElementById('canvasAudioOut').textContent = JSON.stringify({
      canvasHash1,
      canvasHash2,
      deterministic,
      audioHash
    }, null, 2);
    window.MTTest.setStatus('canvas-audio', deterministic && audioOk ? 'pass' : 'fail');

    // 7. Fonts
    const testFonts = ['Arial', 'Segoe UI', 'Times New Roman', 'Comic Sans MS', 'Papyrus', 'Impact'];
    const fontResults = {};
    for (const f of testFonts) {
      fontResults[f] = document.fonts.check(`12px "${f}"`);
    }
    document.getElementById('fontsOut').textContent = JSON.stringify(fontResults, null, 2);
    window.MTTest.setStatus('fonts', 'pass');
  }

  window.MTTest.ensureSummaryBar(runProbes);
  runProbes();
})();
