import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { validateCardUpdate, validateId } from '@/core/validation';
import { apiError, assertSameOrigin, readJsonBody } from '@/server/http';
import { getRepository, RepositoryError } from '@/server/repository';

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
    const card = getRepository().updateCard(idRes.value, validated.value, Date.now());
    if (!card) return apiError(404, 'Không tìm thấy thẻ từ vựng.');
    return NextResponse.json({ card });
  } catch (err) {
    if (err instanceof RepositoryError) return apiError(err.status, err.message);
    return apiError(500, 'Không thể cập nhật thẻ từ vựng.');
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
    const deleted = getRepository().deleteCard(idRes.value);
    if (!deleted) return apiError(404, 'Không tìm thấy thẻ từ vựng.');
    return NextResponse.json({ deleted: true, id: idRes.value });
  } catch {
    return apiError(500, 'Không thể xóa thẻ từ vựng.');
  }
}
