import {
  TOOL_BY_ID,
  getState,
  initThemeController,
  setThemeToggleContent
} from '../shared/tools-registry.js';

const themeToggleBtn = document.getElementById('themeToggleBtn');
const openSettingsBtn = document.getElementById('openSettingsBtn');
const toolsContainer = document.getElementById('toolsContainer');

function renderThemeButton(theme) {
  setThemeToggleContent(themeToggleBtn, theme, false);
}

openSettingsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

async function createSoundControlCard() {
  const card = document.createElement('section');
  card.className = 'tool-card';

  const header = document.createElement('div');
  header.className = 'tool-header';

  const title = document.createElement('span');
  title.className = 'tool-title';
  title.textContent = 'Sound Control';

  const badge = document.createElement('span');
  badge.className = 'volume-badge';
  badge.textContent = '100%';

  header.append(title, badge);

  const slider = document.createElement('input');
  slider.className = 'volume-slider';
  slider.type = 'range';
  slider.min = '0';
  slider.max = '200';
  slider.step = '1';
  slider.value = '100';
  slider.setAttribute('aria-label', 'Tab volume percentage');

  const actions = document.createElement('div');
  actions.className = 'volume-actions';

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'quick-btn';
  muteBtn.textContent = 'Mute (0%)';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'quick-btn';
  resetBtn.textContent = '100%';

  const boostBtn = document.createElement('button');
  boostBtn.type = 'button';
  boostBtn.className = 'quick-btn';
  boostBtn.textContent = '200%';

  actions.append(muteBtn, resetBtn, boostBtn);

  const status = document.createElement('div');
  status.className = 'tool-status';
  status.hidden = true;

  card.append(header, slider, actions, status);

  const tab = await getActiveTab();
  if (!tab || typeof tab.id !== 'number') {
    slider.disabled = true;
    status.textContent = 'No active tab available.';
    status.hidden = false;
    return card;
  }

  const updateBadge = (vol) => {
    const val = Number(vol);
    badge.textContent = val === 0 ? 'Muted (0%)' : `${val}%`;
    badge.classList.toggle('muted', val === 0);
  };

  let pendingSend = false;
  let queuedVolume = null;

  const pushVolume = async (nextVol) => {
    const clamped = Math.max(0, Math.min(200, Math.round(Number(nextVol) || 0)));
    slider.value = String(clamped);
    updateBadge(clamped);
    queuedVolume = clamped;

    if (pendingSend) return;
    pendingSend = true;

    try {
      while (queuedVolume !== null) {
        const targetVolume = queuedVolume;
        queuedVolume = null;
        const res = await chrome.runtime.sendMessage({
          type: 'SET_TAB_VOLUME',
          tabId: tab.id,
          volume: targetVolume
        });
        if (!res?.ok) {
          status.textContent = res?.error || 'Unable to control audio on this tab.';
          status.hidden = false;
        } else {
          status.hidden = true;
        }
      }
    } catch {
      status.textContent = 'Unable to control audio on this tab.';
      status.hidden = false;
    } finally {
      pendingSend = false;
    }
  };

  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_TAB_VOLUME', tabId: tab.id });
    if (res?.ok && typeof res.volume === 'number') {
      slider.value = String(res.volume);
      updateBadge(res.volume);
    }
  } catch {
    // Keep default 100%.
  }

  slider.addEventListener('input', () => pushVolume(slider.value));
  muteBtn.addEventListener('click', () => pushVolume(0));
  resetBtn.addEventListener('click', () => pushVolume(100));
  boostBtn.addEventListener('click', () => pushVolume(200));

  return card;
}

async function renderPopupTools() {
  const state = await getState();
  const visibleToolIds = state.enabledTools.filter((id) => {
    const tool = TOOL_BY_ID[id];
    return tool && !tool.hiddenInPopup;
  });

  toolsContainer.replaceChildren();

  if (visibleToolIds.length === 0) {
    toolsContainer.hidden = true;
    document.body.classList.remove('has-tools');
    return;
  }

  toolsContainer.hidden = false;
  document.body.classList.add('has-tools');

  for (const toolId of visibleToolIds) {
    if (toolId === 'sound-control') {
      const card = await createSoundControlCard();
      toolsContainer.appendChild(card);
    }
  }
}

initThemeController(themeToggleBtn, renderThemeButton);
renderPopupTools();
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.enabledTools) {
    renderPopupTools();
  }
});
