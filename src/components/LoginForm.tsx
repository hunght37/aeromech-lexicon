'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { MotionConfig, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type AuthMode = 'login' | 'signup';

interface LoginFormProps {
  initialError?: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function LoginForm({ initialError = null }: LoginFormProps): React.JSX.Element {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(null);
  const [canResend, setCanResend] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  function switchMode(next: AuthMode): void {
    setMode(next);
    setError(null);
    setNotice(null);
    setCanResend(false);
  }

  async function handleResendConfirmation(): Promise<void> {
    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmedEmail)) {
      setError('Vui lòng nhập đúng địa chỉ email cần gửi lại xác nhận.');
      return;
    }
    if (resending || resendCooldown > 0) return;

    setResending(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/auth/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      let payload: { error?: unknown; message?: unknown } = {};
      try {
        payload = (await res.json()) as { error?: unknown; message?: unknown };
      } catch {
        // Fallback messages below handle non-JSON errors.
      }
      if (!res.ok) {
        setError(
          typeof payload.error === 'string' && payload.error.trim().length > 0
            ? payload.error
            : 'Không thể gửi lại email xác nhận. Vui lòng thử lại sau.',
        );
        return;
      }
      setNotice(
        typeof payload.message === 'string' && payload.message.trim().length > 0
          ? payload.message
          : 'Email xác nhận mới đã được gửi. Vui lòng kiểm tra hộp thư.',
      );
      setResendCooldown(60);
    } catch {
      setError('Không thể kết nối tới máy chủ để gửi lại email xác nhận.');
    } finally {
      setResending(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmedEmail)) {
      setError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    if (mode === 'signup') {
      if (password.length < 8) {
        setError('Mật khẩu phải có ít nhất 8 ký tự.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu xác nhận không khớp.');
        return;
      }
    } else if (!password) {
      setError('Vui lòng nhập mật khẩu.');
      return;
    }

    setSubmitting(true);
    setCanResend(false);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });

      let payload: {
        error?: unknown;
        code?: unknown;
        needsEmailConfirmation?: unknown;
      } = {};
      try {
        payload = (await res.json()) as {
          error?: unknown;
          code?: unknown;
          needsEmailConfirmation?: unknown;
        };
      } catch {
        // Keep empty payload so fallback message shows cleanly.
      }

      if (!res.ok) {
        if (payload.code === 'email_not_confirmed') {
          setCanResend(true);
        }
        setError(
          typeof payload.error === 'string' && payload.error.trim().length > 0
            ? payload.error
            : mode === 'login'
              ? 'Không thể đăng nhập. Vui lòng thử lại.'
              : 'Không thể tạo tài khoản. Vui lòng thử lại.',
        );
        return;
      }

      if (mode === 'signup' && payload.needsEmailConfirmation === true) {
        setNotice(
          'Đăng ký thành công. Vui lòng kiểm tra hộp thư Gmail (kể cả mục Spam/Quảng cáo) và nhấn liên kết xác nhận trước khi đăng nhập.',
        );
        setPassword('');
        setConfirmPassword('');
        setMode('login');
        setCanResend(true);
        setResendCooldown(60);
        return;
      }

      router.push('/');
      router.refresh();
    } catch {
      setError('Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md space-y-6"
        >
          <div className="flex flex-col items-center text-center gap-2.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-accent-contrast shadow-xs">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
                AeroMech Lexicon
              </h1>
              <p className="mt-1 text-xs text-muted">
                Cơ khí · Hàng không – Vũ trụ · Ôn tập ngắt quãng SM-2
              </p>
            </div>
          </div>

          <Card>
            <CardHeader className="pb-4">
              <div
                role="tablist"
                aria-label="Chọn hình thức xác thực"
                className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-subtle/80 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => switchMode('login')}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer',
                    mode === 'login'
                      ? 'bg-surface text-ink shadow-xs border border-line/70'
                      : 'text-muted hover:text-ink',
                  )}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => switchMode('signup')}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer',
                    mode === 'signup'
                      ? 'bg-surface text-ink shadow-xs border border-line/70'
                      : 'text-muted hover:text-ink',
                  )}
                >
                  Đăng ký
                </button>
              </div>
              <CardTitle className="pt-3 font-serif text-lg">
                {mode === 'login' ? 'Tiếp tục phiên học của bạn' : 'Tạo tài khoản học tập mới'}
              </CardTitle>
              <CardDescription>
                {mode === 'login'
                  ? 'Dữ liệu bộ thẻ, công thức KaTeX và lịch sử ôn tập được đồng bộ riêng cho từng tài khoản.'
                  : 'Tài khoản mới được nạp sẵn 2 bộ thẻ mẫu Cơ khí & Hàng không gồm 16 thuật ngữ.'}
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-again/30 bg-again-soft px-3 py-2.5 text-xs text-again leading-relaxed"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                ) : null}

                {notice ? (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-good/30 bg-good-soft px-3 py-2.5 text-xs text-good leading-relaxed"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{notice}</span>
                  </div>
                ) : null}

                {canResend ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-subtle/60 px-3 py-2 text-xs">
                    <span className="text-muted">Chưa nhận được email xác nhận?</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={resending || resendCooldown > 0}
                      onClick={() => void handleResendConfirmation()}
                      className="h-7 shrink-0 px-2.5 text-xs"
                    >
                      <RefreshCw
                        className={cn('h-3.5 w-3.5', resending && 'animate-spin')}
                        aria-hidden="true"
                      />
                      <span>
                        {resending
                          ? 'Đang gửi…'
                          : resendCooldown > 0
                            ? `Gửi lại (${resendCooldown}s)`
                            : 'Gửi lại email'}
                      </span>
                    </Button>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="auth-email">Email</Label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                      aria-hidden="true"
                    />
                    <Input
                      id="auth-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="ban@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={submitting}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="auth-password">
                    Mật khẩu{mode === 'signup' ? ' (tối thiểu 8 ký tự)' : ''}
                  </Label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                      aria-hidden="true"
                    />
                    <Input
                      id="auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      placeholder={mode === 'login' ? 'Nhập mật khẩu' : 'Ít nhất 8 ký tự'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={submitting}
                      minLength={mode === 'signup' ? 8 : undefined}
                      className="pl-9 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:text-ink cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {mode === 'signup' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-confirm-password">Xác nhận mật khẩu</Label>
                    <div className="relative">
                      <Lock
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                        aria-hidden="true"
                      />
                      <Input
                        id="auth-confirm-password"
                        name="confirmPassword"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Nhập lại mật khẩu"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        disabled={submitting}
                        className="pl-9"
                        required
                      />
                    </div>
                  </div>
                ) : null}

                <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>{mode === 'login' ? 'Đang đăng nhập…' : 'Đang tạo tài khoản…'}</span>
                    </>
                  ) : (
                    <>
                      <span>{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <p className="text-center text-xs text-muted">
            Xác thực bảo mật qua cookie HttpOnly · Lưu trữ đám mây bằng Supabase Postgres
          </p>
        </motion.div>
      </div>
    </MotionConfig>
  );
}
