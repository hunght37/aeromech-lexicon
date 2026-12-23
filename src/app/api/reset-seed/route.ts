import { NextResponse } from 'next/server';
import { assertSameOrigin, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  try {
    const repo = await getActiveRepository();
    const bootstrap = await repo.resetToSeed(Date.now());
    return NextResponse.json({ bootstrap });
  } catch (err) {
    return toErrorResponse(err, 'Không thể khôi phục bộ thẻ mẫu ban đầu.');
  }
}
