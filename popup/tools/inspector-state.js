export const INSPECTOR_STORAGE_KEY = 'toolInspectorState';
export const DEFAULT_SWATCH_COLORS = ['#4F8CFF', '#FB923C', '#34D399', '#A78BFA', '#EF5F5F'];
export const COLOR_FORMATS = ['HEX', 'RGB', 'HSL'];

export function normalizeHex(raw) {
  const match = String(raw || '').trim().match(/^#?([0-9a-f]{6})$/i);
  return match ? `#${match[1].toUpperCase()}` : '#4F8CFF';
}

export function formatColorValue(hex, format) {
  const normalized = normalizeHex(hex);
  const clean = normalized.slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  if (format === 'RGB') return `rgb(${r}, ${g}, ${b})`;
  if (format === 'HSL') {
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
  return normalized;
}

export function normalizeInspectorState(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const recentColors = Array.isArray(data.recentColors)
    ? data.recentColors.map(normalizeHex).filter((v, idx, arr) => arr.indexOf(v) === idx).slice(0, 6)
    : [...DEFAULT_SWATCH_COLORS];
  const currentColor = normalizeHex(data.currentColor || recentColors[0] || DEFAULT_SWATCH_COLORS[0]);
  const format = COLOR_FORMATS.includes(data.format) ? data.format : 'HEX';
  const lastElement = data.lastElement && typeof data.lastElement === 'object' ? data.lastElement : null;
  return {
    currentColor,
    recentColors: recentColors.length > 0 ? recentColors : [...DEFAULT_SWATCH_COLORS],
    format,
    lastElement
  };
}

export async function readInspectorState() {
  const res = await chrome.storage.local.get(INSPECTOR_STORAGE_KEY);
  return normalizeInspectorState(res?.[INSPECTOR_STORAGE_KEY]);
}

export async function writeInspectorState(patch) {
  const current = await readInspectorState();
  const next = normalizeInspectorState({ ...current, ...patch });
  await chrome.storage.local.set({ [INSPECTOR_STORAGE_KEY]: next });
  return next;
}
