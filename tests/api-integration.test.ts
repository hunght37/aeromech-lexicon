import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as getBackup } from '@/app/api/backup/route';
import { POST as restoreBackup } from '@/app/api/backup/restore/route';
import { GET as getBootstrap } from '@/app/api/bootstrap/route';
import { GET as getCards, POST as postCard } from '@/app/api/cards/route';
import { POST as postCardsBulk } from '@/app/api/cards/bulk/route';
import { DELETE as deleteCard, PATCH as patchCard } from '@/app/api/cards/[id]/route';
import { POST as resetCard } from '@/app/api/cards/[id]/reset/route';
import { GET as getDecks, POST as postDeck } from '@/app/api/decks/route';
import { DELETE as deleteDeck, PATCH as patchDeck } from '@/app/api/decks/[id]/route';
import { GET as exportDeck } from '@/app/api/decks/[id]/export/route';
import { GET as getHealth } from '@/app/api/health/route';
import { POST as commitImport } from '@/app/api/import/commit/route';
import { POST as previewImport } from '@/app/api/import/preview/route';
import { POST as resetSeed } from '@/app/api/reset-seed/route';
import { GET as getSettings, PATCH as patchSettings } from '@/app/api/settings/route';
import { GET as getStats } from '@/app/api/stats/route';
import { GET as getQueue } from '@/app/api/study/queue/route';
import { POST as postReview } from '@/app/api/study/review/route';
import { POST as postUndo } from '@/app/api/study/undo/route';
import { extractSheetTable, parseSpreadsheetBytes } from '@/core/excel';
import type {
  AppState,
  BootstrapSnapshot,
  BulkCardActionResult,
  Card,
  CreateCardResult,
  DeckWithStats,
  ImportCommitResult,
  ImportPreviewResponse,
  StatsSummary,
  StudyQueueResult,
  StudySettings,
  UndoSummary,
} from '@/core/types';
import { MAX_BULK_CARD_IDS, MAX_JSON_BODY_BYTES, THEME_COOKIE_NAME } from '@/core/types';
import { createLexiconRepository, type LexiconRepository } from '@/server/repository';

const BASE_URL = 'http://127.0.0.1:3000';
const globalForLexicon = globalThis as typeof globalThis & {
  __lexiconRepository?: LexiconRepository;
};

let prevRepo: LexiconRepository | undefined;
let tempDir = '';
let tempDbPath = '';

