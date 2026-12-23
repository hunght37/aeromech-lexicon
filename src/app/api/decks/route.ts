import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { validateDeckCreate } from '@/core/validation';
import { apiError, assertSameOrigin, readJsonBody, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const repo = await getActiveRepository();
    const decks = await repo.listDecks(Date.now());
    return NextResponse.json({ decks });
  } catch (err) {
    return toErrorResponse(err, 'Không thể tải danh sách bộ thẻ.');
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const body = await readJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!body.ok) return body.response;

  const validated = validateDeckCreate(body.value);
  if (!validated.ok) return apiError(400, validated.error);

  try {
    const repo = await getActiveRepository();
    const deck = await repo.createDeck(validated.value, Date.now());
    return NextResponse.json({ deck }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, 'Không thể tạo bộ thẻ mới.');
  }
}
