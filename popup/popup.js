import {
  TOOL_BY_ID,
  getState,
  initThemeController,
  normalizeDomainEntry,
  setThemeToggleContent,
  syncRangeFill
} from '../shared/tools-registry.js';

const themeToggleBtn = document.getElementById('themeToggleBtn');
const openSettingsBtn = document.getElementById('openSettingsBtn');
const toolsContainer = document.getElementById('toolsContainer');
const siteProtectionBar = document.getElementById('siteProtectionBar');
const siteProtectionHost = document.getElementById('siteProtectionHost');
const siteProtectionHint = document.getElementById('siteProtectionHint');
const toggleSiteTrustBtn = document.getElementById('toggleSiteTrustBtn');

const GLOBE_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>`;
const RESET_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>`;
const JUMP_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`;
const SPEAKER_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>`;
const MUTED_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;

let soundCleanup = null;
let bingCleanup = null;

function renderThemeButton(theme) {
  setThemeToggleContent(themeToggleBtn, theme, false);
}

openSettingsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

function createFaviconElement(favIconUrl) {
  const wrap = document.createElement('span');
  wrap.className = 'tab-favicon-wrap';

  if (favIconUrl && !favIconUrl.startsWith('chrome://')) {
    const img = document.createElement('img');
    img.className = 'tab-favicon';
    img.alt = '';
    img.src = favIconUrl;
    img.addEventListener('error', () => {
      wrap.innerHTML = GLOBE_SVG;
    });
    wrap.appendChild(img);
  } else {
    wrap.innerHTML = GLOBE_SVG;
  }

  return wrap;
}

function createPlayingPill() {
  const pill = document.createElement('span');
  pill.className = 'state-pill playing';
  pill.title = 'This page is currently playing audio';

  const bars = document.createElement('span');
  bars.className = 'eq-bars';
  bars.innerHTML = '<span></span><span></span><span></span>';

  const label = document.createElement('span');
  label.textContent = 'Playing';

  pill.append(bars, label);
  return pill;
}

function formatVolumeText(volume, mono) {
  const base = volume === 0 ? 'Muted (0%)' : `${volume}%`;
  return mono ? `${base} · Mono` : base;
}

function formatCompactValue(volume, mono) {
  const base = volume === 0 ? '0%' : `${volume}%`;
  return mono ? `${base} · M` : base;
}

function getLevelHint(volume, mono) {
  if (volume === 0) return 'Captured · Muted';
  if (volume > 100) return mono ? 'Boosted + Limiter · Mono' : 'Boosted + Limiter';
  if (volume < 100) return mono ? 'Reduced · Mono' : 'Reduced';
  return mono ? '100% · Mono active' : 'Default (passthrough)';
}

