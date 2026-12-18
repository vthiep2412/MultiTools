import {
  FINGERPRINT_OPTION_META,
  NON_SETTINGS_STORAGE_KEYS,
  getExtensionVersion,
  getState,
  normalizeDomainEntry,
  resolveFingerprintOptions,
  saveState
} from './shared/tools-registry.js';
import { inspectUrlDomain } from './shared/punycode.js';
import { analyzeWindowTabs } from './shared/tab-cleaner-utils.js';
import { base64ToBytes, buildPngFilename, bytesToDataUrl } from './shared/image-export-utils.js';
import {
  UPDATE_CHECK_ALARM,
  UPDATE_CHECK_INTERVAL_MS,
  fetchLatestReleaseInfo
} from './shared/update-checker.js';
import {
  RECENT_QUERY_HISTORY_LIMIT,
  applyBingRuntimeOperation,
  buildBingSearchUrl,
  getNextJitteredAlarmTimestamp,
  isBingRewardsUrl,
  normalizeBingRuntime,
  pickUniqueQueries,
  sanitizeSearchQuery
} from './shared/bing-automation-utils.js';
import './content/bypass-rules-data.js';

const OFFSCREEN_PATH = 'offscreen/offscreen.html';
const WARNING_PATH = 'protection/unicode-warning.html';
const BYPASS_BANNER_PATH = 'protection/bypass-banner.html';
const SPOTIFY_SCRIPT_ID = 'spotify-unlocker';
const SPOTIFY_MATCHES = ['https://open.spotify.com/*'];
const CHESSIGMA_SCRIPT_ID = 'chessigma-unlocker';
const CHESSIGMA_MATCHES = ['https://chessigma.com/*', 'https://*.chessigma.com/*'];
const INF_HUMAN_MOVE_BRIDGE_ID = 'inf-human-move-bridge';
const INF_HUMAN_MOVE_MAIN_ID = 'inf-human-move-main';
const MOBBIN_SCRIPT_ID = 'mobbin-unlocker';
const MOBBIN_MATCHES = ['https://mobbin.com/*', 'https://*.mobbin.com/*'];
const FP_SHIELD_SCRIPT_ID = 'fingerprint-shield';
const MAIN_GUARDS_SCRIPT_ID = 'main-guards';
const PROTECTION_GUARDS_SCRIPT_ID = 'protection-guards';
const EXTRA_ANTI_TRACKING_SCRIPT_ID = 'extra-anti-tracking';
const QOL_GUARDS_SCRIPT_ID = 'qol-guards';
const FORCE_ALLOW_COPY_SCRIPT_ID = 'force-allow-copy';
const YOUTUBE_CONTROLS_SCRIPT_ID = 'youtube-controls';
const YOUTUBE_MATCHES = ['https://www.youtube.com/*'];
const AUTO_BYPASS_SCRIPT_ID = 'auto-bypass';
const BING_AUTOMATE_SCRIPT_ID = 'bing-automate';
const BING_AUTOMATE_ALARM = 'bing-automate-daily';
const BING_AUTOMATE_MATCHES = ['https://www.bing.com/*', 'https://rewards.bing.com/*'];
const WEB_MATCHES = ['http://*/*', 'https://*/*'];
const MENU_OPEN_SETTINGS = 'open-settings';
const MENU_DEBUG_FREEZE_THIS = 'debug-freeze-this-tab';
const MENU_FREEZE_THIS = 'freeze-this-tab';
const MENU_SAVE_IMAGE_AS_PNG = 'save-image-as-png';
const UPDATE_NOTIFICATION_ID = 'multitools-update-available';

const DEBUG_FROZEN_TABS_KEY = 'debugFrozenTabIds';

let offscreenCreating = null;
let offscreenKnownOpen = null;
let offscreenEpoch = 0;
let qolSyncQueue = Promise.resolve();
let protectionSyncQueue = Promise.resolve();
let bingSyncQueue = Promise.resolve();
let sessionAudioQueue = Promise.resolve();
let updateCheckInFlight = null;
let badgeUpdateSeq = 0;
let badgeDebounceTimer = null;

let cachedState = null;
let stateLoadPromise = null;
let stateEpoch = 0;

let cachedTabVolumes = null;
let tabVolumesLoadPromise = null;
let tabVolumesWriteTimer = null;
let tabVolumesDirty = false;

let cachedSoloState = null;
let soloStateLoaded = false;
let soloStateLoadPromise = null;

let cachedBingRunning = null;
let bingRunningEpoch = 0;
let bingRunningLoadPromise = null;

function setCachedBingRunning(running) {
  bingRunningEpoch += 1;
  cachedBingRunning = Boolean(running);
  return cachedBingRunning;
}

function setOffscreenKnownOpen(value) {
  offscreenEpoch += 1;
  offscreenKnownOpen = value;
}
let cachedBingTabs = null;
let bingTabsLoadPromise = null;

let debugFrozenLoaded = false;
let debugFrozenLoadPromise = null;

const tabVolumeQueues = new Map();
const tabMutedCache = new Map();
const tabMutedWriteEpoch = new Map();
let tabMutedEpoch = 0;
const debugFrozenTabs = new Set();

function setCachedTabMuted(tabId, muted, expectedEpoch = null) {
  if (expectedEpoch !== null) {
    const currentTabEpoch = tabMutedWriteEpoch.get(tabId) || 0;
    if (currentTabEpoch > expectedEpoch) {
      return false;
    }
  } else {
    tabMutedEpoch += 1;
    tabMutedWriteEpoch.set(tabId, tabMutedEpoch);
  }
  tabMutedCache.set(tabId, Boolean(muted));
  return true;
}

async function getCachedState() {
  if (cachedState) return cachedState;
  if (!stateLoadPromise) {
    const epoch = stateEpoch;
    const loadPromise = getState()
      .then((state) => {
        if (epoch === stateEpoch) {
          cachedState = state;
        }
        return state;
      })
      .finally(() => {
        if (stateLoadPromise === loadPromise) {
          stateLoadPromise = null;
        }
      });
    stateLoadPromise = loadPromise;
  }
  return stateLoadPromise;
}

async function saveCachedState(partial) {
  const saved = await saveState(partial);
  stateEpoch += 1;
  cachedState = saved;
  stateLoadPromise = null;
  return saved;
}

function invalidateCachedState() {
  stateEpoch += 1;
  cachedState = null;
  stateLoadPromise = null;
}

async function ensureDebugFrozenTabsLoaded() {
  if (debugFrozenLoaded) return debugFrozenTabs;
  if (!debugFrozenLoadPromise) {
    debugFrozenLoadPromise = chrome.storage.session
      .get(DEBUG_FROZEN_TABS_KEY)
      .then((data) => {
        const ids = Array.isArray(data?.[DEBUG_FROZEN_TABS_KEY]) ? data[DEBUG_FROZEN_TABS_KEY] : [];
        for (const id of ids) {
          if (typeof id === 'number') {
            debugFrozenTabs.add(id);
          }
        }
        debugFrozenLoaded = true;
        return debugFrozenTabs;
      })
      .finally(() => {
        debugFrozenLoadPromise = null;
      });
  }
  return debugFrozenLoadPromise;
}

async function persistDebugFrozenTabs() {
  debugFrozenLoaded = true;
  await chrome.storage.session
    .set({ [DEBUG_FROZEN_TABS_KEY]: Array.from(debugFrozenTabs) })
    .catch(() => {});
}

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

function enqueueSessionAudio(task) {
  const next = sessionAudioQueue.then(task, task);
  sessionAudioQueue = next.catch(() => {});
  return next;
}

function clampVolume(rawVolume) {
  return Math.max(0, Math.min(200, Math.round(Number(rawVolume) || 0)));
}

function normalizeAudioConfig(raw) {
  if (typeof raw === 'number') {
    return { volume: clampVolume(raw), mono: false };
  }
  if (raw && typeof raw === 'object') {
    return {
      volume: raw.volume === undefined ? 100 : clampVolume(raw.volume),
      mono: Boolean(raw.mono)
    };
  }
  return { volume: 100, mono: false };
}

function isAlteredAudio(config) {
  return config.volume !== 100 || Boolean(config.mono);
}

async function hasOffscreenDocument() {
  if (offscreenKnownOpen !== null) return offscreenKnownOpen;
  if (offscreenCreating) {
    try {
      await offscreenCreating;
    } catch {
      // Ignore failed concurrent creation and fall back to context discovery.
    }
    if (offscreenKnownOpen !== null) return offscreenKnownOpen;
  }
  const epoch = offscreenEpoch;
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)]
  });
  if (epoch === offscreenEpoch) {
    offscreenKnownOpen = contexts.length > 0;
    return offscreenKnownOpen;
  }
  return offscreenKnownOpen !== null ? offscreenKnownOpen : contexts.length > 0;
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
    setOffscreenKnownOpen(true);
  } finally {
    offscreenCreating = null;
  }
}

async function getTabVolumesMap() {
  if (cachedTabVolumes) return { ...cachedTabVolumes };
  if (!tabVolumesLoadPromise) {
    tabVolumesLoadPromise = chrome.storage.session
      .get('tabVolumes')
      .then((data) => {
        const rawMap =
          data.tabVolumes && typeof data.tabVolumes === 'object' ? data.tabVolumes : {};
        const normalized = {};
        for (const [tabId, entry] of Object.entries(rawMap)) {
          const cfg = normalizeAudioConfig(entry);
          if (isAlteredAudio(cfg)) {
            normalized[tabId] = cfg;
          }
        }
        cachedTabVolumes = normalized;
        return normalized;
      })
      .finally(() => {
        tabVolumesLoadPromise = null;
      });
  }
  const resolved = await tabVolumesLoadPromise;
  return { ...resolved };
}

async function persistTabVolumesSnapshotLocked(map) {
  tabVolumesDirty = false;
  if (tabVolumesWriteTimer !== null) {
    clearTimeout(tabVolumesWriteTimer);
    tabVolumesWriteTimer = null;
  }
  await chrome.storage.session.set({ tabVolumes: { ...map } });
}

async function flushPendingTabVolumesWrite() {
  if (tabVolumesWriteTimer !== null) {
    clearTimeout(tabVolumesWriteTimer);
    tabVolumesWriteTimer = null;
  }
  await enqueueSessionAudio(async () => {
    if (!tabVolumesDirty || !cachedTabVolumes) return;
    await persistTabVolumesSnapshotLocked(cachedTabVolumes);
  });
}

function scheduleTabVolumesPersist() {
  tabVolumesDirty = true;
  if (tabVolumesWriteTimer !== null) {
    clearTimeout(tabVolumesWriteTimer);
  }
  tabVolumesWriteTimer = setTimeout(() => {
    tabVolumesWriteTimer = null;
    flushPendingTabVolumesWrite().catch(() => {});
  }, 120);
}

async function setStoredTabAudio(tabId, config, { debounce = false } = {}) {
  const next = normalizeAudioConfig(config);
  return enqueueSessionAudio(async () => {
    const map = await getTabVolumesMap();
    if (isAlteredAudio(next)) {
      map[String(tabId)] = next;
    } else {
      delete map[String(tabId)];
    }
    cachedTabVolumes = map;

    if (debounce) {
      scheduleTabVolumesPersist();
      return { ...map };
    }

    await persistTabVolumesSnapshotLocked(map);
    return { ...map };
  });
}

async function clearStoredTabAudio(tabId) {
  return enqueueSessionAudio(async () => {
    const map = await getTabVolumesMap();
    const key = String(tabId);
    if (!(key in map)) {
      if (tabVolumesDirty && cachedTabVolumes) {
        await persistTabVolumesSnapshotLocked(cachedTabVolumes);
      }
      return map;
    }
    delete map[key];
    cachedTabVolumes = map;
    await persistTabVolumesSnapshotLocked(map);
    return { ...map };
  });
}

async function getSoloState() {
  if (soloStateLoaded) {
    return cachedSoloState ? { ...cachedSoloState, mutedTabIds: [...cachedSoloState.mutedTabIds] } : null;
  }
  if (!soloStateLoadPromise) {
    soloStateLoadPromise = chrome.storage.session
      .get('soloState')
      .then((data) => {
        const raw = data.soloState;
        if (!raw || typeof raw !== 'object' || typeof raw.ownerTabId !== 'number') {
          cachedSoloState = null;
        } else {
          cachedSoloState = {
            ownerTabId: raw.ownerTabId,
            windowId: typeof raw.windowId === 'number' ? raw.windowId : null,
            mutedTabIds: Array.isArray(raw.mutedTabIds)
              ? raw.mutedTabIds.filter((id) => typeof id === 'number')
              : []
          };
        }
        soloStateLoaded = true;
        return cachedSoloState;
      })
      .finally(() => {
        soloStateLoadPromise = null;
      });
  }
  const resolved = await soloStateLoadPromise;
  return resolved ? { ...resolved, mutedTabIds: [...resolved.mutedTabIds] } : null;
}

async function setSoloState(state) {
  soloStateLoaded = true;
  if (!state) {
    cachedSoloState = null;
    await chrome.storage.session.remove('soloState');
    return null;
  }
  cachedSoloState = {
    ownerTabId: state.ownerTabId,
    windowId: typeof state.windowId === 'number' ? state.windowId : null,
    mutedTabIds: Array.isArray(state.mutedTabIds) ? [...state.mutedTabIds] : []
  };
  await chrome.storage.session.set({ soloState: cachedSoloState });
  return state;
}

async function syncCapturedTabGain(tabId, explicitMuted) {
  const map = await getTabVolumesMap();
  const cfg = map[String(tabId)];
  if (!cfg || !isAlteredAudio(cfg)) return;
  if (!(await hasOffscreenDocument())) return;

  let isMuted = explicitMuted;
  if (typeof isMuted !== 'boolean') {
    if (tabMutedCache.has(tabId)) {
      isMuted = tabMutedCache.get(tabId);
    } else {
      const queryEpoch = tabMutedEpoch;
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      isMuted = Boolean(tab?.mutedInfo?.muted);
      if (!setCachedTabMuted(tabId, isMuted, queryEpoch) && tabMutedCache.has(tabId)) {
        isMuted = tabMutedCache.get(tabId);
      }
    }
  } else {
    setCachedTabMuted(tabId, isMuted);
  }

  await chrome.runtime
    .sendMessage({
      target: 'offscreen',
      type: 'UPDATE_VOLUME',
      tabId,
      volume: isMuted ? 0 : cfg.volume,
      mono: cfg.mono
    })
    .catch(() => {
      setOffscreenKnownOpen(null);
    });
}

async function setChromeTabMuted(tabId, muted) {
  const updatedTab = await chrome.tabs.update(tabId, { muted: Boolean(muted) });
  const actualMuted = Boolean(updatedTab?.mutedInfo?.muted);
  setCachedTabMuted(tabId, actualMuted);
  await enqueueTabVolume(tabId, () => syncCapturedTabGain(tabId, actualMuted));
  scheduleActionBadgeUpdate();
  return actualMuted;
}

async function restoreSoloMutedTabs(tabIds) {
  if (!Array.isArray(tabIds) || tabIds.length === 0) return;
  await Promise.allSettled(tabIds.map((id) => setChromeTabMuted(id, false)));
}

