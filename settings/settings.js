import { initAboutEasterEgg } from './about-easter-egg.js';
import {
  APP_META,
  DEFAULT_PRIMARY_COLORS,
  FINGERPRINT_OPTION_META,
  FINGERPRINT_PRESETS,
  TOOL_BY_ID,
  applyPrimaryColor,
  applyTheme,
  exportSettingsPayload,
  fetchManifestVersion,
  getExtensionVersion,
  getState,
  importSettingsPayload,
  initThemeController,
  normalizeDomainEntry,
  normalizeHexColor,
  parseAndValidateSettingsImport,
  resolveFingerprintOptions,
  resolveTheme,
  saveState,
  syncRangeFill
} from '../shared/tools-registry.js';
import { createToolPreviewCard } from '../shared/tool-previews.js';
import {
  RELEASE_ASSET_FILENAME,
  RELEASE_ZIP_FILENAME,
  REPO_RELEASES_URL,
  buildReleaseAssetUrl
} from '../shared/update-checker.js';

const navButtons = Array.from(document.querySelectorAll('.nav-item'));
const tabPanels = {
  arrange: document.getElementById('tab-arrange'),
  qol: document.getElementById('tab-qol'),
  unlocker: document.getElementById('tab-unlocker'),
  automation: document.getElementById('tab-automation'),
  protection: document.getElementById('tab-protection'),
  appearance: document.getElementById('tab-appearance'),
  about: document.getElementById('tab-about')
};

const themePillButtons = Array.from(document.querySelectorAll('[data-theme-choice]'));
const primaryColorPicker = document.getElementById('primaryColorPicker');
const primaryColorHexInput = document.getElementById('primaryColorHexInput');
const primaryColorSwatches = Array.from(document.querySelectorAll('#primaryColorSwatches .color-swatch'));
const enabledCol1El = document.getElementById('enabledCol1List');
const enabledCol2El = document.getElementById('enabledCol2List');
const availableListEl = document.getElementById('availableList');
const enabledCountEl = document.getElementById('enabledCount');
const popupModeBadgeEl = document.getElementById('popupModeBadge');
const availableCountEl = document.getElementById('availableCount');

const spotifyToggle = document.getElementById('spotifyUnlockerToggle');
const chessigmaToggle = document.getElementById('chessigmaUnlockerToggle');
const infHumanMoveToggle = document.getElementById('infHumanMoveToggle');
const mobbinToggle = document.getElementById('mobbinUnlockerToggle');
const tabDebugFreezeToggle = document.getElementById('tabDebugFreezeToggle');
const tabFreezeToggle = document.getElementById('tabFreezeToggle');
const blockCtrlSSaveToggle = document.getElementById('blockCtrlSSaveToggle');
const blockCtrlDFavoriteToggle = document.getElementById('blockCtrlDFavoriteToggle');
const blockMouseSideNavToggle = document.getElementById('blockMouseSideNavToggle');
const autoBypassBlockedToggle = document.getElementById('autoBypassBlockedToggle');
const forceAllowCopyToggle = document.getElementById('forceAllowCopyToggle');
const saveImageAsPngToggle = document.getElementById('saveImageAsPngToggle');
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
const bingRandomRestToggle = document.getElementById('bingRandomRestToggle');
const bingRandomRestBox = document.getElementById('bingRandomRestBox');
const bingRestTimeMinSlider = document.getElementById('bingRestTimeMinSlider');
const bingRestTimeMaxSlider = document.getElementById('bingRestTimeMaxSlider');
const bingRestTimeRangeValue = document.getElementById('bingRestTimeRangeValue');
const bingRestTimeRangeFill = document.getElementById('bingRestTimeRangeFill');
const bingRestCountMinSlider = document.getElementById('bingRestCountMinSlider');
const bingRestCountMaxSlider = document.getElementById('bingRestCountMaxSlider');
const bingRestCountRangeValue = document.getElementById('bingRestCountRangeValue');
const bingRestCountRangeFill = document.getElementById('bingRestCountRangeFill');
const bingRestClickLinksToggle = document.getElementById('bingRestClickLinksToggle');
const bingOpenRandomLinkToggle = document.getElementById('bingOpenRandomLinkToggle');
const bingAutoEarnPageToggle = document.getElementById('bingAutoEarnPageToggle');
const bingAutoCloseToggle = document.getElementById('bingAutoCloseToggle');
const bingOpenPointBreakdownToggle = document.getElementById('bingOpenPointBreakdownToggle');
const bingDevTestCard = document.getElementById('bingDevTestCard');
const bingTestEarnBtn = document.getElementById('bingTestEarnBtn');
const bingTestDashboardBtn = document.getElementById('bingTestDashboardBtn');
const bingDevTestNotice = document.getElementById('bingDevTestNotice');

const showExperimentalToggle = document.getElementById('showExperimentalToggle');
const devModeToggle = document.getElementById('devModeToggle');
const aboutUpdateDot = document.getElementById('aboutUpdateDot');
const updateStatusSummary = document.getElementById('updateStatusSummary');
const updateVersionStrip = document.getElementById('updateVersionStrip');
const updateCurrentPill = document.getElementById('updateCurrentPill');
const updateCurrentVer = document.getElementById('updateCurrentVer');
const updateArrowIcon = document.getElementById('updateArrowIcon');
const updateAvailablePill = document.getElementById('updateAvailablePill');
const updateAvailableLabel = document.getElementById('updateAvailableLabel');
const updateAvailableVer = document.getElementById('updateAvailableVer');
const checkUpdatesBtn = document.getElementById('checkUpdatesBtn');
const openUpdateModalBtn = document.getElementById('openUpdateModalBtn');
const viewReleaseLink = document.getElementById('viewReleaseLink');
const updateNotice = document.getElementById('updateNotice');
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
let latestUpdateState = null;
let updateCheckInFlight = false;
let draggedToolId = null;
let pendingLocalWriteDepth = 0;
let suppressEchoUntil = 0;

async function commitLocalState(partial) {
  pendingLocalWriteDepth += 1;
  try {
    const saved = await saveState(partial);
    currentState = saved;
    suppressEchoUntil = performance.now() + 300;
    return saved;
  } finally {
    pendingLocalWriteDepth -= 1;
  }
}

