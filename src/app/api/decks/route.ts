import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { validateDeckCreate } from '@/core/validation';
import { apiError, assertSameOrigin, readJsonBody } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const decks = getRepository().listDecks(Date.now());
    return NextResponse.json({ decks });
  } catch {
    return apiError(500, 'Không thể tải danh sách bộ thẻ.');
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
    const deck = getRepository().createDeck(validated.value, Date.now());
    return NextResponse.json({ deck }, { status: 201 });
  } catch {
    return apiError(500, 'Không thể tạo bộ thẻ mới.');
  }
}
