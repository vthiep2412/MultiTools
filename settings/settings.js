import { initAboutEasterEgg } from './about-easter-egg.js';
import {
  APP_META,
  FINGERPRINT_OPTION_META,
  FINGERPRINT_PRESETS,
  TOOL_BY_ID,
  applyTheme,
  exportSettingsPayload,
  getExtensionVersion,
  getState,
  importSettingsPayload,
  initThemeController,
  normalizeDomainEntry,
  parseAndValidateSettingsImport,
  resolveFingerprintOptions,
  saveState,
  setThemeToggleContent,
  syncRangeFill
} from '../shared/tools-registry.js';

const navButtons = Array.from(document.querySelectorAll('.nav-item'));
const tabPanels = {
  arrange: document.getElementById('tab-arrange'),
  qol: document.getElementById('tab-qol'),
  automation: document.getElementById('tab-automation'),
  protection: document.getElementById('tab-protection'),
  about: document.getElementById('tab-about')
};

const themeToggleBtn = document.getElementById('themeToggleBtn');
const enabledListEl = document.getElementById('enabledList');
const availableListEl = document.getElementById('availableList');
const enabledCountEl = document.getElementById('enabledCount');
const availableCountEl = document.getElementById('availableCount');

const spotifyToggle = document.getElementById('spotifyUnlockerToggle');
const tabDebugFreezeToggle = document.getElementById('tabDebugFreezeToggle');
const tabFreezeToggle = document.getElementById('tabFreezeToggle');
const blockCtrlSSaveToggle = document.getElementById('blockCtrlSSaveToggle');
const blockCtrlDFavoriteToggle = document.getElementById('blockCtrlDFavoriteToggle');
const blockMouseSideNavToggle = document.getElementById('blockMouseSideNavToggle');
const autoBypassBlockedToggle = document.getElementById('autoBypassBlockedToggle');
const youtubeShortControlToggle = document.getElementById('youtubeShortControlToggle');
const youtubeVideoControlToggle = document.getElementById('youtubeVideoControlToggle');
const tabDebugFreezeNotice = document.getElementById('tabDebugFreezeNotice');
const tabFreezeNotice = document.getElementById('tabFreezeNotice');
const unicodeWarningToggle = document.getElementById('unicodeWarningToggle');
const clipboardGuardToggle = document.getElementById('clipboardGuardToggle');
const crossOriginFormToggle = document.getElementById('crossOriginFormToggle');
const secretPasteToggle = document.getElementById('secretPasteToggle');
const fullscreenLoginToggle = document.getElementById('fullscreenLoginToggle');
const clickfixGuardToggle = document.getElementById('clickfixGuardToggle');
const oauthScopeToggle = document.getElementById('oauthScopeToggle');
const blobDataCredToggle = document.getElementById('blobDataCredToggle');
const linkSwapGuardToggle = document.getElementById('linkSwapGuardToggle');
const postMessageModeSelect = document.getElementById('postMessageModeSelect');
const reverseTabnabToggle = document.getElementById('reverseTabnabToggle');
const protectionNotice = document.getElementById('protectionNotice');

const fpModeButtons = Array.from(document.querySelectorAll('[data-fp-mode]'));
const fpModeBanner = document.getElementById('fpModeBanner');
const fpCustomPanel = document.getElementById('fpCustomPanel');
const fpResetBtn = document.getElementById('fpResetBtn');
const fpOptionsListEl = document.getElementById('fpOptionsList');

const extraAtButtons = Array.from(document.querySelectorAll('[data-extra-at]'));
const extraAtCountEl = document.getElementById('extraAntiTrackingCount');
const extraAtBox = document.getElementById('extraAntiTrackingBox');
const extraAtInput = document.getElementById('extraAntiTrackingInput');
const addExtraAtBtn = document.getElementById('addExtraAntiTrackingBtn');
const extraAtNotice = document.getElementById('extraAntiTrackingNotice');
const extraAtChipsEl = document.getElementById('extraAntiTrackingChips');

const allowlistCountEl = document.getElementById('allowlistCount');
const allowlistInput = document.getElementById('allowlistInput');
const addAllowlistBtn = document.getElementById('addAllowlistBtn');
const allowlistNotice = document.getElementById('allowlistNotice');
const allowlistChipsEl = document.getElementById('allowlistChips');
const formTargetsRow = document.getElementById('formTargetsRow');
const formTargetsCountEl = document.getElementById('formTargetsCount');
const clearFormTargetsBtn = document.getElementById('clearFormTargetsBtn');

