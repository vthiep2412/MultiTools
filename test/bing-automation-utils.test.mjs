import { describe, expect, test } from 'bun:test';
import {
  BING_QUERY_BANK,
  RECENT_QUERY_HISTORY_LIMIT,
  applyBingRuntimeOperation,
  buildBingSearchUrl,
  getDwellMs,
  getNextJitteredAlarmTimestamp,
  getScheduleJitterMs,
  getTypingDelayMs,
  isBingRewardsUrl,
  isSafeHttpUrl,
  pickUniqueQueries,
  sanitizeSearchQuery,
  skewedRandomInt
} from '../shared/bing-automation-utils.js';

describe('bing-automation-utils', () => {
  test('BING_QUERY_BANK contains 80+ unique ASCII-only natural queries', () => {
    expect(BING_QUERY_BANK.length).toBeGreaterThanOrEqual(80);
    const seen = new Set();
    for (const q of BING_QUERY_BANK) {
      const clean = sanitizeSearchQuery(q);
      expect(clean).toBe(q);
      expect(seen.has(q.toLowerCase())).toBe(false);
      seen.add(q.toLowerCase());
    }
  });

  test('buildBingSearchUrl keeps valid Edge params and uses encodeURIComponent', () => {
    const url = buildBingSearchUrl('solar & wind energy 100% + guide?');
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://www.bing.com');
    expect(parsed.pathname).toBe('/search');
    expect(parsed.searchParams.get('q')).toBe('solar & wind energy 100% + guide?');
    expect(parsed.searchParams.get('pglt')).toBe('419');
    expect(parsed.searchParams.get('PC')).toBe('U523');
    expect(parsed.searchParams.getAll('FORM')).toEqual(['ANNTA1']);
    expect(parsed.searchParams.get('qs')).toBe('ds');
    expect(url).not.toContain('STARTSCRIPT');
    expect(url).not.toContain('U523MF');
  });

  test('sanitizeSearchQuery enforces ASCII-only natural phrases and rejects noise', () => {
    expect(sanitizeSearchQuery('  solar   energy breakthroughs! ')).toBe('solar energy breakthroughs');
    expect(sanitizeSearchQuery('how do solar panels work?')).toBe('how do solar panels work?');
    expect(sanitizeSearchQuery('thời tiết hôm nay')).toBe('');
    expect(sanitizeSearchQuery('japanese 東京 travel')).toBe('');
    expect(sanitizeSearchQuery('emoji test 😀 query')).toBe('');
    expect(sanitizeSearchQuery('singleword')).toBe('');
    expect(sanitizeSearchQuery('one two three four five six seven eight')).toBe('');
    expect(sanitizeSearchQuery('partial snippet...')).toBe('');
    expect(sanitizeSearchQuery('https://example.com test')).toBe('');
    expect(sanitizeSearchQuery('12345 67890')).toBe('');
  });

  test('pickUniqueQueries prioritizes clean non-recent candidates and caps history', () => {
    const { queries, updatedRecentQueries } = pickUniqueQueries({
      count: 5,
      candidates: [
        'thời tiết',
        'renewable solar grid storage',
        'quantum optics basics',
        'already seen topic'
      ],
      recentQueries: ['already seen topic', 'old history query'],
      maxHistory: 6
    });

    expect(queries.length).toBe(5);
    expect(queries).toContain('renewable solar grid storage');
    expect(queries).toContain('quantum optics basics');
    expect(queries).not.toContain('already seen topic');
    expect(updatedRecentQueries.length).toBeLessThanOrEqual(6);
    expect(updatedRecentQueries.slice(-5)).toEqual(queries);
  });

  test('pickUniqueQueries caps default history at 150 and reuses historical terms when fresh terms run out', () => {
    expect(RECENT_QUERY_HISTORY_LIMIT).toBe(150);
    const fullHistory = Array.from({ length: 170 }, (_, i) => `recent history topic number ${i + 1}`);
    const bankAndHistory = [...fullHistory, ...BING_QUERY_BANK];
    const { queries, updatedRecentQueries } = pickUniqueQueries({
      count: 10,
      recentQueries: bankAndHistory
    });

    expect(queries.length).toBe(10);
    expect(updatedRecentQueries.length).toBe(150);
  });

  test('timing helpers stay within expected bounds', () => {
    for (let i = 0; i < 50; i += 1) {
      const val = skewedRandomInt(10, 20);
      expect(val).toBeGreaterThanOrEqual(10);
      expect(val).toBeLessThanOrEqual(20);

      const typeFast = getTypingDelayMs(0, () => 0.5);
      expect(typeFast).toBeGreaterThanOrEqual(45);
      expect(typeFast).toBeLessThanOrEqual(160);

      const typePause = getTypingDelayMs(3, () => 0.05);
      expect(typePause).toBeGreaterThanOrEqual(220);
      expect(typePause).toBeLessThanOrEqual(400);

      const dwell = getDwellMs(6000, 14000);
      expect(dwell).toBeGreaterThanOrEqual(6000);
      expect(dwell).toBeLessThanOrEqual(14000);

      const jitter = getScheduleJitterMs();
      expect(Math.abs(jitter)).toBeGreaterThanOrEqual(5 * 60_000);
      expect(Math.abs(jitter)).toBeLessThanOrEqual(15 * 60_000);
    }
  });

  test('getNextJitteredAlarmTimestamp applies jitter and advances to next day when past', () => {
    const base = new Date(2026, 5, 10, 8, 30, 0, 0).getTime();
    const sameDay = getNextJitteredAlarmTimestamp('09:00', {
      nowMs: base,
      jitterMs: 10 * 60_000
    });
    const sameDayExpected = new Date(2026, 5, 10, 9, 10, 0, 0).getTime();
    expect(sameDay).toBe(sameDayExpected);

    const lateNow = new Date(2026, 5, 10, 9, 30, 0, 0).getTime();
    const nextDay = getNextJitteredAlarmTimestamp('09:00', {
      nowMs: lateNow,
      jitterMs: -5 * 60_000
    });
    const nextDayExpected = new Date(2026, 5, 11, 8, 55, 0, 0).getTime();
    expect(nextDay).toBe(nextDayExpected);

    const firedEarlyNow = new Date(2026, 5, 10, 8, 50, 5, 0).getTime();
    const afterScheduled = getNextJitteredAlarmTimestamp('09:00', {
      nowMs: firedEarlyNow,
      minAfterNowMs: 60_000,
      jitterMs: -6 * 60_000,
      skipToday: true
    });
    const afterScheduledExpected = new Date(2026, 5, 11, 8, 54, 0, 0).getTime();
    expect(afterScheduled).toBe(afterScheduledExpected);
  });

  test('URL validators accept Bing/Rewards HTTP(S) and reject unsafe protocols', () => {
    expect(isSafeHttpUrl('https://example.com/path')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isBingRewardsUrl('https://www.bing.com/search?q=test')).toBe(true);
    expect(isBingRewardsUrl('https://rewards.bing.com/earn')).toBe(true);
    expect(isBingRewardsUrl('https://evil-bing.com/earn')).toBe(false);
    expect(isBingRewardsUrl('http://localhost/test')).toBe(false);
  });

  test('applyBingRuntimeOperation preserves search deadline during concurrent rewards updates', () => {
    const searchActiveState = {
      running: true,
      searches: ['quantum computing', 'solar battery'],
      fallbackQueries: ['ocean currents'],
      usedQueries: ['alpha'],
      tabsToClose: [{ url: 'https://rewards.bing.com/earn', timeout: 5000, tabId: 42 }],
      nextTurnAt: 1700000012345,
      restAtRemaining: [5],
      startedAt: 1700000000000,
      searchDone: false,
      rewardsActive: true,
      devTestPage: null
    };

    const setDeadlineRes = applyBingRuntimeOperation(searchActiveState, {
      type: 'rewardsSetDeadline',
      nextTurnAt: 1700000099999
    });
    expect(setDeadlineRes?.changed).toBe(false);
    expect(setDeadlineRes?.runtime.nextTurnAt).toBe(1700000012345);

    const advanceRes = applyBingRuntimeOperation(searchActiveState, {
      type: 'rewardsAdvanceToDashboard',
      tabToClose: { url: 'https://rewards.bing.com/earn', tabId: 42 },
      nextEntry: { url: 'https://rewards.bing.com/dashboard', timeout: 5000, tabId: 42 }
    });
    expect(advanceRes?.changed).toBe(true);
    expect(advanceRes?.runtime.nextTurnAt).toBe(1700000012345);
    expect(advanceRes?.runtime.searches).toEqual(['quantum computing', 'solar battery']);
    expect(advanceRes?.runtime.usedQueries).toEqual(['alpha']);
    expect(advanceRes?.runtime.tabsToClose.length).toBe(1);
    expect(advanceRes?.runtime.tabsToClose[0].url).toBe('https://rewards.bing.com/dashboard');

    const finishSearchRes = applyBingRuntimeOperation(advanceRes?.runtime, {
      type: 'finishSearch',
      requireEmptySearches: false,
      clearSearches: true
    });
    expect(finishSearchRes?.runtime.running).toBe(true);
    expect(finishSearchRes?.runtime.searchDone).toBe(true);
    expect(finishSearchRes?.runtime.nextTurnAt).toBeNull();

    const completeRewardsRes = applyBingRuntimeOperation(finishSearchRes?.runtime, {
      type: 'rewardsCompleteTab',
      tabToClose: { url: 'https://rewards.bing.com/dashboard', tabId: 42 }
    });
    expect(completeRewardsRes?.runtime.rewardsActive).toBe(false);
    expect(completeRewardsRes?.runtime.tabsToClose).toEqual([]);
    expect(completeRewardsRes?.runtime.running).toBe(false);
  });
});
