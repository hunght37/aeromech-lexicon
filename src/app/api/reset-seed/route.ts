import { NextResponse } from 'next/server';
import { apiError, assertSameOrigin } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  try {
    const bootstrap = getRepository().resetToSeed(Date.now());
    return NextResponse.json({ bootstrap });
  } catch {
    return apiError(500, 'Không thể khôi phục bộ thẻ mẫu ban đầu.');
  }
}