const bingAutoEnabledToggle = document.getElementById('bingAutoEnabledToggle');
const bingAutoSettingsGroup = document.getElementById('bingAutoSettingsGroup');
const bingAutoScheduleToggle = document.getElementById('bingAutoScheduleToggle');
const bingAutoScheduleBox = document.getElementById('bingAutoScheduleBox');
const bingAutoScheduleTime = document.getElementById('bingAutoScheduleTime');
const bingMaxSearchesSlider = document.getElementById('bingMaxSearchesSlider');
const bingMaxSearchesValue = document.getElementById('bingMaxSearchesValue');
const bingTimeoutMinSlider = document.getElementById('bingTimeoutMinSlider');
const bingTimeoutMaxSlider = document.getElementById('bingTimeoutMaxSlider');
const bingTimeoutRangeValue = document.getElementById('bingTimeoutRangeValue');
const bingTimeoutRangeFill = document.getElementById('bingTimeoutRangeFill');
const bingOpenRandomLinkToggle = document.getElementById('bingOpenRandomLinkToggle');
const bingAutoEarnPageToggle = document.getElementById('bingAutoEarnPageToggle');
const bingAutoCloseToggle = document.getElementById('bingAutoCloseToggle');
const bingOpenPointBreakdownToggle = document.getElementById('bingOpenPointBreakdownToggle');

const showExperimentalToggle = document.getElementById('showExperimentalToggle');
const exportSettingsBtn = document.getElementById('exportSettingsBtn');
const importSettingsBtn = document.getElementById('importSettingsBtn');
const importSettingsInput = document.getElementById('importSettingsInput');
const backupNotice = document.getElementById('backupNotice');
const experimentalItems = Array.from(document.querySelectorAll('[data-experimental="true"]'));
const aboutAppName = document.getElementById('aboutAppName');
const aboutVersionBadge = document.getElementById('aboutVersionBadge');
const aboutAuthor = document.getElementById('aboutAuthor');
const aboutGithubBtn = document.getElementById('aboutGithubBtn');
const aboutLicenseLabel = document.getElementById('aboutLicenseLabel');
const aboutIconBtn = document.getElementById('aboutIconBtn');

let currentState = null;
let draggedToolId = null;

function switchTab(tabName) {
  for (const btn of navButtons) {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  }
  for (const [key, panel] of Object.entries(tabPanels)) {
    const active = key === tabName;
    panel.hidden = !active;
    panel.classList.toggle('active', active);
  }
}

for (const btn of navButtons) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}

async function updateLists(nextEnabled, nextAvailable) {
  currentState = await saveState({
    enabledTools: nextEnabled,
    availableTools: nextAvailable
  });
  renderArrangeLists();
}

function moveTool(toolId, targetZone, targetIndex = null) {
  if (!currentState) return;
  const enabled = currentState.enabledTools.filter((id) => id !== toolId);
  const available = currentState.availableTools.filter((id) => id !== toolId);

  const dest = targetZone === 'enabled' ? enabled : available;
  const insertAt =
    typeof targetIndex === 'number' && targetIndex >= 0 && targetIndex <= dest.length
      ? targetIndex
      : dest.length;
  dest.splice(insertAt, 0, toolId);

  updateLists(enabled, available);
}

function shiftTool(toolId, zone, delta) {
  if (!currentState) return;
  const list = zone === 'enabled' ? [...currentState.enabledTools] : [...currentState.availableTools];
  const index = list.indexOf(toolId);
  const nextIndex = index + delta;
  if (index === -1 || nextIndex < 0 || nextIndex >= list.length) return;

  [list[index], list[nextIndex]] = [list[nextIndex], list[index]];
  if (zone === 'enabled') {
    updateLists(list, currentState.availableTools);
  } else {
    updateLists(currentState.enabledTools, list);
  }
}

function createToolRow(toolId, zone, index, total) {
  const tool = TOOL_BY_ID[toolId];
  if (!tool) return null;
  const row = document.createElement('div');
  row.className = 'tool-row';
  row.draggable = true;
  row.dataset.toolId = toolId;
  row.dataset.zone = zone;

  const left = document.createElement('div');
  left.className = 'tool-row-left';

  const handle = document.createElement('span');
  handle.className = 'drag-handle';
  handle.textContent = '⋮⋮';
  handle.setAttribute('aria-hidden', 'true');

  const meta = document.createElement('div');
  meta.className = 'tool-meta';

  const name = document.createElement('div');
  name.className = 'tool-name';
  name.textContent = tool.name;

  const desc = document.createElement('div');
  desc.className = 'tool-desc';
  desc.textContent = tool.description;

  meta.append(name, desc);
  left.append(handle, meta);

  const actions = document.createElement('div');
  actions.className = 'tool-row-actions';

  if (zone === 'enabled') {
    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'row-btn';
    upBtn.textContent = '↑';
    upBtn.title = 'Move up';
    upBtn.disabled = index === 0;
    upBtn.addEventListener('click', () => shiftTool(toolId, 'enabled', -1));

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'row-btn';
    downBtn.textContent = '↓';
    downBtn.title = 'Move down';
    downBtn.disabled = index === total - 1;
    downBtn.addEventListener('click', () => shiftTool(toolId, 'enabled', 1));

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'row-btn danger';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => moveTool(toolId, 'available'));

    actions.append(upBtn, downBtn, removeBtn);
  } else {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'row-btn primary';
    addBtn.textContent = 'Add';
    addBtn.addEventListener('click', () => moveTool(toolId, 'enabled'));
    actions.append(addBtn);
  }

  row.append(left, actions);

  row.addEventListener('dragstart', (event) => {
    draggedToolId = toolId;
    row.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', toolId);
  });

  row.addEventListener('dragend', () => {
    draggedToolId = null;
    row.classList.remove('dragging');
    enabledListEl.classList.remove('drag-over');
    availableListEl.classList.remove('drag-over');
  });

  return row;
}

