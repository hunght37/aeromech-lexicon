import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/LoginForm';
import { getCurrentUserSummary, isSupabaseMode } from '@/server/repo';

export const dynamic = 'force-dynamic';

const ERROR_MESSAGES: ReadonlyMap<string, string> = new Map([
  [
    'confirm_failed',
    'Liên kết xác nhận email không hợp lệ hoặc đã hết hạn. Vui lòng thử đăng nhập hoặc đăng ký lại.',
  ],
]);

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.JSX.Element> {
  if (!isSupabaseMode()) {
    redirect('/');
  }

  const user = await getCurrentUserSummary();
  if (user) {
    redirect('/');
  }

  const resolvedParams = await searchParams;
  const rawError = resolvedParams['error'];
  const errorKey = typeof rawError === 'string' ? rawError : '';
  const initialError = ERROR_MESSAGES.get(errorKey) ?? null;

  return <LoginForm initialError={initialError} />;
}
