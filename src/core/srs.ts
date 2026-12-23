import { computeDailyProgress, getLocalDateKey } from './stats';
import type {
  Card,
  Rating,
  ReviewLog,
  SrsState,
  StudyQueueResult,
  StudySettings,
} from './types';
import { LEECH_THRESHOLD } from './types';

export const MIN_EASE_FACTOR = 1.3;
export const DEFAULT_EASE_FACTOR = 2.5;
export const LEARNING_STEPS_MINUTES: readonly number[] = [1, 10];
export const RELEARNING_STEPS_MINUTES: readonly number[] = [10];
export const HARD_NEW_MINUTES = 6;
export const HARD_LEARN_FINAL_MINUTES = 15;
export const HARD_RELEARN_MINUTES = 15;
export const GRADUATING_INTERVAL_DAYS = 1;
export const EASY_INTERVAL_DAYS = 4;
export const MAX_INTERVAL_DAYS = 3650;
export { LEECH_THRESHOLD };

const MS_PER_MINUTE = 60_000;

export function createInitialSrsState(now: number): SrsState {
  return {
    state: 'new',
    easeFactor: DEFAULT_EASE_FACTOR,
    intervalDays: 0,
    reps: 0,
    lapses: 0,
    stepIndex: 0,
    dueAt: now,
    lastReviewedAt: null,
  };
}

export function clampEaseFactor(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_EASE_FACTOR;
  const clamped = Math.max(MIN_EASE_FACTOR, value);
  return Math.round(clamped * 10_000) / 10_000;
}

export function clampIntervalDays(value: number, min: number = 0): number {
  if (!Number.isFinite(value)) return Math.max(0, Math.round(min));
  const rounded = Math.round(value);
  return Math.max(min, Math.min(MAX_INTERVAL_DAYS, rounded));
}

export function addLocalDaysStartMs(now: number, days: number): number {
  const safeDays = clampIntervalDays(days, 0);
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + safeDays, 0, 0, 0, 0).getTime();
}

export function isLeech(srs: SrsState): boolean {
  return srs.lapses >= LEECH_THRESHOLD;
}

