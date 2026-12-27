import { describe, expect, it } from 'vitest';
import { createSeedState } from '@/core/seed';
import { MAX_BACKUP_BYTES, MAX_BULK_CARD_IDS } from '@/core/types';
import {
  formatMaxImportCardsError,
  isSpeechRate,
  normalizeSpeechRate,
  parseAndValidateBackup,
  parseJsonSafe,
  resolveImportCardTypes,
  serializeBackup,
  validateAppState,
  validateBulkCardAction,
  validateCardCreate,
  validateCardUpdate,
  validateDeckCreate,
  validateImportCardTypes,
  validateSettingsPatch,
} from '@/core/validation';

describe('validation & prototype pollution guards', () => {
  it('VAL-01: rejects __proto__, constructor, and prototype keys without mutating Object.prototype', () => {
    const res1 = parseJsonSafe('{"__proto__":{"polluted":true}}');
    expect(res1.ok).toBe(false);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();

    const res2 = parseJsonSafe('{"nested":{"constructor":{"prototype":{"x":1}}}}');
    expect(res2.ok).toBe(false);

    const res3 = parseJsonSafe('{"prototype":"bad"}');
    expect(res3.ok).toBe(false);
  });

  it('VAL-02: validates deck, card, and settings payloads strictly', () => {
    expect(validateDeckCreate({ name: '   ' }).ok).toBe(false);
    expect(validateDeckCreate({ name: 'Destination C2' }).ok).toBe(true);

    expect(validateCardCreate({ deckId: 'd1', term: 'ephemeral', meaningVi: '' }).ok).toBe(false);
    const cardOk = validateCardCreate({
      deckId: 'd1',
      term: '  Reynolds number  ',
      meaningVi: 'số Reynolds',
      tags: 'ME3041; Aerodynamics, aerodynamics',
    });
    expect(cardOk.ok).toBe(true);
    if (cardOk.ok) {
      expect(cardOk.value.term).toBe('Reynolds number');
      expect('definitionEn' in cardOk.value).toBe(false);
      expect(cardOk.value.tags).toEqual(['ME3041', 'Aerodynamics']);
    }

    // Legacy v1 backup JSON containing removed "definitionEn" restores cleanly and ignores the key.
    const seed = createSeedState(1_700_000_000_000);
    const legacyBackup = {
      ...seed,
      cards: seed.cards.map((c) => ({ ...c, definitionEn: 'Legacy definition text' })),
    };
    const legacyRes = validateAppState(legacyBackup, { strict: true });
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect('definitionEn' in legacyRes.value.state.cards[0]!).toBe(false);
    }

    expect(validateSettingsPatch({ dailyNewLimit: 0 }).ok).toBe(false);
    expect(validateSettingsPatch({ dailyReviewLimit: 5000 }).ok).toBe(false);
    expect(validateSettingsPatch({ theme: 'purple' }).ok).toBe(false);
    expect(validateSettingsPatch({ defaultStudyMode: 'cloze' }).ok).toBe(false);
    expect(validateSettingsPatch({ dailyNewLimit: 30, theme: 'dark', defaultStudyMode: 'reverse' }).ok).toBe(true);
  });

  it('VAL-03: rejects backup JSON over 20 MB and wrong schemaVersion', () => {
    const oversized = `"${'a'.repeat(MAX_BACKUP_BYTES + 10)}"`;
    expect(parseAndValidateBackup(oversized).ok).toBe(false);

    const wrongVer = JSON.stringify({
      schemaVersion: 2,
      decks: [],
      cards: [],
      reviewLogs: [],
    });
    expect(parseAndValidateBackup(wrongVer).ok).toBe(false);
  });

  it('VAL-04: rejects orphan deckId in backup and accepts clean round-trip', () => {
    const seed = createSeedState(1_700_000_000_000);
    const json = serializeBackup(seed, 1_700_000_000_000);
    const okRes = parseAndValidateBackup(json);
    expect(okRes.ok).toBe(true);

    const orphan = {
      ...seed,
      cards: [{ ...seed.cards[0]!, deckId: 'missing-deck' }],
    };
    expect(parseAndValidateBackup(JSON.stringify(orphan)).ok).toBe(false);
  });

  it('VAL-05: validates cardType on create, update, and legacy v1 backups', () => {
    const def = validateCardCreate({ deckId: 'd1', term: 'stall', meaningVi: 'thất tốc' });
    expect(def.ok).toBe(true);
    if (def.ok) expect(def.value.cardType).toBe('basic');

    for (const ct of ['basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'] as const) {
      const ok = validateCardCreate({
        deckId: 'd1',
        cardType: ct,
        term: 'stall',
        meaningVi: 'thất tốc',
      });
      expect(ok.ok).toBe(true);
      if (ok.ok) expect(ok.value.cardType).toBe(ct);

      const upd = validateCardUpdate({ cardType: ct });
      expect(upd.ok).toBe(true);
      if (upd.ok) expect(upd.value.cardType).toBe(ct);
    }

    expect(validateCardCreate({ deckId: 'd1', cardType: 'mcq', term: 'a', meaningVi: 'b' }).ok).toBe(false);
    expect(validateCardCreate({ deckId: 'd1', cardType: 123, term: 'a', meaningVi: 'b' }).ok).toBe(false);
    expect(validateCardCreate({ deckId: 'd1', cardType: null, term: 'a', meaningVi: 'b' }).ok).toBe(false);
    expect(validateCardUpdate({ cardType: 'mcq' }).ok).toBe(false);
    expect(validateCardUpdate({ cardType: 123 }).ok).toBe(false);

    // Legacy v1 backup without cardType defaults to 'basic'
    const seed = createSeedState(1_700_000_000_000);
    const { cardType: _omittedCardType, ...legacyCard } = seed.cards[0]!;
    void _omittedCardType;
    const legacyState = {
      ...seed,
      cards: [legacyCard],
    };
    const strictOk = validateAppState(legacyState, { strict: true });
    expect(strictOk.ok).toBe(true);
    if (strictOk.ok) {
      expect(strictOk.value.state.cards[0]?.cardType).toBe('basic');
    }

    const badState = {
      ...seed,
      cards: [{ ...seed.cards[0]!, cardType: 'mcq' }],
    };
    expect(validateAppState(badState, { strict: true }).ok).toBe(false);

    const lenientBad = validateAppState(badState, { strict: false });
    expect(lenientBad.ok).toBe(true);
    if (lenientBad.ok) {
      expect(lenientBad.value.state.cards[0]?.cardType).toBe('basic');
      expect(lenientBad.value.repairedCount).toBe(1);
    }
  });

  it('DEL-02: accepts legacy v1 backup with dropped card fields and cloze mode cleanly while blocking prototype pollution', () => {
    const seed = createSeedState(1_700_000_000_000);
    const legacyBackup = {
      ...seed,
      cards: seed.cards.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              formula: '$L = \\frac{1}{2}\\rho v^2 S C_L$',
              example: 'Wings generate {{lift force}}.',
              notes: 'SI: N',
            }
          : c,
      ),
      settings: {
        ...seed.settings,
        defaultStudyMode: 'cloze',
      },
    };

    const res = parseAndValidateBackup(JSON.stringify(legacyBackup));
    expect(res.ok).toBe(true);
    if (res.ok) {
      const firstCard = res.value.cards[0]!;
      expect('formula' in firstCard).toBe(false);
      expect('example' in firstCard).toBe(false);
      expect('notes' in firstCard).toBe(false);
      expect(res.value.settings.defaultStudyMode).toBe('standard');
      expect(res.value.cards).toHaveLength(seed.cards.length);
    }

    // Prototype pollution inside a dropped field key must still be rejected.
    const pollutedJson = JSON.stringify({
      ...seed,
      cards: [
        {
          ...seed.cards[0]!,
          notes: '__INJECT_PROTO__',
        },
      ],
    }).replace('"__INJECT_PROTO__"', '{"__proto__":{"polluted":true}}');
    expect(parseAndValidateBackup(pollutedJson).ok).toBe(false);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();

    // Unknown defaultStudyMode other than legacy 'cloze' remains strictly rejected.
    const unknownMode = {
      ...seed,
      settings: {
        ...seed.settings,
        defaultStudyMode: 'flash',
      },
    };
    expect(parseAndValidateBackup(JSON.stringify(unknownMode)).ok).toBe(false);
  });

  it('VAL-06: validates bulk card actions strictly, enforces pre-dedupe cap, and blocks pollution', () => {
    expect(validateBulkCardAction({ action: 'suspend', cardIds: [] }).ok).toBe(false);

    // Must reject > MAX_BULK_CARD_IDS BEFORE deduplicating identical IDs.
    const dupOversized = Array.from({ length: MAX_BULK_CARD_IDS + 1 }, () => 'card-1');
    expect(validateBulkCardAction({ action: 'suspend', cardIds: dupOversized }).ok).toBe(false);

    // Exact MAX_BULK_CARD_IDS boundary is allowed.
    const exactMax = Array.from({ length: MAX_BULK_CARD_IDS }, (_, idx) => `card-${idx}`);
    const exactMaxRes = validateBulkCardAction({ action: 'suspend', cardIds: exactMax });
    expect(exactMaxRes.ok).toBe(true);
    if (exactMaxRes.ok) {
      expect(exactMaxRes.value.cardIds).toHaveLength(MAX_BULK_CARD_IDS);
    }

    // Rejects forbidden/empty/oversized/non-string IDs and unknown actions.
    expect(validateBulkCardAction({ action: 'suspend', cardIds: ['__proto__'] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'suspend', cardIds: ['constructor'] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'suspend', cardIds: ['   '] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'suspend', cardIds: ['a'.repeat(121)] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'suspend', cardIds: [123] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'suspend', cardIds: [null] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'explode', cardIds: ['c1'] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'suspend', cardIds: 'c1' }).ok).toBe(false);

    // Prototype pollution key in object root rejected.
    const parsedProto = parseJsonSafe('{"action":"suspend","cardIds":["c1"],"__proto__":{"x":1}}');
    expect(parsedProto.ok).toBe(false);
    const nestedProto = JSON.parse('{"action":"suspend","cardIds":["c1"],"extra":{"constructor":1}}') as unknown;
    expect(validateBulkCardAction(nestedProto).ok).toBe(false);

    // Deduplicates valid IDs preserving order when raw length <= 500.
    const deduped = validateBulkCardAction({
      action: 'unsuspend',
      cardIds: ['c2', 'c1', 'c2', ' c3 ', 'c1'],
    });
    expect(deduped.ok).toBe(true);
    if (deduped.ok) {
      expect(deduped.value).toEqual({ action: 'unsuspend', cardIds: ['c2', 'c1', 'c3'] });
    }

    // setCardType requires valid cardType.
    expect(validateBulkCardAction({ action: 'setCardType', cardIds: ['c1'] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'setCardType', cardIds: ['c1'], cardType: 'mcq' }).ok).toBe(false);
    const setTypeOk = validateBulkCardAction({
      action: 'setCardType',
      cardIds: ['c1'],
      cardType: 'typed',
    });
    expect(setTypeOk.ok).toBe(true);

    // moveToDeck requires valid targetDeckId.
    expect(validateBulkCardAction({ action: 'moveToDeck', cardIds: ['c1'] }).ok).toBe(false);
    expect(validateBulkCardAction({ action: 'moveToDeck', cardIds: ['c1'], targetDeckId: '' }).ok).toBe(false);
    expect(
      validateBulkCardAction({ action: 'moveToDeck', cardIds: ['c1'], targetDeckId: 'prototype' }).ok,
    ).toBe(false);
    const moveOk = validateBulkCardAction({
      action: 'moveToDeck',
      cardIds: ['c1'],
      targetDeckId: 'deck-2',
    });
    expect(moveOk.ok).toBe(true);

    expect(validateBulkCardAction({ action: 'resetSrs', cardIds: ['c1'] }).ok).toBe(true);
    expect(validateBulkCardAction({ action: 'delete', cardIds: ['c1'] }).ok).toBe(true);
  });

  it('VAL-07: validates autoPlayAudio and speechRate in settings patch and backups', () => {
    expect(isSpeechRate(0.8)).toBe(true);
    expect(isSpeechRate(1)).toBe(true);
    expect(isSpeechRate(1.2)).toBe(true);
    expect(isSpeechRate(1.5)).toBe(false);
    expect(isSpeechRate('1')).toBe(false);
    expect(normalizeSpeechRate(1.2)).toBe(1.2);
    expect(normalizeSpeechRate(2)).toBe(1);
    expect(normalizeSpeechRate(Number.NaN)).toBe(1);

    expect(validateSettingsPatch({ autoPlayAudio: 'true' }).ok).toBe(false);
    expect(validateSettingsPatch({ autoPlayAudio: 1 }).ok).toBe(false);
    expect(validateSettingsPatch({ speechRate: 1.5 }).ok).toBe(false);
    expect(validateSettingsPatch({ speechRate: 0 }).ok).toBe(false);
    expect(validateSettingsPatch({ speechRate: Number.NaN }).ok).toBe(false);
    expect(validateSettingsPatch({ speechRate: '1' }).ok).toBe(false);

    const okPatch = validateSettingsPatch({ autoPlayAudio: true, speechRate: 1.2 });
    expect(okPatch.ok).toBe(true);
    if (okPatch.ok) {
      expect(okPatch.value).toEqual({ autoPlayAudio: true, speechRate: 1.2 });
    }

    // Legacy backup omitting autoPlayAudio & speechRate defaults cleanly.
    const seed = createSeedState(1_700_000_000_000);
    const { autoPlayAudio: _a, speechRate: _r, ...legacySettings } = seed.settings;
    void _a;
    void _r;
    const legacyBackup = { ...seed, settings: legacySettings };
    const legacyRes = validateAppState(legacyBackup, { strict: true });
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect(legacyRes.value.state.settings.autoPlayAudio).toBe(false);
      expect(legacyRes.value.state.settings.speechRate).toBe(1);
    }

    // Backup with valid audio settings preserves values.
    const audioBackup = {
      ...seed,
      settings: { ...seed.settings, autoPlayAudio: true, speechRate: 1.2 },
    };
    const audioRes = validateAppState(audioBackup, { strict: true });
    expect(audioRes.ok).toBe(true);
    if (audioRes.ok) {
      expect(audioRes.value.state.settings.autoPlayAudio).toBe(true);
      expect(audioRes.value.state.settings.speechRate).toBe(1.2);
    }

    // Invalid audio settings rejected in strict mode, repaired in lenient mode.
    const badBackup = {
      ...seed,
      settings: { ...seed.settings, autoPlayAudio: 'yes', speechRate: 1.5 },
    };
    expect(validateAppState(badBackup, { strict: true }).ok).toBe(false);
    const repaired = validateAppState(badBackup, { strict: false });
    expect(repaired.ok).toBe(true);
    if (repaired.ok) {
      expect(repaired.value.repairedCount).toBe(1);
      expect(repaired.value.state.settings.autoPlayAudio).toBe(false);
      expect(repaired.value.state.settings.speechRate).toBe(1);
    }
  });

  it('VAL-08: validates autoCreateMissingTypes strictly as boolean and omits when undefined', () => {
    const base = { deckId: 'deck-1', term: 'lift force', meaningVi: 'lực nâng' };

    const omitted = validateCardCreate(base);
    expect(omitted.ok).toBe(true);
    if (omitted.ok) {
      expect('autoCreateMissingTypes' in omitted.value).toBe(false);
    }

    const explicitUndef = validateCardCreate({ ...base, autoCreateMissingTypes: undefined });
    expect(explicitUndef.ok).toBe(true);
    if (explicitUndef.ok) {
      expect('autoCreateMissingTypes' in explicitUndef.value).toBe(false);
    }

    const enabled = validateCardCreate({ ...base, autoCreateMissingTypes: true });
    expect(enabled.ok).toBe(true);
    if (enabled.ok) {
      expect(enabled.value.autoCreateMissingTypes).toBe(true);
    }

    const disabled = validateCardCreate({ ...base, autoCreateMissingTypes: false });
    expect(disabled.ok).toBe(true);
    if (disabled.ok) {
      expect(disabled.value.autoCreateMissingTypes).toBe(false);
    }

    for (const invalid of ['true', 1, null]) {
      const res = validateCardCreate({ ...base, autoCreateMissingTypes: invalid });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain('tự động tạo');
      }
    }
  });

  it('VAL-09: validates import cardTypes with pre-dedupe length limit, rejection rules, and canonical ordering', () => {
    const subset = validateImportCardTypes(['mcq_vi_en', 'basic', 'reverse']);
    expect(subset).toEqual({ ok: true, value: ['basic', 'reverse', 'mcq_vi_en'] });

    const allFive = validateImportCardTypes([
      'typed',
      'mcq_vi_en',
      'reverse',
      'mcq_en_vi',
      'basic',
    ]);
    expect(allFive).toEqual({
      ok: true,
      value: ['basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'],
    });

    expect(validateImportCardTypes([]).ok).toBe(false);
    expect(validateImportCardTypes(['basic', 'basic']).ok).toBe(false);
    expect(
      validateImportCardTypes([
        'basic',
        'reverse',
        'typed',
        'mcq_en_vi',
        'mcq_vi_en',
        'basic',
      ]).ok,
    ).toBe(false);

    for (const bad of [
      ['mcq'],
      ['__proto__'],
      ['constructor'],
      ['prototype'],
      [' basic'],
      [123],
      [null],
      null,
      'basic',
      { basic: true },
      42,
    ]) {
      expect(validateImportCardTypes(bad).ok).toBe(false);
    }

    const malformedJson = parseJsonSafe('{bad json');
    expect(malformedJson.ok).toBe(false);

    expect(resolveImportCardTypes(undefined)).toEqual({ ok: true, value: ['basic'] });
    expect(resolveImportCardTypes(['reverse', 'basic'])).toEqual({
      ok: true,
      value: ['basic', 'reverse'],
    });
    expect(resolveImportCardTypes([]).ok).toBe(false);
    expect(formatMaxImportCardsError()).toContain('20.000');
  });
});
