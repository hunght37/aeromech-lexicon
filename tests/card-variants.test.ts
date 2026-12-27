import { describe, expect, it } from 'vitest';
import {
  formatCardCreateToastMessage,
  getSiblingCardTypes,
  planMissingSiblingCardTypes,
} from '@/core/card-variants';
import { createInitialSrsState } from '@/core/srs';
import type { Card, CardType } from '@/core/types';

function makeCard(id: string, cardType: CardType, term: string = 'lift force'): Card {
  const now = 1_700_000_000_000;
  return {
    id,
    deckId: 'deck-1',
    cardType,
    term,
    ipa: '',
    pos: '',
    meaningVi: 'lực nâng',
    collocations: '',
    synonyms: '',
    antonyms: '',
    tags: [],
    suspended: false,
    srs: createInitialSrsState(now),
    createdAt: now,
    updatedAt: now,
  };
}

describe('card variants helpers', () => {
  it('VAR-01: returns sibling card types in canonical CARD_TYPE_ORDER', () => {
    expect(getSiblingCardTypes('basic')).toEqual(['reverse', 'typed']);
    expect(getSiblingCardTypes('reverse')).toEqual(['basic', 'typed']);
    expect(getSiblingCardTypes('typed')).toEqual(['basic', 'reverse']);
  });

  it('VAR-02: plans missing sibling types across Cases A, B, B prime, C, D and duplicates', () => {
    // Case A: nothing exists
    expect(planMissingSiblingCardTypes('basic', [])).toEqual({
      typesToCreate: ['reverse', 'typed'],
      skippedTypes: [],
    });

    // Case B: one sibling exists
    expect(planMissingSiblingCardTypes('basic', ['reverse'])).toEqual({
      typesToCreate: ['typed'],
      skippedTypes: ['reverse'],
    });
    expect(planMissingSiblingCardTypes('typed', ['basic'])).toEqual({
      typesToCreate: ['reverse'],
      skippedTypes: ['basic'],
    });

    // Case B': only primary type exists
    expect(planMissingSiblingCardTypes('basic', ['basic'])).toEqual({
      typesToCreate: ['reverse', 'typed'],
      skippedTypes: [],
    });

    // Case C: both siblings exist
    expect(planMissingSiblingCardTypes('basic', ['typed', 'reverse'])).toEqual({
      typesToCreate: [],
      skippedTypes: ['reverse', 'typed'],
    });

    // Case D: all three exist (with duplicates in iterable)
    expect(
      planMissingSiblingCardTypes('reverse', ['basic', 'reverse', 'typed', 'basic', 'typed']),
    ).toEqual({
      typesToCreate: [],
      skippedTypes: ['basic', 'typed'],
    });
  });

  it('VAR-03: formats Vietnamese toast messages for all 4 creation outcomes', () => {
    const basic = makeCard('c1', 'basic', 'Reynolds number');
    const reverse = makeCard('c2', 'reverse', 'Reynolds number');
    const typed = makeCard('c3', 'typed', 'Reynolds number');

    expect(
      formatCardCreateToastMessage('Reynolds number', {
        card: basic,
        createdCards: [basic],
        skippedTypes: [],
      }),
    ).toBe('Đã thêm thẻ "Reynolds number".');

    expect(
      formatCardCreateToastMessage('Reynolds number', {
        card: basic,
        createdCards: [basic, reverse, typed],
        skippedTypes: [],
      }),
    ).toBe('Đã thêm thẻ "Reynolds number" và tự tạo thêm Thẻ ngược, Nhập chính xác từ.');

    expect(
      formatCardCreateToastMessage('Reynolds number', {
        card: basic,
        createdCards: [basic, typed],
        skippedTypes: ['reverse'],
      }),
    ).toBe(
      'Đã thêm thẻ "Reynolds number" (+ Nhập chính xác từ; bỏ qua Thẻ ngược đã có).',
    );

    expect(
      formatCardCreateToastMessage('Reynolds number', {
        card: basic,
        createdCards: [basic],
        skippedTypes: ['reverse', 'typed'],
      }),
    ).toBe(
      'Đã thêm thẻ "Reynolds number" (đã có sẵn Thẻ ngược, Nhập chính xác từ trong bộ thẻ).',
    );

    // Filtered/reordered createdCards must never silently drop a sibling card
    expect(
      formatCardCreateToastMessage('Reynolds number', {
        card: basic,
        createdCards: [reverse, basic],
        skippedTypes: ['typed'],
      }),
    ).toBe(
      'Đã thêm thẻ "Reynolds number" (+ Thẻ ngược; bỏ qua Nhập chính xác từ đã có).',
    );
    expect(
      formatCardCreateToastMessage('Reynolds number', {
        card: basic,
        createdCards: [typed],
        skippedTypes: [],
      }),
    ).toBe('Đã thêm thẻ "Reynolds number" và tự tạo thêm Nhập chính xác từ.');
  });
});