function getDropIndex(zoneEl, clientY) {
  const rows = Array.from(zoneEl.querySelectorAll('.tool-row:not(.dragging)'));
  for (let i = 0; i < rows.length; i += 1) {
    const rect = rows[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      return i;
    }
  }
  return rows.length;
}

function bindDropzone(zoneEl, zoneName) {
  zoneEl.addEventListener('dragover', (event) => {
    if (!draggedToolId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    zoneEl.classList.add('drag-over');
  });

  zoneEl.addEventListener('dragleave', (event) => {
    if (!zoneEl.contains(event.relatedTarget)) {
      zoneEl.classList.remove('drag-over');
    }
  });

  zoneEl.addEventListener('drop', (event) => {
    event.preventDefault();
    zoneEl.classList.remove('drag-over');
    const toolId = draggedToolId || event.dataTransfer.getData('text/plain');
    if (!toolId || !TOOL_BY_ID[toolId]) return;

    const targetIndex = getDropIndex(zoneEl, event.clientY);
    moveTool(toolId, zoneName, targetIndex);
  });
}

function renderZone(zoneEl, toolIds, zoneName, emptyMessage) {
  zoneEl.replaceChildren();
  if (toolIds.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-zone';
    empty.textContent = emptyMessage;
    zoneEl.appendChild(empty);
    return;
  }

  toolIds.forEach((toolId, index) => {
    const row = createToolRow(toolId, zoneName, index, toolIds.length);
    if (row) zoneEl.appendChild(row);
  });
}

function isToolVisibleInArrange(toolId) {
  if (toolId === 'bing-automate') {
    return Boolean(currentState?.automation?.bing?.enabled);
  }
  return true;
}

function renderArrangeLists() {
  if (!currentState) return;
  const visibleEnabled = currentState.enabledTools.filter(isToolVisibleInArrange);
  const visibleAvailable = currentState.availableTools.filter(isToolVisibleInArrange);

  enabledCountEl.textContent = String(visibleEnabled.length);
  availableCountEl.textContent = String(visibleAvailable.length);

  renderZone(
    enabledListEl,
    visibleEnabled,
    'enabled',
    'Drag tools here or click Add below to show them in the popup.'
  );
  renderZone(
    availableListEl,
    visibleAvailable,
    'available',
    'All tools are currently enabled.'
  );
}

function getBannerMeta(protection) {
  const mode = protection.fingerprintMode;
  const resolved = resolveFingerprintOptions(protection);
  const enabledCount = Object.values(resolved).filter(Boolean).length;
  const hasRisky = FINGERPRINT_OPTION_META.some(
    (meta) => meta.risk === 'risky' && resolved[meta.key]
  );

  if (mode === 'off' || enabledCount === 0) {
    return {
      variant: 'danger',
      text: 'Fingerprint protection is turned off. Websites can read your real hardware, GPU, Canvas, and Audio characteristics.'
    };
  }
  if (mode === 'strict' || hasRisky) {
    return {
      variant: 'warning',
      text: 'Warning: High-impact protections (screen bucketing or font restriction) are active. Some editors, games, or verification checks may behave unexpectedly—add affected sites to Trusted Sites.'
    };
  }
  if (mode === 'standard') {
    return {
      variant: 'info',
      text: 'Recommended baseline active. Blends hardware and GPU details while keeping Canvas and Audio consistent per site and session.'
    };
  }
  return {
    variant: 'info',
    text: `Custom profile active (${enabledCount} of ${FINGERPRINT_OPTION_META.length} shields enabled).`
  };
}

function renderFingerprintControls() {
  if (!currentState) return;
  const p = currentState.protection;
  const mode = p.fingerprintMode;

  for (const btn of fpModeButtons) {
    const active = btn.dataset.fpMode === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  }

  const banner = getBannerMeta(p);
  fpModeBanner.className = `mode-banner ${banner.variant}`;
  fpModeBanner.textContent = banner.text;

  const isCustom = mode === 'custom';
  fpCustomPanel.hidden = !isCustom;
  if (!isCustom) return;

  fpOptionsListEl.replaceChildren();
  for (const meta of FINGERPRINT_OPTION_META) {
    const row = document.createElement('label');
    row.className = 'fp-option-row';

    const info = document.createElement('div');
    info.className = 'qol-info';

    const titleRow = document.createElement('div');
    titleRow.className = 'fp-option-title-row';

    const title = document.createElement('span');
    title.className = 'fp-option-title';
    title.textContent = meta.label;

    const badge = document.createElement('span');
    badge.className = `risk-badge ${meta.risk}`;
    badge.textContent = meta.risk;

    titleRow.append(title, badge);

    const desc = document.createElement('div');
    desc.className = 'qol-desc';
    desc.textContent = meta.description;

    info.append(titleRow, desc);

    const switchWrap = document.createElement('span');
    switchWrap.className = 'switch';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Boolean(p.fingerprintOptions[meta.key]);
    input.addEventListener('change', () => {
      saveProtectionAndSync({
        fingerprintMode: 'custom',
        fingerprintOptions: { [meta.key]: input.checked }
      });
    });

    const slider = document.createElement('span');
    slider.className = 'slider';

    switchWrap.append(input, slider);
    row.append(info, switchWrap);
    fpOptionsListEl.appendChild(row);
  }
}

function renderDomainChipList(chipsEl, list, emptyText, onRemove, disabled = false) {
  chipsEl.replaceChildren();
  if (list.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'qol-desc';
    empty.textContent = emptyText;
    chipsEl.appendChild(empty);
    return;
  }

  for (const host of list) {
    const chip = document.createElement('span');
    chip.className = 'domain-chip';

    const label = document.createElement('span');
    label.textContent = host;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'chip-remove';
    removeBtn.textContent = '×';
    removeBtn.title = `Remove ${host}`;
    removeBtn.setAttribute('aria-label', `Remove ${host}`);
    removeBtn.disabled = disabled;
    removeBtn.addEventListener('click', () => onRemove(host));

    chip.append(label, removeBtn);
    chipsEl.appendChild(chip);
  }
}

function renderExtraAntiTracking() {
  if (!currentState) return;
  const mode = currentState.protection.extraAntiTracking || 'off';
  const isSpecific = mode === 'on';
  const sites = currentState.protection.extraAntiTrackingSites || [];

  for (const btn of extraAtButtons) {
    const active = btn.dataset.extraAt === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  }

  extraAtCountEl.textContent = String(sites.length);
  extraAtBox.hidden = !isSpecific && sites.length === 0;
  extraAtBox.classList.toggle('is-disabled', !isSpecific);
  extraAtInput.disabled = !isSpecific;
  addExtraAtBtn.disabled = !isSpecific;

  renderDomainChipList(
    extraAtChipsEl,
    sites,
    'No sites added yet.',
    (host) => {
      const nextSites = sites.filter((item) => item !== host);
      saveProtectionAndSync({ extraAntiTrackingSites: nextSites });
    },
    !isSpecific
  );
}

function renderAllowlist() {
  if (!currentState) return;
  const list = currentState.protection.protectionAllowlist || [];
  allowlistCountEl.textContent = String(list.length);
  renderDomainChipList(
    allowlistChipsEl,
    list,
    'No trusted sites added.',
    (host) => {
      const nextList = list.filter((item) => item !== host);
      saveProtectionAndSync({ protectionAllowlist: nextList });
    }
  );

  const formTargets = currentState.protection.allowedFormTargets || [];
  formTargetsRow.hidden = formTargets.length === 0;
  if (formTargets.length > 0) {
    formTargetsCountEl.textContent = `${formTargets.length} cross-origin form destination${formTargets.length === 1 ? '' : 's'} allowed.`;
  }
}

function renderQolSwitches() {
  if (!currentState) return;
  spotifyToggle.checked = currentState.qol.spotifyUnlocker;
  tabDebugFreezeToggle.checked = currentState.qol.tabDebugFreezeMenu;
  tabFreezeToggle.checked = currentState.qol.tabFreezeMenu;
  blockCtrlSSaveToggle.checked = currentState.qol.blockCtrlSSave;
  blockCtrlDFavoriteToggle.checked = currentState.qol.blockCtrlDFavorite;
  blockMouseSideNavToggle.checked = currentState.qol.blockMouseSideNav;
  autoBypassBlockedToggle.checked = currentState.qol.autoBypassBlocked;
  youtubeShortControlToggle.checked = currentState.qol.youtubeShortControl;
  youtubeVideoControlToggle.checked = currentState.qol.youtubeVideoControl;
  unicodeWarningToggle.checked = currentState.protection.unicodeDomainWarning;
  clipboardGuardToggle.checked = currentState.protection.clipboardCopyGuard;
  crossOriginFormToggle.checked = currentState.protection.crossOriginFormGuard;
  secretPasteToggle.checked = currentState.protection.secretPasteGuard;
  fullscreenLoginToggle.checked = currentState.protection.fullscreenLoginGuard;
  clickfixGuardToggle.checked = currentState.protection.clickfixGuard;
  oauthScopeToggle.checked = currentState.protection.oauthScopeGuard;
  blobDataCredToggle.checked = currentState.protection.blobDataCredentialGuard;
  linkSwapGuardToggle.checked = currentState.protection.linkSwapGuard;
  postMessageModeSelect.value = currentState.protection.postMessageGuardMode;
  reverseTabnabToggle.checked = currentState.protection.reverseTabnabGuard;
  renderFingerprintControls();
  renderExtraAntiTracking();
  renderAllowlist();
  renderExperimentalControls();
}

function renderAboutInfo() {
  const version = getExtensionVersion();
  aboutAppName.textContent = APP_META.name;
  aboutVersionBadge.textContent = `v${version}`;
  aboutAuthor.textContent = APP_META.author;
  aboutAuthor.href = APP_META.authorUrl;
  aboutGithubBtn.href = APP_META.repoUrl;
  aboutLicenseLabel.textContent = `${APP_META.license} License`;
}

function renderExperimentalControls() {
  if (!currentState) return;
  const show = Boolean(currentState.showExperimental);
  showExperimentalToggle.checked = show;
  for (const item of experimentalItems) {
    item.hidden = !show;
  }
}

async function saveProtectionAndSync(protectionPartial, syncScripts = true) {
  protectionNotice.hidden = true;
  try {
    currentState = await saveState({ protection: protectionPartial });
    renderQolSwitches();
    if (syncScripts) {
      const res = await chrome.runtime.sendMessage({ type: 'SYNC_PROTECTION' });
      if (res && res.ok === false) {
        protectionNotice.textContent = res.error || 'Failed to sync protection scripts.';
        protectionNotice.hidden = false;
      }
    }
  } catch {
    protectionNotice.textContent = 'Extension was reloaded. Refresh this Settings page and try again.';
    protectionNotice.hidden = false;
  }
}

async function saveQolAndSync(qolPartial) {
  tabFreezeNotice.hidden = true;
  try {
    currentState = await saveState({ qol: qolPartial });
    renderQolSwitches();
    return await chrome.runtime.sendMessage({ type: 'SYNC_QOL' });
  } catch {
    tabFreezeNotice.textContent = 'Extension was reloaded. Refresh this Settings page and try again.';
    tabFreezeNotice.hidden = false;
    return null;
  }
}

spotifyToggle.addEventListener('change', () => {
  saveQolAndSync({ spotifyUnlocker: spotifyToggle.checked });
});

blockCtrlSSaveToggle.addEventListener('change', () => {
  saveQolAndSync({ blockCtrlSSave: blockCtrlSSaveToggle.checked });
});

blockCtrlDFavoriteToggle.addEventListener('change', () => {
  saveQolAndSync({ blockCtrlDFavorite: blockCtrlDFavoriteToggle.checked });
});

blockMouseSideNavToggle.addEventListener('change', () => {
  saveQolAndSync({ blockMouseSideNav: blockMouseSideNavToggle.checked });
});

autoBypassBlockedToggle.addEventListener('change', () => {
  saveQolAndSync({ autoBypassBlocked: autoBypassBlockedToggle.checked });
});

youtubeShortControlToggle.addEventListener('change', () => {
  saveQolAndSync({ youtubeShortControl: youtubeShortControlToggle.checked });
});

youtubeVideoControlToggle.addEventListener('change', () => {
  saveQolAndSync({ youtubeVideoControl: youtubeVideoControlToggle.checked });
});

function bindTabMenuToggle(toggleEl, noticeEl, stateKey) {
  toggleEl.addEventListener('change', async () => {
    noticeEl.hidden = true;
    try {
      currentState = await saveState({
        qol: { [stateKey]: toggleEl.checked }
      });
      const res = await chrome.runtime.sendMessage({ type: 'SYNC_QOL' });
      if (toggleEl.checked && res?.tabMenuResult) {
        if (!res.tabMenuResult.ok) {
          noticeEl.textContent = 'Tab right-click menu is unavailable in this browser version.';
          noticeEl.hidden = false;
        } else if (!res.tabMenuResult.hasTabContext) {
          noticeEl.textContent = 'Tab strip menu is not supported in this browser; added to extension icon right-click instead.';
          noticeEl.hidden = false;
        }
      }
    } catch {
      noticeEl.textContent = 'Extension was reloaded. Refresh this Settings page and try again.';
      noticeEl.hidden = false;
    }
  });
}

bindTabMenuToggle(tabDebugFreezeToggle, tabDebugFreezeNotice, 'tabDebugFreezeMenu');
bindTabMenuToggle(tabFreezeToggle, tabFreezeNotice, 'tabFreezeMenu');

unicodeWarningToggle.addEventListener('change', () => {
  saveProtectionAndSync({ unicodeDomainWarning: unicodeWarningToggle.checked }, false);
});

clipboardGuardToggle.addEventListener('change', () => {
  saveProtectionAndSync({ clipboardCopyGuard: clipboardGuardToggle.checked });
});

crossOriginFormToggle.addEventListener('change', () => {
  saveProtectionAndSync({ crossOriginFormGuard: crossOriginFormToggle.checked });
});

secretPasteToggle.addEventListener('change', () => {
  saveProtectionAndSync({ secretPasteGuard: secretPasteToggle.checked });
});

fullscreenLoginToggle.addEventListener('change', () => {
  saveProtectionAndSync({ fullscreenLoginGuard: fullscreenLoginToggle.checked });
});

clickfixGuardToggle.addEventListener('change', () => {
  saveProtectionAndSync({ clickfixGuard: clickfixGuardToggle.checked });
});

oauthScopeToggle.addEventListener('change', () => {
  saveProtectionAndSync({ oauthScopeGuard: oauthScopeToggle.checked });
});

blobDataCredToggle.addEventListener('change', () => {
  saveProtectionAndSync({ blobDataCredentialGuard: blobDataCredToggle.checked });
});

linkSwapGuardToggle.addEventListener('change', () => {
  saveProtectionAndSync({ linkSwapGuard: linkSwapGuardToggle.checked });
});

postMessageModeSelect.addEventListener('change', () => {
  saveProtectionAndSync({ postMessageGuardMode: postMessageModeSelect.value });
});

reverseTabnabToggle.addEventListener('change', () => {
  saveProtectionAndSync({ reverseTabnabGuard: reverseTabnabToggle.checked });
});

function openConfirmModal({ title, description, confirmLabel }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'confirm-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    const card = document.createElement('div');
    card.className = 'confirm-card';

    const heading = document.createElement('h3');
    heading.className = 'confirm-title';
    heading.textContent = title;

    const desc = document.createElement('p');
    desc.className = 'confirm-desc';
    desc.textContent = description;

    const actions = document.createElement('div');
    actions.className = 'confirm-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'confirm-btn';
    cancelBtn.textContent = 'Cancel';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'confirm-btn danger';
    confirmBtn.textContent = confirmLabel;

    const close = (result) => {
      backdrop.remove();
      resolve(result);
    };

    cancelBtn.addEventListener('click', () => close(false));
    confirmBtn.addEventListener('click', () => close(true));
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) close(false);
    });

    actions.append(cancelBtn, confirmBtn);
    card.append(heading, desc, actions);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
  });
}

