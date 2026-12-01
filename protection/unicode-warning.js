import { initThemeController } from '../shared/tools-registry.js';
import { inspectUrlDomain } from '../shared/punycode.js';

const currentDomainEl = document.getElementById('currentDomainValue');
const actualDomainEl = document.getElementById('actualDomainValue');
const reasonPillEl = document.getElementById('reasonPill');
const closeTabBtn = document.getElementById('closeTabBtn');
const enterBtn = document.getElementById('enterBtn');

const confirmModal = document.getElementById('confirmModal');
const modalActualDomainEl = document.getElementById('modalActualDomain');
const cancelModalBtn = document.getElementById('cancelModalBtn');
const confirmEnterBtn = document.getElementById('confirmEnterBtn');

initThemeController(null);

const params = new URLSearchParams(window.location.search);
const targetUrl = params.get('target') || '';
const reasons = params.get('reasons') || '';

function isHttpUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const inspected = inspectUrlDomain(targetUrl);
const currentDomain = inspected.currentDomain || params.get('current') || '(unknown)';
const actualDomain = inspected.actualDomain || params.get('actual') || '(unknown)';

currentDomainEl.textContent = currentDomain;
actualDomainEl.textContent = actualDomain;
modalActualDomainEl.textContent = actualDomain;

if (reasons || inspected.reasons.length > 0) {
  reasonPillEl.textContent = reasons || inspected.reasons.join(', ');
  reasonPillEl.hidden = false;
}

if (!isHttpUrl(targetUrl)) {
  enterBtn.disabled = true;
}

closeTabBtn.addEventListener('click', async () => {
  try {
    await chrome.runtime.sendMessage({ type: 'CLOSE_WARNING_TAB' });
  } catch {
    window.close();
  }
});

enterBtn.addEventListener('click', () => {
  if (!isHttpUrl(targetUrl)) return;
  confirmModal.hidden = false;
  cancelModalBtn.focus();
});

cancelModalBtn.addEventListener('click', () => {
  confirmModal.hidden = true;
  enterBtn.focus();
});

confirmModal.addEventListener('click', (event) => {
  if (event.target === confirmModal) {
    confirmModal.hidden = true;
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !confirmModal.hidden) {
    confirmModal.hidden = true;
  }
});

confirmEnterBtn.addEventListener('click', async () => {
  confirmEnterBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'ALLOW_UNICODE_DOMAIN',
      domain: actualDomain,
      targetUrl
    });
    if (!res?.ok) {
      confirmEnterBtn.disabled = false;
    }
  } catch {
    confirmEnterBtn.disabled = false;
  }
});
