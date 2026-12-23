import { NextResponse } from 'next/server';
import { MAX_BACKUP_BYTES } from '@/core/types';
import { validateAppState } from '@/core/validation';
import {
  apiError,
  assertSameOrigin,
  readJsonBody,
  setThemeCookie,
  toErrorResponse,
} from '@/server/http';
import { getActiveRepository, getCurrentUserSummary, isSupabaseMode } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  if (isSupabaseMode()) {
    const user = await getCurrentUserSummary();
    if (!user) {
      return apiError(401, 'Vui lòng đăng nhập để tiếp tục.');
    }
  }

  const body = await readJsonBody(request, MAX_BACKUP_BYTES);
  if (!body.ok) return body.response;

  const validated = validateAppState(body.value, { strict: true });
  if (!validated.ok) return apiError(400, validated.error);

  try {
    const repo = await getActiveRepository();
    const counts = await repo.restoreFullState(validated.value.state);
    const bootstrap = await repo.getBootstrap(Date.now());
    const response = NextResponse.json({
      restored: true,
      ...counts,
      bootstrap,
    });
    setThemeCookie(response, validated.value.state.settings.theme, request);
    return response;
  } catch (err) {
    return toErrorResponse(err, 'Không thể khôi phục dữ liệu từ bản sao lưu.');
  }
}