for (const btn of fpModeButtons) {
  btn.addEventListener('click', async () => {
    const mode = btn.dataset.fpMode;
    if (!mode) return;
    if (mode === 'off' && currentState?.protection?.fingerprintMode !== 'off') {
      const confirmed = await openConfirmModal({
        title: 'Turn off fingerprint protection?',
        description: 'Websites will be able to read your real hardware, GPU, Canvas, and Audio characteristics.',
        confirmLabel: 'Turn Off'
      });
      if (!confirmed) return;
    }
    if (mode === 'custom' && currentState?.protection?.fingerprintMode !== 'custom') {
      const seeded = resolveFingerprintOptions(currentState.protection);
      saveProtectionAndSync({ fingerprintMode: 'custom', fingerprintOptions: seeded });
      return;
    }
    saveProtectionAndSync({ fingerprintMode: mode });
  });
}

fpResetBtn.addEventListener('click', () => {
  saveProtectionAndSync({
    fingerprintMode: 'custom',
    fingerprintOptions: { ...FINGERPRINT_PRESETS.standard }
  });
});

for (const btn of extraAtButtons) {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.extraAt;
    if (!mode) return;
    extraAtNotice.hidden = true;
    saveProtectionAndSync({ extraAntiTracking: mode });
  });
}

function handleAddExtraAntiTrackingSite() {
  if (currentState?.protection?.extraAntiTracking !== 'on') return;
  extraAtNotice.hidden = true;
  const host = normalizeDomainEntry(extraAtInput.value);
  if (!host) {
    extraAtNotice.textContent = 'Enter a valid domain name (for example: example.com).';
    extraAtNotice.hidden = false;
    return;
  }
  const existing = currentState.protection.extraAntiTrackingSites || [];
  if (existing.includes(host)) {
    extraAtInput.value = '';
    return;
  }
  extraAtInput.value = '';
  saveProtectionAndSync({ extraAntiTrackingSites: [...existing, host] });
}

