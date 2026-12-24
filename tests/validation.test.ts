import { describe, expect, it } from 'vitest';
import { createSeedState } from '@/core/seed';
import { MAX_BACKUP_BYTES } from '@/core/types';
import {
  parseAndValidateBackup,
  parseJsonSafe,
  serializeBackup,
  validateAppState,
  validateCardCreate,
  validateCardUpdate,
  validateDeckCreate,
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
      definitionEn: 'Ratio of inertial to viscous forces ($Re = \\rho v L / \\mu$).',
      tags: 'ME3041; Aerodynamics, aerodynamics',
    });
    expect(cardOk.ok).toBe(true);
    if (cardOk.ok) {
      expect(cardOk.value.term).toBe('Reynolds number');
      expect(cardOk.value.definitionEn).toBe(
        'Ratio of inertial to viscous forces ($Re = \\rho v L / \\mu$).',
      );
      expect(cardOk.value.tags).toEqual(['ME3041', 'Aerodynamics']);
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

    for (const ct of ['basic', 'reverse', 'typed'] as const) {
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
});
