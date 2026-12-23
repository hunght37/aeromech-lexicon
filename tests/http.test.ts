import { describe, expect, it } from 'vitest';
import {
  assertSameOrigin,
  makeContentDisposition,
  readJsonBody,
} from '@/server/http';

describe('server HTTP security helpers', () => {
  it('API-01: enforces Origin and Sec-Fetch-Site CSRF guards', () => {
    const crossSite = new Request('http://127.0.0.1:3000/api/decks', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'cross-site' },
    });
    expect(assertSameOrigin(crossSite)?.status).toBe(403);

    const badOrigin = new Request('http://127.0.0.1:3000/api/decks', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'https://evil.example',
      },
    });
    expect(assertSameOrigin(badOrigin)?.status).toBe(403);

    const sameOrigin = new Request('http://127.0.0.1:3000/api/decks', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
      },
    });
    expect(assertSameOrigin(sameOrigin)).toBeNull();
  });

  it('API-02: sanitizes Content-Disposition and enforces JSON byte caps', async () => {
    const header = makeContentDisposition('Từ vựng\r\n"evil";.xlsx');
    expect(header).not.toContain('\r');
    expect(header).not.toContain('\n');
    expect(header).toMatch(/^attachment; filename="[^"]+"; filename\*=UTF-8''/);

    const oversize = new Request('http://127.0.0.1:3000/api/decks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'x'.repeat(200) }),
    });
    const res413 = await readJsonBody(oversize, 64);
    expect(res413.ok).toBe(false);
    if (!res413.ok) expect(res413.response.status).toBe(413);

    const invalidJson = new Request('http://127.0.0.1:3000/api/decks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{bad json',
    });
    const res400 = await readJsonBody(invalidJson, 1024);
    expect(res400.ok).toBe(false);
    if (!res400.ok) expect(res400.response.status).toBe(400);
  });
});