async function stopOffscreenCapture(tabId) {
  if (!(await hasOffscreenDocument())) return;

  try {
    const res = await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'STOP_CAPTURE',
      tabId
    });
    if (res?.ok && res.remaining === 0) {
      await chrome.offscreen.closeDocument();
      setOffscreenKnownOpen(false);
    }
  } catch {
    setOffscreenKnownOpen(null);
  }
}

async function stopTabAudio(tabId) {
  await clearStoredTabAudio(tabId);
  await stopOffscreenCapture(tabId);
  scheduleActionBadgeUpdate();
}

async function setTabAudio(tabId, partialConfig) {
  return enqueueTabVolume(tabId, async () => {
    const currentMap = await getTabVolumesMap();
    const prev = currentMap[String(tabId)] || { volume: 100, mono: false };
    const next = {
      volume:
        partialConfig.volume === undefined
          ? prev.volume
          : clampVolume(partialConfig.volume),
      mono: partialConfig.mono === undefined ? prev.mono : Boolean(partialConfig.mono)
    };

    if (!isAlteredAudio(next)) {
      await stopTabAudio(tabId);
      return { ok: true, volume: 100, mono: false, altered: false };
    }

    const alreadyCaptured = Boolean(currentMap[String(tabId)]);
    let isMuted;
    if (alreadyCaptured && tabMutedCache.has(tabId)) {
      isMuted = tabMutedCache.get(tabId);
    } else {
      const queryEpoch = tabMutedEpoch;
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      isMuted = Boolean(tab?.mutedInfo?.muted);
      if (!setCachedTabMuted(tabId, isMuted, queryEpoch) && tabMutedCache.has(tabId)) {
        isMuted = tabMutedCache.get(tabId);
      }
    }
    const effectiveVolume = isMuted ? 0 : next.volume;

    if (await hasOffscreenDocument()) {
      const updateRes = await chrome.runtime
        .sendMessage({
          target: 'offscreen',
          type: 'UPDATE_VOLUME',
          tabId,
          volume: effectiveVolume,
          mono: next.mono
        })
        .catch(() => {
          setOffscreenKnownOpen(null);
          return null;
        });

      if (updateRes?.ok && updateRes.hasStream) {
        await setStoredTabAudio(tabId, next, { debounce: true });
        scheduleActionBadgeUpdate();
        return { ok: true, volume: next.volume, mono: next.mono, altered: true };
      }
    }

    await ensureOffscreenDocument();
    let streamId;
    try {
      streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    } catch (err) {
      const msg = err?.message || String(err);
      const needsFocus = /invoked|activeTab|permission/i.test(msg);
      return {
        ok: false,
        code: needsFocus ? 'CAPTURE_NEEDS_FOCUS' : 'CAPTURE_FAILED',
        error: needsFocus
          ? 'Chrome requires focusing this tab once before capturing its audio.'
          : msg
      };
    }

    const startRes = await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'START_CAPTURE',
      tabId,
      streamId,
      volume: effectiveVolume,
      mono: next.mono
    });

    if (!startRes?.ok) {
      return {
        ok: false,
        code: 'CAPTURE_FAILED',
        error: startRes?.error || 'Failed to start tab audio capture.'
      };
    }

    await setStoredTabAudio(tabId, next, { debounce: false });
    scheduleActionBadgeUpdate();
    return { ok: true, volume: next.volume, mono: next.mono, altered: true };
  });
}

async function toggleSoloForTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const existingSolo = await getSoloState();

  if (existingSolo && existingSolo.ownerTabId === tabId) {
    await restoreSoloMutedTabs(existingSolo.mutedTabIds);
    await setSoloState(null);
    return { ok: true, soloActive: false };
  }

  if (existingSolo && existingSolo.windowId === tab.windowId) {
    const toRestore = existingSolo.mutedTabIds.filter((id) => id !== tabId);
    await restoreSoloMutedTabs(toRestore);
    await setSoloState(null);
  }

  const [windowTabs, map] = await Promise.all([
    chrome.tabs.query({ windowId: tab.windowId }),
    getTabVolumesMap()
  ]);

  const targets = windowTabs.filter((t) => {
    if (typeof t.id !== 'number' || t.id === tabId) return false;
    if (t.mutedInfo?.muted) return false;
    const cfg = map[String(t.id)];
    return Boolean(t.audible) || Boolean(cfg && isAlteredAudio(cfg));
  });

  const mutedTabIds = [];
  await Promise.all(
    targets.map(async (t) => {
      try {
        await setChromeTabMuted(t.id, true);
        mutedTabIds.push(t.id);
      } catch {
        // Ignore protected or closing tabs.
      }
    })
  );

  if (tab.mutedInfo?.muted) {
    try {
      await setChromeTabMuted(tabId, false);
    } catch {
      // Ignore if unmute fails.
    }
  }

  if (mutedTabIds.length === 0) {
    return { ok: true, soloActive: false, mutedCount: 0 };
  }

  await setSoloState({
    ownerTabId: tabId,
    windowId: tab.windowId,
    mutedTabIds
  });

  return { ok: true, soloActive: true, mutedCount: mutedTabIds.length };
}

async function resetAllTabsAudio(windowId) {
  const [windowTabs, map, soloState] = await Promise.all([
    typeof windowId === 'number'
      ? chrome.tabs.query({ windowId })
      : chrome.tabs.query({}),
    getTabVolumesMap(),
    getSoloState()
  ]);

  const windowTabIds = new Set(windowTabs.map((t) => t.id).filter((id) => typeof id === 'number'));
  const tabIdsToStop = Object.keys(map)
    .map((id) => Number(id))
    .filter((id) => typeof windowId !== 'number' || windowTabIds.has(id));

  await Promise.all(
    tabIdsToStop.map((tabId) => enqueueTabVolume(tabId, () => stopTabAudio(tabId)))
  );

  if (soloState && (typeof windowId !== 'number' || soloState.windowId === windowId)) {
    await restoreSoloMutedTabs(soloState.mutedTabIds);
    await setSoloState(null);
  }

  await flushPendingTabVolumesWrite();
  scheduleActionBadgeUpdate({ immediate: true });
  return { ok: true };
}

function getTabDomainLabel(rawUrl) {
  if (!rawUrl) return 'Browser tab';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'file:') return 'Local file';
    return parsed.hostname || parsed.protocol.replace(':', '');
  } catch {
    return 'Browser tab';
  }
}

function isCapturableUrl(rawUrl) {
  if (!rawUrl) return false;
  return !/^(chrome|chrome-extension|edge|about|devtools|view-source):/i.test(rawUrl);
}

function formatTabAudioSummary(tab, map, soloState) {
  const cfg = map[String(tab.id)] || { volume: 100, mono: false };
  const altered = isAlteredAudio(cfg);
  const domain = getTabDomainLabel(tab.url);

  return {
    id: tab.id,
    windowId: tab.windowId,
    index: tab.index,
    title: tab.title || domain,
    url: tab.url || '',
    domain,
    favIconUrl: tab.favIconUrl || '',
    audible: Boolean(tab.audible),
    chromeMuted: Boolean(tab.mutedInfo?.muted),
    volume: cfg.volume,
    mono: cfg.mono,
    altered,
    isSoloOwner: soloState?.ownerTabId === tab.id,
    canCapture: isCapturableUrl(tab.url)
  };
}

async function pruneStaleTabVolumes() {
  const [allTabs, map] = await Promise.all([chrome.tabs.query({}), getTabVolumesMap()]);
  const openIds = new Set(allTabs.map((t) => String(t.id)));
  const staleIds = Object.keys(map).filter((id) => !openIds.has(id));
  if (staleIds.length === 0) return map;

  for (const id of staleIds) {
    await clearStoredTabAudio(Number(id));
    await stopOffscreenCapture(Number(id));
  }
  return getTabVolumesMap();
}

async function getAudioOverview(windowId) {
  const targetWindowId =
    typeof windowId === 'number'
      ? windowId
      : (await chrome.windows.getLastFocused()).id;

  const [map, windowTabs, soloState] = await Promise.all([
    pruneStaleTabVolumes(),
    chrome.tabs.query({ windowId: targetWindowId }),
    getSoloState()
  ]);

  const activeRaw = windowTabs.find((t) => t.active) || null;
  const activeTab = activeRaw ? formatTabAudioSummary(activeRaw, map, soloState) : null;

  const otherTabs = windowTabs
    .filter((t) => typeof t.id === 'number' && (!activeRaw || t.id !== activeRaw.id))
    .map((t) => formatTabAudioSummary(t, map, soloState))
    .filter((item) => item.altered || item.audible || item.chromeMuted)
    .sort((a, b) => {
      const rank = (item) => {
        if (item.audible && item.altered) return 0;
        if (item.audible) return 1;
        if (item.altered) return 2;
        return 3;
      };
      const diff = rank(a) - rank(b);
      return diff !== 0 ? diff : a.index - b.index;
    });

  const allWindowSummaries = [
    ...(activeTab ? [activeTab] : []),
    ...otherTabs
  ];
  const alteredCount = allWindowSummaries.filter((t) => t.altered).length;
  const playingCount = allWindowSummaries.filter((t) => t.audible).length;

  return {
    ok: true,
    windowId: targetWindowId,
    activeTab,
    otherTabs,
    alteredCount,
    playingCount,
    soloOwnerTabId: soloState?.windowId === targetWindowId ? soloState.ownerTabId : null
  };
}

const DEFAULT_ACTION_ICONS = {
  16: 'icons/icon16.png',
  32: 'icons/icon32.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png'
};

let mutedActionImageDataPromise = null;
let currentActionIconMuted = null;
let lastBadgeState = { text: null, color: null };

async function setBadgeVisuals(text, color = null) {
  if (color && lastBadgeState.color !== color) {
    await chrome.action.setBadgeBackgroundColor({ color });
    lastBadgeState.color = color;
  }
  if (lastBadgeState.text !== text) {
    await chrome.action.setBadgeText({ text });
    lastBadgeState.text = text;
  }
}

function scheduleActionBadgeUpdate({ immediate = false } = {}) {
  if (immediate) {
    if (badgeDebounceTimer !== null) {
      clearTimeout(badgeDebounceTimer);
      badgeDebounceTimer = null;
    }
    updateActionBadge();
    return;
  }
  if (badgeDebounceTimer !== null) {
    clearTimeout(badgeDebounceTimer);
  }
  badgeDebounceTimer = setTimeout(() => {
    badgeDebounceTimer = null;
    updateActionBadge();
  }, 80);
}

async function buildMutedIconForSize(size) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    const res = await fetch(chrome.runtime.getURL(`icons/icon${size}.png`));
    if (res.ok) {
      const blob = await res.blob();
      const bitmap = await createImageBitmap(blob);
      ctx.globalAlpha = 0.4;
      ctx.drawImage(bitmap, 0, 0, size, size);
      bitmap.close();
    }
  } catch {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, size, size);
  }

  // Draw crisp muted speaker + red slash centered on the toolbar icon.
  ctx.globalAlpha = 1;
  const s = size / 24;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, 2 * s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(11 * s, 5 * s);
  ctx.lineTo(6 * s, 9 * s);
  ctx.lineTo(3 * s, 9 * s);
  ctx.lineTo(3 * s, 15 * s);
  ctx.lineTo(6 * s, 15 * s);
  ctx.lineTo(11 * s, 19 * s);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#ef5f5f';
  ctx.lineWidth = Math.max(2, 2.5 * s);
  ctx.beginPath();
  ctx.moveTo(20 * s, 8 * s);
  ctx.lineTo(14 * s, 16 * s);
  ctx.moveTo(14 * s, 8 * s);
  ctx.lineTo(20 * s, 16 * s);
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

async function getMutedActionImageData() {
  if (!mutedActionImageDataPromise) {
    mutedActionImageDataPromise = (async () => {
      const [img16, img32] = await Promise.all([
        buildMutedIconForSize(16),
        buildMutedIconForSize(32)
      ]);
      if (!img16 || !img32) return null;
      return { 16: img16, 32: img32 };
    })().catch(() => {
      mutedActionImageDataPromise = null;
      return null;
    });
  }
  return mutedActionImageDataPromise;
}

async function setActionMutedIcon(muted) {
  if (currentActionIconMuted === muted) return;
  try {
    if (muted) {
      const imageData = await getMutedActionImageData();
      if (imageData) {
        await chrome.action.setIcon({ imageData });
        currentActionIconMuted = true;
        return;
      }
    }
    await chrome.action.setIcon({ path: DEFAULT_ACTION_ICONS });
    currentActionIconMuted = false;
  } catch {
    // Ignore transient icon update failures.
  }
}

async function updateActionBadge() {
  const seq = ++badgeUpdateSeq;
  try {
    const [state, map] = await Promise.all([getCachedState(), getTabVolumesMap()]);
    if (seq !== badgeUpdateSeq) return;

    if (!state.enabledTools.includes('sound-control')) {
      await setActionMutedIcon(false);
      await setBadgeVisuals('');
      return;
    }

    const muteQueryEpoch = tabMutedEpoch;
    let tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tabs.length === 0) {
      tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    }
    if (seq !== badgeUpdateSeq) return;
    const activeTab = tabs[0];
    if (!activeTab || typeof activeTab.id !== 'number') {
      await setActionMutedIcon(false);
      await setBadgeVisuals('');
      return;
    }

    let activeMuted = Boolean(activeTab.mutedInfo?.muted);
    if (!setCachedTabMuted(activeTab.id, activeMuted, muteQueryEpoch) && tabMutedCache.has(activeTab.id)) {
      activeMuted = tabMutedCache.get(activeTab.id);
    }
    const activeCfg = map[String(activeTab.id)];
    const isActiveMuted = activeMuted || activeCfg?.volume === 0;

    if (isActiveMuted) {
      await setActionMutedIcon(true);
      await setBadgeVisuals('MUTE', '#ef5f5f');
      return;
    }

    await setActionMutedIcon(false);

    if (activeCfg && isAlteredAudio(activeCfg)) {
      const text =
        activeCfg.volume === 100 && activeCfg.mono
          ? 'MONO'
          : String(activeCfg.volume);
      await setBadgeVisuals(text, '#4f8cff');
      return;
    }

    if (Object.keys(map).length === 0) {
      await setBadgeVisuals('');
      return;
    }

    const windowTabs = await chrome.tabs.query({ windowId: activeTab.windowId });
    if (seq !== badgeUpdateSeq) return;
    const otherAlteredCount = windowTabs.filter(
      (t) => typeof t.id === 'number' && map[String(t.id)] && isAlteredAudio(map[String(t.id)])
    ).length;

    if (otherAlteredCount > 0) {
      await setBadgeVisuals(String(otherAlteredCount), '#64748b');
    } else {
      await setBadgeVisuals('');
    }
  } catch {
    // Ignore transient window/tab query errors during startup or window close.
  }
}

