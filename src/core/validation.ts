import { splitTagsInput } from './text';
import { clampEaseFactor, clampIntervalDays, MAX_INTERVAL_DAYS } from './srs';
import type {
  AppState,
  BulkCardAction,
  Card,
  CardContentInput,
  CardFieldKey,
  CardState,
  CardType,
  Deck,
  PronunciationAccent,
  Rating,
  ReviewLog,
  ReviewLogSnapshot,
  SpeechRate,
  StudyMode,
  StudySettings,
  ThemeMode,
} from './types';
import {
  CARD_FIELD_META,
  CARD_TYPE_ORDER,
  DEFAULT_SETTINGS,
  MAX_BACKUP_BYTES,
  MAX_BULK_CARD_IDS,
  MAX_CELL_LENGTH,
  MAX_IMPORT_GENERATED_CARDS,
  MAX_TAGS_PER_CARD,
  MAX_TAG_LENGTH,
  SCHEMA_VERSION,
  VALID_SPEECH_RATES,
} from './types';

export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const VALID_CARD_STATES: ReadonlySet<string> = new Set([
  'new',
  'learning',
  'review',
  'relearning',
]);
export const VALID_CARD_TYPES: ReadonlySet<string> = new Set(CARD_TYPE_ORDER);
const VALID_RATINGS: ReadonlySet<number> = new Set([1, 2, 3, 4]);
const VALID_ACCENTS: ReadonlySet<string> = new Set(['en-GB', 'en-US']);
export const VALID_SPEECH_RATES_SET: ReadonlySet<number> = new Set(VALID_SPEECH_RATES);
const VALID_THEMES: ReadonlySet<string> = new Set(['light', 'dark', 'system']);
const VALID_MODES: ReadonlySet<string> = new Set(['standard', 'reverse']);
const VALID_BULK_ACTIONS: ReadonlySet<string> = new Set([
  'setCardType',
  'moveToDeck',
  'suspend',
  'unsuspend',
  'resetSrs',
  'delete',
]);
const VALID_FIELD_KEYS: ReadonlySet<string> = new Set(CARD_FIELD_META.map((f) => f.key));

export function isSpeechRate(value: unknown): value is SpeechRate {
  return typeof value === 'number' && Number.isFinite(value) && VALID_SPEECH_RATES_SET.has(value);
}

export function normalizeSpeechRate(value: unknown): SpeechRate {
  return isSpeechRate(value) ? value : DEFAULT_SETTINGS.speechRate;
}

export const MAX_DECK_NAME_LENGTH = 120;
export const MAX_DECK_DESC_LENGTH = 500;
export const MAX_ID_LENGTH = 120;
export const MAX_OBJECT_DEPTH = 32;
export const MAX_BACKUP_DECKS = 1000;
export const MAX_BACKUP_CARDS = 50_000;
export const MAX_BACKUP_LOGS = 200_000;

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function hasDangerousObjectKey(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;

  const seen = new WeakSet<object>();
  const stack: Array<{ node: object; depth: number }> = [{ node: value, depth: 0 }];

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.depth > MAX_OBJECT_DEPTH) return true;
    if (seen.has(current.node)) continue;
    seen.add(current.node);

    if (Array.isArray(current.node)) {
      for (const item of current.node) {
        if (typeof item === 'object' && item !== null) {
          if (current.depth + 1 > MAX_OBJECT_DEPTH) return true;
          stack.push({ node: item, depth: current.depth + 1 });
        }
      }
      continue;
    }

    for (const key of Object.keys(current.node)) {
      if (FORBIDDEN_KEYS.has(key)) return true;
      const descriptor = Object.getOwnPropertyDescriptor(current.node, key);
      const child = descriptor?.value;
      if (typeof child === 'object' && child !== null) {
        if (current.depth + 1 > MAX_OBJECT_DEPTH) return true;
        stack.push({ node: child, depth: current.depth + 1 });
      }
    }
  }

  return false;
}

export function parseJsonSafe(raw: string): ValidationResult<unknown> {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, error: 'Dữ liệu JSON trống.' };
  }
  let forbiddenFound = false;
  try {
    const parsed: unknown = JSON.parse(raw, (key, val: unknown) => {
      if (key !== '' && FORBIDDEN_KEYS.has(key)) {
        forbiddenFound = true;
        return undefined;
      }
      return val;
    });
    if (forbiddenFound) {
      return { ok: false, error: 'Dữ liệu JSON chứa khóa không an toàn.' };
    }
    return { ok: true, value: parsed };
  } catch {
    return { ok: false, error: 'Định dạng JSON không hợp lệ.' };
  }
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.normalize('NFC').trim().slice(0, maxLength);
}