function jsonRequest(
  method: 'POST' | 'PATCH' | 'DELETE',
  pathname: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Request {
  return new Request(`${BASE_URL}${pathname}`, {
    method,
    headers: {
      host: '127.0.0.1:3000',
      origin: BASE_URL,
      'content-type': 'application/json',
      ...extraHeaders,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function makeXlsxFile(
  sheets: Array<{ name: string; rows: unknown[][] }>,
  fileName: string = 'vocab.xlsx',
): File {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new File([bytes], fileName, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function formRequest(pathname: string, formData: FormData, extraHeaders?: Record<string, string>): Request {
  return new Request(`${BASE_URL}${pathname}`, {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      origin: BASE_URL,
      ...extraHeaders,
    },
    body: formData,
  });
}

function paramsOf(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  prevRepo = globalForLexicon.__lexiconRepository;
  tempDir = mkdtempSync(path.join(os.tmpdir(), 'aeromech-api-'));
  tempDbPath = path.join(tempDir, 'test.db');
  globalForLexicon.__lexiconRepository = createLexiconRepository(tempDbPath);
});

afterEach(() => {
  const current = globalForLexicon.__lexiconRepository;
  if (current && current !== prevRepo) {
    current.close();
  }
  if (prevRepo) {
    globalForLexicon.__lexiconRepository = prevRepo;
  } else {
    delete globalForLexicon.__lexiconRepository;
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = '';
  }
});

describe('API route handlers integration (isolated temp SQLite)', () => {
  it('API-I01: health, bootstrap, decks CRUD, cascade delete, and CSRF checks', async () => {
    const healthRes = await getHealth();
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { ok: boolean; db: string; deckCount: number; cardCount: number };
    expect(health).toEqual({ ok: true, db: 'sqlite', deckCount: 2, cardCount: 16 });

    const bootRes = await getBootstrap();
    expect(bootRes.status).toBe(200);
    const boot = (await bootRes.json()) as BootstrapSnapshot;
    expect(boot.decks).toHaveLength(2);
    expect(boot.stats.totalCards).toBe(16);

    // CSRF rejection on cross-site POST
    const csrfRes = await postDeck(
      jsonRequest('POST', '/api/decks', { name: 'Evil' }, { origin: 'https://evil.example' }),
    );
    expect(csrfRes.status).toBe(403);

    // Oversized JSON payload -> 413
    const hugeRes = await postDeck(
      jsonRequest('POST', '/api/decks', { name: 'x'.repeat(MAX_JSON_BODY_BYTES + 10) }),
    );
    expect(hugeRes.status).toBe(413);

    // Prototype pollution payload -> 400
    const protoRes = await postDeck(
      new Request(`${BASE_URL}/api/decks`, {
        method: 'POST',
        headers: { host: '127.0.0.1:3000', origin: BASE_URL, 'content-type': 'application/json' },
        body: '{"name":"ok","__proto__":{"polluted":true}}',
      }),
    );
    expect(protoRes.status).toBe(400);

    // Create -> list -> patch -> delete deck
    const createRes = await postDeck(
      jsonRequest('POST', '/api/decks', { name: 'Cơ học vật rắn', description: 'Sức bền' }),
    );
    expect(createRes.status).toBe(201);
    const { deck } = (await createRes.json()) as { deck: DeckWithStats };
    expect(deck.name).toBe('Cơ học vật rắn');

    const listRes = await getDecks();
    const listData = (await listRes.json()) as { decks: DeckWithStats[] };
    expect(listData.decks).toHaveLength(3);

    const patchRes = await patchDeck(
      jsonRequest('PATCH', `/api/decks/${deck.id}`, { name: 'Cơ học vật rắn nâng cao' }),
      paramsOf(deck.id),
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { deck: DeckWithStats };
    expect(patched.deck.name).toBe('Cơ học vật rắn nâng cao');

    const missingPatch = await patchDeck(
      jsonRequest('PATCH', '/api/decks/missing-deck', { name: 'Nope' }),
      paramsOf('missing-deck'),
    );
    expect(missingPatch.status).toBe(404);

    const delRes = await deleteDeck(
      jsonRequest('DELETE', `/api/decks/${deck.id}`),
      paramsOf(deck.id),
    );
    expect(delRes.status).toBe(200);
    const delMissing = await deleteDeck(
      jsonRequest('DELETE', `/api/decks/${deck.id}`),
      paramsOf(deck.id),
    );
    expect(delMissing.status).toBe(404);
  });

  it('API-I02: cards CRUD, filters, validation errors, reset SRS, and safe XLSX export', async () => {
    const boot = (await (await getBootstrap()).json()) as BootstrapSnapshot;
    const deckId = boot.decks[0]!.id;

    // Create card containing formula-injection payload in collocations & tags
    const createRes = await postCard(
      jsonRequest('POST', '/api/cards', {
        deckId,
        term: 'flutter',
        meaningVi: 'rung động đàn hồi khí động',
        collocations: '=CMD|"/C calc"!A0',
        tags: '=AE4010; Aeroelasticity',
      }),
    );
    expect(createRes.status).toBe(201);
    const { card } = (await createRes.json()) as { card: Card };
    expect(card.tags).toEqual(['=AE4010', 'Aeroelasticity']);

    // Invalid state filter -> 400
    const badFilter = await getCards(new Request(`${BASE_URL}/api/cards?state=invalid`));
    expect(badFilter.status).toBe(400);

    // Search by meaningVi/collocations substring & tag filter
    const searchRes = await getCards(
      new Request(`${BASE_URL}/api/cards?deckId=${encodeURIComponent(deckId)}&search=aeroelasticity&tag=%3Dae4010`),
    );
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as { cards: Card[]; total: number };
    expect(searchJson.total).toBe(1);
    expect(searchJson.cards[0]?.id).toBe(card.id);

    // Patch & suspend card
    const patchRes = await patchCard(
      jsonRequest('PATCH', `/api/cards/${card.id}`, { suspended: true, pos: 'phenomenon' }),
      paramsOf(card.id),
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { card: Card };
    expect(patched.card.suspended).toBe(true);
    expect(patched.card.pos).toBe('phenomenon');

    // Review then reset progress
    await postReview(jsonRequest('POST', '/api/study/review', { cardId: card.id, rating: 4 }));
    const resetRes = await resetCard(
      jsonRequest('POST', `/api/cards/${card.id}/reset`),
      paramsOf(card.id),
    );
    expect(resetRes.status).toBe(200);
    const resetData = (await resetRes.json()) as { card: Card };
    expect(resetData.card.srs.state).toBe('new');
    expect(resetData.card.srs.reps).toBe(0);

    // Export deck as XLSX and confirm headers + formula injection neutralization
    const expRes = await exportDeck(new Request(`${BASE_URL}/api/decks/${deckId}/export`), paramsOf(deckId));
    expect(expRes.status).toBe(200);
    expect(expRes.headers.get('content-type')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(expRes.headers.get('content-disposition')).toMatch(/^attachment; filename="/);
    expect(expRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(expRes.headers.get('cache-control')).toBe('no-store');

    const expBytes = new Uint8Array(await expRes.arrayBuffer());
    const parsed = parseSpreadsheetBytes(expBytes, 'export.xlsx');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const table = extractSheetTable(parsed.value.sheets.get(parsed.value.defaultSheet) ?? [], true);
      const flutterRow = table.rows.find((r) => r[0] === 'flutter');
      expect(flutterRow?.[4]).toBe("'=CMD|\"/C calc\"!A0");
      expect(flutterRow?.[7]).toBe("'=AE4010; Aeroelasticity");
    }

    const expMissing = await exportDeck(
      new Request(`${BASE_URL}/api/decks/missing/export`),
      paramsOf('missing'),
    );
    expect(expMissing.status).toBe(404);

    // Delete card
    const delRes = await deleteCard(
      jsonRequest('DELETE', `/api/cards/${card.id}`),
      paramsOf(card.id),
    );
    expect(delRes.status).toBe(200);
  });

  it('API-I03: study queue, review, stats, and persisted undo surviving DB reopen', async () => {
    const boot = (await (await getBootstrap()).json()) as BootstrapSnapshot;
    const deckId = boot.decks[0]!.id;

    const queueRes = await getQueue(new Request(`${BASE_URL}/api/study/queue?deckId=${deckId}`));
    expect(queueRes.status).toBe(200);
    const queue = (await queueRes.json()) as StudyQueueResult & { latestUndo: UndoSummary | null };
    expect(queue.queue.length).toBeGreaterThan(0);
    expect(queue.mcqPool).toBeDefined();
    expect(queue.mcqPool!.length).toBeGreaterThan(0);
    expect(queue.latestUndo).toBeNull();

    // Missing deckId -> 404
    const missingQueue = await getQueue(new Request(`${BASE_URL}/api/study/queue?deckId=nope`));
    expect(missingQueue.status).toBe(404);

    // Invalid rating -> 400
    const badRating = await postReview(
      jsonRequest('POST', '/api/study/review', { cardId: queue.queue[0]!.id, rating: 5 }),
    );
    expect(badRating.status).toBe(400);

    // Submit review
    const targetCard = queue.queue[0]!;
    const revRes = await postReview(
      jsonRequest('POST', '/api/study/review', { cardId: targetCard.id, rating: 4 }),
    );
    expect(revRes.status).toBe(200);
    const revData = (await revRes.json()) as {
      card: Card;
      stats: StatsSummary;
      latestUndo: UndoSummary;
    };
    expect(revData.card.srs.state).toBe('review');
    expect(revData.stats.daily.newStudied).toBe(1);

    const statsRes = await getStats();
    const stats = (await statsRes.json()) as StatsSummary;
    expect(stats.daily.totalStudied).toBe(1);
    expect(stats.streak).toBe(1);

    // Simulate server restart / reload by closing & reopening the SQLite file
    globalForLexicon.__lexiconRepository?.close();
    globalForLexicon.__lexiconRepository = createLexiconRepository(tempDbPath);

    // Empty body undo (default latest)
    const undoRes = await postUndo(
      new Request(`${BASE_URL}/api/study/undo`, {
        method: 'POST',
        headers: { host: '127.0.0.1:3000', origin: BASE_URL },
      }),
    );
    expect(undoRes.status).toBe(200);
    const undoData = (await undoRes.json()) as {
      restoredCard: Card;
      stats: StatsSummary;
      latestUndo: UndoSummary | null;
    };
    expect(undoData.restoredCard.id).toBe(targetCard.id);
    expect(undoData.restoredCard.srs.state).toBe('new');
    expect(undoData.stats.daily.newStudied).toBe(0);
    expect(undoData.latestUndo).toBeNull();

    // Second undo returns 404
    const undoEmpty = await postUndo(jsonRequest('POST', '/api/study/undo', {}));
    expect(undoEmpty.status).toBe(404);
  });

  it('API-I04: settings PATCH syncs lexicon_theme cookie and rejects invalid limits', async () => {
    const getRes = await getSettings();
    const init = (await getRes.json()) as { settings: StudySettings };
    expect(init.settings.theme).toBe('light');

    const badRes = await patchSettings(jsonRequest('PATCH', '/api/settings', { dailyNewLimit: 999 }));
    expect(badRes.status).toBe(400);

    const okRes = await patchSettings(
      jsonRequest('PATCH', '/api/settings', { dailyNewLimit: 35, theme: 'dark', accent: 'en-US' }),
    );
    expect(okRes.status).toBe(200);
    const updated = (await okRes.json()) as { settings: StudySettings };
    expect(updated.settings.dailyNewLimit).toBe(35);
    expect(updated.settings.theme).toBe('dark');
    expect(okRes.headers.get('set-cookie')).toContain(`${THEME_COOKIE_NAME}=dark`);
  });

  it('API-I05: import/preview and import/commit handle multi-sheet, CSV BOM, new deck, update SRS preservation, and rollback', async () => {
    // 1. Preview real sample workbook from disk
    const samplePath = path.resolve(process.cwd(), 'public', 'mau-tu-vung-co-khi-hang-khong.xlsx');
    const sampleBuf = readFileSync(samplePath);
    const sampleFile = new File([sampleBuf], 'mau-tu-vung-co-khi-hang-khong.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const previewForm = new FormData();
    previewForm.append('file', sampleFile);
    previewForm.append('sheetName', 'Propulsion & Structures');

    const prevRes = await previewImport(formRequest('/api/import/preview', previewForm));
    expect(prevRes.status).toBe(200);
    const prevData = (await prevRes.json()) as ImportPreviewResponse;
    expect(prevData.selectedSheet).toBe('Propulsion & Structures');
    expect(prevData.mapping.filter(Boolean)).toHaveLength(8);
    expect(prevData.preview.counts.valid).toBe(10);
    expect(prevData.preview.counts.invalid).toBe(0);

    // 2. Commit Sheet 2 into a brand new deck
    const commitForm = new FormData();
    commitForm.append('file', sampleFile);
    commitForm.append('sheetName', 'Propulsion & Structures');
    commitForm.append('hasHeader', 'true');
    commitForm.append('mapping', JSON.stringify(prevData.mapping));
    commitForm.append('strategy', 'skip');
    commitForm.append('newDeckName', 'Imported Propulsion');

    const commitRes = await commitImport(formRequest('/api/import/commit', commitForm));
    expect(commitRes.status).toBe(200);
    const committed = (await commitRes.json()) as ImportCommitResult;
    expect(committed.deck.name).toBe('Imported Propulsion');
    expect(committed.insertedCount).toBe(10);

    // 3. Review one imported card, then re-import with update strategy to confirm SRS preservation
    const targetCard = globalForLexicon.__lexiconRepository!.listCardsByDeck(committed.deck.id)[0]!;
    await postReview(jsonRequest('POST', '/api/study/review', { cardId: targetCard.id, rating: 4 }));
    const reviewedBefore = globalForLexicon.__lexiconRepository!.getCard(targetCard.id)!;

    const updateFile = makeXlsxFile([
      {
        name: 'Sheet1',
        rows: [
          ['Term', 'Meaning', 'Collocations'],
          [targetCard.term, 'nghĩa cập nhật qua API', 'specific impulse; vacuum Isp'],
        ],
      },
    ]);
    const updForm = new FormData();
    updForm.append('file', updateFile);
    updForm.append('sheetName', 'Sheet1');
    updForm.append('hasHeader', 'true');
    updForm.append('mapping', JSON.stringify(['term', 'meaningVi', 'collocations']));
    updForm.append('strategy', 'update');
    updForm.append('deckId', committed.deck.id);

    const updRes = await commitImport(formRequest('/api/import/commit', updForm));
    expect(updRes.status).toBe(200);
    const updData = (await updRes.json()) as ImportCommitResult;
    expect(updData.updatedCount).toBe(1);
    const afterUpdate = globalForLexicon.__lexiconRepository!.getCard(targetCard.id)!;
    expect(afterUpdate.meaningVi).toBe('nghĩa cập nhật qua API');
    expect(afterUpdate.collocations).toBe('specific impulse; vacuum Isp');
    expect(afterUpdate.srs.intervalDays).toBe(reviewedBefore.srs.intervalDays);

    // 4. Reject invalid multipart requests cleanly
    const noFile = new FormData();
    expect((await previewImport(formRequest('/api/import/preview', noFile))).status).toBe(400);

    const badStrategy = new FormData();
    badStrategy.append('file', updateFile);
    badStrategy.append('sheetName', 'Sheet1');
    badStrategy.append('mapping', JSON.stringify(['term', 'meaningVi', 'collocations']));
    badStrategy.append('strategy', 'overwrite');
    badStrategy.append('deckId', committed.deck.id);
    expect((await commitImport(formRequest('/api/import/commit', badStrategy))).status).toBe(400);

    // 5. Reject CSRF on import/preview
    const csrfForm = new FormData();
    csrfForm.append('file', sampleFile);
    expect(
      (await previewImport(formRequest('/api/import/preview', csrfForm, { origin: 'https://evil.example' }))).status,
    ).toBe(403);

    // 6. Rollback newDeckName when mapping misses required field
    const deckCountBefore = globalForLexicon.__lexiconRepository!.listDecks().length;
    const rollbackForm = new FormData();
    rollbackForm.append('file', updateFile);
    rollbackForm.append('sheetName', 'Sheet1');
    rollbackForm.append('mapping', JSON.stringify(['ipa', null, null]));
    rollbackForm.append('strategy', 'skip');
    rollbackForm.append('newDeckName', 'Must Not Exist');
    expect((await commitImport(formRequest('/api/import/commit', rollbackForm))).status).toBe(400);
    expect(globalForLexicon.__lexiconRepository!.listDecks()).toHaveLength(deckCountBefore);

    // 7. Preview UTF-8 BOM CSV
    const bomCsv = new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      ...new TextEncoder().encode('Từ vựng,Nghĩa tiếng Việt\nmô-men xoắn,torque\n'),
    ]);
    const csvForm = new FormData();
    csvForm.append('file', new File([bomCsv], 'vi.csv', { type: 'text/csv' }));
    const csvRes = await previewImport(formRequest('/api/import/preview', csvForm));
    expect(csvRes.status).toBe(200);
    const csvData = (await csvRes.json()) as ImportPreviewResponse;
    expect(csvData.preview.counts.valid).toBe(1);
  });

  it('API-I05b: POST /api/import/commit validates cardTypes, defaults omitted to basic, and imports selected card types', async () => {
    const file = makeXlsxFile([
      {
        name: 'Sheet1',
        rows: [
          ['Term', 'Meaning'],
          ['lift', 'lực nâng'],
          ['drag', 'lực cản'],
        ],
      },
    ]);

    // 1. Valid reversed subset -> canonical order, 2 terms x 3 types = 6 cards
    const multiForm = new FormData();
    multiForm.append('file', file);
    multiForm.append('sheetName', 'Sheet1');
    multiForm.append('hasHeader', 'true');
    multiForm.append('mapping', JSON.stringify(['term', 'meaningVi']));
    multiForm.append('strategy', 'skip');
    multiForm.append('cardTypes', JSON.stringify(['mcq_vi_en', 'basic', 'reverse']));
    multiForm.append('newDeckName', 'API Multi Card Types');

    const multiRes = await commitImport(formRequest('/api/import/commit', multiForm));
    expect(multiRes.status).toBe(200);
    const multiData = (await multiRes.json()) as ImportCommitResult;
    expect(multiData.insertedCount).toBe(6);
    const multiCards = globalForLexicon.__lexiconRepository!.listCardsByDeck(multiData.deck.id);
    expect(multiCards.map((c) => c.cardType)).toEqual([
      'basic',
      'reverse',
      'mcq_vi_en',
      'basic',
      'reverse',
      'mcq_vi_en',
    ]);

    // 2. Omitted cardTypes defaults to ['basic'] -> 2 cards
    const omittedForm = new FormData();
    omittedForm.append('file', file);
    omittedForm.append('sheetName', 'Sheet1');
    omittedForm.append('hasHeader', 'true');
    omittedForm.append('mapping', JSON.stringify(['term', 'meaningVi']));
    omittedForm.append('strategy', 'skip');
    omittedForm.append('newDeckName', 'API Default Basic');

    const omittedRes = await commitImport(formRequest('/api/import/commit', omittedForm));
    expect(omittedRes.status).toBe(200);
    const omittedData = (await omittedRes.json()) as ImportCommitResult;
    expect(omittedData.insertedCount).toBe(2);
    const omittedCards = globalForLexicon.__lexiconRepository!.listCardsByDeck(omittedData.deck.id);
    expect(omittedCards.every((c) => c.cardType === 'basic')).toBe(true);

    // 3. Invalid cardTypes payloads -> 400
    const badValues: Array<string | File> = [
      '',
      '[]',
      '["mcq"]',
      '["basic","basic"]',
      '["__proto__"]',
      '{bad json',
      'x'.repeat(501),
      '["basic","reverse","typed","mcq_en_vi","mcq_vi_en","basic"]',
      new File(['["basic"]'], 'types.json', { type: 'application/json' }),
    ];

    for (const bad of badValues) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('sheetName', 'Sheet1');
      fd.append('hasHeader', 'true');
      fd.append('mapping', JSON.stringify(['term', 'meaningVi']));
      fd.append('strategy', 'skip');
      fd.append('cardTypes', bad);
      fd.append('deckId', omittedData.deck.id);
      const res = await commitImport(formRequest('/api/import/commit', fd));
      expect(res.status).toBe(400);
    }
  });

  it('API-I06: backup export/restore round-trip, invalid backup rejection, and reset-seed', async () => {
    // Modify state first
    const deckRes = await postDeck(jsonRequest('POST', '/api/decks', { name: 'Backup Test Deck' }));
    const { deck } = (await deckRes.json()) as { deck: DeckWithStats };
    await patchSettings(jsonRequest('PATCH', '/api/settings', { dailyNewLimit: 42 }));

    const backupRes = await getBackup();
    expect(backupRes.status).toBe(200);
    expect(backupRes.headers.get('content-disposition')).toContain('techlex-backup-');
    expect(backupRes.headers.get('x-content-type-options')).toBe('nosniff');
    const backupJson = (await backupRes.json()) as AppState;
    expect(backupJson.decks).toHaveLength(3);

    // Delete deck and change settings, then restore backup
    await deleteDeck(jsonRequest('DELETE', `/api/decks/${deck.id}`), paramsOf(deck.id));
    await patchSettings(jsonRequest('PATCH', '/api/settings', { dailyNewLimit: 10 }));

    // Invalid backup must fail with 400 and leave current DB intact
    const badBackup = await restoreBackup(
      jsonRequest('POST', '/api/backup/restore', { schemaVersion: 99, decks: [], cards: [], reviewLogs: [] }),
    );
    expect(badBackup.status).toBe(400);
    expect((await (await getDecks()).json() as { decks: DeckWithStats[] }).decks).toHaveLength(2);

    const restoreRes = await restoreBackup(jsonRequest('POST', '/api/backup/restore', backupJson));
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as {
      restored: boolean;
      deckCount: number;
      bootstrap: BootstrapSnapshot;
    };
    expect(restored.restored).toBe(true);
    expect(restored.deckCount).toBe(3);
    expect(restored.bootstrap.settings.dailyNewLimit).toBe(42);

    // Reset seed CSRF check and happy path
    const resetCsrf = await resetSeed(
      jsonRequest('POST', '/api/reset-seed', undefined, { 'sec-fetch-site': 'cross-site' }),
    );
    expect(resetCsrf.status).toBe(403);

    const resetRes = await resetSeed(jsonRequest('POST', '/api/reset-seed'));
    expect(resetRes.status).toBe(200);
    const resetData = (await resetRes.json()) as { bootstrap: BootstrapSnapshot };
    expect(resetData.bootstrap.decks).toHaveLength(2);
    expect(resetData.bootstrap.stats.totalCards).toBe(16);
  });

  it('API-I07: supports queue?deckId=all, undo { deckId: "all" }, stats.insights, and suspend preserving undo', async () => {
    const bootRes = await getBootstrap();
    expect(bootRes.status).toBe(200);
    const boot = (await bootRes.json()) as BootstrapSnapshot;
    expect(boot.decks.length).toBeGreaterThanOrEqual(2);
    expect(boot.stats.insights?.forecast14d).toHaveLength(15);
    expect(boot.stats.insights?.distribution.total).toBe(boot.stats.totalCards);

    const deckA = boot.decks[0]!;
    const deckB = boot.decks[1]!;

    const queueAllRes = await getQueue(new Request(`${BASE_URL}/api/study/queue?deckId=all`));
    expect(queueAllRes.status).toBe(200);
    const queueAll = (await queueAllRes.json()) as StudyQueueResult & { latestUndo: UndoSummary | null };
    const deckIdsInQueue = new Set(queueAll.queue.map((c) => c.deckId));
    expect(deckIdsInQueue.has(deckA.id)).toBe(true);
    expect(deckIdsInQueue.has(deckB.id)).toBe(true);

    const cardA = queueAll.queue.find((c) => c.deckId === deckA.id)!;
    const cardB = queueAll.queue.find((c) => c.deckId === deckB.id)!;

    const revARes = await postReview(
      jsonRequest('POST', '/api/study/review', { cardId: cardA.id, rating: 4 }),
    );
    expect(revARes.status).toBe(200);
    const revBRes = await postReview(
      jsonRequest('POST', '/api/study/review', { cardId: cardB.id, rating: 3 }),
    );
    expect(revBRes.status).toBe(200);

    // Undo using { deckId: 'all' } must succeed (200, not 404) and restore cardB across decks
    const undoAllRes = await postUndo(jsonRequest('POST', '/api/study/undo', { deckId: 'all' }));
    expect(undoAllRes.status).toBe(200);
    const undoAll = (await undoAllRes.json()) as {
      restoredCard: Card;
      stats: StatsSummary;
      latestUndo: UndoSummary | null;
    };
    expect(undoAll.restoredCard.id).toBe(cardB.id);
    expect(undoAll.restoredCard.srs.state).toBe('new');
    expect(undoAll.stats.insights?.forecast14d).toHaveLength(15);

    // Undo using { deckId: 'all', logId } covers explicit logId branch across decks
    const revB2Res = await postReview(
      jsonRequest('POST', '/api/study/review', { cardId: cardB.id, rating: 3 }),
    );
    expect(revB2Res.status).toBe(200);
    const revB2Data = (await revB2Res.json()) as { latestUndo: UndoSummary };
    const undoAllByLogRes = await postUndo(
      jsonRequest('POST', '/api/study/undo', {
        deckId: 'all',
        logId: revB2Data.latestUndo.logId,
      }),
    );
    expect(undoAllByLogRes.status).toBe(200);
    const undoAllByLog = (await undoAllByLogRes.json()) as { restoredCard: Card };
    expect(undoAllByLog.restoredCard.id).toBe(cardB.id);
    expect(undoAllByLog.restoredCard.srs.state).toBe('new');

    // Check GET /api/stats exposes insights matching totalCards
    const statsRes = await getStats();
    expect(statsRes.status).toBe(200);
    const stats = (await statsRes.json()) as StatsSummary;
    expect(stats.insights?.forecast14d).toHaveLength(15);
    expect(stats.insights?.distribution.total).toBe(stats.totalCards);

    // Suspend due cardB -> strictly reduces totalDue by 1, unsuspend restores it
    const dueBeforeSuspend = stats.totalDue;
    const suspendB = await patchCard(
      jsonRequest('PATCH', `/api/cards/${cardB.id}`, { suspended: true }),
      paramsOf(cardB.id),
    );
    expect(suspendB.status).toBe(200);
    const afterSuspendBStats = (await (await getStats()).json()) as StatsSummary;
    expect(afterSuspendBStats.insights?.distribution.suspendedCount).toBe(1);
    expect(afterSuspendBStats.totalDue).toBe(dueBeforeSuspend - 1);

    const unsuspendB = await patchCard(
      jsonRequest('PATCH', `/api/cards/${cardB.id}`, { suspended: false }),
      paramsOf(cardB.id),
    );
    expect(unsuspendB.status).toBe(200);

    // Suspend already-reviewed cardA -> Undo via empty body {} still succeeds and keeps suspended flag
    const suspendA = await patchCard(
      jsonRequest('PATCH', `/api/cards/${cardA.id}`, { suspended: true }),
      paramsOf(cardA.id),
    );
    expect(suspendA.status).toBe(200);
    const undoARes = await postUndo(jsonRequest('POST', '/api/study/undo', {}));
    expect(undoARes.status).toBe(200);
    const undoAData = (await undoARes.json()) as { restoredCard: Card };
    expect(undoAData.restoredCard.id).toBe(cardA.id);
    expect(undoAData.restoredCard.srs.state).toBe('new');
    expect(undoAData.restoredCard.suspended).toBe(true);

    // Unsuspend cardA restores original totalDue
    const unsuspendA = await patchCard(
      jsonRequest('PATCH', `/api/cards/${cardA.id}`, { suspended: false }),
      paramsOf(cardA.id),
    );
    expect(unsuspendA.status).toBe(200);
    const finalStats = (await (await getStats()).json()) as StatsSummary;
    expect(finalStats.insights?.distribution.suspendedCount).toBe(0);
    expect(finalStats.totalDue).toBe(boot.stats.totalDue);
  });

  it('API-I08: supports cardType/suspended filters, POST /api/cards/bulk across all 6 actions, and audio settings PATCH', async () => {
    const boot = (await (await getBootstrap()).json()) as BootstrapSnapshot;
    const deckA = boot.decks[0]!;
    const deckB = boot.decks[1]!;

    // Invalid cardType & suspended filter query params -> 400
    expect((await getCards(new Request(`${BASE_URL}/api/cards?cardType=mcq`))).status).toBe(400);
    expect((await getCards(new Request(`${BASE_URL}/api/cards?suspended=yes`))).status).toBe(400);

    // Create 4 test cards including MCQ types
    const c1 = ((await (await postCard(jsonRequest('POST', '/api/cards', { deckId: deckA.id, cardType: 'basic', term: 'bulk1', meaningVi: 'một' }))).json()) as { card: Card }).card;
    const c2 = ((await (await postCard(jsonRequest('POST', '/api/cards', { deckId: deckA.id, cardType: 'typed', term: 'bulk2', meaningVi: 'hai', suspended: true }))).json()) as { card: Card }).card;
    const c3 = ((await (await postCard(jsonRequest('POST', '/api/cards', { deckId: deckA.id, cardType: 'reverse', term: 'bulk3', meaningVi: 'ba' }))).json()) as { card: Card }).card;
    const c4 = ((await (await postCard(jsonRequest('POST', '/api/cards', { deckId: deckA.id, cardType: 'mcq_en_vi', term: 'bulk4', meaningVi: 'bốn' }))).json()) as { card: Card }).card;

    const typedOnly = (await (await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckA.id}&cardType=typed&suspended=true`))).json()) as { cards: Card[]; total: number };
    expect(typedOnly.cards.map((c) => c.id)).toEqual([c2.id]);
    const mcqOnly = (await (await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckA.id}&cardType=mcq_en_vi`))).json()) as { cards: Card[]; total: number };
    expect(mcqOnly.cards.map((c) => c.id)).toEqual([c4.id]);

    // Bulk setCardType -> mcq_vi_en
    const setMcqRes = await postCardsBulk(
      jsonRequest('POST', '/api/cards/bulk', {
        action: 'setCardType',
        cardIds: [c4.id],
        cardType: 'mcq_vi_en',
      }),
    );
    expect(setMcqRes.status).toBe(200);
    const mcqViEnOnly = (await (await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckA.id}&cardType=mcq_vi_en`))).json()) as { cards: Card[]; total: number };
    expect(mcqViEnOnly.cards.map((c) => c.id)).toEqual([c4.id]);

    // Guards: CSRF 403, empty 400, >500 400, missing deck 404
    expect(
      (
        await postCardsBulk(
          jsonRequest('POST', '/api/cards/bulk', { action: 'suspend', cardIds: [c1.id] }, { origin: 'https://evil.example' }),
        )
      ).status,
    ).toBe(403);
    expect((await postCardsBulk(jsonRequest('POST', '/api/cards/bulk', { action: 'suspend', cardIds: [] }))).status).toBe(400);
    expect(
      (
        await postCardsBulk(
          jsonRequest('POST', '/api/cards/bulk', {
            action: 'suspend',
            cardIds: Array.from({ length: MAX_BULK_CARD_IDS + 1 }, () => c1.id),
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await postCardsBulk(
          jsonRequest('POST', '/api/cards/bulk', {
            action: 'moveToDeck',
            cardIds: [c1.id],
            targetDeckId: 'missing-deck',
          }),
        )
      ).status,
    ).toBe(404);

    // 1. setCardType
    const setTypeRes = await postCardsBulk(
      jsonRequest('POST', '/api/cards/bulk', {
        action: 'setCardType',
        cardIds: [c1.id, c3.id, 'no-such-id'],
        cardType: 'typed',
      }),
    );
    expect(setTypeRes.status).toBe(200);
    expect((await setTypeRes.json()) as BulkCardActionResult).toEqual({
      action: 'setCardType',
      affectedCount: 2,
      skippedCount: 1,
    });
    const afterSetType = (await (
      await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckA.id}`))
    ).json()) as { cards: Card[] };
    expect(afterSetType.cards.find((c) => c.id === c1.id)?.cardType).toBe('typed');
    expect(afterSetType.cards.find((c) => c.id === c3.id)?.cardType).toBe('typed');

    // 2. suspend & 3. unsuspend
    expect(
      (
        (await (
          await postCardsBulk(jsonRequest('POST', '/api/cards/bulk', { action: 'suspend', cardIds: [c1.id] }))
        ).json()) as BulkCardActionResult
      ).affectedCount,
    ).toBe(1);
    const afterSuspend = (await (
      await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckA.id}`))
    ).json()) as { cards: Card[] };
    expect(afterSuspend.cards.find((c) => c.id === c1.id)?.suspended).toBe(true);

    expect(
      (
        (await (
          await postCardsBulk(jsonRequest('POST', '/api/cards/bulk', { action: 'unsuspend', cardIds: [c1.id, c2.id] }))
        ).json()) as BulkCardActionResult
      ).affectedCount,
    ).toBe(2);
    const afterUnsuspend = (await (
      await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckA.id}`))
    ).json()) as { cards: Card[] };
    expect(afterUnsuspend.cards.find((c) => c.id === c1.id)?.suspended).toBe(false);
    expect(afterUnsuspend.cards.find((c) => c.id === c2.id)?.suspended).toBe(false);

    // 4. moveToDeck (missing targetDeckId -> 400, then valid move)
    expect(
      (
        await postCardsBulk(
          jsonRequest('POST', '/api/cards/bulk', {
            action: 'moveToDeck',
            cardIds: [c1.id],
          }),
        )
      ).status,
    ).toBe(400);
    const moveRes = await postCardsBulk(
      jsonRequest('POST', '/api/cards/bulk', {
        action: 'moveToDeck',
        cardIds: [c1.id, c2.id],
        targetDeckId: deckB.id,
      }),
    );
    expect(moveRes.status).toBe(200);
    expect(((await moveRes.json()) as BulkCardActionResult).affectedCount).toBe(2);
    const deckAAfterMove = (await (
      await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckA.id}`))
    ).json()) as { cards: Card[] };
    const deckBAfterMove = (await (
      await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckB.id}`))
    ).json()) as { cards: Card[] };
    expect(deckAAfterMove.cards.some((c) => c.id === c1.id || c.id === c2.id)).toBe(false);
    expect(deckBAfterMove.cards.find((c) => c.id === c1.id)?.deckId).toBe(deckB.id);
    expect(deckBAfterMove.cards.find((c) => c.id === c2.id)?.deckId).toBe(deckB.id);

    // 5. resetSrs (and verify undo does not resurrect reset card)
    expect((await postReview(jsonRequest('POST', '/api/study/review', { cardId: c1.id, rating: 4 }))).status).toBe(200);
    const resetRes = await postCardsBulk(
      jsonRequest('POST', '/api/cards/bulk', { action: 'resetSrs', cardIds: [c1.id] }),
    );
    expect(resetRes.status).toBe(200);
    expect(((await resetRes.json()) as BulkCardActionResult).affectedCount).toBe(1);
    const afterReset = (await (
      await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deckB.id}`))
    ).json()) as { cards: Card[] };
    expect(afterReset.cards.find((c) => c.id === c1.id)?.srs.state).toBe('new');
    expect((await postUndo(jsonRequest('POST', '/api/study/undo', {}))).status).toBe(404);

    // (6) delete
    const delRes = await postCardsBulk(
      jsonRequest('POST', '/api/cards/bulk', {
        action: 'delete',
        cardIds: [c1.id, c2.id, c3.id, c4.id],
      }),
    );
    expect(delRes.status).toBe(200);
    expect(((await delRes.json()) as BulkCardActionResult).affectedCount).toBe(4);

    const afterBoot = (await (await getBootstrap()).json()) as BootstrapSnapshot;
    const afterStats = (await (await getStats()).json()) as StatsSummary;
    expect(afterBoot.stats.totalCards).toBe(boot.stats.totalCards);
    expect(afterStats.totalCards).toBe(boot.stats.totalCards);

    // Audio settings PATCH validation & persistence
    expect((await patchSettings(jsonRequest('PATCH', '/api/settings', { speechRate: 1.5 }))).status).toBe(400);
    expect((await patchSettings(jsonRequest('PATCH', '/api/settings', { autoPlayAudio: 'yes' }))).status).toBe(400);
    const audioPatchRes = await patchSettings(
      jsonRequest('PATCH', '/api/settings', { autoPlayAudio: true, speechRate: 0.8 }),
    );
    expect(audioPatchRes.status).toBe(200);
    const audioSaved = (await audioPatchRes.json()) as { settings: StudySettings };
    expect(audioSaved.settings.autoPlayAudio).toBe(true);
    expect(audioSaved.settings.speechRate).toBe(0.8);
    expect(audioPatchRes.headers.get('set-cookie')).toBeNull();

    const finalBoot = (await (await getBootstrap()).json()) as BootstrapSnapshot;
    expect(finalBoot.settings.autoPlayAudio).toBe(true);
    expect(finalBoot.settings.speechRate).toBe(0.8);
  });

  it('API-I09: handles autoCreateMissingTypes on POST /api/cards without affecting PATCH', async () => {
    const boot = (await (await getBootstrap()).json()) as BootstrapSnapshot;
    const deck = boot.decks[0]!;

    // (1) Omitted flag & explicit false keep 1-card creation with backward-compatible shape
    const omittedRes = await postCard(
      jsonRequest('POST', '/api/cards', {
        deckId: deck.id,
        cardType: 'basic',
        term: 'single-omitted',
        meaningVi: 'một thẻ mặc định',
      }),
    );
    expect(omittedRes.status).toBe(201);
    const omittedBody = (await omittedRes.json()) as CreateCardResult;
    expect(omittedBody.card.cardType).toBe('basic');
    expect(omittedBody.createdCards).toHaveLength(1);
    expect(omittedBody.skippedTypes).toEqual([]);

    const falseRes = await postCard(
      jsonRequest('POST', '/api/cards', {
        deckId: deck.id,
        cardType: 'typed',
        term: 'single-false',
        meaningVi: 'một thẻ tắt cờ',
        autoCreateMissingTypes: false,
      }),
    );
    expect(falseRes.status).toBe(201);
    const falseBody = (await falseRes.json()) as CreateCardResult;
    expect(falseBody.createdCards).toHaveLength(1);
    expect(falseBody.skippedTypes).toEqual([]);

    // (2) autoCreateMissingTypes: true creates 5 cards, then repeat call hits Case D
    const firstRes = await postCard(
      jsonRequest('POST', '/api/cards', {
        deckId: deck.id,
        cardType: 'basic',
        term: 'Mach number',
        meaningVi: 'số Mach',
        autoCreateMissingTypes: true,
      }),
    );
    expect(firstRes.status).toBe(201);
    const firstBody = (await firstRes.json()) as CreateCardResult;
    expect(firstBody.card.cardType).toBe('basic');
    expect(firstBody.createdCards.map((c) => c.cardType)).toEqual([
      'basic',
      'reverse',
      'typed',
      'mcq_en_vi',
      'mcq_vi_en',
    ]);
    expect(firstBody.skippedTypes).toEqual([]);

    const repeatRes = await postCard(
      jsonRequest('POST', '/api/cards', {
        deckId: deck.id,
        cardType: 'basic',
        term: 'mach   number',
        meaningVi: 'số Mach lần 2',
        autoCreateMissingTypes: true,
      }),
    );
    expect(repeatRes.status).toBe(201);
    const repeatBody = (await repeatRes.json()) as CreateCardResult;
    expect(repeatBody.createdCards).toHaveLength(1);
    expect(repeatBody.skippedTypes).toEqual(['reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en']);

    // (3) Non-boolean flag -> 400
    for (const badValue of ['true', 1, null]) {
      const badRes = await postCard(
        jsonRequest('POST', '/api/cards', {
          deckId: deck.id,
          cardType: 'basic',
          term: 'bad-flag',
          meaningVi: 'lỗi',
          autoCreateMissingTypes: badValue,
        }),
      );
      expect(badRes.status).toBe(400);
    }

    // (4) CSRF Origin mismatch -> 403
    const csrfRes = await postCard(
      jsonRequest(
        'POST',
        '/api/cards',
        {
          deckId: deck.id,
          cardType: 'basic',
          term: 'csrf-term',
          meaningVi: 'bị chặn',
          autoCreateMissingTypes: true,
        },
        { origin: 'https://evil.example' },
      ),
    );
    expect(csrfRes.status).toBe(403);

    // (5) Missing deckId -> 404
    const missingDeckRes = await postCard(
      jsonRequest('POST', '/api/cards', {
        deckId: 'missing-deck-id',
        cardType: 'basic',
        term: 'no-deck',
        meaningVi: 'thiếu bộ thẻ',
        autoCreateMissingTypes: true,
      }),
    );
    expect(missingDeckRes.status).toBe(404);

    // (6) PATCH /api/cards/[id] never auto-creates sibling variants
    const patchRes = await patchCard(
      jsonRequest('PATCH', `/api/cards/${omittedBody.card.id}`, {
        cardType: 'reverse',
        autoCreateMissingTypes: true,
      }),
      paramsOf(omittedBody.card.id),
    );
    expect(patchRes.status).toBe(200);
    const matches = (await (
      await getCards(new Request(`${BASE_URL}/api/cards?deckId=${deck.id}&search=single-omitted`))
    ).json()) as { cards: Card[] };
    expect(matches.cards).toHaveLength(1);
    expect(matches.cards[0]!.cardType).toBe('reverse');

    // Legacy v1 backup JSON containing removed "definitionEn" restores with 200 and drops the field
    const legacyBackup = (await (await getBackup()).json()) as {
      schemaVersion: number;
      decks: DeckWithStats[];
      cards: Array<Record<string, unknown>>;
      reviewLogs: unknown[];
      settings: StudySettings;
    };
    const withLegacyField = {
      ...legacyBackup,
      cards: legacyBackup.cards.map((c) => ({
        ...c,
        definitionEn: 'Old legacy English definition',
      })),
    };
    const restoreRes = await restoreBackup(
      jsonRequest('POST', '/api/backup/restore', withLegacyField),
    );
    expect(restoreRes.status).toBe(200);
    const restoredCards = (await (await getCards(new Request(`${BASE_URL}/api/cards`))).json()) as {
      cards: Card[];
    };
    expect(restoredCards.cards.length).toBeGreaterThan(0);
    expect('definitionEn' in restoredCards.cards[0]!).toBe(false);
  });
});
