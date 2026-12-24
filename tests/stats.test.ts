import { describe, expect, it } from 'vitest';
import { createInitialSrsState } from '@/core/srs';
import {
  buildHeatmapSeries,
  computeDailyProgress,
  computeDeckStats,
  computeStreak,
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
      formula: '',
      example: '',
      collocations: '',
      synonyms: '',
      antonyms: '',
      notes: '',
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
});
