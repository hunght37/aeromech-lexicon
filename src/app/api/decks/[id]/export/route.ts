import { NextResponse } from 'next/server';
import { exportDeckToXlsxBytes } from '@/core/excel';
import { validateId } from '@/core/validation';
import { apiError, makeContentDisposition, toErrorResponse } from '@/server/http';
import { getActiveRepository } from '@/server/repo';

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
    const repo = await getActiveRepository();
    const deck = await repo.getDeck(idRes.value);
    if (!deck) return apiError(404, 'Không tìm thấy bộ thẻ.');

    const cards = await repo.listCardsByDeck(deck.id);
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
  } catch (err) {
    return toErrorResponse(err, 'Không thể xuất tệp Excel.');
  }
}
