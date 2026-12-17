/**
 * Decorative, non-functional popup tool card previews for Settings -> Tools Arrange.
 */

import { TOOL_BY_ID, syncRangeFill } from './tools-registry.js';
import { createQrSvgElement, encodeQrMatrix } from './qr-encoder.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function createSvg(width, height, viewBox, childrenSpec) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of childrenSpec) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      child.setAttribute(k, String(v));
    }
    svg.appendChild(child);
  }
  return svg;
}

function createPlayingPill() {
  const pill = el('span', 'state-pill playing');
  const bars = el('span', 'eq-bars');
  bars.append(el('span'), el('span'), el('span'));
  pill.append(bars, el('span', '', 'Playing'));
  return pill;
}

function createGlobeFavicon() {
  const wrap = el('span', 'tab-favicon-wrap');
  wrap.appendChild(
    createSvg(14, 14, '0 0 24 24', [
      ['circle', { cx: 12, cy: 12, r: 10 }],
      ['line', { x1: 2, y1: 12, x2: 22, y2: 12 }],
      ['path', { d: 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z' }]
    ])
  );
  return wrap;
}

function createSoundControlPreview() {
  const card = el('section', 'tool-card');

  const header = el('div', 'tool-header');
  const headerLeft = el('div', 'tool-header-left');
  headerLeft.appendChild(el('span', 'tool-title', 'Sound Control'));
  const resetAllBtn = el('button', 'reset-all-btn', 'Reset All');
  resetAllBtn.type = 'button';
  header.append(headerLeft, resetAllBtn);

  const identity = el('div', 'tab-identity');
  const meta = el('div', 'tab-meta');
  meta.append(
    el('div', 'tab-title-text', 'Lo-Fi Study Mix — YouTube'),
    el('div', 'tab-domain-text', 'youtube.com')
  );
  const pills = el('div', 'tab-pills');
  pills.append(el('span', 'state-pill current', 'Current'), createPlayingPill());
  identity.append(createGlobeFavicon(), meta, pills);

  const editor = el('div', 'audio-editor');
  const topRow = el('div', 'editor-top-row');
  const badgeBtn = el('button', 'volume-badge boosted', '145%');
  badgeBtn.type = 'button';
  topRow.append(el('span', 'editor-hint', 'Boosted'), badgeBtn);

  const sliderWrap = el('div', 'slider-wrap');
  const slider = el('input', 'volume-slider mt-range');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '200';
  slider.value = '145';
  slider.tabIndex = -1;
  syncRangeFill(slider);

  const scale = el('div', 'slider-scale');
  scale.append(el('span', '', '0%'), el('span', '', '100%'), el('span', '', '200%'));
  sliderWrap.append(slider, scale);

  const actions = el('div', 'volume-actions');
  for (const label of ['0%', '100%', '200%', 'Mono', 'Solo']) {
    const btn = el('button', 'quick-btn', label);
    btn.type = 'button';
    actions.appendChild(btn);
  }
  const speakerBtn = el('button', 'quick-btn icon-only');
  speakerBtn.type = 'button';
  speakerBtn.appendChild(
    createSvg(13, 13, '0 0 24 24', [
      ['polygon', { points: '11 5 6 9 2 9 2 15 6 15 11 19 11 5' }],
      ['path', { d: 'M15.54 8.46a5 5 0 0 1 0 7.07' }]
    ])
  );
  actions.appendChild(speakerBtn);
  editor.append(topRow, sliderWrap, actions);

  const otherSection = el('div', 'other-pages-section');
  const otherHeader = el('div', 'other-pages-header');
  otherHeader.append(
    el('span', 'other-pages-title', 'Other Pages (1)'),
    el('span', 'other-pages-summary', '1 playing')
  );

  const otherItem = el('div', 'audio-tab-item');
  const row = el('div', 'audio-tab-row');
  const rowInfo = el('div', 'audio-tab-row-info');
  const rowTop = el('div', 'audio-tab-row-top');
  rowTop.appendChild(el('span', 'audio-tab-row-title', 'Spotify — Web Player'));
  const rowSub = el('div', 'audio-tab-row-sub');
  rowSub.append(el('span', 'audio-tab-row-domain', 'open.spotify.com'), createPlayingPill());
  rowInfo.append(rowTop, rowSub);

  const rowRight = el('div', 'audio-tab-row-right');
  rowRight.appendChild(el('span', 'row-value-pill altered', '85%'));
  const jumpBtn = el('button', 'mini-icon-btn');
  jumpBtn.type = 'button';
  jumpBtn.appendChild(
    createSvg(12, 12, '0 0 24 24', [
      ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
      ['polyline', { points: '15 3 21 3 21 9' }],
      ['line', { x1: 10, y1: 14, x2: 21, y2: 3 }]
    ])
  );
  rowRight.appendChild(jumpBtn);
  row.append(createGlobeFavicon(), rowInfo, rowRight);
  otherItem.appendChild(row);
  otherSection.append(otherHeader, otherItem);

  card.append(header, identity, editor, otherSection);
  return card;
}

function createBingAutomatePreview(state) {
  const card = el('section', 'tool-card');

  const header = el('div', 'tool-header');
  header.append(
    el('span', 'tool-title', 'Bing Automate'),
    el('span', 'automation-status-pill', 'Idle')
  );

  const bingCfg = state?.automation?.bing;
  const scheduleLabel = bingCfg?.scheduleEnabled
    ? `Daily ${bingCfg.scheduleTime || '09:00'}`
    : 'Daily 09:00';

  const infoGrid = el('div', 'automation-info-grid');
  const sampleStats = [
    ['Searches left', '--'],
    ['Turn wait', '--'],
    ['Schedule', scheduleLabel],
    ['Last run', 'Today 09:00 (Auto)']
  ];
  for (const [labelText, valueText] of sampleStats) {
    const item = el('div', 'automation-info-item');
    item.append(
      el('span', 'automation-info-label', labelText),
      el('span', 'automation-info-value', valueText)
    );
    infoGrid.appendChild(item);
  }

  const parsedMax = Math.round(Number(bingCfg?.maxSearches ?? 32));
  const maxSearches = Number.isFinite(parsedMax) ? Math.max(3, Math.min(50, parsedMax)) : 32;

  const sliderRow = el('div', 'automation-slider-row');
  const sliderTop = el('div', 'automation-slider-top');
  const previewInput = el('input', 'automation-slider-input');
  previewInput.type = 'number';
  previewInput.value = String(maxSearches);
  previewInput.disabled = true;
  previewInput.tabIndex = -1;
  sliderTop.append(
    el('span', 'automation-slider-label', 'Max Searches'),
    previewInput
  );
  const slider = el('input', 'mt-range automation-max-slider');
  slider.type = 'range';
  slider.min = '3';
  slider.max = '50';
  slider.step = '1';
  slider.value = String(maxSearches);
  slider.disabled = true;
  slider.tabIndex = -1;
  syncRangeFill(slider);
  sliderRow.append(sliderTop, slider);

  const actions = el('div', 'automation-actions');
  const runBtn = el('button', 'quick-btn active automation-btn', 'Run Automation');
  runBtn.type = 'button';
  const rewardsBtn = el('button', 'quick-btn automation-btn', 'Open Rewards');
  rewardsBtn.type = 'button';
  actions.append(runBtn, rewardsBtn);

  card.append(header, infoGrid, sliderRow, actions);
  return card;
}

const PREVIEW_QR_URL = 'https://github.com/vthiep2412/MultiTools';
let cachedPreviewQrMatrix = null;

function createQrSharePreview() {
  const card = el('section', 'tool-card');

  const header = el('div', 'tool-header');
  const left = el('div', 'tool-header-left');
  left.appendChild(el('span', 'tool-title', 'QR Share'));
  const resetBtn = el('button', 'reset-all-btn', 'Tab URL');
  resetBtn.type = 'button';
  header.append(left, resetBtn);

  const input = el('input', 'qr-share-url-input');
  input.type = 'text';
  input.value = PREVIEW_QR_URL;
  input.readOnly = true;
  input.tabIndex = -1;

  const body = el('div', 'qr-share-body');
  const qrFrame = el('div', 'qr-share-frame');
  if (!cachedPreviewQrMatrix) {
    cachedPreviewQrMatrix = encodeQrMatrix(PREVIEW_QR_URL, 'M');
  }
  const matrix = cachedPreviewQrMatrix;
  qrFrame.appendChild(createQrSvgElement(matrix, 2));

  const side = el('div', 'qr-share-side');
  const meta = el('div', 'qr-share-meta', `v${matrix.version} · ${matrix.size}×${matrix.size}`);
  const actions = el('div', 'qr-share-actions');
  const copyBtn = el('button', 'quick-btn active', 'Copy URL');
  copyBtn.type = 'button';
  const saveBtn = el('button', 'quick-btn', 'Save PNG');
  saveBtn.type = 'button';
  actions.append(copyBtn, saveBtn);
  side.append(meta, actions);
  body.append(qrFrame, side);

  card.append(header, input, body);
  return card;
}

function createColorPickerPreview() {
  const card = el('section', 'tool-card');

  const header = el('div', 'tool-header');
  const left = el('div', 'tool-header-left');
  left.appendChild(el('span', 'tool-title', 'Color Picker'));
  const fmtBtn = el('button', 'reset-all-btn', 'HEX');
  fmtBtn.type = 'button';
  header.append(left, fmtBtn);

  const body = el('div', 'color-picker-body');

  const readoutRow = el('div', 'color-readout-row');
  const swatch = el('div', 'color-swatch-box');
  swatch.style.background = 'var(--accent)';
  const codeBox = el('div', 'color-code-box');
  const copyColorBtn = el('button', 'reset-all-btn', 'Copy');
  copyColorBtn.type = 'button';
  codeBox.append(el('span', 'color-code-text', '#4F8CFF'), copyColorBtn);
  readoutRow.append(swatch, codeBox);

  const histRow = el('div', 'swatch-history-row');
  histRow.appendChild(el('span', 'automation-info-label', 'Recent'));
  const dots = el('div', 'swatch-dots');
  for (const hex of ['#4F8CFF', '#FB923C', '#34D399', '#A78BFA', '#EF5F5F']) {
    const dot = el('button', `swatch-dot${hex === '#4F8CFF' ? ' active' : ''}`);
    dot.type = 'button';
    dot.style.background = hex;
    dots.appendChild(dot);
  }
  histRow.appendChild(dots);

  const pickBtn = el('button', 'quick-btn active color-pick-btn', 'Pick Pixel');
  pickBtn.type = 'button';

  body.append(readoutRow, histRow, pickBtn);
  card.append(header, body);
  return card;
}

function createFontInspectorPreview() {
  const card = el('section', 'tool-card');

  const header = el('div', 'tool-header');
  const left = el('div', 'tool-header-left');
  left.appendChild(el('span', 'tool-title', 'Font Inspector'));
  const inspectBtn = el('button', 'state-pill current', 'Inspect Page');
  inspectBtn.type = 'button';
  header.append(left, inspectBtn);

  const grid = el('div', 'inspector-info-grid font-inspector-grid');
  for (const [k, v] of [
    ['Font', 'Segoe UI · 600'],
    ['Size / Line', '14px / 1.45'],
    ['Padding', '10px 12px'],
    ['Contrast', '11.8:1 AAA']
  ]) {
    const tile = el('div', 'inspector-info-tile');
    tile.append(
      el('span', 'automation-info-label', k),
      el('span', 'automation-info-value', v)
    );
    grid.appendChild(tile);
  }

  const actions = el('div', 'inspector-actions');
  const copyColorBtn = el('button', 'quick-btn', 'Copy #F1F4F9');
  copyColorBtn.type = 'button';
  const copyCssBtn = el('button', 'quick-btn', 'Copy CSS');
  copyCssBtn.type = 'button';
  actions.append(copyColorBtn, copyCssBtn);

  card.append(header, grid, actions);
  return card;
}

function createTabCleanerPreview() {
  const card = el('section', 'tool-card');

  const header = el('div', 'tool-header');
  const left = el('div', 'tool-header-left');
  left.appendChild(el('span', 'tool-title', 'Tab Cleaner'));
  const badge = el('span', 'state-pill', '18 open');
  badge.style.background = 'var(--bg-elevated)';
  badge.style.color = 'var(--text-muted)';
  badge.style.border = '1px solid var(--border-subtle)';
  left.appendChild(badge);
  const scanBtn = el('button', 'reset-all-btn', 'Scan');
  scanBtn.type = 'button';
  header.append(left, scanBtn);

  const infoGrid = el('div', 'automation-info-grid');
  for (const [k, v] of [
    ['Duplicates', '3 extra'],
    ['Idle > 30m', '5 tabs']
  ]) {
    const item = el('div', 'automation-info-item');
    item.append(
      el('span', 'automation-info-label', k),
      el('span', 'automation-info-value', v)
    );
    infoGrid.appendChild(item);
  }

  const listEl = el('div', 'tab-cleaner-list');
  for (const [titleText, subText, pillClass, pillText] of [
    ['vthiep2412/MultiTools', 'github.com · 3 open copies', 'altered', '+2 dup'],
    ['Design Systems & Tokens', 'mobbin.com · idle 46m', 'current', '46m idle']
  ]) {
    const row = el('div', 'tab-cleaner-row');
    const meta = el('div', 'tab-cleaner-meta');
    meta.append(
      el('div', 'tab-cleaner-title', titleText),
      el('div', 'tab-cleaner-sub', subText)
    );
    row.append(meta, el('span', `state-pill ${pillClass}`, pillText));
    listEl.appendChild(row);
  }

  const actions = el('div', 'automation-actions');
  const dupBtn = el('button', 'quick-btn danger-tone automation-btn', 'Close Duplicates (3)');
  dupBtn.type = 'button';
  const freezeBtn = el('button', 'quick-btn active automation-btn', 'Freeze Idle (5)');
  freezeBtn.type = 'button';
  actions.append(dupBtn, freezeBtn);

  card.append(header, infoGrid, listEl, actions);
  return card;
}

function createGenericToolPreview(tool) {
  const card = el('section', 'tool-card');

  const header = el('div', 'tool-header');
  header.append(
    el('span', 'tool-title', tool?.name || 'Tool'),
    el('span', 'automation-status-pill', tool?.hiddenInPopup ? 'Hidden' : 'Preview')
  );

  const body = el('div', 'dummy-preview-body');
  const note = el(
    'div',
    'dummy-preview-note',
    tool?.description || 'Simulated card preview.'
  );

  const actions = el('div', 'automation-actions');
  const sampleBtn = el('button', 'quick-btn automation-btn', 'Sample Action');
  sampleBtn.type = 'button';
  actions.appendChild(sampleBtn);

  body.append(note, actions);
  card.append(header, body);
  return card;
}

/**
 * Builds a static, non-functional popup card preview matching the real popup UI.
 */
export function createToolPreviewCard(toolId, state = null) {
  const tool = TOOL_BY_ID[toolId];
  let card;
  if (toolId === 'sound-control') {
    card = createSoundControlPreview();
  } else if (toolId === 'bing-automate') {
    card = createBingAutomatePreview(state);
  } else if (toolId === 'qr-share') {
    card = createQrSharePreview();
  } else if (toolId === 'color-picker') {
    card = createColorPickerPreview();
  } else if (toolId === 'font-inspector') {
    card = createFontInspectorPreview();
  } else if (toolId === 'tab-cleaner') {
    card = createTabCleanerPreview();
  } else {
    card = createGenericToolPreview(tool);
  }

  card.dataset.preview = 'true';
  card.inert = true;
  card.setAttribute('aria-hidden', 'true');
  return card;
}
