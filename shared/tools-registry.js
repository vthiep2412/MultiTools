/**
 * Shared tool definitions, state normalization, storage access, and theme sync.
 */

export const TOOLS = [
  {
    id: 'sound-control',
    name: 'Sound Control',
    description: 'Boost tab volume up to 200% without changing pitch, or reduce down to 0% (mute).',
    hiddenInPopup: false
  },
  {
    id: 'dummy-1',
    name: 'Dummy Tool 1',
    description: 'This tool will not be shown in the popup.',
    hiddenInPopup: true
  },
  {
    id: 'dummy-2',
    name: 'Dummy Tool 2',
    description: 'This tool will not be shown in the popup.',
    hiddenInPopup: true
  }
];

export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((tool) => [tool.id, tool]));

export const DEFAULT_STATE = {
  enabledTools: [],
  availableTools: TOOLS.map((tool) => tool.id),
  qol: {
    spotifyUnlocker: false,
    tabFreezeMenu: false
  },
  protection: {
    unicodeDomainWarning: true
  },
  theme: 'dark'
};

/**
 * Ensures stored state has valid tool lists, QOL booleans, and theme value.
 */
export function normalizeState(raw = {}) {
  const validIds = new Set(TOOLS.map((t) => t.id));
  const seen = new Set();

  const enabledTools = [];
  if (Array.isArray(raw.enabledTools)) {
    for (const id of raw.enabledTools) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        enabledTools.push(id);
      }
    }
  }

  const availableTools = [];
  if (Array.isArray(raw.availableTools)) {
    for (const id of raw.availableTools) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        availableTools.push(id);
      }
    }
  }

  for (const tool of TOOLS) {
    if (!seen.has(tool.id)) {
      seen.add(tool.id);
      availableTools.push(tool.id);
    }
  }

  const rawQol = raw.qol && typeof raw.qol === 'object' ? raw.qol : {};
  const rawProtection =
    raw.protection && typeof raw.protection === 'object' ? raw.protection : {};
  const theme = raw.theme === 'light' || raw.theme === 'system' ? raw.theme : 'dark';

  return {
    enabledTools,
    availableTools,
    qol: {
      spotifyUnlocker: Boolean(rawQol.spotifyUnlocker),
      tabFreezeMenu: Boolean(rawQol.tabFreezeMenu)
    },
    protection: {
      unicodeDomainWarning:
        rawProtection.unicodeDomainWarning === undefined
          ? true
          : Boolean(rawProtection.unicodeDomainWarning)
    },
    theme
  };
}

export async function getState() {
  const raw = await chrome.storage.local.get([
    'enabledTools',
    'availableTools',
    'qol',
    'protection',
    'theme'
  ]);
  return normalizeState(raw);
}

export async function saveState(partial) {
  const current = await getState();
  const merged = normalizeState({
    ...current,
    ...partial,
    qol: partial.qol ? { ...current.qol, ...partial.qol } : current.qol,
    protection: partial.protection
      ? { ...current.protection, ...partial.protection }
      : current.protection
  });
  await chrome.storage.local.set(merged);
  return merged;
}

const SUN_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
const MOON_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
const SYSTEM_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>`;

const THEME_MODES = ['dark', 'light', 'system'];
const THEME_META = {
  dark: { icon: MOON_ICON, label: 'Dark', nextLabel: 'Light' },
  light: { icon: SUN_ICON, label: 'Light', nextLabel: 'System' },
  system: { icon: SYSTEM_ICON, label: 'System', nextLabel: 'Dark' }
};

export function resolveTheme(theme) {
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme === 'light' ? 'light' : 'dark';
}

export function applyTheme(theme) {
  const mode = THEME_MODES.includes(theme) ? theme : 'dark';
  document.documentElement.dataset.theme = resolveTheme(mode);
  return mode;
}

export function setThemeToggleContent(button, theme, showLabel = false) {
  if (!button) return;
  const mode = THEME_MODES.includes(theme) ? theme : 'dark';
  const meta = THEME_META[mode];
  button.innerHTML = showLabel ? `${meta.icon}<span>${meta.label}</span>` : meta.icon;
  button.title = `Theme: ${meta.label} (click for ${meta.nextLabel})`;
  button.setAttribute('aria-label', button.title);
}

/**
 * Initializes and syncs dark/light/system theme across popup and settings pages.
 */
export async function initThemeController(toggleButton, onUpdate) {
  const state = await getState();
  let currentTheme = applyTheme(state.theme);
  if (onUpdate) onUpdate(currentTheme);

  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  mediaQuery.addEventListener('change', () => {
    if (currentTheme === 'system') {
      applyTheme('system');
      if (onUpdate) onUpdate('system');
    }
  });

  if (toggleButton) {
    toggleButton.addEventListener('click', async () => {
      const nextIndex = (THEME_MODES.indexOf(currentTheme) + 1) % THEME_MODES.length;
      const nextTheme = THEME_MODES[nextIndex];
      currentTheme = applyTheme(nextTheme);
      if (onUpdate) onUpdate(currentTheme);
      await saveState({ theme: nextTheme });
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.theme) return;
    currentTheme = applyTheme(changes.theme.newValue);
    if (onUpdate) onUpdate(currentTheme);
  });
}
