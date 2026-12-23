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

function validateCredentials(
  raw: unknown,
): { ok: true; email: string; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Dữ liệu đăng nhập không hợp lệ.' };
  }
  const obj = raw as Record<string, unknown>;
  const email = typeof obj['email'] === 'string' ? obj['email'].trim().toLowerCase() : '';
  const password = typeof obj['password'] === 'string' ? obj['password'] : '';

  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'Vui lòng nhập địa chỉ email hợp lệ.' };
  }
  if (!password || password.length > 256) {
    return { ok: false, error: 'Vui lòng nhập mật khẩu.' };
  }
  return { ok: true, email, password };
}

function mapLoginErrorMessage(rawMessage: string, status: number | undefined): {
  status: number;
  message: string;
  code?: string;
} {
  const lower = rawMessage.toLowerCase();
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many')) {
    return {
      status: 429,
      message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
    };
  }
  if (lower.includes('email not confirmed')) {
    return {
      status: 403,
      message:
        'Tài khoản chưa xác nhận email. Vui lòng kiểm tra hộp thư Gmail và nhấn liên kết xác nhận trước khi đăng nhập.',
      code: 'email_not_confirmed',
    };
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid credentials')) {
    return {
      status: 401,
      message: 'Email hoặc mật khẩu không chính xác.',
    };
  }
  return {
    status: 401,
    message: 'Không thể đăng nhập. Vui lòng kiểm tra lại email và mật khẩu.',
  };
}

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return setAuthNoStoreHeaders(originError);

  if (!isSupabaseConfigured()) {
    return setAuthNoStoreHeaders(apiError(404, 'Chế độ đăng nhập Supabase chưa được cấu hình.'));
  }

  const body = await readJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!body.ok) return setAuthNoStoreHeaders(body.response);

  const validated = validateCredentials(body.value);
  if (!validated.ok) return setAuthNoStoreHeaders(apiError(400, validated.error));

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: validated.email,
      password: validated.password,
    });
    if (error || !data.user) {
      const mapped = mapLoginErrorMessage(error?.message ?? '', error?.status);
      return setAuthNoStoreHeaders(
        NextResponse.json(
          mapped.code ? { error: mapped.message, code: mapped.code } : { error: mapped.message },
          { status: mapped.status },
        ),
      );
    }

    // Defense-in-depth: block login if email has not been confirmed even if Confirm email is off in Dashboard.
    if (!data.user.email_confirmed_at) {
      await supabase.auth.signOut().catch(() => undefined);
      return setAuthNoStoreHeaders(
        NextResponse.json(
          {
            error:
              'Tài khoản chưa xác nhận email. Vui lòng kiểm tra hộp thư Gmail và nhấn liên kết xác nhận trước khi đăng nhập.',
            code: 'email_not_confirmed',
          },
          { status: 403 },
        ),
      );
    }

    return setAuthNoStoreHeaders(
      NextResponse.json({
        ok: true,
        user: {
          id: data.user.id,
          email: data.user.email ?? null,
        },
      }),
    );
  } catch {
    return setAuthNoStoreHeaders(
      apiError(500, 'Không thể kết nối dịch vụ đăng nhập. Vui lòng thử lại.'),
    );
  }
}