function createAudioEditorControls(tabInfo, {
  isCurrent,
  hasOtherRelevantTabs,
  onDraggingChange,
  onChanged
}) {
  const root = document.createElement('div');
  root.className = 'audio-editor';

  let currentVolume = tabInfo.volume;
  let currentMono = tabInfo.mono;
  let currentChromeMuted = tabInfo.chromeMuted;
  let pendingSend = false;
  let queuedConfig = null;
  let isEditingInput = false;

  const topRow = document.createElement('div');
  topRow.className = 'editor-top-row';

  const hint = document.createElement('span');
  hint.className = 'editor-hint';

  const badgeSlot = document.createElement('span');

  const badgeBtn = document.createElement('button');
  badgeBtn.type = 'button';
  badgeBtn.className = 'volume-badge';
  badgeBtn.title = 'Click to type exact percentage (0–200)';
  badgeSlot.appendChild(badgeBtn);

  topRow.append(hint, badgeSlot);

  const sliderWrap = document.createElement('div');
  sliderWrap.className = 'slider-wrap';

  const slider = document.createElement('input');
  slider.className = 'volume-slider mt-range';
  slider.type = 'range';
  slider.min = '0';
  slider.max = '200';
  slider.step = '1';
  slider.value = String(currentVolume);
  slider.setAttribute('aria-label', `Volume percentage for ${tabInfo.title}`);
  slider.title = 'Drag, scroll wheel (±5%), or double-click for 100%';

  const scale = document.createElement('div');
  scale.className = 'slider-scale';
  scale.innerHTML = '<span>0%</span><span>100%</span><span>200%</span>';

  sliderWrap.append(slider, scale);

  const actions = document.createElement('div');
  actions.className = 'volume-actions';

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'quick-btn';
  muteBtn.textContent = '0%';
  muteBtn.title = 'Mute via volume gain (0%)';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'quick-btn';
  resetBtn.textContent = '100%';
  resetBtn.title = 'Reset volume to 100%';

  const boostBtn = document.createElement('button');
  boostBtn.type = 'button';
  boostBtn.className = 'quick-btn';
  boostBtn.textContent = '200%';
  boostBtn.title = 'Boost volume to 200%';

  const monoBtn = document.createElement('button');
  monoBtn.type = 'button';
  monoBtn.className = 'quick-btn';
  monoBtn.textContent = 'Mono';
  monoBtn.title = 'Downmix stereo to mono';

  const soloBtn = document.createElement('button');
  soloBtn.type = 'button';
  soloBtn.className = 'quick-btn';
  soloBtn.textContent = tabInfo.isSoloOwner ? 'Unsolo' : 'Solo';
  soloBtn.title = tabInfo.isSoloOwner
    ? 'Restore other muted tabs'
    : 'Mute other playing or altered tabs in this window';
  soloBtn.disabled = !tabInfo.isSoloOwner && !hasOtherRelevantTabs;

  const chromeMuteBtn = document.createElement('button');
  chromeMuteBtn.type = 'button';
  chromeMuteBtn.className = 'quick-btn icon-only';

  actions.append(muteBtn, resetBtn, boostBtn, monoBtn, soloBtn, chromeMuteBtn);

  const statusBox = document.createElement('div');
  statusBox.className = 'tool-status';
  statusBox.hidden = true;

  root.append(topRow, sliderWrap, actions, statusBox);

  const syncVisuals = () => {
    slider.value = String(currentVolume);
    syncRangeFill(slider);
    hint.textContent = getLevelHint(currentVolume, currentMono);

    badgeBtn.textContent = formatVolumeText(currentVolume, currentMono);
    badgeBtn.classList.toggle('muted', currentVolume === 0);
    badgeBtn.classList.toggle('boosted', currentVolume > 100);
    badgeBtn.classList.toggle('default-level', currentVolume === 100 && !currentMono);

    muteBtn.classList.toggle('active', currentVolume === 0);
    resetBtn.classList.toggle('active', currentVolume === 100);
    boostBtn.classList.toggle('active', currentVolume === 200);
    monoBtn.classList.toggle('active', currentMono);
    soloBtn.classList.toggle('active', tabInfo.isSoloOwner);

    chromeMuteBtn.innerHTML = currentChromeMuted ? MUTED_SVG : SPEAKER_SVG;
    chromeMuteBtn.classList.toggle('danger-active', currentChromeMuted);
    chromeMuteBtn.title = currentChromeMuted
      ? 'Unmute Chrome tab'
      : 'Mute Chrome tab (keeps slider config)';
    chromeMuteBtn.setAttribute('aria-label', chromeMuteBtn.title);

    const captureBlocked = !tabInfo.canCapture;
    slider.disabled = captureBlocked;
    muteBtn.disabled = captureBlocked;
    resetBtn.disabled = captureBlocked;
    boostBtn.disabled = captureBlocked;
    monoBtn.disabled = captureBlocked;
    badgeBtn.disabled = captureBlocked;

    if (captureBlocked) {
      showError('Browser internal pages cannot be audio-captured.');
    }
  };

  const showError = (message, showFocusFallback = false, pendingCfg = null) => {
    statusBox.replaceChildren();
    const msg = document.createElement('div');
    msg.textContent = message;
    statusBox.appendChild(msg);

    if (showFocusFallback) {
      const btnRow = document.createElement('div');
      btnRow.className = 'tool-status-actions';

      const focusApplyBtn = document.createElement('button');
      focusApplyBtn.type = 'button';
      focusApplyBtn.className = 'status-action-btn';
      focusApplyBtn.textContent = 'Focus & Apply';
      focusApplyBtn.addEventListener('click', async () => {
        const res = await chrome.runtime.sendMessage({
          type: 'FOCUS_AND_SET_AUDIO',
          tabId: tabInfo.id,
          volume: pendingCfg?.volume ?? currentVolume,
          mono: pendingCfg?.mono ?? currentMono
        });
        if (res?.ok) {
          statusBox.hidden = true;
          onChanged();
        } else {
          msg.textContent = res?.error || 'Unable to capture tab audio.';
        }
      });

      const tabMuteFallbackBtn = document.createElement('button');
      tabMuteFallbackBtn.type = 'button';
      tabMuteFallbackBtn.className = 'status-action-btn';
      tabMuteFallbackBtn.textContent = currentChromeMuted ? 'Unmute Tab' : 'Chrome Mute';
      tabMuteFallbackBtn.addEventListener('click', async () => {
        const res = await chrome.runtime.sendMessage({
          type: 'TOGGLE_CHROME_MUTE',
          tabId: tabInfo.id,
          muted: !currentChromeMuted
        });
        if (res?.ok) {
          currentChromeMuted = Boolean(res.muted);
          syncVisuals();
          onChanged();
        }
      });

      btnRow.append(focusApplyBtn, tabMuteFallbackBtn);
      statusBox.appendChild(btnRow);
    }

    statusBox.hidden = false;
  };

  const pushConfig = async (nextPartial, refreshAfter = false) => {
    if (!tabInfo.canCapture) return;
    const nextVolume =
      nextPartial.volume === undefined
        ? currentVolume
        : Math.max(0, Math.min(200, Math.round(Number(nextPartial.volume) || 0)));
    const nextMono =
      nextPartial.mono === undefined ? currentMono : Boolean(nextPartial.mono);

    currentVolume = nextVolume;
    currentMono = nextMono;
    syncVisuals();

    queuedConfig = { volume: nextVolume, mono: nextMono, refreshAfter };
    if (pendingSend) return;
    pendingSend = true;

    let shouldRefresh = false;
    try {
      while (queuedConfig !== null) {
        const target = queuedConfig;
        queuedConfig = null;
        shouldRefresh = shouldRefresh || target.refreshAfter;
        const res = await chrome.runtime.sendMessage({
          type: 'SET_TAB_AUDIO',
          tabId: tabInfo.id,
          volume: target.volume,
          mono: target.mono
        });
        if (!res?.ok) {
          showError(
            res?.error || 'Unable to control audio on this tab.',
            res?.code === 'CAPTURE_NEEDS_FOCUS' && !isCurrent,
            target
          );
        } else {
          statusBox.hidden = true;
        }
      }
    } catch {
      showError('Unable to control audio on this tab.');
    } finally {
      pendingSend = false;
      if (shouldRefresh) {
        onChanged();
      }
    }
  };

  badgeBtn.addEventListener('click', () => {
    if (isEditingInput || badgeBtn.disabled) return;
    isEditingInput = true;

    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.max = '200';
    input.value = String(currentVolume);
    input.className = 'volume-input-inline';

    const finishEdit = (commit) => {
      if (!isEditingInput) return;
      isEditingInput = false;
      const rawVal = input.value;
      badgeSlot.replaceChildren(badgeBtn);
      if (commit && rawVal.trim() !== '') {
        pushConfig({ volume: Number(rawVal) }, true);
      }
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finishEdit(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishEdit(false);
      }
    });
    input.addEventListener('blur', () => finishEdit(true));

    badgeSlot.replaceChildren(input);
    input.focus();
    input.select();
  });

  const stopDrag = () => {
    onDraggingChange(tabInfo.id, false);
  };
  slider.addEventListener('pointerdown', () => {
    onDraggingChange(tabInfo.id, true);
    window.addEventListener('pointerup', stopDrag, { once: true });
    window.addEventListener('pointercancel', stopDrag, { once: true });
  });

  slider.addEventListener('input', () => {
    pushConfig({ volume: slider.value }, false);
  });

  slider.addEventListener('change', () => {
    onDraggingChange(tabInfo.id, false);
    pushConfig({ volume: slider.value }, true);
  });

  slider.addEventListener(
    'wheel',
    (e) => {
      if (slider.disabled) return;
      e.preventDefault();
      const delta = e.deltaY < 0 || e.deltaX > 0 ? 5 : -5;
      pushConfig({ volume: currentVolume + delta }, true);
    },
    { passive: false }
  );

  slider.addEventListener('dblclick', () => {
    if (slider.disabled) return;
    pushConfig({ volume: 100 }, true);
  });

  muteBtn.addEventListener('click', () => pushConfig({ volume: 0 }, true));
  resetBtn.addEventListener('click', () => pushConfig({ volume: 100 }, true));
  boostBtn.addEventListener('click', () => pushConfig({ volume: 200 }, true));
  monoBtn.addEventListener('click', () => pushConfig({ mono: !currentMono }, true));

  soloBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'TOGGLE_SOLO', tabId: tabInfo.id });
    onChanged();
  });

  chromeMuteBtn.addEventListener('click', async () => {
    const nextMuted = !currentChromeMuted;
    const res = await chrome.runtime.sendMessage({
      type: 'TOGGLE_CHROME_MUTE',
      tabId: tabInfo.id,
      muted: nextMuted
    });
    if (res?.ok) {
      currentChromeMuted = Boolean(res.muted);
      syncVisuals();
      onChanged();
    }
  });

  syncVisuals();
  return root;
}

