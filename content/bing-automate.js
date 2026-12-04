(() => {
  if (window.__multitoolsBingAutomateLoaded) return;
  window.__multitoolsBingAutomateLoaded = true;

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

  function getRandomTimeoutMs(config) {
    const min = Number(config.timeoutMin ?? 12);
    const max = Number(config.timeoutMax ?? 25);
    return Math.floor(Math.random() * (max - min) * 1000) + min * 1000;
  }

  async function getRuntime() {
    const data = await chrome.storage.local.get('bingAutomationRuntime');
    const rt = data.bingAutomationRuntime;
    if (!rt || typeof rt !== 'object') {
      return { running: false, searches: [], tabsToClose: [] };
    }
    return {
      running: Boolean(rt.running),
      searches: Array.isArray(rt.searches) ? rt.searches : [],
      tabsToClose: Array.isArray(rt.tabsToClose) ? rt.tabsToClose : []
    };
  }

  async function saveRuntime(patch) {
    const current = await getRuntime();
    const next = { ...current, ...patch };
    await chrome.storage.local.set({ bingAutomationRuntime: next });
    return next;
  }

  async function addTabToClose(url, timeout = 5000) {
    if (!url) return;
    const rt = await getRuntime();
    const tabsToClose = [...rt.tabsToClose, { url, timeout }];
    await saveRuntime({ tabsToClose });
  }

  function waitForElements(selectors, callback) {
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
    trackTimeout(() => waitForElements(selectors, callback), 500);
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
    const maxSearches = Math.max(3, Math.min(50, Number(config.maxSearches ?? 32)));
    let searches = [];
    await saveRuntime({ running: true, searches: [], tabsToClose: [] });

    const resultElements = document.querySelectorAll('.b_caption p');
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
      await openBackgroundTab('https://rewards.bing.com/earn');
      if (config.autoCloseWhenDone) {
        await addTabToClose('https://rewards.bing.com/earn');
      }
    }

    const nextSearchTerm = searches.pop();
    await saveRuntime({ searches });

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
    const isRewardPage = href.startsWith('https://rewards.bing.com');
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
          const observerTimeout = 4000;
          let nextTriggered = false;

          const gotoNextSearch = () => {
            if (aborted || nextTriggered) return;
            nextTriggered = true;

            const timeoutMs = getRandomTimeoutMs(config);

            if (config.openRandomLink) {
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

                if (searchLinks.length > 0) {
                  const randLink = searchLinks[Math.floor(Math.random() * searchLinks.length)];
                  const iframe = document.createElement('iframe');
                  iframe.name = 'randLinkFrame';
                  iframe.style.width = '100%';
                  iframe.style.height = '600px';
                  randLink.parentElement.appendChild(iframe);
                  randLink.target = 'randLinkFrame';
                  randLink.click();
                }
              } catch (e) {
                console.error(e);
              }
            }

            trackTimeout(async () => {
              if (aborted) return;
              if (searches.length === 1 && config.openPointBreakdown) {
                await openBackgroundTab('https://rewards.bing.com/earn');
              }

              const nextTerm = searches.pop();
              await saveRuntime({ searches });
              if (!aborted && nextTerm) {
                window.open(generateSearchUrl(nextTerm), '_self');
              }
            }, timeoutMs);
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

    if (isRewardPage && config.autoBingEarnPage) {
      const clickCards = () => {
        trackTimeout(async () => {
          if (aborted) return;
          const cards = document.querySelectorAll(
            'a.ds-card-sec:has(span.mee-icon-AddMedium), #moreactivities a[data-rac]:not(:has(div.bg-statusSuccessRewardsBg)), #dailyset .flex-col a.group\\/ctrl:not(:has(div.bg-statusSuccessRewardsBg))'
          );
          for (const card of cards) {
            if (aborted) return;
            await addTabToClose(card.href);
            card.click();
          }
        }, 1500);
      };

      if (document.readyState === 'complete') {
        clickCards();
      } else {
        window.addEventListener('load', clickCards, { once: true });
      }
    }

    if (config.autoCloseWhenDone) {
      const latestRuntime = await getRuntime();
      let tabToClose = latestRuntime.tabsToClose.find((tab) => href === tab.url);
      if (!tabToClose && location.pathname.startsWith('/spotlight/imagepuzzle')) {
        tabToClose = { url: href, timeout: 1500 };
      }

      if (tabToClose) {
        const remainingTabs = latestRuntime.tabsToClose.filter(
          (tab) => tab.url !== tabToClose.url
        );
        await saveRuntime({ tabsToClose: remainingTabs });

        trackTimeout(async () => {
          if (aborted) return;
          if (location.href.includes('rewards.bing.com/earn') && config.autoBingEarnPage) {
            await addTabToClose('https://rewards.bing.com/dashboard', 5000);
            window.open('/dashboard', '_self');
            return;
          }

          const finalRuntime = await getRuntime();
          if (finalRuntime.searches.length === 0 && finalRuntime.tabsToClose.length === 0) {
            await saveRuntime({ running: false });
          }
          await closeCurrentTab();
        }, tabToClose.timeout);
      }
    }
  }

  init();
})();
