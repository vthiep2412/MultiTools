import {
  FINGERPRINT_OPTION_META,
  FINGERPRINT_PRESETS,
  TOOL_BY_ID,
  getState,
  initThemeController,
  normalizeDomainEntry,
  resolveFingerprintOptions,
  saveState,
  setThemeToggleContent
} from '../shared/tools-registry.js';

const navButtons = Array.from(document.querySelectorAll('.nav-item'));
const tabPanels = {
  arrange: document.getElementById('tab-arrange'),
  qol: document.getElementById('tab-qol'),
  protection: document.getElementById('tab-protection')
};

const themeToggleBtn = document.getElementById('themeToggleBtn');
const enabledListEl = document.getElementById('enabledList');
const availableListEl = document.getElementById('availableList');
const enabledCountEl = document.getElementById('enabledCount');
const availableCountEl = document.getElementById('availableCount');

const spotifyToggle = document.getElementById('spotifyUnlockerToggle');
const tabFreezeToggle = document.getElementById('tabFreezeToggle');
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

const allowlistCountEl = document.getElementById('allowlistCount');
const allowlistInput = document.getElementById('allowlistInput');
const addAllowlistBtn = document.getElementById('addAllowlistBtn');
const allowlistNotice = document.getElementById('allowlistNotice');
const allowlistChipsEl = document.getElementById('allowlistChips');
const formTargetsRow = document.getElementById('formTargetsRow');
const formTargetsCountEl = document.getElementById('formTargetsCount');
const clearFormTargetsBtn = document.getElementById('clearFormTargetsBtn');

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
    zoneEl.appendChild(createToolRow(toolId, zoneName, index, toolIds.length));
  });
}

function renderArrangeLists() {
  if (!currentState) return;
  enabledCountEl.textContent = String(currentState.enabledTools.length);
  availableCountEl.textContent = String(currentState.availableTools.length);

  renderZone(
    enabledListEl,
    currentState.enabledTools,
    'enabled',
    'Drag tools here or click Add below to show them in the popup.'
  );
  renderZone(
    availableListEl,
    currentState.availableTools,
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

function renderAllowlist() {
  if (!currentState) return;
  const list = currentState.protection.protectionAllowlist || [];
  allowlistCountEl.textContent = String(list.length);
  allowlistChipsEl.replaceChildren();

  if (list.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'qol-desc';
    empty.textContent = 'No trusted sites added.';
    allowlistChipsEl.appendChild(empty);
  } else {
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
      removeBtn.addEventListener('click', () => {
        const nextList = list.filter((item) => item !== host);
        saveProtectionAndSync({ protectionAllowlist: nextList });
      });

      chip.append(label, removeBtn);
      allowlistChipsEl.appendChild(chip);
    }
  }

  const formTargets = currentState.protection.allowedFormTargets || [];
  formTargetsRow.hidden = formTargets.length === 0;
  if (formTargets.length > 0) {
    formTargetsCountEl.textContent = `${formTargets.length} cross-origin form destination${formTargets.length === 1 ? '' : 's'} allowed.`;
  }
}

function renderQolSwitches() {
  if (!currentState) return;
  spotifyToggle.checked = currentState.qol.spotifyUnlocker;
  tabFreezeToggle.checked = currentState.qol.tabFreezeMenu;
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
  renderAllowlist();
}

async function saveProtectionAndSync(protectionPartial, syncScripts = true) {
  protectionNotice.hidden = true;
  try {
    currentState = await saveState({ protection: protectionPartial });
    renderQolSwitches();
    if (syncScripts) {
      await chrome.runtime.sendMessage({ type: 'SYNC_PROTECTION' });
    }
  } catch {
    protectionNotice.textContent = 'Extension was reloaded. Refresh this Settings page and try again.';
    protectionNotice.hidden = false;
  }
}

spotifyToggle.addEventListener('change', async () => {
  try {
    currentState = await saveState({
      qol: { spotifyUnlocker: spotifyToggle.checked }
    });
    await chrome.runtime.sendMessage({ type: 'SYNC_QOL' });
  } catch {
    tabFreezeNotice.textContent = 'Extension was reloaded. Refresh this Settings page and try again.';
    tabFreezeNotice.hidden = false;
  }
});

tabFreezeToggle.addEventListener('change', async () => {
  tabFreezeNotice.hidden = true;
  try {
    currentState = await saveState({
      qol: { tabFreezeMenu: tabFreezeToggle.checked }
    });
    const res = await chrome.runtime.sendMessage({ type: 'SYNC_QOL' });
    if (tabFreezeToggle.checked && res?.tabMenuResult) {
      if (!res.tabMenuResult.ok) {
        tabFreezeNotice.textContent = 'Tab right-click menu is unavailable in this browser version.';
        tabFreezeNotice.hidden = false;
      } else if (!res.tabMenuResult.hasTabContext) {
        tabFreezeNotice.textContent = 'Tab strip menu is not supported in this browser; added to extension icon right-click instead.';
        tabFreezeNotice.hidden = false;
      }
    }
  } catch {
    tabFreezeNotice.textContent = 'Extension was reloaded. Refresh this Settings page and try again.';
    tabFreezeNotice.hidden = false;
  }
});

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

async function init() {
  currentState = await getState();
  renderArrangeLists();
  renderQolSwitches();
}

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes.enabledTools || changes.availableTools || changes.qol || changes.protection) {
    currentState = await getState();
    renderArrangeLists();
    renderQolSwitches();
  }
});

init();
