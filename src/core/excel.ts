import * as XLSX from 'xlsx';
import { normalizeForCompare, splitTagsInput } from './cloze';
import { createInitialSrsState } from './srs';
import type {
  Card,
  CardContentInput,
  CardFieldKey,
  ColumnMapping,
  DuplicateStrategy,
  ImportPreviewResult,
  ImportPreviewRow,
  ImportRowStatus,
} from './types';
import {
  CARD_FIELD_META,
  MAX_CELL_LENGTH,
  MAX_COLUMNS_PER_SHEET,
  MAX_FILE_SIZE_BYTES,
  MAX_ROWS_PER_SHEET,
  MAX_TAGS_PER_CARD,
  MAX_TAG_LENGTH,
  PREVIEW_ROW_LIMIT,
} from './types';

export const SUPPORTED_EXTENSIONS: readonly string[] = ['.xlsx', '.xls', '.csv'];

export interface ParsedWorkbook {
  fileName: string;
  sheetNames: string[];
  defaultSheet: string;
  sheets: Map<string, string[][]>;
  truncatedCellCount: number;
}

export interface SheetTable {
  headers: string[];
  rawHeaders: string[];
  rows: string[][];
}

export interface PlannedImportCommit {
  toInsert: Card[];
  toUpdate: Card[];
  skippedCount: number;
  invalidCount: number;
}

const FORMULA_START_RE = /^[=+\-@\t\r]/;
const LEADING_WS_FORMULA_RE = /^\s+[=+\-@]/;

export function hasSupportedExtension(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function sanitizeSpreadsheetCell(value: string): string {
  if (!value) return '';
  if (FORMULA_START_RE.test(value) || LEADING_WS_FORMULA_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function sanitizeSheetName(name: string): string {
  const cleaned = name
    .normalize('NFC')
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'AeroMech';
  return cleaned.slice(0, 31).trim() || 'AeroMech';
}

function cellToString(cell: unknown): { text: string; truncated: boolean } {
  if (cell === null || cell === undefined) {
    return { text: '', truncated: false };
  }
  const str = String(cell).normalize('NFC').replace(/\r\n/g, '\n').trim();
  if (str.length > MAX_CELL_LENGTH) {
    return { text: str.slice(0, MAX_CELL_LENGTH), truncated: true };
  }
  return { text: str, truncated: false };
}

export function parseSpreadsheetBytes(
  bytes: Uint8Array,
  fileName: string,
): { ok: true; value: ParsedWorkbook } | { ok: false; error: string } {
  const cleanName = fileName.trim();
  if (!hasSupportedExtension(cleanName)) {
    return {
      ok: false,
      error: 'Định dạng tệp chưa được hỗ trợ. Vui lòng chọn tệp .xlsx, .xls hoặc .csv.',
    };
  }
  if (bytes.byteLength === 0) {
    return { ok: false, error: 'Tệp tải lên đang trống.' };
  }
  if (bytes.byteLength > MAX_FILE_SIZE_BYTES) {
    return { ok: false, error: 'Tệp vượt quá dung lượng tối đa 10 MB.' };
  }

  let workbook: XLSX.WorkBook;
  const isCsv = cleanName.toLowerCase().endsWith('.csv');

  try {
    if (isCsv) {
      let text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      if (text.startsWith('\uFEFF')) {
        text = text.slice(1);
      }
      if (text.trim().length === 0) {
        return { ok: false, error: 'Tệp CSV không chứa dữ liệu.' };
      }
      workbook = XLSX.read(text, {
        type: 'string',
        cellFormula: false,
        cellHTML: false,
        cellStyles: false,
        raw: false,
      });
    } else {
      workbook = XLSX.read(bytes, {
        type: 'array',
        cellFormula: false,
        cellHTML: false,
        cellStyles: false,
        raw: false,
      });
    }
  } catch {
    return {
      ok: false,
      error: 'Không thể đọc tệp bảng tính. Tệp có thể bị hỏng hoặc không đúng định dạng.',
    };
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    return { ok: false, error: 'Tệp bảng tính không có trang tính (sheet) nào.' };
  }

  const sheets = new Map<string, string[][]>();
  let defaultSheet = '';
  let truncatedCellCount = 0;

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;

    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: false,
    });

    if (rawMatrix.length > MAX_ROWS_PER_SHEET) {
      return {
        ok: false,
        error: `Trang tính "${sheetName}" có ${rawMatrix.length.toLocaleString('vi-VN')} dòng, vượt quá giới hạn ${MAX_ROWS_PER_SHEET.toLocaleString('vi-VN')} dòng.`,
      };
    }

    let maxCols = 0;
    for (const row of rawMatrix) {
      if (Array.isArray(row) && row.length > maxCols) {
        maxCols = row.length;
      }
    }
    if (maxCols > MAX_COLUMNS_PER_SHEET) {
      return {
        ok: false,
        error: `Trang tính "${sheetName}" có ${maxCols} cột, vượt quá giới hạn ${MAX_COLUMNS_PER_SHEET} cột.`,
      };
    }

    const normalizedRows: string[][] = [];
    for (const row of rawMatrix) {
      if (!Array.isArray(row)) continue;
      const outRow: string[] = [];
      let hasAnyValue = false;
      for (let col = 0; col < maxCols; col += 1) {
        const { text, truncated } = cellToString(row[col]);
        if (truncated) truncatedCellCount += 1;
        if (text.length > 0) hasAnyValue = true;
        outRow.push(text);
      }
      if (hasAnyValue) {
        normalizedRows.push(outRow);
      }
    }

    sheets.set(sheetName, normalizedRows);
    if (!defaultSheet && normalizedRows.length > 0) {
      defaultSheet = sheetName;
    }
  }

  if (!defaultSheet) {
    return { ok: false, error: 'Tệp bảng tính không có dữ liệu từ vựng nào.' };
  }

  return {
    ok: true,
    value: {
      fileName: cleanName,
      sheetNames: [...sheets.keys()],
      defaultSheet,
      sheets,
      truncatedCellCount,
    },
  };
}

