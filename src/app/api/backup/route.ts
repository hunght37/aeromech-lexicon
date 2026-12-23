import { NextResponse } from 'next/server';
import { getLocalDateKey } from '@/core/stats';
import { serializeBackup } from '@/core/validation';
import { apiError, makeContentDisposition } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const now = Date.now();
    const state = getRepository().exportFullState();
    const json = serializeBackup(state, now);
    const fileName = `aeromech-lexicon-backup-${getLocalDateKey(now)}.json`;

    return new NextResponse(json, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': makeContentDisposition(fileName),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return apiError(500, 'Không thể xuất tệp sao lưu JSON.');
  }
}