async function syncSpotifyUnlocker(enabled, forceInject = false) {
  const definition = enabled
    ? {
        matches: SPOTIFY_MATCHES,
        js: ['content/spotify-unlocker.js'],
        runAt: 'document_start',
        world: 'MAIN',
        allFrames: false
      }
    : null;

  const { changed } = await replaceDynamicContentScript(SPOTIFY_SCRIPT_ID, definition);

  if (enabled) {
    if (!changed && !forceInject) return;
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

  if (!changed && !forceInject) return;
  const tabs = await chrome.tabs.query({ url: SPOTIFY_MATCHES });
  for (const tab of tabs) {
    if (typeof tab.id !== 'number' || tab.discarded) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: () => {
          document.dispatchEvent(new CustomEvent('__spu_ctrl', { detail: 'disable' }));
        }
      });
    } catch {
      // Ignore restricted or transitioning tabs.
    }
  }
}

async function syncBlurUnlocker(scriptId, matches, enabled, forceInject = false) {
  const definition = enabled
    ? {
        matches,
        js: ['content/blur-unlocker.js'],
        runAt: 'document_idle',
        world: 'ISOLATED',
        allFrames: true,
        matchOriginAsFallback: true
      }
    : null;

  const { changed } = await replaceDynamicContentScript(scriptId, definition);

  if (definition) {
    if (changed || forceInject) {
      await injectScriptIntoMatchingTabs(matches, definition.js, true);
    }
    return;
  }

  if (!changed && !forceInject) return;
  const tabs = await chrome.tabs.query({ url: matches });
  for (const tab of tabs) {
    if (typeof tab.id !== 'number' || tab.discarded) continue;
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'DISABLE_BLUR_UNLOCKER' });
    } catch {
      // Ignore tabs without an injected listener.
    }
  }
}

function isChessigmaUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'chessigma.com' || host.endsWith('.chessigma.com');
  } catch {
    return false;
  }
}

async function syncInfHumanMove(enabled, forceInject = false) {
  const bridgeDef = enabled
    ? {
        matches: CHESSIGMA_MATCHES,
        js: ['content/inf-human-move-bridge.js'],
        runAt: 'document_start',
        world: 'ISOLATED',
        allFrames: false
      }
    : null;

  const mainDef = enabled
    ? {
        matches: CHESSIGMA_MATCHES,
        js: ['content/inf-human-move-main.js'],
        runAt: 'document_start',
        world: 'MAIN',
        allFrames: false
      }
    : null;

  const mainRes = await replaceDynamicContentScript(INF_HUMAN_MOVE_MAIN_ID, mainDef);
  const bridgeRes = await replaceDynamicContentScript(INF_HUMAN_MOVE_BRIDGE_ID, bridgeDef);

  if (enabled && (mainRes.changed || bridgeRes.changed || forceInject)) {
    const tabs = await chrome.tabs.query({ url: CHESSIGMA_MATCHES });
    for (const tab of tabs) {
      if (typeof tab.id !== 'number' || tab.discarded) continue;
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: false },
          files: ['content/inf-human-move-main.js'],
          world: 'MAIN'
        });
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: false },
          files: ['content/inf-human-move-bridge.js'],
          world: 'ISOLATED'
        });
      } catch {
        // Ignore restricted or transitioning tabs.
      }
    }
  }
}

async function clearChessigmaCookiesForTab(tab) {
  if (!chrome.cookies) return { ok: false, error: 'Cookies API unavailable.' };
  let storeId;
  if (typeof tab?.id === 'number') {
    const stores = await chrome.cookies.getAllCookieStores().catch(() => []);
    const matched = stores.find((s) => Array.isArray(s.tabIds) && s.tabIds.includes(tab.id));
    if (matched?.id) storeId = matched.id;
  }

  const filterBase = storeId ? { storeId } : {};
  const [domainCookies, apiCookies] = await Promise.all([
    chrome.cookies.getAll({ domain: 'chessigma.com', ...filterBase }).catch(() => []),
    chrome.cookies
      .getAll({ url: 'https://www.chessigma.com/api/board/human-moves', ...filterBase })
      .catch(() => [])
  ]);

  const unique = new Map();
  for (const c of [...domainCookies, ...apiCookies]) {
    if (!String(c.name || '').startsWith('cs_board')) continue;
    const key = `${c.name}|${c.domain}|${c.path}`;
    if (!unique.has(key)) unique.set(key, c);
  }

  const removed = [];
  for (const c of unique.values()) {
    const scheme = c.secure ? 'https://' : 'http://';
    const host = String(c.domain || 'www.chessigma.com').replace(/^\./, '');
    const url = `${scheme}${host}${c.path || '/'}`;
    try {
      await chrome.cookies.remove({ url, name: c.name, ...filterBase });
      removed.push(c.name);
    } catch {
      // Ignore individual cookie removal failures.
    }
  }
  return { ok: true, removed };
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

let lastMenuConfig = null;

async function syncTabFreezeMenu(qol, { force = false } = {}) {
  const enableDebugFreeze = Boolean(qol?.tabDebugFreezeMenu);
  const enableUnload = Boolean(qol?.tabFreezeMenu);
  const enableSaveImageAsPng = Boolean(qol?.saveImageAsPng);

  if (
    !force &&
    lastMenuConfig &&
    lastMenuConfig.tabDebugFreezeMenu === enableDebugFreeze &&
    lastMenuConfig.tabFreezeMenu === enableUnload &&
    lastMenuConfig.saveImageAsPng === enableSaveImageAsPng
  ) {
    return { ok: true, skipped: true };
  }

  await removeAllContextMenus();
  const hasTabContext = Boolean(chrome.contextMenus?.ContextType?.TAB);

  // Always create Open Settings first so it sits at the top of the action right-click menu.
  const openSettingsRes = await createContextMenu({
    id: MENU_OPEN_SETTINGS,
    title: 'Open Settings',
    contexts: ['action']
  });

  if (enableSaveImageAsPng) {
    await createContextMenu({
      id: MENU_SAVE_IMAGE_AS_PNG,
      title: 'Save Image as PNG',
      contexts: ['image']
    });
  }

  if (!enableDebugFreeze && !enableUnload) {
    lastMenuConfig = {
      tabDebugFreezeMenu: enableDebugFreeze,
      tabFreezeMenu: enableUnload,
      saveImageAsPng: enableSaveImageAsPng
    };
    return { ok: true, hasTabContext, error: openSettingsRes.error };
  }

  const contexts = ['action'];
  if (hasTabContext) {
    contexts.push('tab');
  }

  let res = { ok: true, error: null };
  if (enableDebugFreeze) {
    res = await createContextMenu({
      id: MENU_DEBUG_FREEZE_THIS,
      title: 'Freeze This Tab',
      contexts
    });
  }

  if (enableUnload && res.ok) {
    res = await createContextMenu({
      id: MENU_FREEZE_THIS,
      title: 'Unload This Tab',
      contexts
    });
  }

  lastMenuConfig = {
    tabDebugFreezeMenu: enableDebugFreeze,
    tabFreezeMenu: enableUnload,
    saveImageAsPng: enableSaveImageAsPng
  };

  return { ...res, hasTabContext };
}

async function injectScriptIntoMatchingTabs(matches, files, allFrames = true) {
  const tabs = await chrome.tabs.query({ url: matches });
  for (const tab of tabs) {
    if (typeof tab.id !== 'number' || tab.discarded) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames },
        files,
        world: 'ISOLATED'
      });
    } catch {
      // Ignore restricted or transitioning tabs.
    }
  }
}

async function syncQolGuards(qol, forceInject = false) {
  const flagFiles = [];
  if (qol?.blockCtrlSSave) {
    flagFiles.push('content/qol-flags/block-ctrl-s.js');
  }
  if (qol?.blockCtrlDFavorite) {
    flagFiles.push('content/qol-flags/block-ctrl-d.js');
  }
  if (qol?.blockMouseSideNav) {
    flagFiles.push('content/qol-flags/block-mouse-side-nav.js');
  }

  const definition =
    flagFiles.length > 0
      ? {
          matches: WEB_MATCHES,
          js: [...flagFiles, 'content/qol-guards.js'],
          runAt: 'document_start',
          world: 'ISOLATED',
          allFrames: true,
          matchOriginAsFallback: true
        }
      : null;

  const { changed } = await replaceDynamicContentScript(QOL_GUARDS_SCRIPT_ID, definition);
  if (definition && (changed || forceInject)) {
    await injectScriptIntoMatchingTabs(WEB_MATCHES, definition.js, true);
  }
}

async function syncForceAllowCopy(qol, forceInject = false) {
  const definition = qol?.forceAllowCopy
    ? {
        matches: WEB_MATCHES,
        js: ['content/force-allow-copy.js'],
        runAt: 'document_start',
        world: 'ISOLATED',
        allFrames: true,
        matchOriginAsFallback: true
      }
    : null;

  const { changed } = await replaceDynamicContentScript(FORCE_ALLOW_COPY_SCRIPT_ID, definition);
  if (definition && (changed || forceInject)) {
    await injectScriptIntoMatchingTabs(WEB_MATCHES, definition.js, true);
  }
}

async function fetchImageBlobDirect(srcUrl) {
  const response = await fetch(srcUrl, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return await response.blob();
}

async function fetchImageBlobFromTab(srcUrl, tab, frameId) {
  if (typeof tab?.id !== 'number') {
    throw new Error('No source tab available for image fetch.');
  }
  const target =
    typeof frameId === 'number'
      ? { tabId: tab.id, frameIds: [frameId] }
      : { tabId: tab.id };

  const results = await chrome.scripting.executeScript({
    target,
    world: 'ISOLATED',
    args: [srcUrl],
    func: async (url) => {
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const chunkSize = 0x8000;
      const chunks = [];
      for (let i = 0; i < bytes.length; i += chunkSize) {
        chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
      }
      return {
        base64: btoa(chunks.join('')),
        mimeType: blob.type || 'application/octet-stream'
      };
    }
  });

  const payload = results?.[0]?.result;
  if (!payload || typeof payload.base64 !== 'string') {
    throw new Error('Failed to read image bytes from page.');
  }
  const rawBytes = base64ToBytes(payload.base64);
  return new Blob([rawBytes], { type: payload.mimeType || 'application/octet-stream' });
}

async function saveImageAsPngFromContextMenu(info, tab) {
  const srcUrl = typeof info?.srcUrl === 'string' ? info.srcUrl.trim() : '';
  if (!srcUrl) return;

  try {
    let sourceBlob;
    if (srcUrl.startsWith('blob:')) {
      sourceBlob = await fetchImageBlobFromTab(srcUrl, tab, info.frameId);
    } else {
      try {
        sourceBlob = await fetchImageBlobDirect(srcUrl);
      } catch {
        sourceBlob = await fetchImageBlobFromTab(srcUrl, tab, info.frameId);
      }
    }

    const bitmap = await createImageBitmap(sourceBlob);
    let pngBlob;
    try {
      const width = Math.max(1, bitmap.width);
      const height = Math.max(1, bitmap.height);
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('OffscreenCanvas 2D context is unavailable.');
      }
      ctx.drawImage(bitmap, 0, 0);
      pngBlob = await canvas.convertToBlob({ type: 'image/png' });
    } finally {
      bitmap.close();
    }

    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    const dataUrl = bytesToDataUrl(pngBytes, 'image/png');
    const filename = buildPngFilename(srcUrl);

    await chrome.downloads.download({
      url: dataUrl,
      filename,
      saveAs: true
    });
  } catch (err) {
    const message = err?.message || String(err);
    if (/canceled/i.test(message)) {
      return;
    }
    console.warn('[Multitools] Save image as PNG failed:', err);
    await chrome.notifications.create(`multitools-img-export-${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: 'Multitools',
      message: 'Could not convert this image to PNG.'
    }).catch(() => {});
  }
}

async function syncYouTubeControls(qol, forceInject = false) {
  const flagFiles = [];
  if (qol?.youtubeShortControl) {
    flagFiles.push('content/qol-flags/youtube-short.js');
  }
  if (qol?.youtubeVideoControl) {
    flagFiles.push('content/qol-flags/youtube-video.js');
  }

  const definition =
    flagFiles.length > 0
      ? {
          matches: YOUTUBE_MATCHES,
          js: [...flagFiles, 'content/youtube-controls.js'],
          runAt: 'document_idle',
          world: 'ISOLATED',
          allFrames: false
        }
      : null;

  const { changed } = await replaceDynamicContentScript(YOUTUBE_CONTROLS_SCRIPT_ID, definition);
  if (definition && (changed || forceInject)) {
    await injectScriptIntoMatchingTabs(YOUTUBE_MATCHES, definition.js, false);
  }
}

async function syncAutoBypass(qol, forceInject = false) {
  const definition = qol?.autoBypassBlocked
    ? {
        matches: WEB_MATCHES,
        js: ['content/bypass-rules-data.js', 'content/auto-bypass.js'],
        runAt: 'document_end',
        world: 'ISOLATED',
        allFrames: false
      }
    : null;

  const { changed } = await replaceDynamicContentScript(AUTO_BYPASS_SCRIPT_ID, definition);
  if (definition && (changed || forceInject)) {
    await injectScriptIntoMatchingTabs(WEB_MATCHES, definition.js, false);
  }
}

let qolSyncPendingPromise = null;
let qolSyncPendingForce = false;

function enqueueQolSync({ forceInject = false } = {}) {
  qolSyncPendingForce = qolSyncPendingForce || Boolean(forceInject);
  if (qolSyncPendingPromise) {
    return qolSyncPendingPromise;
  }

  const run = qolSyncQueue.then(async () => {
    qolSyncPendingPromise = null;
    const runForceInject = qolSyncPendingForce;
    qolSyncPendingForce = false;

    const state = await getCachedState();
    let spotifyError = null;
    let chessigmaError = null;
    let infHumanMoveError = null;
    let mobbinError = null;
    let tabMenuResult = { ok: true, error: null };
    let qolGuardsError = null;
    let forceAllowCopyError = null;
    let youtubeControlsError = null;
    let autoBypassError = null;

    const [
      spotifyOutcome,
      chessigmaOutcome,
      infHumanMoveOutcome,
      mobbinOutcome,
      menuOutcome,
      qolGuardsOutcome,
      forceAllowCopyOutcome,
      youtubeOutcome,
      autoBypassOutcome
    ] = await Promise.allSettled([
      syncSpotifyUnlocker(state.qol.spotifyUnlocker, runForceInject),
      syncBlurUnlocker(
        CHESSIGMA_SCRIPT_ID,
        CHESSIGMA_MATCHES,
        state.qol.chessigmaUnlocker,
        runForceInject
      ),
      syncInfHumanMove(state.qol.infHumanMove, runForceInject),
      syncBlurUnlocker(
        MOBBIN_SCRIPT_ID,
        MOBBIN_MATCHES,
        state.qol.mobbinUnlocker,
        runForceInject
      ),
      syncTabFreezeMenu(state.qol, { force: runForceInject }),
      syncQolGuards(state.qol, runForceInject),
      syncForceAllowCopy(state.qol, runForceInject),
      syncYouTubeControls(state.qol, runForceInject),
      syncAutoBypass(state.qol, runForceInject)
    ]);

    if (spotifyOutcome.status === 'rejected') {
      spotifyError = spotifyOutcome.reason?.message || String(spotifyOutcome.reason);
      console.error('[Multitools] Spotify unlocker sync error:', spotifyOutcome.reason);
    }

    if (chessigmaOutcome.status === 'rejected') {
      chessigmaError = chessigmaOutcome.reason?.message || String(chessigmaOutcome.reason);
      console.error('[Multitools] Chessigma unlocker sync error:', chessigmaOutcome.reason);
    }

    if (infHumanMoveOutcome.status === 'rejected') {
      infHumanMoveError =
        infHumanMoveOutcome.reason?.message || String(infHumanMoveOutcome.reason);
      console.error('[Multitools] Inf Human Move sync error:', infHumanMoveOutcome.reason);
    }

    if (mobbinOutcome.status === 'rejected') {
      mobbinError = mobbinOutcome.reason?.message || String(mobbinOutcome.reason);
      console.error('[Multitools] Mobbin unlocker sync error:', mobbinOutcome.reason);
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

    if (qolGuardsOutcome.status === 'rejected') {
      qolGuardsError = qolGuardsOutcome.reason?.message || String(qolGuardsOutcome.reason);
      console.error('[Multitools] QOL guards sync error:', qolGuardsOutcome.reason);
    }

    if (forceAllowCopyOutcome.status === 'rejected') {
      forceAllowCopyError =
        forceAllowCopyOutcome.reason?.message || String(forceAllowCopyOutcome.reason);
      console.error('[Multitools] Force allow copy sync error:', forceAllowCopyOutcome.reason);
    }

    if (youtubeOutcome.status === 'rejected') {
      youtubeControlsError = youtubeOutcome.reason?.message || String(youtubeOutcome.reason);
      console.error('[Multitools] YouTube controls sync error:', youtubeOutcome.reason);
    }

    if (autoBypassOutcome.status === 'rejected') {
      autoBypassError = autoBypassOutcome.reason?.message || String(autoBypassOutcome.reason);
      console.error('[Multitools] Auto bypass sync error:', autoBypassOutcome.reason);
    }

    return {
      spotifyError,
      chessigmaError,
      infHumanMoveError,
      mobbinError,
      tabMenuResult,
      qolGuardsError,
      forceAllowCopyError,
      youtubeControlsError,
      autoBypassError
    };
  });

  qolSyncPendingPromise = run;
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

async function createTabStateFaviconDataUrl(favIconUrl, dotColor = '#38bdf8') {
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

  // Distinct state indicator dot in the bottom-right corner.
  ctx.globalAlpha = 1;
  const dotX = size * 0.74;
  const dotY = size * 0.74;
  const dotR = Math.max(3, size * 0.22);

  ctx.beginPath();
  ctx.fillStyle = '#0f172a';
  ctx.arc(dotX, dotY, dotR + Math.max(1, size * 0.06), 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.fillStyle = dotColor;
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
    const dataUrl = await createTabStateFaviconDataUrl(freshTab.favIconUrl || '', '#38bdf8');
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

async function markTabFrozen(tab) {
  if (!tab.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) {
    return;
  }

  const applyTask = (async () => {
    const freshTab = await chrome.tabs.get(tab.id).catch(() => tab);
    const dataUrl = await createTabStateFaviconDataUrl(freshTab.favIconUrl || '', '#a855f7');

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (href) => {
        if (!document.title.startsWith('[Frozen] ')) {
          document.title = `[Frozen] ${document.title}`;
          window.__kfa = true;
        }
        if (!href) return;
        const head = document.head || document.documentElement;
        if (!head) return;
        if (!window.__kfi) {
          const existing = [...document.querySelectorAll('link[rel*="icon"]')];
          window.__kfi = existing.map((el) => ({
            rel: el.getAttribute('rel') || 'icon',
            type: el.getAttribute('type') || '',
            sizes: el.getAttribute('sizes') || '',
            href: el.getAttribute('href') || ''
          }));
          for (const el of existing) {
            el.remove();
          }
        }
        if (window.__kfiLink && window.__kfiLink.isConnected) {
          window.__kfiLink.remove();
        }
        const iconLink = document.createElement('link');
        iconLink.rel = 'icon';
        iconLink.type = 'image/png';
        iconLink.href = href;
        window.__kfiLink = iconLink;
        head.appendChild(iconLink);
      },
      args: [dataUrl]
    });
  })();

  try {
    await Promise.race([
      applyTask,
      new Promise((resolve) => setTimeout(resolve, 1200))
    ]);
  } catch {
    // Freezing must still proceed even if visual indicator injection is blocked.
  }
}

async function restoreTabAfterUnfreeze(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        if (window.__kfa && document.title.startsWith('[Frozen] ')) {
          document.title = document.title.slice(9);
        }
        delete window.__kfa;

        const head = document.head || document.documentElement;
        if (window.__kfiLink && window.__kfiLink.isConnected) {
          window.__kfiLink.remove();
        }
        delete window.__kfiLink;
        if (head && Array.isArray(window.__kfi)) {
          const list = window.__kfi.length > 0
            ? window.__kfi
            : [{ rel: 'icon', type: '', sizes: '', href: '/favicon.ico' }];
          for (const item of list) {
            if (!item.href) continue;
            const link = document.createElement('link');
            link.rel = item.rel;
            if (item.type) link.type = item.type;
            if (item.sizes) link.sizes = item.sizes;
            link.href = item.href;
            head.appendChild(link);
          }
        }
        delete window.__kfi;
      }
    });
  } catch {
    // Ignore restricted or closed tabs.
  }
}

async function notifyTabActionFailed(title, message) {
  try {
    await chrome.notifications.create(`tab-action-failed-${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message
    });
  } catch {
    // Ignore if OS or browser notifications are unavailable.
  }
}

