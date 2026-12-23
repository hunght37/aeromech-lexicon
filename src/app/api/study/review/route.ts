import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { validateReviewRequest } from '@/core/validation';
import { apiError, assertSameOrigin, readJsonBody, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const body = await readJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!body.ok) return body.response;

  const validated = validateReviewRequest(body.value);
  if (!validated.ok) return apiError(400, validated.error);

  try {
    const repo = await getActiveRepository();
    const result = await repo.submitReview(
      validated.value.cardId,
      validated.value.rating,
      Date.now(),
    );
    if (!result) return apiError(404, 'Không tìm thấy thẻ từ vựng.');
    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err, 'Không thể lưu kết quả ôn tập.');
  }
}
