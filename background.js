import { getState } from './shared/tools-registry.js';
import { inspectUrlDomain } from './shared/punycode.js';

const OFFSCREEN_PATH = 'offscreen/offscreen.html';
const WARNING_PATH = 'protection/unicode-warning.html';
const SPOTIFY_SCRIPT_ID = 'spotify-unlocker';
const SPOTIFY_MATCHES = ['https://open.spotify.com/*'];
const MENU_FREEZE_THIS = 'freeze-this-tab';

let offscreenCreating = null;
let qolSyncQueue = Promise.resolve();
const tabVolumeQueues = new Map();

function enqueueTabVolume(tabId, task) {
  const prev = tabVolumeQueues.get(tabId) || Promise.resolve();
  const next = prev.then(task, task);
  tabVolumeQueues.set(tabId, next);
  next.finally(() => {
    if (tabVolumeQueues.get(tabId) === next) {
      tabVolumeQueues.delete(tabId);
    }
  });
  return next;
}

async function hasOffscreenDocument() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)]
  });
  return contexts.length > 0;
}

async function ensureOffscreenDocument() {
  if (await hasOffscreenDocument()) return;
  if (offscreenCreating) {
    await offscreenCreating;
    return;
  }

  offscreenCreating = chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ['USER_MEDIA'],
    justification: 'Adjust per-tab audio volume up to 200% without pitch change.'
  });

  try {
    await offscreenCreating;
  } finally {
    offscreenCreating = null;
  }
}

async function getTabVolumesMap() {
  const data = await chrome.storage.session.get('tabVolumes');
  return data.tabVolumes && typeof data.tabVolumes === 'object' ? data.tabVolumes : {};
}

async function setStoredTabVolume(tabId, volume) {
  const map = await getTabVolumesMap();
  map[String(tabId)] = volume;
  await chrome.storage.session.set({ tabVolumes: map });
}

async function clearStoredTabVolume(tabId) {
  const map = await getTabVolumesMap();
  if (String(tabId) in map) {
    delete map[String(tabId)];
    await chrome.storage.session.set({ tabVolumes: map });
  }
}

async function stopTabAudio(tabId) {
  await clearStoredTabVolume(tabId);
  if (!(await hasOffscreenDocument())) return;

  try {
    const res = await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'STOP_CAPTURE',
      tabId
    });
    if (res?.ok && res.remaining === 0) {
      await chrome.offscreen.closeDocument();
    }
  } catch {
    // Offscreen document may already be closed.
  }
}

async function setTabVolume(tabId, rawVolume) {
  return enqueueTabVolume(tabId, async () => {
    const volume = Math.max(0, Math.min(200, Math.round(Number(rawVolume) || 0)));

    if (await hasOffscreenDocument()) {
      const updateRes = await chrome.runtime.sendMessage({
        target: 'offscreen',
        type: 'UPDATE_VOLUME',
        tabId,
        volume
      });

      if (updateRes?.ok && updateRes.hasStream) {
        await setStoredTabVolume(tabId, volume);
        return { ok: true, volume };
      }
    }

    await ensureOffscreenDocument();
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    const startRes = await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'START_CAPTURE',
      tabId,
      streamId,
      volume
    });

    if (!startRes?.ok) {
      throw new Error(startRes?.error || 'Failed to start tab audio capture.');
    }

    await setStoredTabVolume(tabId, volume);
    return { ok: true, volume };
  });
}

async function syncSpotifyUnlocker(enabled) {
  const existing = await chrome.scripting.getRegisteredContentScripts({
    ids: [SPOTIFY_SCRIPT_ID]
  });

  if (enabled) {
    if (existing.length === 0) {
      await chrome.scripting.registerContentScripts([
        {
          id: SPOTIFY_SCRIPT_ID,
          matches: SPOTIFY_MATCHES,
          js: ['content/spotify-unlocker.js'],
          runAt: 'document_start',
          world: 'MAIN'
        }
      ]);
    }

    const tabs = await chrome.tabs.query({ url: SPOTIFY_MATCHES });
    for (const tab of tabs) {
      if (typeof tab.id !== 'number' || tab.discarded) continue;
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content/spotify-unlocker.js'],
          world: 'MAIN'
        });
      } catch {
        // Ignore restricted or transitioning tabs.
      }
    }
    return;
  }

  if (existing.length > 0) {
    await chrome.scripting.unregisterContentScripts({ ids: [SPOTIFY_SCRIPT_ID] });
  }

  const tabs = await chrome.tabs.query({ url: SPOTIFY_MATCHES });
  for (const tab of tabs) {
    if (typeof tab.id !== 'number' || tab.discarded) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: () => {
          window.__multitoolsSpotifyUnlocker?.disable?.();
        }
      });
    } catch {
      // Ignore restricted or transitioning tabs.
    }
  }
}