function createMutedIconPill(onUnmute) {
  const el = document.createElement(onUnmute ? 'button' : 'span');
  if (onUnmute) {
    el.type = 'button';
    el.title = 'Tab muted (click to unmute)';
    el.setAttribute('aria-label', 'Tab muted (click to unmute)');
    el.addEventListener('click', onUnmute);
  } else {
    el.title = 'Tab muted';
    el.setAttribute('aria-label', 'Tab muted');
  }
  el.className = 'state-pill muted icon-pill';
  el.innerHTML = MUTED_SVG;
  return el;
}

function createCurrentTabIdentity(tabInfo, { onUnmuteChrome, onResetCurrent }) {
  const row = document.createElement('div');
  row.className = 'tab-identity';
  row.title = `${tabInfo.title}\n${tabInfo.url}`;

  const favicon = createFaviconElement(tabInfo.favIconUrl);

  const meta = document.createElement('div');
  meta.className = 'tab-meta';

  const titleEl = document.createElement('div');
  titleEl.className = 'tab-title-text';
  titleEl.textContent = tabInfo.title;

  const domainEl = document.createElement('div');
  domainEl.className = 'tab-domain-text';
  domainEl.textContent = tabInfo.domain;

  meta.append(titleEl, domainEl);

  const pills = document.createElement('div');
  pills.className = 'tab-pills';

  const currentPill = document.createElement('span');
  currentPill.className = 'state-pill current';
  currentPill.textContent = 'Current';
  pills.appendChild(currentPill);

  if (tabInfo.audible) {
    pills.appendChild(createPlayingPill());
  }

  if (tabInfo.chromeMuted) {
    pills.appendChild(createMutedIconPill(onUnmuteChrome));
  }

  if (tabInfo.altered || tabInfo.chromeMuted) {
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'mini-icon-btn';
    resetBtn.innerHTML = RESET_SVG;
    resetBtn.title = 'Reset current tab to 100%';
    resetBtn.setAttribute('aria-label', 'Reset current tab to 100%');
    resetBtn.addEventListener('click', onResetCurrent);
    pills.appendChild(resetBtn);
  }

  row.append(favicon, meta, pills);
  return row;
}