addExtraAtBtn.addEventListener('click', handleAddExtraAntiTrackingSite);
extraAtInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    handleAddExtraAntiTrackingSite();
  }
});

async function handleAddAllowlist() {
  allowlistNotice.hidden = true;
  const host = normalizeDomainEntry(allowlistInput.value);
  if (!host) {
    allowlistNotice.textContent = 'Enter a valid domain name (for example: example.com).';
    allowlistNotice.hidden = false;
    return;
  }
  const existing = currentState?.protection?.protectionAllowlist || [];
  if (existing.includes(host)) {
    allowlistInput.value = '';
    return;
  }
  const confirmed = await openConfirmModal({
    title: `Trust ${host}?`,
    description: 'Fingerprint blending and page input guards will be disabled on this domain.',
    confirmLabel: 'Trust Site'
  });
  if (!confirmed) return;
  allowlistInput.value = '';
  saveProtectionAndSync({ protectionAllowlist: [...existing, host] });
}

addAllowlistBtn.addEventListener('click', handleAddAllowlist);
allowlistInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    handleAddAllowlist();
  }
});

clearFormTargetsBtn.addEventListener('click', () => {
  saveProtectionAndSync({ allowedFormTargets: [] }, false);
});

bindDropzone(enabledListEl, 'enabled');
bindDropzone(availableListEl, 'available');

