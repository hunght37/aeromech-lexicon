import { NextResponse } from 'next/server';
import { apiError } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const stats = getRepository().getStats(Date.now());
    return NextResponse.json(stats);
  } catch {
    return apiError(500, 'Không thể tải thống kê học tập.');
  }
}
