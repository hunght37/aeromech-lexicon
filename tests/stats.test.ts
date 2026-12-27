import { describe, expect, it } from 'vitest';
import { createInitialSrsState } from '@/core/srs';
import {
  buildDueForecast,
  buildHeatmapSeries,
  computeCardDistribution,
  computeDailyProgress,
  computeDeckStats,
  computeRatingBreakdown,
  computeStreak,
  computeStudyInsights,
  getLocalDateKey,
} from '@/core/stats';
import type { Card, ReviewLog } from '@/core/types';
import { DEFAULT_SETTINGS } from '@/core/types';

function makeLog(dayKey: string, prevState: ReviewLog['prevState'], idx: number): ReviewLog {
  return {
    id: `log-${idx}`,
    cardId: `card-${idx}`,
    deckId: 'd1',
    rating: 3,
    reviewedAt: Date.now(),
    dayKey,
    prevState,
    prevSnapshot: {
      state: prevState,
      easeFactor: 2.5,
      intervalDays: prevState === 'review' ? 4 : 0,
      reps: 1,
      lapses: 0,
      stepIndex: 0,
      dueAt: 0,
      lastReviewedAt: null,
      updatedAt: 0,
    },
    newState: 'review',
    newIntervalDays: 4,
  };
}

describe('stats helpers', () => {
  it('STA-01: computes streak across month/year boundary and preserves yesterday before first review', () => {
    const jan2 = new Date(2026, 0, 2, 9, 0, 0, 0).getTime();
    const logs = [
      makeLog('2025-12-30', 'new', 1),
      makeLog('2025-12-31', 'review', 2),
      makeLog('2026-01-01', 'review', 3),
    ];
    expect(computeStreak(logs, jan2)).toBe(3);

    const logsWithToday = [...logs, makeLog('2026-01-02', 'new', 4)];
    expect(computeStreak(logsWithToday, jan2)).toBe(4);
    expect(computeStreak([], jan2)).toBe(0);
  });

  it('STA-02: attributes daily limits strictly by prevState', () => {
    const now = new Date(2026, 5, 10, 14, 0, 0, 0).getTime();
    const today = getLocalDateKey(now);
    const logs = [
      makeLog(today, 'new', 1),
      makeLog(today, 'learning', 2),
      makeLog(today, 'review', 3),
      makeLog('2026-06-09', 'new', 4),
    ];
    const progress = computeDailyProgress(logs, { ...DEFAULT_SETTINGS, dailyNewLimit: 5, dailyReviewLimit: 10 }, now);
    expect(progress.newStudied).toBe(1);
    expect(progress.reviewsStudied).toBe(1);
    expect(progress.totalStudied).toBe(3);
    expect(progress.remainingNew).toBe(4);
    expect(progress.remainingReviews).toBe(9);
  });

  it('STA-03: computes deck stats (mastered >= 21d) and 84-cell heatmap series', () => {
    const now = new Date(2026, 5, 10, 14, 0, 0, 0).getTime();
    const baseCard: Card = {
      id: 'c1',
      deckId: 'd1',
      cardType: 'basic',
      term: 'a',
      ipa: '',
      pos: '',
      meaningVi: 'b',
      definitionEn: '',
      collocations: '',
      synonyms: '',
      antonyms: '',
      tags: [],
      suspended: false,
      srs: createInitialSrsState(now),
      createdAt: now,
      updatedAt: now,
    };

    const cards: Card[] = [
      baseCard,
      {
        ...baseCard,
        id: 'c2',
        srs: { ...baseCard.srs, state: 'review', intervalDays: 21, dueAt: now + 86_400_000 },
      },
      {
        ...baseCard,
        id: 'c3',
        srs: { ...baseCard.srs, state: 'review', intervalDays: 30, lapses: 8, dueAt: now - 1000 },
      },
      { ...baseCard, id: 'c4', suspended: true },
    ];
    const stats = computeDeckStats(cards, 'd1', now);
    expect(stats.total).toBe(4);
    expect(stats.newCount).toBe(1);
    expect(stats.reviewDue).toBe(1);
    expect(stats.mastered).toBe(2);
    expect(stats.suspended).toBe(1);
    expect(stats.leechCount).toBe(1);

    const today = getLocalDateKey(now);
    const logs = Array.from({ length: 18 }, (_, i) => makeLog(today, 'review', i));
    const heat = buildHeatmapSeries(logs, now, 12);
    expect(heat).toHaveLength(84);
    const todayCell = heat.find((d) => d.isToday);
    expect(todayCell?.count).toBe(18);
    expect(todayCell?.level).toBe(3);
    expect(heat.some((d) => d.isFuture)).toBe(true);
  });

  it('STA-04: buildDueForecast folds overdue/today, enforces +14 boundary, excludes new/suspended/NaN, and crosses year boundary', () => {
    const now = new Date(2025, 11, 25, 10, 0, 0, 0).getTime(); // Dec 25, 2025
    const makeCard = (
      id: string,
      overrides: { suspended?: boolean; srs?: Partial<Card['srs']> },
    ): Card => {
      const baseSrs = createInitialSrsState(now);
      return {
        id,
        deckId: 'd1',
        cardType: 'basic',
        term: id,
        ipa: '',
        pos: '',
        meaningVi: id,
        definitionEn: '',
        collocations: '',
        synonyms: '',
        antonyms: '',
        tags: [],
        suspended: overrides.suspended ?? false,
        srs: { ...baseSrs, ...overrides.srs },
        createdAt: now,
        updatedAt: now,
      };
    };

    const overdue30d = new Date(2025, 10, 25, 0, 0, 0, 0).getTime();
    const todayLate = new Date(2025, 11, 25, 23, 59, 59, 999).getTime();
    const dayPlus14 = new Date(2026, 0, 8, 12, 0, 0, 0).getTime(); // Jan 8, 2026
    const dayPlus15 = new Date(2026, 0, 9, 0, 0, 0, 0).getTime();

    const cards: Card[] = [
      makeCard('overdue', { srs: { state: 'review', dueAt: overdue30d } }),
      makeCard('today-late', { srs: { state: 'learning', dueAt: todayLate } }),
      makeCard('plus-14', { srs: { state: 'review', dueAt: dayPlus14 } }),
      makeCard('plus-15', { srs: { state: 'review', dueAt: dayPlus15 } }),
      makeCard('new-card', { srs: { state: 'new', dueAt: now - 1_000 } }),
      makeCard('suspended-card', { suspended: true, srs: { state: 'review', dueAt: now - 1_000 } }),
      makeCard('nan-due', { srs: { state: 'review', dueAt: Number.NaN } }),
    ];

    const forecast = buildDueForecast(cards, now, 14);
    expect(forecast).toHaveLength(15);
    expect(forecast[0]).toEqual({
      dayKey: '2025-12-25',
      offsetDays: 0,
      dueCount: 2,
      isToday: true,
    });
    expect(forecast[14]).toEqual({
      dayKey: '2026-01-08',
      offsetDays: 14,
      dueCount: 1,
      isToday: false,
    });
    expect(forecast.reduce((sum, d) => sum + d.dueCount, 0)).toBe(3);
  });

  it('STA-05: computeRatingBreakdown handles empty, all Again, mixed accuracy, and 30-day window bounds', () => {
    const now = new Date(2026, 5, 30, 12, 0, 0, 0).getTime();
    expect(computeRatingBreakdown([], now, 30)).toEqual({
      windowDays: 30,
      again: 0,
      hard: 0,
      good: 0,
      easy: 0,
      total: 0,
      accuracyPct: null,
    });

    const dayKeyAtOffset = (offsetDays: number) =>
      getLocalDateKey(new Date(2026, 5, 30 - offsetDays, 0, 0, 0, 0).getTime());

    const allAgain: ReviewLog[] = [
      { ...makeLog(dayKeyAtOffset(0), 'review', 1), rating: 1 },
      { ...makeLog(dayKeyAtOffset(2), 'review', 2), rating: 1 },
    ];
    expect(computeRatingBreakdown(allAgain, now, 30).accuracyPct).toBe(0);

    const mixed: ReviewLog[] = [
      { ...makeLog(dayKeyAtOffset(0), 'review', 1), rating: 1 },  // in
      { ...makeLog(dayKeyAtOffset(5), 'review', 2), rating: 2 },  // in
      { ...makeLog(dayKeyAtOffset(10), 'review', 3), rating: 3 }, // in
      { ...makeLog(dayKeyAtOffset(29), 'review', 4), rating: 4 }, // in (edge of 30d window)
      { ...makeLog(dayKeyAtOffset(30), 'review', 5), rating: 3 }, // out (too old)
      { ...makeLog(dayKeyAtOffset(-1), 'review', 6), rating: 4 }, // out (future)
    ];
    const res = computeRatingBreakdown(mixed, now, 30);
    expect(res).toEqual({
      windowDays: 30,
      again: 1,
      hard: 1,
      good: 1,
      easy: 1,
      total: 4,
      accuracyPct: 75,
    });
  });

  it('STA-06: computeCardDistribution partitions cards mutually exclusively and matches DeckStats totals', () => {
    const now = new Date(2026, 5, 10, 14, 0, 0, 0).getTime();
    const base = createInitialSrsState(now);
    const card = (
      id: string,
      deckId: string,
      suspended: boolean,
      srsPatch: Partial<Card['srs']>,
    ): Card => ({
      id,
      deckId,
      cardType: 'basic',
      term: id,
      ipa: '',
      pos: '',
      meaningVi: id,
      definitionEn: '',
      collocations: '',
      synonyms: '',
      antonyms: '',
      tags: [],
      suspended,
      srs: { ...base, ...srsPatch },
      createdAt: now,
      updatedAt: now,
    });

    const cards: Card[] = [
      card('c1', 'd1', false, { state: 'new' }),
      card('c2', 'd1', false, { state: 'learning', dueAt: now + 60_000 }),
      card('c3', 'd1', false, { state: 'relearning', dueAt: now - 1_000, lapses: 8 }),
      card('c4', 'd2', false, { state: 'review', intervalDays: 20, dueAt: now + 86_400_000 }),
      card('c5', 'd2', false, { state: 'review', intervalDays: 21, dueAt: now + 86_400_000 }),
      card('c6', 'd2', true, { state: 'review', intervalDays: 30, lapses: 9 }),
    ];

    const dist = computeCardDistribution(cards);
    expect(dist).toEqual({
      total: 6,
      newCount: 1,
      learningCount: 2,
      reviewCount: 1,
      masteredCount: 1,
      suspendedCount: 1,
      leechCount: 2,
    });
    expect(
      dist.newCount +
        dist.learningCount +
        dist.reviewCount +
        dist.masteredCount +
        dist.suspendedCount,
    ).toBe(dist.total);

    const d1 = computeDeckStats(cards, 'd1', now);
    const d2 = computeDeckStats(cards, 'd2', now);
    expect(d1.newCount + d2.newCount).toBe(dist.newCount);
    expect(d1.mastered + d2.mastered).toBe(dist.masteredCount);
    expect(d1.suspended + d2.suspended).toBe(dist.suspendedCount);
    expect(d1.leechCount + d2.leechCount).toBe(dist.leechCount);
  });

  it('STA-07: computeStudyInsights aggregates empty and sample datasets without NaN', () => {
    const now = new Date(2026, 5, 10, 14, 0, 0, 0).getTime();
    const empty = computeStudyInsights([], [], now);
    expect(empty.forecast14d).toHaveLength(15);
    expect(empty.rating30d.accuracyPct).toBeNull();
    expect(empty.distribution.total).toBe(0);

    const sampleCard: Card = {
      id: 'c1',
      deckId: 'd1',
      cardType: 'basic',
      term: 'drag',
      ipa: '',
      pos: '',
      meaningVi: 'lực cản',
      definitionEn: '',
      collocations: '',
      synonyms: '',
      antonyms: '',
      tags: [],
      suspended: false,
      srs: { ...createInitialSrsState(now), state: 'review', intervalDays: 5, dueAt: now },
      createdAt: now,
      updatedAt: now,
    };
    const sampleLog: ReviewLog = { ...makeLog(getLocalDateKey(now), 'review', 1), rating: 3 };
    const populated = computeStudyInsights([sampleCard], [sampleLog], now);

    expect(populated.forecast14d).toHaveLength(15);
    expect(populated.forecast14d[0]?.dueCount).toBe(1);
    expect(populated.rating30d.accuracyPct).toBe(100);
    expect(populated.distribution.reviewCount).toBe(1);
    expect(Number.isNaN(populated.rating30d.accuracyPct)).toBe(false);
    expect(populated.forecast14d.every((d) => Number.isFinite(d.dueCount))).toBe(true);
  });
});
