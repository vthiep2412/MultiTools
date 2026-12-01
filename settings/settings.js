import {
  TOOL_BY_ID,
  getState,
  initThemeController,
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
const protectionNotice = document.getElementById('protectionNotice');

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

function renderQolSwitches() {
  if (!currentState) return;
  spotifyToggle.checked = currentState.qol.spotifyUnlocker;
  tabFreezeToggle.checked = currentState.qol.tabFreezeMenu;
  unicodeWarningToggle.checked = currentState.protection.unicodeDomainWarning;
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

unicodeWarningToggle.addEventListener('change', async () => {
  protectionNotice.hidden = true;
  try {
    currentState = await saveState({
      protection: { unicodeDomainWarning: unicodeWarningToggle.checked }
    });
  } catch {
    protectionNotice.textContent = 'Extension was reloaded. Refresh this Settings page and try again.';
    protectionNotice.hidden = false;
  }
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
