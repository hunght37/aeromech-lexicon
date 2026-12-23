import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const repo = await getActiveRepository();
    const snapshot = await repo.getBootstrap(Date.now());
    return NextResponse.json(snapshot);
  } catch (err) {
    return toErrorResponse(err, 'Không thể tải dữ liệu khởi tạo.');
  }
}
