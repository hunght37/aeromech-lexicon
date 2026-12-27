import { randomUUID } from 'node:crypto';
import { getSiblingCardTypes } from '@/core/card-variants';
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
  Card,
  Deck,
  DeckWithStats,
  StatsSummary,
  StudySettings,
  UndoSummary,
} from '@/core/types';
import {
  LEECH_THRESHOLD,
  MAX_IMPORT_GENERATED_CARDS,
  MAX_IMPORT_RPC_BYTES,
  SCHEMA_VERSION,
} from '@/core/types';
import { formatMaxImportCardsError, resolveImportCardTypes } from '@/core/validation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AuthRequiredError, RepositoryError } from './errors';
import type { AsyncLexiconRepository } from './repo-types';
import {
  asString,
  asRating,
  mapPgCardRow,
  mapPgCreateCardVariantsResult,
  mapPgDeckRow,
  mapPgReviewLogRow,
  mapPgSettingsRow,
  mapSupabaseError,
  remapBackupForUser,
  remapSeedForUser,
  toRpcCardPayload,
  toRpcUpdateCardPayload,
  type SqlRow,
  type SupabaseErrorLike,
} from './supabase-mappers';

const PAGE_SIZE = 1000;
const UNDO_SCAN_BATCH = 25;

export interface CommitImportRpcPayload {
  p_new_deck: Deck | null;
  p_target_deck_id: string | null;
  p_to_insert: Array<ReturnType<typeof toRpcCardPayload>>;
  p_to_update: Array<ReturnType<typeof toRpcUpdateCardPayload>>;
}

export function buildCommitImportRpcPayload(params: {
  newDeckPayload: Deck | null;
  targetDeckId: string;
  toInsert: readonly Card[];
  toUpdate: readonly Card[];
  maxBytes?: number;
}): CommitImportRpcPayload {
  const {
    newDeckPayload,
    targetDeckId,
    toInsert,
    toUpdate,
    maxBytes = MAX_IMPORT_RPC_BYTES,
  } = params;
  const pTargetDeckId = newDeckPayload ? null : targetDeckId;
  const exceedError = () =>
    new RepositoryError(
      400,
      'Dung lượng dữ liệu nhập quá lớn cho một lần xử lý. Vui lòng tách nhỏ tệp Excel hoặc giảm số loại thẻ.',
    );

  let runningBytes = Buffer.byteLength(
    JSON.stringify({
      p_new_deck: newDeckPayload,
      p_target_deck_id: pTargetDeckId,
      p_to_insert: [],
      p_to_update: [],
    }),
    'utf8',
  );
  if (runningBytes > maxBytes) {
    throw exceedError();
  }

  const pToInsert: Array<ReturnType<typeof toRpcCardPayload>> = [];
  for (let i = 0; i < toInsert.length; i += 1) {
    const entry = toRpcCardPayload(toInsert[i]!);
    runningBytes += Buffer.byteLength(JSON.stringify(entry), 'utf8') + (i > 0 ? 1 : 0);
    if (runningBytes > maxBytes) {
      throw exceedError();
    }
    pToInsert.push(entry);
  }

  const pToUpdate: Array<ReturnType<typeof toRpcUpdateCardPayload>> = [];
  for (let i = 0; i < toUpdate.length; i += 1) {
    const entry = toRpcUpdateCardPayload(toUpdate[i]!);
    runningBytes += Buffer.byteLength(JSON.stringify(entry), 'utf8') + (i > 0 ? 1 : 0);
    if (runningBytes > maxBytes) {
      throw exceedError();
    }
    pToUpdate.push(entry);
  }

  return {
    p_new_deck: newDeckPayload,
    p_target_deck_id: pTargetDeckId,
    p_to_insert: pToInsert,
    p_to_update: pToUpdate,
  };
}