async function switchAwayFromActiveTab(tab, actionLabel) {
  if (!tab.active) return true;

  const windowTabs = await chrome.tabs.query({ windowId: tab.windowId });
  const otherTabs = windowTabs.filter((t) => t.id !== tab.id);
  if (otherTabs.length === 0) {
    await notifyTabActionFailed(
      `MultiTools - Cannot ${actionLabel}`,
      `Cannot ${actionLabel.toLowerCase()} the only open tab in this window.`
    );
    return false;
  }

  const preferred =
    otherTabs.find((t) => !t.discarded && t.index > tab.index) ||
    otherTabs.find((t) => !t.discarded) ||
    otherTabs[0];

  await chrome.tabs.update(preferred.id, { active: true });
  return true;
}

async function unfreezeDebugTab(tabId) {
  await ensureDebugFrozenTabsLoaded();
  if (!debugFrozenTabs.has(tabId)) return;
  debugFrozenTabs.delete(tabId);
  await persistDebugFrozenTabs();

  try {
    await chrome.debugger.sendCommand({ tabId }, 'Page.setWebLifecycleState', {
      state: 'active'
    });
  } catch {
    // Ignore if tab already closed or debugger detached.
  }

  try {
    await chrome.debugger.detach({ tabId });
  } catch {
    // Ignore if already detached.
  }

  await restoreTabAfterUnfreeze(tabId);
}

async function debugFreezeSingleTab(tab) {
  if (!tab || typeof tab.id !== 'number') return;

  if (tab.discarded) {
    const label = tab.title ? `"${tab.title}"` : 'This tab';
    await notifyTabActionFailed('MultiTools - Cannot Freeze Tab', `${label} is already unloaded.`);
    return;
  }

  await ensureDebugFrozenTabsLoaded();
  if (debugFrozenTabs.has(tab.id)) return;

  if (!(await switchAwayFromActiveTab(tab, 'Freeze Tab'))) {
    return;
  }

  try {
    await markTabFrozen(tab);
    await chrome.debugger.attach({ tabId: tab.id }, '1.3');
    debugFrozenTabs.add(tab.id);
    await persistDebugFrozenTabs();
    await chrome.debugger.sendCommand({ tabId: tab.id }, 'Page.enable');
    await chrome.debugger.sendCommand({ tabId: tab.id }, 'Page.setWebLifecycleState', {
      state: 'frozen'
    });
  } catch (err) {
    debugFrozenTabs.delete(tab.id);
    await persistDebugFrozenTabs();
    try {
      await chrome.debugger.detach({ tabId: tab.id });
    } catch {
      // Ignore cleanup errors.
    }
    await restoreTabAfterUnfreeze(tab.id);
    const detail = err?.message ? ` (${err.message})` : '';
    const label = tab.title ? `"${tab.title}"` : 'This tab';
    await notifyTabActionFailed(
      'MultiTools - Cannot Freeze Tab',
      `${label} could not be frozen${detail}.`
    );
  }
}