initThemeController(themeToggleBtn, (theme) => {
  setThemeToggleContent(themeToggleBtn, theme, true);
});

async function saveBingAutomation(patch) {
  currentState = await saveState({
    automation: { bing: patch }
  });
  renderAutomationSettings();
  renderArrangeLists();
  try {
    await chrome.runtime.sendMessage({ type: 'SYNC_BING_AUTOMATION' });
  } catch {
    // Background worker will sync on next startup if inactive.
  }
}

function updateDualRangeVisual(minVal, maxVal) {
  const minPct = ((minVal - 1) / 59) * 100;
  const maxPct = ((maxVal - 1) / 59) * 100;
  bingTimeoutRangeFill.style.left = `${minPct}%`;
  bingTimeoutRangeFill.style.width = `${Math.max(0, maxPct - minPct)}%`;
  bingTimeoutRangeValue.textContent = `${minVal}–${maxVal}s`;
}

function renderAutomationSettings() {
  if (!currentState) return;
  const bing = currentState.automation?.bing || {};
  const enabled = Boolean(bing.enabled);

  bingAutoEnabledToggle.checked = enabled;
  bingAutoSettingsGroup.classList.toggle('disabled', !enabled);
  const controls = bingAutoSettingsGroup.querySelectorAll('input');
  for (const input of controls) {
    input.disabled = !enabled;
  }

  bingAutoScheduleToggle.checked = Boolean(bing.scheduleEnabled);
  bingAutoScheduleBox.hidden = !bing.scheduleEnabled;
  bingAutoScheduleTime.value = bing.scheduleTime || '09:00';

  const maxSearches = Number(bing.maxSearches ?? 32);
  bingMaxSearchesSlider.value = String(maxSearches);
  bingMaxSearchesValue.textContent = String(maxSearches);
  syncRangeFill(bingMaxSearchesSlider);

  const timeoutMin = Number(bing.timeoutMin ?? 12);
  const timeoutMax = Number(bing.timeoutMax ?? 25);
  bingTimeoutMinSlider.value = String(timeoutMin);
  bingTimeoutMaxSlider.value = String(timeoutMax);
  updateDualRangeVisual(timeoutMin, timeoutMax);

  bingOpenRandomLinkToggle.checked = Boolean(bing.openRandomLink);
  bingAutoEarnPageToggle.checked = Boolean(bing.autoBingEarnPage);
  bingAutoCloseToggle.checked = Boolean(bing.autoCloseWhenDone);
  bingOpenPointBreakdownToggle.checked = Boolean(bing.openPointBreakdown);
}

