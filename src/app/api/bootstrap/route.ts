import { NextResponse } from 'next/server';
import { apiError } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const snapshot = getRepository().getBootstrap(Date.now());
    return NextResponse.json(snapshot);
  } catch {
    return apiError(500, 'Không thể tải dữ liệu khởi tạo.');
  }
}