function removeAllContextMenus() {
  return new Promise((resolve) => {
    try {
      chrome.contextMenus.removeAll(() => resolve(chrome.runtime.lastError?.message || null));
    } catch (err) {
      resolve(err?.message || String(err));
    }
  });
}

function createContextMenu(props) {
  return new Promise((resolve) => {
    try {
      chrome.contextMenus.create(props, () => {
        const errMsg = chrome.runtime.lastError?.message || null;
        resolve({ ok: !errMsg, error: errMsg });
      });
    } catch (err) {
      resolve({ ok: false, error: err?.message || String(err) });
    }
  });
}

async function syncTabFreezeMenu(enabled) {
  await removeAllContextMenus();
  const hasTabContext = Boolean(chrome.contextMenus?.ContextType?.TAB);
  if (!enabled) {
    console.info('[Multitools] Tab freeze menu cleared (disabled).');
    return { ok: true, hasTabContext, error: null };
  }

  const contexts = ['action'];
  if (hasTabContext) {
    contexts.push('tab');
  }

  const res = await createContextMenu({
    id: MENU_FREEZE_THIS,
    title: 'Unload This Tab',
    contexts
  });

  console.info('[Multitools] Tab freeze menu synced:', { contexts, ...res });
  return { ...res, hasTabContext };
}

function enqueueQolSync() {
  const run = qolSyncQueue.then(async () => {
    const state = await getState();
    let spotifyError = null;
    let tabMenuResult = { ok: true, error: null };

    const [spotifyOutcome, menuOutcome] = await Promise.allSettled([
      syncSpotifyUnlocker(state.qol.spotifyUnlocker),
      syncTabFreezeMenu(state.qol.tabFreezeMenu)
    ]);

    if (spotifyOutcome.status === 'rejected') {
      spotifyError = spotifyOutcome.reason?.message || String(spotifyOutcome.reason);
      console.error('[Multitools] Spotify unlocker sync error:', spotifyOutcome.reason);
    }

    if (menuOutcome.status === 'fulfilled') {
      tabMenuResult = menuOutcome.value;
    } else {
      tabMenuResult = {
        ok: false,
        error: menuOutcome.reason?.message || String(menuOutcome.reason)
      };
      console.error('[Multitools] Tab menu sync error:', menuOutcome.reason);
    }

    return { spotifyError, tabMenuResult };
  });

  qolSyncQueue = run.catch(() => {});
  return run;
}

async function blobToDataUrl(blob) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function createUnloadedFaviconDataUrl(favIconUrl) {
  let bitmap = null;

  if (favIconUrl && (favIconUrl.startsWith('http://') || favIconUrl.startsWith('https://') || favIconUrl.startsWith('data:'))) {
    try {
      const response = await fetch(favIconUrl, { signal: AbortSignal.timeout(1000) });
      if (response.ok || favIconUrl.startsWith('data:')) {
        const blob = await response.blob();
        bitmap = await createImageBitmap(blob);
      }
    } catch {
      bitmap = null;
    }
  }

  const size = bitmap ? Math.max(16, Math.min(64, bitmap.width || 32)) : 32;
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (bitmap) {
    ctx.globalAlpha = 0.45;
    ctx.drawImage(bitmap, 0, 0, size, size);
    bitmap.close();
  } else {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, size * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distinct unloaded indicator dot in the bottom-right corner.
  ctx.globalAlpha = 1;
  const dotX = size * 0.74;
  const dotY = size * 0.74;
  const dotR = Math.max(3, size * 0.22);

  ctx.beginPath();
  ctx.fillStyle = '#0f172a';
  ctx.arc(dotX, dotY, dotR + Math.max(1, size * 0.06), 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.fillStyle = '#38bdf8';
  ctx.arc(dotX, dotY, dotR, 0, Math.PI * 2);
  ctx.fill();

  const pngBlob = await canvas.convertToBlob({ type: 'image/png' });
  return blobToDataUrl(pngBlob);
}

async function markTabUnloaded(tab) {
  if (!tab.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) {
    return;
  }

  const applyTask = (async () => {
    const freshTab = await chrome.tabs.get(tab.id).catch(() => tab);
    const dataUrl = await createUnloadedFaviconDataUrl(freshTab.favIconUrl || '');
    if (!dataUrl) return;

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (href) => {
        const head = document.head || document.documentElement;
        if (!head) return;
        for (const link of document.querySelectorAll('link[rel*="icon"]')) {
          link.remove();
        }
        const iconLink = document.createElement('link');
        iconLink.rel = 'icon';
        iconLink.type = 'image/png';
        iconLink.href = href;
        head.appendChild(iconLink);
      },
      args: [dataUrl]
    });

    // Give Chrome a brief window to snapshot the updated favicon before discarding.
    await new Promise((resolve) => setTimeout(resolve, 350));
  })();

  try {
    await Promise.race([
      applyTask,
      new Promise((resolve) => setTimeout(resolve, 1500))
    ]);
  } catch {
    // Discard must still proceed even if favicon injection is blocked.
  }
}

