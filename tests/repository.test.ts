import * as XLSX from 'xlsx';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
      ['Term', 'Meaning', 'Formula'],
      ['lift force', 'lực nâng khí động mới', '$L = \\frac{1}{2}\\rho v^2 S C_L$'],
      ['drag force', 'lực cản khí động', '$D = \\frac{1}{2}\\rho v^2 S C_D$'],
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
      mapping: ['term', 'meaningVi', 'formula'],
      strategy: 'update',
      deckId: deck.id,
      now: baseNow + 5_000,
    });
    expect(commitRes.insertedCount).toBe(1);
    expect(commitRes.updatedCount).toBe(1);
    const afterUpdate = repo.getCard(existing.id)!;
    expect(afterUpdate.meaningVi).toBe('lực nâng khí động mới');
    expect(afterUpdate.formula).toBe('$L = \\frac{1}{2}\\rho v^2 S C_L$');
    expect(afterUpdate.srs.intervalDays).toBe(updatedBefore.srs.intervalDays);
    expect(afterUpdate.notes).toBe(updatedBefore.notes);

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
});