async function fetchAllRows(
  fetchPage: (from: number, to: number) => PromiseLike<{
    data: unknown[] | null;
    error: SupabaseErrorLike | null;
  }>,
  fallbackMessage: string,
): Promise<SqlRow[]> {
  const all: SqlRow[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await fetchPage(offset, offset + PAGE_SIZE - 1);
    if (error) {
      throw mapSupabaseError(error, fallbackMessage);
    }
    const page = (data ?? []) as SqlRow[];
    all.push(...page);
    if (page.length < PAGE_SIZE) {
      break;
    }
    offset += PAGE_SIZE;
  }

  return all;
}

function isPlainRecord(value: unknown): value is SqlRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createSupabaseRepository(): AsyncLexiconRepository {
  let cachedUserId: string | null = null;
  let cachedClientPromise: ReturnType<typeof createSupabaseServerClient> | null = null;

  function getClient() {
    if (!cachedClientPromise) {
      cachedClientPromise = createSupabaseServerClient();
    }
    return cachedClientPromise;
  }

  async function requireAuth() {
    const supabase = await getClient();
    if (cachedUserId) {
      return { supabase, userId: cachedUserId };
    }
    const { data, error } = await supabase.auth.getClaims();
    const sub = data?.claims?.sub;
    if (error || typeof sub !== 'string' || sub.trim().length === 0) {
      throw new AuthRequiredError();
    }
    cachedUserId = sub;
    return { supabase, userId: sub };
  }

  async function listAllRawCards(ascending: boolean = false): Promise<Card[]> {
    const { supabase, userId } = await requireAuth();
    const rows = await fetchAllRows(
      (from, to) =>
        supabase
          .from('cards')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending })
          .order('id', { ascending: true })
          .range(from, to),
      'Không thể tải danh sách thẻ.',
    );
    return rows.map(mapPgCardRow);
  }

  async function listAllLogs(ascending: boolean = false) {
    const { supabase, userId } = await requireAuth();
    const rows = await fetchAllRows(
      (from, to) =>
        supabase
          .from('review_logs')
          .select('*')
          .eq('user_id', userId)
          .order('seq', { ascending })
          .range(from, to),
      'Không thể tải lịch sử ôn tập.',
    );
    return rows.map(mapPgReviewLogRow);
  }

  async function listAllDecksRaw(): Promise<Deck[]> {
    const { supabase, userId } = await requireAuth();
    const rows = await fetchAllRows(
      (from, to) =>
        supabase
          .from('decks')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      'Không thể tải danh sách bộ thẻ.',
    );
    return rows.map(mapPgDeckRow);
  }

  async function getSettings(): Promise<StudySettings> {
    const { supabase, userId } = await requireAuth();
    const { data, error } = await supabase
      .from('settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      throw mapSupabaseError(error, 'Không thể tải cài đặt học tập.');
    }
    return mapPgSettingsRow(data as SqlRow | null);
  }

  async function getDeck(id: string): Promise<Deck | null> {
    const { supabase, userId } = await requireAuth();
    const { data, error } = await supabase
      .from('decks')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      throw mapSupabaseError(error, 'Không thể tải thông tin bộ thẻ.');
    }
    return data ? mapPgDeckRow(data as SqlRow) : null;
  }

  async function getCard(id: string): Promise<Card | null> {
    const { supabase, userId } = await requireAuth();
    const { data, error } = await supabase
      .from('cards')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      throw mapSupabaseError(error, 'Không thể tải thông tin thẻ.');
    }
    return data ? mapPgCardRow(data as SqlRow) : null;
  }

  async function listCardsByDeck(deckId: string): Promise<Card[]> {
    const { supabase, userId } = await requireAuth();
    const rows = await fetchAllRows(
      (from, to) =>
        supabase
          .from('cards')
          .select('*')
          .eq('user_id', userId)
          .eq('deck_id', deckId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      'Không thể tải danh sách thẻ trong bộ thẻ.',
    );
    return rows.map(mapPgCardRow);
  }

  async function ensureSeeded(now: number): Promise<void> {
    const { supabase, userId } = await requireAuth();
    const { data, error } = await supabase
      .from('app_meta')
      .select('seeded')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      throw mapSupabaseError(error, 'Không thể kiểm tra trạng thái dữ liệu khởi tạo.');
    }
    if ((data as { seeded?: unknown } | null)?.seeded === true) {
      return;
    }

    const remapped = remapSeedForUser(createSeedState(now));
    const { error: rpcError } = await supabase.rpc('ensure_seeded_tx', {
      p_decks: remapped.decks,
      p_cards: remapped.cards.map(toRpcCardPayload),
    });
    if (rpcError) {
      throw mapSupabaseError(rpcError, 'Không thể khởi tạo dữ liệu mẫu.');
    }
  }

  function computeTagsFromCards(cards: readonly Card[]): string[] {
    const seen = new Map<string, string>();
    for (const card of cards) {
      for (const tag of card.tags) {
        const key = normalizeForCompare(tag);
        if (!seen.has(key)) seen.set(key, tag);
      }
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, 'vi'));
  }

  function computeDecksWithStats(
    rawDecks: readonly Deck[],
    allCards: readonly Card[],
    now: number,
  ): DeckWithStats[] {
    return rawDecks.map((deck) => ({
      ...deck,
      stats: computeDeckStats(allCards, deck.id, now),
    }));
  }

  function computeStatsSnapshot(
    rawDecks: readonly Deck[],
    allCards: readonly Card[],
    logs: ReturnType<typeof mapPgReviewLogRow>[],
    settings: StudySettings,
    now: number,
  ): StatsSummary {
    let totalDue = 0;
    for (const deck of rawDecks) {
      totalDue += computeDeckStats(allCards, deck.id, now).dueNow;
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

  async function getStats(now: number = Date.now()): Promise<StatsSummary> {
    const [rawDecks, allCards, logs, settings] = await Promise.all([
      listAllDecksRaw(),
      listAllRawCards(false),
      listAllLogs(false),
      getSettings(),
    ]);
    return computeStatsSnapshot(rawDecks, allCards, logs, settings, now);
  }

  async function getLatestUndo(deckId?: string): Promise<UndoSummary | null> {
    const { supabase, userId } = await requireAuth();
    // Scanning in descending seq order guarantees the first row seen per cardId is its latest log.
    const seenCardIds = new Set<string>();
    let offset = 0;

    while (true) {
      let query = supabase
        .from('review_logs')
        .select('id, card_id, deck_id, rating, reviewed_at, seq')
        .eq('user_id', userId)
        .order('seq', { ascending: false })
        .range(offset, offset + UNDO_SCAN_BATCH - 1);
      if (deckId) {
        query = query.eq('deck_id', deckId);
      }

      const { data: logData, error: logError } = await query;
      if (logError) {
        throw mapSupabaseError(logError, 'Không thể tải lượt ôn gần nhất.');
      }
      const logs = (logData ?? []) as SqlRow[];
      if (logs.length === 0) {
        return null;
      }

      const candidates: SqlRow[] = [];
      const cardIds: string[] = [];
      for (const row of logs) {
        const cardId = asString(row['card_id']);
        if (!cardId || seenCardIds.has(cardId)) continue;
        seenCardIds.add(cardId);
        candidates.push(row);
        cardIds.push(cardId);
      }

      if (cardIds.length > 0) {
        const { data: cardData, error: cardError } = await supabase
          .from('cards')
          .select('id, term, last_reviewed_at')
          .eq('user_id', userId)
          .in('id', cardIds);
        if (cardError) {
          throw mapSupabaseError(cardError, 'Không thể đối chiếu thẻ để hoàn tác.');
        }

        const cardById = new Map<string, SqlRow>();
        for (const c of (cardData ?? []) as SqlRow[]) {
          cardById.set(asString(c['id']), c);
        }

        for (const row of candidates) {
          const cardId = asString(row['card_id']);
          const card = cardById.get(cardId);
          if (!card) continue;
          const cardLastReviewed =
            card['last_reviewed_at'] === null || card['last_reviewed_at'] === undefined
              ? null
              : Number(card['last_reviewed_at']);
          const logReviewedAt = Number(row['reviewed_at']);
          if (
            cardLastReviewed !== null &&
            Number.isFinite(logReviewedAt) &&
            cardLastReviewed === logReviewedAt
          ) {
            return {
              logId: asString(row['id']),
              cardId,
              deckId: asString(row['deck_id']),
              term: asString(card['term']),
              rating: asRating(row['rating']),
            };
          }
        }
      }

      if (logs.length < UNDO_SCAN_BATCH) {
        return null;
      }
      offset += UNDO_SCAN_BATCH;
    }
  }

  async function getBootstrap(now: number = Date.now()): Promise<BootstrapSnapshot> {
    await ensureSeeded(now);
    const [rawDecks, allCards, logs, settings, latestUndo] = await Promise.all([
      listAllDecksRaw(),
      listAllRawCards(false),
      listAllLogs(false),
      getSettings(),
      getLatestUndo(),
    ]);
    return {
      decks: computeDecksWithStats(rawDecks, allCards, now),
      stats: computeStatsSnapshot(rawDecks, allCards, logs, settings, now),
      settings,
      allTags: computeTagsFromCards(allCards),
      latestUndo,
      serverNow: now,
    };
  }

  return {
    async healthCheck() {
      let authenticated = false;
      try {
        const supabase = await getClient();
        const { data, error } = await supabase.auth.getClaims();
        authenticated =
          !error && typeof data?.claims?.sub === 'string' && data.claims.sub.trim().length > 0;
      } catch {
        authenticated = false;
      }
      return {
        ok: true,
        db: 'supabase',
        mode: 'supabase',
        authenticated,
      };
    },

    getBootstrap,
    getDeck,
    getCard,
    listCardsByDeck,
    getStats,
    getLatestUndo,
    getSettings,

    async listDecks(now = Date.now()) {
      const [rawDecks, allCards] = await Promise.all([listAllDecksRaw(), listAllRawCards(false)]);
      return computeDecksWithStats(rawDecks, allCards, now);
    },

    async createDeck(input, now = Date.now()) {
      const { supabase, userId } = await requireAuth();
      const id = `deck-${randomUUID()}`;
      const { data, error } = await supabase
        .from('decks')
        .insert({
          id,
          user_id: userId,
          name: input.name,
          description: input.description,
          created_at: now,
          updated_at: now,
        })
        .select('*')
        .single();
      if (error) {
        throw mapSupabaseError(error, 'Không thể tạo bộ thẻ mới.');
      }
      const deck = mapPgDeckRow(data as SqlRow);
      return {
        ...deck,
        stats: computeDeckStats([], deck.id, now),
      };
    },

    async updateDeck(id, patch, now = Date.now()) {
      const { supabase, userId } = await requireAuth();
      const existing = await getDeck(id);
      if (!existing) return null;

      const nextName = patch.name ?? existing.name;
      const nextDescription = patch.description ?? existing.description;
      const { data, error } = await supabase
        .from('decks')
        .update({
          name: nextName,
          description: nextDescription,
          updated_at: now,
        })
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();
      if (error) {
        throw mapSupabaseError(error, 'Không thể cập nhật bộ thẻ.');
      }
      if (!data) return null;

      const deck = mapPgDeckRow(data as SqlRow);
      const cards = await listCardsByDeck(id);
      return {
        ...deck,
        stats: computeDeckStats(cards, deck.id, now),
      };
    },

    async deleteDeck(id) {
      const { supabase, userId } = await requireAuth();
      const { data, error } = await supabase
        .from('decks')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .select('id')
        .maybeSingle();
      if (error) {
        throw mapSupabaseError(error, 'Không thể xóa bộ thẻ.');
      }
      return data !== null;
    },

    async listCards(filters = {}) {
      const { supabase, userId } = await requireAuth();
      const rows = await fetchAllRows(
        (from, to) => {
          let query = supabase
            .from('cards')
            .select('*')
            .eq('user_id', userId);
          if (filters.deckId) {
            query = query.eq('deck_id', filters.deckId);
          }
          if (filters.state) {
            query = query.eq('state', filters.state);
          }
          if (filters.cardType) {
            query = query.eq('card_type', filters.cardType);
          }
          if (filters.suspended !== undefined) {
            query = query.eq('suspended', filters.suspended);
          }
          if (filters.leech) {
            query = query.gte('lapses', LEECH_THRESHOLD);
          }
          return query
            .order('updated_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to);
        },
        'Không thể tải danh sách thẻ.',
      );

      const cards = rows.map(mapPgCardRow);
      const queryText = filters.search ? normalizeForCompare(filters.search) : '';
      const tagNorm = filters.tag ? normalizeForCompare(filters.tag) : '';

      return cards.filter((card) => {
        if (filters.leech && card.srs.lapses < LEECH_THRESHOLD) {
          return false;
        }
        if (tagNorm && !card.tags.some((t) => normalizeForCompare(t) === tagNorm)) {
          return false;
        }
        if (queryText) {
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
          if (!haystack.includes(queryText)) return false;
        }
        return true;
      });
    },

    async createCard(input, now = Date.now()) {
      const { supabase, userId } = await requireAuth();
      const deck = await getDeck(input.deckId);
      if (!deck) {
        throw new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
      }

      const freshSrs = createInitialSrsState(now);
      const id = `card-${randomUUID()}`;
      const { data, error } = await supabase
        .from('cards')
        .insert({
          id,
          user_id: userId,
          deck_id: input.deckId,
          card_type: input.cardType ?? 'basic',
          term: input.term,
          norm_term: normalizeForCompare(input.term),
          ipa: input.ipa ?? '',
          pos: input.pos ?? '',
          meaning_vi: input.meaningVi,
          collocations: input.collocations ?? '',
          synonyms: input.synonyms ?? '',
          antonyms: input.antonyms ?? '',
          tags: input.tags ?? [],
          suspended: input.suspended ?? false,
          state: freshSrs.state,
          ease_factor: freshSrs.easeFactor,
          interval_days: freshSrs.intervalDays,
          reps: freshSrs.reps,
          lapses: freshSrs.lapses,
          step_index: freshSrs.stepIndex,
          due_at: freshSrs.dueAt,
          last_reviewed_at: freshSrs.lastReviewedAt,
          created_at: now,
          updated_at: now,
        })
        .select('*')
        .single();
      if (error) {
        throw mapSupabaseError(error, 'Không thể tạo thẻ từ vựng mới.');
      }
      return mapPgCardRow(data as SqlRow);
    },

    async createCardWithVariants(input, now = Date.now()) {
      const { supabase } = await requireAuth();
      const primaryType = input.cardType ?? 'basic';
      const primaryCard: Card = {
        id: `card-${randomUUID()}`,
        deckId: input.deckId,
        cardType: primaryType,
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
      };
      const siblingDescriptors = getSiblingCardTypes(primaryCard.cardType).map((cardType) => ({
        id: `card-${randomUUID()}`,
        cardType,
      }));
      const { data, error } = await supabase.rpc('create_card_with_variants_tx', {
        p_primary_card: toRpcCardPayload(primaryCard),
        p_sibling_cards: siblingDescriptors,
      });
      if (error) {
        throw mapSupabaseError(error, 'Không thể tạo thẻ từ vựng mới.');
      }
      return mapPgCreateCardVariantsResult(data);
    },

    async updateCard(id, patch, now = Date.now()) {
      const { supabase, userId } = await requireAuth();
      const existing = await getCard(id);
      if (!existing) return null;

      const targetDeckId = patch.deckId ?? existing.deckId;
      if (targetDeckId !== existing.deckId) {
        const targetDeck = await getDeck(targetDeckId);
        if (!targetDeck) {
          throw new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
        }
      }

      const nextTerm = patch.term ?? existing.term;
      const { data, error } = await supabase
        .from('cards')
        .update({
          deck_id: targetDeckId,
          card_type: patch.cardType ?? existing.cardType,
          term: nextTerm,
          norm_term: normalizeForCompare(nextTerm),
          ipa: patch.ipa ?? existing.ipa,
          pos: patch.pos ?? existing.pos,
          meaning_vi: patch.meaningVi ?? existing.meaningVi,
          collocations: patch.collocations ?? existing.collocations,
          synonyms: patch.synonyms ?? existing.synonyms,
          antonyms: patch.antonyms ?? existing.antonyms,
          tags: patch.tags ?? existing.tags,
          suspended: patch.suspended ?? existing.suspended,
          updated_at: now,
        })
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();
      if (error) {
        throw mapSupabaseError(error, 'Không thể cập nhật thẻ từ vựng.');
      }
      return data ? mapPgCardRow(data as SqlRow) : null;
    },

    async deleteCard(id) {
      const { supabase, userId } = await requireAuth();
      const { data, error } = await supabase
        .from('cards')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .select('id')
        .maybeSingle();
      if (error) {
        throw mapSupabaseError(error, 'Không thể xóa thẻ từ vựng.');
      }
      return data !== null;
    },

    async resetCardProgress(id, now = Date.now()) {
      const { supabase, userId } = await requireAuth();
      const freshSrs = createInitialSrsState(now);
      const { data, error } = await supabase
        .from('cards')
        .update({
          state: freshSrs.state,
          ease_factor: freshSrs.easeFactor,
          interval_days: freshSrs.intervalDays,
          reps: freshSrs.reps,
          lapses: freshSrs.lapses,
          step_index: freshSrs.stepIndex,
          due_at: freshSrs.dueAt,
          last_reviewed_at: freshSrs.lastReviewedAt,
          updated_at: now,
        })
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();
      if (error) {
        throw mapSupabaseError(error, 'Không thể đặt lại tiến độ học của thẻ.');
      }
      return data ? mapPgCardRow(data as SqlRow) : null;
    },

    async bulkCardAction(action, now = Date.now()) {
      const { supabase } = await requireAuth();
      const { data, error } = await supabase.rpc('bulk_cards_tx', {
        p_action: action.action,
        p_card_ids: action.cardIds,
        p_card_type: action.action === 'setCardType' ? action.cardType : null,
        p_target_deck_id: action.action === 'moveToDeck' ? action.targetDeckId : null,
        p_now: now,
      });
      if (error) {
        throw mapSupabaseError(error, 'Không thể thực hiện thao tác hàng loạt.');
      }
      const affectedCount =
        typeof data === 'number' && Number.isFinite(data) ? Math.max(0, Math.floor(data)) : 0;
      return {
        action: action.action,
        affectedCount,
        skippedCount: Math.max(0, action.cardIds.length - affectedCount),
      };
    },

    async getStudyQueue(now = Date.now(), deckId, options) {
      if (deckId) {
        const deck = await getDeck(deckId);
        if (!deck) {
          throw new RepositoryError(404, 'Không tìm thấy bộ thẻ cần học.');
        }
      }
      const [cards, logs, settings, latestUndo] = await Promise.all([
        listAllRawCards(false),
        listAllLogs(false),
        getSettings(),
        getLatestUndo(deckId),
      ]);
      const result = buildStudyQueue(cards, logs, settings, now, deckId, options);
      return {
        ...result,
        mcqPool: buildMcqPool(cards, deckId ?? new Set(result.queue.map((c) => c.deckId))),
        latestUndo,
      };
    },

    async submitReview(cardId, rating, now = Date.now()) {
      const { supabase } = await requireAuth();
      const card = await getCard(cardId);
      if (!card) return null;

      const logId = `log-${randomUUID()}`;
      const { updatedCard, log } = applyReview(card, rating, now, logId);
      const { error } = await supabase.rpc('apply_review_tx', {
        p_card_id: card.id,
        p_next_srs: updatedCard.srs,
        p_updated_at: updatedCard.updatedAt,
        p_log: log,
      });
      if (error) {
        if (error.code === 'P0002') return null;
        throw mapSupabaseError(error, 'Không thể lưu kết quả ôn tập.');
      }

      const latestUndo: UndoSummary = {
        logId: log.id,
        cardId: updatedCard.id,
        deckId: updatedCard.deckId,
        term: updatedCard.term,
        rating: log.rating,
      };
      const stats = await getStats(now);
      return { card: updatedCard, log, stats, latestUndo };
    },

    async undoLastReview(options = {}, now = Date.now()) {
      const { supabase } = await requireAuth();
      let targetLogId: string | null = options.logId ?? null;

      if (!targetLogId && options.deckId) {
        const latestInDeck = await getLatestUndo(options.deckId);
        if (!latestInDeck) return null;
        targetLogId = latestInDeck.logId;
      }

      const { data, error } = await supabase.rpc('undo_latest_review_tx', {
        p_log_id: targetLogId,
      });
      if (error) {
        throw mapSupabaseError(error, 'Không thể hoàn tác lượt ôn vừa rồi.');
      }
      if (!data || !isPlainRecord(data)) {
        return null;
      }

      const undoneLogId = asString(data['undoneLogId']);
      const cardRow = data['card'];
      if (!undoneLogId || !isPlainRecord(cardRow)) {
        return null;
      }

      const [latestUndo, stats] = await Promise.all([getLatestUndo(options.deckId), getStats(now)]);
      return {
        restoredCard: mapPgCardRow(cardRow),
        undoneLogId,
        latestUndo,
        stats,
      };
    },

    async getAllTags() {
      const { supabase, userId } = await requireAuth();
      const rows = await fetchAllRows(
        (from, to) =>
          supabase
            .from('cards')
            .select('tags')
            .eq('user_id', userId)
            .order('id', { ascending: true })
            .range(from, to),
        'Không thể tải danh sách thẻ phân loại.',
      );
      const seen = new Map<string, string>();
      for (const row of rows) {
        const tags = row['tags'];
        if (!Array.isArray(tags)) continue;
        for (const tag of tags) {
          if (typeof tag === 'string' && tag.trim().length > 0) {
            const key = normalizeForCompare(tag);
            if (!seen.has(key)) seen.set(key, tag);
          }
        }
      }
      return [...seen.values()].sort((a, b) => a.localeCompare(b, 'vi'));
    },

    async updateSettings(patch) {
      const { supabase, userId } = await requireAuth();
      const current = await getSettings();
      const next: StudySettings = {
        dailyNewLimit: patch.dailyNewLimit ?? current.dailyNewLimit,
        dailyReviewLimit: patch.dailyReviewLimit ?? current.dailyReviewLimit,
        accent: patch.accent ?? current.accent,
        theme: patch.theme ?? current.theme,
        defaultStudyMode: patch.defaultStudyMode ?? current.defaultStudyMode,
        autoPlayAudio: patch.autoPlayAudio ?? current.autoPlayAudio,
        speechRate: patch.speechRate ?? current.speechRate,
      };
      const { data, error } = await supabase
        .from('settings')
        .upsert(
          {
            user_id: userId,
            daily_new_limit: next.dailyNewLimit,
            daily_review_limit: next.dailyReviewLimit,
            accent: next.accent,
            theme: next.theme,
            default_study_mode: next.defaultStudyMode,
            auto_play_audio: next.autoPlayAudio,
            speech_rate: next.speechRate,
          },
          { onConflict: 'user_id' },
        )
        .select('*')
        .single();
      if (error) {
        throw mapSupabaseError(error, 'Không thể lưu cài đặt.');
      }
      return mapPgSettingsRow(data as SqlRow);
    },

    async commitImport(params) {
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

      const { supabase } = await requireAuth();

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

      let targetDeck: Deck;
      let newDeckPayload: Deck | null = null;
      let existingCards: Card[];
      const cleanNewName = newDeckName?.normalize('NFC').trim() ?? '';

      if (cleanNewName.length > 0) {
        targetDeck = {
          id: `deck-${randomUUID()}`,
          name: cleanNewName.slice(0, 120),
          description: '',
          createdAt: now,
          updatedAt: now,
        };
        newDeckPayload = targetDeck;
        existingCards = [];
      } else if (deckId) {
        const existingDeck = await getDeck(deckId);
        if (!existingDeck) {
          throw new RepositoryError(404, 'Không tìm thấy bộ thẻ đích.');
        }
        targetDeck = existingDeck;
        existingCards = await listCardsByDeck(existingDeck.id);
      } else {
        throw new RepositoryError(400, 'Vui lòng chọn bộ thẻ đích hoặc nhập tên bộ thẻ mới.');
      }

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

      const rpcPayload = buildCommitImportRpcPayload({
        newDeckPayload,
        targetDeckId: targetDeck.id,
        toInsert: plan.toInsert,
        toUpdate: plan.toUpdate,
      });

      const { data: committedDeckIdRaw, error } = await supabase.rpc('commit_import_tx', rpcPayload);
      if (error) {
        throw mapSupabaseError(error, 'Không thể nhập dữ liệu vào cơ sở dữ liệu.');
      }

      const committedDeckId =
        typeof committedDeckIdRaw === 'string' && committedDeckIdRaw.length > 0
          ? committedDeckIdRaw
          : targetDeck.id;
      const deckCards = await listCardsByDeck(committedDeckId);

      return {
        deck: {
          ...targetDeck,
          id: committedDeckId,
          stats: computeDeckStats(deckCards, committedDeckId, now),
        },
        insertedCount: plan.toInsert.length,
        updatedCount: plan.toUpdate.length,
        skippedCount: plan.skippedCount,
        invalidCount: plan.invalidCount,
        truncatedCellCount: parsed.value.truncatedCellCount,
      };
    },

    async exportFullState(): Promise<AppState> {
      const [decks, cards, reviewLogs, settings] = await Promise.all([
        listAllDecksRaw(),
        listAllRawCards(true),
        listAllLogs(true),
        getSettings(),
      ]);
      return {
        schemaVersion: SCHEMA_VERSION,
        decks,
        cards,
        reviewLogs,
        settings,
      };
    },

    async restoreFullState(state) {
      const { supabase } = await requireAuth();
      const remapped = remapBackupForUser(state);
      const { error } = await supabase.rpc('restore_backup_tx', {
        p_decks: remapped.decks,
        p_cards: remapped.cards.map(toRpcCardPayload),
        p_logs: remapped.reviewLogs,
        p_settings: remapped.settings,
      });
      if (error) {
        throw mapSupabaseError(error, 'Không thể khôi phục dữ liệu từ bản sao lưu.');
      }
      return {
        deckCount: remapped.decks.length,
        cardCount: remapped.cards.length,
        logCount: remapped.reviewLogs.length,
      };
    },

    async resetToSeed(now = Date.now()) {
      const { supabase } = await requireAuth();
      const remapped = remapSeedForUser(createSeedState(now));
      const { error } = await supabase.rpc('reset_seed_tx', {
        p_decks: remapped.decks,
        p_cards: remapped.cards.map(toRpcCardPayload),
      });
      if (error) {
        throw mapSupabaseError(error, 'Không thể khôi phục bộ thẻ mẫu ban đầu.');
      }
      return getBootstrap(now);
    },
  };
}
