import * as XLSX from 'xlsx';
import { normalizeForCompare, splitTagsInput } from './text';
import { createInitialSrsState } from './srs';
import type {
  Card,
  CardContentInput,
  CardFieldKey,
  CardType,
  ColumnMapping,
  DuplicateStrategy,
  ImportPreviewResult,
  ImportPreviewRow,
  ImportRowStatus,
} from './types';
import {
  CARD_FIELD_META,
  CARD_TYPE_ORDER,
  MAX_CELL_LENGTH,
  MAX_COLUMNS_PER_SHEET,
  MAX_FILE_SIZE_BYTES,
  MAX_ROWS_PER_SHEET,
  MAX_TAGS_PER_CARD,
  MAX_TAG_LENGTH,
  PREVIEW_ROW_LIMIT,
} from './types';

export const SUPPORTED_EXTENSIONS: readonly string[] = ['.xlsx', '.xls', '.csv'];
export const MAX_SHEETS_PER_WORKBOOK = 50;
export const MAX_ZIP_ENTRIES = 1000;
export const MAX_XLSX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;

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
  limitExceeded?: boolean;
}

const FORMULA_START_RE = /^[=+\-@\t\r\n＝＋－＠−]/;
const LEADING_IGNORED_PREFIX_RE = /^[\s\u0000-\u001f\u200b-\u200f\ufeff]+/;
const TRIGGER_AFTER_PREFIX_RE = /^[=+\-@＝＋－＠−]/;