export function scheduleCard(srs: SrsState, rating: Rating, now: number): SrsState {
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const ease = clampEaseFactor(srs.easeFactor);
  const reps = Number.isFinite(srs.reps) && srs.reps >= 0 ? Math.floor(srs.reps) : 0;
  const lapses = Number.isFinite(srs.lapses) && srs.lapses >= 0 ? Math.floor(srs.lapses) : 0;
  const stepIndex =
    Number.isFinite(srs.stepIndex) && srs.stepIndex >= 0 ? Math.floor(srs.stepIndex) : 0;
  const storedInterval = clampIntervalDays(srs.intervalDays, 0);

  if (srs.state === 'new' || srs.state === 'learning') {
    const isFinalStep = srs.state === 'learning' && stepIndex >= LEARNING_STEPS_MINUTES.length - 1;
    if (rating === 1) {
      return {
        state: 'learning',
        easeFactor: ease,
        intervalDays: 0,
        reps,
        lapses,
        stepIndex: 0,
        dueAt: safeNow + (LEARNING_STEPS_MINUTES[0] ?? 1) * MS_PER_MINUTE,
        lastReviewedAt: safeNow,
      };
    }
    if (rating === 2) {
      const minutes = isFinalStep ? HARD_LEARN_FINAL_MINUTES : HARD_NEW_MINUTES;
      return {
        state: 'learning',
        easeFactor: ease,
        intervalDays: 0,
        reps,
        lapses,
        stepIndex: isFinalStep ? LEARNING_STEPS_MINUTES.length - 1 : 0,
        dueAt: safeNow + minutes * MS_PER_MINUTE,
        lastReviewedAt: safeNow,
      };
    }
    if (rating === 3) {
      if (!isFinalStep) {
        const nextStep = LEARNING_STEPS_MINUTES[1] ?? 10;
        return {
          state: 'learning',
          easeFactor: ease,
          intervalDays: 0,
          reps,
          lapses,
          stepIndex: 1,
          dueAt: safeNow + nextStep * MS_PER_MINUTE,
          lastReviewedAt: safeNow,
        };
      }
      return {
        state: 'review',
        easeFactor: ease,
        intervalDays: GRADUATING_INTERVAL_DAYS,
        reps: reps + 1,
        lapses,
        stepIndex: 0,
        dueAt: addLocalDaysStartMs(safeNow, GRADUATING_INTERVAL_DAYS),
        lastReviewedAt: safeNow,
      };
    }
    // rating === 4 (Easy)
    return {
      state: 'review',
      easeFactor: clampEaseFactor(ease + 0.15),
      intervalDays: EASY_INTERVAL_DAYS,
      reps: reps + 1,
      lapses,
      stepIndex: 0,
      dueAt: addLocalDaysStartMs(safeNow, EASY_INTERVAL_DAYS),
      lastReviewedAt: safeNow,
    };
  }

  if (srs.state === 'relearning') {
    const resumeInterval = clampIntervalDays(storedInterval, 1);
    if (rating === 1) {
      return {
        state: 'relearning',
        easeFactor: ease,
        intervalDays: resumeInterval,
        reps,
        lapses,
        stepIndex: 0,
        dueAt: safeNow + (RELEARNING_STEPS_MINUTES[0] ?? 10) * MS_PER_MINUTE,
        lastReviewedAt: safeNow,
      };
    }
    if (rating === 2) {
      return {
        state: 'relearning',
        easeFactor: ease,
        intervalDays: resumeInterval,
        reps,
        lapses,
        stepIndex: 0,
        dueAt: safeNow + HARD_RELEARN_MINUTES * MS_PER_MINUTE,
        lastReviewedAt: safeNow,
      };
    }
    if (rating === 3) {
      return {
        state: 'review',
        easeFactor: ease,
        intervalDays: resumeInterval,
        reps: 1,
        lapses,
        stepIndex: 0,
        dueAt: addLocalDaysStartMs(safeNow, resumeInterval),
        lastReviewedAt: safeNow,
      };
    }
    const easyInterval = clampIntervalDays(Math.max(2, resumeInterval + 1), 2);
    return {
      state: 'review',
      easeFactor: clampEaseFactor(ease + 0.15),
      intervalDays: easyInterval,
      reps: 1,
      lapses,
      stepIndex: 0,
      dueAt: addLocalDaysStartMs(safeNow, easyInterval),
      lastReviewedAt: safeNow,
    };
  }

  // state === 'review'
  const base = Math.max(1, storedInterval);
  const hardInterval = clampIntervalDays(Math.max(base + 1, Math.round(base * 1.2)), 1);
  const goodInterval = clampIntervalDays(Math.max(base + 1, Math.round(base * ease)), 1);
  const easyInterval = clampIntervalDays(
    Math.max(goodInterval + 1, Math.round(base * ease * 1.3)),
    2,
  );

  if (rating === 1) {
    const lapseInterval = clampIntervalDays(Math.max(1, Math.round(base * 0.25)), 1);
    return {
      state: 'relearning',
      easeFactor: clampEaseFactor(ease - 0.2),
      intervalDays: lapseInterval,
      reps: 0,
      lapses: lapses + 1,
      stepIndex: 0,
      dueAt: safeNow + (RELEARNING_STEPS_MINUTES[0] ?? 10) * MS_PER_MINUTE,
      lastReviewedAt: safeNow,
    };
  }
  if (rating === 2) {
    return {
      state: 'review',
      easeFactor: clampEaseFactor(ease - 0.15),
      intervalDays: hardInterval,
      reps: reps + 1,
      lapses,
      stepIndex: 0,
      dueAt: addLocalDaysStartMs(safeNow, hardInterval),
      lastReviewedAt: safeNow,
    };
  }
  if (rating === 3) {
    return {
      state: 'review',
      easeFactor: ease,
      intervalDays: goodInterval,
      reps: reps + 1,
      lapses,
      stepIndex: 0,
      dueAt: addLocalDaysStartMs(safeNow, goodInterval),
      lastReviewedAt: safeNow,
    };
  }
  return {
    state: 'review',
    easeFactor: clampEaseFactor(ease + 0.15),
    intervalDays: easyInterval,
    reps: reps + 1,
    lapses,
    stepIndex: 0,
    dueAt: addLocalDaysStartMs(safeNow, easyInterval),
    lastReviewedAt: safeNow,
  };
}

