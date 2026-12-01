/**
 * Offscreen Web Audio pipeline for per-tab volume control (0% to 200%) without pitch shift,
 * automatic peak soft limiting above 100%, and optional stereo-to-mono downmix.
 */

const pipelines = new Map();

function clampVolume(volumePercent) {
  return Math.max(0, Math.min(200, Math.round(Number(volumePercent) || 0)));
}

function clampGain(volumePercent) {
  return clampVolume(volumePercent) / 100;
}

function applyAudioNodes(entry, volumePercent, mono) {
  const volume = clampVolume(volumePercent);
  const now = entry.audioCtx.currentTime;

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
    entry.limiterNode.threshold.setValueAtTime(-1, now);
    entry.limiterNode.knee.setValueAtTime(6, now);
    entry.limiterNode.ratio.setValueAtTime(20, now);
  } else {
    entry.limiterNode.threshold.setValueAtTime(0, now);
    entry.limiterNode.knee.setValueAtTime(0, now);
    entry.limiterNode.ratio.setValueAtTime(1, now);
  }
  entry.limiterNode.attack.setValueAtTime(0.002, now);
  entry.limiterNode.release.setValueAtTime(0.08, now);
}

async function stopTabPipeline(tabId) {
  const entry = pipelines.get(tabId);
  if (!entry) return pipelines.size;

  pipelines.delete(tabId);

  for (const node of [entry.source, entry.monoNode, entry.gainNode, entry.limiterNode]) {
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

  try {
    await entry.audioCtx.close();
  } catch {
    // Ignore already-closed AudioContext.
  }

  return pipelines.size;
}

async function startTabPipeline(tabId, streamId, volumePercent, mono = false) {
  if (pipelines.has(tabId)) {
    updateTabConfig(tabId, volumePercent, mono);
    return;
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId
      }
    },
    video: false
  });

  const audioCtx = new AudioContext();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  const source = audioCtx.createMediaStreamSource(stream);
  const monoNode = audioCtx.createGain();
  const gainNode = audioCtx.createGain();
  const limiterNode = audioCtx.createDynamicsCompressor();

  const entry = { audioCtx, source, monoNode, gainNode, limiterNode, stream };
  gainNode.gain.value = clampGain(volumePercent);
  applyAudioNodes(entry, volumePercent, Boolean(mono));

  source.connect(monoNode);
  monoNode.connect(gainNode);
  gainNode.connect(limiterNode);
  limiterNode.connect(audioCtx.destination);

  pipelines.set(tabId, entry);

  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => {
      if (!pipelines.has(tabId)) return;
      stopTabPipeline(tabId);
      chrome.runtime.sendMessage({ type: 'OFFSCREEN_STREAM_ENDED', tabId }).catch(() => {});
    });
  }
}

function updateTabConfig(tabId, volumePercent, mono = false) {
  const entry = pipelines.get(tabId);
  if (!entry) return false;

  applyAudioNodes(entry, volumePercent, Boolean(mono));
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
