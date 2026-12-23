import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { apiError, assertSameOrigin, setAuthNoStoreHeaders } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return setAuthNoStoreHeaders(originError);

  if (!isSupabaseConfigured()) {
    return setAuthNoStoreHeaders(apiError(404, 'Chế độ đăng nhập Supabase chưa được cấu hình.'));
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      return setAuthNoStoreHeaders(apiError(500, 'Không thể đăng xuất. Vui lòng thử lại.'));
    }
    return setAuthNoStoreHeaders(NextResponse.json({ ok: true }));
  } catch {
    return setAuthNoStoreHeaders(apiError(500, 'Không thể đăng xuất. Vui lòng thử lại.'));
  }
}