bingAutoEnabledToggle.addEventListener('change', () => {
  saveBingAutomation({ enabled: bingAutoEnabledToggle.checked });
});

bingAutoScheduleToggle.addEventListener('change', () => {
  saveBingAutomation({ scheduleEnabled: bingAutoScheduleToggle.checked });
});

bingAutoScheduleTime.addEventListener('change', () => {
  if (bingAutoScheduleTime.value) {
    saveBingAutomation({ scheduleTime: bingAutoScheduleTime.value });
  }
});

bingMaxSearchesSlider.addEventListener('input', () => {
  bingMaxSearchesValue.textContent = bingMaxSearchesSlider.value;
  syncRangeFill(bingMaxSearchesSlider);
});
bingMaxSearchesSlider.addEventListener('change', () => {
  saveBingAutomation({ maxSearches: Number(bingMaxSearchesSlider.value) });
});

function handleTimeoutRangeInput(changed) {
  let minVal = Number(bingTimeoutMinSlider.value);
  let maxVal = Number(bingTimeoutMaxSlider.value);
  if (minVal > maxVal) {
    if (changed === 'min') {
      minVal = maxVal;
      bingTimeoutMinSlider.value = String(minVal);
    } else {
      maxVal = minVal;
      bingTimeoutMaxSlider.value = String(maxVal);
    }
  }
  updateDualRangeVisual(minVal, maxVal);
}

