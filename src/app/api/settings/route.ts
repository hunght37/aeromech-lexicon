import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES, THEME_COOKIE_NAME } from '@/core/types';
import { validateSettingsPatch } from '@/core/validation';
import { apiError, assertSameOrigin, readJsonBody } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const settings = getRepository().getSettings();
    return NextResponse.json({ settings });
  } catch {
    return apiError(500, 'Không thể tải cài đặt.');
  }
}

export async function PATCH(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const body = await readJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!body.ok) return body.response;

  const validated = validateSettingsPatch(body.value);
  if (!validated.ok) return apiError(400, validated.error);

  try {
    const settings = getRepository().updateSettings(validated.value);
    const response = NextResponse.json({ settings });
    if (validated.value.theme !== undefined) {
      response.cookies.set(THEME_COOKIE_NAME, settings.theme, {
        path: '/',
        maxAge: 31_536_000,
        sameSite: 'lax',
        httpOnly: false,
      });
    }
    return response;
  } catch {
    return apiError(500, 'Không thể lưu cài đặt.');
  }
}
