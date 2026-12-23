import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { validateUndoRequest } from '@/core/validation';
import { apiError, assertSameOrigin, readOptionalJsonBody } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const body = await readOptionalJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!body.ok) return body.response;

  const validated = validateUndoRequest(body.value);
  if (!validated.ok) return apiError(400, validated.error);

  try {
    const result = getRepository().undoLastReview(validated.value, Date.now());
    if (!result) return apiError(404, 'Không còn lượt ôn nào để hoàn tác.');
    return NextResponse.json(result);
  } catch {
    return apiError(500, 'Không thể hoàn tác lượt ôn vừa rồi.');
  }
}
