/**
 * Offscreen Web Audio pipeline for per-tab volume control (0% to 200%) without pitch shift,
 * automatic peak soft limiting above 100%, and optional stereo-to-mono downmix.
 */

const pipelines = new Map();
let sharedAudioCtx = null;
let suspendTimer = null;
let suspendPromise = null;
let activeStarts = 0;

function clampVolume(volumePercent) {
  return Math.max(0, Math.min(200, Math.round(Number(volumePercent) || 0)));
}

function clampGain(volumePercent) {
  return clampVolume(volumePercent) / 100;
}

function getOrCreateSharedAudioContext() {
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  sharedAudioCtx = new AudioContext({ latencyHint: 'playback' });
  return sharedAudioCtx;
}

function hasAnyAudiblePipeline() {
  for (const entry of pipelines.values()) {
    if (entry.volume > 0) return true;
  }
  return false;
}

function clearSuspendTimer() {
  if (suspendTimer !== null) {
    clearTimeout(suspendTimer);
    suspendTimer = null;
  }
}

async function syncAudioContextPowerState() {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    clearSuspendTimer();
    return;
  }

  if (pipelines.size === 0) {
    clearSuspendTimer();
    return;
  }

  if (hasAnyAudiblePipeline()) {
    clearSuspendTimer();
    if (suspendPromise) {
      try {
        await suspendPromise;
      } catch {
        // Ignore suspend errors if context closed mid-flight.
      }
    }
    if (
      sharedAudioCtx &&
      sharedAudioCtx.state === 'suspended' &&
      hasAnyAudiblePipeline()
    ) {
      try {
        await sharedAudioCtx.resume();
      } catch {
        // Ignore resume errors if context closed mid-flight.
      }
    }
    return;
  }

  if (suspendTimer === null && !suspendPromise && sharedAudioCtx.state === 'running') {
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (
        sharedAudioCtx &&
        sharedAudioCtx.state === 'running' &&
        pipelines.size > 0 &&
        !hasAnyAudiblePipeline()
      ) {
        const ctx = sharedAudioCtx;
        const pending = ctx.suspend().catch(() => {});
        suspendPromise = pending;
        pending.finally(() => {
          if (suspendPromise === pending) {
            suspendPromise = null;
          }
          if (sharedAudioCtx === ctx && hasAnyAudiblePipeline()) {
            syncAudioContextPowerState();
          }
        });
      }
    }, 60);
  }
}

async function closeSharedAudioContextIfIdle() {
  if (pipelines.size > 0 || activeStarts > 0) return;
  clearSuspendTimer();
  suspendPromise = null;
  const ctx = sharedAudioCtx;
  sharedAudioCtx = null;
  if (ctx && ctx.state !== 'closed') {
    try {
      await ctx.close();
    } catch {
      // Ignore already-closed AudioContext.
    }
  }
}

function applyAudioNodes(entry, volumePercent, mono) {
  const ctx = entry.audioCtx;
  const volume = clampVolume(volumePercent);
  const now = ctx.currentTime;
  entry.volume = volume;

  entry.monoNode.channelInterpretation = 'speakers';
  if (mono) {
    entry.monoNode.channelCount = 1;
    entry.monoNode.channelCountMode = 'explicit';
  } else {
    entry.monoNode.channelCount = 2;
    entry.monoNode.channelCountMode = 'max';
  }

  entry.gainNode.gain.setTargetAtTime(clampGain(volume), now, 0.015);

  if (volume > 100) {
    if (!entry.limiterNode) {
      entry.limiterNode = ctx.createDynamicsCompressor();
    }
    entry.limiterNode.threshold.setValueAtTime(-1, now);
    entry.limiterNode.knee.setValueAtTime(6, now);
    entry.limiterNode.ratio.setValueAtTime(20, now);
    entry.limiterNode.attack.setValueAtTime(0.002, now);
    entry.limiterNode.release.setValueAtTime(0.08, now);

    if (entry.outputRoute !== 'limiter') {
      if (entry.outputRoute === 'direct') {
        try {
          entry.gainNode.disconnect(ctx.destination);
        } catch {
          // Ignore if already disconnected.
        }
      }
      entry.gainNode.connect(entry.limiterNode);
      entry.limiterNode.connect(ctx.destination);
      entry.outputRoute = 'limiter';
    }
  } else if (entry.outputRoute !== 'direct') {
    if (entry.outputRoute === 'limiter' && entry.limiterNode) {
      try {
        entry.gainNode.disconnect(entry.limiterNode);
      } catch {
        // Ignore if already disconnected.
      }
      try {
        entry.limiterNode.disconnect(ctx.destination);
      } catch {
        // Ignore if already disconnected.
      }
    }
    entry.gainNode.connect(ctx.destination);
    entry.outputRoute = 'direct';
  }
}

