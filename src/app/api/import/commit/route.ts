import { NextResponse } from 'next/server';
import type { DuplicateStrategy } from '@/core/types';
import { MAX_COLUMNS_PER_SHEET } from '@/core/types';
import {
  MAX_DECK_NAME_LENGTH,
  parseJsonSafe,
  validateColumnMapping,
  validateId,
} from '@/core/validation';
import { apiError, assertSameOrigin, readMultipartFormWithLimit } from '@/server/http';
import { getRepository, RepositoryError } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_STRATEGIES: ReadonlySet<string> = new Set(['skip', 'update', 'keep']);

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const upload = await readMultipartFormWithLimit(request);
  if (!upload.ok) return upload.response;

  const sheetNameRaw = upload.formData.get('sheetName');
  if (
    typeof sheetNameRaw !== 'string' ||
    sheetNameRaw.trim().length === 0 ||
    sheetNameRaw.length > 200
  ) {
    return apiError(400, 'Tên trang tính (sheetName) không hợp lệ.');
  }

  const hasHeaderRaw = upload.formData.get('hasHeader');
  const hasHeader = hasHeaderRaw === 'false' || hasHeaderRaw === '0' ? false : true;

  const mappingRaw = upload.formData.get('mapping');
  if (typeof mappingRaw !== 'string' || mappingRaw.trim().length === 0) {
    return apiError(400, 'Thiếu cấu hình ánh xạ cột.');
  }
  const mappingParsed = parseJsonSafe(mappingRaw);
  if (!mappingParsed.ok) return apiError(400, mappingParsed.error);
  const mappingRes = validateColumnMapping(mappingParsed.value, MAX_COLUMNS_PER_SHEET);
  if (!mappingRes.ok) return apiError(400, mappingRes.error);

  const strategyRaw = upload.formData.get('strategy');
  if (typeof strategyRaw !== 'string' || !VALID_STRATEGIES.has(strategyRaw)) {
    return apiError(400, 'Chiến lược xử lý trùng lặp không hợp lệ.');
  }
  const strategy = strategyRaw as DuplicateStrategy;

  const deckIdRaw = upload.formData.get('deckId');
  const newDeckNameRaw = upload.formData.get('newDeckName');
  const newDeckName =
    typeof newDeckNameRaw === 'string'
      ? newDeckNameRaw.normalize('NFC').trim().slice(0, MAX_DECK_NAME_LENGTH)
      : '';

  let deckId: string | undefined;
  if (!newDeckName) {
    if (deckIdRaw === '__new__') {
      return apiError(400, 'Vui lòng nhập tên bộ thẻ mới.');
    }
    const idRes = validateId(deckIdRaw, 'Mã bộ thẻ đích');
    if (!idRes.ok) {
      return apiError(400, 'Vui lòng chọn bộ thẻ đích hoặc nhập tên bộ thẻ mới.');
    }
    deckId = idRes.value;
  }

  try {
    const result = getRepository().commitImport({
      fileBytes: upload.fileBytes,
      fileName: upload.file.name,
      sheetName: sheetNameRaw,
      hasHeader,
      mapping: mappingRes.value,
      strategy,
      ...(deckId ? { deckId } : {}),
      ...(newDeckName ? { newDeckName } : {}),
      now: Date.now(),
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RepositoryError) return apiError(err.status, err.message);
    return apiError(500, 'Không thể nhập dữ liệu vào cơ sở dữ liệu.');
  }
}
