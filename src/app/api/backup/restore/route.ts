import { NextResponse } from 'next/server';
import { MAX_BACKUP_BYTES } from '@/core/types';
import { validateAppState } from '@/core/validation';
import { apiError, assertSameOrigin, readJsonBody, setThemeCookie } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const body = await readJsonBody(request, MAX_BACKUP_BYTES);
  if (!body.ok) return body.response;

  const validated = validateAppState(body.value, { strict: true });
  if (!validated.ok) return apiError(400, validated.error);

  try {
    const repo = getRepository();
    const counts = repo.restoreFullState(validated.value.state);
    const bootstrap = repo.getBootstrap(Date.now());
    const response = NextResponse.json({
      restored: true,
      ...counts,
      bootstrap,
    });
    setThemeCookie(response, validated.value.state.settings.theme, request);
    return response;
  } catch {
    return apiError(500, 'Không thể khôi phục dữ liệu từ bản sao lưu.');
  }
}
