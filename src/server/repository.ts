import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { planMissingSiblingCardTypes } from '@/core/card-variants';
import { buildMcqPool } from '@/core/mcq';
import { normalizeForCompare } from '@/core/text';
import {
  buildImportPreview,
  extractSheetTable,
  parseSpreadsheetBytes,
  planImportCommit,
} from '@/core/excel';
import { createSeedState } from '@/core/seed';
import { applyReview, buildStudyQueue, createInitialSrsState } from '@/core/srs';
import {
  buildHeatmapSeries,
  computeDailyProgress,
  computeDeckStats,
  computeStreak,
  computeStudyInsights,
} from '@/core/stats';
import type {
  AppState,
  BootstrapSnapshot,
  BulkCardAction,
  BulkCardActionResult,
  Card,
  CardContentInput,
  CardFilters,
  CardState,
  CardType,
  ColumnMapping,
  CreateCardResult,
  Deck,
  DeckWithStats,
  DuplicateStrategy,
  ImportCommitResult,
  PronunciationAccent,
  Rating,
  ReviewLog,
  StatsSummary,
  StudyMode,
  StudyQueueResult,
  StudySettings,
  ThemeMode,
  UndoSummary,
} from '@/core/types';
import {
  DEFAULT_SETTINGS,
  LEECH_THRESHOLD,
  MAX_IMPORT_GENERATED_CARDS,
  SCHEMA_VERSION,
} from '@/core/types';
import {
  formatMaxImportCardsError,
  normalizeSpeechRate,
  parseJsonSafe,
  resolveImportCardTypes,
  VALID_CARD_TYPES,
} from '@/core/validation';
import { getDefaultDbPath, openLexiconDatabase, runInTransaction } from './db';
import { RepositoryError, isRepositoryError } from './errors';

export { RepositoryError, isRepositoryError };

type SqlRow = Record<string, unknown>;

const VALID_STATES: ReadonlySet<string> = new Set(['new', 'learning', 'review', 'relearning']);
const VALID_RATINGS: ReadonlySet<number> = new Set([1, 2, 3, 4]);
const VALID_ACCENTS: ReadonlySet<string> = new Set(['en-GB', 'en-US']);
const VALID_THEMES: ReadonlySet<string> = new Set(['light', 'dark', 'system']);
const VALID_MODES: ReadonlySet<string> = new Set(['standard', 'reverse']);

function asString(value: unknown, fallback: string = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback: number = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  return fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  return null;
}

function asCardState(value: unknown): CardState {
  if (typeof value === 'string' && VALID_STATES.has(value)) {
    return value as CardState;
  }
  return 'new';
}

function asCardType(value: unknown): CardType {
  if (typeof value === 'string' && VALID_CARD_TYPES.has(value)) {
    return value as CardType;
  }
  return 'basic';
}

function asRating(value: unknown): Rating {
  const num = asNumber(value, 3);
  if (VALID_RATINGS.has(num)) return num as Rating;
  return 3;
}

function parseTagsJson(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  const res = parseJsonSafe(raw);
  if (!res.ok || !Array.isArray(res.value)) return [];
  const tags: string[] = [];
  for (const item of res.value) {
    if (typeof item === 'string' && item.trim().length > 0) {
      tags.push(item);
    }
  }
  return tags;
}

function mapDeckRow(row: SqlRow): Deck {
  return {
    id: asString(row['id']),
    name: asString(row['name']),
    description: asString(row['description']),
    createdAt: asNumber(row['created_at']),
    updatedAt: asNumber(row['updated_at']),
  };
}