function switchTab(tabName) {
  for (const btn of navButtons) {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  }
  for (const [key, panel] of Object.entries(tabPanels)) {
    const active = key === tabName;
    panel.hidden = !active;
    panel.classList.toggle('active', active);
  }
  if (tabName === 'about') {
    runUpdateCheck({ force: false });
  }
}

for (const btn of navButtons) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}

async function updateArrangeState({ enabledTools, availableTools, popupColumns }, movedToolId = null) {
  await commitLocalState({
    enabledTools,
    availableTools,
    popupColumns
  });
  renderArrangeLists(movedToolId);
}

function getToolPopupColumn(toolId, state = currentState) {
  return state?.popupColumns?.[toolId] === 2 ? 2 : 1;
}

function moveToolToSlot(toolId, targetZone, targetColumn = 1, targetIndex = null) {
  if (!currentState || !TOOL_BY_ID[toolId]) return;

  const nextCols = { ...(currentState.popupColumns || {}) };
  const remainingEnabled = currentState.enabledTools.filter((id) => id !== toolId);
  const nextAvailable = currentState.availableTools.filter((id) => id !== toolId);

  if (targetZone === 'available') {
    delete nextCols[toolId];
    const visibleAvail = nextAvailable.filter(isToolVisibleInArrange);
    const hiddenAvail = nextAvailable.filter((id) => !isToolVisibleInArrange(id));
    const insertAt =
      typeof targetIndex === 'number' && targetIndex >= 0 && targetIndex <= visibleAvail.length
        ? targetIndex
        : visibleAvail.length;
    visibleAvail.splice(insertAt, 0, toolId);
    updateArrangeState(
      {
        enabledTools: remainingEnabled,
        availableTools: [...visibleAvail, ...hiddenAvail],
        popupColumns: nextCols
      },
      toolId
    );
    return;
  }

  const col = targetColumn === 2 ? 2 : 1;
  if (col === 2) {
    nextCols[toolId] = 2;
  } else {
    delete nextCols[toolId];
  }

  const visibleCol1 = [];
  const visibleCol2 = [];
  const hiddenEnabled = [];
  for (const id of remainingEnabled) {
    if (!isToolVisibleInArrange(id)) {
      hiddenEnabled.push(id);
    } else if (nextCols[id] === 2) {
      visibleCol2.push(id);
    } else {
      visibleCol1.push(id);
    }
  }

  const destColList = col === 2 ? visibleCol2 : visibleCol1;
  const insertAt =
    typeof targetIndex === 'number' && targetIndex >= 0 && targetIndex <= destColList.length
      ? targetIndex
      : destColList.length;
  destColList.splice(insertAt, 0, toolId);

  updateArrangeState(
    {
      enabledTools: [...visibleCol1, ...visibleCol2, ...hiddenEnabled],
      availableTools: nextAvailable,
      popupColumns: nextCols
    },
    toolId
  );
}

function createGripIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  for (const cx of [5.5, 10.5]) {
    for (const cy of [3.5, 8, 12.5]) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', String(cx));
      dot.setAttribute('cy', String(cy));
      dot.setAttribute('r', '1.25');
      svg.appendChild(dot);
    }
  }
  return svg;
}

function createToolSimItem(toolId, zone, column = 1) {
  const tool = TOOL_BY_ID[toolId];
  if (!tool) return null;

  const item = document.createElement('div');
  item.className = 'tool-sim-item';
  item.draggable = true;
  item.dataset.toolId = toolId;
  item.dataset.zone = zone;
  item.dataset.column = String(column);

  const bar = document.createElement('div');
  bar.className = 'tool-sim-bar';

  const barLeft = document.createElement('div');
  barLeft.className = 'tool-sim-bar-left';

  const handle = document.createElement('span');
  handle.className = 'drag-handle';
  handle.setAttribute('aria-hidden', 'true');
  handle.appendChild(createGripIcon());
  barLeft.appendChild(handle);

  if (tool.hiddenInPopup) {
    const hiddenPill = document.createElement('span');
    hiddenPill.className = 'tool-sim-hidden-pill';
    hiddenPill.textContent = 'Hidden in popup';
    barLeft.appendChild(hiddenPill);
  }

  const actionBtn = document.createElement('button');
  actionBtn.type = 'button';
  if (zone === 'enabled') {
    actionBtn.className = 'row-btn danger';
    actionBtn.textContent = 'Remove';
    actionBtn.addEventListener('click', () => moveToolToSlot(toolId, 'available'));
  } else {
    actionBtn.className = 'row-btn primary';
    actionBtn.textContent = 'Add';
    actionBtn.addEventListener('click', () => moveToolToSlot(toolId, 'enabled', 1));
  }

  bar.append(barLeft, actionBtn);

  const previewCard = createToolPreviewCard(toolId, currentState);
  item.append(bar, previewCard);

  item.addEventListener('dragstart', (event) => {
    draggedToolId = toolId;
    item.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', toolId);
  });

  item.addEventListener('dragend', () => {
    draggedToolId = null;
    cancelScheduledDropIndicator();
    item.classList.remove('dragging');
    for (const dz of [enabledCol1El, enabledCol2El, availableListEl]) {
      dz.classList.remove('drag-over');
      clearDropIndicators(dz);
    }
  });

  return item;
}

let lastDropIndicator = { zoneEl: null, row: null, cls: '' };
let dragoverRafId = 0;
let pendingDropIndicator = null;

function cancelScheduledDropIndicator() {
  if (dragoverRafId) {
    cancelAnimationFrame(dragoverRafId);
    dragoverRafId = 0;
  }
  pendingDropIndicator = null;
}

function clearDropIndicators(zoneEl) {
  if (lastDropIndicator.zoneEl === zoneEl) {
    lastDropIndicator.row?.classList.remove('drop-before', 'drop-after');
    lastDropIndicator = { zoneEl: null, row: null, cls: '' };
  }
  for (const row of zoneEl.querySelectorAll('.tool-sim-item.drop-before, .tool-sim-item.drop-after')) {
    row.classList.remove('drop-before', 'drop-after');
  }
}

