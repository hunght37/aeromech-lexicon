import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { validateCardUpdate, validateId } from '@/core/validation';
import { apiError, assertSameOrigin, readJsonBody, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const { id: rawId } = await context.params;
  const idRes = validateId(rawId, 'Mã thẻ');
  if (!idRes.ok) return apiError(400, idRes.error);

  const body = await readJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!body.ok) return body.response;

  const validated = validateCardUpdate(body.value);
  if (!validated.ok) return apiError(400, validated.error);

  try {
    const repo = await getActiveRepository();
    const card = await repo.updateCard(idRes.value, validated.value, Date.now());
    if (!card) return apiError(404, 'Không tìm thấy thẻ từ vựng.');
    return NextResponse.json({ card });
  } catch (err) {
    return toErrorResponse(err, 'Không thể cập nhật thẻ từ vựng.');
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const { id: rawId } = await context.params;
  const idRes = validateId(rawId, 'Mã thẻ');
  if (!idRes.ok) return apiError(400, idRes.error);

  try {
    const repo = await getActiveRepository();
    const deleted = await repo.deleteCard(idRes.value);
    if (!deleted) return apiError(404, 'Không tìm thấy thẻ từ vựng.');
    return NextResponse.json({ deleted: true, id: idRes.value });
  } catch (err) {
    return toErrorResponse(err, 'Không thể xóa thẻ từ vựng.');
  }
}