export function hasSupportedExtension(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function sanitizeSpreadsheetCell(value: string): string {
  if (!value) return '';
  if (FORMULA_START_RE.test(value)) {
    return `'${value}`;
  }
  const stripped = value.replace(LEADING_IGNORED_PREFIX_RE, '');
  if (stripped && TRIGGER_AFTER_PREFIX_RE.test(stripped)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Lightweight ZIP Central Directory pre-check for .xlsx files to reject obvious zip bombs
 * before handing bytes to SheetJS inflate.
 */
function validateXlsxZipBounds(bytes: Uint8Array): { ok: true } | { ok: false; error: string } {
  if (bytes.byteLength < 22) {
    return { ok: true }; // Let SheetJS return the standard corrupt-file error.
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sigStart = view.getUint32(0, true);
  if (sigStart !== 0x04034b50 && sigStart !== 0x06054b50) {
    return { ok: true }; // Non-ZIP payload; let SheetJS handle error message.
  }

  const minOffset = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= minOffset; i -= 1) {
    if (
      view.getUint32(i, true) === 0x06054b50 &&
      i + 22 + view.getUint16(i + 20, true) === bytes.byteLength
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    return { ok: false, error: 'Tệp .xlsx không hợp lệ hoặc bị hỏng cấu trúc ZIP.' };
  }

  const diskNumber = view.getUint16(eocdOffset + 4, true);
  const cdStartDisk = view.getUint16(eocdOffset + 6, true);
  const diskEntries = view.getUint16(eocdOffset + 8, true);
  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (
    diskNumber === 0xffff ||
    cdStartDisk === 0xffff ||
    diskEntries === 0xffff ||
    entryCount === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    return {
      ok: false,
      error: 'Tệp .xlsx sử dụng cấu trúc ZIP64 vượt quá giới hạn an toàn cho phép.',
    };
  }
  if (diskNumber !== 0 || cdStartDisk !== 0 || diskEntries !== entryCount) {
    return { ok: false, error: 'Tệp .xlsx dạng chia nhiều phần không được hỗ trợ.' };
  }
  if (entryCount > MAX_ZIP_ENTRIES) {
    return {
      ok: false,
      error: `Tệp .xlsx chứa quá nhiều mục nội bộ (${entryCount} > ${MAX_ZIP_ENTRIES}).`,
    };
  }
  if (cdOffset > eocdOffset || cdSize > eocdOffset - cdOffset) {
    return { ok: false, error: 'Cấu trúc thư mục tệp .xlsx không hợp lệ.' };
  }

  const cdEnd = cdOffset + cdSize;
  let cursor = cdOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < entryCount; i += 1) {
    if (cursor + 46 > cdEnd) {
      return { ok: false, error: 'Cấu trúc thư mục tệp .xlsx bị cắt cụt.' };
    }
    if (view.getUint32(cursor, true) !== 0x02014b50) {
      return { ok: false, error: 'Cấu trúc mục nội bộ tệp .xlsx không hợp lệ.' };
    }
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const entryDiskStart = view.getUint16(cursor + 34, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    if (
      uncompressedSize === 0xffffffff ||
      compressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      return {
        ok: false,
        error: 'Tệp .xlsx chứa mục giải nén quá lớn vượt giới hạn an toàn.',
      };
    }
    if (entryDiskStart !== 0) {
      return { ok: false, error: 'Tệp .xlsx dạng chia nhiều phần không được hỗ trợ.' };
    }
    const entryEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (entryEnd > cdEnd) {
      return { ok: false, error: 'Cấu trúc thư mục tệp .xlsx vượt phạm vi hợp lệ.' };
    }

    if (localHeaderOffset > cdOffset || cdOffset - localHeaderOffset < 30) {
      return { ok: false, error: 'Vị trí tiêu đề mục nội bộ tệp .xlsx không hợp lệ.' };
    }
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      return { ok: false, error: 'Tiêu đề mục nội bộ tệp .xlsx không hợp lệ.' };
    }
    const lfhGpFlag = view.getUint16(localHeaderOffset + 6, true);
    const lfhUncompressed = view.getUint32(localHeaderOffset + 22, true);
    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    if (lfhNameLen + lfhExtraLen > cdOffset - localHeaderOffset - 30) {
      return { ok: false, error: 'Độ dài tiêu đề mục nội bộ tệp .xlsx không hợp lệ.' };
    }
    const hasDataDescriptor = (lfhGpFlag & 0x08) !== 0;
    if (lfhUncompressed !== uncompressedSize && !(hasDataDescriptor && lfhUncompressed === 0)) {
      return {
        ok: false,
        error: 'Kích thước giải nén trong tiêu đề tệp .xlsx không khớp hoặc không hợp lệ.',
      };
    }

    totalUncompressed += Math.max(uncompressedSize, lfhUncompressed);
    if (totalUncompressed > MAX_XLSX_UNCOMPRESSED_BYTES) {
      return {
        ok: false,
        error: 'Dung lượng giải nén của tệp .xlsx vượt quá giới hạn an toàn 100 MB.',
      };
    }
    cursor = entryEnd;
  }

  return { ok: true };
}

export function sanitizeSheetName(name: string): string {
  const cleaned = name
    .normalize('NFC')
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'TechLex';
  return cleaned.slice(0, 31).trim() || 'TechLex';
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
  const lowerName = cleanName.toLowerCase();
  const isCsv = lowerName.endsWith('.csv');
  const isXlsx = lowerName.endsWith('.xlsx');

  if (isXlsx) {
    const zipCheck = validateXlsxZipBounds(bytes);
    if (!zipCheck.ok) return zipCheck;
  }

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
        sheetRows: MAX_ROWS_PER_SHEET + 1,
      });
    } else {
      workbook = XLSX.read(bytes, {
        type: 'array',
        cellFormula: false,
        cellHTML: false,
        cellStyles: false,
        raw: false,
        sheetRows: MAX_ROWS_PER_SHEET + 1,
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
  if (workbook.SheetNames.length > MAX_SHEETS_PER_WORKBOOK) {
    return {
      ok: false,
      error: `Tệp bảng tính có ${workbook.SheetNames.length} trang tính, vượt quá giới hạn ${MAX_SHEETS_PER_WORKBOOK} trang tính.`,
    };
  }

  const sheets = new Map<string, string[][]>();
  let defaultSheet = '';
  let truncatedCellCount = 0;

  for (const sheetName of workbook.SheetNames) {
    if (!Object.hasOwn(workbook.Sheets, sheetName)) {
      continue;
    }
    const ws = workbook.Sheets[sheetName];
    if (!ws || typeof ws !== 'object' || Array.isArray(ws)) continue;

    // Inspect declared range BEFORE sheet_to_json so sparse A1:XFD1 / A1:A50000 sheets cannot OOM/stall.
    // Check both !ref (bounded by sheetRows) and !fullref (original declared workbook range).
    const refsToCheck: string[] = [];
    if (typeof ws['!fullref'] === 'string' && ws['!fullref']) {
      refsToCheck.push(ws['!fullref']);
    }
    if (typeof ws['!ref'] === 'string' && ws['!ref']) {
      refsToCheck.push(ws['!ref']);
    }
    for (const ref of refsToCheck) {
      let range: XLSX.Range;
      try {
        range = XLSX.utils.decode_range(ref);
      } catch {
        return { ok: false, error: `Phạm vi ô của trang tính "${sheetName}" không hợp lệ.` };
      }
      const declaredRows = range.e.r - range.s.r + 1;
      const declaredCols = range.e.c - range.s.c + 1;
      if (declaredRows > MAX_ROWS_PER_SHEET) {
        return {
          ok: false,
          error: `Trang tính "${sheetName}" có phạm vi ${declaredRows.toLocaleString('vi-VN')} dòng, vượt quá giới hạn ${MAX_ROWS_PER_SHEET.toLocaleString('vi-VN')} dòng (bao gồm dòng tiêu đề nếu có).`,
        };
      }
      if (declaredCols > MAX_COLUMNS_PER_SHEET) {
        return {
          ok: false,
          error: `Trang tính "${sheetName}" có phạm vi ${declaredCols.toLocaleString('vi-VN')} cột, vượt quá giới hạn ${MAX_COLUMNS_PER_SHEET} cột.`,
        };
      }
    }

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
    field: 'synonyms',
    patterns: [/\bsynonym/, /\bdong\s+nghia\b/, /^syn$/],
  },
  {
    field: 'antonyms',
    patterns: [/\bantonym/, /\btrai\s+nghia\b/, /^ant$/],
  },
  {
    field: 'meaningVi',
    patterns: [
      /(?<!\bdong )(?<!\btrai )(?<!\bdinh )\bnghia(?!\s+(?:tieng\s+anh|en|eng|english)\b)(\s+tieng\s+viet|\s+vn|\s+vi)?\b/,
      /(?<!\b(?:english|en|eng) )\bmeaning(?!\s+(?:en|eng|english)\b)(\s+vi|\s+vn)?\b/,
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
    tags: incoming.tags !== undefined && incoming.tags.length > 0 ? incoming.tags : base.tags,
    updatedAt: now,
  };
}

const DEFAULT_IMPORT_CARD_TYPES: readonly CardType[] = ['basic'];

function getNestedCard(
  map: Map<string, Map<CardType, Card>>,
  norm: string,
  cardType: CardType,
): Card | undefined {
  return map.get(norm)?.get(cardType);
}

function setNestedCard(
  map: Map<string, Map<CardType, Card>>,
  norm: string,
  cardType: CardType,
  card: Card,
): void {
  let byType = map.get(norm);
  if (!byType) {
    byType = new Map<CardType, Card>();
    map.set(norm, byType);
  }
  byType.set(cardType, card);
}

export function planImportCommit(params: {
  rows: readonly string[][];
  mapping: ColumnMapping;
  existingCards: readonly Card[];
  deckId: string;
  strategy: DuplicateStrategy;
  now: number;
  idFactory: () => string;
  cardTypes?: readonly CardType[];
  maxGeneratedCards?: number;
}): PlannedImportCommit {
  const {
    rows,
    mapping,
    existingCards,
    deckId,
    strategy,
    now,
    idFactory,
    cardTypes = DEFAULT_IMPORT_CARD_TYPES,
    maxGeneratedCards,
  } = params;

  const selectedSet = new Set<CardType>(cardTypes);
  const selectedTypes = CARD_TYPE_ORDER.filter((type) => selectedSet.has(type));

  const existingByNormAndType = new Map<string, Map<CardType, Card>>();
  for (const card of existingCards) {
    const norm = normalizeForCompare(card.term);
    let byType = existingByNormAndType.get(norm);
    if (!byType) {
      byType = new Map<CardType, Card>();
      existingByNormAndType.set(norm, byType);
    }
    if (!byType.has(card.cardType)) {
      byType.set(card.cardType, card);
    }
  }

  const insertedByNormAndType = new Map<string, Map<CardType, Card>>();
  const updatedByNormAndType = new Map<string, Map<CardType, Card>>();
  const toInsert: Card[] = [];
  const toInsertIndexById = new Map<string, number>();
  let updatedCount = 0;
  let skippedCount = 0;
  let invalidCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const partial = rowToCardInput(rows[i] ?? [], mapping);
    if (!partial.term || !partial.meaningVi) {
      invalidCount += 1;
      continue;
    }
    if (selectedTypes.length === 0) {
      continue;
    }
    const incoming: CardContentInput = {
      term: partial.term,
      meaningVi: partial.meaningVi,
      ...(partial.ipa !== undefined ? { ipa: partial.ipa } : {}),
      ...(partial.pos !== undefined ? { pos: partial.pos } : {}),
      ...(partial.collocations !== undefined ? { collocations: partial.collocations } : {}),
      ...(partial.synonyms !== undefined ? { synonyms: partial.synonyms } : {}),
      ...(partial.antonyms !== undefined ? { antonyms: partial.antonyms } : {}),
      ...(partial.tags !== undefined ? { tags: partial.tags } : {}),
    };

    const norm = normalizeForCompare(incoming.term);

    for (let typeIdx = 0; typeIdx < selectedTypes.length; typeIdx += 1) {
      const cardType = selectedTypes[typeIdx]!;
      const existing = getNestedCard(existingByNormAndType, norm, cardType);
      const staged = getNestedCard(insertedByNormAndType, norm, cardType);

      if (existing) {
        if (strategy === 'skip') {
          skippedCount += 1;
          continue;
        }
        if (strategy === 'update') {
          const prevUpdated = getNestedCard(updatedByNormAndType, norm, cardType);
          if (!prevUpdated) {
            if (
              maxGeneratedCards !== undefined &&
              toInsert.length + updatedCount >= maxGeneratedCards
            ) {
              return {
                toInsert: [],
                toUpdate: [],
                skippedCount,
                invalidCount,
                limitExceeded: true,
              };
            }
            updatedCount += 1;
          }
          const base = prevUpdated ?? existing;
          const merged = mergeCardContent(base, incoming, now);
          setNestedCard(updatedByNormAndType, norm, cardType, merged);
          continue;
        }
        // strategy === 'keep' falls through to insert a new card
      } else if (staged) {
        if (strategy === 'skip') {
          skippedCount += 1;
          continue;
        }
        if (strategy === 'update') {
          const merged = mergeCardContent(staged, incoming, Math.max(now, staged.createdAt));
          setNestedCard(insertedByNormAndType, norm, cardType, merged);
          const idx = toInsertIndexById.get(staged.id);
          if (idx !== undefined) toInsert[idx] = merged;
          continue;
        }
        // strategy === 'keep' falls through to insert a new card
      }

      if (
        maxGeneratedCards !== undefined &&
        toInsert.length + updatedCount >= maxGeneratedCards
      ) {
        return {
          toInsert: [],
          toUpdate: [],
          skippedCount,
          invalidCount,
          limitExceeded: true,
        };
      }

      const ts = now + i * selectedTypes.length + typeIdx;
      const newCard: Card = {
        id: idFactory(),
        deckId,
        cardType,
        term: incoming.term,
        ipa: incoming.ipa ?? '',
        pos: incoming.pos ?? '',
        meaningVi: incoming.meaningVi,
        collocations: incoming.collocations ?? '',
        synonyms: incoming.synonyms ?? '',
        antonyms: incoming.antonyms ?? '',
        tags: incoming.tags ?? [],
        suspended: false,
        srs: createInitialSrsState(ts),
        createdAt: ts,
        updatedAt: ts,
      };
      const insertIdx = toInsert.length;
      toInsert.push(newCard);
      if (strategy === 'update') {
        toInsertIndexById.set(newCard.id, insertIdx);
      }
      if (!existing && strategy !== 'keep') {
        setNestedCard(insertedByNormAndType, norm, cardType, newCard);
      }
    }
  }

  const toUpdate: Card[] = [];
  for (const byType of updatedByNormAndType.values()) {
    for (const card of byType.values()) {
      toUpdate.push(card);
    }
  }

  return {
    toInsert,
    toUpdate,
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
    { wch: 30 }, // collocations
    { wch: 26 }, // synonyms
    { wch: 24 }, // antonyms
    { wch: 24 }, // tags
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(deckName));
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}
