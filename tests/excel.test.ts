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
import { isRenderableFormula } from '@/core/math';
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

  it('XLS-02: prioritizes definitionEn over meaningVi for EN/VI headers including NFD & đ', () => {
    const headers = [
      'Từ vựng'.normalize('NFD'),
      'Định nghĩa tiếng Anh'.normalize('NFD'),
      'Nghĩa tiếng Việt'.normalize('NFD'),
      'Phiên âm',
    ];
    const mapping = autoMapColumns(headers);
    expect(mapping).toEqual(['term', 'definitionEn', 'meaningVi', 'ipa']);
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
        definitionEn: 'Old definition',
        formula: '',
        example: '',
        collocations: '',
        synonyms: '',
        antonyms: '',
        notes: 'Giữ lại ghi chú',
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
    expect(updatePlan.toUpdate[0]?.notes).toBe('Giữ lại ghi chú');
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

  it('XLS-06: neutralizes formula injection on export and round-trips 12/12 fields', () => {
    expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe("'=CMD|\"/C calc\"!A0");
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('  =1+1')).toBe("'  =1+1");
    expect(sanitizeSheetName('A/B:C*D?E[F]G_12345678901234567890')).toHaveLength(31);

    const now = Date.now();
    const card: Card = {
      id: 'c1',
      deckId: 'd1',
      cardType: 'basic',
      term: 'salient',
      ipa: '/ˈseɪ.li.ənt/',
      pos: 'adj.',
      meaningVi: 'nổi bật',
      definitionEn: 'Most noticeable or important.',
      formula: '$L = \\frac{1}{2}\\rho v^2 S C_L$',
      example: 'The {{salient}} point stood out.',
      collocations: 'salient point',
      synonyms: 'notable',
      antonyms: 'trivial',
      notes: '=HYPERLINK("https://evil.example")',
      tags: ['C2', 'Essay'],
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
    expect(mapping.filter(Boolean)).toHaveLength(12);
    expect(table.rows[0]?.[10]).toBe('\'=HYPERLINK("https://evil.example")');
  });

  it('XLS-07: parses public/mau-tu-vung-co-khi-hang-khong.xlsx cleanly (2 sheets, 25 valid entries, auto-maps formula)', () => {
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
      expect(mapping).toContain('formula');
      expect(mapping.filter(Boolean)).toHaveLength(12);
      const preview = buildImportPreview(table.rows, mapping, [], true);
      expect(preview.hasRequiredMapping).toBe(true);
      expect(preview.counts.invalid).toBe(0);
      totalValid += preview.counts.valid;
    }
    expect(totalValid).toBe(25);
  });

  it('XLS-08: auto-maps formula aliases (formula, equation, latex, cong thuc, phuong trinh, bieu thuc)', () => {
    for (const alias of ['formula', 'Equation', 'LaTeX', 'Công thức', 'Phương trình', 'Biểu thức']) {
      const mapped = autoMapColumns(['Term', 'Meaning', alias]);
      expect(mapped).toEqual(['term', 'meaningVi', 'formula']);
    }
  });

  it('XLS-09: parses public/mau-nhap-the-huong-dan.xlsx self-guided template cleanly', () => {
    const templatePath = path.resolve(process.cwd(), 'public', 'mau-nhap-the-huong-dan.xlsx');
    const buf = readFileSync(templatePath);
    const parsed = parseSpreadsheetBytes(new Uint8Array(buf), 'mau-nhap-the-huong-dan.xlsx');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.sheetNames).toEqual(['Hướng dẫn', 'Nhập thẻ tại đây']);
    const matrix = parsed.value.sheets.get('Nhập thẻ tại đây') ?? [];
    const table = extractSheetTable(matrix, true);
    const mapping = autoMapColumns(table.rawHeaders);
    expect(mapping.filter(Boolean)).toHaveLength(12);
    expect(mapping).toContain('formula');

    const preview = buildImportPreview(table.rows, mapping, [], true);
    expect(preview.hasRequiredMapping).toBe(true);
    expect(preview.counts.valid).toBe(3);
    expect(preview.counts.invalid).toBe(0);
    for (const row of preview.sampleRows) {
      expect(row.data.formula).toBeTruthy();
      expect(isRenderableFormula(row.data.formula ?? '')).toBe(true);
    }
  });
});
