import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { validateSettingsPatch } from '@/core/validation';
import {
  apiError,
  assertSameOrigin,
  readJsonBody,
  setThemeCookie,
  toErrorResponse,
} from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const repo = await getActiveRepository();
    const settings = await repo.getSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    return toErrorResponse(err, 'Không thể tải cài đặt.');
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
    const repo = await getActiveRepository();
    const settings = await repo.updateSettings(validated.value);
    const response = NextResponse.json({ settings });
    if (validated.value.theme !== undefined) {
      setThemeCookie(response, settings.theme, request);
    }
    return response;
  } catch (err) {
    return toErrorResponse(err, 'Không thể lưu cài đặt.');
  }
}
