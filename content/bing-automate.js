(() => {
  const LOADED_SYM = Symbol.for('kq7z.ba');
  if (globalThis[LOADED_SYM]) return;
  globalThis[LOADED_SYM] = true;

  let aborted = false;
  const activeTimeouts = new Set();
  const activeObservers = new Set();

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

  function abortAutomation() {
    aborted = true;
    for (const id of activeTimeouts) {
      clearTimeout(id);
    }
    activeTimeouts.clear();
    for (const observer of activeObservers) {
      observer.disconnect();
    }
    activeObservers.clear();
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

  function generateSearchUrl(searchTerm) {
    return `https://www.bing.com/search?pglt=419&FORM=U523MF&PC=U523&q=${encodeURI(searchTerm)}&FORM=ANNTA1&qs=ds`;
  }

  function jitterMs(baseMs, spreadMs = 200) {
    const delta = Math.floor(Math.random() * (spreadMs * 2 + 1)) - spreadMs;
    return Math.max(0, baseMs + delta);
  }

  function getRandomTimeoutMs(config) {
    const min = Number(config.timeoutMin ?? 12);
    const max = Number(config.timeoutMax ?? 25);
    if (max <= min) return jitterMs(Math.max(1000, min * 1000), 200);
    return Math.floor(Math.random() * (max - min) * 1000) + min * 1000;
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
    return Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
  }

  const frameNames = new Map();
  function getRandomFrameName(slot) {
    if (!frameNames.has(slot)) {
      const buf = new Uint8Array(6);
      crypto.getRandomValues(buf);
      frameNames.set(slot, `f_${Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')}`);
    }
    return frameNames.get(slot);
  }

  function openRandomSearchLinkInIframe(isMobile, frameSlot = 'main', usedLinks = null) {
    try {
      const frameName = getRandomFrameName(frameSlot);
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
      if (usedLinks && randLink.href) usedLinks.add(randLink.href);

      let iframe = document.querySelector(`iframe[name="${frameName}"]`);
      if (!iframe) {
        iframe = document.createElement('iframe');
        iframe.name = frameName;
        iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
        iframe.style.cssText =
          'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;left:-9999px;';
        randLink.parentElement.appendChild(iframe);
      }
      const prevTarget = randLink.getAttribute('target');
      randLink.target = frameName;
      randLink.click();
      if (prevTarget === null) {
        randLink.removeAttribute('target');
      } else {
        randLink.setAttribute('target', prevTarget);
      }
      return true;
    } catch {
      return false;
    }
  }

  async function getRuntime() {
    const data = await chrome.storage.local.get('bingAutomationRuntime');
    const rt = data.bingAutomationRuntime;
    if (!rt || typeof rt !== 'object') {
      return {
        running: false,
        searches: [],
        tabsToClose: [],
        nextTurnAt: null,
        restAtRemaining: []
      };
    }
    return {
      running: Boolean(rt.running),
      searches: Array.isArray(rt.searches) ? rt.searches : [],
      tabsToClose: Array.isArray(rt.tabsToClose) ? rt.tabsToClose : [],
      nextTurnAt: typeof rt.nextTurnAt === 'number' ? rt.nextTurnAt : null,
      restAtRemaining: Array.isArray(rt.restAtRemaining) ? rt.restAtRemaining : []
    };
  }

  let runtimeSaveQueue = Promise.resolve();

  function enqueueRuntimeOp(fn) {
    const next = runtimeSaveQueue.then(fn, fn);
    runtimeSaveQueue = next.catch(() => {});
    return next;
  }

  function saveRuntime(patch) {
    return enqueueRuntimeOp(async () => {
      const current = await getRuntime();
      const next = { ...current, ...patch };
      await chrome.storage.local.set({ bingAutomationRuntime: next });
      return next;
    });
  }

  function addTabToClose(url, timeout = jitterMs(5000)) {
    if (!url) return Promise.resolve();
    return enqueueRuntimeOp(async () => {
      const current = await getRuntime();
      const tabsToClose = [...current.tabsToClose, { url, timeout }];
      const next = { ...current, tabsToClose };
      await chrome.storage.local.set({ bingAutomationRuntime: next });
      return next;
    });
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
      await chrome.runtime.sendMessage({
        type: 'OPEN_AUTOMATION_TAB',
        url,
        active: false
      });
    } catch {
      window.open(url, '_blank');
    }
  }

  async function closeCurrentTab() {
    try {
      await chrome.runtime.sendMessage({ type: 'CLOSE_AUTOMATION_TAB' });
    } catch {
      window.close();
    }
  }

  async function startSearch(config) {
    if (aborted) return;
    const baseMaxSearches = Math.max(3, Math.min(50, Number(config.maxSearches ?? 32)));
    const searchOffset = Math.floor(Math.random() * 4) - 1;
    const maxSearches = Math.max(3, baseMaxSearches + searchOffset);
    let searches = [];
    await saveRuntime({
      running: true,
      searches: [],
      tabsToClose: [],
      nextTurnAt: null,
      restAtRemaining: []
    });

    let resultElements = document.querySelectorAll('.b_caption p');
    if (resultElements.length === 0) {
      resultElements = document.querySelectorAll('#b_results .b_algo p, #b_results .b_algo h2 a, .b_caption');
    }
    let passCount = 0;
    while (searches.length < maxSearches && resultElements.length > 0 && passCount < 10) {
      const before = searches.length;
      passCount += 1;
      resultElements.forEach((element) => {
        if (searches.length >= maxSearches) return;
        const text = element.textContent.trim().split(/\s+/);
        for (let i = 0; i < text.length; i += Math.floor(Math.random() * 5) + 1) {
          const chunk = text.slice(i, i + Math.floor(Math.random() * 5) + 1).join(' ');
          if (chunk && chunk !== '...') searches.push(chunk);
          if (searches.length >= maxSearches) break;
        }
      });
      if (searches.length === before) break;
    }

    searches = [...new Set(searches)].slice(0, maxSearches);
    if (searches.length === 0) {
      await saveRuntime({ running: false, searches: [] });
      return;
    }

    if (config.autoBingEarnPage) {
      if (config.autoCloseWhenDone) {
        await addTabToClose('https://rewards.bing.com/earn');
      }
      await openBackgroundTab('https://rewards.bing.com/earn');
      await new Promise((resolve) => trackTimeout(resolve, jitterMs(2000)));
    }

    const nextSearchTerm = searches.pop();
    const restAtRemaining = buildRestCheckpoints(searches.length, config);
    await saveRuntime({ searches, restAtRemaining });

    if (config.autoCloseWhenDone && searches.length > 0) {
      await addTabToClose(generateSearchUrl(searches[0]));
    }

    if (!aborted && nextSearchTerm) {
      window.open(generateSearchUrl(nextSearchTerm), '_self');
    }
  }

  async function init() {
    const data = await chrome.storage.local.get(['automation', 'bingAutomationRuntime']);
    const config = data.automation?.bing;
    const runtime = data.bingAutomationRuntime;

    if (!config?.enabled || !runtime?.running) return;

    const href = window.location.href;
    const isSearchPage = href.startsWith('https://www.bing.com/search');
    const isAutomationSearchPage =
      isSearchPage && (href.includes('&form=STARTSCRIPT') || href.includes('&FORM=ANNTA1&qs=ds'));
    const isRewardPage = href.startsWith('https://rewards.bing.com');
    if (!isAutomationSearchPage && !isRewardPage) return;
    if (isAutomationSearchPage || config.autoBingEarnPage) {
      chrome.runtime.sendMessage({ type: 'REGISTER_AUTOMATION_TAB' }).catch(() => {});
    }

    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );

    if (isSearchPage) {
      const pointsElems = isMobile ? null : ['#id_rc', '.points-container'];
      waitForElements(pointsElems, async (pointsElem) => {
        if (aborted) return;

        if (href.includes('&form=STARTSCRIPT')) {
          startSearch(config);
          return;
        }

        const searches = Array.isArray(runtime.searches) ? [...runtime.searches] : [];
        if (searches.length === 0 && href.includes('&FORM=ANNTA1&qs=ds') && !config.autoCloseWhenDone) {
          await saveRuntime({ running: false });
          return;
        }
        if (searches.length > 0 && href.includes('&FORM=ANNTA1&qs=ds')) {
          const targetNode = pointsElem ? document.querySelector(pointsElem) : null;
          const observerTimeout = jitterMs(4000);
          let nextTriggered = false;

          const gotoNextSearch = () => {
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

            if (shouldRest) {
              const remainingRests = restCheckpoints.filter((n) => n !== searches.length);
              saveRuntime({ restAtRemaining: remainingRests, nextTurnAt: Date.now() + waitMs });
              if (config.restClickLinks) {
                const usedRestLinks = new Set();
                const extraClicks = Math.floor(Math.random() * 4) + 2;
                const minAt = Math.min(5000, Math.floor(waitMs * 0.08));
                const maxAt = Math.max(minAt + 1000, Math.floor(waitMs * 0.85));
                for (let i = 0; i < extraClicks; i += 1) {
                  const delay = minAt + Math.floor(Math.random() * (maxAt - minAt + 1));
                  trackTimeout(() => {
                    if (!aborted) {
                      openRandomSearchLinkInIframe(isMobile, 'rest', usedRestLinks);
                    }
                  }, delay);
                }
              }
            } else {
              saveRuntime({ nextTurnAt: Date.now() + waitMs });
              if (config.openRandomLink) {
                openRandomSearchLinkInIframe(isMobile, 'main');
              }
            }

            trackTimeout(async () => {
              if (aborted) return;
              if (searches.length === 1 && config.openPointBreakdown) {
                await openBackgroundTab('https://rewards.bing.com/earn');
              }

              const nextTerm = searches.pop();
              await saveRuntime({ searches, nextTurnAt: null });
              if (!aborted && nextTerm) {
                window.open(generateSearchUrl(nextTerm), '_self');
              }
            }, waitMs);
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
        }
      });
    }

    let rewardCardsPromise = Promise.resolve();

    if (isRewardPage && (config.autoBingEarnPage || Boolean(runtime.devTestPage))) {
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

      const slotIframes = new Map();
      const getRandomFrameName = () => {
        const buf = new Uint8Array(6);
        crypto.getRandomValues(buf);
        return `f_${Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')}`;
      };

      const getOrCreateSilentFrame = (slotIndex) => {
        let entry = slotIframes.get(slotIndex);
        if (entry && entry.iframe.isConnected) {
          return entry;
        }
        const frameName = entry ? entry.frameName : getRandomFrameName();
        const iframe = document.createElement('iframe');
        iframe.name = frameName;
        iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
        iframe.style.cssText =
          'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;left:-9999px;';
        document.body.appendChild(iframe);
        entry = { iframe, frameName };
        slotIframes.set(slotIndex, entry);
        return entry;
      };

      const runCardInFrame = (card, iframe, frameName) =>
        new Promise((stepResolve) => {
          if (card.tagName !== 'A') {
            card.click();
            trackTimeout(stepResolve, jitterMs(1500));
            return;
          }
          let settled = false;
          let fallbackId = null;
          const finishStep = () => {
            if (settled) return;
            settled = true;
            if (fallbackId !== null) clearTrackedTimeout(fallbackId);
            iframe.removeEventListener('load', onLoad);
            trackTimeout(stepResolve, jitterMs(1000));
          };
          const onLoad = () => finishStep();
          iframe.addEventListener('load', onLoad, { once: true });
          fallbackId = trackTimeout(finishStep, jitterMs(5000));
          const hadTarget = card.hasAttribute('target');
          const prevTarget = card.getAttribute('target');
          card.target = frameName;
          try {
            card.click();
          } finally {
            if (hadTarget && prevTarget !== null) {
              card.setAttribute('target', prevTarget);
            } else {
              card.removeAttribute('target');
            }
          }
        });

      const clickBatch = async (cards, clickedUrls, clickedElements) => {
        if (cards.length === 0 || aborted) return;
        let idx = 0;

        while (idx < cards.length && !aborted) {
          const remaining = cards.length - idx;
          const batchSize = remaining >= 2 && Math.random() < 0.55 ? 2 : 1;
          const batch = cards.slice(idx, idx + batchSize);
          idx += batchSize;

          await Promise.all(
            batch.map(async (card, slotIndex) => {
              if (slotIndex > 0 && Math.random() >= 0.4) {
                await new Promise((r) => trackTimeout(r, jitterMs(180, 120)));
              }
              const { iframe, frameName } = getOrCreateSilentFrame(slotIndex);
              clickedElements.add(card);
              const href = card.tagName === 'A' ? parseRewardUrl(card) : null;
              if (href) clickedUrls.add(href);
              await runCardInFrame(card, iframe, frameName);
            })
          );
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
          await new Promise((r) => trackTimeout(r, jitterMs(500, 150)));
        }
        return [];
      };

      const clickCards = () =>
        new Promise((resolve) => {
          trackTimeout(async () => {
            try {
              if (aborted) return;
              const clickedUrls = new Set();
              const clickedElements = new Set();

              // Loop 1: wait for SPA cards to render, then click all unclaimed cards
              const firstPassCards = await waitForRewardCards(clickedUrls, clickedElements);
              await clickBatch(firstPassCards, clickedUrls, clickedElements);
              if (aborted) return;

              // Loop 2: re-scan after a short settle delay to catch any remaining + / lazy cards
              await new Promise((r) => trackTimeout(r, jitterMs(2000, 400)));
              if (aborted) return;
              const secondPassCards = collectRewardCards(clickedUrls, clickedElements);
              await clickBatch(secondPassCards, clickedUrls, clickedElements);
            } finally {
              resolve();
            }
          }, jitterMs(1500));
        });

      rewardCardsPromise =
        document.readyState === 'complete'
          ? clickCards()
          : new Promise((resolve) => {
              window.addEventListener(
                'load',
                () => {
                  clickCards().then(resolve);
                },
                { once: true }
              );
            });
    }

    if (config.autoCloseWhenDone) {
      const latestRuntime = await getRuntime();
      let tabToClose = latestRuntime.tabsToClose.find(
        (tab) =>
          href === tab.url ||
          (tab.url.startsWith('https://rewards.bing.com/') &&
            `${location.origin}${location.pathname}` === tab.url)
      );
      if (!tabToClose && location.pathname.startsWith('/spotlight/imagepuzzle')) {
        tabToClose = { url: href, timeout: jitterMs(1500) };
      }
      if (
        !tabToClose &&
        isSearchPage &&
        href.includes('&FORM=ANNTA1&qs=ds') &&
        latestRuntime.searches.length === 0
      ) {
        const queuedSearchClose = latestRuntime.tabsToClose.find((tab) =>
          tab.url.includes('&FORM=ANNTA1&qs=ds')
        );
        tabToClose = queuedSearchClose || { url: href, timeout: jitterMs(5000) };
      }

      if (tabToClose) {
        const remainingTabs = latestRuntime.tabsToClose.filter(
          (tab) => tab.url !== tabToClose.url
        );
        await saveRuntime({
          tabsToClose: remainingTabs,
          nextTurnAt: Date.now() + tabToClose.timeout
        });

        trackTimeout(async () => {
          await rewardCardsPromise;
          if (aborted) return;
          if (
            location.href.includes('rewards.bing.com/earn') &&
            config.autoBingEarnPage &&
            runtime.devTestPage !== 'earn'
          ) {
            await addTabToClose('https://rewards.bing.com/dashboard', jitterMs(5000));
            await saveRuntime({ nextTurnAt: null });
            window.open('/dashboard', '_self');
            return;
          }

          const finalRuntime = await getRuntime();
          if (finalRuntime.searches.length === 0 && finalRuntime.tabsToClose.length === 0) {
            await saveRuntime({ running: false, nextTurnAt: null, devTestPage: null });
          } else {
            await saveRuntime({ nextTurnAt: null });
          }
          await closeCurrentTab();
        }, tabToClose.timeout);
      }
    } else if (isRewardPage && runtime.devTestPage) {
      await rewardCardsPromise;
      if (!aborted) {
        await saveRuntime({ running: false, nextTurnAt: null, devTestPage: null });
      }
    }
  }

  init();
})();