async function freezeSingleTab(tab) {
  if (!tab || typeof tab.id !== 'number') return;

  if (tab.active) {
    const windowTabs = await chrome.tabs.query({ windowId: tab.windowId });
    const otherTabs = windowTabs.filter((t) => t.id !== tab.id);
    if (otherTabs.length === 0) return;

    const preferred =
      otherTabs.find((t) => !t.discarded && t.index > tab.index) ||
      otherTabs.find((t) => !t.discarded) ||
      otherTabs[0];

    await chrome.tabs.update(preferred.id, { active: true });
  }

  if (!tab.discarded) {
    await markTabUnloaded(tab);
    try {
      await chrome.tabs.discard(tab.id);
    } catch {
      // Chrome blocks discarding certain system or protected tabs.
    }
  }
}

async function getAllowedUnicodeDomains() {
  const data = await chrome.storage.session.get('allowedUnicodeDomains');
  return Array.isArray(data.allowedUnicodeDomains) ? data.allowedUnicodeDomains : [];
}

async function allowUnicodeDomainForSession(domain) {
  const normalized = String(domain || '').toLowerCase().trim();
  if (!normalized) return;
  const list = await getAllowedUnicodeDomains();
  if (!list.includes(normalized)) {
    list.push(normalized);
    await chrome.storage.session.set({ allowedUnicodeDomains: list });
  }
}

function buildWarningPageUrl(targetUrl, check) {
  const warningUrl = new URL(chrome.runtime.getURL(WARNING_PATH));
  warningUrl.searchParams.set('target', targetUrl);
  warningUrl.searchParams.set('current', check.currentDomain);
  warningUrl.searchParams.set('actual', check.actualDomain);
  warningUrl.searchParams.set('reasons', check.reasons.join(', '));
  return warningUrl.toString();
}

function isValidHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

chrome.webNavigation.onBeforeNavigate.addListener(
  async (details) => {
    if (details.frameId !== 0 || details.tabId < 0) return;
    if (details.frameType && details.frameType !== 'outermost_frame') return;
    if (!isValidHttpUrl(details.url)) return;

    const state = await getState();
    if (!state.protection.unicodeDomainWarning) return;

    const check = inspectUrlDomain(details.url);
    if (!check.suspicious) return;

    const allowed = await getAllowedUnicodeDomains();
    if (allowed.includes(check.actualDomain)) return;

    try {
      await chrome.tabs.update(details.tabId, {
        url: buildWarningPageUrl(details.url, check)
      });
    } catch {
      // Ignore if tab closed before redirect.
    }
  },
  { url: [{ schemes: ['http', 'https'] }] }
);

chrome.runtime.onInstalled.addListener(() => {
  enqueueQolSync();
});

chrome.runtime.onStartup.addListener(() => {
  enqueueQolSync();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.qol) {
    enqueueQolSync();
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_FREEZE_THIS) {
    freezeSingleTab(tab);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  stopTabAudio(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.discarded === true) {
    stopTabAudio(tabId);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target === 'offscreen') return false;

  (async () => {
    try {
      if (message.type === 'GET_TAB_VOLUME') {
        const map = await getTabVolumesMap();
        const saved = map[String(message.tabId)];
        sendResponse({ ok: true, volume: typeof saved === 'number' ? saved : 100 });
        return;
      }

      if (message.type === 'SET_TAB_VOLUME') {
        const res = await setTabVolume(message.tabId, message.volume);
        sendResponse(res);
        return;
      }

      if (message.type === 'SYNC_QOL') {
        const res = await enqueueQolSync();
        sendResponse({ ok: true, ...res });
        return;
      }

      if (message.type === 'ALLOW_UNICODE_DOMAIN') {
        if (!isValidHttpUrl(message.targetUrl)) {
          sendResponse({ ok: false, error: 'Invalid target URL.' });
          return;
        }
        const check = inspectUrlDomain(message.targetUrl);
        await allowUnicodeDomainForSession(check.actualDomain || message.domain);
        const tabId = sender.tab?.id;
        if (typeof tabId === 'number') {
          await chrome.tabs.update(tabId, { url: message.targetUrl });
        }
        sendResponse({ ok: true });
        return;
      }

      if (message.type === 'CLOSE_WARNING_TAB') {
        const tabId = sender.tab?.id;
        if (typeof tabId === 'number') {
          await chrome.tabs.remove(tabId);
        }
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown message type.' });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();

  return true;
});
