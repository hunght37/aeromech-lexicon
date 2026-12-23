import { NextResponse } from 'next/server';
import { apiError } from '@/server/http';
import { getActiveRepository, isSupabaseMode } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const repo = await getActiveRepository();
    const status = await repo.healthCheck();
    return NextResponse.json(status);
  } catch {
    return apiError(
      500,
      isSupabaseMode()
        ? 'Không thể kiểm tra trạng thái kết nối Supabase.'
        : 'Không thể kết nối cơ sở dữ liệu SQLite.',
    );
  }
}
