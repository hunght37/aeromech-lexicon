import { NextResponse } from 'next/server';
import { validateId } from '@/core/validation';
import { apiError, assertSameOrigin } from '@/server/http';
import { getRepository } from '@/server/repository';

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
    const card = getRepository().resetCardProgress(idRes.value, Date.now());
    if (!card) return apiError(404, 'Không tìm thấy thẻ từ vựng.');
    return NextResponse.json({ card });
  } catch {
    return apiError(500, 'Không thể đặt lại tiến độ học của thẻ.');
  }
}
