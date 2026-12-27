import { NextResponse } from 'next/server';
import { ALL_DECKS_ID, MAX_JSON_BODY_BYTES } from '@/core/types';
import { validateUndoRequest } from '@/core/validation';
import { apiError, assertSameOrigin, readOptionalJsonBody, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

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
    const repo = await getActiveRepository();
    const undoOptions =
      validated.value.deckId === ALL_DECKS_ID
        ? validated.value.logId !== undefined
          ? { logId: validated.value.logId }
          : {}
        : validated.value;
    const result = await repo.undoLastReview(undoOptions, Date.now());
    if (!result) return apiError(404, 'Không còn lượt ôn nào để hoàn tác.');
    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err, 'Không thể hoàn tác lượt ôn vừa rồi.');
  }
}