function mapCardRow(row: SqlRow): Card {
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
    tags: parseTagsJson(row['tags_json']),
    suspended: asNumber(row['suspended']) === 1,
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

function mapReviewLogRow(row: SqlRow): ReviewLog {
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

function mapSettingsRow(row: SqlRow | undefined): StudySettings {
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
    autoPlayAudio: asNumber(row['auto_play_audio'], 0) === 1,
    speechRate: normalizeSpeechRate(asNumber(row['speech_rate'], DEFAULT_SETTINGS.speechRate)),
  };
}

export interface LexiconRepository {
  healthCheck(): { ok: true; db: 'sqlite'; deckCount: number; cardCount: number };
  getBootstrap(now?: number): BootstrapSnapshot;
  listDecks(now?: number): DeckWithStats[];
  getDeck(id: string): Deck | null;
  createDeck(input: { name: string; description: string }, now?: number): DeckWithStats;
  updateDeck(
    id: string,
    patch: { name?: string; description?: string },
    now?: number,
  ): DeckWithStats | null;
  deleteDeck(id: string): boolean;
  listCards(filters?: CardFilters): Card[];
  listCardsByDeck(deckId: string): Card[];
  getCard(id: string): Card | null;
  createCard(
    input: CardContentInput & { deckId: string; suspended?: boolean },
    now?: number,
  ): Card;
  createCardWithVariants(
    input: CardContentInput & { deckId: string; suspended?: boolean },
    now?: number,
  ): CreateCardResult;
  updateCard(
    id: string,
    patch: Partial<CardContentInput> & { deckId?: string; suspended?: boolean },
    now?: number,
  ): Card | null;
  deleteCard(id: string): boolean;
  resetCardProgress(id: string, now?: number): Card | null;
  bulkCardAction(action: BulkCardAction, now?: number): BulkCardActionResult;
  getStudyQueue(
    now?: number,
    deckId?: string,
    options?: { includeFutureLearning?: boolean },
  ): StudyQueueResult & { latestUndo: UndoSummary | null };
  submitReview(
    cardId: string,
    rating: Rating,
    now?: number,
  ): { card: Card; log: ReviewLog; stats: StatsSummary; latestUndo: UndoSummary } | null;
  undoLastReview(
    options?: { logId?: string; deckId?: string },
    now?: number,
  ): {
    restoredCard: Card;
    undoneLogId: string;
    latestUndo: UndoSummary | null;
    stats: StatsSummary;
  } | null;
  getLatestUndo(deckId?: string): UndoSummary | null;
  getStats(now?: number): StatsSummary;
  getAllTags(): string[];
  getSettings(): StudySettings;
  updateSettings(patch: Partial<StudySettings>): StudySettings;
  commitImport(params: {
    fileBytes: Uint8Array;
    fileName: string;
    sheetName: string;
    hasHeader: boolean;
    mapping: ColumnMapping;
    strategy: DuplicateStrategy;
    cardTypes?: readonly CardType[];
    deckId?: string;
    newDeckName?: string;
    now?: number;
  }): ImportCommitResult;
  exportFullState(): AppState;
  restoreFullState(state: AppState): { deckCount: number; cardCount: number; logCount: number };
  resetToSeed(now?: number): BootstrapSnapshot;
  close(): void;
}

export function createLexiconRepository(
  dbPathOrMemory: string = getDefaultDbPath(),
  initialSeedNow: number = Date.now(),
): LexiconRepository {
  const db: DatabaseSync = openLexiconDatabase(dbPathOrMemory, initialSeedNow);

  try {
    const insertDeckStmt = db.prepare(
      'INSERT INTO decks (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    );
    const insertCardStmt = db.prepare(`
      INSERT INTO cards (
        id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
        collocations, synonyms, antonyms,
        tags_json, suspended, state, ease_factor, interval_days, reps,
        lapses, step_index, due_at, last_reviewed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updateCardContentStmt = db.prepare(`
      UPDATE cards SET
        deck_id = ?, card_type = ?, term = ?, norm_term = ?, ipa = ?, pos = ?,
        meaning_vi = ?, collocations = ?,
        synonyms = ?, antonyms = ?,
        tags_json = ?, suspended = ?, updated_at = ?
      WHERE id = ?
    `);
    const updateCardSrsStmt = db.prepare(`
      UPDATE cards SET
        state = ?, ease_factor = ?, interval_days = ?, reps = ?,
        lapses = ?, step_index = ?, due_at = ?, last_reviewed_at = ?, updated_at = ?
      WHERE id = ?
    `);
    const insertLogStmt = db.prepare(`
      INSERT INTO review_logs (
        id, card_id, deck_id, rating, reviewed_at, day_key,
        prev_state, prev_ease_factor, prev_interval_days, prev_reps,
        prev_lapses, prev_step_index, prev_due_at, prev_last_reviewed_at,
        prev_updated_at, new_state, new_interval_days
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

  function writeCardInsert(card: Card): void {
    insertCardStmt.run(
      card.id,
      card.deckId,
      card.cardType,
      card.term,
      normalizeForCompare(card.term),
      card.ipa,
      card.pos,
      card.meaningVi,
      card.collocations,
      card.synonyms,
      card.antonyms,
      JSON.stringify(card.tags),
      card.suspended ? 1 : 0,
      card.srs.state,
      card.srs.easeFactor,
      card.srs.intervalDays,
      card.srs.reps,
      card.srs.lapses,
      card.srs.stepIndex,
      card.srs.dueAt,
      card.srs.lastReviewedAt,
      card.createdAt,
      card.updatedAt,
    );
  }

  function listAllRawCards(): Card[] {
    const rows = db.prepare('SELECT * FROM cards ORDER BY created_at DESC, id ASC').all() as SqlRow[];
    return rows.map(mapCardRow);
  }

  function listAllLogs(): ReviewLog[] {
    const rows = db
      .prepare('SELECT * FROM review_logs ORDER BY reviewed_at DESC, rowid DESC')
      .all() as SqlRow[];
    return rows.map(mapReviewLogRow);
  }

  function getSettings(): StudySettings {
    const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as SqlRow | undefined;
    return mapSettingsRow(row);
  }

  function getDeck(id: string): Deck | null {
    const row = db.prepare('SELECT * FROM decks WHERE id = ?').get(id) as SqlRow | undefined;
    return row ? mapDeckRow(row) : null;
  }

  function getCard(id: string): Card | null {
    const row = db.prepare('SELECT * FROM cards WHERE id = ?').get(id) as SqlRow | undefined;
    return row ? mapCardRow(row) : null;
  }

  function listDecksWithCards(allCards: readonly Card[], now: number): DeckWithStats[] {
    const deckRows = db.prepare('SELECT * FROM decks ORDER BY created_at ASC, name ASC').all() as SqlRow[];
    return deckRows.map((row) => {
      const deck = mapDeckRow(row);
      return {
        ...deck,
        stats: computeDeckStats(allCards, deck.id, now),
      };
    });
  }

  function listDecks(now: number = Date.now()): DeckWithStats[] {
    return listDecksWithCards(listAllRawCards(), now);
  }

  function listCardsByDeck(deckId: string): Card[] {
    const rows = db
      .prepare('SELECT * FROM cards WHERE deck_id = ? ORDER BY created_at ASC, id ASC')
      .all(deckId) as SqlRow[];
    return rows.map(mapCardRow);
  }

  function getAllTags(): string[] {
    const rows = db.prepare('SELECT tags_json FROM cards').all() as SqlRow[];
    const seen = new Map<string, string>();
    for (const row of rows) {
      for (const tag of parseTagsJson(row['tags_json'])) {
        const key = normalizeForCompare(tag);
        if (!seen.has(key)) seen.set(key, tag);
      }
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, 'vi'));
  }

  function getStatsWithCards(allCards: readonly Card[], settings: StudySettings, now: number): StatsSummary {
    const logs = listAllLogs();
    const decks = db.prepare('SELECT id FROM decks').all() as SqlRow[];
    let totalDue = 0;
    for (const d of decks) {
      totalDue += computeDeckStats(allCards, asString(d['id']), now).dueNow;
    }
    return {
      daily: computeDailyProgress(logs, settings, now),
      streak: computeStreak(logs, now),
      heatmap: buildHeatmapSeries(logs, now, 12),
      totalCards: allCards.length,
      totalDue,
      insights: computeStudyInsights(allCards, logs, now),
    };
  }

  function getStats(now: number = Date.now()): StatsSummary {
    return getStatsWithCards(listAllRawCards(), getSettings(), now);
  }

  function getLatestUndo(deckId?: string): UndoSummary | null {
    const row = deckId
      ? (db
          .prepare(
            `SELECT rl.id, rl.card_id, rl.deck_id, rl.rating, c.term
             FROM review_logs rl
             INNER JOIN cards c ON c.id = rl.card_id
             WHERE rl.deck_id = ?
               AND c.last_reviewed_at = rl.reviewed_at
               AND rl.id = (
                 SELECT r2.id
                 FROM review_logs r2
                 WHERE r2.card_id = rl.card_id
                 ORDER BY r2.rowid DESC
                 LIMIT 1
               )
             ORDER BY rl.rowid DESC
             LIMIT 1`,
          )
          .get(deckId) as SqlRow | undefined)
      : (db
          .prepare(
            `SELECT rl.id, rl.card_id, rl.deck_id, rl.rating, c.term
             FROM review_logs rl
             INNER JOIN cards c ON c.id = rl.card_id
             WHERE c.last_reviewed_at = rl.reviewed_at
               AND rl.id = (
                 SELECT r2.id
                 FROM review_logs r2
                 WHERE r2.card_id = rl.card_id
                 ORDER BY r2.rowid DESC
                 LIMIT 1
               )
             ORDER BY rl.rowid DESC
             LIMIT 1`,
          )
          .get() as SqlRow | undefined);

    if (!row) return null;
    return {
      logId: asString(row['id']),
      cardId: asString(row['card_id']),
      deckId: asString(row['deck_id']),
      term: asString(row['term']),
      rating: asRating(row['rating']),
    };
  }

  function getBootstrap(now: number = Date.now()): BootstrapSnapshot {
    const allCards = listAllRawCards();
    const settings = getSettings();
    return {
      decks: listDecksWithCards(allCards, now),
      stats: getStatsWithCards(allCards, settings, now),
      settings,
      allTags: getAllTags(),
      latestUndo: getLatestUndo(),
      serverNow: now,
    };
  }

  return {
    healthCheck() {
      const deckCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM decks').get() as SqlRow | undefined;
      const cardCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM cards').get() as SqlRow | undefined;
      return {
        ok: true,
        db: 'sqlite',
        deckCount: asNumber(deckCountRow?.['cnt'], 0),
        cardCount: asNumber(cardCountRow?.['cnt'], 0),
      };
    },

    getBootstrap,
    listDecks,
    getDeck,
    getCard,
    listCardsByDeck,
    getAllTags,
    getStats,
    getLatestUndo,
    getSettings,

    createDeck(input, now = Date.now()) {
      const id = `deck-${randomUUID()}`;
      insertDeckStmt.run(id, input.name, input.description, now, now);
      return {
        id,
        name: input.name,
        description: input.description,
        createdAt: now,
        updatedAt: now,
        stats: computeDeckStats([], id, now),
      };
    },

    updateDeck(id, patch, now = Date.now()) {
      const existing = getDeck(id);
      if (!existing) return null;
      const nextName = patch.name ?? existing.name;
      const nextDescription = patch.description ?? existing.description;
      db.prepare('UPDATE decks SET name = ?, description = ?, updated_at = ? WHERE id = ?').run(
        nextName,
        nextDescription,
        now,
        id,
      );
      const cards = listCardsByDeck(id);
      return {
        id,
        name: nextName,
        description: nextDescription,
        createdAt: existing.createdAt,
        updatedAt: now,
        stats: computeDeckStats(cards, id, now),
      };
    },

    deleteDeck(id) {
      return runInTransaction(db, () => {
        const res = db.prepare('DELETE FROM decks WHERE id = ?').run(id);
        return Number(res.changes) > 0;
      });
    },

    listCards(filters = {}) {
      const conditions: string[] = [];
      const params: Array<string | number> = [];

      if (filters.deckId) {
        conditions.push('deck_id = ?');
        params.push(filters.deckId);
      }
      if (filters.state) {
        conditions.push('state = ?');
        params.push(filters.state);
      }
      if (filters.cardType) {
        conditions.push('card_type = ?');
        params.push(filters.cardType);
      }
      if (filters.suspended !== undefined) {
        conditions.push('suspended = ?');
        params.push(filters.suspended ? 1 : 0);
      }

      const sql =
        conditions.length > 0
          ? `SELECT * FROM cards WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC, id ASC`
          : 'SELECT * FROM cards ORDER BY updated_at DESC, id ASC';
      const rows = db.prepare(sql).all(...params) as SqlRow[];

      const cards = rows.map(mapCardRow);
      const query = filters.search ? normalizeForCompare(filters.search) : '';
      const tagNorm = filters.tag ? normalizeForCompare(filters.tag) : '';

      return cards.filter((card) => {
        if (filters.leech && card.srs.lapses < LEECH_THRESHOLD) {
          return false;
        }
        if (tagNorm && !card.tags.some((t) => normalizeForCompare(t) === tagNorm)) {
          return false;
        }
        if (query) {
          const haystack = normalizeForCompare(
            [
              card.term,
              card.ipa,
              card.pos,
              card.meaningVi,
              card.collocations,
              card.synonyms,
              card.antonyms,
              card.tags.join(' '),
            ].join(' '),
          );
          if (!haystack.includes(query)) return false;
        }
        return true;
      });
    },

    createCard(input, now = Date.now()) {
      const deck = getDeck(input.deckId);
      if (!deck) {
        throw new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
      }
      const card: Card = {
        id: `card-${randomUUID()}`,
        deckId: input.deckId,
        cardType: input.cardType ?? 'basic',
        term: input.term,
        ipa: input.ipa ?? '',
        pos: input.pos ?? '',
        meaningVi: input.meaningVi,
        collocations: input.collocations ?? '',
        synonyms: input.synonyms ?? '',
        antonyms: input.antonyms ?? '',
        tags: input.tags ?? [],
        suspended: input.suspended ?? false,
        srs: createInitialSrsState(now),
        createdAt: now,
        updatedAt: now,
      };
      writeCardInsert(card);
      return card;
    },

    createCardWithVariants(input, now = Date.now()) {
      return runInTransaction(db, () => {
        const deck = getDeck(input.deckId);
        if (!deck) {
          throw new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
        }

        const primaryType: CardType = input.cardType ?? 'basic';
        const normTerm = normalizeForCompare(input.term);
        const rows = db
          .prepare('SELECT DISTINCT card_type FROM cards WHERE deck_id = ? AND norm_term = ?')
          .all(input.deckId, normTerm) as SqlRow[];

        const existingTypes = new Set<CardType>();
        for (const row of rows) {
          const rawType = row['card_type'];
          if (typeof rawType === 'string' && VALID_CARD_TYPES.has(rawType)) {
            existingTypes.add(rawType as CardType);
          }
        }

        const { typesToCreate, skippedTypes } = planMissingSiblingCardTypes(
          primaryType,
          existingTypes,
        );

        const buildCard = (cardType: CardType): Card => ({
          id: `card-${randomUUID()}`,
          deckId: input.deckId,
          cardType,
          term: input.term,
          ipa: input.ipa ?? '',
          pos: input.pos ?? '',
          meaningVi: input.meaningVi,
          collocations: input.collocations ?? '',
          synonyms: input.synonyms ?? '',
          antonyms: input.antonyms ?? '',
          tags: [...(input.tags ?? [])],
          suspended: input.suspended ?? false,
          srs: createInitialSrsState(now),
          createdAt: now,
          updatedAt: now,
        });

        const primaryCard = buildCard(primaryType);
        writeCardInsert(primaryCard);
        const createdCards: Card[] = [primaryCard];

        for (const siblingType of typesToCreate) {
          const siblingCard = buildCard(siblingType);
          writeCardInsert(siblingCard);
          createdCards.push(siblingCard);
        }

        return {
          card: primaryCard,
          createdCards,
          skippedTypes,
        };
      });
    },

    updateCard(id, patch, now = Date.now()) {
      const existing = getCard(id);
      if (!existing) return null;
      const targetDeckId = patch.deckId ?? existing.deckId;
      if (targetDeckId !== existing.deckId && !getDeck(targetDeckId)) {
        throw new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
      }
      const updated: Card = {
        ...existing,
        deckId: targetDeckId,
        cardType: patch.cardType ?? existing.cardType,
        term: patch.term ?? existing.term,
        ipa: patch.ipa ?? existing.ipa,
        pos: patch.pos ?? existing.pos,
        meaningVi: patch.meaningVi ?? existing.meaningVi,
        collocations: patch.collocations ?? existing.collocations,
        synonyms: patch.synonyms ?? existing.synonyms,
        antonyms: patch.antonyms ?? existing.antonyms,
        tags: patch.tags ?? existing.tags,
        suspended: patch.suspended ?? existing.suspended,
        updatedAt: now,
      };

      updateCardContentStmt.run(
        updated.deckId,
        updated.cardType,
        updated.term,
        normalizeForCompare(updated.term),
        updated.ipa,
        updated.pos,
        updated.meaningVi,
        updated.collocations,
        updated.synonyms,
        updated.antonyms,
        JSON.stringify(updated.tags),
        updated.suspended ? 1 : 0,
        updated.updatedAt,
        updated.id,
      );
      return updated;
    },

    deleteCard(id) {
      const res = db.prepare('DELETE FROM cards WHERE id = ?').run(id);
      return Number(res.changes) > 0;
    },

    resetCardProgress(id, now = Date.now()) {
      const existing = getCard(id);
      if (!existing) return null;
      const freshSrs = createInitialSrsState(now);
      updateCardSrsStmt.run(
        freshSrs.state,
        freshSrs.easeFactor,
        freshSrs.intervalDays,
        freshSrs.reps,
        freshSrs.lapses,
        freshSrs.stepIndex,
        freshSrs.dueAt,
        freshSrs.lastReviewedAt,
        now,
        id,
      );
      return {
        ...existing,
        srs: freshSrs,
        updatedAt: now,
      };
    },

    bulkCardAction(action, now = Date.now()) {
      const CHUNK_SIZE = 100;
      const uniqueIds = [...new Set(action.cardIds)];

      return runInTransaction(db, () => {
        if (action.action === 'moveToDeck' && !getDeck(action.targetDeckId)) {
          throw new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
        }

        let affectedCount = 0;
        const freshSrs = action.action === 'resetSrs' ? createInitialSrsState(now) : null;

        for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
          const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
          if (chunk.length === 0) continue;
          const placeholders = chunk.map(() => '?').join(', ');

          switch (action.action) {
            case 'setCardType': {
              const res = db
                .prepare(`UPDATE cards SET card_type = ?, updated_at = ? WHERE id IN (${placeholders})`)
                .run(action.cardType, now, ...chunk);
              affectedCount += Number(res.changes);
              break;
            }
            case 'moveToDeck': {
              const res = db
                .prepare(`UPDATE cards SET deck_id = ?, updated_at = ? WHERE id IN (${placeholders})`)
                .run(action.targetDeckId, now, ...chunk);
              affectedCount += Number(res.changes);
              break;
            }
            case 'suspend': {
              const res = db
                .prepare(`UPDATE cards SET suspended = 1, updated_at = ? WHERE id IN (${placeholders})`)
                .run(now, ...chunk);
              affectedCount += Number(res.changes);
              break;
            }
            case 'unsuspend': {
              const res = db
                .prepare(`UPDATE cards SET suspended = 0, updated_at = ? WHERE id IN (${placeholders})`)
                .run(now, ...chunk);
              affectedCount += Number(res.changes);
              break;
            }
            case 'resetSrs': {
              const srs = freshSrs!;
              const res = db
                .prepare(
                  `UPDATE cards SET
                    state = ?, ease_factor = ?, interval_days = ?, reps = ?,
                    lapses = ?, step_index = ?, due_at = ?, last_reviewed_at = ?, updated_at = ?
                  WHERE id IN (${placeholders})`,
                )
                .run(
                  srs.state,
                  srs.easeFactor,
                  srs.intervalDays,
                  srs.reps,
                  srs.lapses,
                  srs.stepIndex,
                  srs.dueAt,
                  srs.lastReviewedAt,
                  now,
                  ...chunk,
                );
              affectedCount += Number(res.changes);
              break;
            }
            case 'delete': {
              const res = db
                .prepare(`DELETE FROM cards WHERE id IN (${placeholders})`)
                .run(...chunk);
              affectedCount += Number(res.changes);
              break;
            }
          }
        }

        return {
          action: action.action,
          affectedCount,
          skippedCount: Math.max(0, action.cardIds.length - affectedCount),
        };
      });
    },

    getStudyQueue(now = Date.now(), deckId, options) {
      if (deckId && !getDeck(deckId)) {
        throw new RepositoryError(404, 'Không tìm thấy bộ thẻ cần học.');
      }
      const cards = listAllRawCards();
      const logs = listAllLogs();
      const settings = getSettings();
      const result = buildStudyQueue(cards, logs, settings, now, deckId, options);
      return {
        ...result,
        mcqPool: buildMcqPool(cards, deckId ?? new Set(result.queue.map((c) => c.deckId))),
        latestUndo: getLatestUndo(deckId),
      };
    },

    submitReview(cardId, rating, now = Date.now()) {
      return runInTransaction(db, () => {
        const card = getCard(cardId);
        if (!card) return null;
        const logId = `log-${randomUUID()}`;
        const { updatedCard, log } = applyReview(card, rating, now, logId);

        updateCardSrsStmt.run(
          updatedCard.srs.state,
          updatedCard.srs.easeFactor,
          updatedCard.srs.intervalDays,
          updatedCard.srs.reps,
          updatedCard.srs.lapses,
          updatedCard.srs.stepIndex,
          updatedCard.srs.dueAt,
          updatedCard.srs.lastReviewedAt,
          updatedCard.updatedAt,
          updatedCard.id,
        );

        insertLogStmt.run(
          log.id,
          log.cardId,
          log.deckId,
          log.rating,
          log.reviewedAt,
          log.dayKey,
          log.prevSnapshot.state,
          log.prevSnapshot.easeFactor,
          log.prevSnapshot.intervalDays,
          log.prevSnapshot.reps,
          log.prevSnapshot.lapses,
          log.prevSnapshot.stepIndex,
          log.prevSnapshot.dueAt,
          log.prevSnapshot.lastReviewedAt,
          log.prevSnapshot.updatedAt,
          log.newState,
          log.newIntervalDays,
        );

        const latestUndo: UndoSummary = {
          logId: log.id,
          cardId: updatedCard.id,
          deckId: updatedCard.deckId,
          term: updatedCard.term,
          rating: log.rating,
        };

        return {
          card: updatedCard,
          log,
          stats: getStats(now),
          latestUndo,
        };
      });
    },

    undoLastReview(options = {}, now = Date.now()) {
      return runInTransaction(db, () => {
        let logRow: SqlRow | undefined;
        if (options.logId) {
          logRow = db
            .prepare('SELECT * FROM review_logs WHERE id = ?')
            .get(options.logId) as SqlRow | undefined;
        } else if (options.deckId) {
          logRow = db
            .prepare(
              `SELECT rl.*
               FROM review_logs rl
               INNER JOIN cards c ON c.id = rl.card_id
               WHERE rl.deck_id = ?
                 AND c.last_reviewed_at = rl.reviewed_at
                 AND rl.id = (
                   SELECT r2.id
                   FROM review_logs r2
                   WHERE r2.card_id = rl.card_id
                   ORDER BY r2.rowid DESC
                   LIMIT 1
                 )
               ORDER BY rl.rowid DESC
               LIMIT 1`,
            )
            .get(options.deckId) as SqlRow | undefined;
        } else {
          logRow = db
            .prepare(
              `SELECT rl.*
               FROM review_logs rl
               INNER JOIN cards c ON c.id = rl.card_id
               WHERE c.last_reviewed_at = rl.reviewed_at
                 AND rl.id = (
                   SELECT r2.id
                   FROM review_logs r2
                   WHERE r2.card_id = rl.card_id
                   ORDER BY r2.rowid DESC
                   LIMIT 1
                 )
               ORDER BY rl.rowid DESC
               LIMIT 1`,
            )
            .get() as SqlRow | undefined;
        }

        if (!logRow) return null;
        const log = mapReviewLogRow(logRow);
        const card = getCard(log.cardId);
        if (!card) {
          db.prepare('DELETE FROM review_logs WHERE id = ?').run(log.id);
          return null;
        }

        // Prevent stale/reset logIds from overwriting newer SRS state or reverting manual resets.
        if (card.srs.lastReviewedAt !== log.reviewedAt) {
          return null;
        }
        if (options.logId) {
          const latestForCard = db
            .prepare(
              'SELECT id FROM review_logs WHERE card_id = ? ORDER BY rowid DESC LIMIT 1',
            )
            .get(log.cardId) as SqlRow | undefined;
          if (!latestForCard || asString(latestForCard['id']) !== log.id) {
            return null;
          }
        }

        const snap = log.prevSnapshot;
        updateCardSrsStmt.run(
          snap.state,
          snap.easeFactor,
          snap.intervalDays,
          snap.reps,
          snap.lapses,
          snap.stepIndex,
          snap.dueAt,
          snap.lastReviewedAt,
          snap.updatedAt,
          card.id,
        );

        db.prepare('DELETE FROM review_logs WHERE id = ?').run(log.id);

        const restoredCard: Card = {
          ...card,
          srs: {
            state: snap.state,
            easeFactor: snap.easeFactor,
            intervalDays: snap.intervalDays,
            reps: snap.reps,
            lapses: snap.lapses,
            stepIndex: snap.stepIndex,
            dueAt: snap.dueAt,
            lastReviewedAt: snap.lastReviewedAt,
          },
          updatedAt: snap.updatedAt,
        };

        return {
          restoredCard,
          undoneLogId: log.id,
          latestUndo: getLatestUndo(options.deckId),
          stats: getStats(now),
        };
      });
    },

    updateSettings(patch) {
      const current = getSettings();
      const next: StudySettings = {
        dailyNewLimit: patch.dailyNewLimit ?? current.dailyNewLimit,
        dailyReviewLimit: patch.dailyReviewLimit ?? current.dailyReviewLimit,
        accent: patch.accent ?? current.accent,
        theme: patch.theme ?? current.theme,
        defaultStudyMode: patch.defaultStudyMode ?? current.defaultStudyMode,
        autoPlayAudio: patch.autoPlayAudio ?? current.autoPlayAudio,
        speechRate: patch.speechRate ?? current.speechRate,
      };
      db.prepare(`
        UPDATE settings SET
          daily_new_limit = ?,
          daily_review_limit = ?,
          accent = ?,
          theme = ?,
          default_study_mode = ?,
          auto_play_audio = ?,
          speech_rate = ?
        WHERE id = 1
      `).run(
        next.dailyNewLimit,
        next.dailyReviewLimit,
        next.accent,
        next.theme,
        next.defaultStudyMode,
        next.autoPlayAudio ? 1 : 0,
        next.speechRate,
      );
      return next;
    },

    commitImport(params) {
      const {
        fileBytes,
        fileName,
        sheetName,
        hasHeader,
        mapping,
        strategy,
        cardTypes,
        deckId,
        newDeckName,
        now = Date.now(),
      } = params;

      const cardTypesRes = resolveImportCardTypes(cardTypes);
      if (!cardTypesRes.ok) {
        throw new RepositoryError(400, cardTypesRes.error);
      }
      const effectiveCardTypes = cardTypesRes.value;

      const parsed = parseSpreadsheetBytes(fileBytes, fileName);
      if (!parsed.ok) {
        throw new RepositoryError(400, parsed.error);
      }
      const matrix = parsed.value.sheets.get(sheetName);
      if (!matrix) {
        throw new RepositoryError(400, `Không tìm thấy trang tính "${sheetName}".`);
      }

      const table = extractSheetTable(matrix, hasHeader);
      if (mapping.length > table.headers.length) {
        throw new RepositoryError(400, 'Số cột ánh xạ vượt quá số cột thực tế của trang tính.');
      }

      return runInTransaction(db, () => {
        let targetDeck: Deck;
        const cleanNewName = newDeckName?.normalize('NFC').trim() ?? '';

        if (cleanNewName.length > 0) {
          const newDeckId = `deck-${randomUUID()}`;
          insertDeckStmt.run(newDeckId, cleanNewName.slice(0, 120), '', now, now);
          targetDeck = {
            id: newDeckId,
            name: cleanNewName.slice(0, 120),
            description: '',
            createdAt: now,
            updatedAt: now,
          };
        } else if (deckId) {
          const existingDeck = getDeck(deckId);
          if (!existingDeck) {
            throw new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
          }
          targetDeck = existingDeck;
        } else {
          throw new RepositoryError(400, 'Vui lòng chọn bộ thẻ đích hoặc nhập tên bộ thẻ mới.');
        }

        const existingCards = listCardsByDeck(targetDeck.id);
        const preview = buildImportPreview(table.rows, mapping, existingCards, hasHeader);
        if (!preview.hasRequiredMapping) {
          throw new RepositoryError(
            400,
            'Vui lòng ánh xạ đủ 2 cột bắt buộc: Từ vựng và Nghĩa tiếng Việt.',
          );
        }

        if (strategy === 'keep') {
          const validRows =
            preview.counts.valid +
            preview.counts.duplicateExisting +
            preview.counts.duplicateInFile;
          if (validRows * effectiveCardTypes.length > MAX_IMPORT_GENERATED_CARDS) {
            throw new RepositoryError(400, formatMaxImportCardsError());
          }
        }

        const plan = planImportCommit({
          rows: table.rows,
          mapping,
          existingCards,
          deckId: targetDeck.id,
          strategy,
          cardTypes: effectiveCardTypes,
          maxGeneratedCards: MAX_IMPORT_GENERATED_CARDS,
          now,
          idFactory: () => `card-${randomUUID()}`,
        });

        if (plan.limitExceeded || plan.toInsert.length + plan.toUpdate.length > MAX_IMPORT_GENERATED_CARDS) {
          throw new RepositoryError(400, formatMaxImportCardsError());
        }

        for (const card of plan.toInsert) {
          writeCardInsert(card);
        }
        for (const card of plan.toUpdate) {
          updateCardContentStmt.run(
            card.deckId,
            card.cardType,
            card.term,
            normalizeForCompare(card.term),
            card.ipa,
            card.pos,
            card.meaningVi,
            card.collocations,
            card.synonyms,
            card.antonyms,
            JSON.stringify(card.tags),
            card.suspended ? 1 : 0,
            card.updatedAt,
            card.id,
          );
        }

        const deckCards = listCardsByDeck(targetDeck.id);
        return {
          deck: {
            ...targetDeck,
            stats: computeDeckStats(deckCards, targetDeck.id, now),
          },
          insertedCount: plan.toInsert.length,
          updatedCount: plan.toUpdate.length,
          skippedCount: plan.skippedCount,
          invalidCount: plan.invalidCount,
          truncatedCellCount: parsed.value.truncatedCellCount,
        };
      });
    },

    exportFullState() {
      const deckRows = db.prepare('SELECT * FROM decks ORDER BY created_at ASC').all() as SqlRow[];
      const cardRows = db.prepare('SELECT * FROM cards ORDER BY created_at ASC').all() as SqlRow[];
      const logRows = db
        .prepare('SELECT * FROM review_logs ORDER BY reviewed_at ASC, rowid ASC')
        .all() as SqlRow[];
      return {
        schemaVersion: SCHEMA_VERSION,
        decks: deckRows.map(mapDeckRow),
        cards: cardRows.map(mapCardRow),
        reviewLogs: logRows.map(mapReviewLogRow),
        settings: getSettings(),
      };
    },

    restoreFullState(state) {
      return runInTransaction(db, () => {
        db.exec('DELETE FROM review_logs;');
        db.exec('DELETE FROM cards;');
        db.exec('DELETE FROM decks;');

        for (const deck of state.decks) {
          insertDeckStmt.run(deck.id, deck.name, deck.description, deck.createdAt, deck.updatedAt);
        }
        for (const card of state.cards) {
          writeCardInsert(card);
        }
        for (const log of state.reviewLogs) {
          insertLogStmt.run(
            log.id,
            log.cardId,
            log.deckId,
            log.rating,
            log.reviewedAt,
            log.dayKey,
            log.prevSnapshot.state,
            log.prevSnapshot.easeFactor,
            log.prevSnapshot.intervalDays,
            log.prevSnapshot.reps,
            log.prevSnapshot.lapses,
            log.prevSnapshot.stepIndex,
            log.prevSnapshot.dueAt,
            log.prevSnapshot.lastReviewedAt,
            log.prevSnapshot.updatedAt,
            log.newState,
            log.newIntervalDays,
          );
        }

        db.prepare(`
          UPDATE settings SET
            daily_new_limit = ?,
            daily_review_limit = ?,
            accent = ?,
            theme = ?,
            default_study_mode = ?,
            auto_play_audio = ?,
            speech_rate = ?
          WHERE id = 1
        `).run(
          state.settings.dailyNewLimit,
          state.settings.dailyReviewLimit,
          state.settings.accent,
          state.settings.theme,
          state.settings.defaultStudyMode,
          state.settings.autoPlayAudio ? 1 : 0,
          state.settings.speechRate,
        );

        db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded', '1')").run();

        return {
          deckCount: state.decks.length,
          cardCount: state.cards.length,
          logCount: state.reviewLogs.length,
        };
      });
    },

    resetToSeed(now = Date.now()) {
      const seed = createSeedState(now);
      runInTransaction(db, () => {
        db.exec('DELETE FROM review_logs;');
        db.exec('DELETE FROM cards;');
        db.exec('DELETE FROM decks;');

        for (const deck of seed.decks) {
          insertDeckStmt.run(deck.id, deck.name, deck.description, deck.createdAt, deck.updatedAt);
        }
        for (const card of seed.cards) {
          writeCardInsert(card);
        }
        db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded', '1')").run();
      });
      return getBootstrap(now);
    },

    close() {
      db.close();
    },
  };
  } catch (err) {
    try {
      db.close();
    } catch {
      // Ignore close error while propagating startup failure.
    }
    throw err;
  }
}

const globalForLexicon = globalThis as typeof globalThis & {
  __lexiconRepository?: LexiconRepository;
};

export function getRepository(): LexiconRepository {
  if (!globalForLexicon.__lexiconRepository) {
    globalForLexicon.__lexiconRepository = createLexiconRepository();
  }
  return globalForLexicon.__lexiconRepository;
}
