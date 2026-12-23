import { NextResponse } from 'next/server';
import { MAX_JSON_BODY_BYTES } from '@/core/types';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  apiError,
  assertSameOrigin,
  readJsonBody,
  setAuthNoStoreHeaders,
} from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getSafeOrigin(request: Request): string {
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall through to request.url origin.
    }
  }
  return new URL(request.url).origin;
}

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return setAuthNoStoreHeaders(originError);

  if (!isSupabaseConfigured()) {
    return setAuthNoStoreHeaders(apiError(404, 'Chế độ đăng nhập Supabase chưa được cấu hình.'));
  }

  const body = await readJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!body.ok) return setAuthNoStoreHeaders(body.response);

  const raw = body.value;
  const email =
    typeof raw === 'object' &&
    raw !== null &&
    !Array.isArray(raw) &&
    typeof (raw as Record<string, unknown>)['email'] === 'string'
      ? ((raw as Record<string, unknown>)['email'] as string).trim().toLowerCase()
      : '';

  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return setAuthNoStoreHeaders(apiError(400, 'Vui lòng nhập địa chỉ email hợp lệ.'));
  }

  try {
    const supabase = await createSupabaseServerClient();
    const emailRedirectTo = `${getSafeOrigin(request)}/auth/confirm`;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo,
      },
    });
    if (error) {
      const lower = error.message.toLowerCase();
      if (error.status === 429 || lower.includes('rate limit') || lower.includes('too many')) {
        return setAuthNoStoreHeaders(
          apiError(
            429,
            'Bạn đã gửi yêu cầu quá nhiều lần. Vui lòng đợi ít phút rồi thử gửi lại.',
          ),
        );
      }
      // Avoid enumerating whether an email exists on unexpected errors.
    }

    return setAuthNoStoreHeaders(
      NextResponse.json({
        ok: true,
        message:
          'Nếu tài khoản tồn tại và chưa xác nhận, email xác nhận mới đã được gửi. Vui lòng kiểm tra cả mục Spam/Quảng cáo.',
      }),
    );
  } catch {
    return setAuthNoStoreHeaders(
      apiError(500, 'Không thể gửi lại email xác nhận lúc này. Vui lòng thử lại.'),
    );
  }
}
