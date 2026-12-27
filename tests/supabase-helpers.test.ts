import { afterEach, describe, expect, it } from 'vitest';
import { createSeedState } from '@/core/seed';
import type { AppState } from '@/core/types';
import { getSupabaseConfig, isSupabaseConfigured } from '@/lib/supabase/config';
import {
  AuthRequiredError,
  RepositoryError,
  isAuthRequiredError,
  isRepositoryError,
} from '@/server/errors';
import {
  mapPgCardRow,
  mapPgCreateCardVariantsResult,
  mapPgSettingsRow,
  mapSupabaseError,
  remapBackupForUser,
  remapSeedForUser,
  toRpcCardPayload,
  toRpcUpdateCardPayload,
} from '@/server/supabase-mappers';
import { buildCommitImportRpcPayload } from '@/server/supabase-repository';

const ORIG_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ORIG_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

afterEach(() => {
  if (ORIG_URL === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ORIG_URL;
  }
  if (ORIG_KEY === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = ORIG_KEY;
  }
});

describe('Supabase config & mapper helpers', () => {
  it('isSupabaseConfigured returns true only when both URL and publishable key are non-empty', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    expect(isSupabaseConfigured()).toBe(false);
    expect(getSupabaseConfig()).toBeNull();

    process.env.NEXT_PUBLIC_SUPABASE_URL = '   ';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    expect(isSupabaseConfigured()).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = '   ';
    expect(isSupabaseConfigured()).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = '  https://example.supabase.co  ';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = '  sb_publishable_test  ';
    expect(isSupabaseConfigured()).toBe(true);
    expect(getSupabaseConfig()).toEqual({
      url: 'https://example.supabase.co',
      publishableKey: 'sb_publishable_test',
    });
  });

  it('remapSeedForUser assigns unique UUID-based IDs and updates every card.deckId reference', () => {
    const seed = createSeedState(1_700_000_000_000);
    const first = remapSeedForUser(seed);
    const second = remapSeedForUser(seed);

    const origDeckIds = new Set(seed.decks.map((d) => d.id));
    const origCardIds = new Set(seed.cards.map((c) => c.id));
    const firstDeckIds = new Set(first.decks.map((d) => d.id));
    const firstCardIds = new Set(first.cards.map((c) => c.id));
    const secondDeckIds = new Set(second.decks.map((d) => d.id));
    const secondCardIds = new Set(second.cards.map((c) => c.id));

    expect(first.decks).toHaveLength(seed.decks.length);
    expect(first.cards).toHaveLength(seed.cards.length);
    expect(firstDeckIds.size).toBe(seed.decks.length);
    expect(firstCardIds.size).toBe(seed.cards.length);

    for (const id of firstDeckIds) {
      expect(id.startsWith('deck-')).toBe(true);
      expect(origDeckIds.has(id)).toBe(false);
      expect(secondDeckIds.has(id)).toBe(false);
    }
    for (const id of firstCardIds) {
      expect(id.startsWith('card-')).toBe(true);
      expect(origCardIds.has(id)).toBe(false);
      expect(secondCardIds.has(id)).toBe(false);
    }
    for (const card of first.cards) {
      expect(firstDeckIds.has(card.deckId)).toBe(true);
    }

    // RPC payload includes normalized term for duplicate checks in Postgres.
    const rpcCard = toRpcCardPayload(first.cards[0]!);
    expect(rpcCard.normTerm.length).toBeGreaterThan(0);
    expect(rpcCard.deckId).toBe(first.cards[0]!.deckId);
    expect(rpcCard.cardType).toBe('basic');
    expect(toRpcUpdateCardPayload({ ...first.cards[0]!, cardType: 'typed' }).cardType).toBe('typed');
  });

  it('remapBackupForUser remaps deck/card/log IDs and foreign keys cleanly without mutating prototypes', () => {
    const seed = createSeedState(1_700_000_000_000);
    const deck = seed.decks[0]!;
    const card = seed.cards.find((c) => c.deckId === deck.id)!;
    const backup: AppState = {
      schemaVersion: 1,
      decks: [deck],
      cards: [card],
      reviewLogs: [
        {
          id: 'log-orig-1',
          cardId: card.id,
          deckId: deck.id,
          rating: 3,
          reviewedAt: 1_700_000_010_000,
          dayKey: '2023-11-14',
          prevState: 'new',
          prevSnapshot: {
            state: 'new',
            easeFactor: 2.5,
            intervalDays: 0,
            reps: 0,
            lapses: 0,
            stepIndex: 0,
            dueAt: 1_700_000_000_000,
            lastReviewedAt: null,
            updatedAt: 1_700_000_000_000,
          },
          newState: 'learning',
          newIntervalDays: 0,
        },
      ],
      settings: {
        dailyNewLimit: 25,
        dailyReviewLimit: 180,
        accent: 'en-US',
        theme: 'dark',
        defaultStudyMode: 'reverse',
        autoPlayAudio: true,
        speechRate: 1.2,
      },
    };

    const beforeProtoKeys = Object.keys(Object.prototype);
    const remapped = remapBackupForUser(backup);
    expect(Object.keys(Object.prototype)).toEqual(beforeProtoKeys);

    expect(remapped.decks[0]!.id).not.toBe(deck.id);
    expect(remapped.cards[0]!.id).not.toBe(card.id);
    expect(remapped.reviewLogs[0]!.id).not.toBe('log-orig-1');
    expect(remapped.cards[0]!.deckId).toBe(remapped.decks[0]!.id);
    expect(remapped.reviewLogs[0]!.deckId).toBe(remapped.decks[0]!.id);
    expect(remapped.reviewLogs[0]!.cardId).toBe(remapped.cards[0]!.id);
    expect(remapped.settings).toEqual(backup.settings);

    // Rejects broken FK reference cleanly.
    expect(() =>
      remapBackupForUser({
        ...backup,
        reviewLogs: [
          {
            ...backup.reviewLogs[0]!,
            cardId: 'card-does-not-exist',
          },
        ],
      }),
    ).toThrow(RepositoryError);
  });

  it('guards AuthRequiredError and RepositoryError across module boundaries', () => {
    const authErr = new AuthRequiredError();
    expect(isAuthRequiredError(authErr)).toBe(true);
    expect(isRepositoryError(authErr)).toBe(false);

    const crossChunkAuth = new Error('Login required');
    crossChunkAuth.name = 'AuthRequiredError';
    Object.assign(crossChunkAuth, { status: 401 });
    expect(isAuthRequiredError(crossChunkAuth)).toBe(true);

    const wrongStatusAuth = new Error('Nope');
    wrongStatusAuth.name = 'AuthRequiredError';
    Object.assign(wrongStatusAuth, { status: 500 });
    expect(isAuthRequiredError(wrongStatusAuth)).toBe(false);

    const repoErr = new RepositoryError(404, 'Not found');
    expect(isRepositoryError(repoErr)).toBe(true);
    expect(isAuthRequiredError(repoErr)).toBe(false);

    const crossChunkRepo = new Error('Bad request');
    crossChunkRepo.name = 'RepositoryError';
    Object.assign(crossChunkRepo, { status: 400 });
    expect(isRepositoryError(crossChunkRepo)).toBe(true);

    expect(isAuthRequiredError(new Error('plain'))).toBe(false);
    expect(isRepositoryError(null)).toBe(false);
  });

  it('sanitizes Supabase errors and maps Postgres card rows with bigint strings safely', () => {
    const unauth = mapSupabaseError(
      { code: '42501', message: 'Authentication required' },
      'fallback',
    );
    expect(isAuthRequiredError(unauth)).toBe(true);

    const missingDeck = mapSupabaseError(
      { code: 'P0002', message: 'Target deck not found' },
      'fallback',
    );
    expect(missingDeck).toBeInstanceOf(RepositoryError);
    expect((missingDeck as RepositoryError).status).toBe(404);
    expect(missingDeck.message).toBe('Không tìm thấy bộ thẻ đích.');

    const invalidInput = mapSupabaseError(
      { code: '22P02', message: 'invalid input syntax for type uuid' },
      'fallback',
    );
    expect(invalidInput).toBeInstanceOf(RepositoryError);
    expect((invalidInput as RepositoryError).status).toBe(400);
    expect(invalidInput.message).toBe('Dữ liệu gửi lên không hợp lệ.');

    const unknown = mapSupabaseError(
      { code: 'XX000', message: 'internal postgres secret path /var/lib/pg' },
      'Không thể tải dữ liệu.',
    );
    expect(unknown).toBeInstanceOf(RepositoryError);
    expect((unknown as RepositoryError).status).toBe(500);
    expect(unknown.message).toBe('Không thể tải dữ liệu.');

    const mapped = mapPgCardRow({
      id: 'card-1',
      deck_id: 'deck-1',
      card_type: 'typed',
      term: 'angle of attack',
      ipa: '/ˈæŋ.ɡəl/',
      pos: 'n.',
      meaning_vi: 'góc tấn',
      tags: ['AE101', ''],
      suspended: true,
      state: 'review',
      ease_factor: 2.6,
      interval_days: 7,
      reps: 3,
      lapses: 0,
      step_index: 0,
      due_at: '1700000000000',
      last_reviewed_at: '1699900000000',
      created_at: '1699000000000',
      updated_at: '1699900000000',
    });
    expect(mapped.cardType).toBe('typed');
    expect(mapped.tags).toEqual(['AE101']);
    expect(mapped.suspended).toBe(true);
    expect(mapped.srs.dueAt).toBe(1_700_000_000_000);
    expect(mapped.srs.lastReviewedAt).toBe(1_699_900_000_000);
    expect(mapPgCardRow({ id: 'card-2', deck_id: 'deck-1', card_type: 'invalid' }).cardType).toBe('basic');
    expect(mapPgSettingsRow({ default_study_mode: 'cloze' }).defaultStudyMode).toBe('standard');
    expect(mapPgSettingsRow({ default_study_mode: 'reverse' }).defaultStudyMode).toBe('reverse');
  });

  it('SUP-01: maps auto_play_audio and speech_rate safely in mapPgSettingsRow', () => {
    expect(mapPgSettingsRow({}).autoPlayAudio).toBe(false);
    expect(mapPgSettingsRow({}).speechRate).toBe(1);
    expect(mapPgSettingsRow({ auto_play_audio: true, speech_rate: 0.8 }).autoPlayAudio).toBe(true);
    expect(mapPgSettingsRow({ auto_play_audio: true, speech_rate: 0.8 }).speechRate).toBe(0.8);
    expect(mapPgSettingsRow({ auto_play_audio: 1, speech_rate: '1.2' }).autoPlayAudio).toBe(true);
    expect(mapPgSettingsRow({ auto_play_audio: 1, speech_rate: '1.2' }).speechRate).toBe(1.2);
    expect(mapPgSettingsRow({ auto_play_audio: false, speech_rate: 1 }).autoPlayAudio).toBe(false);
    expect(mapPgSettingsRow({ auto_play_audio: false, speech_rate: 1 }).speechRate).toBe(1);
    expect(mapPgSettingsRow({ auto_play_audio: 'yes', speech_rate: 2.0 }).autoPlayAudio).toBe(false);
    expect(mapPgSettingsRow({ auto_play_audio: 'yes', speech_rate: 2.0 }).speechRate).toBe(1);
  });

  it('SUP-02: maps create_card_with_variants_tx payloads safely and rejects malformed data', () => {
    const makeRow = (id: string, cardType: string) => ({
      id,
      deck_id: 'deck-1',
      card_type: cardType,
      term: 'boundary layer',
      ipa: '/ˈbaʊn.də.ri/',
      pos: 'n.',
      meaning_vi: 'lớp biên',
      collocations: '',
      synonyms: '',
      antonyms: '',
      tags: ['AE201'],
      suspended: false,
      state: 'new',
      ease_factor: 2.5,
      interval_days: 0,
      reps: 0,
      lapses: 0,
      step_index: 0,
      due_at: '1700000000000',
      last_reviewed_at: null,
      created_at: '1700000000000',
      updated_at: '1700000000000',
    });

    // (1) 5 created cards with snake_case bigint strings
    const five = mapPgCreateCardVariantsResult({
      card: makeRow('c1', 'basic'),
      createdCards: [
        makeRow('c1', 'basic'),
        makeRow('c2', 'reverse'),
        makeRow('c3', 'typed'),
        makeRow('c4', 'mcq_en_vi'),
        makeRow('c5', 'mcq_vi_en'),
      ],
      skippedTypes: [],
    });
    expect(five.card.id).toBe('c1');
    expect(five.card.srs.dueAt).toBe(1_700_000_000_000);
    expect(five.createdCards.map((c) => c.cardType)).toEqual([
      'basic',
      'reverse',
      'typed',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(five.skippedTypes).toEqual([]);

    // (2) 2 created cards + skippedTypes including MCQ
    const two = mapPgCreateCardVariantsResult({
      card: makeRow('c1', 'basic'),
      createdCards: [makeRow('c1', 'basic'), makeRow('c3', 'typed')],
      skippedTypes: ['reverse', 'mcq_en_vi', 'mcq_vi_en'],
    });
    expect(two.createdCards.map((c) => c.cardType)).toEqual(['basic', 'typed']);
    expect(two.skippedTypes).toEqual(['reverse', 'mcq_en_vi', 'mcq_vi_en']);

    // (3) Filters unknown values in skippedTypes (bare 'mcq' still dropped)
    const filtered = mapPgCreateCardVariantsResult({
      card: makeRow('c1', 'basic'),
      createdCards: [makeRow('c1', 'basic')],
      skippedTypes: ['reverse', 'mcq', 42, null, '__proto__', 'mcq_en_vi', 'typed', 'mcq_vi_en'],
    });
    expect(filtered.skippedTypes).toEqual(['reverse', 'mcq_en_vi', 'typed', 'mcq_vi_en']);

    // (3b) Fallback when createdCards is omitted, empty, or contains malformed entries
    const omittedCreated = mapPgCreateCardVariantsResult({
      card: makeRow('c1', 'basic'),
      skippedTypes: [],
    });
    expect(omittedCreated.createdCards.map((c) => c.id)).toEqual(['c1']);

    const emptyCreated = mapPgCreateCardVariantsResult({
      card: makeRow('c1', 'basic'),
      createdCards: [],
      skippedTypes: [],
    });
    expect(emptyCreated.createdCards.map((c) => c.id)).toEqual(['c1']);

    const onlyBadCreated = mapPgCreateCardVariantsResult({
      card: makeRow('c1', 'basic'),
      createdCards: [null, 'bad', 123, []],
      skippedTypes: [],
    });
    expect(onlyBadCreated.createdCards.map((c) => c.id)).toEqual(['c1']);

    const mixedCreated = mapPgCreateCardVariantsResult({
      card: makeRow('c1', 'basic'),
      createdCards: [null, makeRow('c3', 'typed'), 'bad'],
      skippedTypes: ['reverse'],
    });
    expect(mixedCreated.createdCards.map((c) => c.id)).toEqual(['c3']);
    expect(mixedCreated.skippedTypes).toEqual(['reverse']);

    // (4) Rejects null / missing card with RepositoryError(500)
    for (const bad of [null, undefined, [], {}, { card: null }, { card: 'oops' }]) {
      let caught: unknown;
      try {
        mapPgCreateCardVariantsResult(bad);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(RepositoryError);
      expect((caught as RepositoryError).status).toBe(500);
    }
  });

  it('buildCommitImportRpcPayload computes exact UTF-8 byte length incrementally and throws 400 when exceeding maxBytes', () => {
    const seed = createSeedState(1_700_000_000_000);
    const deck = seed.decks[0]!;
    const cardA = seed.cards[0]!;
    const cardB = { ...seed.cards[1]!, meaningVi: 'động lực học chất lưu siêu thanh tiếng Việt có dấu' };

    const built = buildCommitImportRpcPayload({
      newDeckPayload: null,
      targetDeckId: deck.id,
      toInsert: [cardA, cardB],
      toUpdate: [cardA],
    });
    const exactBytes = Buffer.byteLength(JSON.stringify(built), 'utf8');

    // Exact boundary passes
    expect(() =>
      buildCommitImportRpcPayload({
        newDeckPayload: null,
        targetDeckId: deck.id,
        toInsert: [cardA, cardB],
        toUpdate: [cardA],
        maxBytes: exactBytes,
      }),
    ).not.toThrow();

    // 1 byte below exact boundary fails with RepositoryError(400)
    let overError: unknown;
    try {
      buildCommitImportRpcPayload({
        newDeckPayload: null,
        targetDeckId: deck.id,
        toInsert: [cardA, cardB],
        toUpdate: [cardA],
        maxBytes: exactBytes - 1,
      });
    } catch (err) {
      overError = err;
    }
    expect(overError).toBeInstanceOf(RepositoryError);
    expect((overError as RepositoryError).status).toBe(400);
    expect((overError as RepositoryError).message).toContain('Dung lượng dữ liệu nhập quá lớn');

    // Envelope alone exceeding maxBytes throws 400 immediately
    let envelopeError: unknown;
    try {
      buildCommitImportRpcPayload({
        newDeckPayload: deck,
        targetDeckId: deck.id,
        toInsert: [],
        toUpdate: [],
        maxBytes: 10,
      });
    } catch (err) {
      envelopeError = err;
    }
    expect(envelopeError).toBeInstanceOf(RepositoryError);
    expect((envelopeError as RepositoryError).status).toBe(400);
  });
});
