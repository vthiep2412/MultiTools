const STORAGE_KEY = 'toolInspectorState';
const DEFAULT_COLORS = ['#4F8CFF', '#FB923C', '#34D399', '#A78BFA', '#EF5F5F'];
const COLOR_FORMATS = ['HEX', 'RGB', 'HSL'];

const EYEDROPPER_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 22 1-1h3l9-9"></path><path d="M3 21v-3l9-9"></path><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"></path></svg>`;

function normalizeHex(raw) {
  const match = String(raw || '').trim().match(/^#?([0-9a-f]{6})$/i);
  return match ? `#${match[1].toUpperCase()}` : '#4F8CFF';
}

function hexToRgb(hex) {
  const clean = normalizeHex(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }

  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

function formatColorValue(hex, format) {
  const normalized = normalizeHex(hex);
  const [r, g, b] = hexToRgb(normalized);
  if (format === 'RGB') return `rgb(${r}, ${g}, ${b})`;
  if (format === 'HSL') return rgbToHsl(r, g, b);
  return normalized;
}

function normalizeInspectorState(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const recentColors = Array.isArray(data.recentColors)
    ? data.recentColors.map(normalizeHex).filter((v, idx, arr) => arr.indexOf(v) === idx).slice(0, 6)
    : [...DEFAULT_COLORS];
  const currentColor = normalizeHex(data.currentColor || recentColors[0] || DEFAULT_COLORS[0]);
  const format = COLOR_FORMATS.includes(data.format) ? data.format : 'HEX';
  const lastElement = data.lastElement && typeof data.lastElement === 'object' ? data.lastElement : null;
  return {
    currentColor,
    recentColors: recentColors.length > 0 ? recentColors : [...DEFAULT_COLORS],
    format,
    lastElement
  };
}

async function readInspectorState() {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  return normalizeInspectorState(res?.[STORAGE_KEY]);
}

async function writeInspectorState(patch) {
  const current = await readInspectorState();
  const next = normalizeInspectorState({ ...current, ...patch });
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  return next;
}

/**
 * Builds the interactive Color & Font Inspector popup card.
 */
export async function createColorFontInspectorCard() {
  const card = document.createElement('section');
  card.className = 'tool-card';

  let state = await readInspectorState();
  let statusMessage = '';
  let statusKind = 'neutral';
  let statusTimer = null;
  let copyColorTimer = null;
  let copyCssTimer = null;

  const header = document.createElement('div');
  header.className = 'tool-header';
  const headerLeft = document.createElement('div');
  headerLeft.className = 'tool-header-left';
  const title = document.createElement('span');
  title.className = 'tool-title';
  title.textContent = 'Color & Font Inspector';
  const statusPill = document.createElement('span');
  statusPill.className = 'state-pill neutral';
  statusPill.hidden = true;
  headerLeft.append(title, statusPill);

  const formatBtn = document.createElement('button');
  formatBtn.className = 'reset-all-btn';
  formatBtn.type = 'button';
  header.append(headerLeft, formatBtn);

  const stack = document.createElement('div');
  stack.className = 'inspector-stack';

  // Color Picker panel
  const colorPanel = document.createElement('div');
  colorPanel.className = 'inspector-panel';

  const colorHead = document.createElement('div');
  colorHead.className = 'inspector-panel-head';
  const colorLabel = document.createElement('span');
  colorLabel.className = 'inspector-panel-label';
  colorLabel.textContent = 'Color Picker';

  const pickBtn = document.createElement('button');
  pickBtn.className = 'mini-icon-btn';
  pickBtn.type = 'button';
  pickBtn.title = 'Pick pixel color from screen';
  pickBtn.innerHTML = EYEDROPPER_SVG;
  colorHead.append(colorLabel, pickBtn);

  const colorReadoutRow = document.createElement('div');
  colorReadoutRow.className = 'color-readout-row';

  const swatchBox = document.createElement('div');
  swatchBox.className = 'color-swatch-box';

  const colorCodeBox = document.createElement('div');
  colorCodeBox.className = 'color-code-box';

  const colorCodeText = document.createElement('span');
  colorCodeText.className = 'color-code-text';

  const copyColorBtn = document.createElement('button');
  copyColorBtn.className = 'reset-all-btn';
  copyColorBtn.type = 'button';
  copyColorBtn.textContent = 'Copy';

  colorCodeBox.append(colorCodeText, copyColorBtn);
  colorReadoutRow.append(swatchBox, colorCodeBox);

  const historyRow = document.createElement('div');
  historyRow.className = 'swatch-history-row';
  const historyLabel = document.createElement('span');
  historyLabel.className = 'automation-info-label';
  historyLabel.textContent = 'Recent';
  const historyDots = document.createElement('div');
  historyDots.className = 'swatch-dots';
  historyRow.append(historyLabel, historyDots);

  colorPanel.append(colorHead, colorReadoutRow, historyRow);

  // Font & Spacing panel
  const fontPanel = document.createElement('div');
  fontPanel.className = 'inspector-panel';

  const fontHead = document.createElement('div');
  fontHead.className = 'inspector-panel-head';
  const fontLabel = document.createElement('span');
  fontLabel.className = 'inspector-panel-label';
  fontLabel.textContent = 'Font & Spacing';

  const inspectPageBtn = document.createElement('button');
  inspectPageBtn.className = 'state-pill current';
  inspectPageBtn.type = 'button';
  inspectPageBtn.textContent = 'Inspect Page';
  fontHead.append(fontLabel, inspectPageBtn);

  const fontGrid = document.createElement('div');
  fontGrid.className = 'inspector-info-grid';

  const makeTile = (labelText) => {
    const tile = document.createElement('div');
    tile.className = 'inspector-info-tile';
    const label = document.createElement('span');
    label.className = 'automation-info-label';
    label.textContent = labelText;
    const value = document.createElement('span');
    value.className = 'automation-info-value';
    value.textContent = '--';
    tile.append(label, value);
    return { tile, value };
  };

  const fontTile = makeTile('Font');
  const sizeTile = makeTile('Size / Line');
  const padTile = makeTile('Padding');
  const contrastTile = makeTile('Contrast');
  fontGrid.append(fontTile.tile, sizeTile.tile, padTile.tile, contrastTile.tile);

  const fontActions = document.createElement('div');
  fontActions.className = 'inspector-actions';

  const useTextColorBtn = document.createElement('button');
  useTextColorBtn.className = 'quick-btn';
  useTextColorBtn.type = 'button';
  useTextColorBtn.textContent = 'Use Text Color';

  const copyCssBtn = document.createElement('button');
  copyCssBtn.className = 'quick-btn';
  copyCssBtn.type = 'button';
  copyCssBtn.textContent = 'Copy CSS';

  fontActions.append(useTextColorBtn, copyCssBtn);
  fontPanel.append(fontHead, fontGrid, fontActions);

  stack.append(colorPanel, fontPanel);
  card.append(header, stack);

  const setTransientStatus = (msg, kind = 'neutral') => {
    statusMessage = msg;
    statusKind = kind;
    statusPill.hidden = !msg;
    statusPill.textContent = msg;
    statusPill.className = `state-pill ${statusKind}`;
    clearTimeout(statusTimer);
    if (msg) {
      statusTimer = setTimeout(() => {
        statusMessage = '';
        statusPill.hidden = true;
      }, 2200);
    }
  };

  const render = () => {
    formatBtn.textContent = state.format;
    swatchBox.style.background = state.currentColor;
    colorCodeText.textContent = formatColorValue(state.currentColor, state.format);

    historyDots.replaceChildren();
    for (const hex of state.recentColors) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `swatch-dot${hex === state.currentColor ? ' active' : ''}`;
      dot.style.background = hex;
      dot.title = hex;
      dot.addEventListener('click', async () => {
        state = await writeInspectorState({ currentColor: hex });
        render();
      });
      historyDots.appendChild(dot);
    }

    const elem = state.lastElement;
    fontTile.value.textContent = elem ? `${elem.fontFamily} · ${elem.fontWeight}` : 'Click Inspect Page';
    sizeTile.value.textContent = elem ? `${elem.fontSize} / ${elem.lineHeight}` : '--';
    padTile.value.textContent = elem ? elem.padding : '--';
    contrastTile.value.textContent = elem ? elem.contrastLabel : '--';

    useTextColorBtn.disabled = !elem?.textColorHex;
    copyCssBtn.disabled = !elem?.cssText;
    if (!statusMessage) {
      statusPill.hidden = true;
    }
  };

  formatBtn.addEventListener('click', async () => {
    const nextIdx = (COLOR_FORMATS.indexOf(state.format) + 1) % COLOR_FORMATS.length;
    state = await writeInspectorState({ format: COLOR_FORMATS[nextIdx] });
    render();
  });

  pickBtn.addEventListener('click', async () => {
    if (typeof window.EyeDropper !== 'function') {
      setTransientStatus('Unsupported', 'muted');
      return;
    }
    try {
      const result = await new window.EyeDropper().open();
      const hex = normalizeHex(result?.sRGBHex);
      const nextRecent = [hex, ...state.recentColors.filter((c) => c !== hex)].slice(0, 6);
      state = await writeInspectorState({ currentColor: hex, recentColors: nextRecent });
      render();
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setTransientStatus('Cancelled', 'neutral');
      }
    }
  });

  copyColorBtn.addEventListener('click', async () => {
    const text = formatColorValue(state.currentColor, state.format);
    try {
      await navigator.clipboard.writeText(text);
      copyColorBtn.textContent = 'Copied';
    } catch {
      copyColorBtn.textContent = 'Failed';
    }
    clearTimeout(copyColorTimer);
    copyColorTimer = setTimeout(() => {
      copyColorBtn.textContent = 'Copy';
    }, 1100);
  });

  inspectPageBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:/i.test(tab.url || '')) {
      setTransientStatus('Web pages only', 'muted');
      return;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/element-inspector.js']
      });
      window.close();
    } catch {
      setTransientStatus('Blocked page', 'muted');
    }
  });

  useTextColorBtn.addEventListener('click', async () => {
    const hex = state.lastElement?.textColorHex;
    if (!hex) return;
    const normalized = normalizeHex(hex);
    const nextRecent = [normalized, ...state.recentColors.filter((c) => c !== normalized)].slice(0, 6);
    state = await writeInspectorState({ currentColor: normalized, recentColors: nextRecent });
    render();
  });

  copyCssBtn.addEventListener('click', async () => {
    const cssText = state.lastElement?.cssText;
    if (!cssText) return;
    try {
      await navigator.clipboard.writeText(cssText);
      copyCssBtn.textContent = 'Copied CSS';
    } catch {
      copyCssBtn.textContent = 'Failed';
    }
    clearTimeout(copyCssTimer);
    copyCssTimer = setTimeout(() => {
      copyCssBtn.textContent = 'Copy CSS';
    }, 1100);
  });

  const onStorageChanged = (changes, areaName) => {
    if (areaName === 'local' && changes[STORAGE_KEY]) {
      state = normalizeInspectorState(changes[STORAGE_KEY].newValue);
      render();
    }
  };
  chrome.storage.onChanged.addListener(onStorageChanged);

  render();

  return {
    card,
    cleanup: () => {
      clearTimeout(statusTimer);
      clearTimeout(copyColorTimer);
      clearTimeout(copyCssTimer);
      chrome.storage.onChanged.removeListener(onStorageChanged);
    }
  };
}
