import { describe, expect, it } from 'vitest';
import {
  POS_OPTIONS,
  parsePosSelection,
  resolvePosCode,
  splitPosTokens,
  togglePosToken,
} from '@/core/pos';
import { CARD_FIELD_META, MAX_CELL_LENGTH } from '@/core/types';
import { validateCardCreate, validateCardUpdate } from '@/core/validation';

describe('pos helpers', () => {
  it('POS-01: exposes the 4 canonical options in exact required order', () => {
    expect(POS_OPTIONS).toEqual([
      { code: 'v.', labelVi: 'Động từ' },
      { code: 'n.', labelVi: 'Danh từ' },
      { code: 'adj.', labelVi: 'Tính từ' },
      { code: 'adv.', labelVi: 'Trạng từ' },
    ]);
  });

  it('POS-02: resolves exact aliases across case, spacing, and Unicode NFC/NFD', () => {
    expect(resolvePosCode('v')).toBe('v.');
    expect(resolvePosCode('V.')).toBe('v.');
    expect(resolvePosCode(' verb ')).toBe('v.');
    expect(resolvePosCode('động từ')).toBe('v.');
    expect(resolvePosCode('động   từ'.normalize('NFD'))).toBe('v.');

    expect(resolvePosCode('n')).toBe('n.');
    expect(resolvePosCode('N.')).toBe('n.');
    expect(resolvePosCode('Noun')).toBe('n.');
    expect(resolvePosCode('Danh từ'.normalize('NFD'))).toBe('n.');

    expect(resolvePosCode('adj')).toBe('adj.');
    expect(resolvePosCode('ADJ.')).toBe('adj.');
    expect(resolvePosCode('adjective')).toBe('adj.');
    expect(resolvePosCode('tính từ'.normalize('NFD'))).toBe('adj.');

    expect(resolvePosCode('adv')).toBe('adv.');
    expect(resolvePosCode('ADV.')).toBe('adv.');
    expect(resolvePosCode('adverb')).toBe('adv.');
    expect(resolvePosCode('trạng từ'.normalize('NFD'))).toBe('adv.');
  });

  it('POS-03: rejects substring look-alikes, compound custom labels, and prototype keys', () => {
    expect(resolvePosCode('adv.')).toBe('adv.');
    expect(resolvePosCode('adv.')).not.toBe('v.');
    expect(resolvePosCode('phenomenon')).toBeNull();
    expect(resolvePosCode('n. phr.')).toBeNull();
    expect(resolvePosCode('v.t.')).toBeNull();
    expect(resolvePosCode('n./v.')).toBeNull();
    expect(resolvePosCode('abbr.')).toBeNull();
    expect(resolvePosCode('law')).toBeNull();
    expect(resolvePosCode('unit')).toBeNull();
    expect(resolvePosCode('__proto__')).toBeNull();
    expect(resolvePosCode('constructor')).toBeNull();
    expect(resolvePosCode('prototype')).toBeNull();
    expect(resolvePosCode('toString')).toBeNull();
  });

  it('POS-04: parses multi-delimiter strings and ignores custom/empty tokens', () => {
    expect(splitPosTokens('')).toEqual([]);
    expect(splitPosTokens(' , ; |  ')).toEqual([]);
    expect(splitPosTokens('n./v.;  N. phr. | abbr.,  Động   từ'.normalize('NFD'))).toEqual([
      'n./v.',
      'N. phr.',
      'abbr.',
      'Động từ'.normalize('NFC'),
    ]);
    expect(splitPosTokens('động\t\ntừ\u00A0,\u00A0n.\nphr.')).toEqual(['động từ', 'n. phr.']);

    expect(parsePosSelection('n., adj.; Động từ | adv')).toEqual(
      new Set(['n.', 'adj.', 'v.', 'adv.']),
    );
    expect(parsePosSelection('động\t\ntừ\u00A0; danh\n\u00A0từ')).toEqual(new Set(['v.', 'n.']));
    expect(parsePosSelection('n. phr., abbr.')).toEqual(new Set());
    expect(parsePosSelection(' , ; | ')).toEqual(new Set());
  });

  it('POS-05: toggles codes on/off while preserving custom tokens and deduplicating aliases', () => {
    expect(togglePosToken('', 'v.', true)).toBe('v.');
    expect(togglePosToken(' , ; | ', 'v.', true)).toBe('v.');
    expect(togglePosToken('v.', 'n.', true)).toBe('v., n.');
    expect(togglePosToken('n., v., abbr.', 'n.', false)).toBe('v., abbr.');
    expect(togglePosToken('n., ', 'v.', true)).toBe('n., v.');
    expect(togglePosToken('n., noun, Danh từ, abbr.', 'n.', false)).toBe('abbr.');
    expect(togglePosToken('n., abbr., v.', 'adj.', true)).toBe('n., abbr., v., adj.');
  });

  it('POS-06: stays idempotent and avoids unnecessary reformatting on no-ops', () => {
    expect(togglePosToken('noun', 'n.', true)).toBe('noun');
    expect(togglePosToken('n.; v.', 'n.', true)).toBe('n.; v.');
    expect(togglePosToken('abbr.; law', 'v.', false)).toBe('abbr.; law');
    expect(togglePosToken('n.', 'n.', false)).toBe('');
    expect(togglePosToken('noun, Danh từ', 'n.', false)).toBe('');
    expect(togglePosToken('__proto__; abbr.', 'v.', false)).toBe('__proto__; abbr.');
  });

  it('POS-07: enforces MAX_CELL_LENGTH on every branch without mid-token truncation', () => {
    const nearLimit = 'a'.repeat(MAX_CELL_LENGTH - 2);
    expect(togglePosToken(nearLimit, 'v.', true)).toBe(nearLimit);
    expect(togglePosToken(nearLimit, 'v.', true).length).toBe(MAX_CELL_LENGTH - 2);

    const oneOverLimit = 'a'.repeat(MAX_CELL_LENGTH - 3);
    expect(togglePosToken(oneOverLimit, 'v.', true)).toBe(oneOverLimit);
    expect(togglePosToken(oneOverLimit, 'v.', true).length).toBe(MAX_CELL_LENGTH - 3);

    const exactFit = 'a'.repeat(MAX_CELL_LENGTH - 4);
    expect(togglePosToken(exactFit, 'v.', true)).toBe(`${exactFit}, v.`);
    expect(togglePosToken(exactFit, 'v.', true).length).toBe(MAX_CELL_LENGTH);

    const tooLong = 'a'.repeat(MAX_CELL_LENGTH + 10);
    expect(togglePosToken(tooLong, 'v.', true).length).toBe(MAX_CELL_LENGTH);
    expect(togglePosToken(tooLong, 'v.', false).length).toBe(MAX_CELL_LENGTH);

    const tooLongWithAlias = `n., ${tooLong}`;
    expect(togglePosToken(tooLongWithAlias, 'n.', true).length).toBe(MAX_CELL_LENGTH);
    expect(togglePosToken(tooLongWithAlias, 'n.', false).length).toBe(MAX_CELL_LENGTH);

    const longBody = 'a'.repeat(MAX_CELL_LENGTH - 1);
    expect(togglePosToken(`n., ${longBody}, v.`, 'n.', false)).toBe(longBody);

    const withTrailingEmoji = `${longBody}😀`;
    const checkedEmoji = togglePosToken(withTrailingEmoji, 'v.', true);
    expect(checkedEmoji).toBe(longBody);
    expect(checkedEmoji.length).toBeLessThanOrEqual(MAX_CELL_LENGTH);
    expect(checkedEmoji.charCodeAt(checkedEmoji.length - 1)).not.toBeGreaterThanOrEqual(0xd800);

    const uncheckedEmoji = togglePosToken(`n., ${withTrailingEmoji}`, 'n.', false);
    expect(uncheckedEmoji).toBe(longBody);
    expect(uncheckedEmoji.length).toBeLessThanOrEqual(MAX_CELL_LENGTH);
    expect(uncheckedEmoji.charCodeAt(uncheckedEmoji.length - 1)).not.toBeGreaterThanOrEqual(0xd800);
  });

  it('labels pos as "Từ loại" in metadata and validation errors', () => {
    const posMeta = CARD_FIELD_META.find((meta) => meta.key === 'pos');
    expect(posMeta?.labelVi).toBe('Từ loại');
    expect(posMeta?.exportHeader).toBe('Từ loại');

    const createRes = validateCardCreate({
      deckId: 'deck-1',
      term: 'lift force',
      meaningVi: 'lực nâng',
      pos: 123,
    });
    expect(createRes.ok).toBe(false);
    if (!createRes.ok) {
      expect(createRes.error).toContain('Từ loại');
      expect(createRes.error).not.toContain('Phân loại');
    }

    const updateRes = validateCardUpdate({ pos: 123 });
    expect(updateRes.ok).toBe(false);
    if (!updateRes.ok) {
      expect(updateRes.error).toContain('Từ loại');
      expect(updateRes.error).not.toContain('Phân loại');
    }
  });
});
