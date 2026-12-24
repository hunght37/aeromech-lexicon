import { describe, expect, it } from 'vitest';
import { normalizeForCompare, splitListField, splitTagsInput } from '@/core/text';

describe('text helpers', () => {
  it('TXT-01: normalizes NFC/NFD symmetrically while preserving Vietnamese diacritic contrast', () => {
    const nfc = 'lực nâng khí động'.normalize('NFC');
    const nfd = 'lực nâng khí động'.normalize('NFD');
    expect(normalizeForCompare(`  ${nfc}   `)).toBe(normalizeForCompare(nfd));
    expect(normalizeForCompare('Lực  Nâng')).toBe('lực nâng');
    expect(normalizeForCompare('hào')).not.toBe(normalizeForCompare('hảo'));
  });

  it('TXT-02: splits list fields on semicolon or pipe and strips empty segments', () => {
    expect(splitListField('lift coefficient; wing loading | aerodynamic lift;  ')).toEqual([
      'lift coefficient',
      'wing loading',
      'aerodynamic lift',
    ]);
    expect(splitListField('')).toEqual([]);
  });

  it('TXT-03: splits and deduplicates tags case-insensitively while collapsing whitespace', () => {
    expect(splitTagsInput('ME3041, Aerodynamics; aerodynamics | Fluid   Mechanics, ')).toEqual([
      'ME3041',
      'Aerodynamics',
      'Fluid Mechanics',
    ]);
    expect(splitTagsInput('')).toEqual([]);
  });
});
