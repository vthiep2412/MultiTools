import {
  COLOR_FORMATS,
  INSPECTOR_STORAGE_KEY,
  formatColorValue,
  normalizeHex,
  normalizeInspectorState,
  readInspectorState,
  writeInspectorState
} from './inspector-state.js';

const EYEDROPPER_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 22 1-1h3l9-9"></path><path d="M3 21v-3l9-9"></path><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"></path></svg>`;

/**
 * Builds the standalone Color Picker popup tool card.
 */
export async function createColorPickerCard() {
  const card = document.createElement('section');
  card.className = 'tool-card';

  let state = await readInspectorState();
  let statusTimer = null;
  let copyTimer = null;

  const header = document.createElement('div');
  header.className = 'tool-header';

  const headerLeft = document.createElement('div');
  headerLeft.className = 'tool-header-left';
  const title = document.createElement('span');
  title.className = 'tool-title';
  title.textContent = 'Color Picker';
  const statusPill = document.createElement('span');
  statusPill.className = 'state-pill neutral';
  statusPill.hidden = true;
  headerLeft.append(title, statusPill);

  const formatBtn = document.createElement('button');
  formatBtn.className = 'reset-all-btn';
  formatBtn.type = 'button';
  header.append(headerLeft, formatBtn);

  const body = document.createElement('div');
  body.className = 'color-picker-body';

  const readoutRow = document.createElement('div');
  readoutRow.className = 'color-readout-row';

  const swatchBox = document.createElement('div');
  swatchBox.className = 'color-swatch-box';

  const colorCodeBox = document.createElement('div');
  colorCodeBox.className = 'color-code-box';

  const colorCodeText = document.createElement('span');
  colorCodeText.className = 'color-code-text';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'reset-all-btn';
  copyBtn.type = 'button';
  copyBtn.textContent = 'Copy';

  colorCodeBox.append(colorCodeText, copyBtn);
  readoutRow.append(swatchBox, colorCodeBox);

  const historyRow = document.createElement('div');
  historyRow.className = 'swatch-history-row';
  const historyLabel = document.createElement('span');
  historyLabel.className = 'automation-info-label';
  historyLabel.textContent = 'Recent';
  const historyDots = document.createElement('div');
  historyDots.className = 'swatch-dots';
  historyRow.append(historyLabel, historyDots);

  const pickBtn = document.createElement('button');
  pickBtn.className = 'quick-btn active color-pick-btn';
  pickBtn.type = 'button';
  pickBtn.innerHTML = `${EYEDROPPER_SVG}<span>Pick Pixel</span>`;

  body.append(readoutRow, historyRow, pickBtn);
  card.append(header, body);

  const setStatus = (msg, kind = 'neutral') => {
    statusPill.hidden = !msg;
    statusPill.textContent = msg;
    statusPill.className = `state-pill ${kind}`;
    clearTimeout(statusTimer);
    if (msg) {
      statusTimer = setTimeout(() => {
        statusPill.hidden = true;
      }, 2000);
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
  };

  formatBtn.addEventListener('click', async () => {
    const nextIdx = (COLOR_FORMATS.indexOf(state.format) + 1) % COLOR_FORMATS.length;
    state = await writeInspectorState({ format: COLOR_FORMATS[nextIdx] });
    render();
  });

  copyBtn.addEventListener('click', async () => {
    const val = formatColorValue(state.currentColor, state.format);
    try {
      await navigator.clipboard.writeText(val);
      copyBtn.textContent = 'Copied';
    } catch {
      copyBtn.textContent = 'Failed';
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyBtn.textContent = 'Copy';
    }, 1100);
  });

  pickBtn.addEventListener('click', async () => {
    if (typeof window.EyeDropper !== 'function') {
      setStatus('Unsupported', 'muted');
      return;
    }
    try {
      const result = await new window.EyeDropper().open();
      const hex = normalizeHex(result?.sRGBHex);
      const nextRecent = [hex, ...state.recentColors.filter((c) => c !== hex)].slice(0, 6);
      state = await writeInspectorState({ currentColor: hex, recentColors: nextRecent });
      render();
    } catch (err) {
      if (err?.name === 'AbortError') {
        setStatus('Cancelled', 'neutral');
      } else {
        setStatus('Pick failed', 'muted');
      }
    }
  });

  const onStorageChanged = (changes, areaName) => {
    if (areaName === 'local' && changes[INSPECTOR_STORAGE_KEY]) {
      state = normalizeInspectorState(changes[INSPECTOR_STORAGE_KEY].newValue);
      render();
    }
  };
  chrome.storage.onChanged.addListener(onStorageChanged);

  render();

  return {
    card,
    cleanup: () => {
      clearTimeout(statusTimer);
      clearTimeout(copyTimer);
      chrome.storage.onChanged.removeListener(onStorageChanged);
    }
  };
}
