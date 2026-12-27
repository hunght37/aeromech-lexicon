import { normalizeForCompare } from './text';
import type { Card } from './types';

export type McqDirection = 'en_vi' | 'vi_en';

export interface McqPoolEntry {
  deckId: string;
  term: string;
  meaningVi: string;
}

export interface McqOption {
  id: string;
  label: string;
  isCorrect: boolean;
}

export const MCQ_OPTION_COUNT = 4;
export const MAX_MCQ_POOL_ENTRIES = 5_000;

function safeRandom(rng: () => number): number {
  const raw = rng();
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (raw >= 1) return 1 - Number.EPSILON;
  return raw;
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(safeRandom(rng) * (i + 1));
    if (j === i) continue;
    const temp = items[i];
    const swap = items[j];
    if (temp !== undefined && swap !== undefined) {
      items[i] = swap;
      items[j] = temp;
    }
  }
  return items;
}

export function buildMcqPool(
  cards: readonly Pick<Card, 'deckId' | 'term' | 'meaningVi' | 'suspended'>[],
  preferredDeckIds?: string | ReadonlySet<string>,
  maxEntries: number = MAX_MCQ_POOL_ENTRIES,
): McqPoolEntry[] {
  const limit = Number.isFinite(maxEntries) ? Math.max(0, Math.floor(maxEntries)) : MAX_MCQ_POOL_ENTRIES;
  if (limit === 0) return [];

  const preferredSet: ReadonlySet<string> | null =
    typeof preferredDeckIds === 'string'
      ? new Set<string>([preferredDeckIds])
      : preferredDeckIds && preferredDeckIds.size > 0
        ? preferredDeckIds
        : null;

  const deduped = new Map<string, McqPoolEntry>();
  const addCard = (card: Pick<Card, 'deckId' | 'term' | 'meaningVi' | 'suspended'>): void => {
    if (deduped.size >= limit || card.suspended) return;
    const normTerm = normalizeForCompare(card.term);
    const normMeaningVi = normalizeForCompare(card.meaningVi);
    if (!normTerm || !normMeaningVi) return;
    const key = `${card.deckId}\u001f${normTerm}\u001f${normMeaningVi}`;
    if (deduped.has(key)) return;
    deduped.set(key, {
      deckId: card.deckId,
      term: card.term.normalize('NFC').trim(),
      meaningVi: card.meaningVi.normalize('NFC').trim(),
    });
  };

  if (preferredSet !== null) {
    for (const card of cards) {
      if (preferredSet.has(card.deckId)) {
        addCard(card);
        if (deduped.size >= limit) return [...deduped.values()];
      }
    }
    for (const card of cards) {
      if (!preferredSet.has(card.deckId)) {
        addCard(card);
        if (deduped.size >= limit) break;
      }
    }
  } else {
    for (const card of cards) {
      addCard(card);
      if (deduped.size >= limit) break;
    }
  }

  return [...deduped.values()];
}

export function buildMcqOptions(
  target: Pick<Card, 'deckId' | 'term' | 'meaningVi'>,
  pool: readonly McqPoolEntry[],
  direction: McqDirection,
  rng: () => number = Math.random,
  totalChoices: number = MCQ_OPTION_COUNT,
): McqOption[] {
  const targetNormTerm = normalizeForCompare(target.term);
  const targetNormMeaning = normalizeForCompare(target.meaningVi);
  const correctLabel = (direction === 'en_vi' ? target.meaningVi : target.term)
    .normalize('NFC')
    .trim();
  const usedNormLabels = new Set<string>([normalizeForCompare(correctLabel)]);

  const sameDeckMap = new Map<string, string>();
  const otherDeckMap = new Map<string, string>();

  for (const entry of pool) {
    const candNormTerm = normalizeForCompare(entry.term);
    const candNormMeaning = normalizeForCompare(entry.meaningVi);
    if (!candNormTerm || !candNormMeaning) continue;
    if (candNormTerm === targetNormTerm || candNormMeaning === targetNormMeaning) continue;

    const candLabel = (direction === 'en_vi' ? entry.meaningVi : entry.term)
      .normalize('NFC')
      .trim();
    const candNormLabel = normalizeForCompare(candLabel);
    if (!candNormLabel || usedNormLabels.has(candNormLabel)) continue;

    if (entry.deckId === target.deckId) {
      if (!sameDeckMap.has(candNormLabel)) {
        sameDeckMap.set(candNormLabel, candLabel);
      }
      otherDeckMap.delete(candNormLabel);
    } else if (!sameDeckMap.has(candNormLabel) && !otherDeckMap.has(candNormLabel)) {
      otherDeckMap.set(candNormLabel, candLabel);
    }
  }

  const needed = Math.max(
    0,
    Math.floor(Number.isFinite(totalChoices) ? totalChoices : MCQ_OPTION_COUNT) - 1,
  );
  const sameCandidates = shuffleInPlace([...sameDeckMap.values()], rng);
  const picked: string[] = sameCandidates.slice(0, needed);

  if (picked.length < needed) {
    const otherCandidates = shuffleInPlace([...otherDeckMap.values()], rng);
    picked.push(...otherCandidates.slice(0, needed - picked.length));
  }

  const raw: Array<{ label: string; isCorrect: boolean }> = [
    { label: correctLabel, isCorrect: true },
    ...picked.map((label) => ({ label, isCorrect: false })),
  ];
  shuffleInPlace(raw, rng);

  return raw.map((item, idx) => ({
    id: `opt-${idx}`,
    label: item.label,
    isCorrect: item.isCorrect,
  }));
}
