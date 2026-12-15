import { analyzeWindowTabs } from '../../shared/tab-cleaner-utils.js';

/**
 * Builds the interactive Tab Cleaner popup tool card.
 */
export async function createTabCleanerCard() {
  const card = document.createElement('section');
  card.className = 'tool-card';

  const header = document.createElement('div');
  header.className = 'tool-header';
  const headerLeft = document.createElement('div');
  headerLeft.className = 'tool-header-left';
  const title = document.createElement('span');
  title.className = 'tool-title';
  title.textContent = 'Tab Cleaner';
  const totalBadge = document.createElement('span');
  totalBadge.className = 'state-pill';
  totalBadge.style.background = 'var(--bg-elevated)';
  totalBadge.style.color = 'var(--text-muted)';
  totalBadge.style.border = '1px solid var(--border-subtle)';
  totalBadge.textContent = '-- open';
  headerLeft.append(title, totalBadge);

  const scanBtn = document.createElement('button');
  scanBtn.className = 'reset-all-btn';
  scanBtn.type = 'button';
  scanBtn.textContent = 'Scan';
  header.append(headerLeft, scanBtn);

  const infoGrid = document.createElement('div');
  infoGrid.className = 'automation-info-grid';

  const makeStatTile = (labelText) => {
    const item = document.createElement('div');
    item.className = 'automation-info-item';
    const label = document.createElement('span');
    label.className = 'automation-info-label';
    label.textContent = labelText;
    const value = document.createElement('span');
    value.className = 'automation-info-value';
    value.textContent = '--';
    item.append(label, value);
    return { item, value };
  };

  const dupStat = makeStatTile('Duplicates');
  const idleStat = makeStatTile('Idle > 30m');
  infoGrid.append(dupStat.item, idleStat.item);

  const listEl = document.createElement('div');
  listEl.className = 'tab-cleaner-list';

  const actions = document.createElement('div');
  actions.className = 'automation-actions';

  const closeDupBtn = document.createElement('button');
  closeDupBtn.className = 'quick-btn danger-tone automation-btn';
  closeDupBtn.type = 'button';
  closeDupBtn.textContent = 'Close Duplicates (0)';

  const freezeIdleBtn = document.createElement('button');
  freezeIdleBtn.className = 'quick-btn active automation-btn';
  freezeIdleBtn.type = 'button';
  freezeIdleBtn.textContent = 'Unload Idle (0)';

  actions.append(closeDupBtn, freezeIdleBtn);
  card.append(header, infoGrid, listEl, actions);

  let currentWindowId = null;
  try {
    const win = await chrome.windows.getCurrent();
    currentWindowId = win?.id ?? null;
  } catch {
    currentWindowId = null;
  }

  let busy = false;
  let scanning = false;
  let rescanQueued = false;
  let lastSummary = null;
  let refreshTimer = null;

  const scanDirectly = async () => {
    const queryOpts =
      typeof currentWindowId === 'number'
        ? { windowId: currentWindowId }
        : { currentWindow: true };
    const [tabs, sessionData] = await Promise.all([
      chrome.tabs.query(queryOpts),
      chrome.storage?.session?.get
        ? chrome.storage.session.get('tabVolumes').catch(() => ({}))
        : Promise.resolve({})
    ]);
    const capturedIds = new Set(Object.keys(sessionData?.tabVolumes || {}).map(Number));
    return analyzeWindowTabs(tabs, { capturedTabIds: capturedIds });
  };

  const renderScanError = (message) => {
    totalBadge.textContent = 'Error';
    dupStat.value.textContent = '--';
    idleStat.value.textContent = '--';
    closeDupBtn.disabled = true;
    freezeIdleBtn.disabled = true;
    listEl.replaceChildren();
    const row = document.createElement('div');
    row.className = 'tab-cleaner-row';
    const meta = document.createElement('div');
    meta.className = 'tab-cleaner-meta';
    const rowTitle = document.createElement('div');
    rowTitle.className = 'tab-cleaner-title';
    rowTitle.textContent = 'Scan failed';
    const rowSub = document.createElement('div');
    rowSub.className = 'tab-cleaner-sub';
    rowSub.textContent = message || 'Reload extension and try again.';
    meta.append(rowTitle, rowSub);
    row.appendChild(meta);
    listEl.appendChild(row);
  };

  const renderSummary = (summary) => {
    lastSummary = summary;
    const total = Number(summary?.totalTabs || 0);
    const dupCount = Number(summary?.duplicateTabIds?.length || 0);
    const idleCount = Number(summary?.idleTabIds?.length || 0);
    const rows = Array.isArray(summary?.rows) ? summary.rows : [];

    totalBadge.textContent = `${total} open`;
    dupStat.value.textContent = dupCount > 0 ? `${dupCount} extra` : '0 duplicates';
    idleStat.value.textContent = idleCount > 0 ? `${idleCount} tabs` : 'None idle';

    closeDupBtn.textContent = `Close Duplicates (${dupCount})`;
    closeDupBtn.disabled = busy || dupCount === 0;
    freezeIdleBtn.textContent = `Unload Idle (${idleCount})`;
    freezeIdleBtn.disabled = busy || idleCount === 0;

    listEl.replaceChildren();
    if (rows.length === 0) {
      const emptyRow = document.createElement('div');
      emptyRow.className = 'tab-cleaner-row';
      const meta = document.createElement('div');
      meta.className = 'tab-cleaner-meta';
      const rowTitle = document.createElement('div');
      rowTitle.className = 'tab-cleaner-title';
      rowTitle.textContent = 'Window looks clean';
      const rowSub = document.createElement('div');
      rowSub.className = 'tab-cleaner-sub';
      rowSub.textContent = 'No duplicate or idle tabs to unload.';
      meta.append(rowTitle, rowSub);
      emptyRow.appendChild(meta);
      listEl.appendChild(emptyRow);
      return;
    }

    for (const row of rows) {
      const el = document.createElement('div');
      el.className = 'tab-cleaner-row';

      const meta = document.createElement('div');
      meta.className = 'tab-cleaner-meta';
      const rowTitle = document.createElement('div');
      rowTitle.className = 'tab-cleaner-title';
      rowTitle.textContent = row.title;
      const rowSub = document.createElement('div');
      rowSub.className = 'tab-cleaner-sub';
      rowSub.textContent = row.sub;
      meta.append(rowTitle, rowSub);

      const pill = document.createElement('span');
      pill.className = `state-pill ${row.kind === 'dup' ? 'altered' : 'current'}`;
      pill.textContent = row.kind === 'dup' ? `+${row.count} dup` : `${row.idleMins}m idle`;

      el.append(meta, pill);
      listEl.appendChild(el);
    }
  };

  const refreshSummary = async () => {
    if (scanning) {
      rescanQueued = true;
      return;
    }
    scanning = true;
    scanBtn.disabled = true;
    try {
      let summary = null;
      try {
        const response = await chrome.runtime.sendMessage({
          type: 'GET_TAB_CLEANER_SUMMARY',
          windowId: currentWindowId
        });
        if (response?.ok && response.summary) {
          summary = response.summary;
        }
      } catch {
        // Fallback to direct popup tab query below.
      }
      if (!summary) {
        summary = await scanDirectly();
      }
      renderSummary(summary);
    } catch (err) {
      renderScanError(err?.message);
    } finally {
      scanning = false;
      scanBtn.disabled = false;
      if (rescanQueued) {
        rescanQueued = false;
        scheduleRefresh();
      }
    }
  };

  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshSummary, 80);
  };

  scanBtn.addEventListener('click', refreshSummary);

  closeDupBtn.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    closeDupBtn.disabled = true;
    freezeIdleBtn.disabled = true;
    let nextSummary = null;
    try {
      let handled = false;
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'CLOSE_DUPLICATE_TABS',
          windowId: currentWindowId
        });
        handled = Boolean(res?.ok);
        if (handled && res.summary) {
          nextSummary = res.summary;
        }
      } catch {
        handled = false;
      }
      if (!handled) {
        const fresh = await scanDirectly();
        if (fresh.duplicateTabIds.length > 0) {
          await chrome.tabs.remove(fresh.duplicateTabIds).catch(() => {});
        }
      }
    } finally {
      busy = false;
      if (nextSummary) {
        renderSummary(nextSummary);
      } else {
        await refreshSummary();
      }
    }
  });

  freezeIdleBtn.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    closeDupBtn.disabled = true;
    freezeIdleBtn.disabled = true;
    let nextSummary = null;
    try {
      let handled = false;
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'FREEZE_IDLE_TABS',
          windowId: currentWindowId
        });
        handled = Boolean(res?.ok);
        if (handled && res.summary) {
          nextSummary = res.summary;
        }
      } catch {
        handled = false;
      }
      if (!handled) {
        const fresh = await scanDirectly();
        if (fresh.idleTabIds.length > 0) {
          await Promise.allSettled(
            fresh.idleTabIds.map((tabId) => chrome.tabs.discard(tabId))
          );
        }
      }
    } finally {
      busy = false;
      if (nextSummary) {
        renderSummary(nextSummary);
      } else {
        await refreshSummary();
      }
    }
  });

  const onTabCreated = (tab) => {
    if (currentWindowId !== null && tab?.windowId !== currentWindowId) return;
    scheduleRefresh();
  };

  const onTabRemoved = (_tabId, removeInfo) => {
    if (currentWindowId !== null && removeInfo?.windowId !== currentWindowId) return;
    scheduleRefresh();
  };

  const onTabUpdated = (_tabId, changeInfo, tab) => {
    if (currentWindowId !== null && tab?.windowId !== currentWindowId) return;
    if (
      changeInfo.url !== undefined ||
      changeInfo.pinned !== undefined ||
      changeInfo.audible !== undefined ||
      changeInfo.discarded !== undefined ||
      changeInfo.status === 'complete'
    ) {
      scheduleRefresh();
    }
  };

  chrome.tabs.onCreated.addListener(onTabCreated);
  chrome.tabs.onRemoved.addListener(onTabRemoved);
  chrome.tabs.onUpdated.addListener(onTabUpdated);

  await refreshSummary();

  return {
    card,
    cleanup: () => {
      clearTimeout(refreshTimer);
      chrome.tabs.onCreated.removeListener(onTabCreated);
      chrome.tabs.onRemoved.removeListener(onTabRemoved);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
    }
  };
}
