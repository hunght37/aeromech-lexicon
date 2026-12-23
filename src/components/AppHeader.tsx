'use client';

import { motion } from 'framer-motion';
import {
  BookOpen,
  Compass,
  FileSpreadsheet,
  Library,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ThemeMode } from '@/core/types';
import { cn } from '@/lib/utils';

export type AppView = 'decks' | 'browser' | 'import' | 'study';

interface AppHeaderProps {
  activeView: AppView;
  theme: ThemeMode;
  totalDue: number;
  onNavigate: (view: Exclude<AppView, 'study'>) => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: Exclude<AppView, 'study'>;
  label: string;
  icon: typeof BookOpen;
}> = [
  { id: 'decks', label: 'Bộ thẻ', icon: BookOpen },
  { id: 'browser', label: 'Quản lý thẻ', icon: Library },
  { id: 'import', label: 'Nhập Excel', icon: FileSpreadsheet },
];

export function AppHeader({
  activeView,
  theme,
  totalDue,
  onNavigate,
  onToggleTheme,
  onOpenSettings,
}: AppHeaderProps): React.JSX.Element {
  const isDark = theme === 'dark';

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('decks')}
          className="flex items-center gap-2.5 text-left cursor-pointer group shrink-0"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-contrast transition-transform group-hover:scale-[1.03]">
            <Compass className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-serif text-base font-semibold tracking-tight text-ink whitespace-nowrap">
              AeroMech Lexicon
            </span>
            <span className="hidden text-[11px] text-muted sm:inline whitespace-nowrap">
              Cơ khí · Hàng không · SRS
            </span>
          </span>
        </button>

        <nav
          aria-label="Điều hướng chính"
          className="hidden items-center gap-1 rounded-xl border border-line bg-subtle/70 p-1 sm:flex"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id || (activeView === 'study' && item.id === 'decks');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={cn(
                  'relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                  active ? 'text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="lexicon-active-nav"
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                    className="absolute inset-0 rounded-lg bg-surface shadow-xs border border-line/70"
                  />
                ) : null}
                <Icon className="relative z-10 h-4 w-4" aria-hidden="true" />
                <span className="relative z-10">{item.label}</span>
                {item.id === 'decks' && totalDue > 0 ? (
                  <span className="relative z-10 ml-0.5 rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-accent tabular-nums">
                    {totalDue}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="icon-sm"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            title={isDark ? 'Giao diện sáng' : 'Giao diện tối'}
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={onOpenSettings}
            aria-label="Mở cài đặt học tập"
            title="Cài đặt"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Mobile navigation strip */}
      <nav
        aria-label="Điều hướng di động"
        className="flex border-t border-line bg-canvas px-2 py-1.5 sm:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id || (activeView === 'study' && item.id === 'decks');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                active
                  ? 'bg-surface text-ink border border-line shadow-xs'
                  : 'text-muted hover:text-ink',
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
