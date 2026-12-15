/**
 * Isolated-world Auto Bypass Blocked Page detector.
 * - Silent RemovePaywall redirect on listed article/news domains (including 2.5s blank fallback).
 * - Non-intrusive Shadow DOM banner on other sites when strong block/paywall signals match.
 */
(() => {
  const GUARD_SYM = Symbol.for('kq7z.b');
  if (globalThis[GUARD_SYM]) return;
  Object.defineProperty(globalThis, GUARD_SYM, {
    value: true,
    configurable: false,
    enumerable: false,
    writable: false
  });

  const rules = globalThis.__k9r;
  if (!rules) return;

  const {
    STRONG_BLOCK_SELECTORS,
    AGGRESSIVE_BLOCK_SELECTORS,
    buildRemovePaywallUrl,
    isBypassExcludedUrl,
    isIgnoredBypassHost,
    classifyBypassPage
  } = rules;

  let enabled = false;
  let ignoredDomains = [];
  let themeMode = 'dark';
  let dismissedForPage = false;
  let redirected = false;
  let bannerHost = null;
  let fallbackTimer = null;

  function clearFallbackTimer() {
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function removeBanner() {
    if (bannerHost && bannerHost.isConnected) {
      bannerHost.remove();
    }
    bannerHost = null;
  }

  function redirectToBypass(targetUrl) {
    if (redirected || !enabled) return;
    redirected = true;
    clearFallbackTimer();
    removeBanner();
    window.location.replace(buildRemovePaywallUrl(targetUrl));
  }

  const strongSelectorGroup = STRONG_BLOCK_SELECTORS.join(', ');
  const aggressiveSelectorGroup = AGGRESSIVE_BLOCK_SELECTORS.join(', ');

  function findFirstMatchingGroup(groupStr, fallbackSelectors) {
    if (!groupStr) return '';
    try {
      return document.querySelector(groupStr) ? fallbackSelectors[0] || groupStr : '';
    } catch {
      for (const sel of fallbackSelectors) {
        try {
          if (document.querySelector(sel)) return sel;
        } catch {
          // Ignore invalid selector edge cases.
        }
      }
      return '';
    }
  }

  function isDarkTheme() {
    if (themeMode === 'light') return false;
    if (themeMode === 'dark') return true;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  }

  function showBypassBanner(reasonText) {
    if (bannerHost || dismissedForPage || !enabled) return;
    const mountParent = document.body || document.documentElement;
    if (!mountParent) return;

    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });

    const dark = isDarkTheme();
    const bg = dark ? '#101521' : '#ffffff';
    const border = dark ? '#2f3d58' : '#cbd5e1';
    const text = dark ? '#f1f5f9' : '#0f172a';
    const subtext = dark ? '#94a3b8' : '#475569';
    const btnBg = dark ? '#1e293b' : '#f1f5f9';
    const btnBorder = dark ? '#334155' : '#cbd5e1';

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      .bx-banner {
        position: fixed;
        top: 14px;
        right: 14px;
        z-index: 2147483647;
        max-width: 440px;
        background: ${bg};
        color: ${text};
        border: 1px solid ${border};
        border-radius: 12px;
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
        padding: 12px 14px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .bx-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }
      .bx-title {
        font-size: 13px;
        font-weight: 700;
        line-height: 1.3;
      }
      .bx-reason {
        font-size: 12px;
        color: ${subtext};
        margin-top: 2px;
        line-height: 1.35;
        word-break: break-word;
      }
      .bx-close {
        border: none;
        background: transparent;
        color: ${subtext};
        font-size: 16px;
        line-height: 1;
        cursor: pointer;
        padding: 2px 4px;
      }
      .bx-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .bx-btn {
        border-radius: 8px;
        border: 1px solid ${btnBorder};
        background: ${btnBg};
        color: ${text};
        font-size: 12px;
        font-weight: 600;
        padding: 6px 11px;
        cursor: pointer;
      }
      .bx-btn.primary {
        background: #4f8cff;
        border-color: #4f8cff;
        color: #ffffff;
      }
    `;

    const wrap = document.createElement('div');
    wrap.className = 'bx-banner';
    wrap.setAttribute('role', 'status');

    const top = document.createElement('div');
    top.className = 'bx-top';

    const info = document.createElement('div');
    const titleEl = document.createElement('div');
    titleEl.className = 'bx-title';
    titleEl.textContent = 'Blocked or paywalled page detected';

    const reasonEl = document.createElement('div');
    reasonEl.className = 'bx-reason';
    reasonEl.textContent = reasonText || 'This page appears blocked or restricted.';
    info.append(titleEl, reasonEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bx-close';
    closeBtn.textContent = 'x';
    closeBtn.title = 'Dismiss';
    closeBtn.addEventListener('click', () => {
      dismissedForPage = true;
      removeBanner();
    });

    top.append(info, closeBtn);

    const actions = document.createElement('div');
    actions.className = 'bx-actions';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'bx-btn primary';
    openBtn.textContent = 'Open in RemovePaywall';
    openBtn.addEventListener('click', () => {
      redirectToBypass(window.location.href);
    });

    const ignoreBtn = document.createElement('button');
    ignoreBtn.type = 'button';
    ignoreBtn.className = 'bx-btn';
    ignoreBtn.textContent = 'Ignore Site';
    ignoreBtn.addEventListener('click', async () => {
      dismissedForPage = true;
      removeBanner();
      try {
        await chrome.runtime.sendMessage({
          type: 'IGNORE_BYPASS_DOMAIN',
          hostname: window.location.hostname
        });
      } catch {
        // Ignore if service worker is unavailable.
      }
    });

    actions.append(openBtn, ignoreBtn);
    wrap.append(top, actions);
    shadow.append(style, wrap);
    mountParent.appendChild(host);
    bannerHost = host;
  }

  function scheduleBlankLoadFallback() {
    clearFallbackTimer();
    const runFallbackCheck = () => {
      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        if (!enabled || redirected || isBypassExcludedUrl(window.location.href)) return;
        if (isIgnoredBypassHost(window.location.hostname, ignoredDomains)) return;

        const articleMounted = Boolean(
          document.querySelector(
            'article, main, [role="main"], .post-content, .article-content, .entry-content, .story-body'
          )
        );
        if (articleMounted) return;

        const textLength = (document.body ? document.body.innerText : '').trim().length;
        if (textLength < 300) {
          redirectToBypass(window.location.href);
        }
      }, 2500);
    };

    if (document.readyState === 'complete') {
      runFallbackCheck();
    } else {
      window.addEventListener('load', runFallbackCheck, { once: true });
    }
  }

  function evaluateCurrentPage() {
    const currentUrl = window.location.href;
    if (!enabled || redirected || isBypassExcludedUrl(currentUrl)) {
      clearFallbackTimer();
      removeBanner();
      return;
    }

    if (isIgnoredBypassHost(window.location.hostname, ignoredDomains)) {
      clearFallbackTimer();
      removeBanner();
      return;
    }

    const titleDecision = classifyBypassPage({
      url: currentUrl,
      title: document.title,
      matchedStrongSelector: '',
      matchedAggressiveSelector: ''
    });

    if (titleDecision.action === 'redirect') {
      redirectToBypass(currentUrl);
      return;
    }
    if (titleDecision.action === 'banner') {
      showBypassBanner(titleDecision.reason);
      return;
    }

    const matchedStrongSelector = findFirstMatchingGroup(
      strongSelectorGroup,
      STRONG_BLOCK_SELECTORS
    );
    const matchedAggressiveSelector = matchedStrongSelector
      ? matchedStrongSelector
      : titleDecision.isListed
        ? findFirstMatchingGroup(aggressiveSelectorGroup, AGGRESSIVE_BLOCK_SELECTORS)
        : '';

    const decision = classifyBypassPage({
      url: currentUrl,
      title: document.title,
      matchedStrongSelector,
      matchedAggressiveSelector
    });

    if (decision.action === 'redirect') {
      redirectToBypass(currentUrl);
      return;
    }

    if (decision.action === 'banner') {
      showBypassBanner(decision.reason);
      return;
    }

    if (decision.isListed) {
      scheduleBlankLoadFallback();
    }
  }

  async function init() {
    try {
      const [localData, sessionData] = await Promise.all([
        chrome.storage.local.get(['qol', 'theme']),
        chrome.storage.session?.get
          ? chrome.storage.session.get('ignoredBypassDomains')
          : Promise.resolve({})
      ]);
      enabled = Boolean(localData?.qol?.autoBypassBlocked);
      if (localData?.theme) themeMode = localData.theme;
      ignoredDomains = Array.isArray(sessionData?.ignoredBypassDomains)
        ? sessionData.ignoredBypassDomains
        : [];
      evaluateCurrentPage();
    } catch {
      // Ignore storage access errors on closing tabs.
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local') {
        if (changes.qol) {
          enabled = Boolean(changes.qol.newValue?.autoBypassBlocked);
          evaluateCurrentPage();
        }
        if (changes.theme?.newValue) {
          themeMode = changes.theme.newValue;
        }
      } else if (areaName === 'session' && changes.ignoredBypassDomains) {
        ignoredDomains = Array.isArray(changes.ignoredBypassDomains.newValue)
          ? changes.ignoredBypassDomains.newValue
          : [];
        evaluateCurrentPage();
      }
    });
  }

  init();
})();
