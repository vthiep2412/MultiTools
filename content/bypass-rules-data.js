(() => {
  const REMOVEPAYWALL_SEARCH_BASE = 'https://www.removepaywall.com/search?url=';

  const EXTENDED_ARTICLE_DOMAINS = [
    // Reference userscript domains
    'androidpolice.com',
    'xda-developers.com',
    'howtogeek.com',
    'makeuseof.com',
    'screenrant.com',
    'gamerant.com',
    'thegamer.com',
    'collider.com',
    'cbr.com',
    'pocket-lint.com',
    'dualshockers.com',
    'tomshardware.com',
    'pcgamer.com',
    'techradar.com',
    'forbes.com',
    'businessinsider.com',
    'wired.com',
    'medium.com',
    'theatlantic.com',
    'bloomberg.com',
    'wsj.com',
    'nytimes.com',
    // Extended tech, news, and paywalled article domains
    'theverge.com',
    'engadget.com',
    'arstechnica.com',
    'zdnet.com',
    'cnet.com',
    'gizmodo.com',
    'kotaku.com',
    'polygon.com',
    'ign.com',
    'eurogamer.net',
    'rockpapershotgun.com',
    'pcworld.com',
    'macworld.com',
    '9to5mac.com',
    '9to5google.com',
    'bleepingcomputer.com',
    'tomsguide.com',
    'laptopmag.com',
    'windowscentral.com',
    'imore.com',
    'androidcentral.com',
    'slashgear.com',
    'digitaltrends.com',
    'venturebeat.com',
    'techcrunch.com',
    'washingtonpost.com',
    'ft.com',
    'economist.com',
    'newyorker.com',
    'hbr.org',
    'reuters.com',
    'apnews.com',
    'vox.com',
    'slate.com',
    'salon.com',
    'axios.com',
    'politico.com',
    'time.com',
    'newsweek.com',
    'independent.co.uk',
    'telegraph.co.uk',
    'theguardian.com',
    'latimes.com',
    'chicagotribune.com',
    'bostonglobe.com',
    'barrons.com',
    'seekingalpha.com',
    'substack.com',
    'vanityfair.com',
    'vogue.com',
    'gq.com',
    'newscientist.com',
    'scientificamerican.com',
    'technologyreview.com',
    'foreignpolicy.com',
    'thehill.com',
    'thedailybeast.com',
    'insider.com',
    'fortune.com',
    'fastcompany.com',
    'inc.com',
    'entrepreneur.com',
    'towardsdatascience.com',
    'betterprogramming.pub'
  ];

  const SILENT_NETWORK_ERRORS = ['net::ERR_HTTP2_PROTOCOL_ERROR'];

  const BANNER_NETWORK_ERRORS = [
    'net::ERR_CONNECTION_RESET',
    'net::ERR_EMPTY_RESPONSE',
    'net::ERR_SSL_PROTOCOL_ERROR',
    'net::ERR_BLOCKED_BY_RESPONSE',
    'net::ERR_HTTP2_INADEQUATE_TRANSPORT_SECURITY'
  ];

  const STRONG_TITLE_SIGNATURES = [
    'access denied',
    '403 forbidden',
    'error 403',
    'error 502',
    'error 504',
    '429 too many requests',
    'security check',
    'ad blocker detected',
    'shield blocked',
    'subscribe to continue',
    'subscriber only',
    'you have reached your limit'
  ];

  const AGGRESSIVE_TITLE_SIGNATURES = [
    ...STRONG_TITLE_SIGNATURES,
    'attention required',
    'just a moment',
    'create a free account to continue',
    'register to continue reading',
    'this content is for subscribers',
    'please disable your ad blocker',
    'turn off your ad blocker',
    '503 service'
  ];

  const STRONG_BLOCK_SELECTORS = [
    '#challenge-error-title',
    '#cf-error-details',
    '.cf-error-overview',
    '[class*="paywall-overlay"]',
    '#paywall-portal',
    '.tp-backdrop',
    '.tp-modal'
  ];

  const AGGRESSIVE_BLOCK_SELECTORS = [
    ...STRONG_BLOCK_SELECTORS,
    '[id*="adblock"]',
    '[class*="adblock"]',
    '.tp-iframe-wrapper',
    '[data-testid*="paywall"]',
    '.metered-wall',
    '#gateway-content'
  ];

  function buildRemovePaywallUrl(rawUrl) {
    return `${REMOVEPAYWALL_SEARCH_BASE}${encodeURIComponent(String(rawUrl || ''))}`;
  }

  function isPrivateIpv4(host) {
    const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!match) return false;
    const a = Number(match[1]);
    const b = Number(match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return false;
  }

  function hostMatchesDomain(hostname, domain) {
    const host = String(hostname || '').toLowerCase();
    const target = String(domain || '').toLowerCase();
    if (!host || !target) return false;
    return host === target || host.endsWith(`.${target}`);
  }

  function isBypassExcludedHost(hostname) {
    const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return true;
    if (
      host === 'localhost' ||
      host === '::1' ||
      host.endsWith('.local') ||
      isPrivateIpv4(host)
    ) {
      return true;
    }
    if (hostMatchesDomain(host, 'removepaywall.com')) return true;
    if (host.startsWith('archive.') || host.includes('.archive.')) return true;
    return false;
  }

  function isBypassExcludedUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return true;
      return isBypassExcludedHost(parsed.hostname);
    } catch {
      return true;
    }
  }

  function isListedArticleHost(hostname) {
    return EXTENDED_ARTICLE_DOMAINS.some((domain) => hostMatchesDomain(hostname, domain));
  }

  function isIgnoredBypassHost(hostname, ignoredList) {
    if (!Array.isArray(ignoredList) || ignoredList.length === 0) return false;
    return ignoredList.some((domain) => hostMatchesDomain(hostname, domain));
  }

  function classifyBypassPage({ url, title, matchedStrongSelector, matchedAggressiveSelector }) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return { action: 'none', reason: '', isListed: false };
    }
    if (isBypassExcludedUrl(url)) {
      return { action: 'none', reason: '', isListed: false };
    }

    const isListed = isListedArticleHost(parsed.hostname);
    const normalizedTitle = String(title || '').toLowerCase();
    const signatures = isListed ? AGGRESSIVE_TITLE_SIGNATURES : STRONG_TITLE_SIGNATURES;
    const matchedTitle = signatures.find((sig) => normalizedTitle.includes(sig)) || '';

    if (matchedTitle) {
      return {
        action: isListed ? 'redirect' : 'banner',
        reason: `Page title matched "${matchedTitle}"`,
        isListed
      };
    }

    const selector = isListed
      ? matchedAggressiveSelector || matchedStrongSelector
      : matchedStrongSelector;
    if (selector) {
      return {
        action: isListed ? 'redirect' : 'banner',
        reason: `Blocked or paywall element detected (${selector})`,
        isListed
      };
    }

    return { action: 'none', reason: '', isListed };
  }

  globalThis.__mtBypassRules = {
    REMOVEPAYWALL_SEARCH_BASE,
    EXTENDED_ARTICLE_DOMAINS,
    SILENT_NETWORK_ERRORS,
    BANNER_NETWORK_ERRORS,
    STRONG_TITLE_SIGNATURES,
    AGGRESSIVE_TITLE_SIGNATURES,
    STRONG_BLOCK_SELECTORS,
    AGGRESSIVE_BLOCK_SELECTORS,
    buildRemovePaywallUrl,
    isBypassExcludedHost,
    isBypassExcludedUrl,
    isListedArticleHost,
    isIgnoredBypassHost,
    classifyBypassPage
  };
})();
