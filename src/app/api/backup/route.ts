import { NextResponse } from 'next/server';
import { getLocalDateKey } from '@/core/stats';
import { serializeBackup } from '@/core/validation';
import { makeContentDisposition, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const now = Date.now();
    const repo = await getActiveRepository();
    const state = await repo.exportFullState();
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
  } catch (err) {
    return toErrorResponse(err, 'Không thể xuất tệp sao lưu JSON.');
  }
}
