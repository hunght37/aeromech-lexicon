import { randomUUID } from 'node:crypto';
import { normalizeForCompare } from '@/core/text';
import type {
  AppState,
  Card,
  CardState,
  CardType,
  CreateCardResult,
  Deck,
  PronunciationAccent,
  Rating,
  ReviewLog,
  StudyMode,
  StudySettings,
  ThemeMode,
} from '@/core/types';
import { DEFAULT_SETTINGS } from '@/core/types';
import { normalizeSpeechRate, VALID_CARD_TYPES } from '@/core/validation';
import { AuthRequiredError, RepositoryError } from './errors';

export type SqlRow = Record<string, unknown>;

const VALID_STATES: ReadonlySet<string> = new Set(['new', 'learning', 'review', 'relearning']);
const VALID_RATINGS: ReadonlySet<number> = new Set([1, 2, 3, 4]);
const VALID_ACCENTS: ReadonlySet<string> = new Set(['en-GB', 'en-US']);
const VALID_THEMES: ReadonlySet<string> = new Set(['light', 'dark', 'system']);
const VALID_MODES: ReadonlySet<string> = new Set(['standard', 'reverse']);

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
}

export function asString(value: unknown, fallback: string = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function asNumber(value: unknown, fallback: number = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function asCardState(value: unknown): CardState {
  if (typeof value === 'string' && VALID_STATES.has(value)) {
    return value as CardState;
  }
  return 'new';
}

export function asCardType(value: unknown): CardType {
  if (typeof value === 'string' && VALID_CARD_TYPES.has(value)) {
    return value as CardType;
  }
  return 'basic';
}

export function asRating(value: unknown): Rating {
  const num = asNumber(value, 3);
  if (VALID_RATINGS.has(num)) return num as Rating;
  return 3;
}

export function parseTagsArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim().length > 0) {
      tags.push(item);
    }
  }
  return tags;
}

export function mapPgDeckRow(row: SqlRow): Deck {
  return {
    id: asString(row['id']),
    name: asString(row['name']),
    description: asString(row['description']),
    createdAt: asNumber(row['created_at']),
    updatedAt: asNumber(row['updated_at']),
  };
}

export function mapPgCardRow(row: SqlRow): Card {
  return {
    id: asString(row['id']),
    deckId: asString(row['deck_id']),
    cardType: asCardType(row['card_type']),
    term: asString(row['term']),
    ipa: asString(row['ipa']),
    pos: asString(row['pos']),
    meaningVi: asString(row['meaning_vi']),
    collocations: asString(row['collocations']),
    synonyms: asString(row['synonyms']),
    antonyms: asString(row['antonyms']),
    tags: parseTagsArray(row['tags']),
    suspended: row['suspended'] === true || row['suspended'] === 1,
    srs: {
      state: asCardState(row['state']),
      easeFactor: Math.max(1.3, asNumber(row['ease_factor'], 2.5)),
      intervalDays: Math.max(0, Math.round(asNumber(row['interval_days'], 0))),
      reps: Math.max(0, Math.floor(asNumber(row['reps'], 0))),
      lapses: Math.max(0, Math.floor(asNumber(row['lapses'], 0))),
      stepIndex: Math.max(0, Math.floor(asNumber(row['step_index'], 0))),
      dueAt: asNumber(row['due_at']),
      lastReviewedAt: asNullableNumber(row['last_reviewed_at']),
    },
    createdAt: asNumber(row['created_at']),
    updatedAt: asNumber(row['updated_at']),
  };
}

export function mapPgReviewLogRow(row: SqlRow): ReviewLog {
  return {
    id: asString(row['id']),
    cardId: asString(row['card_id']),
    deckId: asString(row['deck_id']),
    rating: asRating(row['rating']),
    reviewedAt: asNumber(row['reviewed_at']),
    dayKey: asString(row['day_key']),
    prevState: asCardState(row['prev_state']),
    prevSnapshot: {
      state: asCardState(row['prev_state']),
      easeFactor: Math.max(1.3, asNumber(row['prev_ease_factor'], 2.5)),
      intervalDays: Math.max(0, Math.round(asNumber(row['prev_interval_days'], 0))),
      reps: Math.max(0, Math.floor(asNumber(row['prev_reps'], 0))),
      lapses: Math.max(0, Math.floor(asNumber(row['prev_lapses'], 0))),
      stepIndex: Math.max(0, Math.floor(asNumber(row['prev_step_index'], 0))),
      dueAt: asNumber(row['prev_due_at']),
      lastReviewedAt: asNullableNumber(row['prev_last_reviewed_at']),
      updatedAt: asNumber(row['prev_updated_at']),
    },
    newState: asCardState(row['new_state']),
    newIntervalDays: Math.max(0, Math.round(asNumber(row['new_interval_days'], 0))),
  };
}

