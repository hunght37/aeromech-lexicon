import { describe, expect, it } from 'vitest';
import { createSeedState } from '@/core/seed';
import { MAX_BACKUP_BYTES } from '@/core/types';
import {
  parseAndValidateBackup,
  parseJsonSafe,
  serializeBackup,
  validateCardCreate,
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
      formula: '$Re = \\frac{\\rho v L}{\\mu}$',
      tags: 'ME3041; Aerodynamics, aerodynamics',
    });
    expect(cardOk.ok).toBe(true);
    if (cardOk.ok) {
      expect(cardOk.value.term).toBe('Reynolds number');
      expect(cardOk.value.formula).toBe('$Re = \\frac{\\rho v L}{\\mu}$');
      expect(cardOk.value.tags).toEqual(['ME3041', 'Aerodynamics']);
    }

    expect(validateSettingsPatch({ dailyNewLimit: 0 }).ok).toBe(false);
    expect(validateSettingsPatch({ dailyReviewLimit: 5000 }).ok).toBe(false);
    expect(validateSettingsPatch({ theme: 'purple' }).ok).toBe(false);
    expect(validateSettingsPatch({ dailyNewLimit: 30, theme: 'dark' }).ok).toBe(true);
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
});
