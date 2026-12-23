import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockSignOut = vi.fn();
const mockResend = vi.fn();

vi.mock('@/lib/supabase/config', () => ({
  isSupabaseConfigured: () => true,
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signUp: mockSignUp,
      signOut: mockSignOut,
      resend: mockResend,
    },
  }),
}));

import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as resendPost } from '@/app/api/auth/resend/route';
import { POST as signupPost } from '@/app/api/auth/signup/route';

function makeJsonPost(url: string, body: unknown, origin: string = 'https://aeromech-lexicon.vercel.app'): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('Auth email confirmation enforcement & resend flow', () => {
  beforeEach(() => {
    mockSignInWithPassword.mockReset();
    mockSignUp.mockReset();
    mockSignOut.mockReset().mockResolvedValue({ error: null });
    mockResend.mockReset();
  });

  it('AUTH-01: blocks login and signs out when Supabase returns an unconfirmed user', async () => {
    mockSignInWithPassword.mockResolvedValue({
      data: {
        user: { id: 'u1', email: 'aero@example.com', email_confirmed_at: null },
        session: { access_token: 'tok' },
      },
      error: null,
    });

    const res = await loginPost(
      makeJsonPost('https://aeromech-lexicon.vercel.app/api/auth/login', {
        email: 'aero@example.com',
        password: 'password123',
      }),
    );
    const json = (await res.json()) as { code?: string; error?: string };

    expect(res.status).toBe(403);
    expect(json.code).toBe('email_not_confirmed');
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('AUTH-02: maps Supabase "Email not confirmed" error to 403 + email_not_confirmed code', async () => {
    mockSignInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Email not confirmed', status: 400 },
    });

    const res = await loginPost(
      makeJsonPost('https://aeromech-lexicon.vercel.app/api/auth/login', {
        email: 'aero@example.com',
        password: 'password123',
      }),
    );
    const json = (await res.json()) as { code?: string };

    expect(res.status).toBe(403);
    expect(json.code).toBe('email_not_confirmed');
  });

  it('AUTH-03: allows login when email_confirmed_at is set', async () => {
    mockSignInWithPassword.mockResolvedValue({
      data: {
        user: {
          id: 'u1',
          email: 'aero@example.com',
          email_confirmed_at: '2026-12-24T00:00:00Z',
        },
        session: { access_token: 'tok' },
      },
      error: null,
    });

    const res = await loginPost(
      makeJsonPost('https://aeromech-lexicon.vercel.app/api/auth/login', {
        email: 'aero@example.com',
        password: 'password123',
      }),
    );
    const json = (await res.json()) as { ok?: boolean };

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('AUTH-04: signup signs out immediately if an unconfirmed session is returned', async () => {
    mockSignUp.mockResolvedValue({
      data: {
        user: { id: 'u2', email: 'new@example.com', email_confirmed_at: null },
        session: { access_token: 'unconfirmed-tok' },
      },
      error: null,
    });

    const res = await signupPost(
      makeJsonPost('https://aeromech-lexicon.vercel.app/api/auth/signup', {
        email: 'new@example.com',
        password: 'password123',
      }),
    );
    const json = (await res.json()) as { ok?: boolean; needsEmailConfirmation?: boolean };

    expect(res.status).toBe(201);
    expect(json.ok).toBe(true);
    expect(json.needsEmailConfirmation).toBe(true);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('AUTH-05: resend validates origin, email, passes emailRedirectTo, avoids enumeration, and surfaces 429', async () => {
    const csrfRes = await resendPost(
      makeJsonPost(
        'https://aeromech-lexicon.vercel.app/api/auth/resend',
        { email: 'aero@example.com' },
        'https://evil.example',
      ),
    );
    expect(csrfRes.status).toBe(403);

    const badEmailRes = await resendPost(
      makeJsonPost('https://aeromech-lexicon.vercel.app/api/auth/resend', { email: 'invalid' }),
    );
    expect(badEmailRes.status).toBe(400);

    mockResend.mockResolvedValueOnce({ error: { message: 'User not found', status: 400 } });
    const okRes = await resendPost(
      makeJsonPost('https://aeromech-lexicon.vercel.app/api/auth/resend', {
        email: 'maybe@example.com',
      }),
    );
    expect(okRes.status).toBe(200);
    expect(mockResend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'maybe@example.com',
      options: { emailRedirectTo: 'https://aeromech-lexicon.vercel.app/auth/confirm' },
    });

    mockResend.mockResolvedValueOnce({ error: { message: 'Email rate limit exceeded', status: 429 } });
    const limitRes = await resendPost(
      makeJsonPost('https://aeromech-lexicon.vercel.app/api/auth/resend', {
        email: 'aero@example.com',
      }),
    );
    expect(limitRes.status).toBe(429);
  });
});