function normalizeTags(raw: unknown): ValidationResult<string[]> {
  let list: string[];
  if (Array.isArray(raw)) {
    list = [];
    for (const item of raw) {
      if (typeof item !== 'string') {
        return { ok: false, error: 'Danh sách thẻ (tags) phải là chuỗi văn bản.' };
      }
      const clean = item.normalize('NFC').trim().replace(/\s+/g, ' ');
      if (clean) list.push(clean);
    }
  } else if (typeof raw === 'string') {
    list = splitTagsInput(raw);
  } else if (raw === undefined || raw === null) {
    return { ok: true, value: [] };
  } else {
    return { ok: false, error: 'Trường tags không hợp lệ.' };
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const tag of list) {
    const trimmed = tag.slice(0, MAX_TAG_LENGTH);
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    deduped.push(trimmed);
    if (deduped.length >= MAX_TAGS_PER_CARD) break;
  }
  return { ok: true, value: deduped };
}

export function validateId(raw: unknown, label: string = 'ID'): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: `${label} không hợp lệ.` };
  }
  const clean = raw.trim();
  if (clean.length === 0 || clean.length > MAX_ID_LENGTH) {
    return { ok: false, error: `${label} không hợp lệ.` };
  }
  if (FORBIDDEN_KEYS.has(clean)) {
    return { ok: false, error: `${label} chứa giá trị không được phép.` };
  }
  return { ok: true, value: clean };
}

export function validateDeckCreate(
  raw: unknown,
): ValidationResult<{ name: string; description: string }> {
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Dữ liệu bộ thẻ không hợp lệ.' };
  }
  const name = cleanText(raw['name'], MAX_DECK_NAME_LENGTH);
  if (!name) {
    return { ok: false, error: 'Vui lòng nhập tên bộ thẻ.' };
  }
  if ('description' in raw && raw['description'] !== undefined && typeof raw['description'] !== 'string') {
    return { ok: false, error: 'Mô tả bộ thẻ phải là văn bản.' };
  }
  const description = raw['description'] === undefined ? '' : cleanText(raw['description'], MAX_DECK_DESC_LENGTH);
  return { ok: true, value: { name, description } };
}

export function validateDeckUpdate(
  raw: unknown,
): ValidationResult<{ name?: string; description?: string }> {
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Dữ liệu cập nhật bộ thẻ không hợp lệ.' };
  }
  const patch: { name?: string; description?: string } = {};
  if ('name' in raw && raw['name'] !== undefined) {
    const name = cleanText(raw['name'], MAX_DECK_NAME_LENGTH);
    if (!name) {
      return { ok: false, error: 'Tên bộ thẻ không được để trống.' };
    }
    patch.name = name;
  }
  if ('description' in raw && raw['description'] !== undefined) {
    if (typeof raw['description'] !== 'string') {
      return { ok: false, error: 'Mô tả bộ thẻ phải là văn bản.' };
    }
    patch.description = cleanText(raw['description'], MAX_DECK_DESC_LENGTH);
  }
  if (patch.name === undefined && patch.description === undefined) {
    return { ok: false, error: 'Không có thay đổi nào để cập nhật.' };
  }
  return { ok: true, value: patch };
}

function readOptionalTextField(
  raw: Record<string, unknown>,
  key: string,
  label: string,
): ValidationResult<string | undefined> {
  if (!(key in raw) || raw[key] === undefined) {
    return { ok: true, value: undefined };
  }
  if (raw[key] === null) {
    return { ok: true, value: '' };
  }
  if (typeof raw[key] !== 'string') {
    return { ok: false, error: `Trường "${label}" phải là chuỗi văn bản.` };
  }
  return { ok: true, value: cleanText(raw[key], MAX_CELL_LENGTH) };
}

export function validateCardCreate(
  raw: unknown,
): ValidationResult<
  CardContentInput & { deckId: string; suspended?: boolean; autoCreateMissingTypes?: boolean }
> {
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Dữ liệu thẻ không hợp lệ.' };
  }
  const deckIdRes = validateId(raw['deckId'], 'Mã bộ thẻ');
  if (!deckIdRes.ok) return deckIdRes;

  let cardType: CardType = 'basic';
  if ('cardType' in raw && raw['cardType'] !== undefined) {
    if (typeof raw['cardType'] !== 'string' || !VALID_CARD_TYPES.has(raw['cardType'])) {
      return { ok: false, error: 'Loại thẻ không hợp lệ.' };
    }
    cardType = raw['cardType'] as CardType;
  }

  const term = cleanText(raw['term'], MAX_CELL_LENGTH);
  if (!term) {
    return { ok: false, error: 'Vui lòng nhập thuật ngữ / cụm từ.' };
  }
  const meaningVi = cleanText(raw['meaningVi'], MAX_CELL_LENGTH);
  if (!meaningVi) {
    return { ok: false, error: 'Vui lòng nhập nghĩa tiếng Việt.' };
  }

  const ipa = readOptionalTextField(raw, 'ipa', 'Phiên âm');
  const pos = readOptionalTextField(raw, 'pos', 'Từ loại');
  const collocations = readOptionalTextField(raw, 'collocations', 'Cụm từ đi kèm');
  const synonyms = readOptionalTextField(raw, 'synonyms', 'Đồng nghĩa');
  const antonyms = readOptionalTextField(raw, 'antonyms', 'Trái nghĩa');
  const tagsRes = normalizeTags(raw['tags']);

  for (const res of [ipa, pos, collocations, synonyms, antonyms]) {
    if (!res.ok) return res;
  }
  if (!tagsRes.ok) return tagsRes;

  const suspended =
    typeof raw['suspended'] === 'boolean' ? raw['suspended'] : undefined;

  let autoCreateMissingTypes: boolean | undefined;
  if ('autoCreateMissingTypes' in raw && raw['autoCreateMissingTypes'] !== undefined) {
    if (typeof raw['autoCreateMissingTypes'] !== 'boolean') {
      return {
        ok: false,
        error: `Tùy chọn tự động tạo ${CARD_TYPE_ORDER.length - 1} loại thẻ còn lại phải là giá trị đúng/sai.`,
      };
    }
    autoCreateMissingTypes = raw['autoCreateMissingTypes'];
  }

  return {
    ok: true,
    value: {
      deckId: deckIdRes.value,
      cardType,
      term,
      meaningVi,
      ipa: ipa.ok ? (ipa.value ?? '') : '',
      pos: pos.ok ? (pos.value ?? '') : '',
      collocations: collocations.ok ? (collocations.value ?? '') : '',
      synonyms: synonyms.ok ? (synonyms.value ?? '') : '',
      antonyms: antonyms.ok ? (antonyms.value ?? '') : '',
      tags: tagsRes.value,
      ...(suspended !== undefined ? { suspended } : {}),
      ...(autoCreateMissingTypes !== undefined ? { autoCreateMissingTypes } : {}),
    },
  };
}

