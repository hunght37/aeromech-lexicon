export type TypedDiffStatus = 'match' | 'wrong' | 'missing' | 'extra';

export interface TypedDiffPart {
  text: string;
  status: TypedDiffStatus;
}

export interface TypedAnswerResult {
  isExact: boolean;
  caseDiffers: boolean;
  expected: string;
  submitted: string;
  diff: TypedDiffPart[];
}

const MAX_DP_CELLS = 40_000;

const graphemeSegmenter: Intl.Segmenter | null =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function splitGraphemes(value: string): string[] {
  if (!graphemeSegmenter) {
    return Array.from(value);
  }
  return Array.from(graphemeSegmenter.segment(value), (seg) => seg.segment);
}

const INVISIBLE_FORMAT_RE = /[\u00AD\u200B\u200E\u200F\uFEFF]/g;

export function normalizeTypedAnswer(value: string): string {
  return value
    .replace(INVISIBLE_FORMAT_RE, '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ');
}

function appendPart(parts: TypedDiffPart[], text: string, status: TypedDiffStatus): void {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last && last.status === status) {
    last.text += text;
    return;
  }
  parts.push({ text, status });
}

function foldForCompare(value: string): string {
  return value.toLowerCase().replace(/ς/g, 'σ');
}

function charsEqualIgnoreCase(a: string, b: string): boolean {
  return a === b || foldForCompare(a) === foldForCompare(b);
}

function appendMismatchHunk(parts: TypedDiffPart[], subText: string, expText: string): void {
  if (subText && expText) {
    appendPart(parts, subText, 'wrong');
    appendPart(parts, expText, 'missing');
  } else if (subText) {
    appendPart(parts, subText, 'extra');
  } else if (expText) {
    appendPart(parts, expText, 'missing');
  }
}

function computeMiddleDiff(subMid: readonly string[], expMid: readonly string[]): TypedDiffPart[] {
  const m = subMid.length;
  const n = expMid.length;
  const parts: TypedDiffPart[] = [];

  if (m === 0 || n === 0) {
    appendMismatchHunk(parts, subMid.join(''), expMid.join(''));
    return parts;
  }

  // Cap DP table size to guarantee bounded memory and time on very long inputs.
  if ((m + 1) * (n + 1) > MAX_DP_CELLS) {
    appendMismatchHunk(parts, subMid.join(''), expMid.join(''));
    return parts;
  }

  const width = n + 1;
  const dp = new Int32Array((m + 1) * width);

  for (let i = m - 1; i >= 0; i -= 1) {
    const chA = subMid[i]!;
    const rowOffset = i * width;
    const nextRowOffset = (i + 1) * width;
    for (let j = n - 1; j >= 0; j -= 1) {
      if (charsEqualIgnoreCase(chA, expMid[j]!)) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1]! + 1;
      } else {
        const down = dp[nextRowOffset + j]!;
        const right = dp[rowOffset + j + 1]!;
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  let i = 0;
  let j = 0;
  let subBuf = '';
  let expBuf = '';

  const flushBuffers = (): void => {
    appendMismatchHunk(parts, subBuf, expBuf);
    subBuf = '';
    expBuf = '';
  };

  while (i < m && j < n) {
    const chA = subMid[i]!;
    const chB = expMid[j]!;
    if (charsEqualIgnoreCase(chA, chB)) {
      flushBuffers();
      appendPart(parts, chA, 'match');
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * width + j]! >= dp[i * width + j + 1]!) {
      subBuf += chA;
      i += 1;
    } else {
      expBuf += chB;
      j += 1;
    }
  }

  while (i < m) {
    subBuf += subMid[i]!;
    i += 1;
  }
  while (j < n) {
    expBuf += expMid[j]!;
    j += 1;
  }
  flushBuffers();

  return parts;
}

export function checkTypedAnswer(submitted: string, expected: string): TypedAnswerResult {
  const normSub = normalizeTypedAnswer(submitted);
  const normExp = normalizeTypedAnswer(expected);
  const isExact = foldForCompare(normSub) === foldForCompare(normExp);
  const caseDiffers = isExact && normSub !== normExp;

  if (isExact) {
    return {
      isExact: true,
      caseDiffers,
      expected: normExp,
      submitted: normSub,
      diff: normSub.length > 0 ? [{ text: normSub, status: 'match' }] : [],
    };
  }

  const subChars = splitGraphemes(normSub);
  const expChars = splitGraphemes(normExp);

  let prefixLen = 0;
  const minLen = Math.min(subChars.length, expChars.length);
  while (prefixLen < minLen && charsEqualIgnoreCase(subChars[prefixLen]!, expChars[prefixLen]!)) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    charsEqualIgnoreCase(
      subChars[subChars.length - 1 - suffixLen]!,
      expChars[expChars.length - 1 - suffixLen]!,
    )
  ) {
    suffixLen += 1;
  }

  const parts: TypedDiffPart[] = [];
  if (prefixLen > 0) {
    appendPart(parts, subChars.slice(0, prefixLen).join(''), 'match');
  }

  const midParts = computeMiddleDiff(
    subChars.slice(prefixLen, subChars.length - suffixLen),
    expChars.slice(prefixLen, expChars.length - suffixLen),
  );
  for (const part of midParts) {
    appendPart(parts, part.text, part.status);
  }

  if (suffixLen > 0) {
    appendPart(parts, subChars.slice(subChars.length - suffixLen).join(''), 'match');
  }

  return {
    isExact: false,
    caseDiffers: false,
    expected: normExp,
    submitted: normSub,
    diff: parts,
  };
}