function updateDropIndicator(zoneEl, clientY) {
  if (zoneEl === availableListEl) {
    clearDropIndicators(zoneEl);
    return;
  }
  const rows = Array.from(zoneEl.querySelectorAll('.tool-sim-item:not(.dragging)'));
  if (!rows.length) {
    clearDropIndicators(zoneEl);
    return;
  }
  let targetRow = rows[rows.length - 1];
  let targetCls = 'drop-after';
  for (let i = 0; i < rows.length; i += 1) {
    const rect = rows[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      targetRow = rows[i];
      targetCls = 'drop-before';
      break;
    }
  }
  if (
    lastDropIndicator.zoneEl === zoneEl &&
    lastDropIndicator.row === targetRow &&
    lastDropIndicator.cls === targetCls
  ) {
    return;
  }
  clearDropIndicators(zoneEl);
  targetRow.classList.add(targetCls);
  lastDropIndicator = { zoneEl, row: targetRow, cls: targetCls };
}

function scheduleDropIndicator(zoneEl, clientY) {
  pendingDropIndicator = { zoneEl, clientY };
  if (dragoverRafId) return;
  dragoverRafId = requestAnimationFrame(() => {
    dragoverRafId = 0;
    const req = pendingDropIndicator;
    pendingDropIndicator = null;
    if (!req || !draggedToolId) return;
    updateDropIndicator(req.zoneEl, req.clientY);
  });
}

function getDropIndex(zoneEl, clientY, clientX) {
  const items = Array.from(zoneEl.querySelectorAll('.tool-sim-item:not(.dragging)'));
  if (zoneEl === availableListEl) {
    for (let i = 0; i < items.length; i += 1) {
      const rect = items[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2 && clientX < rect.right) {
        return i;
      }
    }
    return items.length;
  }
  for (let i = 0; i < items.length; i += 1) {
    const rect = items[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      return i;
    }
  }
  return items.length;
}

function bindDropzone(zoneEl, zoneName, column = 1) {
  zoneEl.addEventListener('dragover', (event) => {
    if (!draggedToolId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    zoneEl.classList.add('drag-over');
    scheduleDropIndicator(zoneEl, event.clientY);
  });

  zoneEl.addEventListener('dragleave', (event) => {
    if (!zoneEl.contains(event.relatedTarget)) {
      if (pendingDropIndicator?.zoneEl === zoneEl) {
        cancelScheduledDropIndicator();
      }
      zoneEl.classList.remove('drag-over');
      clearDropIndicators(zoneEl);
    }
  });

  zoneEl.addEventListener('drop', (event) => {
    event.preventDefault();
    cancelScheduledDropIndicator();
    zoneEl.classList.remove('drag-over');
    clearDropIndicators(zoneEl);
    const toolId = draggedToolId || event.dataTransfer.getData('text/plain');
    if (!toolId || !TOOL_BY_ID[toolId]) return;

    const targetIndex = getDropIndex(zoneEl, event.clientY, event.clientX);
    moveToolToSlot(toolId, zoneName, column, targetIndex);
  });
}

function renderZone(zoneEl, toolIds, zoneName, column, emptyMessage) {
  zoneEl.replaceChildren();
  if (toolIds.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-zone';
    empty.textContent = emptyMessage;
    zoneEl.appendChild(empty);
    return;
  }

  for (const toolId of toolIds) {
    const item = createToolSimItem(toolId, zoneName, column);
    if (item) zoneEl.appendChild(item);
  }
}

function isToolVisibleInArrange(toolId) {
  if (toolId === 'bing-automate') {
    return Boolean(currentState?.automation?.bing?.enabled);
  }
  return true;
}

function captureSimPositions() {
  const map = new Map();
  for (const item of document.querySelectorAll('#enabledCol1List .tool-sim-item, #enabledCol2List .tool-sim-item, #availableList .tool-sim-item')) {
    const rect = item.getBoundingClientRect();
    map.set(item.dataset.toolId, { x: rect.left, y: rect.top });
  }
  return map;
}

function animateSimPositions(prevPositions, movedToolId) {
  const items = Array.from(document.querySelectorAll('#enabledCol1List .tool-sim-item, #enabledCol2List .tool-sim-item, #availableList .tool-sim-item'));
  const toAnimate = [];
  for (const item of items) {
    const prev = prevPositions.get(item.dataset.toolId);
    if (prev) {
      const rect = item.getBoundingClientRect();
      const dx = prev.x - rect.left;
      const dy = prev.y - rect.top;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        item.style.transition = 'none';
        item.style.transform = `translate(${dx}px, ${dy}px)`;
        toAnimate.push(item);
      }
    }
    if (movedToolId && item.dataset.toolId === movedToolId) {
      item.classList.add('just-moved');
      item.addEventListener('animationend', () => item.classList.remove('just-moved'), { once: true });
    }
  }
  if (!toAnimate.length) return;
  requestAnimationFrame(() => {
    for (const item of toAnimate) {
      item.style.transition = 'transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)';
      item.style.transform = '';
      item.addEventListener(
        'transitionend',
        () => {
          item.style.transition = '';
        },
        { once: true }
      );
    }
  });
}

