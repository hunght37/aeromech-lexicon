import { LexiconApp } from '@/components/LexiconApp';
import { getRepository } from '@/server/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default function HomePage(): React.JSX.Element {
  const initialBootstrap = getRepository().getBootstrap(Date.now());
  return <LexiconApp initialBootstrap={initialBootstrap} />;
}