async function freezeSingleTab(tab) {
  if (!tab || typeof tab.id !== 'number') return;

  if (!(await switchAwayFromActiveTab(tab, 'Unload Tab'))) {
    return;
  }

  await ensureDebugFrozenTabsLoaded();
  if (debugFrozenTabs.has(tab.id)) {
    debugFrozenTabs.delete(tab.id);
    await persistDebugFrozenTabs();
    try {
      await chrome.debugger.detach({ tabId: tab.id });
    } catch {
      // Ignore if already detached.
    }
  }

  if (!tab.discarded) {
    await markTabUnloaded(tab);
    try {
      const discardedTab = await chrome.tabs.discard(tab.id);
      if (!discardedTab?.discarded) {
        const label = tab.title ? `"${tab.title}"` : 'This tab';
        await notifyTabActionFailed(
          'MultiTools - Cannot Unload Tab',
          `${label} could not be unloaded by the browser.`
        );
      }
    } catch (err) {
      const detail = err?.message ? ` (${err.message})` : '';
      const label = tab.title ? `"${tab.title}"` : 'This tab';
      await notifyTabActionFailed(
        'MultiTools - Cannot Unload Tab',
        `${label} could not be unloaded${detail}.`
      );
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

const bypassRedirectCooldown = new Map();

async function getIgnoredBypassDomains() {
  const data = await chrome.storage.session.get('ignoredBypassDomains');
  return Array.isArray(data.ignoredBypassDomains) ? data.ignoredBypassDomains : [];
}

async function ignoreBypassDomainForSession(domain) {
  const normalized = normalizeDomainEntry(domain);
  if (!normalized) return [];
  const list = await getIgnoredBypassDomains();
  if (!list.includes(normalized)) {
    list.push(normalized);
    await chrome.storage.session.set({ ignoredBypassDomains: list });
  }
  return list;
}

function buildBypassBannerUrl(targetUrl, errorCode) {
  const bannerUrl = new URL(chrome.runtime.getURL(BYPASS_BANNER_PATH));
  bannerUrl.searchParams.set('target', targetUrl);
  if (errorCode) {
    bannerUrl.searchParams.set('error', errorCode);
  }
  return bannerUrl.toString();
}

chrome.webNavigation.onErrorOccurred.addListener(
  async (details) => {
    if (details.frameId !== 0 || details.tabId < 0) return;
    if (details.frameType && details.frameType !== 'outermost_frame') return;
    if (!isValidHttpUrl(details.url)) return;

    const rules = globalThis.__k9r;
    if (!rules || rules.isBypassExcludedUrl(details.url)) return;

    const isSilent = rules.SILENT_NETWORK_ERRORS.includes(details.error);
    const isBanner = rules.BANNER_NETWORK_ERRORS.includes(details.error);
    if (!isSilent && !isBanner) return;

    const state = await getCachedState();
    if (!state.qol.autoBypassBlocked) return;

    let hostname = '';
    try {
      hostname = new URL(details.url).hostname.toLowerCase();
    } catch {
      return;
    }

    const ignored = await getIgnoredBypassDomains();
    if (rules.isIgnoredBypassHost(hostname, ignored)) return;

    const prev = bypassRedirectCooldown.get(details.tabId);
    const now = Date.now();
    if (prev && prev.url === details.url && now - prev.at < 10000) return;
    bypassRedirectCooldown.set(details.tabId, { url: details.url, at: now });

    const nextUrl = isSilent
      ? rules.buildRemovePaywallUrl(details.url)
      : buildBypassBannerUrl(details.url, details.error);

    try {
      await chrome.tabs.update(details.tabId, { url: nextUrl });
    } catch {
      // Ignore if tab closed before redirect.
    }
  },
  { url: [{ schemes: ['http', 'https'] }] }
);

async function handleUnicodeBeforeNavigate(details) {
  if (details.frameId !== 0 || details.tabId < 0) return;
  if (details.frameType && details.frameType !== 'outermost_frame') return;
  if (!isValidHttpUrl(details.url)) return;
  if (cachedState && !cachedState.protection?.unicodeDomainWarning) return;

  const check = inspectUrlDomain(details.url);
  if (!check.suspicious) return;

  const state = await getCachedState();
  if (!state.protection.unicodeDomainWarning) return;

  const allowed = await getAllowedUnicodeDomains();
  if (allowed.includes(check.actualDomain)) return;

  try {
    await chrome.tabs.update(details.tabId, {
      url: buildWarningPageUrl(details.url, check)
    });
  } catch {
    // Ignore if tab closed before redirect.
  }
}

async function handleTabRemovedAudioCleanup(tabId) {
  const map = await getTabVolumesMap();
  const hasCapturedAudio = String(tabId) in map || offscreenKnownOpen === true;
  if (hasCapturedAudio) {
    await stopTabAudio(tabId);
  }
  const soloState = await getSoloState();
  if (!soloState) return;

  if (soloState.ownerTabId === tabId) {
    await restoreSoloMutedTabs(soloState.mutedTabIds);
    await setSoloState(null);
    return;
  }

  if (soloState.mutedTabIds.includes(tabId)) {
    const remaining = soloState.mutedTabIds.filter((id) => id !== tabId);
    await setSoloState(
      remaining.length > 0 ? { ...soloState, mutedTabIds: remaining } : null
    );
  }
}

async function handleTabUpdatedAudioSync(tabId, changeInfo) {
  if (changeInfo.discarded === true) {
    const map = await getTabVolumesMap();
    if (String(tabId) in map || offscreenKnownOpen === true) {
      await stopTabAudio(tabId);
    }
  }

  if (changeInfo.mutedInfo && typeof changeInfo.mutedInfo.muted === 'boolean') {
    const nextMuted = changeInfo.mutedInfo.muted;
    setCachedTabMuted(tabId, nextMuted);
    await enqueueTabVolume(tabId, () => syncCapturedTabGain(tabId, nextMuted));

    if (nextMuted === false) {
      const soloState = await getSoloState();
      if (soloState && soloState.mutedTabIds.includes(tabId)) {
        const remaining = soloState.mutedTabIds.filter((id) => id !== tabId);
        await setSoloState(
          remaining.length > 0 ? { ...soloState, mutedTabIds: remaining } : null
        );
      }
    }
  }

  const hasAudioDelta =
    changeInfo.mutedInfo !== undefined ||
    changeInfo.audible !== undefined ||
    changeInfo.discarded !== undefined;

  if (hasAudioDelta) {
    scheduleActionBadgeUpdate();
    return;
  }

  if (changeInfo.status === 'complete') {
    const state = cachedState || (await getCachedState());
    if (state.enabledTools.includes('sound-control')) {
      scheduleActionBadgeUpdate();
    }
  }
}

async function ensureFpSessionSeed() {
  const data = await chrome.storage.session.get('fpSessionSeed');
  if (typeof data.fpSessionSeed === 'string' && data.fpSessionSeed.length > 0) {
    return data.fpSessionSeed;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const seed = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await chrome.storage.session.set({ fpSessionSeed: seed });
  return seed;
}

function buildDomainMatchPatterns(domains) {
  const patterns = new Set();
  for (const raw of domains || []) {
    const host = normalizeDomainEntry(raw);
    if (!host || host.includes(':') || host.includes('[')) continue;
    patterns.add(`*://${host}/*`);
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) && host !== 'localhost') {
      patterns.add(`*://*.${host}/*`);
    }
  }
  return Array.from(patterns);
}

function sameStringArray(a, b) {
  const listA = Array.isArray(a) ? a : [];
  const listB = Array.isArray(b) ? b : [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    if (listA[i] !== listB[i]) return false;
  }
  return true;
}

function sameScriptDefinition(existingScript, definition) {
  if (!existingScript && !definition) return true;
  if (!existingScript || !definition) return false;
  return (
    sameStringArray(existingScript.matches, definition.matches) &&
    sameStringArray(existingScript.excludeMatches, definition.excludeMatches) &&
    sameStringArray(existingScript.js, definition.js) &&
    (existingScript.runAt || 'document_idle') === (definition.runAt || 'document_idle') &&
    (existingScript.world || 'ISOLATED') === (definition.world || 'ISOLATED') &&
    Boolean(existingScript.allFrames) === Boolean(definition.allFrames) &&
    Boolean(existingScript.matchOriginAsFallback) === Boolean(definition.matchOriginAsFallback)
  );
}

async function replaceDynamicContentScript(id, definition) {
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  const current = existing[0] || null;
  if (sameScriptDefinition(current, definition)) {
    return { changed: false, enabled: Boolean(definition) };
  }
  if (current) {
    await chrome.scripting.unregisterContentScripts({ ids: [id] });
  }
  if (definition) {
    await chrome.scripting.registerContentScripts([{ id, ...definition }]);
  }
  return { changed: true, enabled: Boolean(definition) };
}

let protectionSyncPendingPromise = null;

function enqueueProtectionSync() {
  if (protectionSyncPendingPromise) {
    return protectionSyncPendingPromise;
  }

  const run = protectionSyncQueue.then(async () => {
    protectionSyncPendingPromise = null;
    await ensureFpSessionSeed();
    const state = await getCachedState();
    const p = state.protection;
    const fpOptions = resolveFingerprintOptions(p);
    const flagFiles = FINGERPRINT_OPTION_META.filter((m) => fpOptions[m.key]).map((m) => m.flagFile);
    const excludeMatches = buildDomainMatchPatterns(p.protectionAllowlist);

    const fpDefinition =
      flagFiles.length > 0
        ? {
            matches: WEB_MATCHES,
            excludeMatches,
            js: [...flagFiles, 'content/fingerprint-shield.js'],
            runAt: 'document_start',
            world: 'MAIN',
            allFrames: true,
            matchOriginAsFallback: true
          }
        : null;

    const mainGuardFlags = [];
    if (p.clickfixGuard) mainGuardFlags.push('content/guard-flags/clickfix.js');
    if (p.postMessageGuardMode === 'silent') {
      mainGuardFlags.push('content/guard-flags/postmessage-silent.js');
    } else if (p.postMessageGuardMode === 'modal') {
      mainGuardFlags.push('content/guard-flags/postmessage-modal.js');
    }
    if (p.reverseTabnabGuard) mainGuardFlags.push('content/guard-flags/reverse-tabnab.js');

    const mainGuardsDefinition =
      mainGuardFlags.length > 0
        ? {
            matches: WEB_MATCHES,
            excludeMatches,
            js: [...mainGuardFlags, 'content/main-guards.js'],
            runAt: 'document_start',
            world: 'MAIN',
            allFrames: true,
            matchOriginAsFallback: true
          }
        : null;

    const guardsNeeded =
      flagFiles.length > 0 ||
      mainGuardFlags.length > 0 ||
      p.clipboardCopyGuard ||
      p.crossOriginFormGuard ||
      p.secretPasteGuard ||
      p.fullscreenLoginGuard ||
      p.oauthScopeGuard ||
      p.blobDataCredentialGuard ||
      p.linkSwapGuard ||
      p.reverseTabnabGuard;

    const guardsDefinition = guardsNeeded
      ? {
          matches: WEB_MATCHES,
          excludeMatches,
          js: ['content/protection-guards.js'],
          runAt: 'document_start',
          world: 'ISOLATED',
          allFrames: true,
          matchOriginAsFallback: true
        }
      : null;

    let extraAntiTrackingMatches = [];
    if (p.extraAntiTracking === 'all') {
      extraAntiTrackingMatches = WEB_MATCHES;
    } else if (p.extraAntiTracking === 'on') {
      extraAntiTrackingMatches = buildDomainMatchPatterns(p.extraAntiTrackingSites);
    }
    const extraAntiTrackingDefinition =
      extraAntiTrackingMatches.length > 0
        ? {
            matches: extraAntiTrackingMatches,
            excludeMatches,
            js: ['content/extra-anti-tracking.js'],
            runAt: 'document_start',
            world: 'MAIN',
            allFrames: true,
            matchOriginAsFallback: true
          }
        : null;

    await replaceDynamicContentScript(FP_SHIELD_SCRIPT_ID, fpDefinition);
    await replaceDynamicContentScript(MAIN_GUARDS_SCRIPT_ID, mainGuardsDefinition);
    await replaceDynamicContentScript(PROTECTION_GUARDS_SCRIPT_ID, guardsDefinition);
    await replaceDynamicContentScript(EXTRA_ANTI_TRACKING_SCRIPT_ID, extraAntiTrackingDefinition);
    return { ok: true };
  });

  const safeRun = run.catch((err) => {
    console.error('[Multitools] Protection sync error:', err);
    return { ok: false, error: err?.message || String(err) };
  });
  protectionSyncPendingPromise = safeRun;
  protectionSyncQueue = safeRun;
  return safeRun;
}

let bingSyncPendingPromise = null;
let bingSyncPendingAfterScheduledRun = false;

function enqueueBingAutomationSync({ afterScheduledRun = false } = {}) {
  bingSyncPendingAfterScheduledRun =
    bingSyncPendingAfterScheduledRun || Boolean(afterScheduledRun);
  if (bingSyncPendingPromise) {
    return bingSyncPendingPromise;
  }

  const run = bingSyncQueue.then(async () => {
    bingSyncPendingPromise = null;
    const runAfterScheduled = bingSyncPendingAfterScheduledRun;
    bingSyncPendingAfterScheduledRun = false;

    const state = await getCachedState();
    const bing = state.automation?.bing;
    const enabled = Boolean(bing?.enabled);

    const definition = enabled
      ? {
          matches: BING_AUTOMATE_MATCHES,
          js: ['content/bing-automate.js'],
          runAt: 'document_idle',
          allFrames: false
        }
      : null;

    await replaceDynamicContentScript(BING_AUTOMATE_SCRIPT_ID, definition);
    await chrome.alarms.clear(BING_AUTOMATE_ALARM);

    if (enabled && bing?.scheduleEnabled) {
      await chrome.alarms.create(BING_AUTOMATE_ALARM, {
        when: getNextJitteredAlarmTimestamp(bing.scheduleTime, {
          minAfterNowMs: runAfterScheduled ? 60_000 : 0,
          skipToday: runAfterScheduled
        }),
        periodInMinutes: 1440
      });
    }

    if (!enabled) {
      const { runEpoch, done: tabsResetDone } = resetBingAutomationTabs();
      setCachedBingRunning(false);
      await tabsResetDone;
      await commitStoppedBingRuntime(runEpoch);
    }

    return { ok: true };
  });

  const safeRun = run.catch((err) => {
    console.error('[Multitools] Bing automation sync error:', err);
    return { ok: false, error: err?.message || String(err) };
  });
  bingSyncPendingPromise = safeRun;
  bingSyncQueue = safeRun;
  return safeRun;
}

const BING_AUTOMATION_TABS_KEY = 'bingAutomationTabs';
const VALID_BING_OWNER_ROLES = new Set(['seed', 'search', 'rewards']);
const bingChildCloseTimers = new Map();
const bingSeedDoneTabIds = new Set();
let bingRunEpoch = 0;
let bingTabsQueue = Promise.resolve();
let bingStateQueue = Promise.resolve();

function enqueueBingStateOp(fn) {
  const next = bingStateQueue.then(fn, fn);
  bingStateQueue = next.catch(() => {});
  return next;
}

function commitStoppedBingRuntime(expectedEpoch = null) {
  return enqueueBingStateOp(async () => {
    if (expectedEpoch !== null && bingRunEpoch !== expectedEpoch) {
      return false;
    }
    setCachedBingRunning(false);
    await chrome.storage.local.set({
      bingAutomationRuntime: {
        running: false,
        searches: [],
        fallbackQueries: [],
        tabsToClose: [],
        nextTurnAt: null
      }
    });
    return true;
  });
}

function jitterAutomationMs(baseMs, spreadMs = 500) {
  const delta = Math.floor(Math.random() * (spreadMs * 2 + 1)) - spreadMs;
  return Math.max(250, baseMs + delta);
}

function isBrowserInternalTabUrl(rawUrl) {
  const u = String(rawUrl || '').toLowerCase();
  return (
    u.startsWith('chrome://') ||
    u.startsWith('edge://') ||
    u.startsWith('about:newtab') ||
    u.startsWith('chrome-extension://')
  );
}

function enqueueBingTabsOp(fn) {
  const next = bingTabsQueue.then(fn, fn);
  bingTabsQueue = next.catch(() => {});
  return next;
}

async function ensureBingRunningCached() {
  if (cachedBingRunning !== null) return cachedBingRunning;
  if (!bingRunningLoadPromise) {
    const epoch = bingRunningEpoch;
    const loadPromise = chrome.storage.local
      .get('bingAutomationRuntime')
      .then((localData) => {
        if (epoch === bingRunningEpoch) {
          cachedBingRunning = Boolean(localData.bingAutomationRuntime?.running);
          return cachedBingRunning;
        }
        return cachedBingRunning !== null
          ? cachedBingRunning
          : Boolean(localData.bingAutomationRuntime?.running);
      })
      .finally(() => {
        if (bingRunningLoadPromise === loadPromise) {
          bingRunningLoadPromise = null;
        }
      });
    bingRunningLoadPromise = loadPromise;
  }
  return bingRunningLoadPromise;
}

function normalizeBingAutomationTabs(raw) {
  const ownerTabs = {};
  if (raw && typeof raw.ownerTabs === 'object' && !Array.isArray(raw.ownerTabs)) {
    for (const [key, role] of Object.entries(raw.ownerTabs)) {
      const id = Number(key);
      if (Number.isInteger(id) && id >= 0 && VALID_BING_OWNER_ROLES.has(role)) {
        ownerTabs[String(id)] = role;
      }
    }
  }
  if (Array.isArray(raw?.ownerTabIds)) {
    for (const rawId of raw.ownerTabIds) {
      if (typeof rawId === 'number' && rawId >= 0 && !ownerTabs[String(rawId)]) {
        ownerTabs[String(rawId)] = 'search';
      }
    }
  }
  const childTabIds = Array.from(
    new Set((Array.isArray(raw?.childTabIds) ? raw.childTabIds : []).filter((id) => typeof id === 'number' && id >= 0))
  );
  return { ownerTabs, childTabIds };
}

function cloneBingAutomationTabs(tabs) {
  return {
    ownerTabs: { ...(tabs?.ownerTabs || {}) },
    childTabIds: [...(tabs?.childTabIds || [])]
  };
}

function getBingOwnerTabRoleFromMap(tabs, tabId) {
  if (typeof tabId !== 'number' || tabId < 0) return null;
  return tabs?.ownerTabs?.[String(tabId)] || null;
}

function isBingOwnerTabInMap(tabs, tabId) {
  return Boolean(getBingOwnerTabRoleFromMap(tabs, tabId));
}

async function getBingAutomationTabs() {
  if (cachedBingTabs) {
    return cloneBingAutomationTabs(cachedBingTabs);
  }
  if (!bingTabsLoadPromise) {
    bingTabsLoadPromise = chrome.storage.session
      .get(BING_AUTOMATION_TABS_KEY)
      .then((data) => {
        cachedBingTabs = normalizeBingAutomationTabs(data[BING_AUTOMATION_TABS_KEY]);
        return cachedBingTabs;
      })
      .finally(() => {
        bingTabsLoadPromise = null;
      });
  }
  const resolved = await bingTabsLoadPromise;
  return cloneBingAutomationTabs(resolved);
}

async function saveBingAutomationTabs(tabs) {
  const normalized = normalizeBingAutomationTabs(tabs);
  cachedBingTabs = normalized;
  await chrome.storage.session.set({
    [BING_AUTOMATION_TABS_KEY]: normalized
  });
}

function registerBingOwnerTab(tabId, role = 'search') {
  if (typeof tabId !== 'number' || tabId < 0) return Promise.resolve();
  const safeRole = VALID_BING_OWNER_ROLES.has(role) ? role : 'search';
  return enqueueBingTabsOp(async () => {
    const tabs = await getBingAutomationTabs();
    const key = String(tabId);
    if (tabs.childTabIds.includes(tabId) || tabs.ownerTabs[key]) return;
    tabs.ownerTabs[key] = safeRole;
    await saveBingAutomationTabs(tabs);
  });
}

function setBingOwnerTabRole(tabId, role) {
  if (typeof tabId !== 'number' || tabId < 0 || !VALID_BING_OWNER_ROLES.has(role)) {
    return Promise.resolve();
  }
  return enqueueBingTabsOp(async () => {
    const tabs = await getBingAutomationTabs();
    const key = String(tabId);
    if (!tabs.ownerTabs[key]) return;
    tabs.ownerTabs[key] = role;
    await saveBingAutomationTabs(tabs);
  });
}

function clearBingChildTimer(tabId) {
  const entry = bingChildCloseTimers.get(tabId);
  if (!entry) return;
  if (entry.fallbackTimer) clearTimeout(entry.fallbackTimer);
  if (entry.closeTimer) clearTimeout(entry.closeTimer);
  bingChildCloseTimers.delete(tabId);
}

function resetBingAutomationTabs() {
  const runEpoch = (bingRunEpoch += 1);
  const done = enqueueBingTabsOp(async () => {
    const prev = await getBingAutomationTabs();
    const clearedChildIds = [...prev.childTabIds];
    bingSeedDoneTabIds.clear();
    for (const tabId of Array.from(bingChildCloseTimers.keys())) {
      clearBingChildTimer(tabId);
    }
    await saveBingAutomationTabs({ ownerTabs: {}, childTabIds: [] });
    return clearedChildIds;
  });
  return { runEpoch, done };
}

function scheduleBingChildTabClose(tabId, delayMs = jitterAutomationMs(5000)) {
  const existing = bingChildCloseTimers.get(tabId);
  if (existing?.closeTimer) return;
  if (existing?.fallbackTimer) clearTimeout(existing.fallbackTimer);
  const closeTimer = setTimeout(() => {
    bingChildCloseTimers.delete(tabId);
    enqueueBingTabsOp(async () => {
      const tabs = await getBingAutomationTabs();
      if (tabs.childTabIds.includes(tabId)) {
        await saveBingAutomationTabs({
          ownerTabs: tabs.ownerTabs,
          childTabIds: tabs.childTabIds.filter((id) => id !== tabId)
        });
      }
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (tab && (isBingRewardsUrl(tab.url) || !tab.url || tab.url === 'about:blank')) {
        await chrome.tabs.remove(tabId).catch(() => {});
      }
    });
  }, delayMs);
  bingChildCloseTimers.set(tabId, { fallbackTimer: null, closeTimer });
}

function trackBingChildTab(tabId, alreadyComplete = false) {
  if (typeof tabId !== 'number' || tabId < 0) return Promise.resolve();
  return enqueueBingTabsOp(async () => {
    const tabs = await getBingAutomationTabs();
    if (!tabs.childTabIds.includes(tabId)) {
      tabs.childTabIds.push(tabId);
      await saveBingAutomationTabs(tabs);
    }
    if (alreadyComplete) {
      scheduleBingChildTabClose(tabId, jitterAutomationMs(5000));
    } else if (!bingChildCloseTimers.has(tabId)) {
      const fallbackTimer = setTimeout(() => {
        scheduleBingChildTabClose(tabId, jitterAutomationMs(5000));
      }, jitterAutomationMs(10000, 1000));
      bingChildCloseTimers.set(tabId, { fallbackTimer, closeTimer: null });
    }
  });
}

async function removeTrackedBingTab(tabId) {
  clearBingChildTimer(tabId);
  bingSeedDoneTabIds.delete(tabId);
  const removal = await enqueueBingTabsOp(async () => {
    const tabs = await getBingAutomationTabs();
    const key = String(tabId);
    const removedRole = tabs.ownerTabs[key];
    if (!removedRole && !tabs.childTabIds.includes(tabId)) return null;
    delete tabs.ownerTabs[key];
    const nextTabs = {
      ownerTabs: tabs.ownerTabs,
      childTabIds: tabs.childTabIds.filter((id) => id !== tabId)
    };
    await saveBingAutomationTabs(nextTabs);

    const remainingRoles = Object.values(nextTabs.ownerTabs);
    return {
      removedRole,
      hasSearchOwner: remainingRoles.includes('seed') || remainingRoles.includes('search'),
      hasRewardsOwner: remainingRoles.includes('rewards'),
      epochAtRemoval: bingRunEpoch
    };
  });
  if (!removal) return;

  const { removedRole, hasSearchOwner, hasRewardsOwner, epochAtRemoval } = removal;
  const needsRewardsCleanup = removedRole === 'rewards' && !hasRewardsOwner;
  const needsSearchCleanup = (removedRole === 'seed' || removedRole === 'search') && !hasSearchOwner;
  if (!needsRewardsCleanup && !needsSearchCleanup) return;

  await enqueueBingStateOp(async () => {
    if (bingRunEpoch !== epochAtRemoval) return;
    const localData = await chrome.storage.local.get('bingAutomationRuntime');
    if (bingRunEpoch !== epochAtRemoval) return;
    const rawRt = localData.bingAutomationRuntime;
    if (!rawRt || !rawRt.running) return;
    const rt = normalizeBingRuntime(rawRt);

    if (needsRewardsCleanup) {
      const remainingTabsToClose = rt.tabsToClose.filter(
        (entry) => !String(entry?.url || '').startsWith('https://rewards.bing.com/')
      );
      const nextSearchDone = Boolean(rt.searchDone) || (!hasSearchOwner && rt.searches.length === 0);
      const shouldStop =
        nextSearchDone &&
        rt.searches.length === 0 &&
        remainingTabsToClose.length === 0 &&
        !hasSearchOwner;
      if (shouldStop) {
        setCachedBingRunning(false);
      }
      await chrome.storage.local.set({
        bingAutomationRuntime: {
          ...rt,
          rewardsActive: false,
          searchDone: nextSearchDone,
          tabsToClose: remainingTabsToClose,
          ...(shouldStop ? { running: false, nextTurnAt: null, devTestPage: null } : {})
        }
      });
    } else if (needsSearchCleanup) {
      const shouldStop = !rt.rewardsActive && !hasRewardsOwner && rt.tabsToClose.length === 0;
      if (shouldStop) {
        setCachedBingRunning(false);
      }
      await chrome.storage.local.set({
        bingAutomationRuntime: {
          ...rt,
          searchDone: true,
          ...(shouldStop ? { running: false, nextTurnAt: null, devTestPage: null } : {})
        }
      });
    }
  });
}

async function createAndRegisterBingTab({ url, active = false, role = 'search', runEpoch }) {
  const safeRole = VALID_BING_OWNER_ROLES.has(role) ? role : 'search';
  let tab = null;
  try {
    tab = await chrome.tabs.create({ active: Boolean(active) });
    if (typeof tab?.id !== 'number') {
      return null;
    }
    const registered = await enqueueBingTabsOp(async () => {
      if (bingRunEpoch !== runEpoch || !(await ensureBingRunningCached())) {
        return false;
      }
      const tabs = await getBingAutomationTabs();
      const key = String(tab.id);
      if (tabs.childTabIds.includes(tab.id)) {
        return false;
      }
      tabs.ownerTabs[key] = safeRole;
      await saveBingAutomationTabs(tabs);
      return true;
    });
    if (!registered) {
      await chrome.tabs.remove(tab.id).catch(() => {});
      return null;
    }
    await chrome.tabs.update(tab.id, { url });
    return tab;
  } catch (err) {
    if (typeof tab?.id === 'number') {
      await removeTrackedBingTab(tab.id).catch(() => {});
      await chrome.tabs.remove(tab.id).catch(() => {});
    }
    throw err;
  }
}

async function runBingAutomation(source = 'manual') {
  const state = await getCachedState();
  if (!state.automation?.bing?.enabled) {
    return { ok: false, error: 'Bing Automate is disabled.' };
  }
  await enqueueBingAutomationSync({ afterScheduledRun: source === 'scheduled' });
  const { runEpoch, done: tabsResetDone } = resetBingAutomationTabs();
  const startedAt = Date.now();
  await tabsResetDone;
  const baseMaxSearches = Math.max(3, Math.min(50, Number(state.automation.bing.maxSearches ?? 32)));
  const initialized = await enqueueBingStateOp(async () => {
    if (bingRunEpoch !== runEpoch) {
      return false;
    }
    const localData = await chrome.storage.local.get('bingAutomationMeta');
    if (bingRunEpoch !== runEpoch) {
      return false;
    }
    const prevMeta =
      localData.bingAutomationMeta && typeof localData.bingAutomationMeta === 'object'
        ? localData.bingAutomationMeta
        : {};
    const { queries: pickedQueries } = pickUniqueQueries({
      count: baseMaxSearches + 8,
      recentQueries: prevMeta.recentQueries,
      maxHistory: RECENT_QUERY_HISTORY_LIMIT
    });
    const seed = pickedQueries[0] || 'latest world news today';
    const fallbackQueries = pickedQueries.slice(1);
    const prevRecent = Array.isArray(prevMeta.recentQueries) ? prevMeta.recentQueries : [];
    const seedKey = seed.toLowerCase();
    const nextRecentQueries = [
      ...prevRecent.filter(
        (q) => typeof q === 'string' && q.trim() && q.trim().toLowerCase() !== seedKey
      ),
      seed
    ].slice(-RECENT_QUERY_HISTORY_LIMIT);

    if (bingRunEpoch !== runEpoch) {
      return false;
    }
    setCachedBingRunning(true);
    await chrome.storage.local.set({
      bingAutomationRuntime: {
        running: true,
        searches: [],
        fallbackQueries,
        tabsToClose: [],
        nextTurnAt: null,
        startedAt,
        searchDone: false,
        rewardsActive: false
      },
      bingAutomationMeta: {
        ...prevMeta,
        lastRunAt: startedAt,
        lastRunType: source,
        recentQueries: nextRecentQueries
      }
    });
    return seed;
  });
  if (!initialized) {
    return { ok: false, error: 'Automation run superseded.' };
  }
  const seed = initialized;
  try {
    const tab = await createAndRegisterBingTab({
      url: buildBingSearchUrl(seed),
      active: false,
      role: 'seed',
      runEpoch
    });
    if (!tab) {
      await commitStoppedBingRuntime(runEpoch);
      return { ok: false, error: 'Failed to launch Bing seed tab.' };
    }
    return { ok: true, tabId: tab.id };
  } catch (err) {
    await commitStoppedBingRuntime(runEpoch);
    return { ok: false, error: err?.message || String(err) };
  }
}

async function stopBingAutomation() {
  const { runEpoch, done: tabsResetDone } = resetBingAutomationTabs();
  setCachedBingRunning(false);
  const childIds = await tabsResetDone;
  await Promise.allSettled(
    childIds.map(async (id) => {
      const tab = await chrome.tabs.get(id).catch(() => null);
      if (tab && (isBingRewardsUrl(tab.url) || !tab.url || tab.url === 'about:blank')) {
        await chrome.tabs.remove(id).catch(() => {});
      }
    })
  );
  await commitStoppedBingRuntime(runEpoch);
  return { ok: true };
}

async function runBingPageTest(page) {
  const targetUrl =
    page === 'earn'
      ? 'https://rewards.bing.com/earn'
      : page === 'dashboard'
        ? 'https://rewards.bing.com/dashboard'
        : null;
  if (!targetUrl) {
    return { ok: false, error: 'Invalid test page.' };
  }
  const state = await getCachedState();
  if (!state.devMode) {
    return { ok: false, error: 'Developer Mode is disabled.' };
  }
  if (!state.automation?.bing?.enabled) {
    return { ok: false, error: 'Bing Automate is disabled.' };
  }
  await enqueueBingAutomationSync();
  const { runEpoch, done: tabsResetDone } = resetBingAutomationTabs();
  const startedAt = Date.now();
  await tabsResetDone;
  const tabsToClose = state.automation.bing.autoCloseWhenDone
    ? [{ url: targetUrl, timeout: jitterAutomationMs(5000, 500) }]
    : [];
  const initialized = await enqueueBingStateOp(async () => {
    if (bingRunEpoch !== runEpoch) {
      return false;
    }
    setCachedBingRunning(true);
    await chrome.storage.local.set({
      bingAutomationRuntime: {
        running: true,
        searches: [],
        fallbackQueries: [],
        tabsToClose,
        nextTurnAt: null,
        startedAt,
        searchDone: true,
        rewardsActive: true,
        devTestPage: page
      }
    });
    return true;
  });
  if (!initialized) {
    return { ok: false, error: 'Automation run superseded.' };
  }
  try {
    const tab = await createAndRegisterBingTab({
      url: targetUrl,
      active: true,
      role: 'rewards',
      runEpoch
    });
    if (!tab) {
      await commitStoppedBingRuntime(runEpoch);
      return { ok: false, error: 'Failed to launch Rewards test tab.' };
    }
    return { ok: true, tabId: tab.id };
  } catch (err) {
    await commitStoppedBingRuntime(runEpoch);
    return { ok: false, error: err?.message || String(err) };
  }
}

function isTrustedExtensionPage(sender) {
  if (!sender || sender.id !== chrome.runtime.id) return false;
  const baseUrl = chrome.runtime.getURL('');
  if (typeof sender.url === 'string' && sender.url.startsWith(baseUrl)) {
    return true;
  }
  const baseOrigin = new URL(baseUrl).origin;
  return !sender.tab && sender.origin === baseOrigin;
}

async function ensureUpdateCheckAlarm() {
  try {
    const existing = await chrome.alarms.get(UPDATE_CHECK_ALARM);
    if (!existing) {
      await chrome.alarms.create(UPDATE_CHECK_ALARM, {
        periodInMinutes: Math.round(UPDATE_CHECK_INTERVAL_MS / 60000)
      });
    }
  } catch {
    // Ignore if alarms API is unavailable.
  }
}

async function runUpdateCheck({ force = false } = {}) {
  if (updateCheckInFlight) {
    if (!force) return updateCheckInFlight;
    const existing = await updateCheckInFlight;
    if (!existing?.cached) return existing;
  }

  const task = (async () => {
    const currentVersion = getExtensionVersion();
    const stored = await chrome.storage.local.get(['updateCheckState', 'notifiedUpdateVersion']);
    const cached = stored.updateCheckState;

    if (
      !force &&
      cached &&
      cached.currentVersion === currentVersion &&
      cached.status !== 'error' &&
      typeof cached.checkedAt === 'number' &&
      Date.now() - cached.checkedAt < UPDATE_CHECK_INTERVAL_MS
    ) {
      return { ok: true, state: cached, cached: true };
    }

    try {
      const nextState = await fetchLatestReleaseInfo({ currentVersion });
      await chrome.storage.local.set({ updateCheckState: nextState });

      if (
        nextState.updateAvailable &&
        nextState.latestVersion &&
        stored.notifiedUpdateVersion !== nextState.latestVersion
      ) {
        try {
          await chrome.notifications.create(UPDATE_NOTIFICATION_ID, {
            type: 'basic',
            iconUrl: chrome.runtime.getURL('icons/icon128.png'),
            title: 'Multitools Update Available',
            message: `Version v${nextState.latestVersion} is ready. Open Settings -> About to download the CRX.`
          });
          await chrome.storage.local.set({ notifiedUpdateVersion: nextState.latestVersion });
        } catch {
          // Ignore if notifications are unavailable.
        }
      }

      return { ok: true, state: nextState, cached: false };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Failed to check for updates.',
        state: cached || null
      };
    }
  })();

  const inFlight = task.finally(() => {
    if (updateCheckInFlight === inFlight) {
      updateCheckInFlight = null;
    }
  });
  updateCheckInFlight = inFlight;
  return inFlight;
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === UPDATE_CHECK_ALARM) {
    await runUpdateCheck({ force: false });
    return;
  }
  if (alarm.name !== BING_AUTOMATE_ALARM) return;
  const state = await getCachedState();
  if (state.automation?.bing?.enabled && state.automation?.bing?.scheduleEnabled) {
    await runBingAutomation('scheduled');
  }
});