export function extractSheetTable(matrix: readonly string[][], hasHeader: boolean): SheetTable {
  if (matrix.length === 0) {
    return { headers: [], rawHeaders: [], rows: [] };
  }

  let maxCols = 0;
  for (const row of matrix) {
    if (row.length > maxCols) maxCols = row.length;
  }
  if (maxCols === 0) {
    return { headers: [], rawHeaders: [], rows: [] };
  }

  const padRow = (row: readonly string[]): string[] => {
    const padded = new Array<string>(maxCols);
    for (let i = 0; i < maxCols; i += 1) {
      padded[i] = row[i] ?? '';
    }
    return padded;
  };

  if (!hasHeader) {
    const headers = Array.from({ length: maxCols }, (_, i) => `Cột ${i + 1}`);
    const rawHeaders = new Array<string>(maxCols).fill('');
    return {
      headers,
      rawHeaders,
      rows: matrix.map(padRow),
    };
  }

  const headerRow = padRow(matrix[0] ?? []);
  const seen = new Map<string, number>();
  const headers: string[] = [];

  for (let i = 0; i < maxCols; i += 1) {
    const base = headerRow[i]?.trim() || `Cột ${i + 1}`;
    const key = normalizeHeader(base) || `col-${i + 1}`;
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    headers.push(count === 0 ? base : `${base} (${count + 1})`);
  }

  return {
    headers,
    rawHeaders: headerRow,
    rows: matrix.slice(1).map(padRow),
  };
}

