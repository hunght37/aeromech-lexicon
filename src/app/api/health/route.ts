import { NextResponse } from 'next/server';
import { apiError } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const status = getRepository().healthCheck();
    return NextResponse.json(status);
  } catch {
    return apiError(500, 'Không thể kết nối cơ sở dữ liệu SQLite.');
  }
}
