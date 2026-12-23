import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { setAuthNoStoreHeaders } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_OTP_TYPES: ReadonlySet<string> = new Set([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

export async function GET(request: Request): Promise<NextResponse> {
  const origin = new URL(request.url).origin;
  if (!isSupabaseConfigured()) {
    return setAuthNoStoreHeaders(NextResponse.redirect(new URL('/', origin)));
  }

  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code')?.trim() ?? '';
  const tokenHash = searchParams.get('token_hash')?.trim() ?? '';
  const typeParam = searchParams.get('type')?.trim() ?? '';

  // Support Supabase's default PKCE confirmation link (?code=...)
  if (code) {
    if (code.length > 512) {
      return setAuthNoStoreHeaders(
        NextResponse.redirect(new URL('/login?error=confirm_failed', origin)),
      );
    }
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return setAuthNoStoreHeaders(
          NextResponse.redirect(new URL('/login?error=confirm_failed', origin)),
        );
      }
      return setAuthNoStoreHeaders(NextResponse.redirect(new URL('/', origin)));
    } catch {
      return setAuthNoStoreHeaders(
        NextResponse.redirect(new URL('/login?error=confirm_failed', origin)),
      );
    }
  }

  if (
    !tokenHash ||
    tokenHash.length > 512 ||
    !typeParam ||
    !ALLOWED_OTP_TYPES.has(typeParam)
  ) {
    return setAuthNoStoreHeaders(
      NextResponse.redirect(new URL('/login?error=confirm_failed', origin)),
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({
      type: typeParam as EmailOtpType,
      token_hash: tokenHash,
    });
    if (error) {
      return setAuthNoStoreHeaders(
        NextResponse.redirect(new URL('/login?error=confirm_failed', origin)),
      );
    }
    return setAuthNoStoreHeaders(NextResponse.redirect(new URL('/', origin)));
  } catch {
    return setAuthNoStoreHeaders(
      NextResponse.redirect(new URL('/login?error=confirm_failed', origin)),
    );
  }
}
