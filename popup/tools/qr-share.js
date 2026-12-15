import { createQrSvgElement, encodeQrMatrix } from '../../shared/qr-encoder.js';

function getErrorMessage(value) {
  return value && typeof value.message === 'string' ? value.message : 'Unable to encode URL';
}

function renderMatrixToPngDataUrl(matrix, modulePx = 8, quietZone = 2) {
  const total = matrix.size + quietZone * 2;
  const dim = total * modulePx;
  const canvas = document.createElement('canvas');
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dim, dim);
  ctx.fillStyle = '#111318';

  for (let y = 0; y < matrix.size; y += 1) {
    for (let x = 0; x < matrix.size; x += 1) {
      if (matrix.modules[y][x]) {
        ctx.fillRect((x + quietZone) * modulePx, (y + quietZone) * modulePx, modulePx, modulePx);
      }
    }
  }
  return canvas.toDataURL('image/png');
}

/**
 * Builds the interactive QR Share popup tool card.
 */
export async function createQrShareCard() {
  const card = document.createElement('section');
  card.className = 'tool-card';

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabUrl = activeTab?.url || '';

  const header = document.createElement('div');
  header.className = 'tool-header';

  const headerLeft = document.createElement('div');
  headerLeft.className = 'tool-header-left';
  const title = document.createElement('span');
  title.className = 'tool-title';
  title.textContent = 'QR Share';
  headerLeft.appendChild(title);

  const resetBtn = document.createElement('button');
  resetBtn.className = 'reset-all-btn';
  resetBtn.type = 'button';
  resetBtn.textContent = 'Tab URL';
  resetBtn.disabled = !tabUrl;
  header.append(headerLeft, resetBtn);

  const urlInput = document.createElement('input');
  urlInput.className = 'qr-share-url-input';
  urlInput.type = 'text';
  urlInput.value = tabUrl;
  urlInput.placeholder = 'Enter URL or text to encode';
  urlInput.spellcheck = false;
  urlInput.setAttribute('aria-label', 'URL to share as QR code');

  const body = document.createElement('div');
  body.className = 'qr-share-body';

  const qrFrame = document.createElement('div');
  qrFrame.className = 'qr-share-frame';

  const side = document.createElement('div');
  side.className = 'qr-share-side';

  const metaEl = document.createElement('div');
  metaEl.className = 'qr-share-meta';

  const actions = document.createElement('div');
  actions.className = 'qr-share-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'quick-btn active';
  copyBtn.type = 'button';
  copyBtn.textContent = 'Copy URL';

  const savePngBtn = document.createElement('button');
  savePngBtn.className = 'quick-btn';
  savePngBtn.type = 'button';
  savePngBtn.textContent = 'Save PNG';

  let currentMatrix = null;
  let copyTimer = null;
  let pngTimer = null;
  let inputTimer = null;

  const updateQr = () => {
    const rawValue = urlInput.value;
    qrFrame.replaceChildren();
    currentMatrix = null;

    if (!rawValue.trim()) {
      const empty = document.createElement('div');
      empty.className = 'qr-share-empty';
      empty.textContent = 'Enter a URL';
      qrFrame.appendChild(empty);
      metaEl.textContent = 'Waiting for URL';
      copyBtn.disabled = true;
      savePngBtn.disabled = true;
      return;
    }

    try {
      const matrix = encodeQrMatrix(rawValue, 'M');
      currentMatrix = matrix;
      qrFrame.appendChild(createQrSvgElement(matrix, 2));
      metaEl.textContent = `v${matrix.version} · ${matrix.size}×${matrix.size}`;
      copyBtn.disabled = false;
      savePngBtn.disabled = false;
    } catch (err) {
      const empty = document.createElement('div');
      empty.className = 'qr-share-empty';
      empty.textContent = getErrorMessage(err);
      qrFrame.appendChild(empty);
      metaEl.textContent = 'Payload too large';
      copyBtn.disabled = false;
      savePngBtn.disabled = true;
    }
  };

  urlInput.addEventListener('input', () => {
    clearTimeout(inputTimer);
    inputTimer = setTimeout(() => {
      inputTimer = null;
      updateQr();
    }, 80);
  });
  resetBtn.addEventListener('click', () => {
    clearTimeout(inputTimer);
    inputTimer = null;
    urlInput.value = tabUrl;
    updateQr();
  });

  copyBtn.addEventListener('click', async () => {
    const rawValue = urlInput.value;
    if (!rawValue.trim()) return;
    try {
      await navigator.clipboard.writeText(rawValue);
      copyBtn.textContent = 'Copied';
    } catch {
      copyBtn.textContent = 'Copy failed';
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyBtn.textContent = 'Copy URL';
    }, 1200);
  });

  savePngBtn.addEventListener('click', async () => {
    if (!currentMatrix) return;
    try {
      const dataUrl = renderMatrixToPngDataUrl(currentMatrix, 8, 2);
      if (chrome?.downloads?.download) {
        await chrome.downloads.download({
          url: dataUrl,
          filename: 'multitools-qr.png',
          saveAs: false
        });
      } else {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'multitools-qr.png';
        a.click();
      }
      savePngBtn.textContent = 'Saved';
    } catch {
      savePngBtn.textContent = 'Save failed';
    }
    clearTimeout(pngTimer);
    pngTimer = setTimeout(() => {
      savePngBtn.textContent = 'Save PNG';
    }, 1200);
  });

  actions.append(copyBtn, savePngBtn);
  side.append(metaEl, actions);
  body.append(qrFrame, side);
  card.append(header, urlInput, body);
  updateQr();

  return {
    card,
    cleanup: () => {
      clearTimeout(inputTimer);
      clearTimeout(copyTimer);
      clearTimeout(pngTimer);
    }
  };
}