export function mapPgSettingsRow(row: SqlRow | null | undefined): StudySettings {
  if (!row) return { ...DEFAULT_SETTINGS };
  const accentRaw = asString(row['accent'], DEFAULT_SETTINGS.accent);
  const themeRaw = asString(row['theme'], DEFAULT_SETTINGS.theme);
  const modeRaw = asString(row['default_study_mode'], DEFAULT_SETTINGS.defaultStudyMode);
  return {
    dailyNewLimit: Math.min(500, Math.max(1, Math.floor(asNumber(row['daily_new_limit'], 20)))),
    dailyReviewLimit: Math.min(
      2000,
      Math.max(1, Math.floor(asNumber(row['daily_review_limit'], 200))),
    ),
    accent: VALID_ACCENTS.has(accentRaw) ? (accentRaw as PronunciationAccent) : 'en-GB',
    theme: VALID_THEMES.has(themeRaw) ? (themeRaw as ThemeMode) : 'light',
    defaultStudyMode: VALID_MODES.has(modeRaw) ? (modeRaw as StudyMode) : 'standard',
    autoPlayAudio: row['auto_play_audio'] === true || row['auto_play_audio'] === 1,
    speechRate: normalizeSpeechRate(asNumber(row['speech_rate'], DEFAULT_SETTINGS.speechRate)),
  };
}

export interface RpcCardPayload {
  id: string;
  deckId: string;
  cardType: CardType;
  term: string;
  normTerm: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  collocations: string;
  synonyms: string;
  antonyms: string;
  tags: string[];
  suspended: boolean;
  srs: Card['srs'];
  createdAt: number;
  updatedAt: number;
}

export interface RpcUpdateCardPayload {
  id: string;
  cardType: CardType;
  term: string;
  normTerm: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  collocations: string;
  synonyms: string;
  antonyms: string;
  tags: string[];
  updatedAt: number;
}

export function toRpcCardPayload(card: Card): RpcCardPayload {
  return {
    id: card.id,
    deckId: card.deckId,
    cardType: card.cardType,
    term: card.term,
    normTerm: normalizeForCompare(card.term),
    ipa: card.ipa,
    pos: card.pos,
    meaningVi: card.meaningVi,
    collocations: card.collocations,
    synonyms: card.synonyms,
    antonyms: card.antonyms,
    tags: [...card.tags],
    suspended: card.suspended,
    srs: { ...card.srs },
    createdAt: card.createdAt,
    updatedAt: card.updatedAt,
  };
}

export function toRpcUpdateCardPayload(card: Card): RpcUpdateCardPayload {
  return {
    id: card.id,
    cardType: card.cardType,
    term: card.term,
    normTerm: normalizeForCompare(card.term),
    ipa: card.ipa,
    pos: card.pos,
    meaningVi: card.meaningVi,
    collocations: card.collocations,
    synonyms: card.synonyms,
    antonyms: card.antonyms,
    tags: [...card.tags],
    updatedAt: card.updatedAt,
  };
}

export function remapSeedForUser(
  seed: Pick<AppState, 'decks' | 'cards'>,
  idFactory: (prefix: 'deck' | 'card') => string = (prefix) => `${prefix}-${randomUUID()}`,
): { decks: Deck[]; cards: Card[] } {
  const deckIdMap = new Map<string, string>();

  const decks: Deck[] = seed.decks.map((deck) => {
    const freshId = idFactory('deck');
    deckIdMap.set(deck.id, freshId);
    return {
      ...deck,
      id: freshId,
    };
  });

  const cards: Card[] = seed.cards.map((card) => {
    const mappedDeckId = deckIdMap.get(card.deckId);
    if (!mappedDeckId) {
      throw new RepositoryError(500, 'Dữ liệu mẫu không hợp lệ: thiếu bộ thẻ tham chiếu.');
    }
    return {
      ...card,
      id: idFactory('card'),
      deckId: mappedDeckId,
      tags: [...card.tags],
      srs: { ...card.srs },
    };
  });

  return { decks, cards };
}

