(() => {
  const doc = document;
  const rootEl = doc.documentElement;
  if (!rootEl) return;

  const INSPECTOR_CLEANUP_SYM = Symbol.for('r8c.ei');
  if (typeof globalThis[INSPECTOR_CLEANUP_SYM] === 'function') {
    globalThis[INSPECTOR_CLEANUP_SYM]();
  }

  const ac = new AbortController();
  const { signal } = ac;

  const host = doc.createElement('div');
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '2147483647';

  const shadow = host.attachShadow({ mode: 'closed' });

  const styleEl = doc.createElement('style');
  styleEl.textContent = `
    .box {
      position: fixed;
      top: 0;
      left: 0;
      border: 1.5px solid #4f8cff;
      background: rgba(79, 140, 255, 0.14);
      border-radius: 3px;
      pointer-events: none;
      will-change: transform;
      display: none;
    }
    .hud {
      position: fixed;
      top: 0;
      left: 0;
      max-width: 280px;
      padding: 8px 10px;
      border-radius: 8px;
      background: #181b22;
      color: #f1f4f9;
      border: 1px solid #3b4254;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
      font: 12px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      pointer-events: none;
      will-change: transform;
      display: none;
    }
    .hud-head {
      font-weight: 700;
      font-size: 12px;
      margin-bottom: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .hud-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      font-size: 11px;
      color: #a1abbd;
    }
    .hud-val {
      color: #f1f4f9;
      font-weight: 600;
    }
    .hud-hint {
      margin-top: 5px;
      padding-top: 4px;
      border-top: 1px solid #2b313e;
      font-size: 10px;
      color: #758096;
    }
  `;

  const boxEl = doc.createElement('div');
  boxEl.className = 'box';

  const hudEl = doc.createElement('div');
  hudEl.className = 'hud';

  shadow.append(styleEl, boxEl, hudEl);
  rootEl.appendChild(host);

  let currentTarget = null;
  let currentMetrics = null;

  function parseRgba(str) {
    const m = String(str || '').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    return [
      Math.max(0, Math.min(255, Number(m[1]))),
      Math.max(0, Math.min(255, Number(m[2]))),
      Math.max(0, Math.min(255, Number(m[3]))),
      m[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(m[4])))
    ];
  }

  function toHex(rgb) {
    const part = (n) => Math.round(n).toString(16).padStart(2, '0').toUpperCase();
    return `#${part(rgb[0])}${part(rgb[1])}${part(rgb[2])}`;
  }

  function blendOver(fg, bg) {
    const a = fg[3];
    return [
      fg[0] * a + bg[0] * (1 - a),
      fg[1] * a + bg[1] * (1 - a),
      fg[2] * a + bg[2] * (1 - a),
      1
    ];
  }

  function resolveEffectiveBg(el) {
    const chain = [];
    let node = el;
    while (node && node.nodeType === 1) {
      const parsed = parseRgba(getComputedStyle(node).backgroundColor);
      if (parsed && parsed[3] > 0) {
        chain.push(parsed);
        if (parsed[3] >= 0.999) break;
      }
      node = node.parentElement;
    }
    let acc = [255, 255, 255, 1];
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      acc = blendOver(chain[i], acc);
    }
    return acc;
  }

  function relativeLuminance(rgb) {
    const channel = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  }

  function computeContrast(fgRaw, el) {
    const bg = resolveEffectiveBg(el);
    const parsedFg = parseRgba(fgRaw) || [0, 0, 0, 1];
    const fg = parsedFg[3] < 1 ? blendOver(parsedFg, bg) : parsedFg;
    const l1 = relativeLuminance(fg);
    const l2 = relativeLuminance(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const grade = ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : 'Low';
    return {
      textColorHex: toHex(fg),
      contrastLabel: `${ratio.toFixed(1)}:1 ${grade}`
    };
  }

  function compactSpacing(top, right, bottom, left) {
    if (top === right && right === bottom && bottom === left) return top;
    if (top === bottom && right === left) return `${top} ${right}`;
    return `${top} ${right} ${bottom} ${left}`;
  }

  function computeMetrics(el) {
    const cs = getComputedStyle(el);
    const primaryFont = (cs.fontFamily.split(',')[0] || 'sans-serif')
      .trim()
      .replace(/^["']|["']$/g, '');
    const fontWeight = cs.fontWeight || '400';
    const fontSize = cs.fontSize || '16px';
    const lineHeightRaw = cs.lineHeight;
    let lineHeight = lineHeightRaw;
    if (lineHeightRaw === 'normal') {
      lineHeight = 'normal';
    } else if (lineHeightRaw.endsWith('px') && fontSize.endsWith('px')) {
      const fs = parseFloat(fontSize);
      const lh = parseFloat(lineHeightRaw);
      if (fs > 0 && Number.isFinite(lh)) {
        lineHeight = (lh / fs).toFixed(2).replace(/\.?0+$/, '');
      }
    }
    const padding = compactSpacing(cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft);
    const { textColorHex, contrastLabel } = computeContrast(cs.color, el);
    const cssText = `font-family: ${cs.fontFamily}; font-size: ${fontSize}; font-weight: ${fontWeight}; line-height: ${lineHeight}; padding: ${padding}; color: ${textColorHex};`;

    return {
      tagLabel: `${el.tagName.toLowerCase()} · ${primaryFont}`,
      fontFamily: primaryFont,
      fontWeight,
      fontSize,
      lineHeight,
      padding,
      textColorHex,
      contrastLabel,
      cssText
    };
  }

  function createHudSkeleton() {
    const head = doc.createElement('div');
    head.className = 'hud-head';

    const makeRow = (label) => {
      const row = doc.createElement('div');
      row.className = 'hud-row';
      const key = doc.createElement('span');
      key.textContent = label;
      const val = doc.createElement('span');
      val.className = 'hud-val';
      row.append(key, val);
      return { row, val };
    };

    const sizeRow = makeRow('Size / Line');
    const paddingRow = makeRow('Padding');
    const colorRow = makeRow('Color');

    const hint = doc.createElement('div');
    hint.className = 'hud-hint';
    hint.textContent = 'Click to save to popup · Esc to cancel';

    hudEl.append(head, sizeRow.row, paddingRow.row, colorRow.row, hint);
    return {
      head,
      sizeVal: sizeRow.val,
      paddingVal: paddingRow.val,
      colorVal: colorRow.val
    };
  }

  const hudNodes = createHudSkeleton();
  let lastBoxW = -1;
  let lastBoxH = -1;
  let lastHudW = 0;
  let lastHudH = 0;
  let pendingMoveTarget = null;
  let moveRafId = 0;

  function positionHud(rect) {
    const margin = 10;
    const hudW = lastHudW || 220;
    const hudH = lastHudH || 90;
    let top = rect.bottom + margin;
    if (top + hudH > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - hudH - margin);
    }
    let left = rect.left;
    if (left + hudW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - hudW - margin);
    }
    hudEl.style.transform = `translate3d(${Math.round(Math.max(margin, left))}px, ${Math.round(Math.max(margin, top))}px, 0)`;
  }

  function updateHudText(metrics) {
    hudNodes.head.textContent = `${metrics.tagLabel} · ${metrics.fontWeight}`;
    hudNodes.sizeVal.textContent = `${metrics.fontSize} / ${metrics.lineHeight}`;
    hudNodes.paddingVal.textContent = metrics.padding;
    hudNodes.colorVal.textContent = `${metrics.textColorHex} (${metrics.contrastLabel})`;
    hudEl.style.display = 'block';
    const hudRect = hudEl.getBoundingClientRect();
    lastHudW = hudRect.width;
    lastHudH = hudRect.height;
  }

  function positionOverlay(rect) {
    boxEl.style.display = 'block';
    boxEl.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
    if (lastBoxW !== rect.width) {
      lastBoxW = rect.width;
      boxEl.style.width = `${rect.width}px`;
    }
    if (lastBoxH !== rect.height) {
      lastBoxH = rect.height;
      boxEl.style.height = `${rect.height}px`;
    }
    hudEl.style.display = 'block';
    positionHud(rect);
  }

  function cleanup() {
    if (moveRafId) {
      cancelAnimationFrame(moveRafId);
      moveRafId = 0;
    }
    pendingMoveTarget = null;
    ac.abort();
    host.remove();
    if (globalThis[INSPECTOR_CLEANUP_SYM] === cleanup) {
      delete globalThis[INSPECTOR_CLEANUP_SYM];
    }
  }
  globalThis[INSPECTOR_CLEANUP_SYM] = cleanup;

  function flushMouseMove() {
    moveRafId = 0;
    const target = pendingMoveTarget;
    pendingMoveTarget = null;
    if (!target || !target.isConnected || target === host || target.nodeType !== 1) return;

    const targetChanged = target !== currentTarget;
    if (targetChanged) {
      currentTarget = target;
      currentMetrics = computeMetrics(target);
    }
    if (!currentMetrics) return;

    const rect = target.getBoundingClientRect();
    if (targetChanged) {
      updateHudText(currentMetrics);
    }
    positionOverlay(rect);
  }

  doc.addEventListener(
    'mousemove',
    (e) => {
      const target = e.target;
      if (!target || target === host || target.nodeType !== 1) return;
      pendingMoveTarget = target;
      if (!moveRafId) {
        moveRafId = requestAnimationFrame(flushMouseMove);
      }
    },
    { capture: true, passive: true, signal }
  );

  doc.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const target = e.target && e.target.nodeType === 1 && e.target !== host ? e.target : currentTarget;
      const metrics = target ? computeMetrics(target) : currentMetrics;
      if (metrics) {
        chrome.runtime.sendMessage({
          type: 'SAVE_INSPECTED_ELEMENT',
          element: {
            fontFamily: metrics.fontFamily,
            fontWeight: metrics.fontWeight,
            fontSize: metrics.fontSize,
            lineHeight: metrics.lineHeight,
            padding: metrics.padding,
            textColorHex: metrics.textColorHex,
            contrastLabel: metrics.contrastLabel,
            cssText: metrics.cssText
          }
        }).catch(() => {});
      }
      cleanup();
    },
    { capture: true, signal }
  );

  doc.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        cleanup();
      }
    },
    { capture: true, signal }
  );
})();
