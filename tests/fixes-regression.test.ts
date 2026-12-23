import { readFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { afterEach, describe, expect, it } from 'vitest';
import { POST as decksPost } from '@/app/api/decks/route';
import { POST as restorePost } from '@/app/api/backup/restore/route';
import { PATCH as settingsPatch } from '@/app/api/settings/route';
import { parseClozeSegments } from '@/core/cloze';
import {
  autoMapColumns,
  exportDeckToXlsxBytes,
  MAX_SHEETS_PER_WORKBOOK,
  MAX_ZIP_ENTRIES,
  parseSpreadsheetBytes,
  sanitizeSpreadsheetCell,
} from '@/core/excel';
import { hasForbiddenLatexMacro, isRenderableFormula } from '@/core/math';
import { createSeedState } from '@/core/seed';
import { createInitialSrsState } from '@/core/srs';
import { SCHEMA_VERSION } from '@/core/types';
import {
  hasDangerousObjectKey,
  MAX_OBJECT_DEPTH,
  parseAndValidateBackup,
  serializeBackup,
  validateAppState,
  validateDeckCreate,
} from '@/core/validation';
import { makeContentDisposition, sanitizeDownloadFilename } from '@/server/http';
import { createLexiconRepository, type LexiconRepository } from '@/server/repository';

const tempDirs: string[] = [];
const globalForLexicon = globalThis as typeof globalThis & {
  __lexiconRepository?: LexiconRepository;
};

function setupTempRepo(seedNow: number = Date.now()): LexiconRepository {
  const dir = mkdtempSync(path.join(tmpdir(), 'aeromech-fix-'));
  tempDirs.push(dir);
  const repo = createLexiconRepository(path.join(dir, 'test.db'), seedNow);
  globalForLexicon.__lexiconRepository = repo;
  return repo;
}

afterEach(() => {
  if (globalForLexicon.__lexiconRepository) {
    globalForLexicon.__lexiconRepository.close();
    delete globalForLexicon.__lexiconRepository;
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('regression tests: security & review fixes', () => {
  it('S-01: rejects sparse wide/tall sheets, >50 sheets, and oversized ZIP central directory headers', () => {
    // Sparse wide sheet (A1:XFD1)
    const wbWide = XLSX.utils.book_new();
    const wsWide = XLSX.utils.aoa_to_sheet([['term', 'meaning']]);
    wsWide['!ref'] = 'A1:XFD1';
    XLSX.utils.book_append_sheet(wbWide, wsWide, 'Wide');
    const wideBytes = new Uint8Array(XLSX.write(wbWide, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    expect(parseSpreadsheetBytes(wideBytes, 'wide.xlsx').ok).toBe(false);

    // Sparse tall sheet (A1:A50000)
    const wbTall = XLSX.utils.book_new();
    const wsTall = XLSX.utils.aoa_to_sheet([['term']]);
    wsTall['!ref'] = 'A1:A50000';
    XLSX.utils.book_append_sheet(wbTall, wsTall, 'Tall');
    const tallBytes = new Uint8Array(XLSX.write(wbTall, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    expect(parseSpreadsheetBytes(tallBytes, 'tall.xlsx').ok).toBe(false);

    // > 50 sheets
    const wbMany = XLSX.utils.book_new();
    for (let i = 0; i <= MAX_SHEETS_PER_WORKBOOK; i += 1) {
      XLSX.utils.book_append_sheet(wbMany, XLSX.utils.aoa_to_sheet([['a', 'b']]), `S${i}`);
    }
    const manyBytes = new Uint8Array(XLSX.write(wbMany, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    expect(parseSpreadsheetBytes(manyBytes, 'many.xlsx').ok).toBe(false);

    // Crafted EOCD claiming > MAX_ZIP_ENTRIES
    const fakeZip = new Uint8Array(26);
    const dv = new DataView(fakeZip.buffer);
    dv.setUint32(0, 0x04034b50, true); // Local file header signature
    dv.setUint32(4, 0x06054b50, true); // EOCD signature
    dv.setUint16(4 + 10, MAX_ZIP_ENTRIES + 5, true);
    expect(parseSpreadsheetBytes(fakeZip, 'bomb.xlsx').ok).toBe(false);

    // Crafted Central Directory entry claiming 200 MB uncompressed size
    const fakeCdZip = new Uint8Array(4 + 46 + 22);
    const cdv = new DataView(fakeCdZip.buffer);
    cdv.setUint32(0, 0x04034b50, true); // Local file header signature
    cdv.setUint32(4, 0x02014b50, true); // CD entry signature
    cdv.setUint32(4 + 24, 200 * 1024 * 1024, true); // uncompressedSize
    cdv.setUint32(50, 0x06054b50, true); // EOCD signature
    cdv.setUint16(50 + 10, 1, true); // 1 entry
    cdv.setUint32(50 + 12, 46, true); // cdSize
    cdv.setUint32(50 + 16, 4, true); // cdOffset
    const bombRes = parseSpreadsheetBytes(fakeCdZip, 'ratio-bomb.xlsx');
    expect(bombRes.ok).toBe(false);
  });

  it('S-02: handles deeply nested JSON iteratively without RangeError and returns HTTP 400', async () => {
    setupTempRepo();
    let nested: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < MAX_OBJECT_DEPTH + 10; i += 1) {
      nested = { a: nested };
    }
    expect(hasDangerousObjectKey(nested)).toBe(true);
    expect(validateDeckCreate({ name: 'test', extra: nested }).ok).toBe(false);

    const deepJson = `${'{"a":'.repeat(6000)}1${'}'.repeat(6000)}`;
    const req = new Request('http://127.0.0.1:3000/api/decks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: deepJson,
    });
    const res = await decksPost(req);
    expect(res.status).toBe(400);
  });

  it('S-05: blocks KaTeX macro-definition bombs while allowing all seed formulas', () => {
    const bomb = '\\def\\a{\\begin{matrix}1&2&3\\\\4&5&6\\end{matrix}}\\a\\a';
    expect(hasForbiddenLatexMacro(bomb)).toBe(true);
    expect(isRenderableFormula(bomb)).toBe(false);
    expect(hasForbiddenLatexMacro('\\newcommand{\\x}{1}\\x')).toBe(true);
    expect(hasForbiddenLatexMacro('\\gdef\\x{1}\\x')).toBe(true);
    expect(hasForbiddenLatexMacro('\\let\\x=\\y')).toBe(true);
    // Legitimate LaTeX words starting with similar letters (e.g. \delta, \det) must pass
    expect(hasForbiddenLatexMacro('\\det(A) + \\delta Q')).toBe(false);
    expect(isRenderableFormula('\\det(A) + \\delta Q')).toBe(true);

    const seed = createSeedState(1_700_000_000_000);
    for (const card of seed.cards) {
      if (card.formula) {
        expect(isRenderableFormula(card.formula), `seed formula blocked: ${card.formula}`).toBe(true);
      }
    }
  });

  it('S-08: neutralizes leading newlines, zero-width chars, NUL, and fullwidth formula triggers', () => {
    const triggers = [
      '\n=1+1',
      '\u200B=1+1',
      '\uFEFF=1+1',
      '\u0000=1+1',
      '＝1+1',
      '＋1',
      '－1',
      '＠SUM(A1)',
      '−1',
    ];
    for (const payload of triggers) {
      expect(sanitizeSpreadsheetCell(payload), `failed to neutralize ${JSON.stringify(payload)}`).toBe(
        `'${payload}`,
      );
    }
    expect(sanitizeSpreadsheetCell('lift coefficient')).toBe('lift coefficient');
    expect(sanitizeSpreadsheetCell('  plain text')).toBe('  plain text');
  });

  it('R1-05 + S-07: syncs HttpOnly and HTTPS-conditional Secure lexicon_theme cookie on settings and backup restore', async () => {
    const repo = setupTempRepo(1_700_000_000_000);

    const httpSettingsReq = new Request('http://127.0.0.1:3000/api/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ theme: 'dark' }),
    });
    const httpSettingsRes = await settingsPatch(httpSettingsReq);
    expect(httpSettingsRes.status).toBe(200);
    const httpCookie = httpSettingsRes.headers.get('set-cookie') ?? '';
    expect(httpCookie).toContain('lexicon_theme=dark');
    expect(httpCookie.toLowerCase()).toContain('httponly');
    expect(httpCookie.toLowerCase()).toContain('samesite=lax');
    expect(httpCookie.toLowerCase()).not.toContain('secure');

    const backup = repo.exportFullState();
    backup.settings.theme = 'light';
    const httpsRestoreReq = new Request('https://lexicon.local/api/backup/restore', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: serializeBackup(backup, 1_700_000_000_000),
    });
    const httpsRestoreRes = await restorePost(httpsRestoreReq);
    expect(httpsRestoreRes.status).toBe(200);
    const httpsCookie = httpsRestoreRes.headers.get('set-cookie') ?? '';
    expect(httpsCookie).toContain('lexicon_theme=light');
    expect(httpsCookie.toLowerCase()).toContain('httponly');
    expect(httpsCookie.toLowerCase()).toContain('secure');
  });

  it('R1-06 + R1-13: maps English meaning/definition headers to definitionEn and math alias to formula', () => {
    expect(autoMapColumns(['Term', 'Meaning (EN)', 'Meaning (VI)'])).toEqual([
      'term',
      'definitionEn',
      'meaningVi',
    ]);
    expect(autoMapColumns(['Term', 'Definition (EN)', 'Vietnamese'])).toEqual([
      'term',
      'definitionEn',
      'meaningVi',
    ]);
    expect(autoMapColumns(['Term', 'English Meaning', 'Nghĩa', 'Math'])).toEqual([
      'term',
      'definitionEn',
      'meaningVi',
      'formula',
    ]);
  });

  it('R1-09 + R1-13: invalidates Undo after resetCardProgress, blocks stale logId undo, and searches ipa/pos', () => {
    const t0 = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();
    const repo = setupTempRepo(t0);
    const deck = repo.listDecks(t0)[0]!;
    const card = repo.listCardsByDeck(deck.id)[0]!;

    const rev1 = repo.submitReview(card.id, 3, t0)!;
    const rev2 = repo.submitReview(card.id, 3, t0 + 1_000)!;

    // Stale logId must be rejected cleanly
    expect(repo.undoLastReview({ logId: rev1.log.id }, t0 + 2_000)).toBeNull();
    expect(repo.getCard(card.id)?.srs.lastReviewedAt).toBe(t0 + 1_000);

    // Resetting card clears undo eligibility while preserving daily stats/heatmap logs
    repo.resetCardProgress(card.id, t0 + 3_000);
    expect(repo.getLatestUndo(deck.id)).toBeNull();
    expect(repo.undoLastReview({ logId: rev2.log.id }, t0 + 4_000)).toBeNull();
    expect(repo.undoLastReview({ deckId: deck.id }, t0 + 4_000)).toBeNull();
    expect(repo.getStats(t0 + 4_000).daily.totalStudied).toBe(2);

    // IPA and POS search
    const byPos = repo.listCards({ search: 'phenomenon' });
    expect(byPos.length).toBeGreaterThan(0);
    const byIpa = repo.listCards({ search: card.ipa });
    expect(byIpa.some((c) => c.id === card.id)).toBe(true);
  });

  it('T-06 + S-10: enforces strict backup invariants, preserves .xlsx extension, and rejects non-string description', () => {
    expect(validateDeckCreate({ name: 'Aero', description: 123 }).ok).toBe(false);

    const seed = createSeedState(1_700_000_000_000);
    // settings: {} is valid in strict mode and falls back to defaults
    const emptySettingsBackup = { ...seed, settings: {} };
    expect(validateAppState(emptySettingsBackup, { strict: true }).ok).toBe(true);

    // review state with intervalDays 0 must be rejected
    const badReviewZero = {
      ...seed,
      cards: [
        {
          ...seed.cards[0]!,
          srs: { ...createInitialSrsState(1), state: 'review', intervalDays: 0 },
        },
      ],
    };
    expect(parseAndValidateBackup(JSON.stringify(badReviewZero)).ok).toBe(false);

    // intervalDays > 3650 must be rejected
    const badIntervalMax = {
      ...seed,
      cards: [
        {
          ...seed.cards[0]!,
          srs: { ...createInitialSrsState(1), state: 'review', intervalDays: 4000 },
        },
      ],
    };
    expect(parseAndValidateBackup(JSON.stringify(badIntervalMax)).ok).toBe(false);

    // Long export filenames preserve .xlsx extension and collapse ".."
    const longName = `${'A'.repeat(130)}..deck.xlsx`;
    expect(sanitizeDownloadFilename(longName).endsWith('.xlsx')).toBe(true);
    expect(sanitizeDownloadFilename(longName)).not.toContain('..');
    expect(makeContentDisposition(longName)).toContain('.xlsx');
    expect(SCHEMA_VERSION).toBe(1);
  });

  it('R2-01: enforces ZIP CD/EOCD/disk bounds and LFH uncompressedSize match while accepting valid workbooks', () => {
    function makeSyntheticZip(opts: {
      diskNumber?: number;
      cdOffset?: number;
      cdSize?: number;
      cdUncompressed?: number;
      lfhUncompressed?: number;
      lfhGpFlag?: number;
      localHeaderOffset?: number;
    }): Uint8Array {
      const buf = new Uint8Array(30 + 46 + 22);
      const dv = new DataView(buf.buffer);
      // Local File Header at offset 0
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(6, opts.lfhGpFlag ?? 0, true);
      dv.setUint32(22, opts.lfhUncompressed ?? 100, true);
      // Central Directory Header at offset 30
      dv.setUint32(30, 0x02014b50, true);
      dv.setUint32(30 + 24, opts.cdUncompressed ?? 100, true);
      dv.setUint32(30 + 42, opts.localHeaderOffset ?? 0, true);
      // EOCD at offset 76
      dv.setUint32(76, 0x06054b50, true);
      dv.setUint16(76 + 4, opts.diskNumber ?? 0, true);
      dv.setUint16(76 + 8, 1, true);
      dv.setUint16(76 + 10, 1, true);
      dv.setUint32(76 + 12, opts.cdSize ?? 46, true);
      dv.setUint32(76 + 16, opts.cdOffset ?? 30, true);
      return buf;
    }

    expect(
      parseSpreadsheetBytes(makeSyntheticZip({ cdUncompressed: 100, lfhUncompressed: 99999 }), 'spoof-lfh.xlsx').ok,
    ).toBe(false);
    expect(
      parseSpreadsheetBytes(makeSyntheticZip({ cdSize: 50 }), 'overlap-eocd.xlsx').ok,
    ).toBe(false);
    expect(
      parseSpreadsheetBytes(makeSyntheticZip({ diskNumber: 1 }), 'multidisk.xlsx').ok,
    ).toBe(false);
    expect(
      parseSpreadsheetBytes(makeSyntheticZip({ localHeaderOffset: 30 }), 'bad-lfh-offset.xlsx').ok,
    ).toBe(false);

    // Valid sample workbook and newly exported SheetJS workbook must still parse cleanly
    const sampleBytes = new Uint8Array(
      readFileSync(path.join(process.cwd(), 'public', 'mau-tu-vung-co-khi-hang-khong.xlsx')),
    );
    expect(parseSpreadsheetBytes(sampleBytes, 'mau-tu-vung-co-khi-hang-khong.xlsx').ok).toBe(true);

    const seed = createSeedState(1_700_000_000_000);
    const exported = exportDeckToXlsxBytes(seed.decks[0]!.name, seed.cards.slice(0, 5));
    expect(parseSpreadsheetBytes(exported, 'exported.xlsx').ok).toBe(true);
  });

  it('R2-06: recovers past unmatched {{ to parse subsequent valid cloze markers', () => {
    const res = parseClozeSegments('Set {{a} and test {{lift force}}.', 'drag');
    expect(res.mode).toBe('explicit');
    expect(res.blankCount).toBe(1);
    expect(res.segments).toEqual([
      { text: 'Set {{a} and test ', isBlank: false },
      { text: 'lift force', isBlank: true },
      { text: '.', isBlank: false },
    ]);
  });

  it('R2-07: orders Undo by rowid DESC so backward NTP clock jumps still undo the latest review', () => {
    const t0 = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();
    const repo = setupTempRepo(t0);
    const deck = repo.listDecks(t0)[0]!;
    const card = repo.listCardsByDeck(deck.id)[0]!;

    const rev1 = repo.submitReview(card.id, 3, t0)!;
    const rev2 = repo.submitReview(card.id, 4, t0 - 5_000)!;

    expect(repo.getLatestUndo(deck.id)?.logId).toBe(rev2.log.id);
    expect(repo.getLatestUndo()?.logId).toBe(rev2.log.id);
    expect(repo.undoLastReview({ logId: rev1.log.id }, t0 + 1_000)).toBeNull();

    const undone = repo.undoLastReview({ deckId: deck.id }, t0 + 1_000);
    expect(undone?.undoneLogId).toBe(rev2.log.id);
    expect(repo.getCard(card.id)?.srs).toEqual(rev1.card.srs);
    expect(repo.getLatestUndo(deck.id)?.logId).toBe(rev1.log.id);
  });

  it('R2-08 + S-05: ignores spoofed X-Forwarded-Proto without TRUST_PROXY and blocks extra LaTeX macro primitives', async () => {
    setupTempRepo(1_700_000_000_000);
    const prevTrust = process.env.TRUST_PROXY;
    delete process.env.TRUST_PROXY;
    try {
      const spoofedReq = new Request('http://127.0.0.1:3000/api/settings', {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-proto': 'https',
        },
        body: JSON.stringify({ theme: 'dark' }),
      });
      const res = await settingsPatch(spoofedReq);
      expect(res.status).toBe(200);
      expect((res.headers.get('set-cookie') ?? '').toLowerCase()).not.toContain('secure');
    } finally {
      if (prevTrust === undefined) {
        delete process.env.TRUST_PROXY;
      } else {
        process.env.TRUST_PROXY = prevTrust;
      }
    }

    expect(hasForbiddenLatexMacro('\\csname foo\\endcsname')).toBe(true);
    expect(hasForbiddenLatexMacro('\\verb|x|')).toBe(true);
    expect(hasForbiddenLatexMacro('\\newenvironment{e}{}{}')).toBe(true);
    expect(hasForbiddenLatexMacro('\\renewenvironment{e}{}{}')).toBe(true);
    expect(isRenderableFormula('\\Delta p = \\frac{1}{2}\\rho \\vec{v}^2 \\cos\\theta')).toBe(true);
  });
});