async function createSoundControlCard() {
  const card = document.createElement('section');
  card.className = 'tool-card';

  let expandedTabId = null;
  let draggingTabId = null;
  let currentWindowId = null;
  let refreshTimer = null;
  let isDisposed = false;

  const header = document.createElement('div');
  header.className = 'tool-header';

  const headerLeft = document.createElement('div');
  headerLeft.className = 'tool-header-left';

  const title = document.createElement('span');
  title.className = 'tool-title';
  title.textContent = 'Sound Control';
  headerLeft.appendChild(title);

  const resetAllBtn = document.createElement('button');
  resetAllBtn.type = 'button';
  resetAllBtn.className = 'reset-all-btn';
  resetAllBtn.textContent = 'Reset All';
  resetAllBtn.title = 'Reset all altered tabs in this window to 100% and restore muted tabs';
  resetAllBtn.hidden = true;

  header.append(headerLeft, resetAllBtn);

  const currentSection = document.createElement('div');
  const otherSection = document.createElement('div');
  otherSection.className = 'other-pages-section';

  card.append(header, currentSection, otherSection);

  const renderOverview = async () => {
    if (isDisposed || draggingTabId !== null) return;
    if (card.querySelector('.volume-input-inline')) return;

    try {
      if (currentWindowId === null) {
        const win = await chrome.windows.getCurrent();
        currentWindowId = win?.id ?? null;
      }

      const overview = await chrome.runtime.sendMessage({
        type: 'GET_AUDIO_OVERVIEW',
        windowId: currentWindowId
      });
      if (!overview?.ok || isDisposed || draggingTabId !== null) return;
      if (card.querySelector('.volume-input-inline')) return;

      const { activeTab, otherTabs, alteredCount, playingCount, soloOwnerTabId } = overview;

      resetAllBtn.hidden = alteredCount === 0 && soloOwnerTabId === null;

      currentSection.replaceChildren();
      if (!activeTab) {
        const emptyCurrent = document.createElement('div');
        emptyCurrent.className = 'other-pages-empty';
        emptyCurrent.textContent = 'No active tab available.';
        currentSection.appendChild(emptyCurrent);
      } else {
        const hasOtherRelevant = otherTabs.some((t) => t.audible || t.altered);
        const identity = createCurrentTabIdentity(activeTab, {
          onUnmuteChrome: async () => {
            await chrome.runtime.sendMessage({
              type: 'TOGGLE_CHROME_MUTE',
              tabId: activeTab.id,
              muted: false
            });
            scheduleRefresh(true);
          },
          onResetCurrent: async () => {
            const tasks = [];
            if (activeTab.altered) {
              tasks.push(
                chrome.runtime.sendMessage({
                  type: 'SET_TAB_AUDIO',
                  tabId: activeTab.id,
                  volume: 100,
                  mono: false
                })
              );
            }
            if (activeTab.chromeMuted) {
              tasks.push(
                chrome.runtime.sendMessage({
                  type: 'TOGGLE_CHROME_MUTE',
                  tabId: activeTab.id,
                  muted: false
                })
              );
            }
            await Promise.all(tasks);
            scheduleRefresh(true);
          }
        });
        const editor = createAudioEditorControls(activeTab, {
          isCurrent: true,
          hasOtherRelevantTabs: hasOtherRelevant,
          onDraggingChange: (id, active) => {
            draggingTabId = active ? id : null;
          },
          onChanged: () => scheduleRefresh(true)
        });
        currentSection.append(identity, editor);
      }

      otherSection.replaceChildren();
      const otherHeader = document.createElement('div');
      otherHeader.className = 'other-pages-header';

      const otherTitle = document.createElement('span');
      otherTitle.className = 'other-pages-title';
      otherTitle.textContent = `Other Pages (${otherTabs.length})`;

      const summaryParts = [];
      const otherPlaying = otherTabs.filter((t) => t.audible).length;
      const otherAltered = otherTabs.filter((t) => t.altered).length;
      if (otherPlaying > 0) summaryParts.push(`${otherPlaying} playing`);
      if (otherAltered > 0) summaryParts.push(`${otherAltered} altered`);

      const otherSummary = document.createElement('span');
      otherSummary.className = 'other-pages-summary';
      otherSummary.textContent =
        summaryParts.length > 0
          ? summaryParts.join(' · ')
          : playingCount > 0
            ? 'Current playing'
            : '';

      otherHeader.append(otherTitle, otherSummary);
      otherSection.appendChild(otherHeader);

      if (otherTabs.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'other-pages-empty';
        empty.textContent = 'No other pages playing audio or altered.';
        otherSection.appendChild(empty);
        expandedTabId = null;
        return;
      }

      if (expandedTabId !== null && !otherTabs.some((t) => t.id === expandedTabId)) {
        expandedTabId = null;
      }

      const list = document.createElement('div');
      list.className = 'other-pages-list';

      for (const tabItem of otherTabs) {
        const isExpanded = expandedTabId === tabItem.id;
        const itemEl = document.createElement('div');
        itemEl.className = `audio-tab-item${isExpanded ? ' expanded' : ''}`;

        const row = document.createElement('div');
        row.className = 'audio-tab-row';
        row.setAttribute('role', 'button');
        row.setAttribute('tabindex', '0');
        row.setAttribute('aria-expanded', String(isExpanded));
        row.title = `${tabItem.title}\nClick to edit audio config`;

        const favicon = createFaviconElement(tabItem.favIconUrl);

        const info = document.createElement('div');
        info.className = 'audio-tab-row-info';

        const rowTop = document.createElement('div');
        rowTop.className = 'audio-tab-row-top';

        const rowTitle = document.createElement('span');
        rowTitle.className = 'audio-tab-row-title';
        rowTitle.textContent = tabItem.title;
        rowTop.appendChild(rowTitle);

        const rowSub = document.createElement('div');
        rowSub.className = 'audio-tab-row-sub';

        const domainSpan = document.createElement('span');
        domainSpan.className = 'audio-tab-row-domain';
        domainSpan.textContent = tabItem.domain;
        rowSub.appendChild(domainSpan);

        if (tabItem.audible) {
          rowSub.appendChild(createPlayingPill());
        } else if (tabItem.altered) {
          const pausedPill = document.createElement('span');
          pausedPill.className = 'state-pill altered';
          pausedPill.textContent = 'Altered · Silent';
          pausedPill.title = 'Audio paused — remains listed until reset to 100%';
          rowSub.appendChild(pausedPill);
        }

        if (tabItem.chromeMuted) {
          rowSub.appendChild(createMutedIconPill());
        }

        info.append(rowTop, rowSub);

        const right = document.createElement('div');
        right.className = 'audio-tab-row-right';

        const valuePill = document.createElement('span');
        valuePill.className = 'row-value-pill';
        if (tabItem.altered) {
          valuePill.classList.add(
            tabItem.volume === 0 ? 'muted' : tabItem.volume > 100 ? 'boosted' : 'altered'
          );
        }
        valuePill.textContent = formatCompactValue(tabItem.volume, tabItem.mono);
        right.appendChild(valuePill);

        if (tabItem.altered) {
          const quickResetBtn = document.createElement('button');
          quickResetBtn.type = 'button';
          quickResetBtn.className = 'mini-icon-btn';
          quickResetBtn.innerHTML = RESET_SVG;
          quickResetBtn.title = 'Reset back to 100%';
          quickResetBtn.setAttribute('aria-label', 'Reset back to 100%');
          quickResetBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            await chrome.runtime.sendMessage({
              type: 'SET_TAB_AUDIO',
              tabId: tabItem.id,
              volume: 100,
              mono: false
            });
            scheduleRefresh(true);
          });
          right.appendChild(quickResetBtn);
        }

        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'mini-icon-btn';
        jumpBtn.innerHTML = JUMP_SVG;
        jumpBtn.title = 'Switch to this tab';
        jumpBtn.setAttribute('aria-label', 'Switch to this tab');
        jumpBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await chrome.tabs.update(tabItem.id, { active: true });
          scheduleRefresh(true);
        });
        right.appendChild(jumpBtn);

        row.append(favicon, info, right);

        const toggleExpand = () => {
          expandedTabId = expandedTabId === tabItem.id ? null : tabItem.id;
          renderOverview();
        };
        row.addEventListener('click', toggleExpand);
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleExpand();
          }
        });

        itemEl.appendChild(row);

        if (isExpanded) {
          const drawer = document.createElement('div');
          drawer.className = 'audio-tab-drawer';

          const otherRelevantForItem =
            Boolean(activeTab && (activeTab.audible || activeTab.altered)) ||
            otherTabs.some((t) => t.id !== tabItem.id && (t.audible || t.altered));

          const editor = createAudioEditorControls(tabItem, {
            isCurrent: false,
            hasOtherRelevantTabs: otherRelevantForItem,
            onDraggingChange: (id, active) => {
              draggingTabId = active ? id : null;
            },
            onChanged: () => scheduleRefresh(true)
          });

          const footer = document.createElement('div');
          footer.className = 'drawer-footer-row';

          const focusTabBtn = document.createElement('button');
          focusTabBtn.type = 'button';
          focusTabBtn.className = 'drawer-link-btn';
          focusTabBtn.innerHTML = `${JUMP_SVG}<span>Switch to Tab</span>`;
          focusTabBtn.addEventListener('click', async () => {
            await chrome.tabs.update(tabItem.id, { active: true });
            scheduleRefresh(true);
          });

          footer.appendChild(focusTabBtn);
          drawer.append(editor, footer);
          itemEl.appendChild(drawer);
        }

        list.appendChild(itemEl);
      }

      otherSection.appendChild(list);
    } catch {
      // Ignore transient popup close or background wakeup errors.
    }
  };

  const scheduleRefresh = (immediate = false) => {
    if (isDisposed) return;
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    if (immediate) {
      renderOverview();
      return;
    }
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      renderOverview();
    }, 60);
  };

  resetAllBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({
      type: 'RESET_ALL_AUDIO',
      windowId: currentWindowId
    });
    expandedTabId = null;
    scheduleRefresh(true);
  });

  const onTabUpdated = (_tabId, changeInfo, tab) => {
    if (currentWindowId !== null && tab.windowId !== currentWindowId) return;
    if (
      changeInfo.audible !== undefined ||
      changeInfo.mutedInfo !== undefined ||
      changeInfo.title !== undefined ||
      changeInfo.favIconUrl !== undefined ||
      changeInfo.discarded !== undefined ||
      changeInfo.status === 'complete'
    ) {
      scheduleRefresh(false);
    }
  };

  const onTabRemoved = (_tabId, removeInfo) => {
    if (currentWindowId !== null && removeInfo.windowId !== currentWindowId) return;
    scheduleRefresh(false);
  };

  const onTabCreated = (tab) => {
    if (currentWindowId !== null && tab.windowId !== currentWindowId) return;
    scheduleRefresh(false);
  };

  const onTabActivated = (activeInfo) => {
    if (currentWindowId !== null && activeInfo.windowId !== currentWindowId) return;
    scheduleRefresh(true);
  };

  const onStorageChanged = (changes, areaName) => {
    if (areaName === 'session' && (changes.tabVolumes || changes.soloState)) {
      scheduleRefresh(false);
    }
  };

  chrome.tabs.onUpdated.addListener(onTabUpdated);
  chrome.tabs.onRemoved.addListener(onTabRemoved);
  chrome.tabs.onCreated.addListener(onTabCreated);
  chrome.tabs.onActivated.addListener(onTabActivated);
  chrome.storage.onChanged.addListener(onStorageChanged);

  const cleanup = () => {
    isDisposed = true;
    if (refreshTimer) clearTimeout(refreshTimer);
    chrome.tabs.onUpdated.removeListener(onTabUpdated);
    chrome.tabs.onRemoved.removeListener(onTabRemoved);
    chrome.tabs.onCreated.removeListener(onTabCreated);
    chrome.tabs.onActivated.removeListener(onTabActivated);
    chrome.storage.onChanged.removeListener(onStorageChanged);
  };

  await renderOverview();
  return { card, cleanup };
}

