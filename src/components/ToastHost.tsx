'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastItem } from '@/hooks/useLexiconApi';
import { cn } from '@/lib/utils';

interface ToastHostProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps): React.JSX.Element {
  return (
    <div
      className="fixed bottom-4 right-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col gap-2 pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon =
            toast.tone === 'success'
              ? CheckCircle2
              : toast.tone === 'error'
                ? AlertCircle
                : Info;
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              role={toast.tone === 'error' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-surface px-3.5 py-2.5 text-sm shadow-lg',
                toast.tone === 'success' && 'border-good/35 text-ink',
                toast.tone === 'error' && 'border-again/40 text-ink',
                toast.tone === 'info' && 'border-line text-ink',
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  'mt-0.5 h-4 w-4 shrink-0',
                  toast.tone === 'success' && 'text-good',
                  toast.tone === 'error' && 'text-again',
                  toast.tone === 'info' && 'text-accent',
                )}
              />
              <span className="leading-snug">{toast.message}</span>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => onDismiss(toast.id)}
                className="ml-1 rounded p-0.5 text-muted hover:bg-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
