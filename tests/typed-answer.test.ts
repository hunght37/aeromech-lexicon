import { describe, expect, it } from 'vitest';
import { checkTypedAnswer } from '@/core/typed-answer';

describe('checkTypedAnswer', () => {
  it('TYPED-01: accepts exact match and collapses surrounding/repeated whitespace', () => {
    const exact = checkTypedAnswer('lift force', 'lift force');
    expect(exact.isExact).toBe(true);
    expect(exact.caseDiffers).toBe(false);
    expect(exact.diff).toEqual([{ text: 'lift force', status: 'match' }]);

    const ws = checkTypedAnswer('  lift   force  ', 'lift force');
    expect(ws.isExact).toBe(true);
    expect(ws.caseDiffers).toBe(false);
    expect(ws.submitted).toBe('lift force');
    expect(ws.expected).toBe('lift force');
  });

  it('TYPED-02: matches case-insensitively and flags caseDiffers accurately', () => {
    const res = checkTypedAnswer('Mach NUMBER', 'Mach number');
    expect(res.isExact).toBe(true);
    expect(res.caseDiffers).toBe(true);
    expect(res.expected).toBe('Mach number');
    expect(res.submitted).toBe('Mach NUMBER');
    expect(res.diff).toEqual([{ text: 'Mach NUMBER', status: 'match' }]);
  });

  it('TYPED-03: normalizes NFC/NFD Vietnamese diacritics and compares Greek symbols strictly', () => {
    const nfc = 'lực nâng khí động';
    const nfd = nfc.normalize('NFD');
    const vn = checkTypedAnswer(nfd, nfc);
    expect(vn.isExact).toBe(true);
    expect(vn.caseDiffers).toBe(false);

    const greekExact = checkTypedAnswer('ρ v η α', 'ρ v η α');
    expect(greekExact.isExact).toBe(true);

    const greekWrong = checkTypedAnswer('p v η α', 'ρ v η α');
    expect(greekWrong.isExact).toBe(false);
    expect(greekWrong.diff).toEqual([
      { text: 'p', status: 'wrong' },
      { text: 'ρ', status: 'missing' },
      { text: ' v η α', status: 'match' },
    ]);
  });

  it('TYPED-04: enforces apostrophe, hyphen, and punctuation sensitivity', () => {
    const apostrophe = checkTypedAnswer("Bernoullis principle", "Bernoulli's principle");
    expect(apostrophe.isExact).toBe(false);
    expect(apostrophe.diff).toEqual([
      { text: 'Bernoulli', status: 'match' },
      { text: "'", status: 'missing' },
      { text: 's principle', status: 'match' },
    ]);

    const hyphen = checkTypedAnswer('skin friction', 'skin-friction');
    expect(hyphen.isExact).toBe(false);
    expect(hyphen.diff).toEqual([
      { text: 'skin', status: 'match' },
      { text: ' ', status: 'wrong' },
      { text: '-', status: 'missing' },
      { text: 'friction', status: 'match' },
    ]);
  });

  it('TYPED-05: produces clean grouped diffs for missing, extra, and wrong characters', () => {
    const missing = checkTypedAnswer('lamnar', 'laminar');
    expect(missing.isExact).toBe(false);
    expect(missing.diff).toEqual([
      { text: 'lam', status: 'match' },
      { text: 'i', status: 'missing' },
      { text: 'nar', status: 'match' },
    ]);

    const extra = checkTypedAnswer('laminarr', 'laminar');
    expect(extra.isExact).toBe(false);
    expect(extra.diff).toEqual([
      { text: 'laminar', status: 'match' },
      { text: 'r', status: 'extra' },
    ]);

    const wrong = checkTypedAnswer('laminor', 'laminar');
    expect(wrong.isExact).toBe(false);
    expect(wrong.diff).toEqual([
      { text: 'lamin', status: 'match' },
      { text: 'o', status: 'wrong' },
      { text: 'a', status: 'missing' },
      { text: 'r', status: 'match' },
    ]);
  });

  it('TYPED-06: handles empty strings and very long inputs safely without quadratic hang', () => {
    expect(checkTypedAnswer('', 'lift').diff).toEqual([{ text: 'lift', status: 'missing' }]);
    expect(checkTypedAnswer('lift', '').diff).toEqual([{ text: 'lift', status: 'extra' }]);

    const expected = `pre-${'a'.repeat(260)}-${'b'.repeat(260)}-post`;
    const submitted = `pre-${'x'.repeat(260)}-${'y'.repeat(260)}-post`;
    const res = checkTypedAnswer(submitted, expected);
    expect(res.isExact).toBe(false);
    expect(res.diff[0]).toEqual({ text: 'pre-', status: 'match' });
    expect(res.diff[res.diff.length - 1]).toEqual({ text: '-post', status: 'match' });
    expect(res.diff.some((p) => p.status === 'wrong')).toBe(true);
    expect(res.diff.some((p) => p.status === 'missing')).toBe(true);
  });

  it('TYPED-07: keeps combining physics accents intact in a single grapheme diff unit', () => {
    const vDot = checkTypedAnswer('v', 'v\u0307');
    expect(vDot.isExact).toBe(false);
    expect(vDot.diff).toEqual([
      { text: 'v', status: 'wrong' },
      { text: 'v\u0307', status: 'missing' },
    ]);

    const rhoBar = checkTypedAnswer('\u03C1\u0304', '\u03C1');
    expect(rhoBar.isExact).toBe(false);
    expect(rhoBar.diff).toEqual([
      { text: '\u03C1\u0304', status: 'wrong' },
      { text: '\u03C1', status: 'missing' },
    ]);

    const pAccent = checkTypedAnswer('p\u0304', 'p\u0302');
    expect(pAccent.isExact).toBe(false);
    expect(pAccent.diff).toEqual([
      { text: 'p\u0304', status: 'wrong' },
      { text: 'p\u0302', status: 'missing' },
    ]);
  });

  it('TYPED-08: treats whitespace-only strings as equal empty strings and handles dotted I casing', () => {
    const wsOnly = checkTypedAnswer('   ', '  ');
    expect(wsOnly.isExact).toBe(true);
    expect(wsOnly.caseDiffers).toBe(false);
    expect(wsOnly.submitted).toBe('');
    expect(wsOnly.expected).toBe('');
    expect(wsOnly.diff).toEqual([]);

    const dottedI = checkTypedAnswer('\u0130x', 'i\u0307y');
    expect(dottedI.isExact).toBe(false);
    expect(dottedI.diff).toEqual([
      { text: '\u0130', status: 'match' },
      { text: 'x', status: 'wrong' },
      { text: 'y', status: 'missing' },
    ]);
  });

  it('TYPED-09: folds Greek final sigma consistently for exact matching and diffing', () => {
    const upperFinal = checkTypedAnswer('ΟΣ', 'ος');
    expect(upperFinal.isExact).toBe(true);
    expect(upperFinal.caseDiffers).toBe(true);

    const diffFinal = checkTypedAnswer('ΟΣ x', 'ος y');
    expect(diffFinal.isExact).toBe(false);
    expect(diffFinal.diff).toEqual([
      { text: 'ΟΣ ', status: 'match' },
      { text: 'x', status: 'wrong' },
      { text: 'y', status: 'missing' },
    ]);

    const sigmaPair = checkTypedAnswer('ος', 'οσ');
    expect(sigmaPair.isExact).toBe(true);
    expect(sigmaPair.caseDiffers).toBe(true);
  });

  it('TYPED-10: strips invisible PDF formatting characters while preserving ZWJ emoji sequences', () => {
    const hiddenNoSpace = checkTypedAnswer('lift\u200Bforce', 'lift force');
    expect(hiddenNoSpace.isExact).toBe(false);
    expect(hiddenNoSpace.submitted).toBe('liftforce');
    expect(hiddenNoSpace.diff).toEqual([
      { text: 'lift', status: 'match' },
      { text: ' ', status: 'missing' },
      { text: 'force', status: 'match' },
    ]);

    const hiddenWithSpace = checkTypedAnswer('lift\u200B force', 'lift force');
    expect(hiddenWithSpace.isExact).toBe(true);
    expect(hiddenWithSpace.submitted).toBe('lift force');

    const softHyphen = checkTypedAnswer('ae\u00ADro\u00ADdynamic', 'aerodynamic');
    expect(softHyphen.isExact).toBe(true);
    expect(softHyphen.submitted).toBe('aerodynamic');

    const bidiBom = checkTypedAnswer('\u200E\u200F\uFEFFlift', 'lift');
    expect(bidiBom.isExact).toBe(true);
    expect(bidiBom.submitted).toBe('lift');

    const splitAcute = checkTypedAnswer('a\u200B\u0301', 'á');
    expect(splitAcute.isExact).toBe(true);
    expect(splitAcute.submitted).toBe('á');
    expect(splitAcute.expected).toBe('á');
    expect(splitAcute.diff).toEqual([{ text: 'á', status: 'match' }]);

    const splitCircumflexAcute = checkTypedAnswer('e\u200B\u0302\u0301', 'ế');
    expect(splitCircumflexAcute.isExact).toBe(true);
    expect(splitCircumflexAcute.submitted).toBe('ế');
    expect(splitCircumflexAcute.expected).toBe('ế');
    expect(splitCircumflexAcute.diff).toEqual([{ text: 'ế', status: 'match' }]);

    const splitDotCircumflex = checkTypedAnswer('a\u0323\u200B\u0302', 'ậ');
    expect(splitDotCircumflex.isExact).toBe(true);
    expect(splitDotCircumflex.submitted).toBe('ậ');
    expect(splitDotCircumflex.expected).toBe('ậ');
    expect(splitDotCircumflex.diff).toEqual([{ text: 'ậ', status: 'match' }]);

    const onlyZwsp = checkTypedAnswer('\u200B\u200B', '  ');
    expect(onlyZwsp.isExact).toBe(true);
    expect(onlyZwsp.submitted).toBe('');
    expect(onlyZwsp.expected).toBe('');
    expect(onlyZwsp.diff).toEqual([]);

    const zwjExact = checkTypedAnswer('👨‍🚀', '👨‍🚀');
    expect(zwjExact.isExact).toBe(true);
    expect(zwjExact.submitted).toBe('👨‍🚀');
    expect(zwjExact.submitted).toContain('\u200D');

    const zwjMismatch = checkTypedAnswer('👨‍🚀 x', '👨 y');
    expect(zwjMismatch.isExact).toBe(false);
    expect(zwjMismatch.submitted).toBe('👨‍🚀 x');
    expect(zwjMismatch.diff).toEqual([
      { text: '👨‍🚀', status: 'wrong' },
      { text: '👨', status: 'missing' },
      { text: ' ', status: 'match' },
      { text: 'x', status: 'wrong' },
      { text: 'y', status: 'missing' },
    ]);
  });
});
