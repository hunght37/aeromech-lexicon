import { describe, expect, it } from 'vitest';
import {
  buildMcqOptions,
  buildMcqPool,
  MCQ_OPTION_COUNT,
  type McqPoolEntry,
} from '@/core/mcq';

function makeEntry(
  deckId: string,
  term: string,
  meaningVi: string,
  suspended: boolean = false,
): McqPoolEntry & { suspended: boolean } {
  return { deckId, term, meaningVi, suspended };
}

function makeSequenceRng(values: readonly number[]): () => number {
  let idx = 0;
  return () => {
    const val = values[idx % values.length] ?? 0;
    idx += 1;
    return val;
  };
}

describe('MCQ distractor selection helpers', () => {
  it('MCQ-01: prefers distractors from the same deck when >= 3 valid candidates exist', () => {
    const target = { deckId: 'deck-a', term: 'lift force', meaningVi: 'lực nâng' };
    const pool = [
      makeEntry('deck-a', 'lift force', 'lực nâng'),
      makeEntry('deck-a', 'drag force', 'lực cản'),
      makeEntry('deck-a', 'thrust', 'lực đẩy'),
      makeEntry('deck-a', 'stall', 'thất tốc'),
      makeEntry('deck-a', 'camber', 'độ cong cánh'),
      makeEntry('deck-b', 'yaw', 'góc lệch hướng'),
      makeEntry('deck-b', 'pitch', 'góc chúc ngóc'),
    ];

    const options = buildMcqOptions(target, pool, 'en_vi', makeSequenceRng([0.2, 0.7, 0.4, 0.1]));
    expect(options).toHaveLength(MCQ_OPTION_COUNT);
    expect(options.filter((o) => o.isCorrect)).toHaveLength(1);
    expect(options.find((o) => o.isCorrect)?.label).toBe('lực nâng');
    expect(options.map((o) => o.id)).toEqual(['opt-0', 'opt-1', 'opt-2', 'opt-3']);

    const sameDeckLabels = new Set(['lực nâng', 'lực cản', 'lực đẩy', 'thất tốc', 'độ cong cánh']);
    for (const opt of options) {
      expect(sameDeckLabels.has(opt.label)).toBe(true);
    }
  });

  it('MCQ-02: falls back to other decks when the same deck has fewer than 3 distractors', () => {
    const target = { deckId: 'deck-a', term: 'lift force', meaningVi: 'lực nâng' };
    const pool = [
      makeEntry('deck-a', 'lift force', 'lực nâng'),
      makeEntry('deck-a', 'drag force', 'lực cản'),
      makeEntry('deck-b', 'thrust', 'lực đẩy'),
      makeEntry('deck-b', 'stall', 'thất tốc'),
      makeEntry('deck-c', 'yaw', 'góc lệch hướng'),
    ];

    const options = buildMcqOptions(target, pool, 'en_vi', makeSequenceRng([0.1, 0.5, 0.9, 0.3]));
    expect(options).toHaveLength(MCQ_OPTION_COUNT);
    const labels = new Set(options.map((o) => o.label));
    expect(labels.has('lực nâng')).toBe(true);
    expect(labels.has('lực cản')).toBe(true);
    expect(labels.size).toBe(4);

    // Reverse direction (vi_en)
    const revOptions = buildMcqOptions(target, pool, 'vi_en', makeSequenceRng([0.2, 0.8, 0.4]));
    expect(revOptions).toHaveLength(MCQ_OPTION_COUNT);
    const revLabels = new Set(revOptions.map((o) => o.label));
    expect(revLabels.has('lift force')).toBe(true);
    expect(revLabels.has('drag force')).toBe(true);
    expect(revLabels.size).toBe(4);
  });

  it('MCQ-03: handles small pools (< 4 distinct options) and empty pools gracefully', () => {
    const target = { deckId: 'deck-a', term: 'lift force', meaningVi: 'lực nâng' };

    const empty = buildMcqOptions(target, [], 'en_vi');
    expect(empty).toEqual([{ id: 'opt-0', label: 'lực nâng', isCorrect: true }]);

    const two = buildMcqOptions(
      target,
      [makeEntry('deck-a', 'drag force', 'lực cản')],
      'en_vi',
      makeSequenceRng([0.3]),
    );
    expect(two).toHaveLength(2);
    expect(two.filter((o) => o.isCorrect)).toHaveLength(1);
    expect(two.map((o) => o.id)).toEqual(['opt-0', 'opt-1']);

    const three = buildMcqOptions(
      target,
      [
        makeEntry('deck-a', 'drag force', 'lực cản'),
        makeEntry('deck-b', 'thrust', 'lực đẩy'),
      ],
      'vi_en',
      makeSequenceRng([0.6, 0.1]),
    );
    expect(three).toHaveLength(3);
    expect(three.filter((o) => o.isCorrect)).toHaveLength(1);
    expect(three.map((o) => o.id)).toEqual(['opt-0', 'opt-1', 'opt-2']);
  });

  it('MCQ-04: excludes sibling variants, same-meaning synonyms, and duplicate distractor labels', () => {
    const target = { deckId: 'deck-a', term: 'lift force', meaningVi: 'lực nâng' };
    const pool = [
      // Sibling variants of target
      makeEntry('deck-a', 'lift force', 'lực nâng'),
      makeEntry('deck-a', 'LIFT  FORCE', 'khái niệm lực nâng khác'),
      // Different term sharing identical Vietnamese meaning as target
      makeEntry('deck-a', 'aerodynamic lift', 'lực nâng'),
      // Two distinct EN terms sharing the same VI meaning -> only one may appear
      makeEntry('deck-a', 'drag', 'lực cản'),
      makeEntry('deck-a', 'drag force', 'lực cản'),
      // Duplicate appearing in other deck first, then same deck -> same deck must win
      makeEntry('deck-b', 'push', 'lực đẩy'),
      makeEntry('deck-a', 'thrust', 'lực đẩy'),
      makeEntry('deck-b', 'stall', 'thất tốc'),
      makeEntry('deck-b', 'yaw', 'góc lệch hướng'),
    ];

    const enVi = buildMcqOptions(target, pool, 'en_vi', makeSequenceRng([0.1, 0.2, 0.3, 0.4]));
    expect(enVi).toHaveLength(4);
    const enViLabels = enVi.map((o) => o.label);
    expect(new Set(enViLabels).size).toBe(4);
    expect(enViLabels).not.toContain('khái niệm lực nâng khác');
    expect(enViLabels.filter((l) => l === 'lực cản')).toHaveLength(1);
    expect(enViLabels.filter((l) => l === 'lực đẩy')).toHaveLength(1);
    expect(enViLabels).toContain('lực nâng');

    // In vi_en, labels are English terms: duplicate 'DRAG'/'drag' collapses, same-deck 'thrust' wins over other-deck
    const viEn = buildMcqOptions(
      target,
      [
        makeEntry('deck-a', 'lift force', 'lực nâng'),
        makeEntry('deck-a', 'LIFT  FORCE', 'khái niệm lực nâng khác'),
        makeEntry('deck-a', 'aerodynamic lift', 'lực nâng'),
        makeEntry('deck-b', 'drag', 'lực cản'),
        makeEntry('deck-a', 'DRAG', 'lực cản'),
        makeEntry('deck-a', 'thrust', 'lực đẩy'),
        makeEntry('deck-b', 'stall', 'thất tốc'),
      ],
      'vi_en',
      makeSequenceRng([0.2, 0.3, 0.4, 0.5]),
    );
    expect(viEn).toHaveLength(4);
    const viEnLabels = viEn.map((o) => o.label);
    expect(new Set(viEnLabels.map((l) => l.toLowerCase())).size).toBe(4);
    expect(viEnLabels).toContain('lift force');
    expect(viEnLabels).not.toContain('LIFT  FORCE');
    expect(viEnLabels).not.toContain('aerodynamic lift');
    expect(viEnLabels).toContain('DRAG');
    expect(viEnLabels).not.toContain('drag');
    expect(viEnLabels).toContain('thrust');
    expect(viEnLabels).toContain('stall');
  });

  it('MCQ-05: normalizes NFC/NFD Vietnamese diacritics, casing, and extra whitespace', () => {
    const target = {
      deckId: 'deck-a',
      term: 'cánh tà'.normalize('NFD'),
      meaningVi: '  lực   nâng  '.normalize('NFD'),
    };
    const pool = [
      makeEntry('deck-a', 'cánh tà'.normalize('NFC'), 'khác hoàn toàn'),
      makeEntry('deck-a', 'other term', 'LỰC NÂNG'.normalize('NFC')),
      makeEntry('deck-a', 'drag', '  lực cản  '.normalize('NFD')),
      makeEntry('deck-a', 'DRAG', 'lực cản'.normalize('NFC')),
    ];

    const opts = buildMcqOptions(target, pool, 'en_vi', makeSequenceRng([0.4]));
    expect(opts).toHaveLength(2);
    const correct = opts.find((o) => o.isCorrect);
    const distractor = opts.find((o) => !o.isCorrect);
    expect(correct?.label).toBe('lực   nâng'.normalize('NFC'));
    expect(distractor?.label).toBe('lực cản'.normalize('NFC'));
  });

  it('MCQ-06: shuffles deterministically, clamps invalid RNG outputs, and assigns opaque IDs post-shuffle', () => {
    const target = { deckId: 'deck-a', term: 'lift', meaningVi: 'lực nâng' };
    const pool = [
      makeEntry('deck-a', 'drag', 'lực cản'),
      makeEntry('deck-a', 'thrust', 'lực đẩy'),
      makeEntry('deck-a', 'weight', 'trọng lượng'),
    ];

    const runA = buildMcqOptions(target, pool, 'en_vi', makeSequenceRng([0.7, 0.2, 0.9, 0.1, 0.4, 0.6]));
    const runB = buildMcqOptions(target, pool, 'en_vi', makeSequenceRng([0.7, 0.2, 0.9, 0.1, 0.4, 0.6]));
    expect(runA).toEqual(runB);
    expect(runA.map((o) => o.id)).toEqual(['opt-0', 'opt-1', 'opt-2', 'opt-3']);

    // Move correct option via different RNG sequence and verify IDs remain sequential opt-0..opt-3
    const runC = buildMcqOptions(target, pool, 'en_vi', makeSequenceRng([0.0, 0.0, 0.0, 0.0, 0.0, 0.0]));
    expect(runC.map((o) => o.id)).toEqual(['opt-0', 'opt-1', 'opt-2', 'opt-3']);
    expect(runC.findIndex((o) => o.isCorrect)).not.toBe(0);

    // Pathological RNG values must never throw or produce undefined labels
    for (const badVal of [Number.NaN, -0.5, 1, 1.5, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const opts = buildMcqOptions(target, pool, 'en_vi', () => badVal);
      expect(opts).toHaveLength(4);
      expect(opts.filter((o) => o.isCorrect)).toHaveLength(1);
      expect(opts.every((o) => typeof o.label === 'string' && o.label.length > 0)).toBe(true);
    }

    // Prototype pollution strings in pool must work safely via Map/Set
    const protoOpts = buildMcqOptions(
      { deckId: 'deck-a', term: '__proto__', meaningVi: 'constructor' },
      [
        makeEntry('deck-a', 'prototype', 'toString'),
        makeEntry('deck-a', 'hasOwnProperty', 'valueOf'),
        makeEntry('deck-a', 'drag', 'lực cản'),
      ],
      'en_vi',
      makeSequenceRng([0.2, 0.4, 0.6]),
    );
    expect(protoOpts).toHaveLength(4);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('MCQ-07: buildMcqPool filters suspended/blank entries, deduplicates, and prioritizes preferredDeckId before capping', () => {
    const cards = [
      makeEntry('deck-other', 'other-1', 'khác 1'),
      makeEntry('deck-other', 'other-2', 'khác 2'),
      makeEntry('deck-pref', 'suspended-term', 'bị ẩn', true),
      makeEntry('deck-pref', '   ', 'thiếu từ'),
      makeEntry('deck-pref', 'missing-meaning', '   '),
      makeEntry('deck-pref', 'lift force', 'lực nâng'),
      makeEntry('deck-pref', 'LIFT  FORCE', 'lực nâng'), // duplicate normalized
      makeEntry('deck-pref', 'drag force', 'lực cản'),
      makeEntry('deck-pref', 'thrust', 'lực đẩy'),
      makeEntry('deck-other', 'lift force', 'lực nâng'), // distinct deckId kept
    ];

    const capped = buildMcqPool(cards, 'deck-pref', 4);
    expect(capped).toHaveLength(4);
    // All 3 valid preferred-deck entries appear before any other-deck entry
    expect(capped.slice(0, 3).map((e) => e.term)).toEqual([
      'lift force',
      'drag force',
      'thrust',
    ]);
    expect(capped[3]).toEqual({ deckId: 'deck-other', term: 'other-1', meaningVi: 'khác 1' });

    const uncapped = buildMcqPool(cards, 'deck-pref');
    expect(uncapped).toHaveLength(6);
    expect(uncapped.some((e) => e.term === 'suspended-term')).toBe(false);
    expect(uncapped.filter((e) => e.term === 'lift force')).toHaveLength(2);
    // Returned entries contain only deckId, term, meaningVi (no suspended/SRS leakage)
    expect(Object.keys(uncapped[0]!).sort()).toEqual(['deckId', 'meaningVi', 'term']);

    expect(buildMcqPool(cards, 'deck-pref', 0)).toEqual([]);

    // ReadonlySet<string> prioritizes multiple preferred decks before other decks when capped
    const setCapped = buildMcqPool(
      [
        makeEntry('deck-other', 'other-a', 'khác A'),
        makeEntry('deck-q1', 'q1-term', 'nghĩa Q1'),
        makeEntry('deck-other', 'other-b', 'khác B'),
        makeEntry('deck-q2', 'q2-term', 'nghĩa Q2'),
      ],
      new Set(['deck-q1', 'deck-q2']),
      3,
    );
    expect(setCapped.map((e) => e.term)).toEqual(['q1-term', 'q2-term', 'other-a']);
  });
});
