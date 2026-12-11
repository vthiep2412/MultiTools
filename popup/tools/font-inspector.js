import {
  INSPECTOR_STORAGE_KEY,
  normalizeInspectorState,
  readInspectorState
} from './inspector-state.js';

/**
 * Builds the standalone Font Inspector popup tool card.
 */
export async function createFontInspectorCard() {
  const card = document.createElement('section');
  card.className = 'tool-card';

  let state = await readInspectorState();
  let statusTimer = null;
  let copyColorTimer = null;
  let copyCssTimer = null;

  const header = document.createElement('div');
  header.className = 'tool-header';

  const headerLeft = document.createElement('div');
  headerLeft.className = 'tool-header-left';
  const title = document.createElement('span');
  title.className = 'tool-title';
  title.textContent = 'Font Inspector';
  const statusPill = document.createElement('span');
  statusPill.className = 'state-pill neutral';
  statusPill.hidden = true;
  headerLeft.append(title, statusPill);

  const inspectPageBtn = document.createElement('button');
  inspectPageBtn.className = 'state-pill current';
  inspectPageBtn.type = 'button';
  inspectPageBtn.textContent = 'Inspect Page';
  header.append(headerLeft, inspectPageBtn);

  const fontGrid = document.createElement('div');
  fontGrid.className = 'inspector-info-grid font-inspector-grid';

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

  const actions = document.createElement('div');
  actions.className = 'inspector-actions';

  const copyColorBtn = document.createElement('button');
  copyColorBtn.className = 'quick-btn';
  copyColorBtn.type = 'button';
  copyColorBtn.textContent = 'Copy Color';

  const copyCssBtn = document.createElement('button');
  copyCssBtn.className = 'quick-btn';
  copyCssBtn.type = 'button';
  copyCssBtn.textContent = 'Copy CSS';

  actions.append(copyColorBtn, copyCssBtn);
  card.append(header, fontGrid, actions);

  const setStatus = (msg, kind = 'neutral') => {
    statusPill.hidden = !msg;
    statusPill.textContent = msg;
    statusPill.className = `state-pill ${kind}`;
    clearTimeout(statusTimer);
    if (msg) {
      statusTimer = setTimeout(() => {
        statusPill.hidden = true;
      }, 2200);
    }
  };

  const render = () => {
    const elem = state.lastElement;
    fontTile.value.textContent = elem ? `${elem.fontFamily} · ${elem.fontWeight}` : 'Click Inspect Page';
    sizeTile.value.textContent = elem ? `${elem.fontSize} / ${elem.lineHeight}` : '--';
    padTile.value.textContent = elem ? elem.padding : '--';
    contrastTile.value.textContent = elem ? elem.contrastLabel : '--';

    copyColorBtn.textContent = elem?.textColorHex ? `Copy ${elem.textColorHex}` : 'Copy Color';
    copyColorBtn.disabled = !elem?.textColorHex;
    copyCssBtn.disabled = !elem?.cssText;
  };

  inspectPageBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:/i.test(tab.url || '')) {
      setStatus('Web pages only', 'muted');
      return;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/element-inspector.js']
      });
      window.close();
    } catch {
      setStatus('Blocked page', 'muted');
    }
  });

  copyColorBtn.addEventListener('click', async () => {
    const hex = state.lastElement?.textColorHex;
    if (!hex) return;
    try {
      await navigator.clipboard.writeText(hex);
      copyColorBtn.textContent = 'Copied Color';
    } catch {
      copyColorBtn.textContent = 'Failed';
    }
    clearTimeout(copyColorTimer);
    copyColorTimer = setTimeout(() => {
      render();
    }, 1100);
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
      clearTimeout(copyColorTimer);
      clearTimeout(copyCssTimer);
      chrome.storage.onChanged.removeListener(onStorageChanged);
    }
  };
}
