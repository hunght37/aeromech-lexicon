import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const repo = await getActiveRepository();
    const stats = await repo.getStats(Date.now());
    return NextResponse.json(stats);
  } catch (err) {
    return toErrorResponse(err, 'Không thể tải thống kê học tập.');
  }
}
