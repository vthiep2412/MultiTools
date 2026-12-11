import { describe, expect, test } from 'bun:test';
import { analyzeWindowTabs, normalizeTabUrlForDuplicates } from '../shared/tab-cleaner-utils.js';

describe('tab-cleaner-utils', () => {
  test('normalizeTabUrlForDuplicates removes only trailing empty hash', () => {
    expect(normalizeTabUrlForDuplicates('https://example.com/a#')).toBe('https://example.com/a');
    expect(normalizeTabUrlForDuplicates('https://example.com/#/route')).toBe(
      'https://example.com/#/route'
    );
    expect(normalizeTabUrlForDuplicates('https://example.com/#route#')).toBe(
      'https://example.com/#route#'
    );
  });

  test('analyzeWindowTabs skips pending navigations and prefers protected keepers', () => {
    const now = 1_700_000_000_000;
    const recentAccess = now - 5 * 60 * 1000;
    const tabs = [
      { id: 1, index: 0, url: 'https://example.com/a', title: 'A', lastAccessed: recentAccess },
      { id: 2, index: 1, url: 'https://example.com/a', title: 'A', lastAccessed: recentAccess },
      { id: 3, index: 2, url: 'https://example.com/b', pendingUrl: 'https://example.com/new', title: 'Nav', lastAccessed: recentAccess },
      { id: 4, index: 3, url: 'https://example.com/b', title: 'B', lastAccessed: recentAccess }
    ];

    const res = analyzeWindowTabs(tabs, { now, capturedTabIds: [2] });
    expect(res.duplicateTabIds).toEqual([1]);
  });

  test('analyzeWindowTabs protects active, pinned, audible, discarded, captured, and system tabs', () => {
    const now = 1_700_000_000_000;
    const oldAccess = now - 45 * 60 * 1000;
    const recentAccess = now - 5 * 60 * 1000;

    const tabs = [
      { id: 1, index: 0, url: 'https://github.com/a', title: 'Repo', active: true, lastAccessed: recentAccess },
      { id: 2, index: 1, url: 'https://github.com/a#', title: 'Repo', active: false, lastAccessed: recentAccess },
      { id: 3, index: 2, url: 'https://youtube.com/w', title: 'Video', pinned: true, lastAccessed: oldAccess },
      { id: 4, index: 3, url: 'https://youtube.com/w', title: 'Video', audible: true, lastAccessed: oldAccess },
      { id: 5, index: 4, url: 'https://youtube.com/w', title: 'Video', lastAccessed: recentAccess },
      { id: 6, index: 5, url: 'https://docs.rs/foo', title: 'Docs', lastAccessed: oldAccess },
      { id: 7, index: 6, url: 'https://captured.fm/live', title: 'Audio', lastAccessed: oldAccess },
      { id: 8, index: 7, url: 'https://already.com/', title: 'Discarded', discarded: true, lastAccessed: oldAccess },
      { id: 9, index: 8, url: 'chrome://extensions/', title: 'Extensions', lastAccessed: oldAccess }
    ];

    const res = analyzeWindowTabs(tabs, { now, capturedTabIds: [7] });

    expect(res.totalTabs).toBe(9);
    expect(res.duplicateTabIds).toEqual([2, 5]);
    expect(res.idleTabIds).toEqual([6]);
    expect(res.rows.map((r) => r.kind)).toEqual(['dup', 'dup', 'idle']);
  });
});
