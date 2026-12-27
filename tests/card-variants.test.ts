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
    expect(getSiblingCardTypes('basic')).toEqual(['reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en']);
    expect(getSiblingCardTypes('reverse')).toEqual(['basic', 'typed', 'mcq_en_vi', 'mcq_vi_en']);
    expect(getSiblingCardTypes('typed')).toEqual(['basic', 'reverse', 'mcq_en_vi', 'mcq_vi_en']);
    expect(getSiblingCardTypes('mcq_en_vi')).toEqual(['basic', 'reverse', 'typed', 'mcq_vi_en']);
    expect(getSiblingCardTypes('mcq_vi_en')).toEqual(['basic', 'reverse', 'typed', 'mcq_en_vi']);
  });

  it('VAR-02: plans missing sibling types across Cases A, B, B prime, C, D and duplicates', () => {
    // Case A: nothing exists
    expect(planMissingSiblingCardTypes('basic', [])).toEqual({
      typesToCreate: ['reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'],
      skippedTypes: [],
    });

    // Case B: some siblings exist
    expect(planMissingSiblingCardTypes('basic', ['reverse'])).toEqual({
      typesToCreate: ['typed', 'mcq_en_vi', 'mcq_vi_en'],
      skippedTypes: ['reverse'],
    });
    expect(planMissingSiblingCardTypes('mcq_en_vi', ['basic', 'mcq_vi_en'])).toEqual({
      typesToCreate: ['reverse', 'typed'],
      skippedTypes: ['basic', 'mcq_vi_en'],
    });

    // Case B': only primary type exists
    expect(planMissingSiblingCardTypes('basic', ['basic'])).toEqual({
      typesToCreate: ['reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'],
      skippedTypes: [],
    });

    // Case C: all siblings exist
    expect(
      planMissingSiblingCardTypes('basic', ['mcq_vi_en', 'typed', 'reverse', 'mcq_en_vi']),
    ).toEqual({
      typesToCreate: [],
      skippedTypes: ['reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'],
    });

    // Case D: all five exist (with duplicates in iterable)
    expect(
      planMissingSiblingCardTypes('reverse', [
        'basic',
        'reverse',
        'typed',
        'mcq_en_vi',
        'mcq_vi_en',
        'basic',
        'typed',
      ]),
    ).toEqual({
      typesToCreate: [],
      skippedTypes: ['basic', 'typed', 'mcq_en_vi', 'mcq_vi_en'],
    });
  });

  it('VAR-03: formats Vietnamese toast messages for all 4 creation outcomes', () => {
    const basic = makeCard('c1', 'basic', 'Reynolds number');
    const reverse = makeCard('c2', 'reverse', 'Reynolds number');
    const typed = makeCard('c3', 'typed', 'Reynolds number');
    const mcqEnVi = makeCard('c4', 'mcq_en_vi', 'Reynolds number');
    const mcqViEn = makeCard('c5', 'mcq_vi_en', 'Reynolds number');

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
        createdCards: [basic, reverse, typed, mcqEnVi, mcqViEn],
        skippedTypes: [],
      }),
    ).toBe(
      'Đã thêm thẻ "Reynolds number" và tự tạo thêm Thẻ ngược, Nhập chính xác từ, Trắc nghiệm (Anh → Việt), Trắc nghiệm (Việt → Anh).',
    );

    expect(
      formatCardCreateToastMessage('Reynolds number', {
        card: basic,
        createdCards: [basic, typed, mcqEnVi],
        skippedTypes: ['reverse', 'mcq_vi_en'],
      }),
    ).toBe(
      'Đã thêm thẻ "Reynolds number" (+ Nhập chính xác từ, Trắc nghiệm (Anh → Việt); bỏ qua Thẻ ngược, Trắc nghiệm (Việt → Anh) đã có).',
    );

    expect(
      formatCardCreateToastMessage('Reynolds number', {
        card: basic,
        createdCards: [basic],
        skippedTypes: ['reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'],
      }),
    ).toBe(
      'Đã thêm thẻ "Reynolds number" (đã có sẵn Thẻ ngược, Nhập chính xác từ, Trắc nghiệm (Anh → Việt), Trắc nghiệm (Việt → Anh) trong bộ thẻ).',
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