async function createBingAutomateCard() {
  const card = document.createElement('section');
  card.className = 'tool-card';

  const header = document.createElement('div');
  header.className = 'tool-header';

  const title = document.createElement('span');
  title.className = 'tool-title';
  title.textContent = 'Bing Automate';

  const statusPill = document.createElement('span');
  statusPill.className = 'automation-status-pill';
  statusPill.textContent = 'Idle';

  header.append(title, statusPill);

  const infoGrid = document.createElement('div');
  infoGrid.className = 'automation-info-grid';

  const createInfoItem = (labelText) => {
    const item = document.createElement('div');
    item.className = 'automation-info-item';
    const label = document.createElement('span');
    label.className = 'automation-info-label';
    label.textContent = labelText;
    const value = document.createElement('span');
    value.className = 'automation-info-value';
    item.append(label, value);
    return { item, value };
  };

  const searchesInfo = createInfoItem('Searches left');
  const waitInfo = createInfoItem('Turn wait');
  const scheduleInfo = createInfoItem('Schedule');
  const lastRunInfo = createInfoItem('Last run');
  infoGrid.append(
    searchesInfo.item,
    waitInfo.item,
    scheduleInfo.item,
    lastRunInfo.item
  );

  const actions = document.createElement('div');
  actions.className = 'automation-actions';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'quick-btn active automation-btn';
  toggleBtn.textContent = 'Run Automation';

  const rewardsBtn = document.createElement('button');
  rewardsBtn.type = 'button';
  rewardsBtn.className = 'quick-btn automation-btn';
  rewardsBtn.textContent = 'Open Rewards';

  let currentRunning = false;
  let currentNextTurnAt = null;

  const formatLastRun = (meta) => {
    if (!meta || !meta.lastRunAt) return 'Never';
    const date = new Date(meta.lastRunAt);
    if (Number.isNaN(date.getTime())) return 'Never';
    const now = new Date();
    const isToday =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dayPrefix = isToday
      ? 'Today'
      : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    const sourceLabel = meta.lastRunType === 'scheduled' ? 'Auto' : 'Manual';
    return `${dayPrefix} ${timeStr} (${sourceLabel})`;
  };

  const updateCountdownUi = () => {
    if (!currentRunning || typeof currentNextTurnAt !== 'number') {
      waitInfo.value.textContent = '--';
      return;
    }
    const secondsLeft = Math.max(0, Math.ceil((currentNextTurnAt - Date.now()) / 1000));
    waitInfo.value.textContent = `${secondsLeft}s`;
  };

  const syncRuntimeUi = async () => {
    const data = await chrome.storage.local.get([
      'bingAutomationRuntime',
      'bingAutomationMeta',
      'automation'
    ]);
    const rt = data.bingAutomationRuntime || {};
    const meta = data.bingAutomationMeta || {};
    const bingCfg = data.automation?.bing || {};
    const running = Boolean(rt.running);
    const remaining = Array.isArray(rt.searches) ? rt.searches.length : 0;

    currentRunning = running;
    currentNextTurnAt = typeof rt.nextTurnAt === 'number' ? rt.nextTurnAt : null;

    statusPill.classList.toggle('running', running);
    statusPill.textContent = running ? 'Running' : 'Idle';

    searchesInfo.value.textContent = running ? String(remaining) : '--';
    scheduleInfo.value.textContent = bingCfg.scheduleEnabled
      ? `Daily ${bingCfg.scheduleTime || '09:00'}`
      : 'Off';
    lastRunInfo.value.textContent = formatLastRun(meta);
    updateCountdownUi();

    toggleBtn.className = running
      ? 'quick-btn danger-active automation-btn'
      : 'quick-btn active automation-btn';
    toggleBtn.textContent = running ? 'Stop Automation' : 'Run Automation';
    toggleBtn.disabled = false;
  };

  toggleBtn.addEventListener('click', async () => {
    toggleBtn.disabled = true;
    try {
      await chrome.runtime.sendMessage({
        type: currentRunning ? 'STOP_BING_AUTOMATION' : 'RUN_BING_AUTOMATION'
      });
    } finally {
      await syncRuntimeUi();
    }
  });

  rewardsBtn.addEventListener('click', async () => {
    await chrome.tabs.create({ url: 'https://rewards.bing.com', active: true });
  });

  const onStorageChanged = (changes, areaName) => {
    if (
      areaName === 'local' &&
      (changes.bingAutomationRuntime || changes.bingAutomationMeta || changes.automation)
    ) {
      syncRuntimeUi();
    }
  };
  chrome.storage.onChanged.addListener(onStorageChanged);

  const countdownTimer = setInterval(updateCountdownUi, 1000);

  actions.append(toggleBtn, rewardsBtn);
  card.append(header, infoGrid, actions);
  await syncRuntimeUi();

  return {
    card,
    cleanup: () => {
      clearInterval(countdownTimer);
      chrome.storage.onChanged.removeListener(onStorageChanged);
    }
  };
}