export function applyReview(
  card: Card,
  rating: Rating,
  now: number,
  logId: string,
): { updatedCard: Card; log: ReviewLog } {
  const nextSrs = scheduleCard(card.srs, rating, now);
  const updatedCard: Card = {
    ...card,
    srs: nextSrs,
    updatedAt: now,
  };
  const log: ReviewLog = {
    id: logId,
    cardId: card.id,
    deckId: card.deckId,
    rating,
    reviewedAt: now,
    dayKey: getLocalDateKey(now),
    prevState: card.srs.state,
    prevSnapshot: {
      state: card.srs.state,
      easeFactor: card.srs.easeFactor,
      intervalDays: card.srs.intervalDays,
      reps: card.srs.reps,
      lapses: card.srs.lapses,
      stepIndex: card.srs.stepIndex,
      dueAt: card.srs.dueAt,
      lastReviewedAt: card.srs.lastReviewedAt,
      updatedAt: card.updatedAt,
    },
    newState: nextSrs.state,
    newIntervalDays: nextSrs.intervalDays,
  };
  return { updatedCard, log };
}

export function previewIntervals(srs: SrsState, now: number): Record<Rating, string> {
  return {
    1: formatIntervalVi(scheduleCard(srs, 1, now), now),
    2: formatIntervalVi(scheduleCard(srs, 2, now), now),
    3: formatIntervalVi(scheduleCard(srs, 3, now), now),
    4: formatIntervalVi(scheduleCard(srs, 4, now), now),
  };
}

function formatTrimmedDecimal(value: number): string {
  const fixed = value.toFixed(1);
  return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
}

export function formatIntervalVi(srs: SrsState, now: number): string {
  if (srs.state === 'review') {
    const days = clampIntervalDays(srs.intervalDays, 1);
    if (days >= 365) {
      return `${formatTrimmedDecimal(days / 365)} năm`;
    }
    if (days >= 30) {
      return `${formatTrimmedDecimal(days / 30)} tháng`;
    }
    return `${days} ngày`;
  }

  const diffMs = srs.dueAt - now;
  const minutes = Math.round(diffMs / MS_PER_MINUTE);
  if (minutes < 1) {
    return '< 1 phút';
  }
  if (minutes < 60) {
    return `${minutes} phút`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} giờ`;
  }
  const days = Math.max(1, Math.round(hours / 24));
  return `${days} ngày`;
}

export function buildStudyQueue(
  cards: readonly Card[],
  logs: readonly ReviewLog[],
  settings: StudySettings,
  now: number,
  deckId?: string,
  options?: { includeFutureLearning?: boolean },
): StudyQueueResult {
  const daily = computeDailyProgress(logs, settings, now);
  const scoped = cards.filter((card) => {
    if (card.suspended) return false;
    if (deckId && card.deckId !== deckId) return false;
    return true;
  });

  const dueLearning: Card[] = [];
  const futureLearning: Card[] = [];
  const dueReviews: Card[] = [];
  const newCards: Card[] = [];

  for (const card of scoped) {
    if (card.srs.state === 'learning' || card.srs.state === 'relearning') {
      if (card.srs.dueAt <= now) {
        dueLearning.push(card);
      } else {
        futureLearning.push(card);
      }
    } else if (card.srs.state === 'review') {
      if (card.srs.dueAt <= now) {
        dueReviews.push(card);
      }
    } else {
      newCards.push(card);
    }
  }

  dueLearning.sort((a, b) => a.srs.dueAt - b.srs.dueAt || a.createdAt - b.createdAt);
  futureLearning.sort((a, b) => a.srs.dueAt - b.srs.dueAt || a.createdAt - b.createdAt);
  dueReviews.sort((a, b) => a.srs.dueAt - b.srs.dueAt || a.createdAt - b.createdAt);
  newCards.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  const cappedReviews = dueReviews.slice(0, daily.remainingReviews);
  const cappedNew = newCards.slice(0, daily.remainingNew);
  const activeLearning = options?.includeFutureLearning
    ? [...dueLearning, ...futureLearning]
    : dueLearning;

  const queue = [...activeLearning, ...cappedReviews, ...cappedNew];
  const nextLearningDueAt =
    futureLearning.length > 0 ? (futureLearning[0]?.srs.dueAt ?? null) : null;

  return {
    queue,
    learningDueCount: activeLearning.length,
    reviewDueCount: cappedReviews.length,
    newAvailableCount: cappedNew.length,
    pendingLearningCards: options?.includeFutureLearning ? 0 : futureLearning.length,
    nextLearningDueAt: options?.includeFutureLearning ? null : nextLearningDueAt,
    limitReachedNew: newCards.length > 0 && daily.remainingNew === 0,
    limitReachedReview: dueReviews.length > 0 && daily.remainingReviews === 0,
    daily,
  };
}
