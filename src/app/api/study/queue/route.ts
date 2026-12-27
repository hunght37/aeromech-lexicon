import { NextResponse } from 'next/server';
import { ALL_DECKS_ID } from '@/core/types';
import { validateId } from '@/core/validation';
import { apiError, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const deckIdParam = url.searchParams.get('deckId');
    let deckId: string | undefined;
    if (deckIdParam && deckIdParam !== ALL_DECKS_ID) {
      const idRes = validateId(deckIdParam, 'Mã bộ thẻ');
      if (!idRes.ok) return apiError(400, idRes.error);
      deckId = idRes.value;
    }
    const includeFutureLearning = url.searchParams.get('includeFuture') === '1';
    const repo = await getActiveRepository();
    const result = await repo.getStudyQueue(Date.now(), deckId, {
      includeFutureLearning,
    });
    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err, 'Không thể tải hàng đợi ôn tập.');
  }
}