export function normalizeHeader(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const HEADER_RULES: ReadonlyArray<{ field: CardFieldKey; patterns: ReadonlyArray<RegExp> }> = [
  {
    field: 'definitionEn',
    patterns: [
      /\benglish\s+def/,
      /\bdef\s*(en|eng)\b/,
      /\bdinh\s*nghia\s*(tieng\s*)?(anh|en)/,
      /^definition$/,
      /^dinh\s*nghia$/,
      /\benglish\s+meaning\b/,
    ],
  },
  {
    field: 'meaningVi',
    patterns: [
      /\bnghia(\s+tieng\s+viet|\s+vn|\s+vi)?\b/,
      /\bmeaning(\s+vi|\s+vn)?\b/,
      /\btranslation\b/,
      /\bvietnamese\b/,
      /\btieng\s+viet\b/,
      /\bdich\b/,
      /\bgloss\b/,
    ],
  },
  {
    field: 'term',
    patterns: [
      /^term$/,
      /^word$/,
      /^vocab/,
      /^phrase$/,
      /^idiom$/,
      /^headword$/,
      /^expression$/,
      /^thuat\s+ngu$/,
      /\bthuat\s+ngu\b/,
      /^tu(\s+vung)?$/,
      /^cum\s+tu$/,
      /^tu\s+moi$/,
      /^front$/,
      /^tu\s*\/\s*cum/,
      /\btu\s+vung\b/,
      /\bvocabulary\b/,
    ],
  },
  {
    field: 'ipa',
    patterns: [
      /\bipa\b/,
      /\bphien\s*am\b/,
      /\bpronunciation\b/,
      /\bphonetic/,
      /\bcach\s+doc\b/,
    ],
  },
  {
    field: 'pos',
    patterns: [
      /^pos$/,
      /\bpart\s+of\s+speech\b/,
      /\bloai\s+tu\b/,
      /\btu\s+loai\b/,
      /\bphan\s+loai\b/,
      /\bword\s+class\b/,
      /\btype\b/,
    ],
  },
  {
    field: 'formula',
    patterns: [
      /\bformula\b/,
      /\bequation\b/,
      /\blatex\b/,
      /\bcong\s*thuc\b/,
      /\bphuong\s*trinh\b/,
      /\bbieu\s*thuc\b/,
      /^eq(n)?$/,
    ],
  },
  {
    field: 'example',
    patterns: [
      /\bexample/,
      /\bvi\s+du\b/,
      /\bcau\s+vi\s+du\b/,
      /\bsentence\b/,
      /\bcontext\b/,
      /\busage\b/,
    ],
  },
  {
    field: 'collocations',
    patterns: [
      /\bcolloc/,
      /\bcum\s+tu\s+di\s+kem\b/,
      /\bthuat\s+ngu\s+lien\s+quan\b/,
      /\brelated\s+terms?\b/,
      /\bket\s+hop\s+tu\b/,
    ],
  },
  {
    field: 'synonyms',
    patterns: [/\bsynonym/, /\bdong\s+nghia\b/, /^syn$/],
  },
  {
    field: 'antonyms',
    patterns: [/\bantonym/, /\btrai\s+nghia\b/, /^ant$/],
  },
  {
    field: 'notes',
    patterns: [
      /\bnotes?\b/,
      /\bghi\s+chu\b/,
      /\bdon\s+vi\b/,
      /\btham\s+chieu\b/,
      /\breference\b/,
      /\bsi\s+units?\b/,
      /\bunits?\b/,
      /\btips?\b/,
      /\bregister\b/,
      /\bluu\s+y\b/,
    ],
  },
  {
    field: 'tags',
    patterns: [
      /\btags?\b/,
      /\bhoc\s+phan\b/,
      /\bcourse\b/,
      /\bmodule\b/,
      /\bchu\s+de\b/,
      /\btopic/,
      /\bsource\b/,
      /\bnguon\b/,
      /\bnhom\b/,
      /\bcategory\b/,
    ],
  },
];

export function autoMapColumns(headers: readonly string[]): ColumnMapping {
  const assigned = new Set<CardFieldKey>();
  const mapping: ColumnMapping = new Array<CardFieldKey | null>(headers.length).fill(null);

  for (let i = 0; i < headers.length; i += 1) {
    const norm = normalizeHeader(headers[i] ?? '');
    if (!norm) continue;
    for (const rule of HEADER_RULES) {
      if (assigned.has(rule.field)) continue;
      if (rule.patterns.some((pattern) => pattern.test(norm))) {
        mapping[i] = rule.field;
        assigned.add(rule.field);
        break;
      }
    }
  }

  return mapping;
}

function rowToCardInput(row: readonly string[], mapping: ColumnMapping): Partial<CardContentInput> {
  const data: Partial<CardContentInput> = {};
  for (let col = 0; col < mapping.length; col += 1) {
    const field = mapping[col];
    if (!field) continue;
    const raw = (row[col] ?? '').normalize('NFC').trim().slice(0, MAX_CELL_LENGTH);
    if (!raw) continue;
    if (field === 'tags') {
      const tags = splitTagsInput(raw)
        .map((t) => t.slice(0, MAX_TAG_LENGTH))
        .slice(0, MAX_TAGS_PER_CARD);
      if (tags.length > 0) data.tags = tags;
    } else {
      data[field] = raw;
    }
  }
  return data;
}

export function buildImportPreview(
  rows: readonly string[][],
  mapping: ColumnMapping,
  existingCards: readonly Card[],
  hasHeader: boolean = true,
): ImportPreviewResult {
  const hasTerm = mapping.includes('term');
  const hasMeaning = mapping.includes('meaningVi');
  const missingRequiredFields: Array<'term' | 'meaningVi'> = [];
  if (!hasTerm) missingRequiredFields.push('term');
  if (!hasMeaning) missingRequiredFields.push('meaningVi');

  const existingTerms = new Set<string>();
  for (const card of existingCards) {
    existingTerms.add(normalizeForCompare(card.term));
  }

  const seenInFile = new Set<string>();
  let valid = 0;
  let invalid = 0;
  let duplicateExisting = 0;
  let duplicateInFile = 0;
  const sampleRows: ImportPreviewRow[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    const data = rowToCardInput(row, mapping);
    const term = data.term ?? '';
    const meaningVi = data.meaningVi ?? '';
    const rowNumber = hasHeader ? i + 2 : i + 1;

    let status: ImportRowStatus;
    let reason: string | undefined;

    if (!hasTerm || !hasMeaning) {
      status = 'invalid';
      reason = 'Chưa ánh xạ đủ cột bắt buộc (Từ vựng và Nghĩa tiếng Việt).';
      invalid += 1;
    } else if (!term && !meaningVi) {
      status = 'invalid';
      reason = 'Thiếu cả từ vựng và nghĩa tiếng Việt.';
      invalid += 1;
    } else if (!term) {
      status = 'invalid';
      reason = 'Thiếu từ vựng.';
      invalid += 1;
    } else if (!meaningVi) {
      status = 'invalid';
      reason = 'Thiếu nghĩa tiếng Việt.';
      invalid += 1;
    } else {
      const norm = normalizeForCompare(term);
      if (existingTerms.has(norm)) {
        status = 'duplicate-existing';
        reason = 'Trùng với từ đã có trong bộ thẻ đích.';
        duplicateExisting += 1;
      } else if (seenInFile.has(norm)) {
        status = 'duplicate-in-file';
        reason = 'Trùng với dòng trước đó trong tệp tải lên.';
        duplicateInFile += 1;
      } else {
        status = 'valid';
        valid += 1;
      }
      seenInFile.add(norm);
    }

    if (sampleRows.length < PREVIEW_ROW_LIMIT) {
      sampleRows.push({
        rowNumber,
        status,
        ...(reason ? { reason } : {}),
        rawValues: [...row],
        data,
      });
    }
  }

  return {
    counts: {
      total: rows.length,
      valid,
      invalid,
      duplicateExisting,
      duplicateInFile,
    },
    sampleRows,
    hasRequiredMapping: missingRequiredFields.length === 0,
    missingRequiredFields,
  };
}

function mergeCardContent(base: Card, incoming: CardContentInput, now: number): Card {
  return {
    ...base,
    term: incoming.term,
    meaningVi: incoming.meaningVi,
    ipa: incoming.ipa !== undefined && incoming.ipa.length > 0 ? incoming.ipa : base.ipa,
    pos: incoming.pos !== undefined && incoming.pos.length > 0 ? incoming.pos : base.pos,
    definitionEn:
      incoming.definitionEn !== undefined && incoming.definitionEn.length > 0
        ? incoming.definitionEn
        : base.definitionEn,
    formula:
      incoming.formula !== undefined && incoming.formula.length > 0
        ? incoming.formula
        : base.formula,
    example:
      incoming.example !== undefined && incoming.example.length > 0
        ? incoming.example
        : base.example,
    collocations:
      incoming.collocations !== undefined && incoming.collocations.length > 0
        ? incoming.collocations
        : base.collocations,
    synonyms:
      incoming.synonyms !== undefined && incoming.synonyms.length > 0
        ? incoming.synonyms
        : base.synonyms,
    antonyms:
      incoming.antonyms !== undefined && incoming.antonyms.length > 0
        ? incoming.antonyms
        : base.antonyms,
    notes:
      incoming.notes !== undefined && incoming.notes.length > 0 ? incoming.notes : base.notes,
    tags: incoming.tags !== undefined && incoming.tags.length > 0 ? incoming.tags : base.tags,
    updatedAt: now,
  };
}

export function planImportCommit(params: {
  rows: readonly string[][];
  mapping: ColumnMapping;
  existingCards: readonly Card[];
  deckId: string;
  strategy: DuplicateStrategy;
  now: number;
  idFactory: () => string;
}): PlannedImportCommit {
  const { rows, mapping, existingCards, deckId, strategy, now, idFactory } = params;
  const existingByNorm = new Map<string, Card>();
  for (const card of existingCards) {
    existingByNorm.set(normalizeForCompare(card.term), card);
  }

  const insertedByNorm = new Map<string, Card>();
  const updatedByNorm = new Map<string, Card>();
  const toInsert: Card[] = [];
  let skippedCount = 0;
  let invalidCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const partial = rowToCardInput(rows[i] ?? [], mapping);
    if (!partial.term || !partial.meaningVi) {
      invalidCount += 1;
      continue;
    }
    const incoming: CardContentInput = {
      term: partial.term,
      meaningVi: partial.meaningVi,
      ...(partial.ipa !== undefined ? { ipa: partial.ipa } : {}),
      ...(partial.pos !== undefined ? { pos: partial.pos } : {}),
      ...(partial.definitionEn !== undefined ? { definitionEn: partial.definitionEn } : {}),
      ...(partial.formula !== undefined ? { formula: partial.formula } : {}),
      ...(partial.example !== undefined ? { example: partial.example } : {}),
      ...(partial.collocations !== undefined ? { collocations: partial.collocations } : {}),
      ...(partial.synonyms !== undefined ? { synonyms: partial.synonyms } : {}),
      ...(partial.antonyms !== undefined ? { antonyms: partial.antonyms } : {}),
      ...(partial.notes !== undefined ? { notes: partial.notes } : {}),
      ...(partial.tags !== undefined ? { tags: partial.tags } : {}),
    };

    const norm = normalizeForCompare(incoming.term);
    const existing = existingByNorm.get(norm);
    const staged = insertedByNorm.get(norm);

    if (existing) {
      if (strategy === 'skip') {
        skippedCount += 1;
        continue;
      }
      if (strategy === 'update') {
        const base = updatedByNorm.get(norm) ?? existing;
        const merged = mergeCardContent(base, incoming, now);
        updatedByNorm.set(norm, merged);
        continue;
      }
      // strategy === 'keep' falls through to insert a new card
    } else if (staged) {
      if (strategy === 'skip') {
        skippedCount += 1;
        continue;
      }
      if (strategy === 'update') {
        const merged = mergeCardContent(staged, incoming, now);
        insertedByNorm.set(norm, merged);
        const idx = toInsert.findIndex((c) => c.id === staged.id);
        if (idx >= 0) toInsert[idx] = merged;
        continue;
      }
      // strategy === 'keep' falls through to insert a new card
    }

    const ts = now + i;
    const newCard: Card = {
      id: idFactory(),
      deckId,
      term: incoming.term,
      ipa: incoming.ipa ?? '',
      pos: incoming.pos ?? '',
      meaningVi: incoming.meaningVi,
      definitionEn: incoming.definitionEn ?? '',
      formula: incoming.formula ?? '',
      example: incoming.example ?? '',
      collocations: incoming.collocations ?? '',
      synonyms: incoming.synonyms ?? '',
      antonyms: incoming.antonyms ?? '',
      notes: incoming.notes ?? '',
      tags: incoming.tags ?? [],
      suspended: false,
      srs: createInitialSrsState(ts),
      createdAt: ts,
      updatedAt: ts,
    };
    toInsert.push(newCard);
    if (!existing) {
      insertedByNorm.set(norm, newCard);
    }
  }

  return {
    toInsert,
    toUpdate: [...updatedByNorm.values()],
    skippedCount,
    invalidCount,
  };
}

export function exportDeckToXlsxBytes(deckName: string, cards: readonly Card[]): Uint8Array {
  const headers = CARD_FIELD_META.map((field) => field.exportHeader);
  const aoa: string[][] = [headers];

  for (const card of cards) {
    const row = CARD_FIELD_META.map((field) => {
      if (field.key === 'tags') {
        return sanitizeSpreadsheetCell(card.tags.join('; '));
      }
      return sanitizeSpreadsheetCell(card[field.key]);
    });
    aoa.push(row);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 24 }, // term
    { wch: 22 }, // ipa
    { wch: 12 }, // pos
    { wch: 30 }, // meaningVi
    { wch: 42 }, // definitionEn
    { wch: 34 }, // formula
    { wch: 46 }, // example
    { wch: 30 }, // collocations
    { wch: 26 }, // synonyms
    { wch: 24 }, // antonyms
    { wch: 38 }, // notes
    { wch: 24 }, // tags
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(deckName));
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}