export function validateCardUpdate(
  raw: unknown,
): ValidationResult<Partial<CardContentInput> & { deckId?: string; suspended?: boolean }> {
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Dữ liệu cập nhật thẻ không hợp lệ.' };
  }
  const patch: Partial<CardContentInput> & { deckId?: string; suspended?: boolean } = {};
  let hasChange = false;

  if ('deckId' in raw && raw['deckId'] !== undefined) {
    const deckIdRes = validateId(raw['deckId'], 'Mã bộ thẻ');
    if (!deckIdRes.ok) return deckIdRes;
    patch.deckId = deckIdRes.value;
    hasChange = true;
  }
  if ('cardType' in raw && raw['cardType'] !== undefined) {
    if (typeof raw['cardType'] !== 'string' || !VALID_CARD_TYPES.has(raw['cardType'])) {
      return { ok: false, error: 'Loại thẻ không hợp lệ.' };
    }
    patch.cardType = raw['cardType'] as CardType;
    hasChange = true;
  }
  if ('term' in raw && raw['term'] !== undefined) {
    if (typeof raw['term'] !== 'string') {
      return { ok: false, error: 'Từ vựng phải là văn bản.' };
    }
    const term = cleanText(raw['term'], MAX_CELL_LENGTH);
    if (!term) {
      return { ok: false, error: 'Từ vựng không được để trống.' };
    }
    patch.term = term;
    hasChange = true;
  }
  if ('meaningVi' in raw && raw['meaningVi'] !== undefined) {
    if (typeof raw['meaningVi'] !== 'string') {
      return { ok: false, error: 'Nghĩa tiếng Việt phải là văn bản.' };
    }
    const meaningVi = cleanText(raw['meaningVi'], MAX_CELL_LENGTH);
    if (!meaningVi) {
      return { ok: false, error: 'Nghĩa tiếng Việt không được để trống.' };
    }
    patch.meaningVi = meaningVi;
    hasChange = true;
  }

  const optionalPairs: Array<[keyof Omit<CardContentInput, 'cardType' | 'term' | 'meaningVi' | 'tags'>, string]> = [
    ['ipa', 'Phiên âm'],
    ['pos', 'Từ loại'],
    ['collocations', 'Cụm từ đi kèm'],
    ['synonyms', 'Đồng nghĩa'],
    ['antonyms', 'Trái nghĩa'],
  ];

  for (const [field, label] of optionalPairs) {
    const res = readOptionalTextField(raw, field, label);
    if (!res.ok) return res;
    if (res.value !== undefined) {
      patch[field] = res.value;
      hasChange = true;
    }
  }

  if ('tags' in raw && raw['tags'] !== undefined) {
    const tagsRes = normalizeTags(raw['tags']);
    if (!tagsRes.ok) return tagsRes;
    patch.tags = tagsRes.value;
    hasChange = true;
  }

  if ('suspended' in raw && raw['suspended'] !== undefined) {
    if (typeof raw['suspended'] !== 'boolean') {
      return { ok: false, error: 'Trạng thái tạm ẩn phải là giá trị đúng/sai.' };
    }
    patch.suspended = raw['suspended'];
    hasChange = true;
  }

  if (!hasChange) {
    return { ok: false, error: 'Không có thay đổi nào để cập nhật.' };
  }
  return { ok: true, value: patch };
}

