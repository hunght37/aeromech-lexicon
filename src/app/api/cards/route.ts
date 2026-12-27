import { NextResponse } from 'next/server';
import type { CardFilters, CardState, CardType, CreateCardResult } from '@/core/types';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { VALID_CARD_TYPES, validateCardCreate, validateId } from '@/core/validation';
import { apiError, assertSameOrigin, readJsonBody, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_STATES: ReadonlySet<string> = new Set(['new', 'learning', 'review', 'relearning']);

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const filters: CardFilters = {};

    const deckIdParam = url.searchParams.get('deckId');
    if (deckIdParam && deckIdParam !== 'all') {
      const idRes = validateId(deckIdParam, 'Mã bộ thẻ');
      if (!idRes.ok) return apiError(400, idRes.error);
      filters.deckId = idRes.value;
    }

    const stateParam = url.searchParams.get('state');
    if (stateParam && stateParam !== 'all') {
      if (!VALID_STATES.has(stateParam)) {
        return apiError(400, 'Trạng thái lọc thẻ không hợp lệ.');
      }
      filters.state = stateParam as CardState;
    }

    const cardTypeParam = url.searchParams.get('cardType');
    if (cardTypeParam && cardTypeParam !== 'all') {
      if (!VALID_CARD_TYPES.has(cardTypeParam)) {
        return apiError(400, 'Loại thẻ lọc không hợp lệ.');
      }
      filters.cardType = cardTypeParam as CardType;
    }

    const suspendedParam = url.searchParams.get('suspended');
    if (suspendedParam && suspendedParam !== 'all') {
      if (suspendedParam === 'true') {
        filters.suspended = true;
      } else if (suspendedParam === 'false') {
        filters.suspended = false;
      } else {
        return apiError(400, 'Trạng thái ẩn lọc không hợp lệ.');
      }
    }

    const searchParam = url.searchParams.get('search');
    if (searchParam) {
      filters.search = searchParam.slice(0, 200);
    }

    const leechParam = url.searchParams.get('leech');
    if (leechParam === '1' || leechParam === 'true') {
      filters.leech = true;
    }

    const tagParam = url.searchParams.get('tag');
    if (tagParam && tagParam !== 'all') {
      filters.tag = tagParam.slice(0, 80);
    }

    const repo = await getActiveRepository();
    const cards = await repo.listCards(filters);
    return NextResponse.json({ cards, total: cards.length });
  } catch (err) {
    return toErrorResponse(err, 'Không thể tải danh sách thẻ.');
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const body = await readJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!body.ok) return body.response;

  const validated = validateCardCreate(body.value);
  if (!validated.ok) return apiError(400, validated.error);

  try {
    const repo = await getActiveRepository();
    const { autoCreateMissingTypes, ...cardInput } = validated.value;
    const now = Date.now();
    let result: CreateCardResult;
    if (autoCreateMissingTypes === true) {
      result = await repo.createCardWithVariants(cardInput, now);
    } else {
      const card = await repo.createCard(cardInput, now);
      result = { card, createdCards: [card], skippedTypes: [] };
    }
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, 'Không thể tạo thẻ từ vựng mới.');
  }
}
