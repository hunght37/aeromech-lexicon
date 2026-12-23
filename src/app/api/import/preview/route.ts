import { NextResponse } from 'next/server';
import {
  autoMapColumns,
  buildImportPreview,
  extractSheetTable,
  parseSpreadsheetBytes,
} from '@/core/excel';
import type { Card, ColumnMapping, ImportPreviewResponse } from '@/core/types';
import { MAX_COLUMNS_PER_SHEET } from '@/core/types';
import { parseJsonSafe, validateColumnMapping, validateId } from '@/core/validation';
import {
  apiError,
  assertSameOrigin,
  readMultipartFormWithLimit,
  toErrorResponse,
} from '@/server/http';
import { getActiveRepository, getCurrentUserSummary, isSupabaseMode } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  if (isSupabaseMode()) {
    const user = await getCurrentUserSummary();
    if (!user) {
      return apiError(401, 'Vui lòng đăng nhập để tiếp tục.');
    }
  }

  const upload = await readMultipartFormWithLimit(request);
  if (!upload.ok) return upload.response;

  const parsed = parseSpreadsheetBytes(upload.fileBytes, upload.file.name);
  if (!parsed.ok) return apiError(400, parsed.error);

  const requestedSheetRaw = upload.formData.get('sheetName');
  const requestedSheet =
    typeof requestedSheetRaw === 'string' && requestedSheetRaw.trim().length > 0
      ? requestedSheetRaw
      : parsed.value.defaultSheet;

  const selectedSheet = parsed.value.sheets.has(requestedSheet)
    ? requestedSheet
    : parsed.value.defaultSheet;

  const matrix = parsed.value.sheets.get(selectedSheet) ?? [];
  const hasHeaderRaw = upload.formData.get('hasHeader');
  const hasHeader = hasHeaderRaw === 'false' || hasHeaderRaw === '0' ? false : true;

  const table = extractSheetTable(matrix, hasHeader);

  let mapping: ColumnMapping;
  const mappingRaw = upload.formData.get('mapping');
  if (typeof mappingRaw === 'string' && mappingRaw.trim().length > 0) {
    const parsedJson = parseJsonSafe(mappingRaw);
    if (!parsedJson.ok) return apiError(400, parsedJson.error);
    const validatedMapping = validateColumnMapping(
      parsedJson.value,
      Math.max(table.headers.length, MAX_COLUMNS_PER_SHEET),
    );
    if (!validatedMapping.ok) return apiError(400, validatedMapping.error);
    mapping = validatedMapping.value.slice(0, table.headers.length);
    while (mapping.length < table.headers.length) mapping.push(null);
  } else {
    mapping = autoMapColumns(hasHeader ? table.rawHeaders : table.headers);
  }

  let existingCards: Card[] = [];
  const deckIdRaw = upload.formData.get('deckId');
  if (typeof deckIdRaw === 'string' && deckIdRaw.trim().length > 0 && deckIdRaw !== '__new__') {
    const idRes = validateId(deckIdRaw, 'Mã bộ thẻ');
    if (!idRes.ok) return apiError(400, idRes.error);
    try {
      const repo = await getActiveRepository();
      existingCards = await repo.listCardsByDeck(idRes.value);
    } catch (err) {
      return toErrorResponse(err, 'Không thể đối chiếu dữ liệu với bộ thẻ hiện tại.');
    }
  }

  const preview = buildImportPreview(table.rows, mapping, existingCards, hasHeader);
  const payload: ImportPreviewResponse = {
    fileName: parsed.value.fileName,
    sheetNames: parsed.value.sheetNames,
    selectedSheet,
    hasHeader,
    headers: table.headers,
    rawHeaders: table.rawHeaders,
    mapping,
    truncatedCellCount: parsed.value.truncatedCellCount,
    preview,
  };

  return NextResponse.json(payload);
}