export function validateSettingsPatch(raw: unknown): ValidationResult<Partial<StudySettings>> {
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Dữ liệu cài đặt không hợp lệ.' };
  }
  const patch: Partial<StudySettings> = {};
  let hasChange = false;

  if ('dailyNewLimit' in raw && raw['dailyNewLimit'] !== undefined) {
    const n = raw['dailyNewLimit'];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 500) {
      return { ok: false, error: 'Giới hạn thẻ mới mỗi ngày phải từ 1 đến 500.' };
    }
    patch.dailyNewLimit = n;
    hasChange = true;
  }
  if ('dailyReviewLimit' in raw && raw['dailyReviewLimit'] !== undefined) {
    const n = raw['dailyReviewLimit'];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 2000) {
      return { ok: false, error: 'Giới hạn thẻ ôn mỗi ngày phải từ 1 đến 2000.' };
    }
    patch.dailyReviewLimit = n;
    hasChange = true;
  }
  if ('accent' in raw && raw['accent'] !== undefined) {
    if (typeof raw['accent'] !== 'string' || !VALID_ACCENTS.has(raw['accent'])) {
      return { ok: false, error: 'Giọng phát âm không hợp lệ.' };
    }
    patch.accent = raw['accent'] as PronunciationAccent;
    hasChange = true;
  }
  if ('theme' in raw && raw['theme'] !== undefined) {
    if (typeof raw['theme'] !== 'string' || !VALID_THEMES.has(raw['theme'])) {
      return { ok: false, error: 'Giao diện không hợp lệ.' };
    }
    patch.theme = raw['theme'] as ThemeMode;
    hasChange = true;
  }
  if ('defaultStudyMode' in raw && raw['defaultStudyMode'] !== undefined) {
    if (typeof raw['defaultStudyMode'] !== 'string' || !VALID_MODES.has(raw['defaultStudyMode'])) {
      return { ok: false, error: 'Chế độ học mặc định không hợp lệ.' };
    }
    patch.defaultStudyMode = raw['defaultStudyMode'] as StudyMode;
    hasChange = true;
  }
  if ('autoPlayAudio' in raw && raw['autoPlayAudio'] !== undefined) {
    if (typeof raw['autoPlayAudio'] !== 'boolean') {
      return { ok: false, error: 'Cài đặt tự động phát âm phải là giá trị đúng/sai.' };
    }
    patch.autoPlayAudio = raw['autoPlayAudio'];
    hasChange = true;
  }
  if ('speechRate' in raw && raw['speechRate'] !== undefined) {
    if (!isSpeechRate(raw['speechRate'])) {
      return { ok: false, error: 'Tốc độ đọc chỉ hỗ trợ 0.8×, 1.0× hoặc 1.2×.' };
    }
    patch.speechRate = raw['speechRate'];
    hasChange = true;
  }

  if (!hasChange) {
    return { ok: false, error: 'Không có cài đặt nào để cập nhật.' };
  }
  return { ok: true, value: patch };
}

export function validateBulkCardAction(raw: unknown): ValidationResult<BulkCardAction> {
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Yêu cầu thao tác hàng loạt không hợp lệ.' };
  }
  const action = raw['action'];
  if (typeof action !== 'string' || !VALID_BULK_ACTIONS.has(action)) {
    return { ok: false, error: 'Hành động hàng loạt không hợp lệ.' };
  }
  const rawCardIds = raw['cardIds'];
  if (!Array.isArray(rawCardIds)) {
    return { ok: false, error: 'Danh sách mã thẻ phải là một mảng.' };
  }
  if (rawCardIds.length === 0) {
    return { ok: false, error: 'Vui lòng chọn ít nhất một thẻ.' };
  }
  if (rawCardIds.length > MAX_BULK_CARD_IDS) {
    return {
      ok: false,
      error: `Mỗi lần thao tác chỉ hỗ trợ tối đa ${MAX_BULK_CARD_IDS} thẻ.`,
    };
  }

  const seen = new Set<string>();
  const cardIds: string[] = [];
  for (const item of rawCardIds) {
    const idRes = validateId(item, 'Mã thẻ');
    if (!idRes.ok) return idRes;
    if (!seen.has(idRes.value)) {
      seen.add(idRes.value);
      cardIds.push(idRes.value);
    }
  }

  if (action === 'setCardType') {
    const cardType = raw['cardType'];
    if (typeof cardType !== 'string' || !VALID_CARD_TYPES.has(cardType)) {
      return { ok: false, error: 'Loại thẻ không hợp lệ.' };
    }
    return {
      ok: true,
      value: { action: 'setCardType', cardIds, cardType: cardType as CardType },
    };
  }

  if (action === 'moveToDeck') {
    const targetRes = validateId(raw['targetDeckId'], 'Mã bộ thẻ đích');
    if (!targetRes.ok) return targetRes;
    return {
      ok: true,
      value: { action: 'moveToDeck', cardIds, targetDeckId: targetRes.value },
    };
  }

  return {
    ok: true,
    value: {
      action: action as 'suspend' | 'unsuspend' | 'resetSrs' | 'delete',
      cardIds,
    },
  };
}

export function validateReviewRequest(
  raw: unknown,
): ValidationResult<{ cardId: string; rating: Rating }> {
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Yêu cầu đánh giá không hợp lệ.' };
  }
  const cardIdRes = validateId(raw['cardId'], 'Mã thẻ');
  if (!cardIdRes.ok) return cardIdRes;
  const rating = raw['rating'];
  if (typeof rating !== 'number' || !VALID_RATINGS.has(rating)) {
    return { ok: false, error: 'Mức đánh giá phải là 1, 2, 3 hoặc 4.' };
  }
  return { ok: true, value: { cardId: cardIdRes.value, rating: rating as Rating } };
}

