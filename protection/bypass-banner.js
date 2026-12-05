import { initThemeController } from '../shared/tools-registry.js';
import '../content/bypass-rules-data.js';

const targetUrlEl = document.getElementById('targetUrlValue');
const errorPillEl = document.getElementById('errorPill');
const openBypassBtn = document.getElementById('openBypassBtn');
const ignoreRetryBtn = document.getElementById('ignoreRetryBtn');
const closeTabBtn = document.getElementById('closeTabBtn');

initThemeController(null);

const params = new URLSearchParams(window.location.search);
const targetUrl = params.get('target') || '';
const errorCode = params.get('error') || '';

function isHttpUrl(raw) {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const validTarget = isHttpUrl(targetUrl);
targetUrlEl.textContent = targetUrl || '(unknown URL)';

if (errorCode) {
  errorPillEl.textContent = errorCode;
  errorPillEl.hidden = false;
}

if (!validTarget) {
  openBypassBtn.disabled = true;
  ignoreRetryBtn.disabled = true;
}

openBypassBtn.addEventListener('click', () => {
  if (!validTarget || !globalThis.__mtBypassRules) return;
  window.location.replace(globalThis.__mtBypassRules.buildRemovePaywallUrl(targetUrl));
});

ignoreRetryBtn.addEventListener('click', async () => {
  if (!validTarget) return;
  ignoreRetryBtn.disabled = true;
  try {
    const parsed = new URL(targetUrl);
    await chrome.runtime.sendMessage({
      type: 'IGNORE_BYPASS_DOMAIN',
      hostname: parsed.hostname
    });
  } catch {
    // Proceed with retry even if session storage message fails.
  }
  window.location.replace(targetUrl);
});

closeTabBtn.addEventListener('click', async () => {
  try {
    await chrome.runtime.sendMessage({ type: 'CLOSE_WARNING_TAB' });
  } catch {
    window.close();
  }
});
