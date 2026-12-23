import type {
  Card,
  DailyProgress,
  DeckStats,
  HeatmapDay,
  ReviewLog,
  StudySettings,
} from './types';
import { LEECH_THRESHOLD } from './types';

export const MASTERED_INTERVAL_DAYS = 21;

export function getLocalDateKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLocalStartOfDay(year: number, month: number, day: number): Date {
  return new Date(year, month, day, 0, 0, 0, 0);
}

export function computeDailyProgress(
  logs: readonly ReviewLog[],
  settings: StudySettings,
  now: number,
): DailyProgress {
  const dayKey = getLocalDateKey(now);
  let newStudied = 0;
  let reviewsStudied = 0;
  let totalStudied = 0;

  for (const log of logs) {
    if (log.dayKey !== dayKey) continue;
    totalStudied += 1;
    if (log.prevState === 'new') {
      newStudied += 1;
    } else if (log.prevState === 'review') {
      reviewsStudied += 1;
    }
  }

  return {
    dayKey,
    newStudied,
    reviewsStudied,
    totalStudied,
    newLimit: settings.dailyNewLimit,
    reviewLimit: settings.dailyReviewLimit,
    remainingNew: Math.max(0, settings.dailyNewLimit - newStudied),
    remainingReviews: Math.max(0, settings.dailyReviewLimit - reviewsStudied),
  };
}

export function computeStreak(logs: readonly ReviewLog[], now: number): number {
  const activeDays = new Set<string>();
  for (const log of logs) {
    if (log.dayKey) activeDays.add(log.dayKey);
  }
  if (activeDays.size === 0) return 0;

  const todayDate = new Date(now);
  let cursor = getLocalStartOfDay(
    todayDate.getFullYear(),
    todayDate.getMonth(),
    todayDate.getDate(),
  );

  // Preserve yesterday's streak if learner has not completed their first review today yet.
  if (!activeDays.has(getLocalDateKey(cursor.getTime()))) {
    cursor = getLocalStartOfDay(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
    if (!activeDays.has(getLocalDateKey(cursor.getTime()))) {
      return 0;
    }
  }

  let streak = 0;
  while (activeDays.has(getLocalDateKey(cursor.getTime()))) {
    streak += 1;
    cursor = getLocalStartOfDay(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
  }
  return streak;
}

export function computeDeckStats(
  cards: readonly Card[],
  deckId: string,
  now: number,
): DeckStats {
  let total = 0;
  let learningDue = 0;
  let reviewDue = 0;
  let newCount = 0;
  let mastered = 0;
  let suspended = 0;
  let leechCount = 0;

  for (const card of cards) {
    if (card.deckId !== deckId) continue;
    total += 1;
    if (card.srs.lapses >= LEECH_THRESHOLD) {
      leechCount += 1;
    }
    if (card.suspended) {
      suspended += 1;
      continue;
    }
    if (card.srs.state === 'new') {
      newCount += 1;
    } else if (card.srs.state === 'learning' || card.srs.state === 'relearning') {
      if (card.srs.dueAt <= now) {
        learningDue += 1;
      }
    } else if (card.srs.state === 'review') {
      if (card.srs.dueAt <= now) {
        reviewDue += 1;
      }
      if (card.srs.intervalDays >= MASTERED_INTERVAL_DAYS) {
        mastered += 1;
      }
    }
  }

  return {
    total,
    dueNow: learningDue + reviewDue + newCount,
    learningDue,
    reviewDue,
    newCount,
    mastered,
    suspended,
    leechCount,
  };
}

function getHeatLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count <= 5) return 1;
  if (count <= 15) return 2;
  if (count <= 30) return 3;
  return 4;
}

export function buildHeatmapSeries(
  logs: readonly ReviewLog[],
  now: number,
  weeks: number = 12,
): HeatmapDay[] {
  const safeWeeks = Math.max(1, Math.min(52, Math.floor(weeks)));
  const counts = new Map<string, number>();
  for (const log of logs) {
    if (!log.dayKey) continue;
    counts.set(log.dayKey, (counts.get(log.dayKey) ?? 0) + 1);
  }

  const today = new Date(now);
  const todayStart = getLocalStartOfDay(today.getFullYear(), today.getMonth(), today.getDate());
  const todayKey = getLocalDateKey(todayStart.getTime());

  // Monday = 0, ..., Sunday = 6
  const mondayOffset = (todayStart.getDay() + 6) % 7;
  const endSunday = getLocalStartOfDay(
    todayStart.getFullYear(),
    todayStart.getMonth(),
    todayStart.getDate() + (6 - mondayOffset),
  );

  const totalDays = safeWeeks * 7;
  const result: HeatmapDay[] = [];

  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const cellDate = getLocalStartOfDay(
      endSunday.getFullYear(),
      endSunday.getMonth(),
      endSunday.getDate() - i,
    );
    const key = getLocalDateKey(cellDate.getTime());
    const count = counts.get(key) ?? 0;
    result.push({
      dayKey: key,
      count,
      level: getHeatLevel(count),
      isToday: key === todayKey,
      isFuture: cellDate.getTime() > todayStart.getTime(),
    });
  }

  return result;
}
