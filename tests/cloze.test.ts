import { describe, expect, it } from 'vitest';
import {
  escapeRegExp,
  normalizeForCompare,
  parseClozeSegments,
  splitListField,
  splitTagsInput,
} from '@/core/cloze';

describe('cloze helpers', () => {
  it('CLZ-01: parses explicit {{cloze}} markers with priority over auto-matching', () => {
    const res = parseClozeSegments(
      'Fame is often {{ephemeral}} and swiftly forgotten.',
      'forgotten',
    );
    expect(res.mode).toBe('explicit');
    expect(res.blankCount).toBe(1);
    expect(res.segments).toEqual([
      { text: 'Fame is often ', isBlank: false },
      { text: 'ephemeral', isBlank: true },
      { text: ' and swiftly forgotten.', isBlank: false },
    ]);
  });

  it('CLZ-02: auto-masks regex-special terms safely without throwing', () => {
    const cPlus = parseClozeSegments('We rewrote the parser in C++ for speed.', 'C++');
    expect(cPlus.mode).toBe('auto');
    expect(cPlus.blankCount).toBe(1);
    expect(cPlus.segments.some((s) => s.isBlank && s.text === 'C++')).toBe(true);

    const aka = parseClozeSegments('Robert, a.k.a. Bob, arrived early.', 'a.k.a.');
    expect(aka.mode).toBe('auto');
    expect(aka.blankCount).toBe(1);

    const paren = parseClozeSegments("Don't lose (one's) composure under stress.", "(one's)");
    expect(paren.mode).toBe('auto');
    expect(paren.blankCount).toBe(1);

    expect(escapeRegExp('a+b?(c)[d]{e}')).toBe('a\\+b\\?\\(c\\)\\[d\\]\\{e\\}');
  });

  it('CLZ-03: guards auto-regex fallback when targetTerm exceeds 120 chars', () => {
    const longTerm = 'a'.repeat(125);
    const sentence = `Prefix ${longTerm} suffix.`;
    const res = parseClozeSegments(sentence, longTerm);
    expect(res.mode).toBe('none');
    expect(res.blankCount).toBe(0);
    expect(res.segments).toEqual([{ text: sentence, isBlank: false }]);
  });

  it('CLZ-04: treats XSS-like strings as literal plain text tokens', () => {
    const payload = '<img src=x onerror=alert(1)>';
    const res = parseClozeSegments(`Sample {{${payload}}} example.`, 'sample');
    expect(res.mode).toBe('explicit');
    expect(res.segments[1]).toEqual({ text: payload, isBlank: true });
  });

  it('CLZ-05: normalizes NFC while preserving Vietnamese diacritic contrast and splits lists', () => {
    const nfc = 'hào phóng'.normalize('NFC');
    const nfd = 'hào phóng'.normalize('NFD');
    expect(normalizeForCompare(nfc)).toBe(normalizeForCompare(nfd));
    expect(normalizeForCompare('hào')).not.toBe(normalizeForCompare('hảo'));

    expect(splitListField('ubiquitous presence; increasingly ubiquitous | ubiquitous tech; ')).toEqual([
      'ubiquitous presence',
      'increasingly ubiquitous',
      'ubiquitous tech',
    ]);
    expect(splitTagsInput('Destination C2, Academic; academic | Unit 4')).toEqual([
      'Destination C2',
      'Academic',
      'Unit 4',
    ]);
  });
});
