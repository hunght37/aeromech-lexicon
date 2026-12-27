import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import {
  autoMapColumns,
  buildImportPreview,
  exportDeckToXlsxBytes,
  extractSheetTable,
  parseSpreadsheetBytes,
  planImportCommit,
  sanitizeSheetName,
  sanitizeSpreadsheetCell,
} from '@/core/excel';
import { createInitialSrsState } from '@/core/srs';
import type { Card } from '@/core/types';
import { MAX_CELL_LENGTH, MAX_COLUMNS_PER_SHEET, MAX_FILE_SIZE_BYTES, MAX_ROWS_PER_SHEET } from '@/core/types';

function makeXlsxBytes(aoa: unknown[][], sheetName: string = 'Sheet1'): Uint8Array {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

describe('excel import/export', () => {
  it('XLS-01: parses UTF-8 Vietnamese CSV with and without BOM', () => {
    const csv = 'Từ vựng,Nghĩa tiếng Việt\nubiquitous,phổ biến khắp nơi\n';
    const noBom = new TextEncoder().encode(csv);
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...noBom]);

    const r1 = parseSpreadsheetBytes(noBom, 'vocab.csv');
    const r2 = parseSpreadsheetBytes(withBom, 'vocab.csv');
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(r1.value.sheets.get(r1.value.defaultSheet)?.[1]?.[1]).toBe('phổ biến khắp nơi');
      expect(r2.value.sheets.get(r2.value.defaultSheet)?.[1]?.[1]).toBe('phổ biến khắp nơi');
    }
  });

  it('XLS-02: ignores legacy definitionEn header and maps meaningVi for EN/VI headers including NFD & đ', () => {
    const headers = [
      'Từ vựng'.normalize('NFD'),
      'Định nghĩa tiếng Anh'.normalize('NFD'),
      'Nghĩa tiếng Việt'.normalize('NFD'),
      'Phiên âm',
    ];
    const mapping = autoMapColumns(headers);
    expect(mapping).toEqual(['term', null, 'meaningVi', 'ipa']);
  });

  it('XLS-03: skips blank top rows, disambiguates duplicate headers, and supports headerless toggle', () => {
    const bytes = makeXlsxBytes([
      ['', ''],
      ['Tag', 'Tag', ''],
      ['ephemeral', 'phù du', 'C2'],
    ]);
    const parsed = parseSpreadsheetBytes(bytes, 'test.xlsx');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const matrix = parsed.value.sheets.get('Sheet1') ?? [];
    const withHeader = extractSheetTable(matrix, true);
    expect(withHeader.headers).toEqual(['Tag', 'Tag (2)', 'Cột 3']);
    expect(withHeader.rows).toHaveLength(1);

    const headerless = extractSheetTable(matrix, false);
    expect(headerless.headers).toEqual(['Cột 1', 'Cột 2', 'Cột 3']);
    expect(headerless.rows).toHaveLength(2);
  });

  it('XLS-04: enforces file size, row count, column count, and cell truncation caps', () => {
    const tooBig = new Uint8Array(MAX_FILE_SIZE_BYTES + 1);
    expect(parseSpreadsheetBytes(tooBig, 'big.csv').ok).toBe(false);

    const manyRows = Array.from({ length: MAX_ROWS_PER_SHEET + 1 }, (_, i) => [`w${i}`, `m${i}`]);
    const rowCsv = new TextEncoder().encode(manyRows.map((r) => r.join(',')).join('\n'));
    expect(parseSpreadsheetBytes(rowCsv, 'rows.csv').ok).toBe(false);

    const wideRow = Array.from({ length: MAX_COLUMNS_PER_SHEET + 1 }, (_, i) => `c${i}`);
    const colCsv = new TextEncoder().encode(wideRow.join(','));
    expect(parseSpreadsheetBytes(colCsv, 'cols.csv').ok).toBe(false);

    const longCell = 'x'.repeat(MAX_CELL_LENGTH + 500);
    const truncBytes = makeXlsxBytes([
      ['Term', 'Meaning', '__proto__'],
      ['__proto__', longCell, 'safe'],
    ]);
    const parsed = parseSpreadsheetBytes(truncBytes, 'trunc.xlsx');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.truncatedCellCount).toBe(1);
      expect(parsed.value.sheets.get('Sheet1')?.[1]?.[1]?.length).toBe(MAX_CELL_LENGTH);
    }
  });

  it('XLS-05: handles skip, update (preserving SRS & unmapped fields), and keep strategies', () => {
    const now = 1_700_000_000_000;
    const existing: Card[] = [
      {
        id: 'existing-1',
        deckId: 'd1',
        cardType: 'basic',
        term: 'ubiquitous',
        ipa: '/juːˈbɪk.wɪ.təs/',
        pos: 'adj.',
        meaningVi: 'cũ',
        collocations: 'keep collocation',
        synonyms: '',
        antonyms: '',
        tags: ['Old'],
        suspended: false,
        srs: { ...createInitialSrsState(now), state: 'review', intervalDays: 14, reps: 4, easeFactor: 2.6 },
        createdAt: now - 5_000,
        updatedAt: now - 5_000,
      },
    ];
    const rows = [
      ['ubiquitous', 'mới khắp nơi'],
      ['ephemeral', 'phù du'],
      ['ephemeral', 'chóng tàn'],
      ['', 'thiếu từ'],
    ];
    const mapping = ['term', 'meaningVi'] as const;

    const preview = buildImportPreview(rows, [...mapping], existing, true);
    expect(preview.counts).toEqual({
      total: 4,
      valid: 1,
      invalid: 1,
      duplicateExisting: 1,
      duplicateInFile: 1,
    });

    let seq = 0;
    const skipPlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'skip',
      now,
      idFactory: () => `new-${++seq}`,
    });
    expect(skipPlan.toInsert).toHaveLength(1);
    expect(skipPlan.toUpdate).toHaveLength(0);
    expect(skipPlan.skippedCount).toBe(2);
    expect(skipPlan.invalidCount).toBe(1);

    const updatePlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'update',
      now,
      idFactory: () => `new-${++seq}`,
    });
    expect(updatePlan.toInsert).toHaveLength(1);
    expect(updatePlan.toInsert[0]?.meaningVi).toBe('chóng tàn');
    expect(updatePlan.toUpdate).toHaveLength(1);
    expect(updatePlan.toUpdate[0]?.meaningVi).toBe('mới khắp nơi');
    expect(updatePlan.toUpdate[0]?.collocations).toBe('keep collocation');
    expect(updatePlan.toUpdate[0]?.srs.intervalDays).toBe(14);

    const keepPlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'keep',
      now,
      idFactory: () => `new-${++seq}`,
    });
    expect(keepPlan.toInsert).toHaveLength(3);
  });

  it('XLS-06: neutralizes formula injection on export and round-trips 8/8 fields', () => {
    expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe("'=CMD|\"/C calc\"!A0");
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('  =1+1')).toBe("'  =1+1");
    expect(sanitizeSheetName('A/B:C*D?E[F]G_12345678901234567890')).toHaveLength(31);
    expect(sanitizeSheetName('')).toBe('TechLex');
    expect(sanitizeSheetName('///')).toBe('TechLex');

    const now = Date.now();
    const card: Card = {
      id: 'c1',
      deckId: 'd1',
      cardType: 'basic',
      term: 'salient',
      ipa: '/ˈseɪ.li.ənt/',
      pos: 'adj.',
      meaningVi: 'nổi bật',
      collocations: '=HYPERLINK("https://evil.example")',
      synonyms: 'notable',
      antonyms: 'trivial',
      tags: ['=C2', 'Essay'],
      suspended: false,
      srs: createInitialSrsState(now),
      createdAt: now,
      updatedAt: now,
    };

    const bytes = exportDeckToXlsxBytes('Bộ thẻ / C2:Test', [card]);
    const reParsed = parseSpreadsheetBytes(bytes, 'export.xlsx');
    expect(reParsed.ok).toBe(true);
    if (!reParsed.ok) return;
    const matrix = reParsed.value.sheets.get(reParsed.value.defaultSheet) ?? [];
    const table = extractSheetTable(matrix, true);
    const mapping = autoMapColumns(table.rawHeaders);
    expect(mapping.filter(Boolean)).toHaveLength(8);
    expect(table.rows[0]?.[4]).toBe('\'=HYPERLINK("https://evil.example")');
    expect(table.rows[0]?.[7]).toBe("'=C2; Essay");
  });

  it('XLS-07: parses public/mau-tu-vung-co-khi-hang-khong.xlsx cleanly (2 sheets, 25 valid entries, 8/8 columns)', () => {
    const samplePath = path.resolve(
      process.cwd(),
      'public',
      'mau-tu-vung-co-khi-hang-khong.xlsx',
    );
    const buf = readFileSync(samplePath);
    const parsed = parseSpreadsheetBytes(
      new Uint8Array(buf),
      'mau-tu-vung-co-khi-hang-khong.xlsx',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.sheetNames).toEqual([
      'Cơ khí & Khí động học',
      'Propulsion & Structures',
    ]);

    let totalValid = 0;
    for (const sheetName of parsed.value.sheetNames) {
      const matrix = parsed.value.sheets.get(sheetName) ?? [];
      const table = extractSheetTable(matrix, true);
      const mapping = autoMapColumns(table.rawHeaders);
      expect(mapping.filter(Boolean)).toHaveLength(8);
      const preview = buildImportPreview(table.rows, mapping, [], true);
      expect(preview.hasRequiredMapping).toBe(true);
      expect(preview.counts.invalid).toBe(0);
      totalValid += preview.counts.valid;
    }
    expect(totalValid).toBe(25);
  });

  it('XLS-09: parses public/mau-nhap-the-huong-dan.xlsx self-guided template cleanly (8/8 columns)', () => {
    const templatePath = path.resolve(process.cwd(), 'public', 'mau-nhap-the-huong-dan.xlsx');
    const buf = readFileSync(templatePath);
    const parsed = parseSpreadsheetBytes(new Uint8Array(buf), 'mau-nhap-the-huong-dan.xlsx');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.sheetNames).toEqual(['Hướng dẫn', 'Nhập thẻ tại đây']);
    const guideText = (parsed.value.sheets.get('Hướng dẫn') ?? [])
      .flat()
      .join('\n');
    expect(guideText).toContain('TECHLEX');
    expect(guideText).toContain('TechLex');
    expect(guideText).toContain('8/8 cột');
    expect(guideText).toContain('8 CỘT');
    expect(guideText.toLowerCase()).not.toContain('aeromech');
    expect(guideText.toLowerCase()).not.toContain('katex');
    expect(guideText).not.toContain('Định nghĩa tiếng Anh');

    const matrix = parsed.value.sheets.get('Nhập thẻ tại đây') ?? [];
    const table = extractSheetTable(matrix, true);
    const mapping = autoMapColumns(table.rawHeaders);
    expect(mapping.filter(Boolean)).toHaveLength(8);

    const preview = buildImportPreview(table.rows, mapping, [], true);
    expect(preview.hasRequiredMapping).toBe(true);
    expect(preview.counts.valid).toBe(3);
    expect(preview.counts.invalid).toBe(0);
  });

  it('XLS-10: ignores legacy 12-column Excel dropped headers (incl. Định nghĩa tiếng Anh) cleanly on preview and commit', () => {
    const legacyBytes = makeXlsxBytes([
      [
        'Thuật ngữ',
        'Phiên âm (IPA)',
        'Từ loại',
        'Nghĩa tiếng Việt',
        'Định nghĩa tiếng Anh',
        'Công thức',
        'Ví dụ',
        'Cụm từ đi kèm',
        'Đồng nghĩa',
        'Trái nghĩa',
        'Ghi chú / Đơn vị',
        'Học phần / Tags',
      ],
      [
        'Mach number',
        '/mɑːk ˌnʌm.bər/',
        'abbr.',
        'số Mach',
        'Ratio of flow speed $v$ to speed of sound $a$.',
        '$M = v/a$',
        'At high speed, {{Mach number}} rises.',
        'critical Mach number',
        'velocity ratio',
        '',
        'Dimensionless',
        'ME3041; Aerodynamics',
      ],
    ]);

    const parsed = parseSpreadsheetBytes(legacyBytes, 'legacy-12col.xlsx');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const table = extractSheetTable(parsed.value.sheets.get('Sheet1') ?? [], true);
    const mapping = autoMapColumns(table.rawHeaders);
    expect(mapping).toEqual([
      'term',
      'ipa',
      'pos',
      'meaningVi',
      null,
      null,
      null,
      'collocations',
      'synonyms',
      'antonyms',
      null,
      'tags',
    ]);

    const preview = buildImportPreview(table.rows, mapping, [], true);
    expect(preview.hasRequiredMapping).toBe(true);
    expect(preview.counts.valid).toBe(1);
    expect(preview.counts.invalid).toBe(0);

    const plan = planImportCommit({
      rows: table.rows,
      mapping,
      existingCards: [],
      deckId: 'd1',
      strategy: 'skip',
      now: 1_700_000_000_000,
      idFactory: () => 'legacy-card-1',
    });
    expect(plan.toInsert).toHaveLength(1);
    const inserted = plan.toInsert[0]!;
    expect(inserted.term).toBe('Mach number');
    expect(inserted.collocations).toBe('critical Mach number');
    expect(inserted.tags).toEqual(['ME3041', 'Aerodynamics']);
    expect('definitionEn' in inserted).toBe(false);
    expect('formula' in inserted).toBe(false);
    expect('example' in inserted).toBe(false);
    expect('notes' in inserted).toBe(false);
  });

  it('XLS-11a: maps Đồng nghĩa ahead of Nghĩa tiếng Việt', () => {
    expect(autoMapColumns(['Thuật ngữ', 'Đồng nghĩa', 'Nghĩa tiếng Việt'])).toEqual([
      'term',
      'synonyms',
      'meaningVi',
    ]);
  });

  it('XLS-11b: maps Trái nghĩa ahead of Nghĩa tiếng Việt', () => {
    expect(autoMapColumns(['Thuật ngữ', 'Trái nghĩa', 'Nghĩa tiếng Việt'])).toEqual([
      'term',
      'antonyms',
      'meaningVi',
    ]);
  });

  it('XLS-11c: does not mis-map Đồng nghĩa or Trái nghĩa to meaningVi when no meaning column exists', () => {
    expect(autoMapColumns(['Thuật ngữ', 'Đồng nghĩa', 'Trái nghĩa'])).toEqual([
      'term',
      'synonyms',
      'antonyms',
    ]);
  });

  it('XLS-11d: does not leak duplicate synonym/antonym columns into meaningVi', () => {
    expect(
      autoMapColumns(['Thuật ngữ', 'Đồng nghĩa', 'Từ đồng nghĩa', 'Trái nghĩa', 'Nghĩa tiếng Việt']),
    ).toEqual(['term', 'synonyms', null, 'antonyms', 'meaningVi']);
  });

  it('XLS-12: handles multi-card-type skip/update/keep with canonical CARD_TYPE_ORDER and SRS preservation', () => {
    const now = 1_700_000_000_000;
    const existing: Card[] = [
      {
        id: 'existing-basic-1',
        deckId: 'd1',
        cardType: 'basic',
        term: 'Mach number',
        ipa: '/mɑːk/',
        pos: 'abbr.',
        meaningVi: 'số Mach cũ',
        collocations: 'critical Mach number',
        synonyms: '',
        antonyms: '',
        tags: ['ME3041'],
        suspended: false,
        srs: { ...createInitialSrsState(now - 86_400_000), state: 'review', intervalDays: 14, easeFactor: 2.6 },
        createdAt: now - 86_400_000,
        updatedAt: now - 86_400_000,
      },
    ];
    const rows = [['Mach number', 'số Mach mới', '', '']];
    const mapping = ['term', 'meaningVi', 'collocations', 'tags'] as const;
    const reversedTypes = ['mcq_vi_en', 'basic', 'reverse'] as const;

    let seq = 0;
    const skipPlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'skip',
      cardTypes: reversedTypes,
      now,
      idFactory: () => `skip-${++seq}`,
    });
    expect(skipPlan.toInsert.map((c) => c.cardType)).toEqual(['reverse', 'mcq_vi_en']);
    expect(skipPlan.toUpdate).toHaveLength(0);
    expect(skipPlan.skippedCount).toBe(1);
    expect(skipPlan.invalidCount).toBe(0);

    const updatePlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'update',
      cardTypes: reversedTypes,
      now,
      idFactory: () => `upd-${++seq}`,
    });
    expect(updatePlan.toInsert.map((c) => c.cardType)).toEqual(['reverse', 'mcq_vi_en']);
    expect(updatePlan.toUpdate).toHaveLength(1);
    expect(updatePlan.toUpdate[0]?.id).toBe('existing-basic-1');
    expect(updatePlan.toUpdate[0]?.cardType).toBe('basic');
    expect(updatePlan.toUpdate[0]?.meaningVi).toBe('số Mach mới');
    expect(updatePlan.toUpdate[0]?.collocations).toBe('critical Mach number');
    expect(updatePlan.toUpdate[0]?.tags).toEqual(['ME3041']);
    expect(updatePlan.toUpdate[0]?.srs.intervalDays).toBe(14);
    expect(updatePlan.toUpdate[0]?.srs.easeFactor).toBe(2.6);
    expect(updatePlan.skippedCount).toBe(0);

    const keepPlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'keep',
      cardTypes: reversedTypes,
      now,
      idFactory: () => `keep-${++seq}`,
    });
    expect(keepPlan.toInsert.map((c) => c.cardType)).toEqual(['basic', 'reverse', 'mcq_vi_en']);
    expect(keepPlan.toInsert[0]!.createdAt).toBeLessThan(keepPlan.toInsert[1]!.createdAt);
    expect(keepPlan.toInsert[1]!.createdAt).toBeLessThan(keepPlan.toInsert[2]!.createdAt);
    expect(keepPlan.toUpdate).toHaveLength(0);
    expect(keepPlan.skippedCount).toBe(0);
  });

  it('XLS-13: handles in-file duplicates and invalid rows cleanly across multiple card types', () => {
    const now = 1_700_000_000_000;
    const rows = [
      ['ephemeral', 'phù du'],
      ['ephemeral', 'chóng tàn'],
      ['missing-meaning', ''],
    ];
    const mapping = ['term', 'meaningVi'] as const;
    const types = ['basic', 'reverse'] as const;

    let seq = 0;
    const skipPlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: [],
      deckId: 'd1',
      strategy: 'skip',
      cardTypes: types,
      now,
      idFactory: () => `s-${++seq}`,
    });
    expect(skipPlan.invalidCount).toBe(1);
    expect(skipPlan.skippedCount).toBe(2);
    expect(skipPlan.toInsert).toHaveLength(2);
    expect(skipPlan.toInsert.every((c) => c.meaningVi === 'phù du')).toBe(true);

    seq = 0;
    const updatePlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: [],
      deckId: 'd1',
      strategy: 'update',
      cardTypes: types,
      now,
      idFactory: () => `u-${++seq}`,
    });
    expect(updatePlan.invalidCount).toBe(1);
    expect(updatePlan.skippedCount).toBe(0);
    expect(updatePlan.toInsert.map((c) => c.id)).toEqual(['u-1', 'u-2']);
    expect(updatePlan.toInsert.map((c) => c.cardType)).toEqual(['basic', 'reverse']);
    expect(updatePlan.toInsert.every((c) => c.meaningVi === 'chóng tàn')).toBe(true);
    expect(updatePlan.toInsert.every((c) => c.updatedAt >= c.createdAt)).toBe(true);
    expect(updatePlan.toUpdate).toHaveLength(0);

    seq = 0;
    const keepPlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: [],
      deckId: 'd1',
      strategy: 'keep',
      cardTypes: types,
      now,
      idFactory: () => `k-${++seq}`,
    });
    expect(keepPlan.invalidCount).toBe(1);
    expect(keepPlan.toInsert).toHaveLength(4);
  });

  it('XLS-14: matches first-match existing copy and avoids delimiter collision on NUL terms', () => {
    const now = 1_700_000_000_000;
    const existing: Card[] = [
      {
        id: 'mach-first',
        deckId: 'd1',
        cardType: 'basic',
        term: 'mach',
        ipa: '',
        pos: '',
        meaningVi: 'cũ 1',
        collocations: '',
        synonyms: '',
        antonyms: '',
        tags: [],
        suspended: false,
        srs: { ...createInitialSrsState(now - 20_000), state: 'review', intervalDays: 21 },
        createdAt: now - 20_000,
        updatedAt: now - 20_000,
      },
      {
        id: 'mach-second',
        deckId: 'd1',
        cardType: 'basic',
        term: 'mach',
        ipa: '',
        pos: '',
        meaningVi: 'cũ 2',
        collocations: '',
        synonyms: '',
        antonyms: '',
        tags: [],
        suspended: false,
        srs: createInitialSrsState(now - 10_000),
        createdAt: now - 10_000,
        updatedAt: now - 10_000,
      },
      {
        id: 'term-a',
        deckId: 'd1',
        cardType: 'basic',
        term: 'a',
        ipa: '',
        pos: '',
        meaningVi: 'nghĩa a',
        collocations: '',
        synonyms: '',
        antonyms: '',
        tags: [],
        suspended: false,
        srs: createInitialSrsState(now - 5_000),
        createdAt: now - 5_000,
        updatedAt: now - 5_000,
      },
    ];
    const rows = [
      ['mach', 'mới mach'],
      ['a\u0000basic', 'term chứa ký tự NUL'],
    ];

    let seq = 0;
    const plan = planImportCommit({
      rows,
      mapping: ['term', 'meaningVi'],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'update',
      cardTypes: ['basic'],
      now,
      idFactory: () => `n-${++seq}`,
    });

    expect(plan.toUpdate).toHaveLength(1);
    expect(plan.toUpdate[0]?.id).toBe('mach-first');
    expect(plan.toUpdate[0]?.meaningVi).toBe('mới mach');
    expect(plan.toUpdate[0]?.srs.intervalDays).toBe(21);
    expect(plan.toInsert).toHaveLength(1);
    expect(plan.toInsert[0]?.term).toBe('a\u0000basic');
  });

  it('XLS-15: defaults omitted cardTypes to basic and produces empty plans for explicit empty array', () => {
    const now = 1_700_000_000_000;
    const rows = [['drag', 'lực cản']];

    const omitted = planImportCommit({
      rows,
      mapping: ['term', 'meaningVi'],
      existingCards: [],
      deckId: 'd1',
      strategy: 'skip',
      now,
      idFactory: () => 'def-1',
    });
    expect(omitted.toInsert.map((c) => c.cardType)).toEqual(['basic']);
    expect(omitted.toInsert[0]?.createdAt).toBe(now);

    const empty = planImportCommit({
      rows,
      mapping: ['term', 'meaningVi'],
      existingCards: [],
      deckId: 'd1',
      strategy: 'skip',
      cardTypes: [],
      now,
      idFactory: () => 'empty-1',
    });
    expect(empty.toInsert).toEqual([]);
    expect(empty.toUpdate).toEqual([]);
    expect(empty.skippedCount).toBe(0);
    expect(empty.invalidCount).toBe(0);
  });

  it('XLS-16: fails fast at maxGeneratedCards under skip and update without exhausting idFactory', () => {
    const now = 1_700_000_000_000;
    const rows = Array.from({ length: 100 }, (_, i) => [`term-${i}`, `nghĩa ${i}`]);
    const types = ['basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'] as const;

    let skipCalls = 0;
    const skipLimited = planImportCommit({
      rows,
      mapping: ['term', 'meaningVi'],
      existingCards: [],
      deckId: 'd1',
      strategy: 'skip',
      cardTypes: types,
      maxGeneratedCards: 7,
      now,
      idFactory: () => `skip-${++skipCalls}`,
    });
    expect(skipLimited.limitExceeded).toBe(true);
    expect(skipLimited.toInsert).toEqual([]);
    expect(skipLimited.toUpdate).toEqual([]);
    expect(skipCalls).toBe(7);

    // Duplicate-in-file updates targeting already-queued cards must NOT trip the limit,
    // while a new update/insert slot beyond maxGeneratedCards fails fast.
    const existing: Card[] = [
      {
        id: 'e-1',
        deckId: 'd1',
        cardType: 'basic',
        term: 'alpha',
        ipa: '',
        pos: '',
        meaningVi: 'cũ 1',
        collocations: '',
        synonyms: '',
        antonyms: '',
        tags: [],
        suspended: false,
        srs: createInitialSrsState(now - 10_000),
        createdAt: now - 10_000,
        updatedAt: now - 10_000,
      },
      {
        id: 'e-2',
        deckId: 'd1',
        cardType: 'basic',
        term: 'beta',
        ipa: '',
        pos: '',
        meaningVi: 'cũ 2',
        collocations: '',
        synonyms: '',
        antonyms: '',
        tags: [],
        suspended: false,
        srs: createInitialSrsState(now - 9_000),
        createdAt: now - 9_000,
        updatedAt: now - 9_000,
      },
    ];
    let updateCalls = 0;
    const updateWithinLimit = planImportCommit({
      rows: [
        ['alpha', 'mới 1'],
        ['beta', 'mới 2'],
        ['alpha', 'mới 1b'],
      ],
      mapping: ['term', 'meaningVi'],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'update',
      cardTypes: ['basic'],
      maxGeneratedCards: 2,
      now,
      idFactory: () => `upd-${++updateCalls}`,
    });
    expect(updateWithinLimit.limitExceeded).toBeUndefined();
    expect(updateWithinLimit.toUpdate).toHaveLength(2);
    expect(updateWithinLimit.toUpdate[0]?.meaningVi).toBe('mới 1b');
    expect(updateCalls).toBe(0);

    let updateExceededCalls = 0;
    const updateExceeded = planImportCommit({
      rows: [
        ['alpha', 'mới 1'],
        ['beta', 'mới 2'],
        ['gamma', 'vượt ngưỡng'],
      ],
      mapping: ['term', 'meaningVi'],
      existingCards: existing,
      deckId: 'd1',
      strategy: 'update',
      cardTypes: ['basic'],
      maxGeneratedCards: 2,
      now,
      idFactory: () => `upd-x-${++updateExceededCalls}`,
    });
    expect(updateExceeded.limitExceeded).toBe(true);
    expect(updateExceededCalls).toBe(0);
  });
});
