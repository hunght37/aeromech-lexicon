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

function validateSignupBody(
  raw: unknown,
): { ok: true; email: string; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Dữ liệu đăng ký không hợp lệ.' };
  }
  const obj = raw as Record<string, unknown>;
  const email = typeof obj['email'] === 'string' ? obj['email'].trim().toLowerCase() : '';
  const password = typeof obj['password'] === 'string' ? obj['password'] : '';

  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'Vui lòng nhập địa chỉ email hợp lệ.' };
  }
  if (password.length < 8) {
    return { ok: false, error: 'Mật khẩu phải có ít nhất 8 ký tự.' };
  }
  if (password.length > 256) {
    return { ok: false, error: 'Mật khẩu quá dài (tối đa 256 ký tự).' };
  }
  return { ok: true, email, password };
}

function mapSignupErrorMessage(rawMessage: string, status: number | undefined): {
  status: number;
  message: string;
} {
  const lower = rawMessage.toLowerCase();
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many')) {
    return {
      status: 429,
      message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
    };
  }
  if (lower.includes('already registered') || lower.includes('already exists')) {
    return {
      status: 409,
      message: 'Email này đã được đăng ký. Vui lòng chuyển sang đăng nhập.',
    };
  }
  if (lower.includes('weak') || lower.includes('password')) {
    return {
      status: 400,
      message: 'Mật khẩu chưa đủ mạnh. Vui lòng chọn mật khẩu khác (tối thiểu 8 ký tự).',
    };
  }
  return {
    status: 400,
    message: 'Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin.',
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

  const validated = validateSignupBody(body.value);
  if (!validated.ok) return setAuthNoStoreHeaders(apiError(400, validated.error));

  try {
    const supabase = await createSupabaseServerClient();
    const emailRedirectTo = `${getSafeOrigin(request)}/auth/confirm`;
    const { data, error } = await supabase.auth.signUp({
      email: validated.email,
      password: validated.password,
      options: {
        emailRedirectTo,
      },
    });
    if (error) {
      const mapped = mapSignupErrorMessage(error.message, error.status);
      return setAuthNoStoreHeaders(apiError(mapped.status, mapped.message));
    }

    // Defense-in-depth: never leave an unconfirmed account signed in.
    const isConfirmed = Boolean(data.user?.email_confirmed_at);
    if (data.session && !isConfirmed) {
      await supabase.auth.signOut().catch(() => undefined);
    }

    return setAuthNoStoreHeaders(
      NextResponse.json(
        {
          ok: true,
          needsEmailConfirmation: !data.session || !isConfirmed,
          user: data.user
            ? {
                id: data.user.id,
                email: data.user.email ?? null,
              }
            : null,
        },
        { status: 201 },
      ),
    );
  } catch {
    return setAuthNoStoreHeaders(
      apiError(500, 'Không thể kết nối dịch vụ đăng ký. Vui lòng thử lại.'),
    );
  }
}