bingTimeoutMinSlider.addEventListener('input', () => handleTimeoutRangeInput('min'));
bingTimeoutMaxSlider.addEventListener('input', () => handleTimeoutRangeInput('max'));
bingTimeoutMinSlider.addEventListener('change', () => {
  saveBingAutomation({
    timeoutMin: Number(bingTimeoutMinSlider.value),
    timeoutMax: Number(bingTimeoutMaxSlider.value)
  });
});
bingTimeoutMaxSlider.addEventListener('change', () => {
  saveBingAutomation({
    timeoutMin: Number(bingTimeoutMinSlider.value),
    timeoutMax: Number(bingTimeoutMaxSlider.value)
  });
});

bingOpenRandomLinkToggle.addEventListener('change', () => {
  saveBingAutomation({ openRandomLink: bingOpenRandomLinkToggle.checked });
});
bingAutoEarnPageToggle.addEventListener('change', () => {
  saveBingAutomation({ autoBingEarnPage: bingAutoEarnPageToggle.checked });
});
bingAutoCloseToggle.addEventListener('change', () => {
  saveBingAutomation({ autoCloseWhenDone: bingAutoCloseToggle.checked });
});
bingOpenPointBreakdownToggle.addEventListener('change', () => {
  saveBingAutomation({ openPointBreakdown: bingOpenPointBreakdownToggle.checked });
});

showExperimentalToggle.addEventListener('change', async () => {
  currentState = await saveState({
    showExperimental: showExperimentalToggle.checked
  });
  renderExperimentalControls();
});

function setBackupNotice(message = '', variant = '') {
  if (!message) {
    backupNotice.hidden = true;
    backupNotice.textContent = '';
    backupNotice.className = 'about-backup-notice';
    return;
  }
  backupNotice.textContent = message;
  backupNotice.className = `about-backup-notice ${variant === 'success' ? 'is-success' : 'is-error'}`;
  backupNotice.hidden = false;
}

exportSettingsBtn.addEventListener('click', async () => {
  setBackupNotice();
  exportSettingsBtn.disabled = true;
  try {
    const payload = await exportSettingsPayload();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `multitools-settings-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackupNotice('Settings exported.', 'success');
  } catch (err) {
    setBackupNotice(err?.message || 'Failed to export settings.', 'error');
  } finally {
    exportSettingsBtn.disabled = false;
  }
});

importSettingsBtn.addEventListener('click', () => {
  setBackupNotice();
  importSettingsInput.click();
});

importSettingsInput.addEventListener('change', async () => {
  const file = importSettingsInput.files?.[0];
  if (!file) return;

  importSettingsBtn.disabled = true;
  try {
    const rawText = await file.text();
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error('Selected file is not valid JSON.');
    }

    parseAndValidateSettingsImport(parsed);

    const confirmed = await openConfirmModal({
      title: 'Import settings?',
      description: 'This will replace your current settings with the values from this backup.',
      confirmLabel: 'Import'
    });
    if (!confirmed) return;

    currentState = await importSettingsPayload(parsed);
    const appliedTheme = applyTheme(currentState.theme);
    setThemeToggleContent(themeToggleBtn, appliedTheme, true);
    renderArrangeLists();
    renderQolSwitches();
    renderAutomationSettings();

    await Promise.allSettled([
      chrome.runtime.sendMessage({ type: 'SYNC_QOL' }),
      chrome.runtime.sendMessage({ type: 'SYNC_PROTECTION' }),
      chrome.runtime.sendMessage({ type: 'SYNC_BING_AUTOMATION' })
    ]);

    setBackupNotice('Settings imported.', 'success');
  } catch (err) {
    setBackupNotice(err?.message || 'Failed to import settings.', 'error');
  } finally {
    importSettingsInput.value = '';
    importSettingsBtn.disabled = false;
  }
});

async function init() {
  initAboutEasterEgg({ iconBtn: aboutIconBtn, aboutTab: tabPanels.about });
  renderAboutInfo();
  currentState = await getState();
  renderArrangeLists();
  renderQolSwitches();
  renderAutomationSettings();
}

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== 'local') return;
  if (
    changes.enabledTools ||
    changes.availableTools ||
    changes.qol ||
    changes.automation ||
    changes.protection ||
    changes.showExperimental
  ) {
    currentState = await getState();
    renderArrangeLists();
    renderQolSwitches();
    renderAutomationSettings();
  }
});

init();