chrome.runtime.onInstalled.addListener((details) => {
  const version = getExtensionVersion();
  const versionRecord = { extensionVersion: version };
  if (details?.reason === 'update' && details.previousVersion) {
    versionRecord.previousExtensionVersion = details.previousVersion;
    chrome.storage.local.remove(['updateCheckState', 'notifiedUpdateVersion']).catch(() => {});
  }
  chrome.storage.local.set(versionRecord).catch(() => {});
  enqueueQolSync({ forceInject: true });
  enqueueProtectionSync();
  enqueueBingAutomationSync();
  ensureUpdateCheckAlarm();
  runUpdateCheck({ force: false });
  scheduleActionBadgeUpdate({ immediate: true });
});

async function checkMissedBingSchedule() {
  const state = await getCachedState();
  const bing = state.automation?.bing;
  if (!bing?.enabled || !bing?.scheduleEnabled) return;

  const [hh, mm] = String(bing.scheduleTime || '09:00').split(':').map(Number);
  const now = new Date();
  const todayTarget = new Date(now);
  todayTarget.setHours(Number.isFinite(hh) ? hh : 9, Number.isFinite(mm) ? mm : 0, 0, 0);
  if (now.getTime() < todayTarget.getTime()) return;

  const localData = await chrome.storage.local.get(['bingAutomationMeta', 'bingAutomationRuntime']);
  setCachedBingRunning(localData.bingAutomationRuntime?.running);
  if (localData.bingAutomationRuntime?.running) return;
  const lastRunAt = Number(localData.bingAutomationMeta?.lastRunAt || 0);
  if (lastRunAt >= todayTarget.getTime() - 60_000) return;

  await runBingAutomation('scheduled');
}

