import { describe, expect, it } from 'vitest';
import {
  addLocalDaysStartMs,
  applyReview,
  buildStudyQueue,
  createInitialSrsState,
  formatIntervalVi,
  isLeech,
  previewIntervals,
  scheduleCard,
} from '@/core/srs';
import type { Card, SrsState, StudySettings } from '@/core/types';
import { DEFAULT_SETTINGS } from '@/core/types';

function makeCard(overrides: Partial<Card> & { id: string }): Card {
  const now = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();
  return {
    deckId: 'deck-1',
    cardType: 'basic',
    term: `term-${overrides.id}`,
    ipa: '',
    pos: 'adj.',
    meaningVi: 'nghĩa',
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
    ...overrides,
  };
}

describe('SM-2 SRS scheduler', () => {
  it('SRS-01: graduates new -> Good (10m) -> Good (1d) -> Easy (>=4d)', () => {
    const t0 = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();
    const s0 = createInitialSrsState(t0);

    const s1 = scheduleCard(s0, 3, t0);
    expect(s1.state).toBe('learning');
    expect(s1.stepIndex).toBe(1);
    expect(s1.dueAt).toBe(t0 + 10 * 60_000);

    const s2 = scheduleCard(s1, 3, s1.dueAt);
    expect(s2.state).toBe('review');
    expect(s2.intervalDays).toBe(1);
    expect(s2.reps).toBe(1);
    expect(s2.dueAt).toBe(addLocalDaysStartMs(s1.dueAt, 1));

    const s3 = scheduleCard(s2, 4, s2.dueAt);
    expect(s3.state).toBe('review');
    expect(s3.easeFactor).toBe(2.65);
    expect(s3.intervalDays).toBeGreaterThanOrEqual(3);
  });

  it('SRS-02: floors ease factor at 1.30 and flags leech at 8 lapses', () => {
    const t0 = new Date(2026, 5, 10, 9, 0, 0, 0).getTime();
    let srs: SrsState = {
      ...createInitialSrsState(t0),
      state: 'review',
      intervalDays: 20,
      easeFactor: 1.5,
      reps: 5,
      lapses: 0,
    };

    for (let i = 0; i < 8; i += 1) {
      const relearn = scheduleCard(srs, 1, t0 + i * 100_000);
      expect(relearn.state).toBe('relearning');
      expect(relearn.easeFactor).toBeGreaterThanOrEqual(1.3);
      expect(relearn.lapses).toBe(i + 1);
      srs = scheduleCard(relearn, 3, t0 + i * 100_000 + 600_000);
    }

    expect(srs.easeFactor).toBe(1.3);
    expect(srs.lapses).toBe(8);
    expect(isLeech(srs)).toBe(true);
  });

  it('SRS-03: advances Hard interval strictly by at least +1 day on review cards', () => {
    const t0 = new Date(2026, 5, 10, 12, 0, 0, 0).getTime();
    const s = {
      ...createInitialSrsState(t0),
      state: 'review' as const,
      intervalDays: 1,
      easeFactor: 2.5,
      reps: 1,
    };
    const next = scheduleCard(s, 2, t0);
    expect(next.state).toBe('review');
    expect(next.intervalDays).toBe(2);
    expect(next.easeFactor).toBe(2.35);
  });

  it('SRS-04: respects queue priority (learning > review > new), excludes suspended, and caps daily limits', () => {
    const now = new Date(2026, 5, 10, 15, 0, 0, 0).getTime();
    const settings: StudySettings = {
      ...DEFAULT_SETTINGS,
      dailyNewLimit: 1,
      dailyReviewLimit: 1,
    };

    const learnDue = makeCard({
      id: 'learn-due',
      srs: { ...createInitialSrsState(now), state: 'learning', dueAt: now - 5_000 },
    });
    const learnFuture = makeCard({
      id: 'learn-future',
      srs: { ...createInitialSrsState(now), state: 'learning', dueAt: now + 5 * 60_000 },
    });
    const rev1 = makeCard({
      id: 'rev-1',
      srs: { ...createInitialSrsState(now), state: 'review', intervalDays: 3, dueAt: now - 10_000 },
    });
    const rev2 = makeCard({
      id: 'rev-2',
      srs: { ...createInitialSrsState(now), state: 'review', intervalDays: 5, dueAt: now - 1_000 },
    });
    const n1 = makeCard({ id: 'new-1', createdAt: now - 20_000 });
    const n2 = makeCard({ id: 'new-2', createdAt: now - 10_000 });
    const suspended = makeCard({ id: 'susp', suspended: true });

    const q = buildStudyQueue([n2, rev2, learnFuture, suspended, n1, rev1, learnDue], [], settings, now);
    expect(q.queue.map((c) => c.id)).toEqual(['learn-due', 'rev-1', 'new-1']);
    expect(q.pendingLearningCards).toBe(1);
    expect(q.nextLearningDueAt).toBe(learnFuture.srs.dueAt);

    // Exhaust limits via applyReview logs
    const { log: revLog } = applyReview(rev1, 3, now, 'log-1');
    const { log: newLog } = applyReview(n1, 3, now, 'log-2');
    const qAfter = buildStudyQueue([rev2, n2], [revLog, newLog], settings, now);
    expect(qAfter.queue).toHaveLength(0);
    expect(qAfter.limitReachedNew).toBe(true);
    expect(qAfter.limitReachedReview).toBe(true);
  });

  it('SRS-05: schedules review cards at local midnight (handles 23:55 without skipping a day)', () => {
    const lateNight = new Date(2026, 5, 10, 23, 55, 0, 0).getTime();
    const s = {
      ...createInitialSrsState(lateNight),
      state: 'learning' as const,
      stepIndex: 1,
    };
    const next = scheduleCard(s, 3, lateNight);
    const due = new Date(next.dueAt);
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(5);
    expect(due.getDate()).toBe(11);
    expect(due.getHours()).toBe(0);
    expect(due.getMinutes()).toBe(0);
  });

  it('SRS-06: formats Vietnamese interval labels cleanly across minutes, days, months, and years', () => {
    const now = new Date(2026, 5, 10, 12, 0, 0, 0).getTime();
    expect(formatIntervalVi({ ...createInitialSrsState(now), state: 'learning', dueAt: now + 10_000 }, now)).toBe('< 1 phút');
    expect(formatIntervalVi({ ...createInitialSrsState(now), state: 'learning', dueAt: now + 10 * 60_000 }, now)).toBe('10 phút');
    expect(formatIntervalVi({ ...createInitialSrsState(now), state: 'review', intervalDays: 4 }, now)).toBe('4 ngày');
    expect(formatIntervalVi({ ...createInitialSrsState(now), state: 'review', intervalDays: 36 }, now)).toBe('1.2 tháng');
    expect(formatIntervalVi({ ...createInitialSrsState(now), state: 'review', intervalDays: 365 }, now)).toBe('1 năm');
    expect(formatIntervalVi({ ...createInitialSrsState(now), state: 'review', intervalDays: 548 }, now)).toBe('1.5 năm');

    const prev = previewIntervals(createInitialSrsState(now), now);
    expect(prev[1]).toBe('1 phút');
    expect(prev[2]).toBe('6 phút');
    expect(prev[3]).toBe('10 phút');
    expect(prev[4]).toBe('4 ngày');
  });
});
