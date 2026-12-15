(() => {
  const SEEN_SYM = Symbol.for('kq7z.p');
  if (globalThis[SEEN_SYM]) return;
  Object.defineProperty(globalThis, SEEN_SYM, {
    value: true,
    configurable: false,
    enumerable: false,
    writable: false
  });

  function randHex(bytes = 8) {
    const buf = new Uint8Array(bytes);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  const PROMPT_EVENT = `_${randHex(6)}`;
  const DECISION_EVENT = `_${randHex(6)}`;
  const CONFIG_EVENT = `_${randHex(6)}`;
  const SEED_EVENT = `_${randHex(6)}`;
  const BRIDGE_AUTH = randHex(16);

  function clearBootAttrs() {
    document.documentElement?.removeAttribute('data-__fsb');
    document.documentElement?.removeAttribute('data-__mgb');
  }

  function publishBootAttrs() {
    if (!document.documentElement) return false;
    document.documentElement.setAttribute('data-__fsb', SEED_EVENT);
    document.documentElement.setAttribute(
      'data-__mgb',
      JSON.stringify({ p: PROMPT_EVENT, d: DECISION_EVENT, c: CONFIG_EVENT, k: BRIDGE_AUTH })
    );
    document.dispatchEvent(new CustomEvent('__fsb_init'));
    document.dispatchEvent(new CustomEvent('__mgb_init'));
    queueMicrotask(clearBootAttrs);
    return true;
  }

  let bootPublished = publishBootAttrs();
  if (!bootPublished) {
    const tryPublish = () => {
      if (bootPublished || !document.documentElement) return;
      bootPublished = publishBootAttrs();
      if (bootPublished) {
        observer.disconnect();
        document.removeEventListener('DOMContentLoaded', tryPublish, true);
      }
    };
    const observer = new MutationObserver(tryPublish);
    observer.observe(document, { childList: true });
    document.addEventListener('DOMContentLoaded', tryPublish, true);
  }

  let protectionState = {
    fingerprintMode: 'standard',
    clipboardCopyGuard: false,
    crossOriginFormGuard: true,
    secretPasteGuard: false,
    fullscreenLoginGuard: false,
    clickfixGuard: true,
    oauthScopeGuard: true,
    blobDataCredentialGuard: true,
    linkSwapGuard: false,
    postMessageGuardMode: 'off',
    reverseTabnabGuard: true,
    protectionAllowlist: [],
    allowedFormTargets: []
  };

  let themeMode = 'dark';
  let cachedIsAllowlisted = false;
  let pendingCopy = null;
  let lastSubmitter = null;
  let lastSubmitterTimer = null;
  let activeModalHost = null;
  let activeModalCleanup = null;
  let fullscreenBannerHost = null;
  let fullscreenObserver = null;
  let fullscreenRafId = 0;
  let fullscreenPendingRoots = new Set();
  let oauthBannerHost = null;
  let oauthDismissed = false;
  let oauthObserver = null;
  let oauthTimer = null;
  let blobOverlayHost = null;
  let blobGuardBypassed = false;
  let blobObserver = null;
  let blobRafId = 0;
  let bgRedirectBannerHost = null;
  let lastRecordedAnchor = null;
  const bypassedForms = new WeakSet();

  const guardListenerState = {
    copy: false,
    form: false,
    paste: false,
    fullscreen: false,
    linkSwap: false
  };

  function syncSessionSeed() {
    if (!chrome?.storage?.session) return;
    chrome.storage.session.get('fpSessionSeed').then((data) => {
      const seed = data?.fpSessionSeed;
      if (typeof seed === 'string' && seed.length > 0) {
        document.dispatchEvent(new CustomEvent(SEED_EVENT, { detail: seed }));
      }
    }).catch(() => {});
  }

  const TWO_PART_TLDS = new Set([
    'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'net.uk',
    'com.au', 'net.au', 'org.au', 'edu.au',
    'co.jp', 'ne.jp', 'or.jp', 'ac.jp',
    'com.vn', 'net.vn', 'org.vn', 'edu.vn', 'gov.vn',
    'com.br', 'com.mx', 'com.cn', 'com.tw', 'com.hk', 'com.sg',
    'co.kr', 'co.in', 'co.nz', 'co.za', 'com.tr'
  ]);

  function syncMainGuardConfig() {
    const allowed = isCurrentSiteAllowlisted();
    document.dispatchEvent(new CustomEvent(CONFIG_EVENT, {
      detail: {
        clickfix: !allowed && protectionState.clickfixGuard,
        postMessageMode: allowed ? 'off' : protectionState.postMessageGuardMode,
        reverseTabnab: !allowed && protectionState.reverseTabnabGuard,
        auth: BRIDGE_AUTH
      }
    }));
  }

  function applyProtectionConfig(raw = {}) {
    protectionState = {
      fingerprintMode: raw.fingerprintMode || 'standard',
      clipboardCopyGuard: Boolean(raw.clipboardCopyGuard),
      crossOriginFormGuard: raw.crossOriginFormGuard === undefined ? true : Boolean(raw.crossOriginFormGuard),
      secretPasteGuard: Boolean(raw.secretPasteGuard),
      fullscreenLoginGuard: Boolean(raw.fullscreenLoginGuard),
      clickfixGuard: raw.clickfixGuard === undefined ? true : Boolean(raw.clickfixGuard),
      oauthScopeGuard: raw.oauthScopeGuard === undefined ? true : Boolean(raw.oauthScopeGuard),
      blobDataCredentialGuard: raw.blobDataCredentialGuard === undefined ? true : Boolean(raw.blobDataCredentialGuard),
      linkSwapGuard: Boolean(raw.linkSwapGuard),
      postMessageGuardMode:
        raw.postMessageGuardMode === 'silent' || raw.postMessageGuardMode === 'modal'
          ? raw.postMessageGuardMode
          : 'off',
      reverseTabnabGuard: raw.reverseTabnabGuard === undefined ? true : Boolean(raw.reverseTabnabGuard),
      protectionAllowlist: Array.isArray(raw.protectionAllowlist) ? raw.protectionAllowlist : [],
      allowedFormTargets: Array.isArray(raw.allowedFormTargets) ? raw.allowedFormTargets : []
    };
    cachedIsAllowlisted = isHostInAllowlist(location.hostname, protectionState.protectionAllowlist);
    syncMainGuardConfig();
    syncGuardListeners();
  }

  function loadInitialState() {
    chrome.storage.local.get(['protection', 'theme']).then((data) => {
      if (data?.protection) applyProtectionConfig(data.protection);
      if (data?.theme) themeMode = data.theme;
      if (!protectionState.fullscreenLoginGuard || cachedIsAllowlisted) {
        removeFullscreenBanner();
      }
      evaluateOAuthBanner?.();
      evaluateBlobDataOverlay?.();
    }).catch(() => {});
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes.protection?.newValue) {
      applyProtectionConfig(changes.protection.newValue);
      if (!protectionState.fullscreenLoginGuard || cachedIsAllowlisted) {
        removeFullscreenBanner();
      }
      evaluateOAuthBanner?.();
      evaluateBlobDataOverlay?.();
    }
    if (changes.theme?.newValue) {
      themeMode = changes.theme.newValue;
    }
  });

  function isCurrentSiteAllowlisted() {
    return cachedIsAllowlisted;
  }

  function normalizeHost(host) {
    return String(host || '').toLowerCase().replace(/\.+$/, '');
  }

  function isHostInAllowlist(hostname, list) {
    const host = normalizeHost(hostname);
    if (!host || !Array.isArray(list)) return false;
    for (const entry of list) {
      const clean = normalizeHost(entry);
      if (!clean) continue;
      if (host === clean || host.endsWith(`.${clean}`)) return true;
    }
    return false;
  }

  function getRootDomain(hostname) {
    const host = normalizeHost(hostname);
    if (!host || host === 'localhost' || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
      return host;
    }
    const parts = host.split('.').filter(Boolean);
    if (parts.length <= 2) return host;
    const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
    if (TWO_PART_TLDS.has(lastTwo) && parts.length >= 3) {
      return `${parts[parts.length - 3]}.${lastTwo}`;
    }
    return lastTwo;
  }

  function resolveEffectiveTheme() {
    if (themeMode === 'light') return 'light';
    if (themeMode === 'system') {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return 'dark';
  }

  function getUiPalette() {
    if (resolveEffectiveTheme() === 'light') {
      return {
        bg: '#ffffff',
        bgSubtle: '#f1f5f9',
        border: '#cbd5e1',
        text: '#0f172a',
        muted: '#475569',
        accent: '#2563eb',
        danger: '#dc2626',
        dangerSoft: 'rgba(220, 38, 38, 0.1)',
        warningBg: '#fef3c7',
        warningBorder: '#f59e0b',
        warningText: '#78350f'
      };
    }
    return {
      bg: '#181b22',
      bgSubtle: '#20242e',
      border: '#334155',
      text: '#f1f5f9',
      muted: '#94a3b8',
      accent: '#4f8cff',
      danger: '#ef5f5f',
      dangerSoft: 'rgba(239, 95, 95, 0.16)',
      warningBg: '#2b2112',
      warningBorder: '#f59e0b',
      warningText: '#fde68a'
    };
  }

  function closeModal() {
    if (activeModalCleanup) {
      activeModalCleanup();
      activeModalCleanup = null;
    }
    if (activeModalHost) {
      activeModalHost.remove();
      activeModalHost = null;
    }
  }

  function openGuardModal(modalConfig) {
    const { title, description, fields, actions, onDismiss } = modalConfig;
    closeModal();
    let settled = false;
    const dismissModal = () => {
      closeModal();
      if (!settled) {
        settled = true;
        onDismiss?.();
      }
    };
    const p = getUiPalette();
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
      .backdrop {
        position: fixed; inset: 0; z-index: 2147483647;
        background: rgba(8, 10, 16, 0.72);
        display: flex; align-items: center; justify-content: center; padding: 16px;
      }
      .card {
        width: 100%; max-width: 480px; border-radius: 12px;
        background: ${p.bg}; color: ${p.text};
        border: 1px solid ${p.border};
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
        padding: 18px; display: flex; flex-direction: column; gap: 12px;
      }
      .head { display: flex; align-items: center; gap: 10px; }
      .badge {
        width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0;
        display: inline-flex; align-items: center; justify-content: center;
        background: ${p.dangerSoft}; color: ${p.danger}; font-weight: 800; font-size: 15px;
      }
      h2 { margin: 0; font-size: 15px; font-weight: 700; color: ${p.text}; }
      .desc { margin: 0; font-size: 12.5px; line-height: 1.45; color: ${p.muted}; }
      .field {
        background: ${p.bgSubtle}; border: 1px solid ${p.border};
        border-radius: 8px; padding: 9px 10px;
      }
      .field-label { font-size: 11px; font-weight: 600; color: ${p.muted}; margin-bottom: 4px; }
      .field-value {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11.5px; color: ${p.text}; white-space: pre-wrap; word-break: break-word;
        max-height: 110px; overflow: auto;
      }
      .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 4px; }
      button {
        border: 1px solid ${p.border}; background: ${p.bgSubtle}; color: ${p.text};
        border-radius: 8px; padding: 7px 12px; font-size: 12.5px; font-weight: 600; cursor: pointer;
      }
      button:hover { filter: brightness(1.08); }
      button.primary { background: ${p.accent}; border-color: ${p.accent}; color: #fff; }
      button.danger { background: ${p.dangerSoft}; border-color: ${p.danger}; color: ${p.danger}; }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    const card = document.createElement('div');
    card.className = 'card';

    const head = document.createElement('div');
    head.className = 'head';
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = '!';
    const heading = document.createElement('h2');
    heading.textContent = title;
    head.append(badge, heading);

    const descEl = document.createElement('p');
    descEl.className = 'desc';
    descEl.textContent = description;

    card.append(head, descEl);

    for (const f of fields || []) {
      const box = document.createElement('div');
      box.className = 'field';
      const lbl = document.createElement('div');
      lbl.className = 'field-label';
      lbl.textContent = f.label;
      const val = document.createElement('div');
      val.className = 'field-value';
      val.textContent = f.value;
      box.append(lbl, val);
      card.appendChild(box);
    }

    const actionsRow = document.createElement('div');
    actionsRow.className = 'actions';
    for (const act of actions || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (act.variant) btn.className = act.variant;
      btn.textContent = act.label;
      btn.addEventListener('click', () => {
        if (act.confirm) {
          settled = true;
          openGuardModal({
            title: act.confirm.title,
            description: act.confirm.description,
            fields,
            onDismiss,
            actions: [
              {
                label: 'Back',
                onClick: () => openGuardModal(modalConfig)
              },
              {
                label: act.confirm.confirmLabel || act.label,
                variant: 'danger',
                onClick: act.onClick
              }
            ]
          });
          return;
        }
        settled = true;
        closeModal();
        act.onClick?.();
      });
      actionsRow.appendChild(btn);
    }
    card.appendChild(actionsRow);
    backdrop.appendChild(card);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) dismissModal();
    });

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        dismissModal();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    activeModalCleanup = () => {
      document.removeEventListener('keydown', onKeyDown, true);
    };

    shadow.append(style, backdrop);
    (document.documentElement || document.body).appendChild(host);
    activeModalHost = host;
  }

  function trustCurrentSite() {
    chrome.runtime.sendMessage({
      type: 'SET_SITE_TRUST',
      hostname: location.hostname,
      trusted: true
    }).catch(() => {});
  }

  // --- Guard #1: Clipboard & Hidden-Text Copy Guard ---
  function isNodeExcludedFromVisibleCopy(el, exclusionCache) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    const visited = [];
    let cur = el;
    let excluded = false;

    while (cur && cur.nodeType === Node.ELEMENT_NODE) {
      if (exclusionCache && exclusionCache.has(cur)) {
        excluded = exclusionCache.get(cur);
        break;
      }
      visited.push(cur);
      const cs = getComputedStyle(cur);
      if (
        cs.display === 'none' ||
        cs.visibility === 'hidden' ||
        cs.visibility === 'collapse' ||
        cs.userSelect === 'none' ||
        cs.webkitUserSelect === 'none' ||
        parseFloat(cs.opacity) === 0 ||
        parseFloat(cs.fontSize) === 0 ||
        cs.color === 'rgba(0, 0, 0, 0)' ||
        cs.color === 'transparent' ||
        cs.clip === 'rect(0px, 0px, 0px, 0px)' ||
        cs.clipPath === 'inset(50%)'
      ) {
        excluded = true;
        break;
      }
      if (cs.position === 'absolute' || cs.position === 'fixed') {
        const rect = cur.getBoundingClientRect();
        if (
          rect.right < -50 ||
          rect.bottom < -50 ||
          rect.left > window.innerWidth + 50 ||
          (rect.width <= 1 && rect.height <= 1 && cs.overflow === 'hidden')
        ) {
          excluded = true;
          break;
        }
      }
      cur = cur.parentElement;
    }

    if (exclusionCache) {
      for (const node of visited) {
        exclusionCache.set(node, excluded);
      }
    }
    return excluded;
  }

  function extractVisibleSelectionText(selection) {
    let visible = '';
    const exclusionCache = new Map();
    for (let r = 0; r < selection.rangeCount; r += 1) {
      const range = selection.getRangeAt(r);
      const ancestor = range.commonAncestorContainer;
      if (ancestor.nodeType === Node.TEXT_NODE) {
        if (!isNodeExcludedFromVisibleCopy(ancestor.parentElement, exclusionCache)) {
          visible += range.toString();
        }
        continue;
      }
      const walker = document.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        if (range.intersectsNode(node) && !isNodeExcludedFromVisibleCopy(node.parentElement, exclusionCache)) {
          let text = node.nodeValue || '';
          if (node === range.startContainer && node === range.endContainer) {
            text = text.slice(range.startOffset, range.endOffset);
          } else if (node === range.startContainer) {
            text = text.slice(range.startOffset);
          } else if (node === range.endContainer) {
            text = text.slice(0, range.endOffset);
          }
          visible += text;
        }
        node = walker.nextNode();
      }
    }
    return visible;
  }

  function normalizeForCompare(str) {
    return String(str || '')
      .replace(/\r\n/g, '\n')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  function writeClipboardSafely(text) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }

  function truncatePreview(text, maxLen = 400) {
    const str = String(text || '');
    return str.length > maxLen ? `${str.slice(0, maxLen)}...` : str;
  }

  function handleCopyCapture() {
    pendingCopy = null;
    if (!protectionState.clipboardCopyGuard || isCurrentSiteAllowlisted()) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

    const rawText = sel.toString();
    if (!rawText || !rawText.trim()) return;

    const visibleText = extractVisibleSelectionText(sel);
    const hasHiddenTrap =
      visibleText.trim().length > 0 &&
      normalizeForCompare(rawText) !== normalizeForCompare(visibleText);

    pendingCopy = {
      rawText,
      visibleText: visibleText.trim().length > 0 ? visibleText : rawText,
      hasHiddenTrap
    };
  }

  function handleCopyBubble(event) {
    const snapshot = pendingCopy;
    pendingCopy = null;
    if (!snapshot || !protectionState.clipboardCopyGuard || isCurrentSiteAllowlisted()) return;

    const clipboardText = event.defaultPrevented && event.clipboardData
      ? event.clipboardData.getData('text/plain')
      : '';

    const rewritten =
      event.defaultPrevented &&
      typeof clipboardText === 'string' &&
      clipboardText.length > 0 &&
      normalizeForCompare(clipboardText) !== normalizeForCompare(snapshot.visibleText);

    if (!snapshot.hasHiddenTrap && !rewritten) return;

    const interceptedText = rewritten ? clipboardText : snapshot.rawText;
    if (snapshot.hasHiddenTrap && !event.defaultPrevented && event.clipboardData) {
      event.preventDefault();
      event.clipboardData.setData('text/plain', snapshot.visibleText);
    } else if (rewritten) {
      writeClipboardSafely(snapshot.visibleText);
    }

    openGuardModal({
      title: 'Clipboard Modification Detected',
      description: snapshot.hasHiddenTrap
        ? 'Hidden text inside your selection differed from what was visible on screen. Clean visible text was copied instead.'
        : 'This page altered the text you copied. Clean visible text was restored to your clipboard.',
      fields: [
        { label: 'Visible selection', value: truncatePreview(snapshot.visibleText) },
        { label: 'Page attempted to copy', value: truncatePreview(interceptedText) }
      ],
      actions: [
        {
          label: 'Trust This Site',
          confirm: {
            title: 'Confirm Trust Site',
            description: `All fingerprint blending and page guards will be paused on ${location.hostname}, and the page text will be copied.`,
            confirmLabel: 'Confirm Trust'
          },
          onClick: () => {
            trustCurrentSite();
            writeClipboardSafely(interceptedText);
          }
        },
        {
          label: 'Use Page Text',
          variant: 'danger',
          confirm: {
            title: 'Confirm Copy Modified Text',
            description: 'Your clipboard will be overwritten with the hidden or modified text from this page.',
            confirmLabel: 'Confirm Copy'
          },
          onClick: () => writeClipboardSafely(interceptedText)
        },
        {
          label: 'Keep Clean Text',
          variant: 'primary',
          onClick: () => writeClipboardSafely(snapshot.visibleText)
        }
      ]
    });
  }

  globalThis[Symbol.for('r8c.cg')] = (event) => {
    handleCopyCapture();
    handleCopyBubble(event);
  };

  // --- Guard #2: Cross-Origin Password Form Guard ---
  function handleFormClickCapture(event) {
    const btn = event.target?.closest?.('button[formaction], input[type="submit"][formaction], input[type="image"][formaction]');
    if (btn) {
      lastSubmitter = btn;
      if (lastSubmitterTimer) clearTimeout(lastSubmitterTimer);
      lastSubmitterTimer = setTimeout(() => {
        lastSubmitter = null;
      }, 500);
    }
  }

  function formContainsSensitiveField(form) {
    if (!form?.elements) return false;
    for (const el of form.elements) {
      const type = String(el.type || '').toLowerCase();
      const auto = String(el.getAttribute?.('autocomplete') || '').toLowerCase();
      if (type === 'password' || auto.startsWith('cc-')) {
        return true;
      }
    }
    return false;
  }

  function submitFormDirectly(form, submitter) {
    bypassedForms.add(form);
    if (typeof form.requestSubmit === 'function') {
      try {
        form.requestSubmit(submitter || undefined);
        return;
      } catch {
        // Fallback to native submit if submitter is invalid.
      }
    }
    HTMLFormElement.prototype.submit.call(form);
  }

  function handleFormSubmitCapture(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (bypassedForms.has(form)) return;
    if (!protectionState.crossOriginFormGuard || isCurrentSiteAllowlisted()) return;
    if (!formContainsSensitiveField(form)) return;

    const submitter = event.submitter || lastSubmitter;
    const rawAction =
      submitter?.getAttribute?.('formaction') ||
      form.getAttribute('action') ||
      location.href;

    let actionUrl;
    try {
      actionUrl = new URL(rawAction, location.href);
    } catch {
      return;
    }

    if (actionUrl.protocol !== 'http:' && actionUrl.protocol !== 'https:') return;

    const pageRoot = getRootDomain(location.hostname);
    const targetRoot = getRootDomain(actionUrl.hostname);
    if (!pageRoot || !targetRoot || pageRoot === targetRoot) return;

    const pairKey = `${pageRoot}->${targetRoot}`;
    if (protectionState.allowedFormTargets.includes(pairKey)) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    openGuardModal({
      title: 'Cross-Origin Credential Submission',
      description: 'This form is submitting login or payment fields to a different website.',
      fields: [
        { label: 'Current site', value: location.hostname },
        { label: 'Form destination', value: actionUrl.origin + actionUrl.pathname }
      ],
      actions: [
        { label: 'Cancel Submit', variant: 'primary' },
        {
          label: 'Submit Once',
          variant: 'danger',
          confirm: {
            title: 'Confirm Cross-Origin Submit',
            description: `Your credentials will be sent from ${location.hostname} to ${actionUrl.origin}.`,
            confirmLabel: 'Confirm Submit'
          },
          onClick: () => submitFormDirectly(form, submitter)
        },
        {
          label: 'Always Allow Target',
          confirm: {
            title: 'Confirm Always Allow Target',
            description: `Future credential submissions from ${pageRoot} to ${targetRoot} will be allowed automatically without asking.`,
            confirmLabel: 'Confirm Always Allow'
          },
          onClick: () => {
            chrome.runtime.sendMessage({
              type: 'ALLOW_FORM_TARGET',
              sourceHost: pageRoot,
              targetHost: targetRoot
            }).catch(() => {});
            submitFormDirectly(form, submitter);
          }
        }
      ]
    });
  }

  // --- Guard #3: Secret & API-Key Paste Guard (default off) ---
  const SECRET_PATTERNS = [
    /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
    /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
    /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\bAIza[0-9A-Za-z_-]{35}\b/,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
    /(?:SECRET|TOKEN|PRIVATE_KEY|API_KEY|PASSWORD)\s*=\s*['"]?[A-Za-z0-9_/+=-]{14,}/i
  ];

  function maskSecretPreview(raw) {
    const trimmed = String(raw || '').trim();
    if (trimmed.length <= 14) return '************';
    return `${trimmed.slice(0, 6)}********${trimmed.slice(-4)}`;
  }

  function insertTextIntoActiveTarget(target, text) {
    if (!target) return;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      const next = target.value.slice(0, start) + text + target.value.slice(end);
      const proto = target instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(target, next);
      } else {
        target.value = next;
      }
      const caret = start + text.length;
      target.setSelectionRange(caret, caret);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (target.isContentEditable) {
      document.execCommand('insertText', false, text);
    }
  }

  function handlePasteCapture(event) {
    if (!protectionState.secretPasteGuard || isCurrentSiteAllowlisted()) return;
    const text = event.clipboardData?.getData('text/plain');
    if (!text || text.length < 14) return;

    const matched = SECRET_PATTERNS.some((re) => re.test(text));
    if (!matched) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    const target = event.target instanceof Element ? event.target : document.activeElement;

    openGuardModal({
      title: 'Sensitive Secret Paste Blocked',
      description: 'The pasted text matches an API key, private key, or secret token pattern. Confirm before pasting into this site.',
      fields: [
        { label: 'Target site', value: location.hostname },
        { label: 'Masked snippet', value: maskSecretPreview(text) }
      ],
      actions: [
        { label: 'Cancel Paste', variant: 'primary' },
        {
          label: 'Paste Once',
          variant: 'danger',
          confirm: {
            title: 'Confirm Secret Paste',
            description: `The matched secret or API key will be pasted into ${location.hostname}.`,
            confirmLabel: 'Confirm Paste'
          },
          onClick: () => insertTextIntoActiveTarget(target, text)
        },
        {
          label: 'Trust This Site',
          confirm: {
            title: 'Confirm Trust Site',
            description: `All fingerprint blending and page guards will be paused on ${location.hostname}, and the secret will be pasted.`,
            confirmLabel: 'Confirm Trust'
          },
          onClick: () => {
            trustCurrentSite();
            insertTextIntoActiveTarget(target, text);
          }
        }
      ]
    });
  }

  // --- Guard #5: Fullscreen Login Spoof Guard (default off) ---
  const LOGIN_INPUT_SELECTOR =
    'input[type="password"], input[autocomplete="current-password"], input[autocomplete="new-password"]';

  function removeFullscreenBanner() {
    if (fullscreenRafId) {
      cancelAnimationFrame(fullscreenRafId);
      fullscreenRafId = 0;
    }
    fullscreenPendingRoots.clear();
    if (fullscreenObserver) {
      fullscreenObserver.disconnect();
      fullscreenObserver = null;
    }
    if (fullscreenBannerHost) {
      fullscreenBannerHost.remove();
      fullscreenBannerHost = null;
    }
  }

  function hasLoginPromptInside(rootEl) {
    if (!rootEl) return false;
    if (rootEl.matches?.(LOGIN_INPUT_SELECTOR)) return true;
    return Boolean(rootEl.querySelector?.(LOGIN_INPUT_SELECTOR));
  }

  function showFullscreenWarningBanner(fsRoot) {
    if (fullscreenBannerHost && fullscreenBannerHost.parentNode === fsRoot) return;
    removeFullscreenBanner();

    const p = getUiPalette();
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
      .bar {
        position: fixed; top: 10px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; max-width: 720px; width: calc(100% - 24px);
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 10px 14px; border-radius: 10px;
        background: ${p.warningBg}; color: ${p.warningText};
        border: 1px solid ${p.warningBorder};
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
        font-size: 12.5px; font-weight: 600;
      }
      .actions { display: flex; gap: 8px; flex-shrink: 0; }
      button {
        border: 1px solid ${p.warningBorder}; background: transparent; color: ${p.warningText};
        border-radius: 6px; padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      button.exit { background: ${p.warningBorder}; color: #111827; }
    `;

    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.setAttribute('role', 'alert');

    const msg = document.createElement('span');
    msg.textContent = `Fullscreen mode active with a password prompt on ${location.hostname}. Verify this is not a spoofed login window.`;

    const actions = document.createElement('div');
    actions.className = 'actions';

    const exitBtn = document.createElement('button');
    exitBtn.type = 'button';
    exitBtn.className = 'exit';
    exitBtn.textContent = 'Exit Fullscreen';
    exitBtn.addEventListener('click', () => {
      document.exitFullscreen?.().catch(() => {});
    });

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.addEventListener('click', () => {
      if (fullscreenBannerHost) {
        fullscreenBannerHost.remove();
        fullscreenBannerHost = null;
      }
    });

    actions.append(exitBtn, dismissBtn);
    bar.append(msg, actions);
    shadow.append(style, bar);
    fsRoot.appendChild(host);
    fullscreenBannerHost = host;
  }

  function handleFullscreenChange() {
    const fsRoot = document.fullscreenElement;
    if (!fsRoot || !protectionState.fullscreenLoginGuard || isCurrentSiteAllowlisted()) {
      removeFullscreenBanner();
      return;
    }

    if (hasLoginPromptInside(fsRoot)) {
      showFullscreenWarningBanner(fsRoot);
      return;
    }

    if (fullscreenObserver) fullscreenObserver.disconnect();
    fullscreenPendingRoots.clear();

    const checkAddedRoots = () => {
      fullscreenRafId = 0;
      if (document.fullscreenElement !== fsRoot || !protectionState.fullscreenLoginGuard || isCurrentSiteAllowlisted()) {
        fullscreenPendingRoots.clear();
        return;
      }
      const roots = Array.from(fullscreenPendingRoots);
      fullscreenPendingRoots.clear();
      for (const root of roots) {
        if (root.isConnected && hasLoginPromptInside(root)) {
          showFullscreenWarningBanner(fsRoot);
          fullscreenObserver?.disconnect();
          fullscreenObserver = null;
          return;
        }
      }
    };

    fullscreenObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1) {
            fullscreenPendingRoots.add(node);
          }
        }
      }
      if (fullscreenPendingRoots.size > 0 && !fullscreenRafId) {
        fullscreenRafId = requestAnimationFrame(checkAddedRoots);
      }
    });
    fullscreenObserver.observe(fsRoot, { childList: true, subtree: true });
  }

  // --- Shared Top Alert Banner Helper (OAuth & Background Redirect) ---
  function mountTopWarningBanner({ titleText, summaryText, leaveLabel = 'Leave Page', onLeave, onDismiss }) {
    const p = getUiPalette();
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;width:min(720px,calc(100vw - 24px));';
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
      .bar {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 11px 14px; border-radius: 10px;
        background: ${p.warningBg}; color: ${p.warningText};
        border: 1px solid ${p.warningBorder};
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
      }
      .copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
      .title { font-size: 13px; font-weight: 700; }
      .summary { font-size: 12px; line-height: 1.4; opacity: 0.95; }
      .actions { display: flex; gap: 8px; flex-shrink: 0; }
      button {
        border: 1px solid ${p.warningBorder}; background: transparent; color: ${p.warningText};
        border-radius: 6px; padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      button.leave { background: ${p.warningBorder}; color: #111827; }
    `;

    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.setAttribute('role', 'alert');

    const copy = document.createElement('div');
    copy.className = 'copy';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = titleText;
    const summary = document.createElement('div');
    summary.className = 'summary';
    summary.textContent = summaryText;
    copy.append(title, summary);

    const actions = document.createElement('div');
    actions.className = 'actions';

    if (onLeave) {
      const leaveBtn = document.createElement('button');
      leaveBtn.type = 'button';
      leaveBtn.className = 'leave';
      leaveBtn.textContent = leaveLabel;
      leaveBtn.addEventListener('click', onLeave);
      actions.appendChild(leaveBtn);
    }

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.addEventListener('click', () => {
      host.remove();
      onDismiss?.();
    });
    actions.appendChild(dismissBtn);

    bar.append(copy, actions);
    shadow.append(style, bar);
    (document.documentElement || document.body).appendChild(host);
    return host;
  }

  function leaveCurrentPageSafely() {
    if (history.length > 1) {
      history.back();
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: 'CLOSE_WARNING_TAB' }).catch(() => {
        location.replace('about:blank');
      });
    } catch {
      location.replace('about:blank');
    }
  }

  // --- MAIN World Prompt Bridge (#1 ClickFix & #5 Wildcard postMessage Modal) ---
  function sendMainDecision(id, allow) {
    document.dispatchEvent(new CustomEvent(DECISION_EVENT, { detail: { id, allow, auth: BRIDGE_AUTH } }));
  }

  document.addEventListener(PROMPT_EVENT, (event) => {
    const detail = event?.detail;
    if (!detail || typeof detail.id !== 'string') return;
    if (isCurrentSiteAllowlisted()) {
      sendMainDecision(detail.id, true);
      return;
    }

    if (detail.kind === 'clickfix') {
      if (!protectionState.clickfixGuard) {
        sendMainDecision(detail.id, true);
        return;
      }
      openGuardModal({
        title: 'Suspicious Clipboard Write Blocked',
        description: 'This page silently tried to copy a shell command to your clipboard.',
        fields: [
          { label: 'Current site', value: location.hostname },
          { label: 'Attempted clipboard payload', value: truncatePreview(detail.payload) }
        ],
        onDismiss: () => sendMainDecision(detail.id, false),
        actions: [
          {
            label: 'Block Write',
            variant: 'primary',
            onClick: () => sendMainDecision(detail.id, false)
          },
          {
            label: 'Allow Write',
            variant: 'danger',
            confirm: {
              title: 'Confirm Clipboard Write',
              description: 'This shell or loader command will be written to your clipboard.',
              confirmLabel: 'Confirm Allow'
            },
            onClick: () => sendMainDecision(detail.id, true)
          },
          {
            label: 'Trust This Site',
            confirm: {
              title: 'Confirm Trust Site',
              description: `All fingerprint blending and page guards will be paused on ${location.hostname}, and this write will proceed.`,
              confirmLabel: 'Confirm Trust'
            },
            onClick: () => {
              trustCurrentSite();
              sendMainDecision(detail.id, true);
            }
          }
        ]
      });
      return;
    }

    if (detail.kind === 'postmessage') {
      if (protectionState.postMessageGuardMode !== 'modal') {
        sendMainDecision(detail.id, true);
        return;
      }
      openGuardModal({
        title: 'Wildcard postMessage Token Leak',
        description: 'This page tried to broadcast an auth token to any embedded frame.',
        fields: [
          { label: 'Current site', value: location.hostname },
          { label: 'Matched snippet', value: maskSecretPreview(detail.preview) }
        ],
        onDismiss: () => sendMainDecision(detail.id, false),
        actions: [
          {
            label: 'Block Message',
            variant: 'primary',
            onClick: () => sendMainDecision(detail.id, false)
          },
          {
            label: 'Allow Message',
            variant: 'danger',
            confirm: {
              title: 'Confirm Wildcard Broadcast',
              description: 'The token will be sent in an unrestricted cross-frame message.',
              confirmLabel: 'Confirm Allow'
            },
            onClick: () => sendMainDecision(detail.id, true)
          },
          {
            label: 'Trust This Site',
            confirm: {
              title: 'Confirm Trust Site',
              description: `All fingerprint blending and page guards will be paused on ${location.hostname}, and this message will be sent.`,
              confirmLabel: 'Confirm Trust'
            },
            onClick: () => {
              trustCurrentSite();
              sendMainDecision(detail.id, true);
            }
          }
        ]
      });
    }
  }, true);

  // --- Guard #2: OAuth Consent & Device-Code Scope Guard ---
  const OAUTH_CAPABILITY_RULES = [
    { re: /\b(?:mail\.readwrite|mail\.send|mail\.read|https:\/\/mail\.google\.com\/|read,?\s*compose,?\s*send,?\s*and\s*permanently\s*delete\s*all\s*your\s*email)\b/i, label: 'Read or send your emails' },
    { re: /\b(?:offline_access|access_type=offline|have\s*offline\s*access)\b/i, label: 'Keep background access when you are away' },
    { re: /\b(?:files\.readwrite\.all|https:\/\/www\.googleapis\.com\/auth\/drive(?:\.file)?|see,\s*edit,\s*create,\s*and\s*delete\s*all\s*of\s*your\s*google\s*drive\s*files)\b/i, label: 'Read, modify, or delete cloud files' },
    { re: /\b(?:delete_repo|public_repo|repo|full\s*control\s*of\s*private\s*repositories)\b/i, label: 'Full read/write access to repositories' },
    { re: /\b(?:admin:org|write:org|directory\.readwrite\.all|user\.readwrite\.all|admin)\b/i, label: 'Administrative access to accounts or organizations' },
    { re: /\b(?:user:email|https:\/\/www\.googleapis\.com\/auth\/userinfo\.email)\b/i, label: 'Read your account email addresses' }
  ];

  function isOAuthConsentPage() {
    const host = normalizeHost(location.hostname);
    if (host === 'accounts.google.com') return true;
    if (host === 'login.microsoftonline.com') return true;
    if (host === 'github.com' && (location.pathname.startsWith('/login/oauth') || location.pathname.startsWith('/login/device'))) {
      return true;
    }
    return false;
  }

  function stopOAuthObserver() {
    if (oauthTimer) {
      clearTimeout(oauthTimer);
      oauthTimer = null;
    }
    if (oauthObserver) {
      oauthObserver.disconnect();
      oauthObserver = null;
    }
  }

  function matchOAuthRules(text, found) {
    if (!text) return;
    for (const rule of OAUTH_CAPABILITY_RULES) {
      if (rule.re.test(text) && !found.includes(rule.label)) {
        found.push(rule.label);
      }
    }
  }

  function detectOAuthCapabilities() {
    const found = [];
    const params = new URLSearchParams(location.search);
    const urlText = [params.get('scope') || '', params.get('access_type') || ''].join('\n');
    matchOAuthRules(urlText, found);

    const bodyText = document.body?.textContent?.slice(0, 6000) || '';
    matchOAuthRules(bodyText, found);
    return found;
  }

  function startOAuthObserver() {
    if (oauthObserver || oauthDismissed || window !== window.top || !isOAuthConsentPage()) return;
    if (!protectionState.oauthScopeGuard || isCurrentSiteAllowlisted()) return;
    const scheduleOAuthCheck = () => {
      if (oauthDismissed) {
        stopOAuthObserver();
        return;
      }
      if (oauthTimer) clearTimeout(oauthTimer);
      oauthTimer = setTimeout(evaluateOAuthBanner, 250);
    };
    const root = document.documentElement || document.body;
    if (!root) return;
    oauthObserver = new MutationObserver(scheduleOAuthCheck);
    oauthObserver.observe(root, { childList: true, subtree: true });
  }

  function evaluateOAuthBanner() {
    if (window !== window.top) return;
    if (oauthDismissed || !protectionState.oauthScopeGuard || isCurrentSiteAllowlisted() || !isOAuthConsentPage()) {
      stopOAuthObserver();
      if (oauthBannerHost) {
        oauthBannerHost.remove();
        oauthBannerHost = null;
      }
      return;
    }

    if (oauthBannerHost && document.contains(oauthBannerHost)) {
      stopOAuthObserver();
      return;
    }

    const capabilities = detectOAuthCapabilities();
    if (capabilities.length === 0) {
      startOAuthObserver();
      return;
    }

    stopOAuthObserver();
    oauthBannerHost = mountTopWarningBanner({
      titleText: 'High-Privilege OAuth Access Requested',
      summaryText: `Before clicking Allow, verify you trust this app to: ${capabilities.join('; ')}.`,
      leaveLabel: 'Cancel & Leave',
      onLeave: () => {
        oauthDismissed = true;
        stopOAuthObserver();
        leaveCurrentPageSafely();
      },
      onDismiss: () => {
        oauthDismissed = true;
        oauthBannerHost = null;
        stopOAuthObserver();
      }
    });
  }

  if (isOAuthConsentPage() && window === window.top) {
    document.addEventListener('DOMContentLoaded', () => {
      if (!oauthDismissed) evaluateOAuthBanner();
    }, { once: true });
    startOAuthObserver();
  }

  // --- Guard #3: blob: and data: URL Credential Guard ---
  function isBlobOrDataPage() {
    return location.protocol === 'blob:' || location.protocol === 'data:';
  }

  function pageHasCredentialFields() {
    return Boolean(
      document.querySelector(
        'input[type="password"], input[autocomplete^="cc-"], input[autocomplete="current-password"], input[autocomplete="new-password"]'
      )
    );
  }

  function stopBlobObserver() {
    if (blobRafId) {
      cancelAnimationFrame(blobRafId);
      blobRafId = 0;
    }
    if (blobObserver) {
      blobObserver.disconnect();
      blobObserver = null;
    }
  }

  function scheduleBlobEval() {
    if (blobRafId || blobGuardBypassed || (blobOverlayHost && document.contains(blobOverlayHost))) {
      return;
    }
    blobRafId = requestAnimationFrame(() => {
      blobRafId = 0;
      evaluateBlobDataOverlay();
    });
  }

  function ensureBlobObserver() {
    if (blobObserver || !document.documentElement) return;
    blobObserver = new MutationObserver(scheduleBlobEval);
    blobObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function removeBlobOverlay() {
    stopBlobObserver();
    if (blobOverlayHost) {
      blobOverlayHost.remove();
      blobOverlayHost = null;
    }
  }

  function evaluateBlobDataOverlay() {
    if (!isBlobOrDataPage() || blobGuardBypassed || !protectionState.blobDataCredentialGuard || isCurrentSiteAllowlisted()) {
      removeBlobOverlay();
      return;
    }
    if (blobOverlayHost && document.contains(blobOverlayHost)) {
      stopBlobObserver();
      return;
    }
    if (!pageHasCredentialFields()) {
      ensureBlobObserver();
      return;
    }

    stopBlobObserver();
    const p = getUiPalette();
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
      .backdrop {
        position: fixed; inset: 0; z-index: 2147483647;
        background: rgba(8, 10, 16, 0.94);
        display: flex; align-items: center; justify-content: center; padding: 20px;
      }
      .card {
        width: 100%; max-width: 480px; border-radius: 12px;
        background: ${p.bg}; color: ${p.text};
        border: 1px solid ${p.danger};
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
        padding: 20px; display: flex; flex-direction: column; gap: 12px;
      }
      h2 { margin: 0; font-size: 16px; font-weight: 700; color: ${p.danger}; }
      p { margin: 0; font-size: 13px; line-height: 1.5; color: ${p.muted}; }
      .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
      button {
        border: 1px solid ${p.border}; background: ${p.bgSubtle}; color: ${p.text};
        border-radius: 8px; padding: 8px 13px; font-size: 12.5px; font-weight: 600; cursor: pointer;
      }
      button.primary { background: ${p.accent}; border-color: ${p.accent}; color: #fff; }
      button.danger { background: ${p.dangerSoft}; border-color: ${p.danger}; color: ${p.danger}; }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    const card = document.createElement('div');
    card.className = 'card';

    const title = document.createElement('h2');
    title.textContent = `Credential Form Inside Local ${location.protocol} URL`;

    const desc = document.createElement('p');
    desc.textContent = 'This page is served from an untrusted local blob: or data: URL instead of a verified website domain and contains password or payment inputs.';

    const actions = document.createElement('div');
    actions.className = 'actions';

    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'primary';
    leaveBtn.textContent = 'Leave Page';
    leaveBtn.addEventListener('click', leaveCurrentPageSafely);

    const proceedBtn = document.createElement('button');
    proceedBtn.type = 'button';
    proceedBtn.className = 'danger';
    proceedBtn.textContent = 'Proceed Anyway';
    proceedBtn.addEventListener('click', () => {
      openGuardModal({
        title: 'Confirm Entering Local Blob/Data Form',
        description: `Only proceed if you intentionally opened this local ${location.protocol} page. Phishing kits often use local URLs to bypass domain checks.`,
        fields: [{ label: 'Page scheme', value: location.protocol }],
        actions: [
          { label: 'Stay Protected', variant: 'primary' },
          {
            label: 'Confirm Proceed',
            variant: 'danger',
            onClick: () => {
              blobGuardBypassed = true;
              removeBlobOverlay();
            }
          }
        ]
      });
    });

    actions.append(proceedBtn, leaveBtn);
    card.append(title, desc, actions);
    backdrop.appendChild(card);
    shadow.append(style, backdrop);
    (document.documentElement || document.body).appendChild(host);
    blobOverlayHost = host;
  }

  if (isBlobOrDataPage()) {
    document.addEventListener('DOMContentLoaded', scheduleBlobEval, { once: true });
    ensureBlobObserver();
  }

  // --- Guard #4: Click-Time Link Swap (Hover Spoofing) Guard ---
  const anchorInitialRoots = new WeakMap();

  function getAnchorRootDomain(anchor) {
    const rawHref = anchor?.getAttribute?.('href');
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return '';
    try {
      const parsed = new URL(anchor.href, location.href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return getRootDomain(parsed.hostname);
    } catch {
      return '';
    }
  }

  function recordAnchorOrigin(event) {
    if (!protectionState.linkSwapGuard || isCurrentSiteAllowlisted()) return;
    const anchor = event.target?.closest?.('a[href]');
    if (!anchor) return;
    if (event.type === 'mouseover' && anchor === lastRecordedAnchor) return;
    lastRecordedAnchor = anchor;
    const root = getAnchorRootDomain(anchor);
    if (root) anchorInitialRoots.set(anchor, root);
  }

  function handleLinkSwapClick(event) {
    if (!protectionState.linkSwapGuard || isCurrentSiteAllowlisted()) return;
    const anchor = event.target?.closest?.('a[href]');
    if (!anchor) return;
    const initialRoot = anchorInitialRoots.get(anchor);
    const currentRoot = getAnchorRootDomain(anchor);
    anchorInitialRoots.delete(anchor);
    if (!initialRoot || !currentRoot || initialRoot === currentRoot) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const destHref = anchor.href;
    const openTarget = anchor.target === '_blank' ? '_blank' : '_self';

    openGuardModal({
      title: 'Link Destination Changed on Click',
      description: 'This link pointed to a different domain when you hovered or pressed it than when the click completed.',
      fields: [
        { label: 'Initial domain', value: initialRoot },
        { label: 'Swapped destination', value: truncatePreview(destHref, 260) }
      ],
      actions: [
        { label: 'Cancel Navigation', variant: 'primary' },
        {
          label: 'Continue to New Site',
          variant: 'danger',
          confirm: {
            title: 'Confirm Swapped Destination',
            description: `You will navigate to ${currentRoot} instead of ${initialRoot}.`,
            confirmLabel: 'Confirm Continue'
          },
          onClick: () => {
            if (openTarget === '_blank') {
              window.open(destHref, '_blank', 'noopener');
            } else {
              location.assign(destHref);
            }
          }
        },
        {
          label: 'Trust This Site',
          confirm: {
            title: 'Confirm Trust Site',
            description: `All fingerprint blending and page guards will be paused on ${location.hostname}, and navigation will proceed.`,
            confirmLabel: 'Confirm Trust'
          },
          onClick: () => {
            trustCurrentSite();
            if (openTarget === '_blank') {
              window.open(destHref, '_blank', 'noopener');
            } else {
              location.assign(destHref);
            }
          }
        }
      ]
    });
  }

  function syncGuardListeners() {
    const active = !cachedIsAllowlisted;

    const wantCopy = active && protectionState.clipboardCopyGuard;
    if (wantCopy !== guardListenerState.copy) {
      guardListenerState.copy = wantCopy;
      if (wantCopy) {
        document.addEventListener('copy', handleCopyCapture, true);
        window.addEventListener('copy', handleCopyBubble, false);
      } else {
        document.removeEventListener('copy', handleCopyCapture, true);
        window.removeEventListener('copy', handleCopyBubble, false);
        pendingCopy = null;
      }
    }

    const wantForm = active && protectionState.crossOriginFormGuard;
    if (wantForm !== guardListenerState.form) {
      guardListenerState.form = wantForm;
      if (wantForm) {
        document.addEventListener('click', handleFormClickCapture, true);
        document.addEventListener('submit', handleFormSubmitCapture, true);
      } else {
        document.removeEventListener('click', handleFormClickCapture, true);
        document.removeEventListener('submit', handleFormSubmitCapture, true);
        lastSubmitter = null;
      }
    }

    const wantPaste = active && protectionState.secretPasteGuard;
    if (wantPaste !== guardListenerState.paste) {
      guardListenerState.paste = wantPaste;
      if (wantPaste) {
        document.addEventListener('paste', handlePasteCapture, true);
      } else {
        document.removeEventListener('paste', handlePasteCapture, true);
      }
    }

    const wantFullscreen = active && protectionState.fullscreenLoginGuard;
    if (wantFullscreen !== guardListenerState.fullscreen) {
      guardListenerState.fullscreen = wantFullscreen;
      if (wantFullscreen) {
        document.addEventListener('fullscreenchange', handleFullscreenChange);
      } else {
        document.removeEventListener('fullscreenchange', handleFullscreenChange);
        removeFullscreenBanner();
      }
    }

    const wantLinkSwap = active && protectionState.linkSwapGuard;
    if (wantLinkSwap !== guardListenerState.linkSwap) {
      guardListenerState.linkSwap = wantLinkSwap;
      if (wantLinkSwap) {
        document.addEventListener('mouseover', recordAnchorOrigin, false);
        document.addEventListener('mousedown', recordAnchorOrigin, true);
        document.addEventListener('click', handleLinkSwapClick, true);
      } else {
        document.removeEventListener('mouseover', recordAnchorOrigin, false);
        document.removeEventListener('mousedown', recordAnchorOrigin, true);
        document.removeEventListener('click', handleLinkSwapClick, true);
        lastRecordedAnchor = null;
      }
    }
  }

  // --- Guard #6: Background-Tab Redirect Alert Listener ---
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== 'BG_TAB_REDIRECT_ALERT') return;
    if (!protectionState.reverseTabnabGuard || isCurrentSiteAllowlisted()) return;
    if (bgRedirectBannerHost) bgRedirectBannerHost.remove();
    bgRedirectBannerHost = mountTopWarningBanner({
      titleText: 'Background Tab Redirected',
      summaryText: `This tab was navigated from ${message.fromOrigin || 'another site'} to ${location.hostname} while inactive. Verify this is not a spoofed login page.`,
      leaveLabel: 'Go Back',
      onLeave: leaveCurrentPageSafely,
      onDismiss: () => {
        bgRedirectBannerHost = null;
      }
    });
  });

  syncGuardListeners();
  syncSessionSeed();
  loadInitialState();
})();
