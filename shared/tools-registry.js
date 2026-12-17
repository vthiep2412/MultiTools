/**
 * Shared tool definitions, state normalization, storage access, and theme sync.
 */

export const APP_META = {
  name: 'MultiTools',
  author: 'vthiep2412',
  authorUrl: 'https://github.com/vthiep2412',
  license: 'Apache-2.0',
  repoUrl: 'https://github.com/vthiep2412/MultiTools'
};

export function getExtensionVersion() {
  try {
    return chrome?.runtime?.getManifest?.()?.version || '';
  } catch {
    return '';
  }
}

export async function fetchManifestVersion() {
  const syncVersion = getExtensionVersion();
  if (syncVersion) return syncVersion;
  try {
    const manifestUrl = chrome?.runtime?.getURL?.('manifest.json') || '../manifest.json';
    const res = await fetch(manifestUrl);
    if (!res.ok) return '';
    const manifest = await res.json();
    return typeof manifest?.version === 'string' ? manifest.version.trim() : '';
  } catch {
    return '';
  }
}

export const TOOLS = [
  {
    id: 'sound-control',
    name: 'Sound Control',
    description: 'Adjust tab volume from 0% to 200% with mono and solo controls.',
    hiddenInPopup: false
  },
  {
    id: 'bing-automate',
    name: 'Bing Automate',
    description: 'Run automated Bing searches and Rewards daily activities.',
    hiddenInPopup: false
  },
  {
    id: 'qr-share',
    name: 'QR Share',
    description: 'Generate a scannable QR code and copy or save PNG for any URL.',
    hiddenInPopup: false
  },
  {
    id: 'color-picker',
    name: 'Color Picker',
    description: 'Pick pixel colors from any page and copy formatted swatches.',
    hiddenInPopup: false
  },
  {
    id: 'font-inspector',
    name: 'Font Inspector',
    description: 'Inspect typography, spacing, and contrast on any page element.',
    hiddenInPopup: false
  },
  {
    id: 'tab-cleaner',
    name: 'Tab Cleaner',
    description: 'Close duplicate tabs and unload idle tabs in the current window.',
    hiddenInPopup: false
  },
  {
    id: 'dummy-tool',
    name: 'Dummy Tool',
    description: 'This tool will not be shown in the popup.',
    hiddenInPopup: true
  }
];

export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((tool) => [tool.id, tool]));

export const FINGERPRINT_MODES = ['off', 'standard', 'strict', 'custom'];

export const FINGERPRINT_OPTION_META = [
  {
    key: 'navigatorClamp',
    label: 'Hardware & Battery Blending',
    description: 'Standardize reported CPU cores, touch support, network hint, and battery status.',
    risk: 'safe',
    flagFile: 'content/fp-flags/navigator.js'
  },
  {
    key: 'mediaDevicesMask',
    label: 'Media Device Count Masking',
    description: 'Hide real microphone, speaker, and camera counts until permission is granted.',
    risk: 'safe',
    flagFile: 'content/fp-flags/media-devices.js'
  },
  {
    key: 'webrtcIpGuard',
    label: 'WebRTC Local Candidate Guard',
    description: 'Block local network IP leaks through WebRTC connections.',
    risk: 'safe',
    flagFile: 'content/fp-flags/webrtc.js'
  },
  {
    key: 'screenNormalize',
    label: 'Screen Depth & Chrome Alignment',
    description: 'Standardize reported screen depth and taskbar dimensions.',
    risk: 'safe',
    flagFile: 'content/fp-flags/screen.js'
  },
  {
    key: 'webglNormalize',
    label: 'WebGL GPU Profile Blending',
    description: 'Mask GPU hardware details with a common desktop profile.',
    risk: 'moderate',
    flagFile: 'content/fp-flags/webgl.js'
  },
  {
    key: 'canvasFarble',
    label: 'Session-Consistent Canvas Farbling',
    description: 'Add slight per-session noise to canvas outputs to prevent tracking.',
    risk: 'moderate',
    flagFile: 'content/fp-flags/canvas.js'
  },
  {
    key: 'audioFarble',
    label: 'Session-Consistent Audio Farbling',
    description: 'Add slight inaudible per-session noise to audio outputs to prevent tracking.',
    risk: 'moderate',
    flagFile: 'content/fp-flags/audio.js'
  },
  {
    key: 'screenResolutionClamp',
    label: 'Screen Resolution Bucketing',
    description: 'Set reported screen resolution to a common desktop size. May affect fullscreen layouts.',
    risk: 'risky',
    flagFile: 'content/fp-flags/screen-res.js'
  },
  {
    key: 'fontRestrict',
    label: 'Local Font Probing Restriction',
    description: 'Limit font probing to standard system and page fonts. May affect custom font detection.',
    risk: 'risky',
    flagFile: 'content/fp-flags/fonts.js'
  }
];

