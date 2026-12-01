/**
 * Offscreen Web Audio pipeline for per-tab volume control (0% to 200%) without pitch shift.
 */

const pipelines = new Map();

function clampGain(volumePercent) {
  const clamped = Math.max(0, Math.min(200, Number(volumePercent) || 0));
  return clamped / 100;
}

async function stopTabPipeline(tabId) {
  const entry = pipelines.get(tabId);
  if (!entry) return pipelines.size;

  pipelines.delete(tabId);

  try {
    entry.source.disconnect();
    entry.gainNode.disconnect();
  } catch {
    // Ignore disconnect errors if already closed.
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

async function startTabPipeline(tabId, streamId, volumePercent) {
  if (pipelines.has(tabId)) {
    updateTabVolume(tabId, volumePercent);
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
  const gainNode = audioCtx.createGain();
  gainNode.gain.value = clampGain(volumePercent);

  source.connect(gainNode);
  gainNode.connect(audioCtx.destination);

  pipelines.set(tabId, { audioCtx, source, gainNode, stream });

  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => {
      stopTabPipeline(tabId);
    });
  }
}

function updateTabVolume(tabId, volumePercent) {
  const entry = pipelines.get(tabId);
  if (!entry) return false;

  const targetGain = clampGain(volumePercent);
  entry.gainNode.gain.setTargetAtTime(targetGain, entry.audioCtx.currentTime, 0.015);
  return true;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== 'offscreen') return false;

  (async () => {
    try {
      if (message.type === 'START_CAPTURE') {
        await startTabPipeline(message.tabId, message.streamId, message.volume);
        sendResponse({ ok: true, hasStream: true });
        return;
      }

      if (message.type === 'UPDATE_VOLUME') {
        const hasStream = updateTabVolume(message.tabId, message.volume);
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
