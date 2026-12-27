'use client';

import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AppHeader, type AppView } from '@/components/AppHeader';
import { CardBrowser } from '@/components/CardBrowser';
import { DeckDashboard } from '@/components/DeckDashboard';
import { ImportWizard } from '@/components/ImportWizard';
import { SettingsModal } from '@/components/SettingsModal';
import { StudySession } from '@/components/StudySession';
import { ToastHost } from '@/components/ToastHost';
import { ALL_DECKS_ID, type BootstrapSnapshot, type DeckWithStats } from '@/core/types';
import { useLexiconApi } from '@/hooks/useLexiconApi';

interface LexiconAppProps {
  initialBootstrap: BootstrapSnapshot;
  supabaseMode?: boolean;
  authUserEmail?: string | null;
}

export function LexiconApp({
  initialBootstrap,
  supabaseMode = false,
  authUserEmail = null,
}: LexiconAppProps): React.JSX.Element {
  const api = useLexiconApi(initialBootstrap);
  const [activeView, setActiveView] = useState<AppView>('decks');
  const [studyDeckId, setStudyDeckId] = useState<string | null>(null);
  const [browserDeckId, setBrowserDeckId] = useState<string>('all');
  const [importDeckId, setImportDeckId] = useState<string | undefined>(undefined);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const themeToggleSeqRef = useRef(0);

  const studyDeck = useMemo<DeckWithStats | null>(() => {
    if (!studyDeckId) return null;
    if (studyDeckId === ALL_DECKS_ID) {
      if (api.decks.length === 0) return null;
      const stats = {
        total: 0,
        dueNow: 0,
        learningDue: 0,
        reviewDue: 0,
        newCount: 0,
        mastered: 0,
        suspended: 0,
        leechCount: 0,
      };
      for (const d of api.decks) {
        stats.total += d.stats.total;
        stats.dueNow += d.stats.dueNow;
        stats.learningDue += d.stats.learningDue;
        stats.reviewDue += d.stats.reviewDue;
        stats.newCount += d.stats.newCount;
        stats.mastered += d.stats.mastered;
        stats.suspended += d.stats.suspended;
        stats.leechCount += d.stats.leechCount;
      }
      return {
        id: ALL_DECKS_ID,
        name: 'Tất cả bộ thẻ',
        description: 'Ôn tập kết hợp toàn bộ các bộ thẻ',
        createdAt: 0,
        updatedAt: 0,
        stats,
      };
    }
    return api.decks.find((d) => d.id === studyDeckId) ?? null;
  }, [studyDeckId, api.decks]);

  function handleNavigate(view: Exclude<AppView, 'study'>): void {
    setActiveView(view);
    if (view !== 'decks') setStudyDeckId(null);
    if (view === 'decks') {
      void api.refreshBootstrap().catch(() => {});
    }
  }

  function handleStartStudy(deckId: string): void {
    setStudyDeckId(deckId);
    setActiveView('study');
  }

  function handleExitStudy(): void {
    setStudyDeckId(null);
    setActiveView('decks');
    void api.refreshBootstrap().catch(() => {});
  }

  function handleOpenBrowser(deckId: string): void {
    setBrowserDeckId(deckId);
    setActiveView('browser');
  }

  function handleOpenImport(deckId?: string): void {
    setImportDeckId(deckId);
    setActiveView('import');
  }

  function handleToggleTheme(): void {
    const nextTheme = api.resolvedTheme === 'dark' ? 'light' : 'dark';
    const seq = themeToggleSeqRef.current + 1;
    themeToggleSeqRef.current = seq;
    void api
      .updateSettings({ theme: nextTheme })
      .then((saved) => {
        if (themeToggleSeqRef.current !== seq || saved.theme !== nextTheme) return;
        api.pushToast(
          nextTheme === 'dark' ? 'Đã bật giao diện tối.' : 'Đã bật giao diện sáng.',
          'info',
        );
      })
      .catch((err) => {
        if (themeToggleSeqRef.current !== seq) return;
        api.pushToast(
          err instanceof Error ? err.message : 'Không thể đổi giao diện.',
          'error',
        );
      });
  }

  function handleLogout(): void {
    setLoggingOut(true);
    void fetch('/api/auth/logout', { method: 'POST' })
      .then((res) => {
        if (!res.ok) {
          throw new Error('Không thể đăng xuất. Vui lòng thử lại.');
        }
        window.location.assign('/login');
      })
      .catch((err) => {
        setLoggingOut(false);
        api.pushToast(
          err instanceof Error ? err.message : 'Không thể đăng xuất.',
          'error',
        );
      });
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col">
        <AppHeader
          activeView={activeView}
          resolvedTheme={api.resolvedTheme}
          totalDue={api.stats.totalDue}
          supabaseMode={supabaseMode}
          authUserEmail={authUserEmail}
          loggingOut={loggingOut}
          onNavigate={handleNavigate}
          onToggleTheme={handleToggleTheme}
          onOpenSettings={() => setSettingsOpen(true)}
          onLogout={handleLogout}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView === 'study' && studyDeck ? `study-${studyDeck.id}` : activeView}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeView === 'study' && studyDeck ? (
                <StudySession
                  deck={studyDeck}
                  allDecks={api.decks}
                  defaultMode={api.settings.defaultStudyMode}
                  accent={api.settings.accent}
                  autoPlayAudio={api.settings.autoPlayAudio}
                  speechRate={api.settings.speechRate}
                  fetchStudyQueue={api.fetchStudyQueue}
                  submitReview={api.submitReview}
                  undoLastReview={api.undoLastReview}
                  updateCard={api.updateCard}
                  onExit={handleExitStudy}
                  onToast={api.pushToast}
                />
              ) : activeView === 'browser' ? (
                <CardBrowser
                  decks={api.decks}
                  allTags={api.allTags}
                  initialDeckId={browserDeckId}
                  fetchCards={api.fetchCards}
                  createCard={api.createCard}
                  updateCard={api.updateCard}
                  deleteCard={api.deleteCard}
                  resetCard={api.resetCard}
                  bulkCardAction={api.bulkCardAction}
                  onToast={api.pushToast}
                />
              ) : activeView === 'import' ? (
                <ImportWizard
                  decks={api.decks}
                  {...(importDeckId ? { initialDeckId: importDeckId } : {})}
                  previewImport={api.previewImport}
                  commitImport={api.commitImport}
                  onImportDone={(deckId) => {
                    setBrowserDeckId(deckId);
                    setActiveView('browser');
                  }}
                  onToast={api.pushToast}
                />
              ) : (
                <DeckDashboard
                  decks={api.decks}
                  stats={api.stats}
                  onStartStudy={handleStartStudy}
                  onOpenBrowser={handleOpenBrowser}
                  onOpenImport={handleOpenImport}
                  onCreateDeck={api.createDeck}
                  onUpdateDeck={api.updateDeck}
                  onDeleteDeck={api.deleteDeck}
                  createCard={api.createCard}
                  onToast={api.pushToast}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="border-t border-line/70 py-4 text-center text-xs text-muted">
          AeroMech Lexicon
        </footer>

        <SettingsModal
          open={settingsOpen}
          settings={api.settings}
          onClose={() => setSettingsOpen(false)}
          onSaveSettings={api.updateSettings}
          onRestoreBackup={api.restoreBackup}
          onResetSeed={api.resetSeed}
          onToast={api.pushToast}
        />

        <ToastHost toasts={api.toasts} onDismiss={api.dismissToast} />
      </div>
    </MotionConfig>
  );
}