function renderArrangeLists(movedToolId = null) {
  if (!currentState) return;
  const prevPositions = movedToolId ? captureSimPositions() : null;
  const visibleEnabled = currentState.enabledTools.filter(isToolVisibleInArrange);
  const visibleAvailable = currentState.availableTools.filter(isToolVisibleInArrange);

  const col1Tools = visibleEnabled.filter((id) => getToolPopupColumn(id) !== 2);
  const col2Tools = visibleEnabled.filter((id) => getToolPopupColumn(id) === 2);

  enabledCountEl.textContent = String(visibleEnabled.length);
  availableCountEl.textContent = String(visibleAvailable.length);
  if (popupModeBadgeEl) {
    popupModeBadgeEl.textContent = col2Tools.length > 0 ? '2 Columns' : '1 Column';
  }

  renderZone(
    enabledCol1El,
    col1Tools,
    'enabled',
    1,
    'Drag tools here for Column 1 of the popup.'
  );
  renderZone(
    enabledCol2El,
    col2Tools,
    'enabled',
    2,
    'Drop a tool here to expand the popup into 2 columns.'
  );
  renderZone(
    availableListEl,
    visibleAvailable,
    'available',
    1,
    'All tools are currently enabled.'
  );
  if (prevPositions) {
    animateSimPositions(prevPositions, movedToolId);
  }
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
      text: 'Warning: High-impact protections (screen resolution or font restriction) are active. Add affected sites to Trusted Sites if layouts or checks break.'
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
    removeBtn.textContent = 'x';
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
  chessigmaToggle.checked = currentState.qol.chessigmaUnlocker;
  infHumanMoveToggle.checked = currentState.qol.infHumanMove;
  mobbinToggle.checked = currentState.qol.mobbinUnlocker;
  tabDebugFreezeToggle.checked = currentState.qol.tabDebugFreezeMenu;
  tabFreezeToggle.checked = currentState.qol.tabFreezeMenu;
  blockCtrlSSaveToggle.checked = currentState.qol.blockCtrlSSave;
  blockCtrlDFavoriteToggle.checked = currentState.qol.blockCtrlDFavorite;
  blockMouseSideNavToggle.checked = currentState.qol.blockMouseSideNav;
  autoBypassBlockedToggle.checked = currentState.qol.autoBypassBlocked;
  forceAllowCopyToggle.checked = currentState.qol.forceAllowCopy;
  saveImageAsPngToggle.checked = currentState.qol.saveImageAsPng;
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

let resolvedManifestVersion = getExtensionVersion();

function formatCurrentVersion() {
  const version = resolvedManifestVersion || getExtensionVersion();
  return version ? `v${version}` : '-';
}

function renderAboutInfo() {
  aboutAppName.textContent = APP_META.name;
  aboutVersionBadge.textContent = formatCurrentVersion();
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
  const devMode = Boolean(currentState.devMode);
  devModeToggle.checked = devMode;
  bingDevTestCard.hidden = !devMode;
}

async function saveProtectionAndSync(protectionPartial, syncScripts = true) {
  protectionNotice.hidden = true;
  try {
    await commitLocalState({ protection: protectionPartial });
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
    await commitLocalState({ qol: qolPartial });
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

chessigmaToggle.addEventListener('change', () => {
  saveQolAndSync({ chessigmaUnlocker: chessigmaToggle.checked });
});

infHumanMoveToggle.addEventListener('change', () => {
  saveQolAndSync({ infHumanMove: infHumanMoveToggle.checked });
});

mobbinToggle.addEventListener('change', () => {
  saveQolAndSync({ mobbinUnlocker: mobbinToggle.checked });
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

forceAllowCopyToggle.addEventListener('change', () => {
  saveQolAndSync({ forceAllowCopy: forceAllowCopyToggle.checked });
});

saveImageAsPngToggle.addEventListener('change', () => {
  saveQolAndSync({ saveImageAsPng: saveImageAsPngToggle.checked });
});

for (const link of document.querySelectorAll('.inline-service-link')) {
  link.addEventListener('click', (event) => {
    event.stopPropagation();
  });
}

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
      await commitLocalState({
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

bindDropzone(enabledCol1El, 'enabled', 1);
bindDropzone(enabledCol2El, 'enabled', 2);
bindDropzone(availableListEl, 'available', 1);

function initTabColumns() {
  for (const panel of Object.values(tabPanels)) {
    if (!panel || panel.querySelector('.panel-columns')) continue;

    const children = Array.from(panel.children);
    const bodyChildren = children.filter(
      (el) => !el.classList.contains('panel-header') && !el.classList.contains('protection-global-notice')
    );
    if (bodyChildren.length === 0) continue;

    const columnsWrap = document.createElement('div');
    columnsWrap.className = 'panel-columns';

    const col1 = document.createElement('div');
    col1.className = 'panel-col';
    col1.dataset.column = '1';

    const col2 = document.createElement('div');
    col2.className = 'panel-col';
    col2.dataset.column = '2';

    let col2UngroupedList = null;

    for (const child of bodyChildren) {
      if (child.dataset.col === '2') {
        col2.appendChild(child);
        continue;
      }

      if (child.classList.contains('qol-list')) {
        const cards = Array.from(child.children);
        const col2Cards = cards.filter((card) => card.dataset.col === '2');
        if (col2Cards.length > 0) {
          if (!col2UngroupedList) {
            col2UngroupedList = document.createElement('div');
            col2UngroupedList.className = 'qol-list';
            col2.appendChild(col2UngroupedList);
          }
          for (const card of col2Cards) {
            col2UngroupedList.appendChild(card);
          }
        }
        if (child.children.length > 0) {
          col1.appendChild(child);
        } else {
          child.remove();
        }
        continue;
      }

      col1.appendChild(child);
    }

    columnsWrap.append(col1, col2);
    panel.appendChild(columnsWrap);
  }
}

function renderAppearanceControls(theme = 'dark', primaryColor = '') {
  const activeTheme = theme === 'light' || theme === 'system' ? theme : 'dark';
  const resolved = resolveTheme(activeTheme);
  const normalizedColor = normalizeHexColor(primaryColor);
  const defaultColor = DEFAULT_PRIMARY_COLORS[resolved];
  const displayHex = normalizedColor || defaultColor;

  for (const btn of themePillButtons) {
    const isActive = btn.dataset.themeChoice === activeTheme;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  }

  if (primaryColorPicker && primaryColorPicker.value.toLowerCase() !== displayHex) {
    primaryColorPicker.value = displayHex;
  }
  if (primaryColorHexInput) {
    primaryColorHexInput.value = displayHex.toUpperCase();
  }

  for (const swatch of primaryColorSwatches) {
    const swatchColor = normalizeHexColor(swatch.dataset.color || '');
    swatch.style.backgroundColor = swatchColor || defaultColor;
    const isSelected = swatchColor === normalizedColor;
    swatch.classList.toggle('active', isSelected);
    swatch.setAttribute('aria-pressed', String(isSelected));
  }
}

async function savePrimaryColor(rawColor) {
  const normalized = normalizeHexColor(rawColor);
  const activeTheme = currentState?.theme || 'dark';
  applyPrimaryColor(normalized, resolveTheme(activeTheme));
  renderAppearanceControls(activeTheme, normalized);
  await commitLocalState({ primaryColor: normalized });
}

for (const btn of themePillButtons) {
  btn.addEventListener('click', async () => {
    const nextTheme = btn.dataset.themeChoice;
    const activeColor = currentState?.primaryColor || '';
    applyTheme(nextTheme, activeColor);
    renderAppearanceControls(nextTheme, activeColor);
    await commitLocalState({ theme: nextTheme });
  });
}

primaryColorPicker?.addEventListener('input', () => {
  const activeTheme = currentState?.theme || 'dark';
  const nextColor = normalizeHexColor(primaryColorPicker.value);
  applyPrimaryColor(nextColor, resolveTheme(activeTheme));
  renderAppearanceControls(activeTheme, nextColor);
});

primaryColorPicker?.addEventListener('change', () => {
  savePrimaryColor(primaryColorPicker.value);
});

primaryColorHexInput?.addEventListener('input', () => {
  const raw = primaryColorHexInput.value.trim();
  if (!/^#?[0-9a-fA-F]{6}$/.test(raw)) return;
  const activeTheme = currentState?.theme || 'dark';
  const normalized = normalizeHexColor(raw);
  applyPrimaryColor(normalized, resolveTheme(activeTheme));
  if (primaryColorPicker) primaryColorPicker.value = normalized;
  for (const swatch of primaryColorSwatches) {
    const swatchColor = normalizeHexColor(swatch.dataset.color || '');
    swatch.classList.toggle('active', swatchColor === normalized);
  }
});

primaryColorHexInput?.addEventListener('change', () => {
  const normalized = normalizeHexColor(primaryColorHexInput.value);
  if (!normalized) {
    renderAppearanceControls(currentState?.theme || 'dark', currentState?.primaryColor || '');
    return;
  }
  savePrimaryColor(normalized);
});

for (const swatch of primaryColorSwatches) {
  swatch.addEventListener('click', () => {
    savePrimaryColor(swatch.dataset.color || '');
  });
}

initThemeController(null, (theme, primaryColor) => {
  if (currentState) {
    currentState = { ...currentState, theme, primaryColor };
  }
  renderAppearanceControls(theme, primaryColor);
});

async function saveBingAutomation(patch) {
  await commitLocalState({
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

function updateDualRangeVisual({
  minVal,
  maxVal,
  minBound,
  maxBound,
  fillEl,
  valueEl,
  suffix = ''
}) {
  const span = Math.max(1, maxBound - minBound);
  const minPct = ((minVal - minBound) / span) * 100;
  const maxPct = ((maxVal - minBound) / span) * 100;
  fillEl.style.left = `${minPct}%`;
  fillEl.style.width = `${Math.max(0, maxPct - minPct)}%`;
  valueEl.textContent = `${minVal}-${maxVal}${suffix}`;
}

function bindDualRangeControl({
  minInput,
  maxInput,
  fillEl,
  valueEl,
  minBound,
  maxBound,
  suffix = '',
  onCommit
}) {
  const handleInput = (changed) => {
    let minVal = Number(minInput.value);
    let maxVal = Number(maxInput.value);
    if (minVal > maxVal) {
      if (changed === 'min') {
        minVal = maxVal;
        minInput.value = String(minVal);
      } else {
        maxVal = minVal;
        maxInput.value = String(maxVal);
      }
    }
    updateDualRangeVisual({ minVal, maxVal, minBound, maxBound, fillEl, valueEl, suffix });
  };

  const commit = () => {
    onCommit(Number(minInput.value), Number(maxInput.value));
  };

  minInput.addEventListener('input', () => handleInput('min'));
  maxInput.addEventListener('input', () => handleInput('max'));
  minInput.addEventListener('change', commit);
  maxInput.addEventListener('change', commit);
}

function renderAutomationSettings() {
  if (!currentState) return;
  const bing = currentState.automation?.bing || {};
  const enabled = Boolean(bing.enabled);

  bingAutoEnabledToggle.checked = enabled;
  bingAutoSettingsGroup.classList.toggle('disabled', !enabled);
  const controls = bingAutoSettingsGroup.querySelectorAll('input, button');
  for (const control of controls) {
    control.disabled = !enabled;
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
  updateDualRangeVisual({
    minVal: timeoutMin,
    maxVal: timeoutMax,
    minBound: 1,
    maxBound: 60,
    fillEl: bingTimeoutRangeFill,
    valueEl: bingTimeoutRangeValue,
    suffix: 's'
  });

  const randomRestEnabled = Boolean(bing.randomRestEnabled);
  bingRandomRestToggle.checked = randomRestEnabled;
  bingRandomRestBox.hidden = !randomRestEnabled;

  const restMinutesMin = Number(bing.restMinutesMin ?? 5);
  const restMinutesMax = Number(bing.restMinutesMax ?? 10);
  bingRestTimeMinSlider.value = String(restMinutesMin);
  bingRestTimeMaxSlider.value = String(restMinutesMax);
  updateDualRangeVisual({
    minVal: restMinutesMin,
    maxVal: restMinutesMax,
    minBound: 1,
    maxBound: 15,
    fillEl: bingRestTimeRangeFill,
    valueEl: bingRestTimeRangeValue,
    suffix: 'm'
  });

  const restCountMin = Number(bing.restCountMin ?? 1);
  const restCountMax = Number(bing.restCountMax ?? 2);
  bingRestCountMinSlider.value = String(restCountMin);
  bingRestCountMaxSlider.value = String(restCountMax);
  updateDualRangeVisual({
    minVal: restCountMin,
    maxVal: restCountMax,
    minBound: 1,
    maxBound: 4,
    fillEl: bingRestCountRangeFill,
    valueEl: bingRestCountRangeValue
  });

  bingRestClickLinksToggle.checked =
    bing.restClickLinks === undefined ? true : Boolean(bing.restClickLinks);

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

bindDualRangeControl({
  minInput: bingTimeoutMinSlider,
  maxInput: bingTimeoutMaxSlider,
  fillEl: bingTimeoutRangeFill,
  valueEl: bingTimeoutRangeValue,
  minBound: 1,
  maxBound: 60,
  suffix: 's',
  onCommit: (timeoutMin, timeoutMax) => saveBingAutomation({ timeoutMin, timeoutMax })
});

bingRandomRestToggle.addEventListener('change', () => {
  saveBingAutomation({ randomRestEnabled: bingRandomRestToggle.checked });
});

bindDualRangeControl({
  minInput: bingRestTimeMinSlider,
  maxInput: bingRestTimeMaxSlider,
  fillEl: bingRestTimeRangeFill,
  valueEl: bingRestTimeRangeValue,
  minBound: 1,
  maxBound: 15,
  suffix: 'm',
  onCommit: (restMinutesMin, restMinutesMax) =>
    saveBingAutomation({ restMinutesMin, restMinutesMax })
});

bindDualRangeControl({
  minInput: bingRestCountMinSlider,
  maxInput: bingRestCountMaxSlider,
  fillEl: bingRestCountRangeFill,
  valueEl: bingRestCountRangeValue,
  minBound: 1,
  maxBound: 4,
  onCommit: (restCountMin, restCountMax) => saveBingAutomation({ restCountMin, restCountMax })
});

bingRestClickLinksToggle.addEventListener('change', () => {
  saveBingAutomation({ restClickLinks: bingRestClickLinksToggle.checked });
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
  await commitLocalState({
    showExperimental: showExperimentalToggle.checked
  });
  renderExperimentalControls();
});

devModeToggle.addEventListener('change', async () => {
  await commitLocalState({
    devMode: devModeToggle.checked
  });
  renderExperimentalControls();
});

function setBingDevTestNotice(message = '', variant = '') {
  if (!message) {
    bingDevTestNotice.hidden = true;
    bingDevTestNotice.textContent = '';
    bingDevTestNotice.className = 'about-backup-notice';
    return;
  }
  bingDevTestNotice.textContent = message;
  bingDevTestNotice.className = `about-backup-notice ${variant === 'success' ? 'is-success' : 'is-error'}`;
  bingDevTestNotice.hidden = false;
}

async function runBingPageTest(page) {
  setBingDevTestNotice();
  bingTestEarnBtn.disabled = true;
  bingTestDashboardBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: 'RUN_BING_PAGE_TEST', page });
    if (!res?.ok) {
      setBingDevTestNotice(res?.error || 'Failed to start Bing page test.', 'error');
      return;
    }
    const label = page === 'earn' ? 'Earn' : 'Dashboard';
    setBingDevTestNotice(`Started ${label} page automation test.`, 'success');
  } catch (err) {
    setBingDevTestNotice(err?.message || 'Failed to start Bing page test.', 'error');
  } finally {
    const enabled = Boolean(currentState?.automation?.bing?.enabled);
    bingTestEarnBtn.disabled = !enabled;
    bingTestDashboardBtn.disabled = !enabled;
  }
}

bingTestEarnBtn.addEventListener('click', () => {
  runBingPageTest('earn');
});

bingTestDashboardBtn.addEventListener('click', () => {
  runBingPageTest('dashboard');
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

function setUpdateNotice(message = '', variant = '') {
  if (!message) {
    updateNotice.hidden = true;
    updateNotice.textContent = '';
    updateNotice.className = 'about-backup-notice';
    return;
  }
  updateNotice.textContent = message;
  updateNotice.className = `about-backup-notice ${variant === 'success' ? 'is-success' : 'is-error'}`;
  updateNotice.hidden = false;
}

function formatCheckedAt(timestamp) {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return '';
  try {
    return new Date(timestamp).toLocaleString([], {
      dateStyle: 'short',
      timeStyle: 'short'
    });
  } catch {
    return '';
  }
}

function renderUpdateState(state, transientError = '') {
  latestUpdateState = state || null;
  const hasUpdate = Boolean(state?.updateAvailable && state?.latestVersion);
  const checkedLabel = formatCheckedAt(state?.checkedAt);
  const releaseHref = state?.releaseUrl || REPO_RELEASES_URL;

  aboutUpdateDot.hidden = !hasUpdate;
  updateCurrentVer.textContent = formatCurrentVersion();
  viewReleaseLink.href = releaseHref;

  updateAvailablePill.className = 'update-ver-pill';

  if (hasUpdate) {
    updateStatusSummary.textContent = checkedLabel
      ? `New release found - Checked ${checkedLabel}`
      : 'A newer release is available on GitHub.';
    updateVersionStrip.hidden = false;
    updateCurrentPill.hidden = false;
    updateArrowIcon.hidden = false;
    updateAvailablePill.hidden = false;
    updateAvailablePill.classList.add('is-available');
    updateAvailableLabel.textContent = 'Available';
    updateAvailableVer.textContent = `v${state.latestVersion}`;
    openUpdateModalBtn.hidden = false;
  } else if (state?.status === 'up-to-date') {
    const okLabel = document.createElement('strong');
    okLabel.className = 'update-status-ok';
    okLabel.textContent = 'Up to date';
    updateStatusSummary.replaceChildren(
      okLabel,
      document.createTextNode(
        checkedLabel ? ` - Checked ${checkedLabel}` : ' with the latest release.'
      )
    );
    updateVersionStrip.hidden = true;
    openUpdateModalBtn.hidden = true;
  } else if (state?.status === 'no-releases') {
    updateStatusSummary.textContent = checkedLabel
      ? `No releases published yet - Checked ${checkedLabel}`
      : 'No releases published yet.';
    updateVersionStrip.hidden = false;
    updateCurrentPill.hidden = false;
    updateArrowIcon.hidden = true;
    updateAvailablePill.hidden = false;
    updateAvailablePill.classList.add('is-muted');
    updateAvailableLabel.textContent = 'Releases';
    updateAvailableVer.textContent = 'None yet';
    openUpdateModalBtn.hidden = true;
  } else {
    updateStatusSummary.textContent = 'Check GitHub Releases for newer versions.';
    updateVersionStrip.hidden = false;
    updateCurrentPill.hidden = false;
    updateArrowIcon.hidden = true;
    updateAvailablePill.hidden = true;
    openUpdateModalBtn.hidden = true;
  }

  setUpdateNotice(transientError, transientError ? 'error' : '');
}

function createExternalLinkIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p1.setAttribute('d', 'M7 17L17 7');
  const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p2.setAttribute('d', 'M7 7h10v10');
  svg.append(p1, p2);
  return svg;
}

function createVersionPill(label, versionText, modifierClass = '') {
  const pill = document.createElement('span');
  pill.className = `update-ver-pill${modifierClass ? ` ${modifierClass}` : ''}`;

  const lbl = document.createElement('span');
  lbl.className = 'update-ver-label';
  lbl.textContent = label;

  const val = document.createElement('strong');
  val.className = 'update-ver-value';
  val.textContent = versionText;

  pill.append(lbl, val);
  return pill;
}

function buildUpdateInstructions(kind) {
  if (kind === 'crx') {
    return {
      title: `Install ${RELEASE_ASSET_FILENAME}`,
      steps: [
        ['Open ', 'chrome://extensions', ' and turn on Developer mode.'],
        ['Drag and drop ', RELEASE_ASSET_FILENAME, ' onto the extensions page to update in-place.'],
        ['Your saved settings and data stay intact automatically.']
      ]
    };
  }
  return {
    title: `Install ${RELEASE_ZIP_FILENAME}`,
    steps: [
      ['Extract ', RELEASE_ZIP_FILENAME, ' into your Multitools folder and replace the existing files.'],
      ['Open ', 'chrome://extensions', ' with Developer mode enabled.'],
      ['Click Reload on Multitools (for an existing keyed install).'],
      ['If switching from another install type or unkeyed build, export a Settings backup first, remove the old copy, then Load unpacked.']
    ]
  };
}

function openUpdateModal(state) {
  if (!state?.latestVersion) return;

  const currentVersionLabel = formatCurrentVersion();
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const crxUrl =
    state.crxUrl ||
    state.downloadUrl ||
    (state.tagName ? buildReleaseAssetUrl(state.tagName, RELEASE_ASSET_FILENAME) : '');
  const zipUrl =
    state.zipUrl ||
    (state.tagName ? buildReleaseAssetUrl(state.tagName, RELEASE_ZIP_FILENAME) : '');
  const releaseHref = state.releaseUrl || REPO_RELEASES_URL;

  const backdrop = document.createElement('div');
  backdrop.className = 'confirm-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const card = document.createElement('div');
  card.className = 'confirm-card update-modal-card';
  card.tabIndex = -1;

  const header = document.createElement('div');
  header.className = 'update-modal-header';

  const heading = document.createElement('h3');
  heading.className = 'confirm-title';
  heading.textContent = `Update to v${state.latestVersion}`;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'update-modal-close';
  closeBtn.setAttribute('aria-label', 'Close update dialog');
  closeBtn.textContent = 'x';

  header.append(heading, closeBtn);

  const versionRow = document.createElement('div');
  versionRow.className = 'update-modal-versions';

  const pills = document.createElement('div');
  pills.className = 'update-version-pills';
  const arrow = document.createElement('span');
  arrow.className = 'update-ver-arrow';
  arrow.textContent = '->';
  pills.append(
    createVersionPill('Current', currentVersionLabel),
    arrow,
    createVersionPill('Available', `v${state.latestVersion}`, 'is-available')
  );

  const releaseAnchor = document.createElement('a');
  releaseAnchor.className = 'row-btn row-btn-link';
  releaseAnchor.href = releaseHref;
  releaseAnchor.target = '_blank';
  releaseAnchor.rel = 'noopener noreferrer';
  const releaseLabel = document.createElement('span');
  releaseLabel.textContent = 'Release';
  releaseAnchor.append(releaseLabel, createExternalLinkIcon());

  versionRow.append(pills, releaseAnchor);

  const optionsGrid = document.createElement('div');
  optionsGrid.className = 'update-modal-options';

  const statusBox = document.createElement('div');
  statusBox.className = 'update-modal-status';
  statusBox.hidden = true;

  const stepsBox = document.createElement('div');
  stepsBox.className = 'update-modal-steps';
  stepsBox.hidden = true;

  let activeDownloadId = null;
  let activeKind = null;
  let isDownloading = false;

  const makeOptionCard = ({ kind, title, badge, description, url, filename, primary }) => {
    const option = document.createElement('div');
    option.className = 'update-option-card';

    const copy = document.createElement('div');
    copy.style.display = 'flex';
    copy.style.flexDirection = 'column';
    copy.style.gap = '6px';

    const head = document.createElement('div');
    head.className = 'update-option-head';

    const titleEl = document.createElement('span');
    titleEl.className = 'update-option-title';
    titleEl.textContent = title;

    const badgeEl = document.createElement('span');
    badgeEl.className = 'update-option-badge';
    badgeEl.textContent = badge;

    head.append(titleEl, badgeEl);

    const descEl = document.createElement('p');
    descEl.className = 'update-option-desc';
    descEl.textContent = description;

    copy.append(head, descEl);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `row-btn${primary ? ' primary' : ''}`;
    btn.textContent = `Download .${kind}`;
    btn.disabled = !url;
    btn.addEventListener('click', () => startDownload(kind, url, filename));

    option.append(copy, btn);
    return { option, btn };
  };

  const crxOption = makeOptionCard({
    kind: 'crx',
    title: 'CRX Package',
    badge: 'Drag & drop',
    description: 'Drop onto extensions page. Best for Edge, Brave, or policy-enabled Chrome.',
    url: crxUrl,
    filename: RELEASE_ASSET_FILENAME,
    primary: true
  });

  const zipOption = makeOptionCard({
    kind: 'zip',
    title: 'ZIP Archive',
    badge: 'Load unpacked',
    description: 'Extract and replace your unpacked folder. Works on stock Google Chrome.',
    url: zipUrl,
    filename: RELEASE_ZIP_FILENAME,
    primary: false
  });

  optionsGrid.append(crxOption.option, zipOption.option);

  const setButtonsBusy = (busy) => {
    isDownloading = busy;
    crxOption.btn.disabled = busy || !crxUrl;
    zipOption.btn.disabled = busy || !zipUrl;
  };

  const showStatus = (message, variant = '') => {
    statusBox.textContent = message;
    statusBox.className = `update-modal-status${variant ? ` is-${variant}` : ''}`;
    statusBox.hidden = false;
  };

  const renderInstructions = (kind, downloadId) => {
    const info = buildUpdateInstructions(kind);
    stepsBox.replaceChildren();

    const titleEl = document.createElement('div');
    titleEl.className = 'update-modal-steps-title';
    titleEl.textContent = info.title;

    const listEl = document.createElement('ol');
    for (const parts of info.steps) {
      const li = document.createElement('li');
      if (parts.length === 1) {
        li.textContent = parts[0];
      } else {
        const before = document.createTextNode(parts[0]);
        const code = document.createElement('code');
        code.textContent = parts[1];
        const after = document.createTextNode(parts[2]);
        li.append(before, code, after);
      }
      listEl.appendChild(li);
    }

    const actionRow = document.createElement('div');
    actionRow.className = 'update-modal-step-actions';

    if (typeof downloadId === 'number') {
      const showBtn = document.createElement('button');
      showBtn.type = 'button';
      showBtn.className = 'row-btn';
      showBtn.textContent = 'Show in Folder';
      showBtn.addEventListener('click', () => {
        chrome.downloads.show(downloadId);
      });
      actionRow.appendChild(showBtn);
    }

    const extBtn = document.createElement('button');
    extBtn.type = 'button';
    extBtn.className = 'row-btn primary';
    extBtn.textContent = 'Open Extensions Page';
    extBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: 'chrome://extensions' }).catch(() => {});
    });
    actionRow.appendChild(extBtn);

    stepsBox.append(titleEl, listEl, actionRow);
    stepsBox.hidden = false;
  };

  const handleDownloadChanged = (delta) => {
    if (delta.id !== activeDownloadId || !delta.state?.current) return;
    if (delta.state.current === 'complete') {
      const finishedId = activeDownloadId;
      const finishedKind = activeKind;
      activeDownloadId = null;
      setButtonsBusy(false);
      const fileLabel = finishedKind === 'crx' ? RELEASE_ASSET_FILENAME : RELEASE_ZIP_FILENAME;
      showStatus(`${fileLabel} downloaded. Follow the steps below to finish updating.`, 'success');
      renderInstructions(finishedKind, finishedId);
    } else if (delta.state.current === 'interrupted') {
      activeDownloadId = null;
      setButtonsBusy(false);
      const reason = delta.error?.current === 'USER_CANCELED'
        ? 'Download canceled.'
        : 'Download failed. Please try again.';
      showStatus(reason, 'error');
    }
  };

  const startDownload = async (kind, url, filename) => {
    if (isDownloading) return;
    if (!url || !url.startsWith('https://github.com/vthiep2412/MultiTools/')) {
      showStatus('Invalid release download URL.', 'error');
      return;
    }

    setButtonsBusy(true);
    activeKind = kind;
    stepsBox.hidden = true;
    showStatus(`Downloading ${filename}...`);

    try {
      const downloadId = await chrome.downloads.download({
        url,
        filename,
        saveAs: true
      });
      activeDownloadId = downloadId;
      const [item] = await chrome.downloads.search({ id: downloadId });
      if (item?.state === 'complete') {
        handleDownloadChanged({ id: downloadId, state: { current: 'complete' } });
      } else if (item?.state === 'interrupted') {
        handleDownloadChanged({
          id: downloadId,
          state: { current: 'interrupted' },
          error: { current: item.error }
        });
      }
    } catch (err) {
      activeDownloadId = null;
      setButtonsBusy(false);
      showStatus(err?.message || `Failed to download ${filename}.`, 'error');
    }
  };

  const getFocusableElements = () =>
    Array.from(
      card.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter((el) => !el.hidden && !el.closest('[hidden]'));

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusables = getFocusableElements();
    if (!focusables.length) {
      event.preventDefault();
      card.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey) {
      if (document.activeElement === first || !card.contains(document.activeElement)) {
        event.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !card.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  };

  const close = () => {
    chrome.downloads?.onChanged?.removeListener(handleDownloadChanged);
    document.removeEventListener('keydown', handleKeyDown);
    backdrop.remove();
    if (previousFocus && previousFocus.isConnected) {
      previousFocus.focus();
    }
  };

  chrome.downloads?.onChanged?.addListener(handleDownloadChanged);
  document.addEventListener('keydown', handleKeyDown);
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });

  card.append(header, versionRow, optionsGrid, statusBox, stepsBox);
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);
  closeBtn.focus();
}

async function runUpdateCheck({ force = false } = {}) {
  if (updateCheckInFlight) return;
  updateCheckInFlight = true;
  checkUpdatesBtn.disabled = true;
  checkUpdatesBtn.textContent = 'Checking...';
  setUpdateNotice();
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'CHECK_FOR_UPDATES',
      force: Boolean(force)
    });
    renderUpdateState(res?.state || null, res?.ok ? '' : (res?.error || 'Failed to check for updates.'));
  } catch (err) {
    setUpdateNotice(err?.message || 'Failed to check for updates.', 'error');
  } finally {
    updateCheckInFlight = false;
    checkUpdatesBtn.disabled = false;
    checkUpdatesBtn.textContent = 'Check';
  }
}

checkUpdatesBtn.addEventListener('click', () => {
  runUpdateCheck({ force: true });
});

openUpdateModalBtn.addEventListener('click', () => {
  if (latestUpdateState?.updateAvailable && latestUpdateState?.latestVersion) {
    openUpdateModal(latestUpdateState);
  }
});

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
    const appliedTheme = applyTheme(currentState.theme, currentState.primaryColor);
    renderAppearanceControls(appliedTheme, currentState.primaryColor);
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
  initTabColumns();
  initAboutEasterEgg({ iconBtn: aboutIconBtn, aboutTab: tabPanels.about });
  renderAboutInfo();
  if (!resolvedManifestVersion) {
    fetchManifestVersion().then((version) => {
      if (!version) return;
      resolvedManifestVersion = version;
      renderAboutInfo();
      updateCurrentVer.textContent = formatCurrentVersion();
    });
  }
  const initialTab = window.location.hash.replace(/^#/, '');
  if (initialTab && tabPanels[initialTab]) {
    switchTab(initialTab);
  }
  currentState = await getState();
  applyTheme(currentState.theme, currentState.primaryColor);
  renderAppearanceControls(currentState.theme, currentState.primaryColor);
  renderArrangeLists();
  renderQolSwitches();
  renderAutomationSettings();
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_UPDATE_STATUS' });
    renderUpdateState(res?.state || null);
  } catch {
    renderUpdateState(null);
  }
}

const REACTIVE_SETTINGS_KEYS = [
  'enabledTools',
  'availableTools',
  'popupColumns',
  'qol',
  'automation',
  'protection',
  'showExperimental',
  'devMode'
];

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes.updateCheckState) {
    renderUpdateState(changes.updateCheckState.newValue || null);
  }

  const changedKeys = REACTIVE_SETTINGS_KEYS.filter((key) => Boolean(changes[key]));
  if (changedKeys.length === 0) return;

  if (pendingLocalWriteDepth > 0) return;

  if (currentState && performance.now() <= suppressEchoUntil) {
    const isSelfEcho = changedKeys.every((key) => {
      try {
        return JSON.stringify(changes[key].newValue) === JSON.stringify(currentState[key]);
      } catch {
        return false;
      }
    });
    if (isSelfEcho) return;
  }

  currentState = await getState();

  const arrangeChanged = Boolean(
    changes.enabledTools || changes.availableTools || changes.popupColumns || changes.automation || changes.showExperimental
  );
  const qolChanged = Boolean(
    changes.qol || changes.protection || changes.devMode || changes.showExperimental
  );
  const automationChanged = Boolean(changes.automation || changes.devMode);

  if (arrangeChanged) renderArrangeLists();
  if (qolChanged) renderQolSwitches();
  if (automationChanged) renderAutomationSettings();
});

init();