chrome.runtime.onStartup.addListener(async () => {
  enqueueQolSync({ forceInject: true });
  enqueueProtectionSync();
  await enqueueBingAutomationSync();
  await checkMissedBingSchedule();
  ensureUpdateCheckAlarm();
  runUpdateCheck({ force: false });
  scheduleActionBadgeUpdate({ immediate: true });
});

chrome.notifications?.onClicked?.addListener((notificationId) => {
  if (notificationId !== UPDATE_NOTIFICATION_ID) return;
  chrome.notifications.clear(notificationId).catch(() => {});
  chrome.tabs.create({ url: chrome.runtime.getURL('settings/settings.html#about') }).catch(() => {});
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'session') {
    if (changes[BING_AUTOMATION_TABS_KEY]) {
      cachedBingTabs = normalizeBingAutomationTabs(changes[BING_AUTOMATION_TABS_KEY].newValue);
    }
    return;
  }

  if (areaName !== 'local') return;

  if (changes.bingAutomationRuntime) {
    setCachedBingRunning(changes.bingAutomationRuntime.newValue?.running);
  }

  const hasSettingsChange = Object.keys(changes).some((key) => !NON_SETTINGS_STORAGE_KEYS.has(key));
  if (hasSettingsChange) {
    invalidateCachedState();
  }

  if (changes.qol) {
    enqueueQolSync();
  }
  if (changes.protection) {
    enqueueProtectionSync();
  }
  if (changes.automation) {
    enqueueBingAutomationSync();
  }
  if (changes.enabledTools) {
    scheduleActionBadgeUpdate();
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_OPEN_SETTINGS) {
    chrome.runtime.openOptionsPage();
  } else if (info.menuItemId === MENU_DEBUG_FREEZE_THIS) {
    debugFreezeSingleTab(tab);
  } else if (info.menuItemId === MENU_FREEZE_THIS) {
    freezeSingleTab(tab);
  } else if (info.menuItemId === MENU_SAVE_IMAGE_AS_PNG) {
    saveImageAsPngFromContextMenu(info, tab);
  }
});

chrome.debugger.onDetach.addListener(async (source) => {
  if (typeof source?.tabId !== 'number') return;
  await ensureDebugFrozenTabsLoaded();
  if (debugFrozenTabs.has(source.tabId)) {
    debugFrozenTabs.delete(source.tabId);
    await persistDebugFrozenTabs();
    restoreTabAfterUnfreeze(source.tabId);
  }
});

const tabLastOrigin = new Map();
const pendingBgRedirectAlerts = new Map();

chrome.tabs.onActivated.addListener((activeInfo) => {
  if (typeof activeInfo?.tabId === 'number') {
    unfreezeDebugTab(activeInfo.tabId);
    const alert = pendingBgRedirectAlerts.get(activeInfo.tabId);
    if (alert) {
      pendingBgRedirectAlerts.delete(activeInfo.tabId);
      chrome.tabs
        .sendMessage(activeInfo.tabId, {
          type: 'BG_TAB_REDIRECT_ALERT',
          fromOrigin: alert.fromOrigin,
          toOrigin: alert.toOrigin
        })
        .catch(() => {});
    }
  }
  scheduleActionBadgeUpdate();
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) {
    try {
      await ensureDebugFrozenTabsLoaded();
      if (debugFrozenTabs.size > 0) {
        const [activeTab] = await chrome.tabs.query({ active: true, windowId }).catch(() => []);
        if (typeof activeTab?.id === 'number') {
          unfreezeDebugTab(activeTab.id);
        }
      }
    } catch {
      // Ignore debugger-state load failures so badge refresh still runs.
    }
    scheduleActionBadgeUpdate();
  }
});

chrome.tabs.onCreated.addListener((tab) => {
  if (cachedBingRunning === false) return;
  if (typeof tab?.id !== 'number' || typeof tab.openerTabId !== 'number') return;
  const initialUrl = tab.pendingUrl || tab.url || '';
  if (isBrowserInternalTabUrl(initialUrl)) return;

  enqueueBingTabsOp(async () => {
    if (!(await ensureBingRunningCached())) return;
    const state = await getCachedState();
    if (!state.automation?.bing?.enabled) {
      return;
    }
    const tracked = await getBingAutomationTabs();
    const openedByAutomation =
      isBingOwnerTabInMap(tracked, tab.openerTabId) ||
      tracked.childTabIds.includes(tab.openerTabId);
    if (!openedByAutomation || isBingOwnerTabInMap(tracked, tab.id)) {
      return;
    }

    const win =
      typeof tab.windowId === 'number'
        ? await chrome.windows.get(tab.windowId).catch(() => null)
        : null;
    if (win?.type === 'popup') {
      await chrome.tabs.remove(tab.id).catch(() => {});
      return;
    }

    if (
      (initialUrl.startsWith('http://') || initialUrl.startsWith('https://')) &&
      !isBingRewardsUrl(initialUrl)
    ) {
      await chrome.tabs.remove(tab.id).catch(() => {});
      return;
    }

    if (!tracked.childTabIds.includes(tab.id)) {
      tracked.childTabIds.push(tab.id);
      await saveBingAutomationTabs(tracked);
    }

    if (!state.automation?.bing?.autoCloseWhenDone) {
      if (!initialUrl || initialUrl === 'about:blank') {
        const blankPopupTimer = setTimeout(() => {
          enqueueBingTabsOp(async () => {
            const latestTab = await chrome.tabs.get(tab.id).catch(() => null);
            const url = latestTab?.pendingUrl || latestTab?.url || '';
            if (latestTab && (!url || url === 'about:blank' || !isBingRewardsUrl(url))) {
              await chrome.tabs.remove(tab.id).catch(() => {});
            }
          });
        }, jitterAutomationMs(3500, 500));
        bingChildCloseTimers.set(tab.id, { fallbackTimer: blankPopupTimer, closeTimer: null });
      }
      return;
    }

    if (tab.status === 'complete' && isBingRewardsUrl(initialUrl)) {
      scheduleBingChildTabClose(tab.id, jitterAutomationMs(5000));
    } else if (!bingChildCloseTimers.has(tab.id)) {
      const fallbackTimer = setTimeout(() => {
        scheduleBingChildTabClose(tab.id, jitterAutomationMs(5000));
      }, jitterAutomationMs(10000, 1000));
      bingChildCloseTimers.set(tab.id, { fallbackTimer, closeTimer: null });
    }
  });
});

chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.tabId < 0) return;
  const rawUrl = String(details.url || '');

  if (
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('about:') ||
    rawUrl.startsWith('blob:') ||
    rawUrl.startsWith('data:')
  ) {
    await handleUnicodeBeforeNavigate(details);
    return;
  }

  if (cachedBingRunning === false) return;
  if (!(await ensureBingRunningCached())) return;
  const tracked = await getBingAutomationTabs();
  if (!tracked.childTabIds.includes(details.tabId)) return;
  clearBingChildTimer(details.tabId);
  await chrome.tabs.update(details.tabId, { url: 'about:blank' }).catch(() => {});
  await chrome.tabs.remove(details.tabId).catch(() => {});
});