export const FINGERPRINT_PRESETS = {
  off: {
    navigatorClamp: false,
    mediaDevicesMask: false,
    webrtcIpGuard: false,
    screenNormalize: false,
    webglNormalize: false,
    canvasFarble: false,
    audioFarble: false,
    screenResolutionClamp: false,
    fontRestrict: false
  },
  standard: {
    navigatorClamp: true,
    mediaDevicesMask: true,
    webrtcIpGuard: true,
    screenNormalize: true,
    webglNormalize: true,
    canvasFarble: true,
    audioFarble: true,
    screenResolutionClamp: false,
    fontRestrict: false
  },
  strict: {
    navigatorClamp: true,
    mediaDevicesMask: true,
    webrtcIpGuard: true,
    screenNormalize: true,
    webglNormalize: true,
    canvasFarble: true,
    audioFarble: true,
    screenResolutionClamp: true,
    fontRestrict: true
  }
};

export function resolveFingerprintOptions(protection = {}) {
  const mode = FINGERPRINT_MODES.includes(protection.fingerprintMode)
    ? protection.fingerprintMode
    : 'standard';

  if (mode !== 'custom') {
    return { ...FINGERPRINT_PRESETS[mode] };
  }

  const rawOpts =
    protection.fingerprintOptions && typeof protection.fingerprintOptions === 'object'
      ? protection.fingerprintOptions
      : {};
  const resolved = {};
  for (const meta of FINGERPRINT_OPTION_META) {
    resolved[meta.key] =
      rawOpts[meta.key] === undefined
        ? FINGERPRINT_PRESETS.standard[meta.key]
        : Boolean(rawOpts[meta.key]);
  }
  return resolved;
}

/**
 * Normalizes a user-supplied domain or URL into an ASCII lowercase hostname without port.
 */
export function normalizeDomainEntry(raw) {
  let text = String(raw || '').trim().toLowerCase();
  if (!text) return '';
  text = text.replace(/^\*\./, '');
  if (!/^[a-z]+:\/\//i.test(text)) {
    text = `https://${text}`;
  }
  try {
    const parsed = new URL(text);
    const host = parsed.hostname.replace(/\.+$/, '');
    if (!host || host.includes('*') || host.includes(' ')) return '';
    return host;
  } catch {
    return '';
  }
}

function normalizeDomainList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const host = normalizeDomainEntry(item);
    if (host && !seen.has(host)) {
      seen.add(host);
      result.push(host);
    }
  }
  return result;
}