export function validateUndoRequest(
  raw: unknown,
): ValidationResult<{ logId?: string; deckId?: string }> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: {} };
  }
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Yêu cầu hoàn tác không hợp lệ.' };
  }
  const result: { logId?: string; deckId?: string } = {};
  if ('logId' in raw && raw['logId'] !== undefined && raw['logId'] !== null) {
    const idRes = validateId(raw['logId'], 'Mã lượt ôn');
    if (!idRes.ok) return idRes;
    result.logId = idRes.value;
  }
  if ('deckId' in raw && raw['deckId'] !== undefined && raw['deckId'] !== null) {
    const deckRes = validateId(raw['deckId'], 'Mã bộ thẻ');
    if (!deckRes.ok) return deckRes;
    result.deckId = deckRes.value;
  }
  return { ok: true, value: result };
}

export function validateColumnMapping(
  raw: unknown,
  maxCols: number,
): ValidationResult<Array<CardFieldKey | null>> {
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Cấu hình ánh xạ cột không hợp lệ.' };
  }
  if (raw.length > maxCols) {
    return { ok: false, error: 'Số lượng cột ánh xạ vượt quá giới hạn cho phép.' };
  }
  const seen = new Set<CardFieldKey>();
  const mapping: Array<CardFieldKey | null> = [];
  for (const item of raw) {
    if (item === null || item === '') {
      mapping.push(null);
      continue;
    }
    if (typeof item !== 'string' || !VALID_FIELD_KEYS.has(item)) {
      return { ok: false, error: 'Cột ánh xạ chứa trường dữ liệu không hợp lệ.' };
    }
    const key = item as CardFieldKey;
    if (seen.has(key)) {
      return { ok: false, error: `Trường "${key}" bị gán trùng cho nhiều cột.` };
    }
    seen.add(key);
    mapping.push(key);
  }
  return { ok: true, value: mapping };
}

export function validateImportCardTypes(raw: unknown): ValidationResult<CardType[]> {
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Danh sách loại thẻ không hợp lệ.' };
  }
  if (raw.length === 0) {
    return { ok: false, error: 'Vui lòng chọn ít nhất 1 loại thẻ để nhập.' };
  }
  if (raw.length > CARD_TYPE_ORDER.length) {
    return { ok: false, error: 'Số lượng loại thẻ vượt quá giới hạn cho phép.' };
  }
  const seen = new Set<CardType>();
  for (const item of raw) {
    if (typeof item !== 'string' || !VALID_CARD_TYPES.has(item)) {
      return { ok: false, error: 'Danh sách loại thẻ chứa loại thẻ không hợp lệ.' };
    }
    const cardType = CARD_TYPE_ORDER.find((candidate) => candidate === item);
    if (!cardType) {
      return { ok: false, error: 'Danh sách loại thẻ chứa loại thẻ không hợp lệ.' };
    }
    if (seen.has(cardType)) {
      return { ok: false, error: 'Danh sách loại thẻ chứa giá trị bị trùng lặp.' };
    }
    seen.add(cardType);
  }
  return { ok: true, value: CARD_TYPE_ORDER.filter((type) => seen.has(type)) };
}

export function resolveImportCardTypes(
  raw: readonly CardType[] | undefined,
): ValidationResult<CardType[]> {
  if (raw === undefined) {
    return { ok: true, value: ['basic'] };
  }
  return validateImportCardTypes(raw);
}

export function formatMaxImportCardsError(
  limit: number = MAX_IMPORT_GENERATED_CARDS,
): string {
  return `Số lượng thẻ cần tạo/cập nhật vượt quá giới hạn ${limit.toLocaleString('vi-VN')} thẻ mỗi lần nhập. Vui lòng tách nhỏ tệp Excel hoặc giảm số loại thẻ.`;
}

function validateCardStateValue(raw: unknown, strict: boolean): CardState | null {
  if (typeof raw === 'string' && VALID_CARD_STATES.has(raw)) {
    return raw as CardState;
  }
  return strict ? null : 'new';
}

