/**
 * Shared tab-cleaning heuristics used by both the service worker and tests.
 */

export const DEFAULT_IDLE_THRESHOLD_MS = 30 * 60 * 1000;

export function normalizeTabUrlForDuplicates(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!value) return '';
  return value.indexOf('#') === value.length - 1 ? value.slice(0, -1) : value;
}

export function isWebTabUrl(rawUrl) {
  return /^https?:\/\//i.test(String(rawUrl || ''));
}

function getTabDomainLabel(rawUrl) {
  try {
    return new URL(rawUrl).hostname || rawUrl;
  } catch {
    return rawUrl || 'Unknown page';
  }
}

function getKeepScore(tab, capturedTabIds) {
  let score = 0;
  if (tab.active) score += 1000;
  if (tab.pinned) score += 500;
  if (tab.audible) score += 200;
  if (capturedTabIds.has(tab.id)) score += 100;
  return score;
}

/**
 * Computes duplicate tab IDs to close and idle tab IDs safe to unload/discard.
 */
export function analyzeWindowTabs(tabs = [], options = {}) {
  const capturedTabIds =
    options.capturedTabIds instanceof Set
      ? options.capturedTabIds
      : new Set(options.capturedTabIds || []);
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const idleThresholdMs = Number.isFinite(options.idleThresholdMs)
    ? options.idleThresholdMs
    : DEFAULT_IDLE_THRESHOLD_MS;

  const list = Array.isArray(tabs) ? tabs.filter((t) => t && typeof t.id === 'number') : [];
  const groups = new Map();

  for (const tab of list) {
    if (tab.pendingUrl && tab.url && tab.pendingUrl !== tab.url) continue;
    const key = normalizeTabUrlForDuplicates(tab.url || tab.pendingUrl || '');
    if (!key || !isWebTabUrl(key)) continue;
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(tab);
  }

  const duplicateTabIds = [];
  const duplicateGroupRows = [];
  const duplicateSet = new Set();

  for (const [urlKey, group] of groups.entries()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => {
      const scoreDiff = getKeepScore(b, capturedTabIds) - getKeepScore(a, capturedTabIds);
      if (scoreDiff !== 0) return scoreDiff;
      return (a.index ?? 0) - (b.index ?? 0);
    });
    const keeper = sorted[0];
    const closable = sorted
      .slice(1)
      .filter((t) => !t.active && !t.pinned && !t.audible && !capturedTabIds.has(t.id));

    if (closable.length === 0) continue;
    for (const tab of closable) {
      duplicateTabIds.push(tab.id);
      duplicateSet.add(tab.id);
    }
    duplicateGroupRows.push({
      kind: 'dup',
      title: keeper.title || getTabDomainLabel(urlKey),
      sub: `${getTabDomainLabel(urlKey)} · ${group.length} open copies`,
      count: closable.length
    });
  }

  const idleTabIds = [];
  const idleRows = [];

  for (const tab of list) {
    if (duplicateSet.has(tab.id)) continue;
    if (tab.active || tab.pinned || tab.audible || tab.discarded) continue;
    if (capturedTabIds.has(tab.id)) continue;
    const url = tab.url || tab.pendingUrl || '';
    if (!isWebTabUrl(url)) continue;
    const lastAccessed = Number(tab.lastAccessed);
    if (!Number.isFinite(lastAccessed) || lastAccessed <= 0) continue;
    const idleMs = now - lastAccessed;
    if (idleMs < idleThresholdMs) continue;

    idleTabIds.push(tab.id);
    const idleMins = Math.max(1, Math.round(idleMs / 60000));
    idleRows.push({
      kind: 'idle',
      title: tab.title || getTabDomainLabel(url),
      sub: `${getTabDomainLabel(url)} · idle ${idleMins}m`,
      idleMins
    });
  }

  return {
    totalTabs: list.length,
    duplicateTabIds,
    idleTabIds,
    rows: [...duplicateGroupRows, ...idleRows]
  };
}
