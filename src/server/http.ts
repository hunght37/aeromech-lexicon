import { NextResponse } from 'next/server';
import { MAX_FILE_SIZE_BYTES, THEME_COOKIE_NAME, type ThemeMode } from '@/core/types';
import { parseJsonSafe, type ValidationResult } from '@/core/validation';
import { isAuthRequiredError, isRepositoryError } from './errors';

const MULTIPART_OVERHEAD_BYTES = 256 * 1024;

function isHttpsRequest(request: Request): boolean {
  if (process.env.TRUST_PROXY === '1') {
    const forwardedProto = request.headers
      .get('x-forwarded-proto')
      ?.split(',')[0]
      ?.trim()
      .toLowerCase();
    if (forwardedProto === 'https') return true;
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function setThemeCookie(
  response: NextResponse,
  theme: ThemeMode,
  request: Request,
): void {
  response.cookies.set(THEME_COOKIE_NAME, theme, {
    path: '/',
    maxAge: 31_536_000,
    sameSite: 'lax',
    httpOnly: true,
    secure: isHttpsRequest(request),
  });
}

export function apiError(status: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export function toErrorResponse(err: unknown, fallbackMessage: string): NextResponse {
  if (isAuthRequiredError(err)) {
    return apiError(401, err.message);
  }
  if (isRepositoryError(err)) {
    return apiError(err.status, err.message);
  }
  return apiError(500, fallbackMessage);
}

export function setAuthNoStoreHeaders(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0');
  response.headers.set('Pragma', 'no-cache');
  response.headers.set('Expires', '0');
  return response;
}

export function assertSameOrigin(request: Request): NextResponse | null {
  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return apiError(403, 'Yêu cầu bị từ chối vì khác nguồn gốc (CSRF protection).');
  }

  const origin = request.headers.get('origin');
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return apiError(403, 'Header Origin không hợp lệ.');
    }

    const hostHeader = request.headers.get('host');
    let expectedHost: string;
    if (hostHeader && hostHeader.trim().length > 0) {
      expectedHost = hostHeader.trim().toLowerCase();
    } else {
      try {
        expectedHost = new URL(request.url).host.toLowerCase();
      } catch {
        return apiError(403, 'Không xác định được host đích.');
      }
    }

    if (originHost !== expectedHost) {
      return apiError(403, 'Yêu cầu bị từ chối do Origin không khớp với máy chủ.');
    }
  }

  return null;
}

async function readBodyBytesWithLimit(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: number; error: string }> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: 'Kích thước dữ liệu vượt quá giới hạn cho phép.',
      };
    }
  }

  if (!request.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          error: 'Kích thước dữ liệu vượt quá giới hạn cho phép.',
        };
      }
      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Không thể đọc nội dung yêu cầu.',
    };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: merged };
}

export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse }> {
  const rawRes = await readBodyBytesWithLimit(request, maxBytes);
  if (!rawRes.ok) {
    return { ok: false, response: apiError(rawRes.status, rawRes.error) };
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(rawRes.bytes);
  const parsed: ValidationResult<unknown> = parseJsonSafe(text);
  if (!parsed.ok) {
    return { ok: false, response: apiError(400, parsed.error) };
  }
  return { ok: true, value: parsed.value };
}

export async function readOptionalJsonBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse }> {
  const rawRes = await readBodyBytesWithLimit(request, maxBytes);
  if (!rawRes.ok) {
    return { ok: false, response: apiError(rawRes.status, rawRes.error) };
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(rawRes.bytes);
  if (text.trim().length === 0) {
    return { ok: true, value: undefined };
  }
  const parsed = parseJsonSafe(text);
  if (!parsed.ok) {
    return { ok: false, response: apiError(400, parsed.error) };
  }
  return { ok: true, value: parsed.value };
}

export async function readMultipartFormWithLimit(
  request: Request,
  maxFileBytes: number = MAX_FILE_SIZE_BYTES,
): Promise<
  | { ok: true; formData: FormData; file: File; fileBytes: Uint8Array }
  | { ok: false; response: NextResponse }
> {
  const maxRequestBytes = maxFileBytes + MULTIPART_OVERHEAD_BYTES;
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxRequestBytes) {
      return {
        ok: false,
        response: apiError(413, 'Tệp tải lên vượt quá dung lượng tối đa 10 MB.'),
      };
    }
  }

  let formData: FormData;
  try {
    // Re-wrap after enforcing byte limit so chunked uploads without Content-Length are capped too.
    const rawRes = await readBodyBytesWithLimit(request, maxRequestBytes);
    if (!rawRes.ok) {
      return { ok: false, response: apiError(rawRes.status, rawRes.error) };
    }
    const contentType = request.headers.get('content-type') ?? '';
    const safeRequest = new Request(request.url, {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: Buffer.from(rawRes.bytes),
    });
    formData = await safeRequest.formData();
  } catch {
    return {
      ok: false,
      response: apiError(400, 'Dữ liệu biểu mẫu tải lên (multipart) không hợp lệ.'),
    };
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    return { ok: false, response: apiError(400, 'Vui lòng đính kèm tệp bảng tính cần nhập.') };
  }
  if (fileEntry.size === 0) {
    return { ok: false, response: apiError(400, 'Tệp tải lên đang trống.') };
  }
  if (fileEntry.size > maxFileBytes) {
    return {
      ok: false,
      response: apiError(413, 'Tệp tải lên vượt quá dung lượng tối đa 10 MB.'),
    };
  }

  const buf = await fileEntry.arrayBuffer();
  return {
    ok: true,
    formData,
    file: fileEntry,
    fileBytes: new Uint8Array(buf),
  };
}

function splitFilenameExtension(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot > 0 && dot >= name.length - 10) {
    const ext = name.slice(dot);
    if (/^\.[a-zA-Z0-9]+$/.test(ext)) {
      return { stem: name.slice(0, dot), ext };
    }
  }
  return { stem: name, ext: '' };
}

export function sanitizeDownloadFilename(name: string, fallback: string = 'lexicon-export'): string {
  const cleaned = name
    .normalize('NFC')
    .replace(/[\r\n"\\/:*?<>|;\u0000-\u001f\u007f]/g, ' ')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  const { stem, ext } = splitFilenameExtension(cleaned);
  const maxStemLen = Math.max(1, 120 - ext.length);
  const safeStem = stem.trim().slice(0, maxStemLen).trim();
  return safeStem ? `${safeStem}${ext}` : fallback;
}

export function toAsciiFilename(name: string, fallback: string = 'lexicon-export'): string {
  const sanitized = sanitizeDownloadFilename(name, fallback);
  const { stem, ext } = splitFilenameExtension(sanitized);
  const asciiExt = ext.replace(/[^a-zA-Z0-9.]+/g, '');
  const maxStemLen = Math.max(1, 100 - asciiExt.length);
  const asciiStem = stem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxStemLen)
    .replace(/-+$/, '');
  return asciiStem ? `${asciiStem}${asciiExt}` : fallback;
}

export function makeContentDisposition(fileName: string): string {
  const safeUtf8 = sanitizeDownloadFilename(fileName);
  const asciiFallback = toAsciiFilename(safeUtf8);
  const encoded = encodeURIComponent(safeUtf8).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