function validateSnapshot(
  raw: unknown,
  strict: boolean,
): ValidationResult<ReviewLogSnapshot> {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Snapshot lịch sử ôn không hợp lệ.' };
  }
  const state = validateCardStateValue(raw['state'], strict);
  if (!state) {
    return { ok: false, error: 'Trạng thái SRS trong snapshot không hợp lệ.' };
  }
  const ef = raw['easeFactor'];
  const iv = raw['intervalDays'];
  const reps = raw['reps'];
  const lapses = raw['lapses'];
  const stepIndex = raw['stepIndex'];
  const dueAt = raw['dueAt'];
  const lastReviewedAt = raw['lastReviewedAt'];
  const updatedAt = raw['updatedAt'];

  if (strict) {
    if (
      typeof ef !== 'number' ||
      !Number.isFinite(ef) ||
      ef < 1.3 ||
      typeof iv !== 'number' ||
      !Number.isInteger(iv) ||
      iv < 0 ||
      iv > MAX_INTERVAL_DAYS ||
      (state === 'review' && iv < 1) ||
      typeof reps !== 'number' ||
      !Number.isInteger(reps) ||
      reps < 0 ||
      typeof lapses !== 'number' ||
      !Number.isInteger(lapses) ||
      lapses < 0 ||
      typeof stepIndex !== 'number' ||
      !Number.isInteger(stepIndex) ||
      stepIndex < 0 ||
      typeof dueAt !== 'number' ||
      !Number.isFinite(dueAt) ||
      !(lastReviewedAt === null || (typeof lastReviewedAt === 'number' && Number.isFinite(lastReviewedAt))) ||
      typeof updatedAt !== 'number' ||
      !Number.isFinite(updatedAt)
    ) {
      return { ok: false, error: 'Chỉ số SRS trong snapshot không hợp lệ.' };
    }
  }

  return {
    ok: true,
    value: {
      state,
      easeFactor: clampEaseFactor(typeof ef === 'number' ? ef : 2.5),
      intervalDays: clampIntervalDays(typeof iv === 'number' ? iv : 0, 0),
      reps: typeof reps === 'number' && Number.isFinite(reps) ? Math.max(0, Math.floor(reps)) : 0,
      lapses:
        typeof lapses === 'number' && Number.isFinite(lapses) ? Math.max(0, Math.floor(lapses)) : 0,
      stepIndex:
        typeof stepIndex === 'number' && Number.isFinite(stepIndex)
          ? Math.max(0, Math.floor(stepIndex))
          : 0,
      dueAt: typeof dueAt === 'number' && Number.isFinite(dueAt) ? Math.round(dueAt) : 0,
      lastReviewedAt:
        typeof lastReviewedAt === 'number' && Number.isFinite(lastReviewedAt)
          ? Math.round(lastReviewedAt)
          : null,
      updatedAt:
        typeof updatedAt === 'number' && Number.isFinite(updatedAt) ? Math.round(updatedAt) : 0,
    },
  };
}

