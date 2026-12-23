import { NextResponse } from 'next/server';
import { validateId } from '@/core/validation';
import { apiError } from '@/server/http';
import { getRepository, RepositoryError } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const deckIdParam = url.searchParams.get('deckId');
    let deckId: string | undefined;
    if (deckIdParam && deckIdParam !== 'all') {
      const idRes = validateId(deckIdParam, 'Mã bộ thẻ');
      if (!idRes.ok) return apiError(400, idRes.error);
      deckId = idRes.value;
    }
    const includeFutureLearning = url.searchParams.get('includeFuture') === '1';
    const result = getRepository().getStudyQueue(Date.now(), deckId, {
      includeFutureLearning,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RepositoryError) return apiError(err.status, err.message);
    return apiError(500, 'Không thể tải hàng đợi ôn tập.');
  }
}