function normalizeFormTargets(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const parts = item.split('->');
    if (parts.length !== 2) continue;
    const source = normalizeDomainEntry(parts[0]);
    const target = normalizeDomainEntry(parts[1]);
    if (!source || !target) continue;
    const key = `${source}->${target}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  return result;
}

export const DEFAULT_STATE = {
  enabledTools: [],
  availableTools: TOOLS.map((tool) => tool.id),
  popupColumns: {},
  qol: {
    spotifyUnlocker: false,
    chessigmaUnlocker: false,
    infHumanMove: false,
    mobbinUnlocker: false,
    tabDebugFreezeMenu: false,
    tabFreezeMenu: false,
    blockCtrlSSave: false,
    blockCtrlDFavorite: false,
    blockMouseSideNav: false,
    autoBypassBlocked: false,
    forceAllowCopy: false,
    saveImageAsPng: false,
    youtubeShortControl: false,
    youtubeVideoControl: false
  },
  automation: {
    bing: {
      enabled: false,
      scheduleEnabled: false,
      scheduleTime: '09:00',
      maxSearches: 32,
      timeoutMin: 12,
      timeoutMax: 25,
      openRandomLink: true,
      humanScroll: true,
      humanTyping: true,
      autoBingEarnPage: true,
      autoCloseWhenDone: true,
      openPointBreakdown: false,
      randomRestEnabled: false,
      restMinutesMin: 5,
      restMinutesMax: 10,
      restCountMin: 1,
      restCountMax: 2,
      restClickLinks: true
    }
  },
  protection: {
    unicodeDomainWarning: true,
    fingerprintMode: 'standard',
    fingerprintOptions: { ...FINGERPRINT_PRESETS.standard },
    clipboardCopyGuard: false,
    crossOriginFormGuard: true,
    secretPasteGuard: false,
    fullscreenLoginGuard: false,
    clickfixGuard: true,
    oauthScopeGuard: true,
    blobDataCredentialGuard: true,
    linkSwapGuard: false,
    postMessageGuardMode: 'off',
    reverseTabnabGuard: true,
    extraAntiTracking: 'off',
    extraAntiTrackingSites: [],
    protectionAllowlist: [],
    allowedFormTargets: []
  },
  showExperimental: false,
  devMode: false,
  theme: 'dark',
  primaryColor: ''
};

export const SETTINGS_EXPORT_SCHEMA_VERSION = 1;

/**
 * Keys in chrome.storage.local reserved for runtime/install state rather than user settings.
 */
export const NON_SETTINGS_STORAGE_KEYS = new Set([
  'bingAutomationRuntime',
  'bingAutomationMeta',
  'toolInspectorState',
  'extensionVersion',
  'previousExtensionVersion',
  'updateCheckState',
  'notifiedUpdateVersion'
]);

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneJsonSafe(value) {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && typeof item !== 'function' && typeof item !== 'symbol')
      .map((item) => cloneJsonSafe(item));
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (UNSAFE_OBJECT_KEYS.has(key)) continue;
      if (val === undefined || typeof val === 'function' || typeof val === 'symbol') continue;
      out[key] = cloneJsonSafe(val);
    }
    return out;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  return value;
}

function deepMergePlainObjects(base, patch) {
  const result = isPlainObject(base) ? cloneJsonSafe(base) : {};
  if (!isPlainObject(patch)) return result;
  for (const [key, val] of Object.entries(patch)) {
    if (UNSAFE_OBJECT_KEYS.has(key) || val === undefined) continue;
    if (isPlainObject(val) && isPlainObject(result[key])) {
      result[key] = deepMergePlainObjects(result[key], val);
    } else {
      result[key] = cloneJsonSafe(val);
    }
  }
  return result;
}

/**
 * Ensures stored state has valid tool lists, QOL booleans, and theme value,
 * while preserving unknown/future settings keys for forward compatibility.
 */
export function normalizeState(raw = {}) {
  const safeRaw = {};
  if (isPlainObject(raw)) {
    for (const [key, val] of Object.entries(raw)) {
      if (UNSAFE_OBJECT_KEYS.has(key) || NON_SETTINGS_STORAGE_KEYS.has(key) || val === undefined) {
        continue;
      }
      safeRaw[key] = cloneJsonSafe(val);
    }
  }

  const validIds = new Set(TOOLS.map((t) => t.id));
  const seen = new Set();
  const expandLegacyToolIds = (list) => {
    const out = [];
    for (const id of list) {
      if (id === 'color-font-inspector') {
        out.push('color-picker', 'font-inspector');
      } else {
        out.push(id);
      }
    }
    return out;
  };

  const enabledTools = [];
  if (Array.isArray(safeRaw.enabledTools)) {
    for (const id of expandLegacyToolIds(safeRaw.enabledTools)) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        enabledTools.push(id);
      }
    }
  }

  const availableTools = [];
  if (Array.isArray(safeRaw.availableTools)) {
    for (const id of expandLegacyToolIds(safeRaw.availableTools)) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        availableTools.push(id);
      }
    }
  }

  for (const tool of TOOLS) {
    if (!seen.has(tool.id)) {
      seen.add(tool.id);
      availableTools.push(tool.id);
    }
  }

  const enabledSet = new Set(enabledTools);
  const popupColumns = {};
  if (isPlainObject(safeRaw.popupColumns)) {
    for (const [id, col] of Object.entries(safeRaw.popupColumns)) {
      if (id === 'color-font-inspector' && col === 2) {
        for (const splitId of ['color-picker', 'font-inspector']) {
          if (enabledSet.has(splitId) && safeRaw.popupColumns[splitId] === undefined) {
            popupColumns[splitId] = 2;
          }
        }
        continue;
      }
      if (enabledSet.has(id) && col === 2) {
        popupColumns[id] = 2;
      }
    }
  }

  const rawQol = isPlainObject(safeRaw.qol) ? safeRaw.qol : {};
  const rawAutomation = isPlainObject(safeRaw.automation) ? safeRaw.automation : {};
  const rawBing = isPlainObject(rawAutomation.bing) ? rawAutomation.bing : {};
  const rawProtection = isPlainObject(safeRaw.protection) ? safeRaw.protection : {};
  const theme = safeRaw.theme === 'light' || safeRaw.theme === 'system' ? safeRaw.theme : 'dark';
  const primaryColor = normalizeHexColor(safeRaw.primaryColor);

  const clampInt = (val, min, max, fallback) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  const maxSearches = clampInt(rawBing.maxSearches, 3, 50, 32);
  let timeoutMin = clampInt(rawBing.timeoutMin, 1, 60, 12);
  let timeoutMax = clampInt(rawBing.timeoutMax, 1, 60, 25);
  if (timeoutMin > timeoutMax) {
    [timeoutMin, timeoutMax] = [timeoutMax, timeoutMin];
  }
  let restMinutesMin = clampInt(rawBing.restMinutesMin, 1, 15, 5);
  let restMinutesMax = clampInt(rawBing.restMinutesMax, 1, 15, 10);
  if (restMinutesMin > restMinutesMax) {
    [restMinutesMin, restMinutesMax] = [restMinutesMax, restMinutesMin];
  }
  let restCountMin = clampInt(rawBing.restCountMin, 1, 4, 1);
  let restCountMax = clampInt(rawBing.restCountMax, 1, 4, 2);
  if (restCountMin > restCountMax) {
    [restCountMin, restCountMax] = [restCountMax, restCountMin];
  }
  const scheduleTime =
    typeof rawBing.scheduleTime === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(rawBing.scheduleTime)
      ? rawBing.scheduleTime
      : '09:00';

  const fingerprintMode = FINGERPRINT_MODES.includes(rawProtection.fingerprintMode)
    ? rawProtection.fingerprintMode
    : 'standard';

  const rawFpOpts = isPlainObject(rawProtection.fingerprintOptions)
    ? rawProtection.fingerprintOptions
    : {};
  const fingerprintOptions = deepMergePlainObjects(FINGERPRINT_PRESETS.standard, rawFpOpts);
  for (const meta of FINGERPRINT_OPTION_META) {
    fingerprintOptions[meta.key] =
      rawFpOpts[meta.key] === undefined
        ? FINGERPRINT_PRESETS.standard[meta.key]
        : Boolean(rawFpOpts[meta.key]);
  }

  const qol = deepMergePlainObjects(DEFAULT_STATE.qol, rawQol);
  for (const [key, defaultVal] of Object.entries(DEFAULT_STATE.qol)) {
    if (typeof defaultVal === 'boolean') {
      qol[key] = rawQol[key] === undefined ? defaultVal : Boolean(rawQol[key]);
    }
  }

  const automation = deepMergePlainObjects(DEFAULT_STATE.automation, rawAutomation);
  automation.bing = deepMergePlainObjects(DEFAULT_STATE.automation.bing, rawBing);
  Object.assign(automation.bing, {
    enabled: Boolean(rawBing.enabled),
    scheduleEnabled: Boolean(rawBing.scheduleEnabled),
    scheduleTime,
    maxSearches,
    timeoutMin,
    timeoutMax,
    openRandomLink:
      rawBing.openRandomLink === undefined ? true : Boolean(rawBing.openRandomLink),
    humanScroll:
      rawBing.humanScroll === undefined ? true : Boolean(rawBing.humanScroll),
    humanTyping:
      rawBing.humanTyping === undefined ? true : Boolean(rawBing.humanTyping),
    autoBingEarnPage:
      rawBing.autoBingEarnPage === undefined ? true : Boolean(rawBing.autoBingEarnPage),
    autoCloseWhenDone:
      rawBing.autoCloseWhenDone === undefined ? true : Boolean(rawBing.autoCloseWhenDone),
    openPointBreakdown: Boolean(rawBing.openPointBreakdown),
    randomRestEnabled: Boolean(rawBing.randomRestEnabled),
    restMinutesMin,
    restMinutesMax,
    restCountMin,
    restCountMax,
    restClickLinks:
      rawBing.restClickLinks === undefined ? true : Boolean(rawBing.restClickLinks)
  });

  const protection = deepMergePlainObjects(DEFAULT_STATE.protection, rawProtection);
  Object.assign(protection, {
    unicodeDomainWarning:
      rawProtection.unicodeDomainWarning === undefined
        ? true
        : Boolean(rawProtection.unicodeDomainWarning),
    fingerprintMode,
    fingerprintOptions,
    clipboardCopyGuard: Boolean(rawProtection.clipboardCopyGuard),
    crossOriginFormGuard:
      rawProtection.crossOriginFormGuard === undefined
        ? true
        : Boolean(rawProtection.crossOriginFormGuard),
    secretPasteGuard: Boolean(rawProtection.secretPasteGuard),
    fullscreenLoginGuard: Boolean(rawProtection.fullscreenLoginGuard),
    clickfixGuard:
      rawProtection.clickfixGuard === undefined
        ? true
        : Boolean(rawProtection.clickfixGuard),
    oauthScopeGuard:
      rawProtection.oauthScopeGuard === undefined
        ? true
        : Boolean(rawProtection.oauthScopeGuard),
    blobDataCredentialGuard:
      rawProtection.blobDataCredentialGuard === undefined
        ? true
        : Boolean(rawProtection.blobDataCredentialGuard),
    linkSwapGuard: Boolean(rawProtection.linkSwapGuard),
    postMessageGuardMode:
      rawProtection.postMessageGuardMode === 'silent' ||
      rawProtection.postMessageGuardMode === 'modal'
        ? rawProtection.postMessageGuardMode
        : 'off',
    reverseTabnabGuard:
      rawProtection.reverseTabnabGuard === undefined
        ? true
        : Boolean(rawProtection.reverseTabnabGuard),
    extraAntiTracking:
      rawProtection.extraAntiTracking === 'on' ||
      rawProtection.extraAntiTracking === 'all' ||
      rawProtection.extraAntiTracking === 'off'
        ? rawProtection.extraAntiTracking
        : rawProtection.extraAntiTracking === true
          ? 'on'
          : 'off',
    extraAntiTrackingSites: normalizeDomainList(rawProtection.extraAntiTrackingSites),
    protectionAllowlist: normalizeDomainList(rawProtection.protectionAllowlist),
    allowedFormTargets: normalizeFormTargets(rawProtection.allowedFormTargets)
  });

  const baseState = deepMergePlainObjects(DEFAULT_STATE, safeRaw);
  return {
    ...baseState,
    enabledTools,
    availableTools,
    popupColumns,
    qol,
    automation,
    protection,
    showExperimental: Boolean(safeRaw.showExperimental),
    devMode: Boolean(safeRaw.devMode),
    theme,
    primaryColor
  };
}

export async function getState() {
  const raw = await chrome.storage.local.get(null);
  return normalizeState(raw);
}

export async function saveState(partial) {
  const current = await getState();
  const nextRaw = deepMergePlainObjects(current, partial);
  if (isPlainObject(partial?.popupColumns)) {
    nextRaw.popupColumns = cloneJsonSafe(partial.popupColumns);
  }
  const merged = normalizeState(nextRaw);
  await chrome.storage.local.set(merged);
  return merged;
}

export async function exportSettingsPayload() {
  const settings = await getState();
  return {
    app: APP_META.name,
    schemaVersion: SETTINGS_EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    extensionVersion: getExtensionVersion(),
    settings
  };
}

export function parseAndValidateSettingsImport(payload) {
  if (!isPlainObject(payload)) {
    throw new Error('Settings file must contain a JSON object.');
  }
  if (
    payload.app !== undefined &&
    (typeof payload.app !== 'string' ||
      payload.app.toLowerCase() !== APP_META.name.toLowerCase())
  ) {
    throw new Error('This file is not a MultiTools settings backup.');
  }
  if (!isPlainObject(payload.settings)) {
    throw new Error('Invalid settings backup: missing settings data.');
  }
  if (
    payload.schemaVersion !== undefined &&
    (typeof payload.schemaVersion !== 'number' ||
      !Number.isFinite(payload.schemaVersion) ||
      payload.schemaVersion < 1)
  ) {
    throw new Error('Invalid settings backup: unsupported schema version.');
  }
  return normalizeState(payload.settings);
}

export async function importSettingsPayload(payload) {
  const nextState = parseAndValidateSettingsImport(payload);
  const existing = await chrome.storage.local.get(null);
  const nextKeys = new Set(Object.keys(nextState));
  const keysToRemove = Object.keys(existing).filter(
    (key) => !NON_SETTINGS_STORAGE_KEYS.has(key) && !nextKeys.has(key)
  );
  if (keysToRemove.length > 0) {
    await chrome.storage.local.remove(keysToRemove);
  }
  await chrome.storage.local.set(nextState);
  return nextState;
}

const SUN_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
const MOON_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
const SYSTEM_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>`;

const THEME_MODES = ['dark', 'light', 'system'];
const THEME_META = {
  dark: { icon: MOON_ICON, label: 'Dark', nextLabel: 'Light' },
  light: { icon: SUN_ICON, label: 'Light', nextLabel: 'System' },
  system: { icon: SYSTEM_ICON, label: 'System', nextLabel: 'Dark' }
};

export const DEFAULT_PRIMARY_COLORS = {
  dark: '#4f8cff',
  light: '#2d6df6'
};

export function normalizeHexColor(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw.trim().toLowerCase();
  if (!text) return '';
  if (text.startsWith('#')) text = text.slice(1);
  if (/^[0-9a-f]{3}$/.test(text)) {
    text = text
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-f]{6}$/.test(text)) return '';
  return `#${text}`;
}