async function renderPopupTools() {
  if (soundCleanup) {
    soundCleanup();
    soundCleanup = null;
  }
  if (bingCleanup) {
    bingCleanup();
    bingCleanup = null;
  }

  const state = await getState();
  const visibleToolIds = state.enabledTools.filter((id) => {
    const tool = TOOL_BY_ID[id];
    if (!tool || tool.hiddenInPopup) return false;
    if (id === 'bing-automate') {
      return Boolean(state.automation?.bing?.enabled);
    }
    return true;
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
      const { card, cleanup } = await createSoundControlCard();
      soundCleanup = cleanup;
      toolsContainer.appendChild(card);
    } else if (toolId === 'bing-automate') {
      const { card, cleanup } = await createBingAutomateCard();
      bingCleanup = cleanup;
      toolsContainer.appendChild(card);
    }
  }
}

let activeSiteHost = '';
let matchedAllowlistEntry = '';

function findMatchingAllowlistEntry(host, allowlist) {
  if (!host || !Array.isArray(allowlist)) return '';
  return allowlist.find((entry) => host === entry || host.endsWith(`.${entry}`)) || '';
}

async function renderSiteProtectionBar(showReloadHint = false) {
  try {
    const [tabs, state] = await Promise.all([
      chrome.tabs.query({ active: true, lastFocusedWindow: true }),
      getState()
    ]);
    const tab = tabs[0];
    if (!tab?.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) {
      activeSiteHost = '';
      matchedAllowlistEntry = '';
      siteProtectionBar.hidden = true;
      return;
    }

    activeSiteHost = normalizeDomainEntry(tab.url);
    if (!activeSiteHost) {
      siteProtectionBar.hidden = true;
      return;
    }

    const allowlist = state.protection?.protectionAllowlist || [];
    matchedAllowlistEntry = findMatchingAllowlistEntry(activeSiteHost, allowlist);
    const isPaused = Boolean(matchedAllowlistEntry);

    siteProtectionHost.textContent = activeSiteHost;
    toggleSiteTrustBtn.textContent = isPaused ? 'Paused' : 'Protected';
    toggleSiteTrustBtn.className = `site-trust-btn ${isPaused ? 'trusted' : 'protected'}`;
    toggleSiteTrustBtn.title = isPaused
      ? `Click to resume protection (currently trusts ${matchedAllowlistEntry})`
      : `Click to pause protection on ${activeSiteHost}`;
    siteProtectionHint.hidden = !showReloadHint;
    siteProtectionBar.hidden = false;
  } catch {
    siteProtectionBar.hidden = true;
  }
}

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

toggleSiteTrustBtn.addEventListener('click', async () => {
  if (!activeSiteHost) return;
  const isPaused = Boolean(matchedAllowlistEntry);
  if (!isPaused) {
    const confirmed = await openConfirmModal({
      title: `Pause protection on ${activeSiteHost}?`,
      description: 'Fingerprint blending and page input guards will be disabled on this site.',
      confirmLabel: 'Pause Protection'
    });
    if (!confirmed) return;
  }
  toggleSiteTrustBtn.disabled = true;
  try {
    await chrome.runtime.sendMessage({
      type: 'SET_SITE_TRUST',
      hostname: isPaused ? matchedAllowlistEntry : activeSiteHost,
      trusted: !isPaused
    });
    await renderSiteProtectionBar(true);
  } finally {
    toggleSiteTrustBtn.disabled = false;
  }
});

initThemeController(themeToggleBtn, renderThemeButton);
renderPopupTools();
renderSiteProtectionBar();
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && (changes.enabledTools || changes.automation)) {
    renderPopupTools();
  }
  if (areaName === 'local' && changes.protection) {
    renderSiteProtectionBar(false);
  }
});
