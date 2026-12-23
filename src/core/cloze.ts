export interface ClozeSegment {
  text: string;
  isBlank: boolean;
}

export type ClozeMode = 'explicit' | 'auto' | 'none';

export interface ClozeParseResult {
  segments: ClozeSegment[];
  mode: ClozeMode;
  blankCount: number;
}

const MAX_AUTO_MATCH_LENGTH = 120;
const EXPLICIT_CLOZE_PATTERN = /\{\{([^{}]+)\}\}/g;

export function normalizeForCompare(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function splitListField(value: string): string[] {
  if (!value) return [];
  return value
    .split(/[;|]/)
    .map((part) => part.normalize('NFC').trim())
    .filter((part) => part.length > 0);
}

export function splitTagsInput(value: string): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of value.split(/[,;|]/)) {
    const clean = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWordLike(char: string): boolean {
  return /[\p{L}\p{N}_]/u.test(char);
}

function hasCleanBoundaries(source: string, start: number, end: number, needle: string): boolean {
  const firstChar = needle.charAt(0);
  const lastChar = needle.charAt(needle.length - 1);

  if (firstChar && isWordLike(firstChar) && start > 0) {
    const prev = source.charAt(start - 1);
    if (isWordLike(prev)) return false;
  }

  if (lastChar && isWordLike(lastChar) && end < source.length) {
    const next = source.charAt(end);
    if (isWordLike(next)) return false;
  }

  return true;
}

export function parseClozeSegments(example: string, targetTerm: string): ClozeParseResult {
  const source = example.normalize('NFC').trim();
  if (!source) {
    return { segments: [], mode: 'none', blankCount: 0 };
  }

  // 1. Explicit {{cloze}} markers take priority
  const explicitSegments: ClozeSegment[] = [];
  let cursor = 0;
  let explicitCount = 0;
  EXPLICIT_CLOZE_PATTERN.lastIndex = 0;

  let match: RegExpExecArray | null = EXPLICIT_CLOZE_PATTERN.exec(source);
  while (match !== null) {
    const start = match.index;
    const full = match[0];
    const inner = (match[1] ?? '').trim();
    if (inner.length > 0) {
      if (start > cursor) {
        explicitSegments.push({ text: source.slice(cursor, start), isBlank: false });
      }
      explicitSegments.push({ text: inner, isBlank: true });
      explicitCount += 1;
      cursor = start + full.length;
    }
    match = EXPLICIT_CLOZE_PATTERN.exec(source);
  }

  if (explicitCount > 0) {
    if (cursor < source.length) {
      explicitSegments.push({ text: source.slice(cursor), isBlank: false });
    }
    return { segments: explicitSegments, mode: 'explicit', blankCount: explicitCount };
  }

  // 2. Auto-mask fallback using flat, escaped regex (guard length to avoid pathological work)
  const cleanTarget = targetTerm.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (cleanTarget.length === 0 || cleanTarget.length > MAX_AUTO_MATCH_LENGTH) {
    return { segments: [{ text: source, isBlank: false }], mode: 'none', blankCount: 0 };
  }

  const escapedParts = cleanTarget.split(' ').map((part) => escapeRegExp(part));
  const patternText = escapedParts.join('\\s+');
  let regex: RegExp;
  try {
    regex = new RegExp(patternText, 'gi');
  } catch {
    return { segments: [{ text: source, isBlank: false }], mode: 'none', blankCount: 0 };
  }

  const autoSegments: ClozeSegment[] = [];
  let autoCursor = 0;
  let autoCount = 0;

  let autoMatch: RegExpExecArray | null = regex.exec(source);
  while (autoMatch !== null) {
    const found = autoMatch[0];
    const start = autoMatch.index;
    const end = start + found.length;

    if (found.length === 0) {
      regex.lastIndex += 1;
      autoMatch = regex.exec(source);
      continue;
    }

    if (hasCleanBoundaries(source, start, end, cleanTarget)) {
      if (start > autoCursor) {
        autoSegments.push({ text: source.slice(autoCursor, start), isBlank: false });
      }
      autoSegments.push({ text: found, isBlank: true });
      autoCount += 1;
      autoCursor = end;
    }

    autoMatch = regex.exec(source);
  }

  if (autoCount > 0) {
    if (autoCursor < source.length) {
      autoSegments.push({ text: source.slice(autoCursor), isBlank: false });
    }
    return { segments: autoSegments, mode: 'auto', blankCount: autoCount };
  }

  return { segments: [{ text: source, isBlank: false }], mode: 'none', blankCount: 0 };
}
