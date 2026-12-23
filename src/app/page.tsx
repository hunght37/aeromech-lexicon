import { redirect } from 'next/navigation';
import { LexiconApp } from '@/components/LexiconApp';
import { isAuthRequiredError } from '@/server/errors';
import { getActiveRepository, getCurrentUserSummary, isSupabaseMode } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function HomePage(): Promise<React.JSX.Element> {
  const supabaseMode = isSupabaseMode();
  let authUserEmail: string | null = null;

  if (supabaseMode) {
    const user = await getCurrentUserSummary();
    if (!user) {
      redirect('/login');
    }
    authUserEmail = user.email;
  }

  let initialBootstrap;
  try {
    const repo = await getActiveRepository();
    initialBootstrap = await repo.getBootstrap(Date.now());
  } catch (err) {
    if (supabaseMode && isAuthRequiredError(err)) {
      redirect('/login');
    }
    throw err;
  }

  return (
    <LexiconApp
      initialBootstrap={initialBootstrap}
      supabaseMode={supabaseMode}
      authUserEmail={authUserEmail}
    />
  );
}
