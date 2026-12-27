import { MAX_CELL_LENGTH } from './types';

export type PosCode = 'v.' | 'n.' | 'adj.' | 'adv.';

export interface PosOption {
  readonly code: PosCode;
  readonly labelVi: string;
}

export const POS_OPTIONS: ReadonlyArray<PosOption> = [
  { code: 'v.', labelVi: 'Động từ' },
  { code: 'n.', labelVi: 'Danh từ' },
  { code: 'adj.', labelVi: 'Tính từ' },
  { code: 'adv.', labelVi: 'Trạng từ' },
];

const POS_ALIAS_TO_CODE = new Map<string, PosCode>([
  ['v', 'v.'],
  ['v.', 'v.'],
  ['verb', 'v.'],
  ['động từ'.normalize('NFC'), 'v.'],
  ['n', 'n.'],
  ['n.', 'n.'],
  ['noun', 'n.'],
  ['danh từ'.normalize('NFC'), 'n.'],
  ['adj', 'adj.'],
  ['adj.', 'adj.'],
  ['adjective', 'adj.'],
  ['tính từ'.normalize('NFC'), 'adj.'],
  ['adv', 'adv.'],
  ['adv.', 'adv.'],
  ['adverb', 'adv.'],
  ['trạng từ'.normalize('NFC'), 'adv.'],
]);

function normalizePosKey(token: string): string {
  return token.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function clampToMaxCellLength(value: string): string {
  if (value.length <= MAX_CELL_LENGTH) return value;
  const last = value.charCodeAt(MAX_CELL_LENGTH - 1);
  return last >= 0xd800 && last <= 0xdbff
    ? value.slice(0, MAX_CELL_LENGTH - 1)
    : value.slice(0, MAX_CELL_LENGTH);
}

/**
 * Splits a free-text part-of-speech field on `,`, `;`, or `|` only (preserving `/`
 * inside custom labels such as `n./v.`, dots inside `n. phr.`, and original casing).
 */
export function splitPosTokens(raw: string): string[] {
  if (!raw) return [];
  const tokens: string[] = [];
  for (const part of raw.split(/[,;|]/)) {
    const cleaned = part.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (cleaned.length > 0) {
      tokens.push(cleaned);
    }
  }
  return tokens;
}

/**
 * Maps an exact normalized token to one of the 4 canonical PosCode values, or null.
 * Uses a Map lookup so substring matches and prototype keys never match falsely.
 */
export function resolvePosCode(token: string): PosCode | null {
  return POS_ALIAS_TO_CODE.get(normalizePosKey(token)) ?? null;
}

/**
 * Returns the set of canonical part-of-speech codes currently present in `raw`.
 */
export function parsePosSelection(raw: string): ReadonlySet<PosCode> {
  const selected = new Set<PosCode>();
  for (const token of splitPosTokens(raw)) {
    const code = resolvePosCode(token);
    if (code !== null) {
      selected.add(code);
    }
  }
  return selected;
}

/**
 * Toggles a canonical part-of-speech code while keeping custom tokens, avoiding
 * unnecessary reformatting on no-ops, and enforcing MAX_CELL_LENGTH on every branch.
 */
export function togglePosToken(currentPos: string, code: PosCode, checked: boolean): string {
  const clamped = clampToMaxCellLength(currentPos);
  const tokens = splitPosTokens(currentPos);

  if (checked) {
    if (tokens.some((token) => resolvePosCode(token) === code)) {
      return clamped;
    }
    const next = tokens.length > 0 ? `${tokens.join(', ')}, ${code}` : code;
    if (next.length > MAX_CELL_LENGTH) {
      return clamped;
    }
    return next;
  }

  const filtered = tokens.filter((token) => resolvePosCode(token) !== code);
  if (filtered.length === tokens.length) {
    return clamped;
  }
  if (filtered.length === 0) {
    return '';
  }
  let result = '';
  for (const token of filtered) {
    const candidate = result ? `${result}, ${token}` : token;
    if (candidate.length > MAX_CELL_LENGTH) {
      break;
    }
    result = candidate;
  }
  return result || clampToMaxCellLength(filtered[0] ?? '');
}
