export const BING_QUERY_BANK = [
  'latest world news today',
  'renewable energy breakthroughs',
  'space exploration missions',
  'climate and weather trends',
  'science discoveries this week',
  'world history documentaries',
  'popular travel destinations',
  'healthy weeknight dinner recipes',
  'classic literature summaries',
  'wildlife conservation efforts',
  'modern architecture designs',
  'global economic outlook',
  'astronomy telescope images',
  'marine biology discoveries',
  'olympic sports highlights',
  'computer hardware reviews',
  'national parks hiking guide',
  'music theory fundamentals',
  'ancient civilizations facts',
  'deep sea ecosystems',
  'robotics engineering news',
  'culinary traditions worldwide',
  'electric vehicle innovations',
  'photography composition tips',
  'botanical gardens guide',
  'quantum computing explained',
  'archaeology recent finds',
  'film festival award winners',
  'astronomy constellations tonight',
  'sustainable urban planning',
  'how solar panels generate electricity',
  'best indoor plants low light',
  'history of mechanical watches',
  'mediterranean diet meal ideas',
  'geology of volcanic islands',
  'migratory bird routes map',
  'classical piano famous pieces',
  'ocean currents and climate',
  'minimalist desk setup ideas',
  'how lithium batteries work',
  'famous bridges around world',
  'northern lights forecast guide',
  'beginner sourdough bread recipe',
  'space station orbital mechanics',
  'renaissance art history overview',
  'mountain biking trail safety',
  'honeybee pollination importance',
  'coral reef restoration projects',
  'coffee roasting methods explained',
  'great lakes geography facts',
  'acoustic guitar maintenance tips',
  'freshwater aquarium setup guide',
  'high speed rail networks',
  'ancient roman engineering feats',
  'jazz music history timeline',
  'home composting basics guide',
  'weather forecasting radar basics',
  'chess opening principles',
  'origami geometric folding techniques',
  'typography design fundamentals',
  'glacier melting research data',
  'public library architecture design',
  'tea varieties around the world',
  'microbiology everyday examples',
  'wind turbine blade engineering',
  'desert wildlife adaptations',
  'medieval castle architecture',
  'watercolor painting techniques',
  'earthquakes tectonic plate motion',
  'smart home energy efficiency',
  'rainforest canopy biodiversity',
  'history of maritime navigation',
  'baking science yeast fermentation',
  'cycling nutrition hydration tips',
  'digital audio mastering basics',
  'polar expedition history',
  'alpine skiing physics',
  'pottery wheel throwing basics',
  'urban vertical farming methods',
  'lunar eclipse viewing guide',
  'wooden boat building craft',
  'sleep cycle stages explained',
  'color theory for designers',
  'national museum virtual tours',
  'hydroelectric dam engineering',
  'scenic train journeys europe',
  'alpine wildflowers identification',
  'how fiber optic cables work',
  'ancient greek philosophy overview',
  'autumn foliage forecast map',
  'fermented foods health benefits',
  'soundproofing a small room',
  'birdwatching binoculars guide',
  'history of printing press',
  'cloud formation types chart',
  'indoor herb garden tips',
  'ergonomic chair posture guide',
  'pacific northwest hiking trails',
  'solar eclipse safety glasses',
  'artisan cheese making process',
  'coastal erosion prevention methods',
  'bioluminescent ocean organisms',
  'library of alexandria history',
  'mechanical keyboard switch types',
  'home espresso extraction guide'
];

/**
 * Checks whether a string is a valid HTTP(S) URL.
 */
export function isSafeHttpUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Checks whether a URL belongs to bing.com or a *.bing.com subdomain over HTTP(S).
 */
export function isBingRewardsUrl(rawUrl) {
  if (!isSafeHttpUrl(rawUrl)) return false;
  try {
    const host = new URL(String(rawUrl)).hostname.toLowerCase();
    return host === 'bing.com' || host.endsWith('.bing.com');
  } catch {
    return false;
  }
}

/**
 * Sanitizes a raw query into a clean, printable-ASCII, natural-length search phrase.
 * Returns an empty string when invalid or non-ASCII.
 */