export function remapBackupForUser(
  backup: AppState,
  idFactory: (prefix: 'deck' | 'card' | 'log') => string = (prefix) => `${prefix}-${randomUUID()}`,
): AppState {
  const deckIdMap = new Map<string, string>();
  const cardIdMap = new Map<string, string>();

  const decks: Deck[] = backup.decks.map((deck) => {
    if (deckIdMap.has(deck.id)) {
      throw new RepositoryError(400, 'Bản sao lưu chứa mã bộ thẻ bị trùng lặp.');
    }
    const freshId = idFactory('deck');
    deckIdMap.set(deck.id, freshId);
    return {
      ...deck,
      id: freshId,
    };
  });

  const cards: Card[] = backup.cards.map((card) => {
    if (cardIdMap.has(card.id)) {
      throw new RepositoryError(400, 'Bản sao lưu chứa mã thẻ bị trùng lặp.');
    }
    const mappedDeckId = deckIdMap.get(card.deckId);
    if (!mappedDeckId) {
      throw new RepositoryError(400, 'Bản sao lưu có thẻ tham chiếu tới bộ thẻ không tồn tại.');
    }
    const freshId = idFactory('card');
    cardIdMap.set(card.id, freshId);
    return {
      ...card,
      id: freshId,
      deckId: mappedDeckId,
      tags: [...card.tags],
      srs: { ...card.srs },
    };
  });

  const seenLogIds = new Set<string>();
  const reviewLogs: ReviewLog[] = backup.reviewLogs.map((log) => {
    if (seenLogIds.has(log.id)) {
      throw new RepositoryError(400, 'Bản sao lưu chứa mã lịch sử ôn tập bị trùng lặp.');
    }
    seenLogIds.add(log.id);
    const mappedCardId = cardIdMap.get(log.cardId);
    const mappedDeckId = deckIdMap.get(log.deckId);
    if (!mappedCardId || !mappedDeckId) {
      throw new RepositoryError(
        400,
        'Bản sao lưu có lịch sử ôn tập tham chiếu tới thẻ hoặc bộ thẻ không tồn tại.',
      );
    }
    return {
      ...log,
      id: idFactory('log'),
      cardId: mappedCardId,
      deckId: mappedDeckId,
      prevSnapshot: { ...log.prevSnapshot },
    };
  });

  return {
    schemaVersion: backup.schemaVersion,
    decks,
    cards,
    reviewLogs,
    settings: { ...backup.settings },
  };
}

export function mapSupabaseError(
  error: SupabaseErrorLike,
  fallbackMessage: string,
): AuthRequiredError | RepositoryError {
  const code = error.code ?? '';
  const msg = error.message ?? '';

  if (code === '42501' && msg.includes('Authentication required')) {
    return new AuthRequiredError();
  }
  if (code === '42501') {
    return new RepositoryError(403, 'Bạn không có quyền thực hiện thao tác này.');
  }
  if (code === 'P0002' || code === 'PGRST116') {
    if (msg.includes('Target deck not found')) {
      return new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
    }
    if (msg.includes('Card not found')) {
      return new RepositoryError(404, 'Không tìm thấy thẻ từ vựng.');
    }
    return new RepositoryError(404, 'Không tìm thấy dữ liệu yêu cầu.');
  }
  if (code === '23505') {
    return new RepositoryError(409, 'Dữ liệu bị trùng lặp mã định danh. Vui lòng thử lại.');
  }
  if (code === '22P02' || code === '23514' || code === '23503' || code === '23502') {
    return new RepositoryError(400, 'Dữ liệu gửi lên không hợp lệ.');
  }

  return new RepositoryError(500, fallbackMessage);
}

export function mapPgCreateCardVariantsResult(data: unknown): CreateCardResult {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new RepositoryError(500, 'Phản hồi tạo thẻ từ máy chủ không hợp lệ.');
  }
  const raw = data as SqlRow;
  const rawCard = raw['card'];
  if (typeof rawCard !== 'object' || rawCard === null || Array.isArray(rawCard)) {
    throw new RepositoryError(500, 'Phản hồi tạo thẻ từ máy chủ không hợp lệ.');
  }

  const card = mapPgCardRow(rawCard as SqlRow);

  const createdCards: Card[] = [];
  if (Array.isArray(raw['createdCards'])) {
    for (const item of raw['createdCards']) {
      if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
        createdCards.push(mapPgCardRow(item as SqlRow));
      }
    }
  }

  const skippedTypes: CardType[] = [];
  if (Array.isArray(raw['skippedTypes'])) {
    for (const item of raw['skippedTypes']) {
      if (typeof item === 'string' && VALID_CARD_TYPES.has(item)) {
        skippedTypes.push(item as CardType);
      }
    }
  }

  return {
    card,
    createdCards: createdCards.length > 0 ? createdCards : [card],
    skippedTypes,
  };
}
