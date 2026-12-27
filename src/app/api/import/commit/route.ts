import { NextResponse } from 'next/server';
import type { CardType, DuplicateStrategy } from '@/core/types';
import { MAX_COLUMNS_PER_SHEET } from '@/core/types';
import {
  MAX_DECK_NAME_LENGTH,
  parseJsonSafe,
  validateColumnMapping,
  validateId,
  validateImportCardTypes,
} from '@/core/validation';
import {
  apiError,
  assertSameOrigin,
  readMultipartFormWithLimit,
  toErrorResponse,
} from '@/server/http';
import { getActiveRepository, getCurrentUserSummary, isSupabaseMode } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_STRATEGIES: ReadonlySet<string> = new Set(['skip', 'update', 'keep']);
const MAX_CARD_TYPES_JSON_LENGTH = 500;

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

  const cardTypesRaw = upload.formData.get('cardTypes');
  let cardTypes: CardType[] = ['basic'];
  if (cardTypesRaw !== null) {
    if (
      typeof cardTypesRaw !== 'string' ||
      cardTypesRaw.trim().length === 0 ||
      cardTypesRaw.length > MAX_CARD_TYPES_JSON_LENGTH
    ) {
      return apiError(400, 'Danh sách loại thẻ không hợp lệ.');
    }
    const cardTypesParsed = parseJsonSafe(cardTypesRaw);
    if (!cardTypesParsed.ok) return apiError(400, cardTypesParsed.error);
    const cardTypesRes = validateImportCardTypes(cardTypesParsed.value);
    if (!cardTypesRes.ok) return apiError(400, cardTypesRes.error);
    cardTypes = cardTypesRes.value;
  }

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
    const repo = await getActiveRepository();
    const result = await repo.commitImport({
      fileBytes: upload.fileBytes,
      fileName: upload.file.name,
      sheetName: sheetNameRaw,
      hasHeader,
      mapping: mappingRes.value,
      strategy,
      cardTypes,
      ...(deckId ? { deckId } : {}),
      ...(newDeckName ? { newDeckName } : {}),
      now: Date.now(),
    });
    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err, 'Không thể nhập dữ liệu vào cơ sở dữ liệu.');
  }
}