export function validateAppState(
  raw: unknown,
  options?: { strict?: boolean },
): ValidationResult<{ state: AppState; repairedCount: number }> {
  const strict = options?.strict ?? true;
  if (!isPlainObject(raw) || hasDangerousObjectKey(raw)) {
    return { ok: false, error: 'Cấu trúc tệp sao lưu không hợp lệ.' };
  }
  if (raw['schemaVersion'] !== SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Phiên bản tệp sao lưu không được hỗ trợ (cần schemaVersion = ${SCHEMA_VERSION}).`,
    };
  }
  if (!Array.isArray(raw['decks']) || !Array.isArray(raw['cards']) || !Array.isArray(raw['reviewLogs'])) {
    return { ok: false, error: 'Tệp sao lưu thiếu danh sách bộ thẻ, thẻ hoặc lịch sử ôn.' };
  }
  if (
    raw['decks'].length > MAX_BACKUP_DECKS ||
    raw['cards'].length > MAX_BACKUP_CARDS ||
    raw['reviewLogs'].length > MAX_BACKUP_LOGS
  ) {
    return { ok: false, error: 'Tệp sao lưu vượt quá giới hạn số lượng bản ghi cho phép.' };
  }

  let repairedCount = 0;
  const deckIds = new Set<string>();
  const decks: Deck[] = [];

  for (const item of raw['decks']) {
    if (!isPlainObject(item)) {
      if (strict) return { ok: false, error: 'Dữ liệu bộ thẻ trong bản sao lưu bị hỏng.' };
      repairedCount += 1;
      continue;
    }
    const idRes = validateId(item['id'], 'Mã bộ thẻ');
    const name = cleanText(item['name'], MAX_DECK_NAME_LENGTH);
    if (!idRes.ok || !name) {
      if (strict) return { ok: false, error: 'Bộ thẻ trong bản sao lưu thiếu ID hoặc tên hợp lệ.' };
      repairedCount += 1;
      continue;
    }
    if (deckIds.has(idRes.value)) {
      if (strict) return { ok: false, error: `Phát hiện trùng mã bộ thẻ: ${idRes.value}.` };
      repairedCount += 1;
      continue;
    }
    const createdAt = item['createdAt'];
    const updatedAt = item['updatedAt'];
    if (strict && (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || typeof updatedAt !== 'number' || !Number.isFinite(updatedAt))) {
      return { ok: false, error: 'Thời gian tạo/cập nhật bộ thẻ không hợp lệ.' };
    }
    deckIds.add(idRes.value);
    decks.push({
      id: idRes.value,
      name,
      description: cleanText(item['description'], MAX_DECK_DESC_LENGTH),
      createdAt: typeof createdAt === 'number' && Number.isFinite(createdAt) ? Math.round(createdAt) : 0,
      updatedAt: typeof updatedAt === 'number' && Number.isFinite(updatedAt) ? Math.round(updatedAt) : 0,
    });
  }

  const cardIds = new Set<string>();
  const cards: Card[] = [];

  for (const item of raw['cards']) {
    if (!isPlainObject(item)) {
      if (strict) return { ok: false, error: 'Dữ liệu thẻ trong bản sao lưu bị hỏng.' };
      repairedCount += 1;
      continue;
    }
    const idRes = validateId(item['id'], 'Mã thẻ');
    const deckIdRes = validateId(item['deckId'], 'Mã bộ thẻ');
    const term = cleanText(item['term'], MAX_CELL_LENGTH);
    const meaningVi = cleanText(item['meaningVi'], MAX_CELL_LENGTH);
    if (!idRes.ok || !deckIdRes.ok || !term || !meaningVi) {
      if (strict) return { ok: false, error: 'Thẻ trong bản sao lưu thiếu trường bắt buộc.' };
      repairedCount += 1;
      continue;
    }
    if (!deckIds.has(deckIdRes.value)) {
      if (strict) return { ok: false, error: `Thẻ "${term}" trỏ tới bộ thẻ không tồn tại.` };
      repairedCount += 1;
      continue;
    }
    if (cardIds.has(idRes.value)) {
      if (strict) return { ok: false, error: `Phát hiện trùng mã thẻ: ${idRes.value}.` };
      repairedCount += 1;
      continue;
    }
    const srsRaw = item['srs'];
    if (!isPlainObject(srsRaw)) {
      if (strict) return { ok: false, error: `Thẻ "${term}" thiếu trạng thái SRS.` };
      repairedCount += 1;
      continue;
    }
    const state = validateCardStateValue(srsRaw['state'], strict);
    if (!state) {
      return { ok: false, error: `Trạng thái SRS của thẻ "${term}" không hợp lệ.` };
    }
    const ef = srsRaw['easeFactor'];
    const iv = srsRaw['intervalDays'];
    const reps = srsRaw['reps'];
    const lapses = srsRaw['lapses'];
    const stepIndex = srsRaw['stepIndex'];
    const dueAt = srsRaw['dueAt'];
    const lastReviewedAt = srsRaw['lastReviewedAt'];
    if (strict) {
      if (
        typeof ef !== 'number' ||
        !Number.isFinite(ef) ||
        ef < 1.3 ||
        typeof iv !== 'number' ||
        !Number.isInteger(iv) ||
        iv < 0 ||
        iv > MAX_INTERVAL_DAYS ||
        (state === 'review' && iv < 1) ||
        typeof reps !== 'number' ||
        !Number.isInteger(reps) ||
        reps < 0 ||
        typeof lapses !== 'number' ||
        !Number.isInteger(lapses) ||
        lapses < 0 ||
        typeof stepIndex !== 'number' ||
        !Number.isInteger(stepIndex) ||
        stepIndex < 0 ||
        typeof dueAt !== 'number' ||
        !Number.isFinite(dueAt) ||
        !(lastReviewedAt === null || (typeof lastReviewedAt === 'number' && Number.isFinite(lastReviewedAt)))
      ) {
        return { ok: false, error: `Chỉ số SRS của thẻ "${term}" không hợp lệ.` };
      }
    }
    const tagsRes = normalizeTags(item['tags']);
    if (!tagsRes.ok) {
      if (strict) return tagsRes;
      repairedCount += 1;
      continue;
    }
    const rawCardType = item['cardType'];
    let cardType: CardType = 'basic';
    if (rawCardType !== undefined) {
      if (typeof rawCardType === 'string' && VALID_CARD_TYPES.has(rawCardType)) {
        cardType = rawCardType as CardType;
      } else if (strict) {
        return { ok: false, error: `Loại thẻ của "${term}" không hợp lệ.` };
      } else {
        repairedCount += 1;
      }
    }
    const createdAt = item['createdAt'];
    const updatedAt = item['updatedAt'];
    cardIds.add(idRes.value);
    cards.push({
      id: idRes.value,
      deckId: deckIdRes.value,
      cardType,
      term,
      ipa: cleanText(item['ipa'], MAX_CELL_LENGTH),
      pos: cleanText(item['pos'], MAX_CELL_LENGTH),
      meaningVi,
      collocations: cleanText(item['collocations'], MAX_CELL_LENGTH),
      synonyms: cleanText(item['synonyms'], MAX_CELL_LENGTH),
      antonyms: cleanText(item['antonyms'], MAX_CELL_LENGTH),
      tags: tagsRes.value,
      suspended: item['suspended'] === true,
      srs: {
        state,
        easeFactor: clampEaseFactor(typeof ef === 'number' ? ef : 2.5),
        intervalDays: clampIntervalDays(
          typeof iv === 'number' ? iv : state === 'review' ? 1 : 0,
          state === 'review' ? 1 : 0,
        ),
        reps: typeof reps === 'number' && Number.isFinite(reps) ? Math.max(0, Math.floor(reps)) : 0,
        lapses:
          typeof lapses === 'number' && Number.isFinite(lapses)
            ? Math.max(0, Math.floor(lapses))
            : 0,
        stepIndex:
          typeof stepIndex === 'number' && Number.isFinite(stepIndex)
            ? Math.max(0, Math.floor(stepIndex))
            : 0,
        dueAt: typeof dueAt === 'number' && Number.isFinite(dueAt) ? Math.round(dueAt) : 0,
        lastReviewedAt:
          typeof lastReviewedAt === 'number' && Number.isFinite(lastReviewedAt)
            ? Math.round(lastReviewedAt)
            : null,
      },
      createdAt:
        typeof createdAt === 'number' && Number.isFinite(createdAt) ? Math.round(createdAt) : 0,
      updatedAt:
        typeof updatedAt === 'number' && Number.isFinite(updatedAt) ? Math.round(updatedAt) : 0,
    });
  }

  const logIds = new Set<string>();
  const reviewLogs: ReviewLog[] = [];

  for (const item of raw['reviewLogs']) {
    if (!isPlainObject(item)) {
      if (strict) return { ok: false, error: 'Dữ liệu lịch sử ôn bị hỏng.' };
      repairedCount += 1;
      continue;
    }
    const idRes = validateId(item['id'], 'Mã lượt ôn');
    const cardIdRes = validateId(item['cardId'], 'Mã thẻ');
    const deckIdRes = validateId(item['deckId'], 'Mã bộ thẻ');
    if (!idRes.ok || !cardIdRes.ok || !deckIdRes.ok) {
      if (strict) return { ok: false, error: 'Lịch sử ôn thiếu ID hợp lệ.' };
      repairedCount += 1;
      continue;
    }
    if (!deckIds.has(deckIdRes.value) || !cardIds.has(cardIdRes.value)) {
      if (strict) return { ok: false, error: 'Lịch sử ôn trỏ tới thẻ/bộ thẻ không tồn tại.' };
      repairedCount += 1;
      continue;
    }
    if (logIds.has(idRes.value)) {
      if (strict) return { ok: false, error: `Trùng mã lượt ôn: ${idRes.value}.` };
      repairedCount += 1;
      continue;
    }
    const rating = item['rating'];
    const reviewedAt = item['reviewedAt'];
    const dayKey = item['dayKey'];
    const prevState = validateCardStateValue(item['prevState'], strict);
    const newState = validateCardStateValue(item['newState'], strict);
    const newIntervalDays = item['newIntervalDays'];
    const snapRes = validateSnapshot(item['prevSnapshot'], strict);

    if (
      typeof rating !== 'number' ||
      !VALID_RATINGS.has(rating) ||
      typeof reviewedAt !== 'number' ||
      !Number.isFinite(reviewedAt) ||
      typeof dayKey !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dayKey) ||
      !prevState ||
      !newState ||
      typeof newIntervalDays !== 'number' ||
      !Number.isInteger(newIntervalDays) ||
      newIntervalDays < 0 ||
      !snapRes.ok
    ) {
      if (strict) return { ok: false, error: 'Bản ghi lịch sử ôn không hợp lệ.' };
      repairedCount += 1;
      continue;
    }

    logIds.add(idRes.value);
    reviewLogs.push({
      id: idRes.value,
      cardId: cardIdRes.value,
      deckId: deckIdRes.value,
      rating: rating as Rating,
      reviewedAt: Math.round(reviewedAt),
      dayKey,
      prevState,
      prevSnapshot: snapRes.value,
      newState,
      newIntervalDays,
    });
  }

  let settings: StudySettings = { ...DEFAULT_SETTINGS };
  if (raw['settings'] !== undefined) {
    if (!isPlainObject(raw['settings'])) {
      if (strict) return { ok: false, error: 'Cài đặt trong bản sao lưu không hợp lệ.' };
      repairedCount += 1;
    } else if (Object.keys(raw['settings']).length > 0) {
      const settingsObj = raw['settings'];
      // Coerce legacy v1 backup 'cloze' study mode to 'standard' without relaxing PATCH /api/settings.
      const normalizedSettings =
        settingsObj['defaultStudyMode'] === 'cloze'
          ? { ...settingsObj, defaultStudyMode: 'standard' }
          : settingsObj;
      const sPatch = validateSettingsPatch(normalizedSettings);
      if (!sPatch.ok) {
        if (strict) return sPatch;
        repairedCount += 1;
      } else {
        settings = { ...DEFAULT_SETTINGS, ...sPatch.value };
      }
    }
  }

  return {
    ok: true,
    value: {
      state: {
        schemaVersion: SCHEMA_VERSION,
        decks,
        cards,
        reviewLogs,
        settings,
      },
      repairedCount,
    },
  };
}

export function serializeBackup(state: AppState, exportedAt: number = Date.now()): string {
  const payload = {
    schemaVersion: state.schemaVersion,
    exportedAt,
    decks: state.decks,
    cards: state.cards,
    reviewLogs: state.reviewLogs,
    settings: state.settings,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateBackup(jsonText: string): ValidationResult<AppState> {
  const byteLength = new TextEncoder().encode(jsonText).byteLength;
  if (byteLength > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'Tệp sao lưu vượt quá giới hạn 20 MB.' };
  }
  const parsed = parseJsonSafe(jsonText);
  if (!parsed.ok) return parsed;
  const validated = validateAppState(parsed.value, { strict: true });
  if (!validated.ok) return validated;
  return { ok: true, value: validated.value.state };
}
