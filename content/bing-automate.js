(() => {
  const LOADED_SYM = Symbol();
  if (globalThis[LOADED_SYM]) return;
  globalThis[LOADED_SYM] = true;

  const RECENT_QUERY_HISTORY_LIMIT = 150;
  let aborted = false;
  const activeTimeouts = new Set();
  const activeObservers = new Set();
  const activeFrameHosts = new Set();
  const abortCallbacks = new Set();

  function onAbort(fn) {
    if (aborted) {
      try {
        fn();
      } catch {
        // Ignore abort callback errors.
      }
      return () => {};
    }
    abortCallbacks.add(fn);
    return () => {
      abortCallbacks.delete(fn);
    };
  }

  function trackTimeout(fn, ms) {
    const id = setTimeout(() => {
      activeTimeouts.delete(id);
      if (!aborted) fn();
    }, ms);
    activeTimeouts.add(id);
    return id;
  }

  function clearTrackedTimeout(id) {
    clearTimeout(id);
    activeTimeouts.delete(id);
  }

  function sleepTracked(ms) {
    return new Promise((resolve) => {
      if (aborted || ms <= 0) {
        resolve();
        return;
      }
      let settled = false;
      let offAbort = () => {};
      const finish = () => {
        if (settled) return;
        settled = true;
        offAbort();
        resolve();
      };
      const id = trackTimeout(finish, ms);
      offAbort = onAbort(() => {
        clearTrackedTimeout(id);
        finish();
      });
    });
  }

  function abortAutomation() {
    if (aborted) return;
    aborted = true;
    for (const id of activeTimeouts) {
      clearTimeout(id);
    }
    activeTimeouts.clear();
    for (const observer of activeObservers) {
      observer.disconnect();
    }
    activeObservers.clear();
    for (const cb of Array.from(abortCallbacks)) {
      abortCallbacks.delete(cb);
      try {
        cb();
      } catch {
        // Ignore abort callback errors.
      }
    }
    for (const host of activeFrameHosts) {
      try {
        host.remove();
      } catch {
        // Ignore DOM removal errors.
      }
    }
    activeFrameHosts.clear();
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes.bingAutomationRuntime) {
      const next = changes.bingAutomationRuntime.newValue;
      if (!next || !next.running) {
        abortAutomation();
      }
    }
    if (changes.automation) {
      const nextEnabled = changes.automation.newValue?.bing?.enabled;
      if (!nextEnabled) {
        abortAutomation();
      }
    }
  });

  function skewedRandomInt(min, max) {
    const lo = Math.ceil(Math.min(Number(min), Number(max)));
    const hi = Math.floor(Math.max(Number(min), Number(max)));
    if (hi <= lo) return lo;
    const sample = (Math.random() + Math.random()) / 2;
    return Math.min(hi, Math.max(lo, lo + Math.floor(sample * (hi - lo + 1))));
  }

  function jitterMs(baseMs, spreadMs = 200) {
    return Math.max(0, skewedRandomInt(baseMs - spreadMs, baseMs + spreadMs));
  }

  function getTypingDelayMs(charIndex = 0) {
    if (charIndex > 0 && Math.random() < 0.1) {
      return skewedRandomInt(220, 400);
    }
    return skewedRandomInt(45, 160);
  }

  function getDwellMs(minMs = 6000, maxMs = 12000) {
    return skewedRandomInt(minMs, maxMs);
  }

  function buildSearchUrl(searchTerm) {
    const term = String(searchTerm ?? '').trim();
    return `https://www.bing.com/search?pglt=419&PC=U523&q=${encodeURIComponent(term)}&FORM=ANNTA1&qs=ds`;
  }

  function sanitizeAsciiQuery(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || /[^\x20-\x7E]/.test(trimmed)) return '';

    const collapsed = trimmed.replace(/\s+/g, ' ');
    if (/\.\.\.|https?:\/\/|www\./i.test(collapsed)) return '';

    const cleaned = collapsed.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9?]+$/g, '').trim();
    if (cleaned.length < 4 || cleaned.length > 80) return '';

    const words = cleaned.split(' ').filter(Boolean);
    if (words.length < 2 || words.length > 7) return '';

    const letters = (cleaned.match(/[A-Za-z]/g) || []).length;
    const nonSpace = cleaned.replace(/\s/g, '').length;
    if (nonSpace === 0 || letters / nonSpace < 0.6) return '';

    return cleaned;
  }

  function getRandomTimeoutMs(config) {
    const min = Number(config.timeoutMin ?? 12);
    const max = Number(config.timeoutMax ?? 25);
    if (max <= min) return jitterMs(Math.max(1000, min * 1000), 250);
    return skewedRandomInt(min * 1000, max * 1000);
  }

  function buildRestCheckpoints(totalRemaining, config) {
    if (!config.randomRestEnabled || totalRemaining < 3) return [];
    const minCount = Math.max(1, Math.min(4, Number(config.restCountMin ?? 1)));
    const maxCount = Math.max(minCount, Math.min(4, Number(config.restCountMax ?? 2)));
    const desired = Math.floor(Math.random() * (maxCount - minCount + 1)) + minCount;
    const count = Math.min(desired, Math.max(0, Math.floor((totalRemaining - 1) / 2)));
    if (count <= 0) return [];

    const low = 2;
    const high = totalRemaining - 1;
    const span = high - low + 1;
    const checkpoints = [];
    for (let i = 0; i < count; i += 1) {
      const segStart = low + Math.floor((i * span) / count);
      const segEnd = Math.max(segStart, low + Math.floor(((i + 1) * span) / count) - 1);
      const pick = segStart + Math.floor(Math.random() * (segEnd - segStart + 1));
      checkpoints.push(pick);
    }
    return checkpoints;
  }

  function getRandomRestDurationMs(config) {
    const minMins = Math.max(1, Math.min(15, Number(config.restMinutesMin ?? 5)));
    const maxMins = Math.max(minMins, Math.min(15, Number(config.restMinutesMax ?? 10)));
    const minMs = minMins * 60000;
    const maxMs = maxMins * 60000;
    if (maxMs <= minMs) return Math.max(10000, jitterMs(minMs, 15000));
    return skewedRandomInt(minMs, maxMs);
  }

  function openUrlInStealthFrame(rawUrl, dwellMs = getDwellMs(6000, 11000), anchor = null) {
    return new Promise((resolve) => {
      if (aborted) {
        resolve(false);
        return;
      }
      let targetUrl = '';
      try {
        const parsed = new URL(String(rawUrl || ''), location.href);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          resolve(false);
          return;
        }
        targetUrl = parsed.href;
      } catch {
        resolve(false);
        return;
      }

      const mountRoot = document.documentElement || document.body;
      if (!mountRoot) {
        resolve(false);
        return;
      }

      const host = document.createElement('div');
      host.style.cssText =
        'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;left:-100vw;top:0;';
      let shadow = null;
      try {
        shadow = host.attachShadow({ mode: 'closed' });
      } catch {
        resolve(false);
        return;
      }

      const iframe = document.createElement('iframe');
      let frameName = '';
      if (anchor) {
        const buf = new Uint8Array(6);
        crypto.getRandomValues(buf);
        frameName = `f_${Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')}`;
        iframe.name = frameName;
      }
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.style.cssText =
        'position:fixed;width:1280px;height:800px;left:-100vw;top:0;border:0;opacity:0;pointer-events:none;';
      shadow.appendChild(iframe);
      mountRoot.appendChild(host);
      activeFrameHosts.add(host);

      let cleaned = false;
      let loadTimer = null;
      let dwellTimer = null;
      let offAbort = () => {};

      const cleanup = (didLoad) => {
        if (cleaned) return;
        cleaned = true;
        offAbort();
        if (loadTimer !== null) clearTrackedTimeout(loadTimer);
        if (dwellTimer !== null) clearTrackedTimeout(dwellTimer);
        iframe.removeEventListener('load', onLoad);
        activeFrameHosts.delete(host);
        try {
          host.remove();
        } catch {
          // Ignore DOM cleanup errors.
        }
        resolve(didLoad);
      };

      const startDwell = () => {
        if (cleaned) return;
        if (loadTimer !== null) {
          clearTrackedTimeout(loadTimer);
          loadTimer = null;
        }
        if (dwellTimer !== null) {
          clearTrackedTimeout(dwellTimer);
          dwellTimer = null;
        }
        if (aborted) {
          cleanup(false);
          return;
        }
        dwellTimer = trackTimeout(() => cleanup(true), Math.max(1000, dwellMs));
      };

      const onLoad = () => startDwell();
      offAbort = onAbort(() => cleanup(false));
      iframe.addEventListener('load', onLoad, { once: true });
      loadTimer = trackTimeout(startDwell, jitterMs(4500, 500));
      if (anchor) {
        const hadTarget = anchor.hasAttribute('target');
        const prevTarget = anchor.getAttribute('target');
        anchor.target = frameName;
        try {
          anchor.click();
        } finally {
          if (hadTarget && prevTarget !== null) {
            anchor.setAttribute('target', prevTarget);
          } else {
            anchor.removeAttribute('target');
          }
        }
      } else {
        iframe.src = targetUrl;
      }
    });
  }

  function dispatchHoverSignals(el) {
    if (!el) return;
    try {
      el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
    } catch {
      // Ignore synthetic event errors.
    }
  }

  async function openRandomSearchLink(isMobile, usedLinks = null, dwellMs = getDwellMs(6000, 11000)) {
    try {
      let searchLinks = isMobile
        ? document.querySelectorAll('.b_algoheader > a')
        : document.querySelectorAll('li.b_algo h2 a');

      const excludeDomains = ['britannica.com', 'sunshineseeker.com'];
      searchLinks = Array.from(searchLinks).filter((link) => {
        const metaText =
          link.closest('.b_algo')?.querySelector('.b_tpcn div.tpmeta')?.innerText || '';
        return !excludeDomains.some((domain) => metaText.includes(domain));
      });

      if (usedLinks && searchLinks.length > 0) {
        const unused = searchLinks.filter((link) => !usedLinks.has(link.href));
        if (unused.length > 0) searchLinks = unused;
      }

      if (searchLinks.length === 0) return false;
      const randLink = searchLinks[Math.floor(Math.random() * searchLinks.length)];
      if (!randLink?.href) return false;
      if (usedLinks) usedLinks.add(randLink.href);

      dispatchHoverSignals(randLink);
      return await openUrlInStealthFrame(randLink.href, dwellMs);
    } catch {
      return false;
    }
  }

  function shuffleList(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function getCurrentPageQueryKey() {
    try {
      const q = new URL(location.href).searchParams.get('q') || '';
      const clean = sanitizeAsciiQuery(q);
      return clean ? clean.toLowerCase() : '';
    } catch {
      return '';
    }
  }

  function takeFallbackQuery(fallbackQueue, runUsedSet, recentHistorySet = null) {
    if (!Array.isArray(fallbackQueue) || fallbackQueue.length === 0) return '';
    const remaining = [];
    let freshIdx = -1;
    let fallbackIdx = -1;
    for (let i = 0; i < fallbackQueue.length; i += 1) {
      const clean = sanitizeAsciiQuery(fallbackQueue[i]);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (runUsedSet?.has(key)) continue;
      const idx = remaining.length;
      remaining.push(clean);
      if (fallbackIdx === -1) fallbackIdx = idx;
      if (freshIdx === -1 && (!recentHistorySet || !recentHistorySet.has(key))) {
        freshIdx = idx;
      }
    }
    const pickIdx = freshIdx !== -1 ? freshIdx : fallbackIdx;
    const chosen = pickIdx !== -1 ? remaining.splice(pickIdx, 1)[0] : '';
    fallbackQueue.splice(0, fallbackQueue.length, ...remaining);
    return chosen;
  }

  function extractBingPageQueries(limit = 32, excludeSet = new Set()) {
    const targetLimit = Math.max(0, Math.floor(Number(limit) || 0));
    if (targetLimit === 0) return [];

    const candidates = [];
    const seen = new Set();
    const addCandidate = (raw) => {
      if (candidates.length >= targetLimit) return;
      const clean = sanitizeAsciiQuery(raw);
      if (!clean) return;
      const key = clean.toLowerCase();
      if (excludeSet.has(key) || seen.has(key)) return;
      seen.add(key);
      candidates.push(clean);
    };

    const relatedTexts = Array.from(
      document.querySelectorAll('.b_rs a, .b_rich a, .b_vlist2col a'),
      (el) => el.textContent || ''
    );
    for (const text of shuffleList(relatedTexts)) {
      if (candidates.length >= targetLimit) break;
      addCandidate(text);
    }

    if (candidates.length < targetLimit) {
      const titleTexts = Array.from(
        document.querySelectorAll('#b_results .b_algo h2 a, .b_algoheader > a, .df_als_q, .b_ans h2'),
        (el) => el.textContent || ''
      );
      for (const text of shuffleList(titleTexts)) {
        if (candidates.length >= targetLimit) break;
        addCandidate(text);
      }
    }

    if (candidates.length < targetLimit) {
      const snippetElements = shuffleList(
        Array.from(document.querySelectorAll('.b_caption p, #b_results .b_algo p'))
      );
      for (const el of snippetElements) {
        if (candidates.length >= targetLimit) break;
        const words = (el.textContent || '').trim().split(/\s+/).filter(Boolean);
        if (words.length < 2) continue;
        let idx = 0;
        while (idx < words.length && candidates.length < targetLimit) {
          const sliceLen = skewedRandomInt(2, 5);
          const chunk = words.slice(idx, idx + sliceLen).join(' ');
          addCandidate(chunk);
          idx += Math.max(2, sliceLen);
        }
      }
    }

    return candidates.slice(0, targetLimit);
  }

  async function performHumanScroll(budgetMs = 2400) {
    if (aborted || budgetMs < 400) return;
    const steps = document.hidden ? skewedRandomInt(2, 3) : skewedRandomInt(3, 5);
    const startedAt = Date.now();
    let didScrollUp = false;

    for (let i = 0; i < steps; i += 1) {
      if (aborted) return;
      const elapsed = Date.now() - startedAt;
      const remaining = budgetMs - elapsed;
      if (remaining < 250) break;

      const shouldScrollUp =
        i > 0 &&
        window.scrollY > 150 &&
        ((!didScrollUp && i === steps - 1) || Math.random() < 0.45);
      const delta = shouldScrollUp
        ? -skewedRandomInt(140, 360)
        : i === 0
          ? skewedRandomInt(200, 500)
          : skewedRandomInt(160, 460);
      if (shouldScrollUp) {
        didScrollUp = true;
      }

      try {
        window.scrollBy({ top: delta, behavior: 'smooth' });
      } catch {
        window.scrollBy(0, delta);
      }

      const stepPause = Math.min(remaining, skewedRandomInt(450, 1050));
      await sleepTracked(stepPause);
    }
  }

  function setNativeInputValue(input, value) {
    const proto =
      input instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor?.set) {
      descriptor.set.call(input, value);
    } else {
      input.value = value;
    }
  }

  async function submitSearchViaBox(searchTerm) {
    if (aborted || !searchTerm) return;
    const cleanTerm = String(searchTerm).trim();
    if (!cleanTerm) return;

    const input = document.querySelector('#sb_form_q');
    const form = input?.closest('form') || document.querySelector('#sb_form');
    if (!input || !form) {
      window.location.assign(buildSearchUrl(cleanTerm));
      return;
    }

    if (window.scrollY > 120) {
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        window.scrollTo(0, 0);
      }
      await sleepTracked(skewedRandomInt(280, 550));
      if (aborted) return;
    }

    input.focus();
    setNativeInputValue(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleepTracked(skewedRandomInt(120, 260));
    if (aborted) return;

    if (document.hidden) {
      const chunkCount = cleanTerm.length > 10 ? 3 : 2;
      const chunkSize = Math.max(1, Math.ceil(cleanTerm.length / chunkCount));
      for (let pos = chunkSize; pos < cleanTerm.length; pos += chunkSize) {
        if (aborted) return;
        setNativeInputValue(input, cleanTerm.slice(0, pos));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await sleepTracked(skewedRandomInt(150, 320));
      }
      if (aborted) return;
      setNativeInputValue(input, cleanTerm);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      for (let i = 0; i < cleanTerm.length; i += 1) {
        if (aborted) return;
        setNativeInputValue(input, cleanTerm.slice(0, i + 1));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await sleepTracked(getTypingDelayMs(i));
      }
    }

    if (aborted) return;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await sleepTracked(skewedRandomInt(300, 750));
    if (aborted) return;

    window.location.assign(buildSearchUrl(cleanTerm));
  }

  async function getRuntime() {
    const data = await chrome.storage.local.get('bingAutomationRuntime');
    const rt = data.bingAutomationRuntime;
    if (!rt || typeof rt !== 'object') {
      return {
        running: false,
        searches: [],
        fallbackQueries: [],
        usedQueries: [],
        tabsToClose: [],
        nextTurnAt: null,
        restAtRemaining: [],
        startedAt: null,
        searchDone: false,
        rewardsActive: false,
        devTestPage: null
      };
    }
    return {
      running: Boolean(rt.running),
      searches: Array.isArray(rt.searches) ? rt.searches : [],
      fallbackQueries: Array.isArray(rt.fallbackQueries) ? rt.fallbackQueries : [],
      usedQueries: Array.isArray(rt.usedQueries) ? rt.usedQueries : [],
      tabsToClose: Array.isArray(rt.tabsToClose) ? rt.tabsToClose : [],
      nextTurnAt: typeof rt.nextTurnAt === 'number' ? rt.nextTurnAt : null,
      restAtRemaining: Array.isArray(rt.restAtRemaining) ? rt.restAtRemaining : [],
      startedAt: typeof rt.startedAt === 'number' ? rt.startedAt : null,
      searchDone: Boolean(rt.searchDone),
      rewardsActive: Boolean(rt.rewardsActive),
      devTestPage: rt.devTestPage ?? null
    };
  }

  let runtimeSaveQueue = Promise.resolve();
  let currentRunStartedAt = null;

  function enqueueRuntimeOp(fn) {
    const next = runtimeSaveQueue.then(fn, fn);
    runtimeSaveQueue = next.catch(() => {});
    return next;
  }

  function updateRuntimeForRun(updater, expectedStartedAt = currentRunStartedAt) {
    return enqueueRuntimeOp(async () => {
      const current = await getRuntime();
      if (
        !current.running ||
        (expectedStartedAt !== null && current.startedAt !== expectedStartedAt)
      ) {
        return null;
      }
      const next = updater(current);
      if (!next) return null;
      await chrome.storage.local.set({ bingAutomationRuntime: next });
      return next;
    });
  }

  function saveRuntime(patch, expectedStartedAt = currentRunStartedAt) {
    return updateRuntimeForRun((current) => ({ ...current, ...patch }), expectedStartedAt);
  }

  async function getRecentQueryHistorySet() {
    const metaData = await chrome.storage.local.get('bingAutomationMeta');
    const recentList = Array.isArray(metaData.bingAutomationMeta?.recentQueries)
      ? metaData.bingAutomationMeta.recentQueries
      : [];
    const recentSet = new Set();
    for (const item of recentList.slice(-RECENT_QUERY_HISTORY_LIMIT)) {
      const cleanRecent = sanitizeAsciiQuery(item);
      if (cleanRecent) {
        recentSet.add(cleanRecent.toLowerCase());
      }
    }
    return recentSet;
  }

  async function recordRecentQuery(term, expectedStartedAt = currentRunStartedAt) {
    const clean = sanitizeAsciiQuery(term);
    if (!clean || expectedStartedAt === null || aborted) return false;
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'RECORD_BING_RECENT_QUERY',
        term: clean,
        startedAt: expectedStartedAt
      });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  function waitForElements(selectors, callback, maxWaitMs = jitterMs(5000, 300), startedAt = Date.now()) {
    if (aborted) return;
    if (selectors == null) {
      callback(null);
      return;
    }
    for (const selector of selectors) {
      if (document.querySelector(selector)) {
        callback(selector);
        return;
      }
    }
    if (Date.now() - startedAt >= maxWaitMs) {
      callback(null);
      return;
    }
    trackTimeout(() => waitForElements(selectors, callback, maxWaitMs, startedAt), jitterMs(500, 150));
  }

  async function openBackgroundTab(url) {
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'OPEN_AUTOMATION_TAB',
        url,
        active: false
      });
      return res?.ok && typeof res.tabId === 'number' ? res.tabId : null;
    } catch {
      return null;
    }
  }

  async function closeCurrentTab() {
    try {
      await chrome.runtime.sendMessage({ type: 'CLOSE_AUTOMATION_TAB' });
    } catch {
      window.close();
    }
  }

  async function navigateToNextSearch(term, useHumanTyping) {
    if (aborted || !term) return;
    if (useHumanTyping) {
      await submitSearchViaBox(term);
    } else {
      window.location.assign(buildSearchUrl(term));
    }
  }

  async function startSearch(config, initialRuntime) {
    if (aborted) return;
    const baseMaxSearches = Math.max(3, Math.min(50, Number(config.maxSearches ?? 32)));
    const searchOffset = Math.floor(Math.random() * 4) - 1;
    const maxSearches = Math.max(3, baseMaxSearches + searchOffset);

    const recentHistorySet = await getRecentQueryHistorySet();
    if (aborted) return;
    const runUsedSet = new Set();
    const seedKey = getCurrentPageQueryKey();
    if (seedKey) {
      runUsedSet.add(seedKey);
    }

    const scrapeExcludeSet = new Set([...recentHistorySet, ...runUsedSet]);
    const bingQueries = extractBingPageQueries(maxSearches, scrapeExcludeSet);
    const searches = [...bingQueries];
    while (searches.length < maxSearches) {
      searches.push('');
    }

    const remainingFallbacks = Array.isArray(initialRuntime?.fallbackQueries)
      ? [...initialRuntime.fallbackQueries]
      : [];
    let nextSearchTerm = searches.shift();
    if (!nextSearchTerm) {
      nextSearchTerm = takeFallbackQuery(remainingFallbacks, runUsedSet, recentHistorySet);
    }
    if (!nextSearchTerm) {
      nextSearchTerm = extractBingPageQueries(1, runUsedSet)[0] || '';
    }

    if (!nextSearchTerm) {
      await saveRuntime({ running: false, searchDone: true, rewardsActive: false, searches: [] });
      return;
    }

    runUsedSet.add(nextSearchTerm.toLowerCase());
    await recordRecentQuery(nextSearchTerm);
    if (aborted) return;
    const restAtRemaining = buildRestCheckpoints(searches.length, config);

    await saveRuntime({
      running: true,
      searches,
      fallbackQueries: remainingFallbacks,
      usedQueries: Array.from(runUsedSet).slice(-RECENT_QUERY_HISTORY_LIMIT),
      tabsToClose: [],
      nextTurnAt: Date.now() + (config.autoBingEarnPage ? 4500 : 2500),
      restAtRemaining,
      searchDone: false,
      rewardsActive: false
    });

    if (config.autoBingEarnPage) {
      const earnUrl = 'https://rewards.bing.com/earn';
      await saveRuntime({ rewardsActive: true });
      const earnTabId = await openBackgroundTab(earnUrl);
      if (earnTabId === null) {
        await saveRuntime({ rewardsActive: false });
        console.warn('[Multitools] Failed to open Bing Rewards earn tab.');
      } else {
        if (config.autoCloseWhenDone) {
          await updateRuntimeForRun((current) => ({
            ...current,
            rewardsActive: true,
            tabsToClose: [
              ...current.tabsToClose,
              { url: earnUrl, timeout: jitterMs(5000), tabId: earnTabId }
            ]
          }));
        }
        await sleepTracked(jitterMs(2000, 400));
        if (aborted) return;
      }
    }

    let seedMarkedDone = false;
    for (let attempt = 0; attempt < 2 && !aborted; attempt += 1) {
      try {
        const res = await chrome.runtime.sendMessage({ type: 'MARK_BING_SEED_DONE' });
        if (res?.ok) {
          seedMarkedDone = true;
          break;
        }
      } catch {
        // Retry once before aborting navigation.
      }
      if (attempt === 0 && !aborted) {
        await sleepTracked(150);
      }
    }
    if (!seedMarkedDone) {
      await saveRuntime({ running: false, nextTurnAt: null });
      return;
    }

    const useHumanTyping = config.humanTyping === undefined ? true : Boolean(config.humanTyping);
    if (!aborted && nextSearchTerm) {
      await navigateToNextSearch(nextSearchTerm, useHumanTyping);
    }
  }

  async function init() {
    const data = await chrome.storage.local.get(['automation', 'bingAutomationRuntime']);
    const config = data.automation?.bing;
    const runtime = data.bingAutomationRuntime;

    if (!config?.enabled || !runtime?.running) return;
    currentRunStartedAt = typeof runtime.startedAt === 'number' ? runtime.startedAt : null;

    const roleRes = await chrome.runtime
      .sendMessage({ type: 'GET_BING_AUTOMATION_TAB_ROLE' })
      .catch(() => null);
    const tabRole = roleRes?.ok ? roleRes.role : null;
    const currentTabId = typeof roleRes?.tabId === 'number' ? roleRes.tabId : null;
    if (!tabRole) return;

    const href = window.location.href;
    const isSearchPage = href.startsWith('https://www.bing.com/search');
    const isRewardPage = href.startsWith('https://rewards.bing.com');
    if (!isSearchPage && !isRewardPage) return;

    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );

    if (tabRole === 'seed' && isSearchPage) {
      const pointsElems = isMobile ? null : ['#id_rc', '.points-container'];
      waitForElements(pointsElems, async () => {
        if (aborted) return;
        await startSearch(config, runtime);
      });
      return;
    }

    if (tabRole === 'search' && isSearchPage) {
      const pointsElems = isMobile ? null : ['#id_rc', '.points-container'];
      waitForElements(pointsElems, async (pointsElem) => {
        if (aborted) return;

        const searches = Array.isArray(runtime.searches) ? [...runtime.searches] : [];
        if (searches.length === 0) {
          if (!config.autoCloseWhenDone) {
            await updateRuntimeForRun((current) => {
              const shouldStop = !current.rewardsActive && current.tabsToClose.length === 0;
              return {
                ...current,
                searchDone: true,
                nextTurnAt: null,
                ...(shouldStop ? { running: false, devTestPage: null } : {})
              };
            });
            return;
          }
          await saveRuntime({ nextTurnAt: Date.now() + jitterMs(5000, 500) });
          await sleepTracked(jitterMs(5000, 500));
          if (aborted) return;
          await updateRuntimeForRun((current) => {
            const shouldStop =
              !current.rewardsActive &&
              current.searches.length === 0 &&
              current.tabsToClose.length === 0;
            return {
              ...current,
              searchDone: true,
              nextTurnAt: null,
              ...(shouldStop ? { running: false, devTestPage: null } : {})
            };
          });
          await closeCurrentTab();
          return;
        }

        const targetNode = pointsElem ? document.querySelector(pointsElem) : null;
        const observerTimeout = jitterMs(3500, 400);
        let nextTriggered = false;

        const gotoNextSearch = async () => {
          if (aborted || nextTriggered) return;
          nextTriggered = true;

          const restCheckpoints = Array.isArray(runtime.restAtRemaining)
            ? runtime.restAtRemaining
            : [];
          const shouldRest = Boolean(
            config.randomRestEnabled && restCheckpoints.includes(searches.length)
          );
          const waitMs = shouldRest
            ? getRandomRestDurationMs(config)
            : getRandomTimeoutMs(config);

          const turnStartedAt = Date.now();
          const useHumanScroll =
            config.humanScroll === undefined ? true : Boolean(config.humanScroll);
          const useHumanTyping =
            config.humanTyping === undefined ? true : Boolean(config.humanTyping);

          if (shouldRest) {
            const remainingRests = restCheckpoints.filter((n) => n !== searches.length);
            await saveRuntime({ restAtRemaining: remainingRests, nextTurnAt: Date.now() + waitMs });
            if (config.restClickLinks) {
              const usedRestLinks = new Set();
              const extraClicks = skewedRandomInt(2, 5);
              const minAt = Math.min(5000, Math.floor(waitMs * 0.08));
              const maxAt = Math.max(minAt + 1000, Math.floor(waitMs * 0.85));
              for (let i = 0; i < extraClicks; i += 1) {
                const delay = minAt + Math.floor(Math.random() * (maxAt - minAt + 1));
                trackTimeout(() => {
                  if (!aborted) {
                    openRandomSearchLink(isMobile, usedRestLinks, getDwellMs(5500, 10000));
                  }
                }, delay);
              }
            }
            if (useHumanScroll) {
              await performHumanScroll(Math.min(3500, Math.floor(waitMs * 0.15)));
            }
          } else {
            await saveRuntime({ nextTurnAt: Date.now() + waitMs });
            if (useHumanScroll) {
              const scrollBudget = Math.min(Math.max(1200, Math.floor(waitMs * 0.4)), 4500);
              await performHumanScroll(scrollBudget);
              if (aborted) return;
            }

            if (config.openRandomLink) {
              const remainingBeforeNext = Math.max(0, waitMs - (Date.now() - turnStartedAt));
              const dwellMs = Math.max(
                2000,
                Math.min(remainingBeforeNext - 2000, getDwellMs(5500, 10500))
              );
              openRandomSearchLink(isMobile, null, dwellMs).catch(() => {});
            }
          }

          if (aborted) return;
          const runUsedSet = new Set(
            (Array.isArray(runtime.usedQueries) ? runtime.usedQueries : [])
              .map((q) => String(q || '').toLowerCase())
              .filter(Boolean)
          );
          const pageQueryKey = getCurrentPageQueryKey();
          if (pageQueryKey) {
            runUsedSet.add(pageQueryKey);
          }
          const turnExcludeSet = new Set(runUsedSet);
          for (const queued of searches) {
            if (queued) {
              turnExcludeSet.add(String(queued).toLowerCase());
            }
          }
          const recentHistorySet = await getRecentQueryHistorySet();
          if (aborted) return;
          const scrapeExcludeSet = new Set([...turnExcludeSet, ...recentHistorySet]);

          const emptySlots = searches.filter((q) => !q).length;
          if (emptySlots > 0) {
            const scraped = extractBingPageQueries(emptySlots, scrapeExcludeSet);
            let scrapeIdx = 0;
            for (let i = 0; i < searches.length && scrapeIdx < scraped.length; i += 1) {
              if (!searches[i]) {
                searches[i] = scraped[scrapeIdx];
                turnExcludeSet.add(scraped[scrapeIdx].toLowerCase());
                scrapeIdx += 1;
              }
            }
          }

          const remainingFallbacks = Array.isArray(runtime.fallbackQueries)
            ? [...runtime.fallbackQueries]
            : [];
          let nextTerm = searches.shift();
          if (!nextTerm) {
            nextTerm = takeFallbackQuery(remainingFallbacks, turnExcludeSet, recentHistorySet);
          }
          if (!nextTerm) {
            nextTerm = extractBingPageQueries(1, turnExcludeSet)[0] || '';
          }
          if (nextTerm) {
            runUsedSet.add(nextTerm.toLowerCase());
          }
          const estTypingMs =
            useHumanTyping && nextTerm
              ? document.hidden
                ? 2000
                : Math.min(4000, nextTerm.length * 105)
              : 0;
          const elapsed = Date.now() - turnStartedAt;
          const remainingWait = Math.max(0, waitMs - elapsed - estTypingMs);
          if (remainingWait > 0) {
            await sleepTracked(remainingWait);
          }
          if (aborted) return;

          if (!nextTerm) {
            await updateRuntimeForRun((current) => {
              const shouldStop = !current.rewardsActive && current.tabsToClose.length === 0;
              return {
                ...current,
                searches: [],
                fallbackQueries: remainingFallbacks,
                usedQueries: Array.from(runUsedSet).slice(-RECENT_QUERY_HISTORY_LIMIT),
                searchDone: true,
                nextTurnAt: null,
                ...(shouldStop ? { running: false, devTestPage: null } : {})
              };
            });
            if (config.autoCloseWhenDone) {
              await closeCurrentTab();
            }
            return;
          }

          if (searches.length === 0 && config.openPointBreakdown) {
            const breakdownTabId = await openBackgroundTab('https://rewards.bing.com/earn');
            if (breakdownTabId === null) {
              console.warn('[Multitools] Failed to open Bing Rewards point breakdown tab.');
            }
          }

          await saveRuntime({
            searches,
            fallbackQueries: remainingFallbacks,
            usedQueries: Array.from(runUsedSet).slice(-RECENT_QUERY_HISTORY_LIMIT)
          });
          await recordRecentQuery(nextTerm);
          if (!aborted) {
            await navigateToNextSearch(nextTerm, useHumanTyping);
          }
        };

        const timeoutId = trackTimeout(gotoNextSearch, observerTimeout);

        if (targetNode) {
          const oldTextContent = targetNode.textContent.trim();
          const observer = new MutationObserver((mutationsList) => {
            for (const mutation of mutationsList) {
              if (mutation.type === 'childList' || mutation.type === 'characterData') {
                const newTextContent = targetNode.textContent.trim();
                if (newTextContent !== oldTextContent) {
                  observer.disconnect();
                  activeObservers.delete(observer);
                  clearTrackedTimeout(timeoutId);
                  gotoNextSearch();
                  break;
                }
              }
            }
          });
          activeObservers.add(observer);
          observer.observe(targetNode, {
            characterData: true,
            childList: true,
            subtree: true
          });
        }
      });
      return;
    }

    let rewardCardsPromise = Promise.resolve();

    if (
      tabRole === 'rewards' &&
      isRewardPage &&
      (config.autoBingEarnPage || Boolean(runtime.devTestPage))
    ) {
      const COMPLETED_SEL =
        'div.bg-statusSuccessRewardsBg, span.mee-icon-SkypeCircleCheck, span.mee-icon-Completed, [class*="statusSuccess"]';
      const CARD_CONTAINER_SEL =
        'mee-card, .ds-card-sec, [data-bi-id], [data-rac], [class*="card"], [class*="activity"], [class*="promo"], [role="listitem"]';
      const EXCLUDED_REWARD_PATHS = new Set([
        '/',
        '/earn',
        '/dashboard',
        '/redeem',
        '/status',
        '/pointsbreakdown',
        '/about',
        '/support'
      ]);
      const POINTS_TEXT_RE = /\+\s*\d+|\b\d+\s*(?:pts?|points?)\b/i;

      const isCompletedCard = (el) => {
        if (!el) return true;
        if (el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('disabled')) return true;
        if (el.closest?.('[aria-disabled="true"]')) return true;
        const aria = (el.getAttribute('aria-label') || '').toLowerCase();
        if (aria.includes('completed')) return true;
        if (el.querySelector(COMPLETED_SEL)) return true;
        return false;
      };

      const parseRewardUrl = (el) => {
        try {
          const rawHref = el.getAttribute?.('href') || '';
          if (!rawHref || rawHref.startsWith('#')) return null;
          const parsed = new URL(el.href, location.href);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
          if (parsed.origin === location.origin) {
            const normPath = parsed.pathname.replace(/\/+$/, '') || '/';
            if (EXCLUDED_REWARD_PATHS.has(normPath) && !parsed.search) return null;
          }
          return parsed.href;
        } catch {
          return null;
        }
      };

      const findCardContainer = (el) => {
        const candidate = el.closest?.(CARD_CONTAINER_SEL);
        if (!candidate || candidate === el) return candidate || null;
        const distinctLinks = new Set(
          Array.from(candidate.querySelectorAll('a[href]'), (a) => parseRewardUrl(a)).filter(Boolean)
        );
        return distinctLinks.size <= 1 ? candidate : null;
      };

      const collectRewardCards = (clickedUrls = new Set(), clickedElements = new Set()) => {
        const seen = new Set();
        const seenUrls = new Set();
        const result = [];

        const hasPointOrAddIndicator = (el, cardContainer) => {
          const elText = (el.textContent || '').trim();
          const containerText = (cardContainer?.textContent || '').trim();
          const hasPoints =
            POINTS_TEXT_RE.test(elText) ||
            (Boolean(cardContainer) && POINTS_TEXT_RE.test(containerText));
          const hasAddIcon = Boolean(
            el.querySelector('span.mee-icon-AddMedium, [class*="AddMedium"]') ||
              cardContainer?.querySelector('span.mee-icon-AddMedium, [class*="AddMedium"]')
          );
          return hasPoints || hasAddIcon;
        };

        const addIfValid = (el, container = null) => {
          if (!el || seen.has(el) || clickedElements.has(el)) return;
          if (el.closest('header, nav, footer, [role="navigation"], [role="dialog"]')) return;
          const isAnchor = el.tagName === 'A';
          const href = isAnchor ? parseRewardUrl(el) : null;
          if (isAnchor && (!href || clickedUrls.has(href) || seenUrls.has(href))) return;
          const cardContainer = container !== null ? container : findCardContainer(el);
          const completionHost = cardContainer || el.closest?.('.ds-card-sec, mee-card');
          if (isCompletedCard(el) || (completionHost && isCompletedCard(completionHost))) return;
          seen.add(el);
          if (href) seenUrls.add(href);
          result.push(el);
        };

        document
          .querySelectorAll(
            'a.ds-card-sec, .ds-card-sec a[href], #moreactivities a[href], #dailyset a[href], #punchcards a[href], mee-card a[href], [data-bi-id] a[href], a[data-rac][href]'
          )
          .forEach((el) => addIfValid(el));

        document.querySelectorAll('a[href]').forEach((anchor) => {
          if (seen.has(anchor)) return;
          const cardContainer = findCardContainer(anchor);
          if (!hasPointOrAddIndicator(anchor, cardContainer)) return;
          addIfValid(anchor, cardContainer);
        });

        document.querySelectorAll('button, [role="button"]').forEach((btn) => {
          if (seen.has(btn) || btn.closest('a[href]')) return;
          const cardContainer = findCardContainer(btn);
          if (!hasPointOrAddIndicator(btn, cardContainer)) return;
          addIfValid(btn, cardContainer);
        });

        return result;
      };

      const processCardsSequentially = async (cards, clickedUrls, clickedElements) => {
        for (let i = 0; i < cards.length; i += 1) {
          if (aborted) return;
          const card = cards[i];
          clickedElements.add(card);
          const href = card.tagName === 'A' ? parseRewardUrl(card) : null;
          if (href) clickedUrls.add(href);

          try {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } catch {
            // Ignore scroll errors.
          }

          await sleepTracked(skewedRandomInt(1500, 3500));
          if (aborted) return;
          dispatchHoverSignals(card);

          if (card.tagName === 'A' && href) {
            await openUrlInStealthFrame(href, skewedRandomInt(5000, 8500), card);
          } else {
            card.click();
            await sleepTracked(skewedRandomInt(2500, 4500));
          }

          if (aborted) return;
          if (i < cards.length - 1) {
            await sleepTracked(skewedRandomInt(3500, 7500));
          }
        }
      };

      const waitForRewardCards = async (
        clickedUrls,
        clickedElements,
        maxWaitMs = jitterMs(15000, 1000)
      ) => {
        const startedAt = Date.now();
        while (!aborted) {
          const cards = collectRewardCards(clickedUrls, clickedElements);
          if (cards.length > 0 || Date.now() - startedAt >= maxWaitMs) {
            return cards;
          }
          await sleepTracked(jitterMs(500, 150));
        }
        return [];
      };

      const clickCards = () =>
        new Promise((resolve) => {
          if (aborted) {
            resolve();
            return;
          }
          let started = false;
          let offAbort = () => {};
          const timerId = trackTimeout(async () => {
            started = true;
            offAbort();
            try {
              if (aborted) return;
              const clickedUrls = new Set();
              const clickedElements = new Set();

              const firstPassCards = await waitForRewardCards(clickedUrls, clickedElements);
              await processCardsSequentially(firstPassCards, clickedUrls, clickedElements);
              if (aborted) return;

              await sleepTracked(jitterMs(2000, 400));
              if (aborted) return;
              const secondPassCards = collectRewardCards(clickedUrls, clickedElements);
              await processCardsSequentially(secondPassCards, clickedUrls, clickedElements);
            } finally {
              resolve();
            }
          }, jitterMs(1500, 300));
          offAbort = onAbort(() => {
            if (!started) {
              clearTrackedTimeout(timerId);
              resolve();
            }
          });
        });

      rewardCardsPromise =
        document.readyState === 'complete'
          ? clickCards()
          : new Promise((resolve) => {
              if (aborted) {
                resolve();
                return;
              }
              let offAbort = () => {};
              const onReadyLoad = () => {
                offAbort();
                if (aborted) {
                  resolve();
                  return;
                }
                clickCards().then(resolve);
              };
              offAbort = onAbort(() => {
                window.removeEventListener('load', onReadyLoad);
                resolve();
              });
              window.addEventListener('load', onReadyLoad, { once: true });
            });
    }

    if (config.autoCloseWhenDone) {
      const latestRuntime = await getRuntime();
      const matchesRewardsTabEntry = (tab) => {
        if (tab.tabId != null && currentTabId !== null) {
          return tab.tabId === currentTabId;
        }
        if (tab.tabId != null) {
          return false;
        }
        return (
          href === tab.url ||
          (tab.url.startsWith('https://rewards.bing.com/') &&
            `${location.origin}${location.pathname}` === tab.url)
        );
      };
      const tabToClose = latestRuntime.tabsToClose.find(matchesRewardsTabEntry);

      if (tabToClose) {
        await updateRuntimeForRun((current) => ({
          ...current,
          ...(current.searchDone || current.devTestPage
            ? { nextTurnAt: Date.now() + tabToClose.timeout }
            : {})
        }));
        await Promise.all([rewardCardsPromise, sleepTracked(tabToClose.timeout)]);
        if (aborted) return;

        if (
          location.href.includes('rewards.bing.com/earn') &&
          config.autoBingEarnPage &&
          runtime.devTestPage !== 'earn'
        ) {
          const updated = await updateRuntimeForRun((current) => {
            const remainingTabs = current.tabsToClose.filter((tab) =>
              tabToClose.tabId != null
                ? tab.tabId !== tabToClose.tabId
                : tab.url !== tabToClose.url
            );
            return {
              ...current,
              rewardsActive: true,
              tabsToClose: [
                ...remainingTabs,
                {
                  url: 'https://rewards.bing.com/dashboard',
                  timeout: jitterMs(5000),
                  ...(currentTabId !== null ? { tabId: currentTabId } : {})
                }
              ],
              ...(current.searchDone || current.devTestPage ? { nextTurnAt: null } : {})
            };
          });
          if (updated) {
            window.open('/dashboard', '_self');
          }
          return;
        }

        await updateRuntimeForRun((current) => {
          const remainingTabs = current.tabsToClose.filter((tab) =>
            tabToClose.tabId != null
              ? tab.tabId !== tabToClose.tabId
              : tab.url !== tabToClose.url
          );
          const anyRewardsLeft = remainingTabs.some((tab) =>
            String(tab?.url || '').startsWith('https://rewards.bing.com/')
          );
          const shouldStop =
            !anyRewardsLeft &&
            Boolean(current.searchDone) &&
            current.searches.length === 0 &&
            remainingTabs.length === 0;
          return {
            ...current,
            rewardsActive: anyRewardsLeft,
            tabsToClose: remainingTabs,
            ...(shouldStop || current.searchDone || current.devTestPage ? { nextTurnAt: null } : {}),
            ...(shouldStop ? { running: false, devTestPage: null } : {})
          };
        });
        await closeCurrentTab();
      }
    } else if (
      tabRole === 'rewards' &&
      isRewardPage &&
      (config.autoBingEarnPage || Boolean(runtime.devTestPage))
    ) {
      await rewardCardsPromise;
      if (!aborted) {
        if (runtime.devTestPage) {
          await saveRuntime({
            running: false,
            rewardsActive: false,
            nextTurnAt: null,
            devTestPage: null
          });
        } else {
          await updateRuntimeForRun((current) => {
            const shouldStop = Boolean(current.searchDone) && current.tabsToClose.length === 0;
            return {
              ...current,
              rewardsActive: false,
              ...(shouldStop || current.searchDone ? { nextTurnAt: null } : {}),
              ...(shouldStop ? { running: false, devTestPage: null } : {})
            };
          });
        }
      }
    }
  }

  init();
})();
