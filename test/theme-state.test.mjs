import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_STATE,
  NON_SETTINGS_STORAGE_KEYS,
  TOOL_BY_ID,
  deriveAccentTokens,
  initThemeController,
  normalizeHexColor,
  normalizeState
} from '../shared/tools-registry.js';

describe('theme and primaryColor state', () => {
  test('normalizeHexColor validates and normalizes 3- and 6-digit hex colors', () => {
    expect(normalizeHexColor('#4F8CFF')).toBe('#4f8cff');
    expect(normalizeHexColor('abc')).toBe('#aabbcc');
    expect(normalizeHexColor(' #0f9 ')).toBe('#00ff99');
    expect(normalizeHexColor('')).toBe('');
    expect(normalizeHexColor('not-a-color')).toBe('');
    expect(normalizeHexColor('#12345')).toBe('');
    expect(normalizeHexColor(null)).toBe('');
  });

  test('normalizeState defaults primaryColor to empty string and preserves valid hex', () => {
    expect(DEFAULT_STATE.primaryColor).toBe('');
    expect(normalizeState({}).primaryColor).toBe('');
    expect(normalizeState({ primaryColor: 'invalid' }).primaryColor).toBe('');
    expect(normalizeState({ primaryColor: '#10B981' }).primaryColor).toBe('#10b981');
    expect(normalizeState({ primaryColor: 'f59' }).primaryColor).toBe('#ff5599');
  });

  test('deriveAccentTokens computes theme-aware hover, rgb, soft, border, and contrast', () => {
    expect(deriveAccentTokens('', 'dark')).toBeNull();

    const indigo = deriveAccentTokens('#6366f1', 'dark');
    expect(indigo.accent).toBe('#6366f1');
    expect(indigo.rgb).toBe('99, 102, 241');
    expect(indigo.contrast).toBe('#ffffff');
    expect(indigo.soft).toBe('rgba(99, 102, 241, 0.16)');
    expect(indigo.border).toBe('rgba(99, 102, 241, 0.36)');
    expect(indigo.hover).not.toBe('#6366f1');

    const brightYellow = deriveAccentTokens('#facc15', 'light');
    expect(brightYellow.contrast).toBe('#111318');
    expect(brightYellow.soft).toBe('rgba(250, 204, 21, 0.13)');
    expect(brightYellow.border).toBe('rgba(250, 204, 21, 0.32)');
    expect(brightYellow.hover).not.toBe('#facc15');
  });

  test('normalizeState sanitizes popupColumns to enabled col-2 tools only', () => {
    expect(DEFAULT_STATE.popupColumns).toEqual({});
    expect(
      normalizeState({
        enabledTools: ['sound-control'],
        availableTools: ['bing-automate', 'dummy-tool'],
        popupColumns: {
          'sound-control': 1,
          'bing-automate': 2,
          unknown: 2
        }
      }).popupColumns
    ).toEqual({});

    expect(
      normalizeState({
        enabledTools: ['sound-control', 'bing-automate', 'qr-share'],
        popupColumns: {
          'sound-control': 2,
          'bing-automate': 1,
          'qr-share': 2
        }
      }).popupColumns
    ).toEqual({ 'sound-control': 2, 'qr-share': 2 });
  });

  test('new split tools are registered and legacy color-font-inspector state migrates cleanly', () => {
    expect(TOOL_BY_ID['qr-share']?.hiddenInPopup).toBe(false);
    expect(TOOL_BY_ID['color-picker']?.hiddenInPopup).toBe(false);
    expect(TOOL_BY_ID['font-inspector']?.hiddenInPopup).toBe(false);
    expect(TOOL_BY_ID['tab-cleaner']?.hiddenInPopup).toBe(false);
    expect(TOOL_BY_ID['color-font-inspector']).toBeUndefined();
    expect(NON_SETTINGS_STORAGE_KEYS.has('toolInspectorState')).toBe(true);

    const migrated = normalizeState({
      enabledTools: ['sound-control', 'color-font-inspector'],
      availableTools: ['bing-automate'],
      popupColumns: { 'color-font-inspector': 2 }
    });
    expect(migrated.enabledTools).toEqual(['sound-control', 'color-picker', 'font-inspector']);
    expect(migrated.popupColumns).toEqual({
      'color-picker': 2,
      'font-inspector': 2
    });
  });

  test('new QOL general booleans default to false and coerce cleanly', () => {
    const defaults = normalizeState({});
    expect(defaults.qol.forceAllowCopy).toBe(false);
    expect(defaults.qol.saveImageAsPng).toBe(false);

    const enabled = normalizeState({
      qol: { forceAllowCopy: 1, saveImageAsPng: 'yes' }
    });
    expect(enabled.qol.forceAllowCopy).toBe(true);
    expect(enabled.qol.saveImageAsPng).toBe(true);
  });

  test('initThemeController reads only theme and primaryColor keys from storage', async () => {
    const requestedKeys = [];
    const prevChrome = globalThis.chrome;
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;

    const fakeStyleProps = new Map();
    globalThis.document = {
      documentElement: {
        dataset: {},
        style: {
          setProperty: (k, v) => fakeStyleProps.set(k, v),
          removeProperty: (k) => fakeStyleProps.delete(k)
        }
      }
    };
    globalThis.window = {
      matchMedia: () => ({
        matches: true,
        addEventListener: () => {}
      })
    };
    globalThis.chrome = {
      storage: {
        local: {
          get: async (keys) => {
            requestedKeys.push(keys);
            return { theme: 'light', primaryColor: '#10b981' };
          },
          set: async () => {}
        },
        onChanged: {
          addListener: () => {}
        }
      }
    };

    try {
      let observed = null;
      await initThemeController(null, (theme, color) => {
        observed = { theme, color };
      });
      expect(requestedKeys).toEqual([['theme', 'primaryColor']]);
      expect(observed).toEqual({ theme: 'light', color: '#10b981' });
      expect(globalThis.document.documentElement.dataset.theme).toBe('light');
      expect(fakeStyleProps.get('--accent')).toBe('#10b981');
    } finally {
      globalThis.chrome = prevChrome;
      globalThis.document = prevDoc;
      globalThis.window = prevWin;
    }
  });
});
