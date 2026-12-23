import { NextResponse } from 'next/server';
import { exportDeckToXlsxBytes } from '@/core/excel';
import { validateId } from '@/core/validation';
import { apiError, makeContentDisposition } from '@/server/http';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id: rawId } = await context.params;
  const idRes = validateId(rawId, 'Mã bộ thẻ');
  if (!idRes.ok) return apiError(400, idRes.error);

  try {
    const repo = getRepository();
    const deck = repo.getDeck(idRes.value);
    if (!deck) return apiError(404, 'Không tìm thấy bộ thẻ.');

    const cards = repo.listCardsByDeck(deck.id);
    const bytes = exportDeckToXlsxBytes(deck.name, cards);
    const fileName = `${deck.name}.xlsx`;

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': makeContentDisposition(fileName),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return apiError(500, 'Không thể xuất tệp Excel.');
  }
}