chrome.downloads.onCreated.addListener(async (downloadItem) => {
  if (cachedBingRunning === false) return;
  if (!downloadItem || typeof downloadItem.id !== 'number') return;
  if (!(await ensureBingRunningCached())) return;
  const tracked = await getBingAutomationTabs();
  const hasValidTabId = typeof downloadItem.tabId === 'number' && downloadItem.tabId >= 0;
  const fromTrackedTab =
    hasValidTabId &&
    (tracked.childTabIds.includes(downloadItem.tabId) ||
      isBingOwnerTabInMap(tracked, downloadItem.tabId));
  const ref = `${downloadItem.referrer || ''} ${downloadItem.url || ''}`.toLowerCase();
  const unknownTabFromBing = !hasValidTabId && ref.includes('bing.com');
  if (!fromTrackedTab && !unknownTabFromBing) return;
  await chrome.downloads.cancel(downloadItem.id).catch(() => {});
  await chrome.downloads.erase({ id: downloadItem.id }).catch(() => {});
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  tabLastOrigin.delete(tabId);
  pendingBgRedirectAlerts.delete(tabId);
  tabMutedCache.delete(tabId);
  tabMutedWriteEpoch.delete(tabId);
  bypassRedirectCooldown.delete(tabId);
  handleTabRemovedAudioCleanup(tabId).catch(() => {});
  if (cachedBingRunning !== false) {
    removeTrackedBingTab(tabId);
  }
  try {
    await ensureDebugFrozenTabsLoaded();
    if (debugFrozenTabs.delete(tabId)) {
      await persistDebugFrozenTabs();
    }
  } catch {
    // Ignore debugger-state load failures; audio and tab cleanup already dispatched.
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  handleTabUpdatedAudioSync(tabId, changeInfo).catch(() => {});
  if (changeInfo.status === 'loading' || changeInfo.url) {
    ensureDebugFrozenTabsLoaded()
      .then(() => {
        if (debugFrozenTabs.has(tabId)) {
          unfreezeDebugTab(tabId);
        }
      })
      .catch(() => {});
  }

  if (cachedBingRunning !== false && (changeInfo.url || changeInfo.status === 'complete')) {
    enqueueBingTabsOp(async () => {
      if (!(await ensureBingRunningCached())) return;
      const [state, tracked] = await Promise.all([
        getCachedState(),
        getBingAutomationTabs()
      ]);
      if (!tracked.childTabIds.includes(tabId)) return;
      if (!state.automation?.bing?.enabled) return;

      const currentTab = await chrome.tabs.get(tabId).catch(() => null);
      if (!currentTab) return;
      const currentUrl = currentTab.pendingUrl || currentTab.url || changeInfo.url || '';
      if (isBrowserInternalTabUrl(currentUrl)) {
        clearBingChildTimer(tabId);
        await saveBingAutomationTabs({
          ownerTabs: tracked.ownerTabs,
          childTabIds: tracked.childTabIds.filter((id) => id !== tabId)
        });
        return;
      }
      if (
        (currentUrl.startsWith('http://') || currentUrl.startsWith('https://')) &&
        !isBingRewardsUrl(currentUrl)
      ) {
        clearBingChildTimer(tabId);
        await saveBingAutomationTabs({
          ownerTabs: tracked.ownerTabs,
          childTabIds: tracked.childTabIds.filter((id) => id !== tabId)
        });
        await chrome.tabs.remove(tabId).catch(() => {});
        return;
      }
      if (changeInfo.status === 'complete' && state.automation?.bing?.autoCloseWhenDone) {
        if (isBingRewardsUrl(currentUrl)) {
          scheduleBingChildTabClose(tabId, jitterAutomationMs(5000));
        }
      }
    });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target === 'offscreen') return false;

  (async () => {
    try {
      if (message.type === 'GET_AUDIO_OVERVIEW') {
        const res = await getAudioOverview(message.windowId);
        sendResponse(res);
        return;
      }

      if (message.type === 'GET_TAB_VOLUME') {
        const map = await getTabVolumesMap();
        const saved = map[String(message.tabId)] || { volume: 100, mono: false };
        sendResponse({ ok: true, volume: saved.volume, mono: saved.mono });
        return;
      }

      if (message.type === 'SET_TAB_VOLUME' || message.type === 'SET_TAB_AUDIO') {
        const res = await setTabAudio(message.tabId, {
          volume: message.volume,
          mono: message.mono
        });
        sendResponse(res);
        return;
      }

      if (message.type === 'FOCUS_AND_SET_AUDIO') {
        await chrome.tabs.update(message.tabId, { active: true });
        const res = await setTabAudio(message.tabId, {
          volume: message.volume,
          mono: message.mono
        });
        sendResponse(res);
        return;
      }

      if (message.type === 'RESET_ALL_AUDIO') {
        const res = await resetAllTabsAudio(message.windowId);
        sendResponse(res);
        return;
      }

      if (message.type === 'TOGGLE_SOLO') {
        const res = await toggleSoloForTab(message.tabId);
        sendResponse(res);
        return;
      }

      if (message.type === 'TOGGLE_CHROME_MUTE') {
        const muted = await setChromeTabMuted(message.tabId, message.muted);
        sendResponse({ ok: true, muted });
        return;
      }

      if (message.type === 'OFFSCREEN_STREAM_ENDED') {
        await stopTabAudio(message.tabId);
        sendResponse({ ok: true });
        return;
      }

      if (message.type === 'SYNC_QOL') {
        const res = await enqueueQolSync();
        sendResponse({ ok: true, ...res });
        return;
      }

      if (message.type === 'SYNC_PROTECTION') {
        const res = await enqueueProtectionSync();
        sendResponse(res);
        return;
      }

      if (message.type === 'SET_SITE_TRUST') {
        const host = normalizeDomainEntry(message.hostname);
        if (!host) {
          sendResponse({ ok: false, error: 'Invalid site hostname.' });
          return;
        }
        const state = await getCachedState();
        const currentList = state.protection.protectionAllowlist || [];
        const trusted = Boolean(message.trusted);
        const nextList = trusted
          ? Array.from(new Set([...currentList, host]))
          : currentList.filter((item) => item !== host);
        const saved = await saveCachedState({
          protection: { protectionAllowlist: nextList }
        });
        await enqueueProtectionSync();
        sendResponse({
          ok: true,
          hostname: host,
          trusted,
          allowlist: saved.protection.protectionAllowlist
        });
        return;
      }

      if (message.type === 'ALLOW_FORM_TARGET') {
        const source = normalizeDomainEntry(message.sourceHost);
        const target = normalizeDomainEntry(message.targetHost);
        if (!source || !target) {
          sendResponse({ ok: false, error: 'Invalid form target.' });
          return;
        }
        const key = `${source}->${target}`;
        const state = await getCachedState();
        const existingTargets = state.protection.allowedFormTargets || [];
        if (!existingTargets.includes(key)) {
          await saveCachedState({
            protection: { allowedFormTargets: [...existingTargets, key] }
          });
        }
        sendResponse({ ok: true, key });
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

      if (message.type === 'IGNORE_BYPASS_DOMAIN') {
        const list = await ignoreBypassDomainForSession(message.hostname);
        sendResponse({ ok: true, ignoredBypassDomains: list });
        return;
      }

      if (message.type === 'CLEAR_CHESSIGMA_COOKIES') {
        if (
          sender.id !== chrome.runtime.id ||
          sender.frameId !== 0 ||
          !isChessigmaUrl(sender.tab?.url)
        ) {
          sendResponse({ ok: false, error: 'Unauthorized origin.' });
          return;
        }
        const state = await getCachedState();
        if (!state.qol?.infHumanMove) {
          sendResponse({ ok: false, error: 'Inf Human Move is disabled.' });
          return;
        }
        const res = await clearChessigmaCookiesForTab(sender.tab);
        if (state.devMode) {
          console.info('[Multitools:InfHumanMove] cleared cookies:', res);
        }
        sendResponse(res);
        return;
      }

      if (message.type === 'SYNC_BING_AUTOMATION') {
        if (!isTrustedExtensionPage(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const res = await enqueueBingAutomationSync();
        sendResponse(res);
        return;
      }

      if (message.type === 'RUN_BING_AUTOMATION') {
        if (!isTrustedExtensionPage(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const res = await runBingAutomation('manual');
        sendResponse(res);
        return;
      }

      if (message.type === 'STOP_BING_AUTOMATION') {
        if (!isTrustedExtensionPage(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const res = await stopBingAutomation();
        sendResponse(res);
        return;
      }

      if (message.type === 'RUN_BING_PAGE_TEST') {
        if (!isTrustedExtensionPage(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const res = await runBingPageTest(message.page);
        sendResponse(res);
        return;
      }

      if (message.type === 'GET_BING_AUTOMATION_TAB_ROLE') {
        if (
          sender.id !== chrome.runtime.id ||
          sender.frameId !== 0 ||
          typeof sender.tab?.id !== 'number'
        ) {
          sendResponse({ ok: false, role: null, error: 'Unauthorized.' });
          return;
        }
        if (!(await ensureBingRunningCached())) {
          sendResponse({ ok: true, role: null, tabId: sender.tab.id });
          return;
        }
        const tracked = await getBingAutomationTabs();
        sendResponse({
          ok: true,
          role: getBingOwnerTabRoleFromMap(tracked, sender.tab.id),
          tabId: sender.tab.id
        });
        return;
      }

      if (message.type === 'MARK_BING_SEED_DONE') {
        if (
          sender.id !== chrome.runtime.id ||
          sender.frameId !== 0 ||
          typeof sender.tab?.id !== 'number' ||
          !(await ensureBingRunningCached())
        ) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const tracked = await getBingAutomationTabs();
        const currentRole = getBingOwnerTabRoleFromMap(tracked, sender.tab.id);
        if (currentRole === 'search' && bingSeedDoneTabIds.has(sender.tab.id)) {
          sendResponse({ ok: true });
          return;
        }
        if (currentRole !== 'seed') {
          sendResponse({ ok: false, error: 'Not a seed automation tab.' });
          return;
        }
        bingSeedDoneTabIds.add(sender.tab.id);
        await setBingOwnerTabRole(sender.tab.id, 'search');
        sendResponse({ ok: true });
        return;
      }

      if (message.type === 'RECORD_BING_RECENT_QUERY') {
        if (
          sender.id !== chrome.runtime.id ||
          sender.frameId !== 0 ||
          typeof sender.tab?.id !== 'number' ||
          !(await ensureBingRunningCached())
        ) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const tracked = await getBingAutomationTabs();
        if (!isBingOwnerTabInMap(tracked, sender.tab.id)) {
          sendResponse({ ok: false, error: 'Unauthorized sender tab.' });
          return;
        }
        const expectedStartedAt =
          typeof message.startedAt === 'number' && Number.isFinite(message.startedAt)
            ? message.startedAt
            : null;
        if (expectedStartedAt === null) {
          sendResponse({ ok: false, error: 'Missing run timestamp.' });
          return;
        }
        const clean = sanitizeSearchQuery(message.term);
        if (!clean) {
          sendResponse({ ok: false, error: 'Invalid search query.' });
          return;
        }
        const senderEpoch = bingRunEpoch;
        const recorded = await enqueueBingStateOp(async () => {
          if (bingRunEpoch !== senderEpoch || !(await ensureBingRunningCached())) {
            return false;
          }
          const data = await chrome.storage.local.get([
            'bingAutomationMeta',
            'bingAutomationRuntime'
          ]);
          if (bingRunEpoch !== senderEpoch || !(await ensureBingRunningCached())) {
            return false;
          }
          const runtime = data.bingAutomationRuntime;
          const currentStartedAt =
            typeof runtime?.startedAt === 'number' ? runtime.startedAt : null;
          if (!runtime?.running || currentStartedAt !== expectedStartedAt) {
            return false;
          }
          const prevMeta =
            data.bingAutomationMeta && typeof data.bingAutomationMeta === 'object'
              ? data.bingAutomationMeta
              : {};
          const prevRecent = Array.isArray(prevMeta.recentQueries) ? prevMeta.recentQueries : [];
          const key = clean.toLowerCase();
          const updatedRecentQueries = [
            ...prevRecent.filter(
              (item) =>
                typeof item === 'string' && item.trim() && item.trim().toLowerCase() !== key
            ),
            clean
          ].slice(-RECENT_QUERY_HISTORY_LIMIT);
          await chrome.storage.local.set({
            bingAutomationMeta: {
              ...prevMeta,
              recentQueries: updatedRecentQueries
            }
          });
          return true;
        });
        sendResponse({ ok: recorded });
        return;
      }

      if (message.type === 'UPDATE_BING_RUNTIME') {
        if (
          sender.id !== chrome.runtime.id ||
          sender.frameId !== 0 ||
          typeof sender.tab?.id !== 'number' ||
          !(await ensureBingRunningCached())
        ) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const tracked = await getBingAutomationTabs();
        if (!isBingOwnerTabInMap(tracked, sender.tab.id)) {
          sendResponse({ ok: false, error: 'Unauthorized sender tab.' });
          return;
        }
        const expectedStartedAt =
          typeof message.startedAt === 'number' && Number.isFinite(message.startedAt)
            ? message.startedAt
            : null;
        if (expectedStartedAt === null) {
          sendResponse({ ok: false, error: 'Missing run timestamp.' });
          return;
        }
        const senderEpoch = bingRunEpoch;
        const result = await enqueueBingStateOp(async () => {
          if (bingRunEpoch !== senderEpoch || !(await ensureBingRunningCached())) {
            return null;
          }
          const data = await chrome.storage.local.get('bingAutomationRuntime');
          if (bingRunEpoch !== senderEpoch || !(await ensureBingRunningCached())) {
            return null;
          }
          const current = normalizeBingRuntime(data.bingAutomationRuntime);
          if (!current.running || current.startedAt !== expectedStartedAt) {
            return null;
          }
          const applied = applyBingRuntimeOperation(current, message.op);
          if (!applied) return null;
          if (!applied.changed) {
            return applied.runtime;
          }
          if (!applied.runtime.running) {
            setCachedBingRunning(false);
          }
          await chrome.storage.local.set({ bingAutomationRuntime: applied.runtime });
          return applied.runtime;
        });
        sendResponse({ ok: Boolean(result), runtime: result });
        return;
      }

      if (message.type === 'OPEN_AUTOMATION_TAB') {
        if (
          sender.id !== chrome.runtime.id ||
          sender.frameId !== 0 ||
          typeof sender.tab?.id !== 'number' ||
          !(await ensureBingRunningCached())
        ) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const tracked = await getBingAutomationTabs();
        if (!isBingOwnerTabInMap(tracked, sender.tab.id)) {
          sendResponse({ ok: false, error: 'Unauthorized sender tab.' });
          return;
        }
        if (!isBingRewardsUrl(message.url)) {
          sendResponse({ ok: false, error: 'Invalid automation URL.' });
          return;
        }
        const runEpoch = bingRunEpoch;
        const nextRole = String(message.url).startsWith('https://rewards.bing.com')
          ? 'rewards'
          : 'search';
        const tab = await createAndRegisterBingTab({
          url: message.url,
          active: Boolean(message.active),
          role: nextRole,
          runEpoch
        });
        if (!tab) {
          sendResponse({ ok: false, error: 'Automation stopped.' });
          return;
        }
        sendResponse({ ok: true, tabId: tab.id });
        return;
      }

      if (message.type === 'CLOSE_AUTOMATION_TAB') {
        const tabId = sender.tab?.id;
        if (
          sender.id !== chrome.runtime.id ||
          sender.frameId !== 0 ||
          typeof tabId !== 'number' ||
          !isBingRewardsUrl(sender.tab?.url)
        ) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const tracked = await getBingAutomationTabs();
        if (!isBingOwnerTabInMap(tracked, tabId) && !tracked.childTabIds.includes(tabId)) {
          sendResponse({ ok: false, error: 'Untracked tab.' });
          return;
        }
        await chrome.tabs.remove(tabId).catch(() => {});
        sendResponse({ ok: true });
        return;
      }

      if (message.type === 'GET_UPDATE_STATUS') {
        if (!isTrustedExtensionPage(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const stored = await chrome.storage.local.get('updateCheckState');
        sendResponse({ ok: true, state: stored.updateCheckState || null });
        return;
      }

      if (message.type === 'CHECK_FOR_UPDATES') {
        if (!isTrustedExtensionPage(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const res = await runUpdateCheck({ force: Boolean(message.force) });
        sendResponse(res);
        return;
      }

      if (message.type === 'SAVE_INSPECTED_ELEMENT') {
        if (!sender?.tab || !message.element || typeof message.element !== 'object') {
          sendResponse({ ok: false, error: 'Invalid inspected element.' });
          return;
        }
        const raw = message.element;
        const cleanStr = (val, fallback = '--') =>
          String(val ?? fallback).trim().slice(0, 200) || fallback;
        const stored = await chrome.storage.local.get('toolInspectorState');
        const prev =
          stored?.toolInspectorState && typeof stored.toolInspectorState === 'object'
            ? stored.toolInspectorState
            : {};
        const nextState = {
          ...prev,
          lastElement: {
            fontFamily: cleanStr(raw.fontFamily, 'sans-serif'),
            fontWeight: cleanStr(raw.fontWeight, '400'),
            fontSize: cleanStr(raw.fontSize, '16px'),
            lineHeight: cleanStr(raw.lineHeight, 'normal'),
            padding: cleanStr(raw.padding, '0px'),
            textColorHex: /^#[0-9a-f]{6}$/i.test(String(raw.textColorHex || ''))
              ? String(raw.textColorHex).toUpperCase()
              : '#4F8CFF',
            contrastLabel: cleanStr(raw.contrastLabel, '--'),
            cssText: String(raw.cssText || '').trim().slice(0, 600)
          }
        };
        await chrome.storage.local.set({ toolInspectorState: nextState });
        sendResponse({ ok: true });
        return;
      }

      if (
        message.type === 'GET_TAB_CLEANER_SUMMARY' ||
        message.type === 'CLOSE_DUPLICATE_TABS' ||
        message.type === 'FREEZE_IDLE_TABS'
      ) {
        if (!isTrustedExtensionPage(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized.' });
          return;
        }
        const queryOpts =
          typeof message.windowId === 'number'
            ? { windowId: message.windowId }
            : { currentWindow: true };
        const [tabs, volumesMap] = await Promise.all([
          chrome.tabs.query(queryOpts),
          getTabVolumesMap(),
          ensureDebugFrozenTabsLoaded()
        ]);
        const capturedIds = new Set(Object.keys(volumesMap).map(Number));
        for (const id of debugFrozenTabs) {
          capturedIds.add(id);
        }
        const summary = analyzeWindowTabs(tabs, { capturedTabIds: capturedIds });

        if (message.type === 'CLOSE_DUPLICATE_TABS' && summary.duplicateTabIds.length > 0) {
          await chrome.tabs.remove(summary.duplicateTabIds).catch(() => {});
          const refreshed = await chrome.tabs.query(queryOpts);
          const refreshedIds = new Set(refreshed.map((t) => t.id));
          sendResponse({
            ok: true,
            closedCount: summary.duplicateTabIds.filter((id) => !refreshedIds.has(id)).length,
            summary: analyzeWindowTabs(refreshed, { capturedTabIds: capturedIds })
          });
          return;
        }

        if (message.type === 'FREEZE_IDLE_TABS' && summary.idleTabIds.length > 0) {
          const idleSet = new Set(summary.idleTabIds);
          const idleTabs = tabs.filter((t) => idleSet.has(t.id));
          await Promise.allSettled(
            idleTabs.map(async (tab) => {
              await markTabUnloaded(tab);
              await chrome.tabs.discard(tab.id);
            })
          );
          const refreshed = await chrome.tabs.query(queryOpts);
          sendResponse({
            ok: true,
            frozenCount: refreshed.filter((t) => idleSet.has(t.id) && t.discarded).length,
            summary: analyzeWindowTabs(refreshed, { capturedTabIds: capturedIds })
          });
          return;
        }

        sendResponse({ ok: true, summary });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown message type.' });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();

  return true;
});

chrome.webNavigation.onCommitted.addListener(async (details) => {
  if (details.frameId !== 0 || !isValidHttpUrl(details.url)) return;
  let nextOrigin = '';
  let nextHost = '';
  try {
    const parsed = new URL(details.url);
    nextOrigin = parsed.origin;
    nextHost = parsed.hostname.toLowerCase();
  } catch {
    return;
  }

  const prevOrigin = tabLastOrigin.get(details.tabId);
  tabLastOrigin.set(details.tabId, nextOrigin);
  if (!prevOrigin || prevOrigin === nextOrigin) return;

  const userInitiated = ['typed', 'auto_bookmark', 'generated', 'keyword', 'link', 'form_submit'];
  const isClientRedirect = details.transitionQualifiers?.includes('client_redirect');
  if (userInitiated.includes(details.transitionType) && !isClientRedirect) return;

  const state = await getCachedState();
  if (!state.protection.reverseTabnabGuard) return;
  const allowlist = state.protection.protectionAllowlist || [];
  const isAllowed = allowlist.some((d) => nextHost === d || nextHost.endsWith(`.${d}`));
  if (isAllowed) return;

  if (cachedBingRunning !== false && (await ensureBingRunningCached())) {
    const tracked = await getBingAutomationTabs();
    if (isBingOwnerTabInMap(tracked, details.tabId)) {
      if (isBingRewardsUrl(details.url)) {
        return;
      }
      await removeTrackedBingTab(details.tabId);
    } else if (tracked.childTabIds.includes(details.tabId)) {
      return;
    }
  }

  const tab = await chrome.tabs.get(details.tabId).catch(() => null);
  if (!tab || tab.active) return;

  pendingBgRedirectAlerts.set(details.tabId, { fromOrigin: prevOrigin, toOrigin: nextOrigin });
});

chrome.webNavigation.onCompleted.addListener((details) => {
  if (details.frameId !== 0) return;
  const alert = pendingBgRedirectAlerts.get(details.tabId);
  if (!alert) return;
  chrome.tabs.get(details.tabId).then((tab) => {
    if (!tab?.active) return;
    pendingBgRedirectAlerts.delete(details.tabId);
    chrome.tabs.sendMessage(details.tabId, {
      type: 'BG_TAB_REDIRECT_ALERT',
      fromOrigin: alert.fromOrigin,
      toOrigin: alert.toOrigin
    }).catch(() => {});
  }).catch(() => {});
});