async function stopTabPipeline(tabId) {
  const entry = pipelines.get(tabId);
  if (!entry) return pipelines.size;

  pipelines.delete(tabId);

  for (const node of [entry.source, entry.monoNode, entry.gainNode, entry.limiterNode]) {
    if (!node) continue;
    try {
      node.disconnect();
    } catch {
      // Ignore disconnect errors if already closed.
    }
  }

  for (const track of entry.stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore already-stopped tracks.
    }
  }

  if (pipelines.size === 0) {
    await closeSharedAudioContextIfIdle();
  } else {
    syncAudioContextPowerState();
  }

  return pipelines.size;
}

async function startTabPipeline(tabId, streamId, volumePercent, mono = false) {
  if (pipelines.has(tabId)) {
    updateTabConfig(tabId, volumePercent, mono);
    return;
  }

  activeStarts += 1;
  let stream = null;
  let registered = false;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId
        }
      },
      video: false
    });

    const audioCtx = getOrCreateSharedAudioContext();
    const initialVolume = clampVolume(volumePercent);
    if (initialVolume > 0) {
      clearSuspendTimer();
      if (suspendPromise) {
        try {
          await suspendPromise;
        } catch {
          // Ignore suspend errors if context closed mid-flight.
        }
      }
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
    }

    const source = audioCtx.createMediaStreamSource(stream);
    const monoNode = audioCtx.createGain();
    const gainNode = audioCtx.createGain();

    const entry = {
      audioCtx,
      source,
      monoNode,
      gainNode,
      limiterNode: null,
      outputRoute: 'none',
      volume: initialVolume,
      stream
    };
    gainNode.gain.value = clampGain(initialVolume);
    source.connect(monoNode);
    monoNode.connect(gainNode);
    applyAudioNodes(entry, initialVolume, Boolean(mono));

    pipelines.set(tabId, entry);
    registered = true;
    syncAudioContextPowerState();

    for (const track of stream.getTracks()) {
      track.addEventListener('ended', () => {
        if (!pipelines.has(tabId)) return;
        stopTabPipeline(tabId);
        chrome.runtime.sendMessage({ type: 'OFFSCREEN_STREAM_ENDED', tabId }).catch(() => {});
      });
    }
  } catch (err) {
    if (!registered && stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore already-stopped tracks.
        }
      }
    }
    throw err;
  } finally {
    activeStarts = Math.max(0, activeStarts - 1);
    if (pipelines.size === 0 && activeStarts === 0) {
      await closeSharedAudioContextIfIdle();
    }
  }
}

function updateTabConfig(tabId, volumePercent, mono = false) {
  const entry = pipelines.get(tabId);
  if (!entry) return false;

  applyAudioNodes(entry, volumePercent, Boolean(mono));
  syncAudioContextPowerState();
  return true;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== 'offscreen') return false;

  (async () => {
    try {
      if (message.type === 'START_CAPTURE') {
        await startTabPipeline(message.tabId, message.streamId, message.volume, message.mono);
        sendResponse({ ok: true, hasStream: true });
        return;
      }

      if (message.type === 'UPDATE_VOLUME') {
        const hasStream = updateTabConfig(message.tabId, message.volume, message.mono);
        sendResponse({ ok: true, hasStream });
        return;
      }

      if (message.type === 'STOP_CAPTURE') {
        const remaining = await stopTabPipeline(message.tabId);
        sendResponse({ ok: true, remaining });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown offscreen message type.' });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();

  return true;
});