function parseHexRgb(hex) {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16)
  };
}

function mixRgb(base, target, weight) {
  const clampByte = (n) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clampByte(base.r + (target.r - base.r) * weight);
  const g = clampByte(base.g + (target.g - base.g) * weight);
  const b = clampByte(base.b + (target.b - base.b) * weight);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function getRelativeLuminance({ r, g, b }) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function deriveAccentTokens(primaryColor, resolvedTheme = 'dark') {
  const accent = normalizeHexColor(primaryColor);
  if (!accent) return null;
  const rgb = parseHexRgb(accent);
  const luminance = getRelativeLuminance(rgb);
  const isLightTheme = resolvedTheme === 'light';
  const hover = isLightTheme
    ? luminance < 0.08
      ? mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.2)
      : mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.16)
    : luminance > 0.85
      ? mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.14)
      : mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.18);

  return {
    accent,
    hover,
    rgb: `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    soft: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isLightTheme ? '0.13' : '0.16'})`,
    border: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isLightTheme ? '0.32' : '0.36'})`,
    contrast: luminance > 0.36 ? '#111318' : '#ffffff'
  };
}

export function applyPrimaryColor(primaryColor, resolvedTheme = 'dark') {
  const normalized = normalizeHexColor(primaryColor);
  if (typeof document === 'undefined') return normalized;
  const rootStyle = document.documentElement.style;
  const tokens = deriveAccentTokens(normalized, resolvedTheme);
  if (!tokens) {
    rootStyle.removeProperty('--accent');
    rootStyle.removeProperty('--accent-hover');
    rootStyle.removeProperty('--accent-soft');
    rootStyle.removeProperty('--accent-border');
    rootStyle.removeProperty('--accent-rgb');
    rootStyle.removeProperty('--accent-contrast');
    return '';
  }
  rootStyle.setProperty('--accent', tokens.accent);
  rootStyle.setProperty('--accent-hover', tokens.hover);
  rootStyle.setProperty('--accent-soft', tokens.soft);
  rootStyle.setProperty('--accent-border', tokens.border);
  rootStyle.setProperty('--accent-rgb', tokens.rgb);
  rootStyle.setProperty('--accent-contrast', tokens.contrast);
  return tokens.accent;
}

export function resolveTheme(theme) {
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme === 'light' ? 'light' : 'dark';
}

export function applyTheme(theme, primaryColor) {
  const mode = THEME_MODES.includes(theme) ? theme : 'dark';
  const resolved = resolveTheme(mode);
  document.documentElement.dataset.theme = resolved;
  if (primaryColor !== undefined) {
    applyPrimaryColor(primaryColor, resolved);
  }
  return mode;
}

export function setThemeToggleContent(button, theme, showLabel = false) {
  if (!button) return;
  const mode = THEME_MODES.includes(theme) ? theme : 'dark';
  const meta = THEME_META[mode];
  button.innerHTML = showLabel ? `${meta.icon}<span>${meta.label}</span>` : meta.icon;
  button.title = `Theme: ${meta.label} (click for ${meta.nextLabel})`;
  button.setAttribute('aria-label', button.title);
}

/**
 * Initializes and syncs dark/light/system theme and primary color across pages.
 */
export async function initThemeController(toggleButton, onUpdate) {
  const stored = await chrome.storage.local.get(['theme', 'primaryColor']);
  const rawTheme = THEME_MODES.includes(stored?.theme) ? stored.theme : DEFAULT_STATE.theme;
  let currentPrimaryColor = normalizeHexColor(stored?.primaryColor);
  let currentTheme = applyTheme(rawTheme, currentPrimaryColor);
  if (onUpdate) onUpdate(currentTheme, currentPrimaryColor);

  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  mediaQuery.addEventListener('change', () => {
    if (currentTheme === 'system') {
      applyTheme('system', currentPrimaryColor);
      if (onUpdate) onUpdate('system', currentPrimaryColor);
    }
  });

  if (toggleButton) {
    toggleButton.addEventListener('click', async () => {
      const nextIndex = (THEME_MODES.indexOf(currentTheme) + 1) % THEME_MODES.length;
      const nextTheme = THEME_MODES[nextIndex];
      currentTheme = applyTheme(nextTheme, currentPrimaryColor);
      if (onUpdate) onUpdate(currentTheme, currentPrimaryColor);
      await saveState({ theme: nextTheme });
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || (!changes.theme && !changes.primaryColor)) return;
    if (changes.theme) {
      currentTheme = changes.theme.newValue;
    }
    if (changes.primaryColor) {
      currentPrimaryColor = normalizeHexColor(changes.primaryColor.newValue);
    }
    currentTheme = applyTheme(currentTheme, currentPrimaryColor);
    if (onUpdate) onUpdate(currentTheme, currentPrimaryColor);
  });
}

/**
 * Syncs the CSS fill percentage variable for custom single-thumb range sliders.
 */
export function syncRangeFill(slider) {
  if (!slider) return;
  const min = Number(slider.min || 0);
  const max = Number(slider.max || 100);
  const val = Number(slider.value || 0);
  const pct = max > min ? Math.min(100, Math.max(0, ((val - min) / (max - min)) * 100)) : 0;
  slider.style.setProperty('--range-pct', `${pct}%`);
}
