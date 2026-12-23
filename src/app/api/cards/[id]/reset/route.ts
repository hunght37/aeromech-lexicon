import { NextResponse } from 'next/server';
import { validateId } from '@/core/validation';
import { apiError, assertSameOrigin, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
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
    const card = await repo.resetCardProgress(idRes.value, Date.now());
    if (!card) return apiError(404, 'Không tìm thấy thẻ từ vựng.');
    return NextResponse.json({ card });
  } catch (err) {
    return toErrorResponse(err, 'Không thể đặt lại tiến độ học của thẻ.');
  }
}
