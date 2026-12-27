import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as XLSX from 'xlsx';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RepositoryError } from '@/server/errors';
import { createLexiconRepository, type LexiconRepository } from '@/server/repository';

describe('SQLite repository (:memory:)', () => {
  let repo: LexiconRepository;
  const baseNow = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();

  beforeEach(() => {
    repo = createLexiconRepository(':memory:', baseNow);
  });

  afterEach(() => {
    repo.close();
  });

  it('REP-01: supports deck & card CRUD with ON DELETE CASCADE', () => {
    const deck = repo.createDeck({ name: 'HSG Quốc Gia', description: 'Đề luyện' }, baseNow);
    const card = repo.createCard(
      { deckId: deck.id, term: 'pernicious', meaningVi: 'nguy hại âm thầm' },
      baseNow,
    );
    expect(repo.listCards({ deckId: deck.id })).toHaveLength(1);

    repo.submitReview(card.id, 3, baseNow);
    expect(repo.getLatestUndo(deck.id)?.cardId).toBe(card.id);

    expect(repo.deleteDeck(deck.id)).toBe(true);
    expect(repo.getCard(card.id)).toBeNull();
    expect(repo.getLatestUndo(deck.id)).toBeNull();
  });

  it('REP-02 & REP-03: persists review + log atomically and restores exact SRS on undo', () => {
    const deck = repo.listDecks(baseNow)[0]!;
    const cardBefore = repo.listCardsByDeck(deck.id)[0]!;

    const revRes = repo.submitReview(cardBefore.id, 4, baseNow + 1_000);
    expect(revRes).not.toBeNull();
    expect(revRes?.card.srs.state).toBe('review');
    expect(revRes?.stats.daily.newStudied).toBe(1);

    const undoRes = repo.undoLastReview({ deckId: deck.id }, baseNow + 2_000);
    expect(undoRes).not.toBeNull();
    expect(undoRes?.restoredCard.srs).toEqual(cardBefore.srs);
    expect(undoRes?.restoredCard.updatedAt).toBe(cardBefore.updatedAt);
    expect(undoRes?.stats.daily.newStudied).toBe(0);
    expect(repo.getLatestUndo(deck.id)).toBeNull();
  });

  it('REP-04: commits import transactionally and rolls back new deck on failure', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Term', 'Meaning', 'Collocations'],
      ['lift force', 'lực nâng khí động mới', 'lift coefficient; wing loading'],
      ['drag force', 'lực cản khí động', 'drag polar; induced drag'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Aero');
    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);

    const deck = repo.listDecks(baseNow)[0]!;
    const existing = repo.listCardsByDeck(deck.id).find((c) => c.term === 'lift force')!;
    repo.submitReview(existing.id, 4, baseNow);
    const updatedBefore = repo.getCard(existing.id)!;

    const commitRes = repo.commitImport({
      fileBytes: bytes,
      fileName: 'import.xlsx',
      sheetName: 'Aero',
      hasHeader: true,
      mapping: ['term', 'meaningVi', 'collocations'],
      strategy: 'update',
      deckId: deck.id,
      now: baseNow + 5_000,
    });
    expect(commitRes.insertedCount).toBe(1);
    expect(commitRes.updatedCount).toBe(1);
    const afterUpdate = repo.getCard(existing.id)!;
    expect(afterUpdate.meaningVi).toBe('lực nâng khí động mới');
    expect(afterUpdate.collocations).toBe('lift coefficient; wing loading');
    expect(afterUpdate.srs.intervalDays).toBe(updatedBefore.srs.intervalDays);
    expect(afterUpdate.synonyms).toBe(updatedBefore.synonyms);

    // Invalid mapping with newDeckName must roll back deck creation
    const deckCountBefore = repo.listDecks(baseNow).length;
    expect(() =>
      repo.commitImport({
        fileBytes: bytes,
        fileName: 'import.xlsx',
        sheetName: 'Aero',
        hasHeader: true,
        mapping: ['ipa', null, null],
        strategy: 'skip',
        newDeckName: 'Should Rollback',
        now: baseNow + 6_000,
      }),
    ).toThrow();
    expect(repo.listDecks(baseNow)).toHaveLength(deckCountBefore);
  });

  it('REP-05: exports and restores full state cleanly and resets to seed', () => {
    const firstDeck = repo.listDecks(baseNow)[0]!;
    const card = repo.listCardsByDeck(firstDeck.id)[0]!;
    repo.submitReview(card.id, 3, baseNow);
    repo.updateSettings({ dailyNewLimit: 45, theme: 'dark' });

    const snapshot = repo.exportFullState();
    repo.deleteDeck(firstDeck.id);
    expect(repo.getDeck(firstDeck.id)).toBeNull();

    const restored = repo.restoreFullState(snapshot);
    expect(restored.deckCount).toBe(snapshot.decks.length);
    expect(repo.getSettings().dailyNewLimit).toBe(45);
    expect(repo.getDeck(firstDeck.id)).not.toBeNull();

    const reset = repo.resetToSeed(baseNow + 10_000);
    expect(reset.decks.length).toBe(2);
    expect(reset.stats.totalCards).toBe(16);
    expect(reset.stats.daily.totalStudied).toBe(0);
  });

  it('REP-06: stores and searches SQL injection literals verbatim safely', () => {
    const deck = repo.listDecks(baseNow)[0]!;
    const injection = "'; DROP TABLE cards; --";
    const created = repo.createCard(
      { deckId: deck.id, term: injection, meaningVi: '" OR 1=1 --' },
      baseNow,
    );
    const hits = repo.listCards({ search: 'DROP TABLE' });
    expect(hits.some((c) => c.id === created.id && c.term === injection)).toBe(true);
    expect(repo.healthCheck().ok).toBe(true);
  });

  it('REP-07: round-trips all 5 cardTypes through CRUD and backup/restore', () => {
    const deck = repo.createDeck({ name: 'Card Types', description: '' }, baseNow);
    const basic = repo.createCard(
      { deckId: deck.id, cardType: 'basic', term: 'thrust', meaningVi: 'lực đẩy' },
      baseNow,
    );
    const reverse = repo.createCard(
      { deckId: deck.id, cardType: 'reverse', term: 'drag', meaningVi: 'lực cản' },
      baseNow,
    );
    const typed = repo.createCard(
      { deckId: deck.id, cardType: 'typed', term: 'yaw', meaningVi: 'góc lệch hướng' },
      baseNow,
    );
    const mcqEnVi = repo.createCard(
      { deckId: deck.id, cardType: 'mcq_en_vi', term: 'pitch', meaningVi: 'góc chúc ngóc' },
      baseNow,
    );
    const mcqViEn = repo.createCard(
      { deckId: deck.id, cardType: 'mcq_vi_en', term: 'roll', meaningVi: 'góc nghiêng cánh' },
      baseNow,
    );

    expect(repo.getCard(basic.id)?.cardType).toBe('basic');
    expect(repo.getCard(reverse.id)?.cardType).toBe('reverse');
    expect(repo.getCard(typed.id)?.cardType).toBe('typed');
    expect(repo.getCard(mcqEnVi.id)?.cardType).toBe('mcq_en_vi');
    expect(repo.getCard(mcqViEn.id)?.cardType).toBe('mcq_vi_en');

    const updated = repo.updateCard(basic.id, { cardType: 'mcq_en_vi' }, baseNow + 100);
    expect(updated?.cardType).toBe('mcq_en_vi');
    expect(repo.getCard(basic.id)?.cardType).toBe('mcq_en_vi');

    const snapshot = repo.exportFullState();
    repo.deleteDeck(deck.id);
    repo.restoreFullState(snapshot);

    expect(repo.getCard(basic.id)?.cardType).toBe('mcq_en_vi');
    expect(repo.getCard(reverse.id)?.cardType).toBe('reverse');
    expect(repo.getCard(typed.id)?.cardType).toBe('typed');
    expect(repo.getCard(mcqEnVi.id)?.cardType).toBe('mcq_en_vi');
    expect(repo.getCard(mcqViEn.id)?.cardType).toBe('mcq_vi_en');
  });

  it('REP-08: migrates legacy SQLite DB missing card_type, drops formula/example/notes, and rebuilds cloze settings', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'aeromech-migrate-'));
    const dbPath = path.join(dir, 'legacy.db');
    let migratedRepo: LexiconRepository | null = null;
    try {
      const legacyDb = new DatabaseSync(dbPath);
      legacyDb.exec(`
        CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT INTO app_meta (key, value) VALUES ('seeded', '1');
        CREATE TABLE decks (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        INSERT INTO decks (id, name, description, created_at, updated_at)
        VALUES ('deck-legacy', 'Legacy', '', 1000, 1000);
        CREATE TABLE cards (
          id TEXT PRIMARY KEY,
          deck_id TEXT NOT NULL,
          term TEXT NOT NULL,
          norm_term TEXT NOT NULL,
          ipa TEXT NOT NULL DEFAULT '',
          pos TEXT NOT NULL DEFAULT '',
          meaning_vi TEXT NOT NULL,
          definition_en TEXT NOT NULL DEFAULT '',
          formula TEXT NOT NULL DEFAULT '',
          example TEXT NOT NULL DEFAULT '',
          collocations TEXT NOT NULL DEFAULT '',
          synonyms TEXT NOT NULL DEFAULT '',
          antonyms TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          tags_json TEXT NOT NULL DEFAULT '[]',
          suspended INTEGER NOT NULL DEFAULT 0,
          state TEXT NOT NULL,
          ease_factor REAL NOT NULL,
          interval_days INTEGER NOT NULL,
          reps INTEGER NOT NULL,
          lapses INTEGER NOT NULL,
          step_index INTEGER NOT NULL,
          due_at INTEGER NOT NULL,
          last_reviewed_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          daily_new_limit INTEGER NOT NULL DEFAULT 20 CHECK (daily_new_limit BETWEEN 1 AND 500),
          daily_review_limit INTEGER NOT NULL DEFAULT 200 CHECK (daily_review_limit BETWEEN 1 AND 2000),
          accent TEXT NOT NULL DEFAULT 'en-GB' CHECK (accent IN ('en-GB', 'en-US')),
          theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
          default_study_mode TEXT NOT NULL DEFAULT 'standard' CHECK (default_study_mode IN ('standard', 'reverse', 'cloze'))
        );
        INSERT INTO settings (id, daily_new_limit, daily_review_limit, accent, theme, default_study_mode)
        VALUES (1, 30, 150, 'en-US', 'dark', 'cloze');
        INSERT INTO cards (
          id, deck_id, term, norm_term, meaning_vi, formula, example, notes, state, ease_factor,
          interval_days, reps, lapses, step_index, due_at, created_at, updated_at
        ) VALUES (
          'card-legacy', 'deck-legacy', 'mach', 'mach', 'số Mach', '$M=v/a$', 'Old example', 'Old notes', 'new', 2.5,
          0, 0, 0, 0, 1000, 1000, 1000
        );
      `);
      legacyDb.close();

      migratedRepo = createLexiconRepository(dbPath, baseNow);
      const card = migratedRepo.getCard('card-legacy');
      expect(card).not.toBeNull();
      expect(card?.cardType).toBe('basic');
      expect('definitionEn' in (card ?? {})).toBe(false);
      expect('formula' in (card ?? {})).toBe(false);
      expect('example' in (card ?? {})).toBe(false);
      expect('notes' in (card ?? {})).toBe(false);
      expect(migratedRepo.getSettings()).toEqual({
        dailyNewLimit: 30,
        dailyReviewLimit: 150,
        accent: 'en-US',
        theme: 'dark',
        defaultStudyMode: 'standard',
        autoPlayAudio: false,
        speechRate: 1,
      });

      const createdTyped = migratedRepo.createCard(
        { deckId: 'deck-legacy', cardType: 'typed', term: 'pitch', meaningVi: 'góc chúc ngóc' },
        baseNow,
      );
      expect(migratedRepo.getCard(createdTyped.id)?.cardType).toBe('typed');
      const createdMcq = migratedRepo.createCard(
        { deckId: 'deck-legacy', cardType: 'mcq_en_vi', term: 'roll', meaningVi: 'góc nghiêng cánh' },
        baseNow,
      );
      expect(migratedRepo.getCard(createdMcq.id)?.cardType).toBe('mcq_en_vi');
      migratedRepo.close();
      migratedRepo = null;

      // Verify schema columns dropped and CHECK constraint blocks 'cloze'
      const verifyDb = new DatabaseSync(dbPath);
      try {
        const cols = (verifyDb.prepare('PRAGMA table_info(cards)').all() as Array<{ name: string }>).map(
          (c) => c.name,
        );
        expect(cols).toContain('card_type');
        expect(cols).not.toContain('definition_en');
        expect(cols).not.toContain('formula');
        expect(cols).not.toContain('example');
        expect(cols).not.toContain('notes');
        expect(() =>
          verifyDb.prepare("UPDATE settings SET default_study_mode = 'cloze' WHERE id = 1").run(),
        ).toThrow();
        expect(() =>
          verifyDb.prepare('UPDATE settings SET speech_rate = 1.5 WHERE id = 1').run(),
        ).toThrow();
        expect(() =>
          verifyDb.prepare('UPDATE settings SET auto_play_audio = 2 WHERE id = 1').run(),
        ).toThrow();
      } finally {
        verifyDb.close();
      }
    } finally {
      migratedRepo?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('REP-09: matches (normTerm, cardType) uniformly when commitImport runs with default vs explicit cardTypes', () => {
    const deck = repo.createDeck({ name: 'Preserve CardType', description: '' }, baseNow);
    const typedCard = repo.createCard(
      { deckId: deck.id, cardType: 'typed', term: 'Mach number', meaningVi: 'số Mach cũ' },
      baseNow,
    );
    const reverseCard = repo.createCard(
      { deckId: deck.id, cardType: 'reverse', term: 'Reynolds number', meaningVi: 'số Reynolds cũ' },
      baseNow,
    );
    const revTyped = repo.submitReview(typedCard.id, 4, baseNow + 100);
    expect(revTyped).not.toBeNull();

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Term', 'Meaning'],
      ['Mach number', 'số Mach mới'],
      ['Reynolds number', 'số Reynolds mới'],
      ['Prandtl number', 'số Prandtl'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);

    // Branch A: omitted cardTypes defaults to ['basic'] — leaves typed/reverse untouched, inserts 3 basic.
    const branchA = repo.commitImport({
      fileBytes: bytes,
      fileName: 'update-cardtype-a.xlsx',
      sheetName: 'Sheet1',
      hasHeader: true,
      mapping: ['term', 'meaningVi'],
      strategy: 'update',
      deckId: deck.id,
      now: baseNow + 1_000,
    });
    expect(branchA.updatedCount).toBe(0);
    expect(branchA.insertedCount).toBe(3);
    expect(repo.getCard(typedCard.id)?.meaningVi).toBe('số Mach cũ');
    expect(repo.getCard(reverseCard.id)?.meaningVi).toBe('số Reynolds cũ');

    // Branch B: explicit ['basic', 'reverse', 'typed'] on a fresh deck updates typed/reverse preserving SRS and inserts 7 missing.
    const deckB = repo.createDeck({ name: 'Preserve CardType B', description: '' }, baseNow);
    const typedB = repo.createCard(
      { deckId: deckB.id, cardType: 'typed', term: 'Mach number', meaningVi: 'số Mach cũ' },
      baseNow,
    );
    const reverseB = repo.createCard(
      { deckId: deckB.id, cardType: 'reverse', term: 'Reynolds number', meaningVi: 'số Reynolds cũ' },
      baseNow,
    );
    const revB = repo.submitReview(typedB.id, 4, baseNow + 100);
    expect(revB).not.toBeNull();

    const branchB = repo.commitImport({
      fileBytes: bytes,
      fileName: 'update-cardtype-b.xlsx',
      sheetName: 'Sheet1',
      hasHeader: true,
      mapping: ['term', 'meaningVi'],
      strategy: 'update',
      cardTypes: ['basic', 'reverse', 'typed'],
      deckId: deckB.id,
      now: baseNow + 2_000,
    });
    expect(branchB.updatedCount).toBe(2);
    expect(branchB.insertedCount).toBe(7);

    const updatedTyped = repo.getCard(typedB.id)!;
    const updatedReverse = repo.getCard(reverseB.id)!;
    expect(updatedTyped.meaningVi).toBe('số Mach mới');
    expect(updatedTyped.cardType).toBe('typed');
    expect(updatedTyped.srs.intervalDays).toBe(revB!.card.srs.intervalDays);
    expect(updatedTyped.srs.easeFactor).toBe(revB!.card.srs.easeFactor);
    expect(updatedReverse.meaningVi).toBe('số Reynolds mới');
    expect(updatedReverse.cardType).toBe('reverse');

    const prandtlCards = repo
      .listCardsByDeck(deckB.id)
      .filter((c) => c.term === 'Prandtl number')
      .map((c) => c.cardType);
    expect(prandtlCards).toEqual(['basic', 'reverse', 'typed']);
  });

  it('REP-10: supports all-decks queue ordering, global daily limit, cross-deck undo, edit-safe undo, and stats.insights alignment', () => {
    // Reset to empty custom decks via deleting existing seed decks
    for (const d of repo.listDecks(baseNow)) {
      repo.deleteDeck(d.id);
    }
    repo.updateSettings({ dailyNewLimit: 2, dailyReviewLimit: 1 });

    const deckA = repo.createDeck({ name: 'Deck A', description: '' }, baseNow);
    const deckB = repo.createDeck({ name: 'Deck B', description: '' }, baseNow + 10);

    const cNewA = repo.createCard({ deckId: deckA.id, term: 'newA', meaningVi: 'mới A' }, baseNow + 20);
    const cNewB1 = repo.createCard({ deckId: deckB.id, term: 'newB1', meaningVi: 'mới B1' }, baseNow + 30);
    repo.createCard({ deckId: deckB.id, term: 'newB2', meaningVi: 'mới B2' }, baseNow + 40);

    // Prepare due review cards in both decks and a learning card in Deck A (reviewed yesterday so today's quotas stay full)
    const cRevB = repo.createCard({ deckId: deckB.id, term: 'revB', meaningVi: 'ôn B' }, baseNow + 50);
    repo.submitReview(cRevB.id, 4, baseNow - 10 * 86_400_000); // due earlier
    const cLearnA = repo.createCard({ deckId: deckA.id, term: 'learnA', meaningVi: 'học A' }, baseNow + 60);
    repo.submitReview(cLearnA.id, 1, baseNow - 86_400_000); // learning due since yesterday
    const cRevA = repo.createCard({ deckId: deckA.id, term: 'revA', meaningVi: 'ôn A' }, baseNow + 70);
    repo.submitReview(cRevA.id, 4, baseNow - 10 * 86_400_000); // second due review across decks

    const queue = repo.getStudyQueue(baseNow + 1_000);
    expect(queue.queue.map((c) => c.term)).toEqual(['learnA', 'revB', 'newA', 'newB1']);
    expect(queue.reviewDueCount).toBe(1); // capped globally across both decks
    expect(queue.newAvailableCount).toBe(2); // capped globally across both decks
    // Deck A still has its own due review card, confirming the global cap excluded it
    expect(repo.getStudyQueue(baseNow + 1_000, deckA.id).reviewDueCount).toBe(1);

    // Review one card in Deck A, then one in Deck B; edit Deck B card content before Undo
    repo.submitReview(cNewA.id, 4, baseNow + 2_000);
    const revBRes = repo.submitReview(cNewB1.id, 4, baseNow + 3_000);
    expect(revBRes).not.toBeNull();
    const updatedB = repo.updateCard(cNewB1.id, { meaningVi: 'mới B1 đã sửa' }, baseNow + 3_500);
    expect(updatedB?.srs.lastReviewedAt).toBe(revBRes?.card.srs.lastReviewedAt);

    // Global undo #1 restores Deck B card while keeping edited content
    const undo1 = repo.undoLastReview({}, baseNow + 4_000);
    expect(undo1?.restoredCard.id).toBe(cNewB1.id);
    expect(undo1?.restoredCard.srs.state).toBe('new');
    expect(undo1?.restoredCard.meaningVi).toBe('mới B1 đã sửa');

    // Global undo #2 restores Deck A card
    const undo2 = repo.undoLastReview({}, baseNow + 5_000);
    expect(undo2?.restoredCard.id).toBe(cNewA.id);
    expect(undo2?.restoredCard.srs.state).toBe('new');

    // Verify stats.insights aligns with listDecks()
    const stats = repo.getStats(baseNow + 5_000);
    const decks = repo.listDecks(baseNow + 5_000);
    expect(stats.insights).toBeDefined();
    const dist = stats.insights!.distribution;
    expect(dist.total).toBe(decks.reduce((s, d) => s + d.stats.total, 0));
    expect(dist.newCount).toBe(decks.reduce((s, d) => s + d.stats.newCount, 0));
    expect(dist.masteredCount).toBe(decks.reduce((s, d) => s + d.stats.mastered, 0));
    expect(dist.suspendedCount).toBe(decks.reduce((s, d) => s + d.stats.suspended, 0));
    expect(dist.leechCount).toBe(decks.reduce((s, d) => s + d.stats.leechCount, 0));
  });

  it('REP-11: filters by cardType/suspended, runs chunked transactional bulk actions, preserves/invalidates undo, and backs up audio settings', () => {
    const deckA = repo.createDeck({ name: 'Bulk A', description: '' }, baseNow);
    const deckB = repo.createDeck({ name: 'Bulk B', description: '' }, baseNow);

    // Create 115 cards to cross the 100-item SQLite chunk boundary.
    const createdIds: string[] = [];
    for (let i = 0; i < 115; i += 1) {
      const card = repo.createCard(
        {
          deckId: deckA.id,
          cardType: i % 3 === 0 ? 'typed' : i % 3 === 1 ? 'reverse' : 'basic',
          term: `bulk-term-${i}`,
          meaningVi: `nghĩa ${i}`,
          suspended: i % 2 === 0,
        },
        baseNow + i,
      );
      createdIds.push(card.id);
    }

    // Combined filters: cardType + suspended + deckId + search
    const filtered = repo.listCards({
      deckId: deckA.id,
      cardType: 'typed',
      suspended: true,
      search: 'bulk-term-0',
    });
    expect(filtered.map((c) => c.term)).toEqual(['bulk-term-0']);
    const typedActive = repo.listCards({
      deckId: deckA.id,
      cardType: 'typed',
      suspended: false,
    });
    expect(typedActive.every((c) => c.cardType === 'typed' && !c.suspended)).toBe(true);
    expect(typedActive.length).toBeGreaterThan(0);

    // Review card 0 so we can test Undo preservation & resetSrs invalidation.
    const revRes = repo.submitReview(createdIds[0]!, 4, baseNow + 500);
    expect(revRes).not.toBeNull();
    const reviewedAt = revRes!.card.srs.lastReviewedAt;
    expect(repo.getLatestUndo(deckA.id)?.cardId).toBe(createdIds[0]);

    // Chunked suspend with duplicate ID across chunk boundary, missing ID, and SQLi literal.
    const sqliId = "x' OR '1'='1";
    const bulkSuspend = repo.bulkCardAction(
      {
        action: 'suspend',
        cardIds: [...createdIds, createdIds[0]!, 'missing-id', sqliId],
      },
      baseNow + 600,
    );
    expect(bulkSuspend.affectedCount).toBe(115);
    expect(bulkSuspend.skippedCount).toBe(3);
    expect(repo.getCard(createdIds[0]!)?.srs.lastReviewedAt).toBe(reviewedAt);
    expect(repo.getLatestUndo(deckA.id)?.cardId).toBe(createdIds[0]);

    // Unsuspend preserves Undo too.
    const bulkUnsuspend = repo.bulkCardAction(
      { action: 'unsuspend', cardIds: [createdIds[0]!, createdIds[1]!] },
      baseNow + 700,
    );
    expect(bulkUnsuspend).toEqual({ action: 'unsuspend', affectedCount: 2, skippedCount: 0 });
    expect(repo.getCard(createdIds[0]!)?.suspended).toBe(false);
    expect(repo.getCard(createdIds[0]!)?.srs.lastReviewedAt).toBe(reviewedAt);

    // setCardType across chunk preserves Undo.
    const bulkType = repo.bulkCardAction(
      { action: 'setCardType', cardIds: createdIds, cardType: 'reverse' },
      baseNow + 800,
    );
    expect(bulkType).toEqual({ action: 'setCardType', affectedCount: 115, skippedCount: 0 });
    expect(repo.getCard(createdIds[114]!)?.cardType).toBe('reverse');
    expect(repo.getCard(createdIds[0]!)?.srs.lastReviewedAt).toBe(reviewedAt);

    // moveToDeck to missing deck throws 404 and leaves deckIds untouched.
    expect(() =>
      repo.bulkCardAction(
        { action: 'moveToDeck', cardIds: [createdIds[0]!], targetDeckId: 'missing-deck' },
        baseNow + 900,
      ),
    ).toThrow(/Không tìm thấy bộ thẻ đích/);
    expect(repo.getCard(createdIds[0]!)?.deckId).toBe(deckA.id);

    // moveToDeck to deckB preserves Undo (global undo still sees card 0).
    const bulkMove = repo.bulkCardAction(
      { action: 'moveToDeck', cardIds: createdIds, targetDeckId: deckB.id },
      baseNow + 1000,
    );
    expect(bulkMove).toEqual({ action: 'moveToDeck', affectedCount: 115, skippedCount: 0 });
    expect(repo.getCard(createdIds[0]!)?.deckId).toBe(deckB.id);
    expect(repo.getLatestUndo()?.cardId).toBe(createdIds[0]);

    // resetSrs resets SRS state and invalidates stale Undo.
    const bulkReset = repo.bulkCardAction(
      { action: 'resetSrs', cardIds: [createdIds[0]!] },
      baseNow + 1100,
    );
    expect(bulkReset).toEqual({ action: 'resetSrs', affectedCount: 1, skippedCount: 0 });
    expect(repo.getCard(createdIds[0]!)?.srs.state).toBe('new');
    expect(repo.getCard(createdIds[0]!)?.srs.lastReviewedAt).toBeNull();
    expect(repo.getLatestUndo()).toBeNull();
    expect(repo.undoLastReview({ logId: revRes!.log.id }, baseNow + 1200)).toBeNull();

    // Audio settings round-trip through updateSettings + export/restore backup.
    const updatedSettings = repo.updateSettings({ autoPlayAudio: true, speechRate: 0.8 });
    expect(updatedSettings.autoPlayAudio).toBe(true);
    expect(updatedSettings.speechRate).toBe(0.8);
    const snapshot = repo.exportFullState();
    repo.updateSettings({ autoPlayAudio: false, speechRate: 1.2 });
    repo.restoreFullState(snapshot);
    expect(repo.getSettings().autoPlayAudio).toBe(true);
    expect(repo.getSettings().speechRate).toBe(0.8);

    // Delete cascades review_logs and removes all 115 cards across chunks.
    const bulkDelete = repo.bulkCardAction(
      { action: 'delete', cardIds: [...createdIds, 'nonexistent'] },
      baseNow + 1300,
    );
    expect(bulkDelete).toEqual({ action: 'delete', affectedCount: 115, skippedCount: 1 });
    expect(repo.listCardsByDeck(deckB.id)).toHaveLength(0);
    expect(repo.exportFullState().reviewLogs.some((l) => l.cardId === createdIds[0])).toBe(false);
  });

  it('REP-12: creates missing sibling card variants atomically across all cases and normalizes terms', () => {
    const deckA = repo.createDeck({ name: 'Aerodynamics A', description: '' }, baseNow);
    const deckB = repo.createDeck({ name: 'Aerodynamics B', description: '' }, baseNow);

    // (1) primary basic -> creates all 5 types
    const tagsInput = ['ME3041', 'Aerodynamics'];
    const res1 = repo.createCardWithVariants(
      {
        deckId: deckA.id,
        cardType: 'basic',
        term: 'lift force',
        ipa: '/lɪft fɔːs/',
        pos: 'n.',
        meaningVi: 'lực nâng khí động',
        collocations: 'lift coefficient; wing loading',
        synonyms: 'upward force',
        antonyms: 'downforce',
        tags: tagsInput,
        suspended: true,
      },
      baseNow,
    );
    expect(res1.card.cardType).toBe('basic');
    expect(res1.createdCards.map((c) => c.cardType)).toEqual([
      'basic',
      'reverse',
      'typed',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(res1.skippedTypes).toEqual([]);
    // (11) shared content/tags/suspended, distinct IDs, copied tags arrays, independent SRS
    const uniqueIds = new Set(res1.createdCards.map((c) => c.id));
    expect(uniqueIds.size).toBe(5);
    tagsInput.push('mutated');
    for (const c of res1.createdCards) {
      expect(c.deckId).toBe(deckA.id);
      expect(c.term).toBe('lift force');
      expect(c.ipa).toBe('/lɪft fɔːs/');
      expect(c.pos).toBe('n.');
      expect(c.meaningVi).toBe('lực nâng khí động');
      expect(c.collocations).toBe('lift coefficient; wing loading');
      expect(c.synonyms).toBe('upward force');
      expect(c.antonyms).toBe('downforce');
      expect(c.tags).toEqual(['ME3041', 'Aerodynamics']);
      expect(c.suspended).toBe(true);
      expect(c.srs.state).toBe('new');
      expect(c.srs.reps).toBe(0);
    }
    expect(res1.createdCards[0]!.tags).not.toBe(res1.createdCards[1]!.tags);
    expect(res1.createdCards[0]!.srs).not.toBe(res1.createdCards[1]!.srs);

    // (2) primary reverse -> creates reverse + 4 siblings
    const res2 = repo.createCardWithVariants(
      { deckId: deckA.id, cardType: 'reverse', term: 'drag force', meaningVi: 'lực cản' },
      baseNow + 10,
    );
    expect(res2.card.cardType).toBe('reverse');
    expect(res2.createdCards.map((c) => c.cardType)).toEqual([
      'reverse',
      'basic',
      'typed',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(res2.skippedTypes).toEqual([]);

    // (3) primary typed -> creates typed + 4 siblings
    const res3 = repo.createCardWithVariants(
      { deckId: deckA.id, cardType: 'typed', term: 'thrust', meaningVi: 'lực đẩy' },
      baseNow + 20,
    );
    expect(res3.card.cardType).toBe('typed');
    expect(res3.createdCards.map((c) => c.cardType)).toEqual([
      'typed',
      'basic',
      'reverse',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(res3.skippedTypes).toEqual([]);

    // (4) Case B: existing suspended sibling prevents duplicate creation
    repo.createCard(
      { deckId: deckA.id, cardType: 'reverse', term: 'stall', meaningVi: 'thất tốc', suspended: true },
      baseNow + 30,
    );
    const resB = repo.createCardWithVariants(
      { deckId: deckA.id, cardType: 'basic', term: 'stall', meaningVi: 'thất tốc' },
      baseNow + 31,
    );
    expect(resB.createdCards.map((c) => c.cardType)).toEqual([
      'basic',
      'typed',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(resB.skippedTypes).toEqual(['reverse']);

    // (5) Case B': only primary type exists -> creates new primary + 4 siblings
    repo.createCard(
      { deckId: deckA.id, cardType: 'basic', term: 'camber', meaningVi: 'độ cong cánh' },
      baseNow + 40,
    );
    const resBPrime = repo.createCardWithVariants(
      { deckId: deckA.id, cardType: 'basic', term: 'camber', meaningVi: 'độ cong cánh' },
      baseNow + 41,
    );
    expect(resBPrime.createdCards.map((c) => c.cardType)).toEqual([
      'basic',
      'reverse',
      'typed',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(resBPrime.skippedTypes).toEqual([]);

    // (6) Case C: all 4 siblings exist -> creates only primary
    repo.createCard(
      { deckId: deckA.id, cardType: 'reverse', term: 'pitch', meaningVi: 'góc chúc ngóc' },
      baseNow + 50,
    );
    repo.createCard(
      { deckId: deckA.id, cardType: 'typed', term: 'pitch', meaningVi: 'góc chúc ngóc' },
      baseNow + 51,
    );
    repo.createCard(
      { deckId: deckA.id, cardType: 'mcq_en_vi', term: 'pitch', meaningVi: 'góc chúc ngóc' },
      baseNow + 51,
    );
    repo.createCard(
      { deckId: deckA.id, cardType: 'mcq_vi_en', term: 'pitch', meaningVi: 'góc chúc ngóc' },
      baseNow + 51,
    );
    const resC = repo.createCardWithVariants(
      { deckId: deckA.id, cardType: 'basic', term: 'pitch', meaningVi: 'góc chúc ngóc' },
      baseNow + 52,
    );
    expect(resC.createdCards.map((c) => c.cardType)).toEqual(['basic']);
    expect(resC.skippedTypes).toEqual(['reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en']);

    // (7) Case D & (8) Unicode NFC/NFD + case/whitespace normalization ("lift  force" vs "LIFT FORCE")
    const resD = repo.createCardWithVariants(
      { deckId: deckA.id, cardType: 'basic', term: '  LIFT   FORCE  ', meaningVi: 'lực nâng mới' },
      baseNow + 60,
    );
    expect(resD.createdCards.map((c) => c.cardType)).toEqual(['basic']);
    expect(resD.skippedTypes).toEqual(['reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en']);

    const viNfc = 'cánh tà'.normalize('NFC');
    const viNfd = 'cánh tà'.normalize('NFD');
    repo.createCard(
      { deckId: deckA.id, cardType: 'typed', term: viNfc, meaningVi: 'flap' },
      baseNow + 70,
    );
    const resVi = repo.createCardWithVariants(
      { deckId: deckA.id, cardType: 'basic', term: viNfd, meaningVi: 'flap' },
      baseNow + 71,
    );
    expect(resVi.createdCards.map((c) => c.cardType)).toEqual([
      'basic',
      'reverse',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(resVi.skippedTypes).toEqual(['typed']);

    // (9) deck isolation: deckB does not see deckA variants
    const resDeckB = repo.createCardWithVariants(
      { deckId: deckB.id, cardType: 'basic', term: 'lift force', meaningVi: 'lực nâng' },
      baseNow + 80,
    );
    expect(resDeckB.createdCards.map((c) => c.cardType)).toEqual([
      'basic',
      'reverse',
      'typed',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(resDeckB.skippedTypes).toEqual([]);

    // (10) missing deck throws RepositoryError(404) and inserts nothing
    const cardCountBefore = repo.listCards().length;
    let missingDeckError: unknown;
    try {
      repo.createCardWithVariants(
        { deckId: 'missing-deck-id', cardType: 'basic', term: 'yaw', meaningVi: 'góc lệch hướng' },
        baseNow + 90,
      );
    } catch (err) {
      missingDeckError = err;
    }
    expect(missingDeckError).toBeInstanceOf(RepositoryError);
    expect((missingDeckError as RepositoryError).status).toBe(404);
    expect((missingDeckError as RepositoryError).message).toContain('Không tìm thấy bộ thẻ đích');
    expect(repo.listCards()).toHaveLength(cardCountBefore);
  });

  it('REP-13: migrates legacy 3-type SQLite CHECK constraint to 5 types without losing review_logs, and builds mcqPool excluding suspended cards', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'aeromech-migrate-mcq-'));
    const dbPath = path.join(dir, 'legacy-3type.db');
    let migratedRepo: LexiconRepository | null = null;
    try {
      const legacyDb = new DatabaseSync(dbPath);
      legacyDb.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT INTO app_meta (key, value) VALUES ('seeded', '1');
        CREATE TABLE decks (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        INSERT INTO decks (id, name, description, created_at, updated_at)
        VALUES ('deck-3type', 'Legacy 3-Type', 'desc', 1000, 1000);
        CREATE TABLE cards (
          id TEXT PRIMARY KEY,
          deck_id TEXT NOT NULL,
          card_type TEXT NOT NULL DEFAULT 'basic' CHECK (card_type IN ('basic', 'reverse', 'typed')),
          term TEXT NOT NULL,
          norm_term TEXT NOT NULL,
          ipa TEXT NOT NULL DEFAULT '',
          pos TEXT NOT NULL DEFAULT '',
          meaning_vi TEXT NOT NULL,
          collocations TEXT NOT NULL DEFAULT '',
          synonyms TEXT NOT NULL DEFAULT '',
          antonyms TEXT NOT NULL DEFAULT '',
          tags_json TEXT NOT NULL DEFAULT '[]',
          suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0, 1)),
          state TEXT NOT NULL CHECK (state IN ('new', 'learning', 'review', 'relearning')),
          ease_factor REAL NOT NULL CHECK (ease_factor >= 1.3),
          interval_days INTEGER NOT NULL CHECK (interval_days >= 0),
          reps INTEGER NOT NULL CHECK (reps >= 0),
          lapses INTEGER NOT NULL CHECK (lapses >= 0),
          step_index INTEGER NOT NULL CHECK (step_index >= 0),
          due_at INTEGER NOT NULL,
          last_reviewed_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
        );
        CREATE INDEX idx_cards_deck_id ON cards(deck_id);
        CREATE INDEX idx_cards_deck_norm ON cards(deck_id, norm_term);
        CREATE INDEX idx_cards_due ON cards(suspended, state, due_at);
        CREATE TABLE review_logs (
          id TEXT PRIMARY KEY,
          card_id TEXT NOT NULL,
          deck_id TEXT NOT NULL,
          rating INTEGER NOT NULL CHECK (rating IN (1, 2, 3, 4)),
          reviewed_at INTEGER NOT NULL,
          day_key TEXT NOT NULL,
          prev_state TEXT NOT NULL CHECK (prev_state IN ('new', 'learning', 'review', 'relearning')),
          prev_ease_factor REAL NOT NULL,
          prev_interval_days INTEGER NOT NULL,
          prev_reps INTEGER NOT NULL,
          prev_lapses INTEGER NOT NULL,
          prev_step_index INTEGER NOT NULL,
          prev_due_at INTEGER NOT NULL,
          prev_last_reviewed_at INTEGER,
          prev_updated_at INTEGER NOT NULL,
          new_state TEXT NOT NULL CHECK (new_state IN ('new', 'learning', 'review', 'relearning')),
          new_interval_days INTEGER NOT NULL,
          FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE,
          FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
        );
        INSERT INTO cards (
          id, deck_id, card_type, term, norm_term, meaning_vi, state, ease_factor,
          interval_days, reps, lapses, step_index, due_at, last_reviewed_at, created_at, updated_at
        ) VALUES
          ('card-basic', 'deck-3type', 'basic', 'lift force', 'lift force', 'lực nâng', 'review', 2.5, 4, 2, 0, 0, 2000, 1500, 1000, 1500),
          ('card-typed', 'deck-3type', 'typed', 'drag force', 'drag force', 'lực cản', 'new', 2.5, 0, 0, 0, 0, 1000, NULL, 1000, 1000),
          ('card-susp', 'deck-3type', 'reverse', 'hidden term', 'hidden term', 'bị tạm ẩn', 'new', 2.5, 0, 0, 0, 0, 1000, NULL, 1000, 1000);
        UPDATE cards SET suspended = 1 WHERE id = 'card-susp';
        INSERT INTO review_logs (
          id, card_id, deck_id, rating, reviewed_at, day_key, prev_state,
          prev_ease_factor, prev_interval_days, prev_reps, prev_lapses, prev_step_index,
          prev_due_at, prev_last_reviewed_at, prev_updated_at, new_state, new_interval_days
        ) VALUES (
          'log-1', 'card-basic', 'deck-3type', 4, 1500, '2026-06-10', 'new',
          2.5, 0, 0, 0, 0, 1000, NULL, 1000, 'review', 4
        );
      `);
      legacyDb.close();

      migratedRepo = createLexiconRepository(dbPath, baseNow);
      expect(migratedRepo.listDecks(baseNow)).toHaveLength(1);
      expect(migratedRepo.getCard('card-basic')?.cardType).toBe('basic');
      expect(migratedRepo.getCard('card-typed')?.cardType).toBe('typed');
      expect(migratedRepo.getLatestUndo('deck-3type')?.logId).toBe('log-1');

      // New MCQ types accepted
      const mcq1 = migratedRepo.createCard(
        { deckId: 'deck-3type', cardType: 'mcq_en_vi', term: 'thrust', meaningVi: 'lực đẩy' },
        baseNow,
      );
      const mcq2 = migratedRepo.createCard(
        { deckId: 'deck-3type', cardType: 'mcq_vi_en', term: 'stall', meaningVi: 'thất tốc' },
        baseNow,
      );
      expect(migratedRepo.getCard(mcq1.id)?.cardType).toBe('mcq_en_vi');
      expect(migratedRepo.getCard(mcq2.id)?.cardType).toBe('mcq_vi_en');

      // getStudyQueue().mcqPool excludes suspended cards
      const queue = migratedRepo.getStudyQueue(baseNow, 'deck-3type');
      expect(queue.mcqPool).toBeDefined();
      expect(queue.mcqPool?.some((e) => e.term === 'hidden term')).toBe(false);
      expect(queue.mcqPool?.some((e) => e.term === 'lift force')).toBe(true);
      expect(queue.mcqPool?.some((e) => e.term === 'thrust')).toBe(true);
      expect(queue.mcqPool?.some((e) => e.term === 'stall')).toBe(true);

      migratedRepo.close();
      migratedRepo = null;

      // Verify foreign_keys ON, zero FK issues, indexes recreated, and 'mcq' still rejected
      const verifyDb = new DatabaseSync(dbPath);
      try {
        const fkOn = verifyDb.prepare('PRAGMA foreign_keys').get() as { foreign_keys?: unknown };
        expect(fkOn.foreign_keys).toBe(1);
        expect(verifyDb.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
        const logCount = verifyDb
          .prepare('SELECT COUNT(*) AS cnt FROM review_logs')
          .get() as { cnt?: unknown };
        expect(logCount.cnt).toBe(1);
        const indexes = (
          verifyDb
            .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards'")
            .all() as Array<{ name: string }>
        ).map((row) => row.name);
        expect(indexes).toContain('idx_cards_deck_id');
        expect(indexes).toContain('idx_cards_deck_norm');
        expect(indexes).toContain('idx_cards_due');
        expect(() =>
          verifyDb.prepare("UPDATE cards SET card_type = 'mcq' WHERE id = 'card-basic'").run(),
        ).toThrow();
      } finally {
        verifyDb.close();
      }
    } finally {
      migratedRepo?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('REP-14: commits multi-card-type imports across skip/update/keep, preserves SRS, and enforces MAX_IMPORT_GENERATED_CARDS', () => {
    const deck = repo.createDeck({ name: 'Multi Type Import', description: '' }, baseNow);
    const existingBasic = repo.createCard(
      { deckId: deck.id, cardType: 'basic', term: 'airfoil', meaningVi: 'cánh máy bay cũ' },
      baseNow,
    );
    const reviewed = repo.submitReview(existingBasic.id, 4, baseNow + 50);
    expect(reviewed).not.toBeNull();

    const makeBytes = (rows: string[][]): Uint8Array => {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    };

    const bytes = makeBytes([
      ['Term', 'Meaning'],
      ['airfoil', 'biên dạng cánh mới'],
    ]);
    const types = ['mcq_en_vi', 'basic', 'reverse'] as const;

    // skip: leaves existing basic untouched, inserts reverse & mcq_en_vi
    const skipRes = repo.commitImport({
      fileBytes: bytes,
      fileName: 'multi.xlsx',
      sheetName: 'Sheet1',
      hasHeader: true,
      mapping: ['term', 'meaningVi'],
      strategy: 'skip',
      cardTypes: types,
      deckId: deck.id,
      now: baseNow + 1_000,
    });
    expect(skipRes.insertedCount).toBe(2);
    expect(skipRes.updatedCount).toBe(0);
    expect(skipRes.skippedCount).toBe(1);
    expect(repo.getCard(existingBasic.id)?.meaningVi).toBe('cánh máy bay cũ');
    expect(
      repo
        .listCardsByDeck(deck.id)
        .filter((c) => c.term === 'airfoil')
        .map((c) => c.cardType)
        .sort(),
    ).toEqual(['basic', 'mcq_en_vi', 'reverse']);

    // update: updates all 3 matching pairs while preserving SRS on existingBasic
    const updateRes = repo.commitImport({
      fileBytes: bytes,
      fileName: 'multi.xlsx',
      sheetName: 'Sheet1',
      hasHeader: true,
      mapping: ['term', 'meaningVi'],
      strategy: 'update',
      cardTypes: types,
      deckId: deck.id,
      now: baseNow + 2_000,
    });
    expect(updateRes.insertedCount).toBe(0);
    expect(updateRes.updatedCount).toBe(3);
    expect(updateRes.skippedCount).toBe(0);
    const afterUpdate = repo.getCard(existingBasic.id)!;
    expect(afterUpdate.meaningVi).toBe('biên dạng cánh mới');
    expect(afterUpdate.srs.intervalDays).toBe(reviewed!.card.srs.intervalDays);
    expect(afterUpdate.srs.easeFactor).toBe(reviewed!.card.srs.easeFactor);

    // keep: inserts 3 additional copies
    const keepRes = repo.commitImport({
      fileBytes: bytes,
      fileName: 'multi.xlsx',
      sheetName: 'Sheet1',
      hasHeader: true,
      mapping: ['term', 'meaningVi'],
      strategy: 'keep',
      cardTypes: types,
      deckId: deck.id,
      now: baseNow + 3_000,
    });
    expect(keepRes.insertedCount).toBe(3);
    expect(repo.listCardsByDeck(deck.id)).toHaveLength(6);

    // Pre-flight guard: 4,001 valid rows x 5 types = 20,005 > 20,000 throws 400 and rolls back newDeckName
    const bigRows: string[][] = [['Term', 'Meaning']];
    for (let i = 0; i < 4_001; i += 1) {
      bigRows.push([`term-${i}`, `nghĩa ${i}`]);
    }
    const bigBytes = makeBytes(bigRows);
    const deckCountBefore = repo.listDecks(baseNow).length;
    let limitError: unknown;
    try {
      repo.commitImport({
        fileBytes: bigBytes,
        fileName: 'too-big.xlsx',
        sheetName: 'Sheet1',
        hasHeader: true,
        mapping: ['term', 'meaningVi'],
        strategy: 'keep',
        cardTypes: ['basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'],
        newDeckName: 'Should Rollback',
        now: baseNow + 4_000,
      });
    } catch (err) {
      limitError = err;
    }
    expect(limitError).toBeInstanceOf(RepositoryError);
    expect((limitError as RepositoryError).status).toBe(400);
    expect((limitError as RepositoryError).message).toContain('20.000');
    expect(repo.listDecks(baseNow)).toHaveLength(deckCountBefore);
  });
});
