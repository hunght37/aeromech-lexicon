import { describe, expect, it } from 'vitest';
import { buildTypedHint, checkTypedAnswer } from '@/core/typed-answer';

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

  it('TYPED-11: buildTypedHint never exposes the full answer on empty or very short terms', () => {
    expect(buildTypedHint('', 1)).toEqual({
      level: 1,
      maxLevel: 1,
      hintText: '',
      revealedCount: 0,
      totalMaskables: 0,
      canRevealMore: false,
    });
    expect(buildTypedHint('   ', 3).hintText).toBe('');

    const single = buildTypedHint('α', 1);
    expect(single).toEqual({
      level: 1,
      maxLevel: 1,
      hintText: '_',
      revealedCount: 0,
      totalMaskables: 1,
      canRevealMore: false,
    });

    const two = buildTypedHint('Re', 1);
    expect(two).toEqual({
      level: 1,
      maxLevel: 1,
      hintText: 'R_',
      revealedCount: 1,
      totalMaskables: 2,
      canRevealMore: false,
    });

    const three = buildTypedHint('yaw', 2);
    expect(three).toEqual({
      level: 1,
      maxLevel: 1,
      hintText: 'y__',
      revealedCount: 1,
      totalMaskables: 3,
      canRevealMore: false,
    });

    const fourL1 = buildTypedHint('lift', 1);
    expect(fourL1).toEqual({
      level: 1,
      maxLevel: 2,
      hintText: 'l___',
      revealedCount: 1,
      totalMaskables: 4,
      canRevealMore: true,
    });
    const fourL2 = buildTypedHint('lift', 2);
    expect(fourL2).toEqual({
      level: 2,
      maxLevel: 2,
      hintText: 'li__',
      revealedCount: 2,
      totalMaskables: 4,
      canRevealMore: false,
    });
  });

  it('TYPED-12: buildTypedHint prioritizes word starts after space, hyphen, slash but not apostrophe', () => {
    expect(buildTypedHint('lift force', 1).hintText).toBe('l___ _____');
    expect(buildTypedHint('lift force', 2).hintText).toBe('l___ f____');
    expect(buildTypedHint('lift force', 3).hintText).toBe('li__ f____');

    const bernoulli = buildTypedHint("Bernoulli's principle", 2);
    expect(bernoulli.hintText).toBe("B________'_ p________");
    expect(bernoulli.revealedCount).toBe(2);

    const hyphenated = buildTypedHint('skin-friction drag', 3);
    expect(hyphenated.hintText).toBe('s___-f_______ d___');
    expect(hyphenated.revealedCount).toBe(3);

    const slashed = buildTypedHint('lift/drag', 2);
    expect(slashed.hintText).toBe('l___/d___');
  });

  it('TYPED-13: buildTypedHint keeps combining physics accents, Vietnamese NFC, invisible chars, and ZWJ emojis intact', () => {
    const vDot = buildTypedHint('v\u0307 x', 1);
    expect(vDot.totalMaskables).toBe(2);
    expect(vDot.hintText).toBe('v\u0307 _');

    const vn = buildTypedHint('lực nâng', 2);
    expect(vn.hintText).toBe('l__ n___');
    expect(vn.totalMaskables).toBe(7);

    const hidden = buildTypedHint('  laminar\u200B  flow  ', 2);
    expect(hidden.hintText).toBe('l______ f___');
    expect(hidden.totalMaskables).toBe(11);

    const splitAcute = buildTypedHint('e\u200B\u0301 x', 1);
    expect(splitAcute.totalMaskables).toBe(2);
    expect(splitAcute.hintText).toBe('é _');

    const emoji = buildTypedHint('👨‍🚀 x', 1);
    expect(emoji.hintText).toBe('👨‍🚀 _');
    expect(emoji.totalMaskables).toBe(1);
    expect(emoji.revealedCount).toBe(0);
  });

  it('TYPED-14: buildTypedHint safely clamps invalid, fractional, negative, and oversized level values', () => {
    for (const rawLevel of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const res = buildTypedHint('aerodynamic', rawLevel);
      expect(res.level).toBe(1);
      expect(res.maxLevel).toBe(3);
      expect(res.revealedCount).toBe(1);
      expect(res.revealedCount).toBeLessThan(res.totalMaskables);
    }

    const frac = buildTypedHint('aerodynamic', 2.8);
    expect(frac.level).toBe(2);
    expect(frac.revealedCount).toBe(2);

    const huge = buildTypedHint('aerodynamic', 99);
    expect(huge.level).toBe(3);
    expect(huge.revealedCount).toBe(3);
    expect(huge.canRevealMore).toBe(false);
    expect(huge.revealedCount).toBeLessThan(huge.totalMaskables);
  });
});