export function sanitizeSearchQuery(raw) {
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

/**
 * Builds a Bing search URL using encodeURIComponent while preserving valid Edge/Bing params
 * (pglt=419, PC=U523, single FORM=ANNTA1, qs=ds) without STARTSCRIPT or duplicate FORM=.
 */
export function buildBingSearchUrl(searchTerm) {
  const term = String(searchTerm ?? '').trim();
  return `https://www.bing.com/search?pglt=419&PC=U523&q=${encodeURIComponent(term)}&FORM=ANNTA1&qs=ds`;
}

function shuffleArray(items, rng = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const RECENT_QUERY_HISTORY_LIMIT = 150;

/**
 * Picks unique ASCII search queries from candidates and BING_QUERY_BANK while avoiding recent history.
 */
export function pickUniqueQueries({
  count,
  candidates = [],
  recentQueries = [],
  maxHistory = RECENT_QUERY_HISTORY_LIMIT,
  rng = Math.random
} = {}) {
  const targetCount = Math.max(0, Math.floor(Number(count) || 0));
  const recentOrdered = [];
  const recentSeen = new Set();

  for (const item of Array.isArray(recentQueries) ? recentQueries : []) {
    const clean = sanitizeSearchQuery(item);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!recentSeen.has(key)) {
      recentSeen.add(key);
      recentOrdered.push(clean);
    }
  }

  const picked = [];
  const pickedKeys = new Set();

  const tryAdd = (raw, allowRecent = false) => {
    if (picked.length >= targetCount) return;
    const clean = sanitizeSearchQuery(raw);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (pickedKeys.has(key)) return;
    if (!allowRecent && recentSeen.has(key)) return;
    pickedKeys.add(key);
    picked.push(clean);
  };

  for (const cand of shuffleArray(Array.isArray(candidates) ? candidates : [], rng)) {
    tryAdd(cand, false);
  }

  for (const bankItem of shuffleArray(BING_QUERY_BANK, rng)) {
    tryAdd(bankItem, false);
  }

  if (picked.length < targetCount) {
    for (const cand of shuffleArray(Array.isArray(candidates) ? candidates : [], rng)) {
      tryAdd(cand, true);
    }
    for (const bankItem of shuffleArray(BING_QUERY_BANK, rng)) {
      tryAdd(bankItem, true);
    }
  }

  const mergedHistory = [];
  const mergedKeys = new Set();
  for (const q of [...recentOrdered, ...picked]) {
    const key = q.toLowerCase();
    if (mergedKeys.has(key)) {
      const idx = mergedHistory.findIndex((item) => item.toLowerCase() === key);
      if (idx !== -1) mergedHistory.splice(idx, 1);
    }
    mergedKeys.add(key);
    mergedHistory.push(q);
  }

  const historyLimit = Math.max(1, Math.floor(Number(maxHistory) || RECENT_QUERY_HISTORY_LIMIT));
  const updatedRecentQueries = mergedHistory.slice(-historyLimit);

  return {
    queries: picked,
    updatedRecentQueries
  };
}

/**
 * Generates an integer using a triangular/averaged distribution skewed toward the midpoint.
 */
export function skewedRandomInt(min, max, rng = Math.random) {
  const lo = Math.ceil(Math.min(Number(min), Number(max)));
  const hi = Math.floor(Math.max(Number(min), Number(max)));
  if (hi <= lo) return lo;
  const sample = (rng() + rng()) / 2;
  return Math.min(hi, Math.max(lo, lo + Math.floor(sample * (hi - lo + 1))));
}

/**
 * Generates a realistic inter-keystroke delay in ms, with occasional thinking pauses.
 */
export function getTypingDelayMs(charIndex = 0, rng = Math.random) {
  if (charIndex > 0 && rng() < 0.1) {
    return skewedRandomInt(220, 400, rng);
  }
  return skewedRandomInt(45, 160, rng);
}

/**
 * Generates a realistic reading/viewing dwell duration in ms.
 */
export function getDwellMs(minMs = 6000, maxMs = 14000, rng = Math.random) {
  return skewedRandomInt(minMs, maxMs, rng);
}

/**
 * Generates a random daily schedule offset in +/- 5 to 15 minutes (in ms).
 */
export function getScheduleJitterMs(rng = Math.random) {
  const sign = rng() < 0.5 ? -1 : 1;
  const magnitude = skewedRandomInt(5 * 60_000, 15 * 60_000, rng);
  return sign * magnitude;
}

/**
 * Computes the next alarm timestamp with daily schedule jitter applied.
 */
export function getNextJitteredAlarmTimestamp(
  scheduleTime,
  {
    nowMs = Date.now(),
    minAfterNowMs = 0,
    jitterMs,
    skipToday = false,
    rng = Math.random
  } = {}
) {
  const [hh, mm] = String(scheduleTime || '09:00').split(':').map(Number);
  const hours = Number.isFinite(hh) ? hh : 9;
  const minutes = Number.isFinite(mm) ? mm : 0;
  const target = new Date(nowMs);
  if (skipToday) {
    target.setDate(target.getDate() + 1);
  }
  target.setHours(hours, minutes, 0, 0);
  const offset = typeof jitterMs === 'number' ? jitterMs : getScheduleJitterMs(rng);
  while (target.getTime() + offset <= nowMs + minAfterNowMs) {
    target.setDate(target.getDate() + 1);
    target.setHours(hours, minutes, 0, 0);
  }
  return target.getTime() + offset;
}

const RUNTIME_PATCH_KEYS = [
  'running',
  'searches',
  'fallbackQueries',
  'usedQueries',
  'tabsToClose',
  'nextTurnAt',
  'restAtRemaining',
  'searchDone',
  'rewardsActive',
  'devTestPage'
];

function matchesTabToCloseEntry(entry, target) {
  if (!entry || !target) return false;
  if (target.tabId != null) {
    return entry.tabId === target.tabId;
  }
  return entry.url === target.url;
}

/**
 * Normalizes a persisted bingAutomationRuntime record into a consistent object shape.
 */
export function normalizeBingRuntime(rt) {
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

/**
 * Applies an atomic Bing runtime transition against the latest normalized runtime state.
 * Returns null if the operation is unrecognized, or { runtime, changed } otherwise.
 */
export function applyBingRuntimeOperation(rawCurrent, op) {
  const current = normalizeBingRuntime(rawCurrent);
  if (!op || typeof op !== 'object') return null;

  switch (op.type) {
    case 'patch': {
      const patch = op.patch && typeof op.patch === 'object' ? op.patch : null;
      if (!patch) return null;
      const filtered = {};
      for (const key of RUNTIME_PATCH_KEYS) {
        if (Object.prototype.hasOwnProperty.call(patch, key)) {
          filtered[key] = patch[key];
        }
      }
      return {
        changed: true,
        runtime: normalizeBingRuntime({ ...current, ...filtered })
      };
    }
    case 'addTabToClose': {
      if (!op.entry || typeof op.entry !== 'object') return null;
      return {
        changed: true,
        runtime: {
          ...current,
          rewardsActive: op.rewardsActive !== undefined ? Boolean(op.rewardsActive) : true,
          tabsToClose: [...current.tabsToClose, op.entry]
        }
      };
    }
    case 'finishSearch': {
      const searches = op.clearSearches ? [] : current.searches;
      const fallbackQueries = Array.isArray(op.fallbackQueries)
        ? op.fallbackQueries
        : current.fallbackQueries;
      const usedQueries = Array.isArray(op.usedQueries) ? op.usedQueries : current.usedQueries;
      const shouldStop =
        !current.rewardsActive &&
        (!op.requireEmptySearches || searches.length === 0) &&
        current.tabsToClose.length === 0;
      return {
        changed: true,
        runtime: {
          ...current,
          searches,
          fallbackQueries,
          usedQueries,
          searchDone: true,
          nextTurnAt: null,
          ...(shouldStop ? { running: false, devTestPage: null } : {})
        }
      };
    }
    case 'rewardsSetDeadline': {
      if (!current.searchDone && !current.devTestPage) {
        return { changed: false, runtime: current };
      }
      const nextTurnAt =
        typeof op.nextTurnAt === 'number' && Number.isFinite(op.nextTurnAt)
          ? op.nextTurnAt
          : current.nextTurnAt;
      return {
        changed: true,
        runtime: { ...current, nextTurnAt }
      };
    }
    case 'rewardsAdvanceToDashboard': {
      if (!op.tabToClose || !op.nextEntry) return null;
      const remainingTabs = current.tabsToClose.filter(
        (tab) => !matchesTabToCloseEntry(tab, op.tabToClose)
      );
      return {
        changed: true,
        runtime: {
          ...current,
          rewardsActive: true,
          tabsToClose: [...remainingTabs, op.nextEntry],
          ...(current.searchDone || current.devTestPage ? { nextTurnAt: null } : {})
        }
      };
    }
    case 'rewardsCompleteTab': {
      if (!op.tabToClose) return null;
      const remainingTabs = current.tabsToClose.filter(
        (tab) => !matchesTabToCloseEntry(tab, op.tabToClose)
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
        changed: true,
        runtime: {
          ...current,
          rewardsActive: anyRewardsLeft,
          tabsToClose: remainingTabs,
          ...(shouldStop || current.searchDone || current.devTestPage ? { nextTurnAt: null } : {}),
          ...(shouldStop ? { running: false, devTestPage: null } : {})
        }
      };
    }
    case 'rewardsCompleteNoClose': {
      const shouldStop = Boolean(current.searchDone) && current.tabsToClose.length === 0;
      return {
        changed: true,
        runtime: {
          ...current,
          rewardsActive: false,
          ...(shouldStop || current.searchDone ? { nextTurnAt: null } : {}),
          ...(shouldStop ? { running: false, devTestPage: null } : {})
        }
      };
    }
    default:
      return null;
  }
}
