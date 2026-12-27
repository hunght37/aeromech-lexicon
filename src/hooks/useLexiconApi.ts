'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createThemeSyncQueue, type ThemeSyncQueue } from '@/core/theme-queue';
import type {
  BootstrapSnapshot,
  BulkCardAction,
  BulkCardActionResult,
  Card,
  CardContentInput,
  CardFilters,
  CardType,
  CreateCardResult,
  DeckWithStats,
  DuplicateStrategy,
  ImportCommitResult,
  ImportPreviewResponse,
  Rating,
  StatsSummary,
  StudyQueueResult,
  StudySettings,
  ThemeMode,
  UndoSummary,
} from '@/core/types';
import { VALID_CARD_TYPES } from '@/core/validation';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  if (res.status === 401 && typeof window !== 'undefined') {
    window.location.assign('/login');
    return 'Phiên đăng nhập đã hết hạn. Đang chuyển tới trang đăng nhập…';
  }
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data.error === 'string' && data.error.trim().length > 0) {
      return data.error;
    }
  } catch {
    // Keep fallback error text.
  }
  return fallback;
}

function resolveTheme(theme: ThemeMode): 'light' | 'dark' {
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export interface UseLexiconApiResult {
  decks: DeckWithStats[];
  stats: StatsSummary;
  settings: StudySettings;
  resolvedTheme: 'light' | 'dark';
  allTags: string[];
  latestUndo: UndoSummary | null;
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: string) => void;
  refreshBootstrap: () => Promise<BootstrapSnapshot>;
  createDeck: (input: { name: string; description: string }) => Promise<DeckWithStats>;
  updateDeck: (id: string, patch: { name?: string; description?: string }) => Promise<DeckWithStats>;
  deleteDeck: (id: string) => Promise<void>;
  fetchCards: (filters: CardFilters, signal?: AbortSignal) => Promise<Card[]>;
  createCard: (
    input: CardContentInput & {
      deckId: string;
      suspended?: boolean;
      autoCreateMissingTypes?: boolean;
    },
  ) => Promise<CreateCardResult>;
  updateCard: (
    id: string,
    patch: Partial<CardContentInput> & { deckId?: string; suspended?: boolean },
  ) => Promise<Card>;
  deleteCard: (id: string) => Promise<void>;
  resetCard: (id: string) => Promise<Card>;
  bulkCardAction: (action: BulkCardAction) => Promise<BulkCardActionResult>;
  fetchStudyQueue: (
    deckId?: string,
    includeFuture?: boolean,
  ) => Promise<StudyQueueResult & { latestUndo: UndoSummary | null }>;
  submitReview: (
    cardId: string,
    rating: Rating,
  ) => Promise<{ card: Card; stats: StatsSummary; latestUndo: UndoSummary }>;
  undoLastReview: (options?: {
    logId?: string;
    deckId?: string;
  }) => Promise<{
    restoredCard: Card;
    undoneLogId: string;
    latestUndo: UndoSummary | null;
    stats: StatsSummary;
  }>;
  updateSettings: (patch: Partial<StudySettings>) => Promise<StudySettings>;
  previewImport: (formData: FormData) => Promise<ImportPreviewResponse>;
  commitImport: (params: {
    file: File;
    sheetName: string;
    hasHeader: boolean;
    mapping: Array<string | null>;
    strategy: DuplicateStrategy;
    cardTypes?: readonly CardType[];
    deckId?: string;
    newDeckName?: string;
  }) => Promise<ImportCommitResult>;
  restoreBackup: (jsonText: string) => Promise<{ deckCount: number; cardCount: number; logCount: number }>;
  resetSeed: () => Promise<void>;
}

export function useLexiconApi(initial: BootstrapSnapshot): UseLexiconApiResult {
  const [decks, setDecks] = useState<DeckWithStats[]>(initial.decks);
  const [stats, setStats] = useState<StatsSummary>(initial.stats);
  const [settings, setSettings] = useState<StudySettings>(initial.settings);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(
    initial.settings.theme === 'dark' ? 'dark' : 'light',
  );
  const [allTags, setAllTags] = useState<string[]>(initial.allTags);
  const [latestUndo, setLatestUndo] = useState<UndoSummary | null>(initial.latestUndo);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const settingsRef = useRef<StudySettings>(initial.settings);
  const resolvedThemeRef = useRef<'light' | 'dark'>(
    initial.settings.theme === 'dark' ? 'dark' : 'light',
  );
  const handledThemeRef = useRef<ThemeMode | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const activeViewTransitionRef = useRef<{ skipTransition?: () => void } | null>(null);
  const mountedRef = useRef(true);
  const themeQueueRef = useRef<ThemeSyncQueue<{ settings: StudySettings }> | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const applyThemeWithTransition = useCallback(
    (theme: ThemeMode, animate: boolean = false): 'light' | 'dark' => {
      const resolved = resolveTheme(theme);
      handledThemeRef.current = theme;
      resolvedThemeRef.current = resolved;
      if (typeof document !== 'undefined') {
        const root = document.documentElement;
        const prefersReduced =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const skipActiveTransition = (): void => {
          const active = activeViewTransitionRef.current;
          if (active !== null) {
            activeViewTransitionRef.current = null;
            try {
              active.skipTransition?.();
            } catch {
              // Ignore errors if the transition has already completed.
            }
          }
        };

        if (!animate || prefersReduced) {
          skipActiveTransition();
          if (transitionTimerRef.current !== null) {
            window.clearTimeout(transitionTimerRef.current);
            transitionTimerRef.current = null;
          }
          root.classList.remove('theme-transitioning');
          root.classList.toggle('dark', resolved === 'dark');
          return resolved;
        }

        const startVt = (document as { startViewTransition?: Document['startViewTransition'] })
          .startViewTransition;
        if (typeof startVt === 'function') {
          skipActiveTransition();
          if (transitionTimerRef.current !== null) {
            window.clearTimeout(transitionTimerRef.current);
            transitionTimerRef.current = null;
          }
          root.classList.remove('theme-transitioning');
          try {
            const transition = startVt.call(document, () => {
              if (!mountedRef.current) return;
              root.classList.toggle('dark', resolvedThemeRef.current === 'dark');
            });
            const handle: { skipTransition?: () => void } = transition;
            activeViewTransitionRef.current = handle;
            void transition.ready.catch(() => {});
            void transition.finished
              .catch(() => {})
              .finally(() => {
                if (activeViewTransitionRef.current === handle) {
                  activeViewTransitionRef.current = null;
                }
              });
            return resolved;
          } catch {
            // Fall through to lightweight root CSS transition fallback.
          }
        }

        skipActiveTransition();
        if (transitionTimerRef.current !== null) {
          window.clearTimeout(transitionTimerRef.current);
        }
        root.classList.add('theme-transitioning');
        root.classList.toggle('dark', resolved === 'dark');
        transitionTimerRef.current = window.setTimeout(() => {
          root.classList.remove('theme-transitioning');
          transitionTimerRef.current = null;
        }, 200);
      }
      return resolved;
    },
    [],
  );

  const getThemeQueue = useCallback((): ThemeSyncQueue<{ settings: StudySettings }> => {
    if (themeQueueRef.current === null) {
      themeQueueRef.current = createThemeSyncQueue<{ settings: StudySettings }>({
        initialTheme: settingsRef.current.theme,
        send: async (theme) => {
          const res = await fetch('/api/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ theme }),
          });
          if (!res.ok) throw new Error(await readApiError(res, 'Không thể lưu cài đặt.'));
          return (await res.json()) as { settings: StudySettings };
        },
        extractTheme: (value) => value.settings.theme,
        onConfirmed: ({ theme, value, isLatest }) => {
          if (isLatest) {
            settingsRef.current = value.settings;
            setSettings(value.settings);
            const nextResolved = resolveTheme(theme);
            if (handledThemeRef.current !== theme || resolvedThemeRef.current !== nextResolved) {
              const applied = applyThemeWithTransition(theme, false);
              resolvedThemeRef.current = applied;
              setResolvedTheme(applied);
            }
          } else {
            setSettings((prev) => ({ ...value.settings, theme: prev.theme }));
          }
        },
        onRollback: (confirmedTheme) => {
          const applied = applyThemeWithTransition(confirmedTheme, false);
          resolvedThemeRef.current = applied;
          setResolvedTheme(applied);
          setSettings((prev) =>
            prev.theme === confirmedTheme ? prev : { ...prev, theme: confirmedTheme },
          );
        },
      });
    }
    return themeQueueRef.current;
  }, [applyThemeWithTransition]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      const active = activeViewTransitionRef.current;
      activeViewTransitionRef.current = null;
      try {
        active?.skipTransition?.();
      } catch {
        // Ignore errors if the transition has already completed.
      }
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('theme-transitioning');
      }
    };
  }, []);

  const applySnapshot = useCallback(
    (snap: BootstrapSnapshot) => {
      const queue = getThemeQueue();
      setDecks(snap.decks);
      setStats(snap.stats);
      if (queue.isBusy()) {
        setSettings((prev) => ({ ...snap.settings, theme: prev.theme }));
      } else {
        queue.setConfirmedTheme(snap.settings.theme);
        settingsRef.current = snap.settings;
        setSettings(snap.settings);
      }
      setAllTags(snap.allTags);
      setLatestUndo(snap.latestUndo);
    },
    [getThemeQueue],
  );

  useEffect(() => {
    if (handledThemeRef.current !== settings.theme) {
      const applied = applyThemeWithTransition(settings.theme, false);
      resolvedThemeRef.current = applied;
      setResolvedTheme(applied);
    }
    if (settings.theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      const applied = applyThemeWithTransition('system', false);
      resolvedThemeRef.current = applied;
      setResolvedTheme(applied);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [settings.theme, applyThemeWithTransition]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, tone === 'error' ? 4800 : 3200);
  }, []);

  const refreshBootstrap = useCallback(async (): Promise<BootstrapSnapshot> => {
    const res = await fetch('/api/bootstrap', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(await readApiError(res, 'Không thể làm mới dữ liệu.'));
    }
    const snap = (await res.json()) as BootstrapSnapshot;
    applySnapshot(snap);
    return snap;
  }, [applySnapshot]);

  const createDeck = useCallback(
    async (input: { name: string; description: string }): Promise<DeckWithStats> => {
      const res = await fetch('/api/decks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể tạo bộ thẻ.'));
      const data = (await res.json()) as { deck: DeckWithStats };
      await refreshBootstrap();
      return data.deck;
    },
    [refreshBootstrap],
  );

  const updateDeck = useCallback(
    async (
      id: string,
      patch: { name?: string; description?: string },
    ): Promise<DeckWithStats> => {
      const res = await fetch(`/api/decks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể cập nhật bộ thẻ.'));
      const data = (await res.json()) as { deck: DeckWithStats };
      await refreshBootstrap();
      return data.deck;
    },
    [refreshBootstrap],
  );

  const deleteDeck = useCallback(
    async (id: string): Promise<void> => {
      const res = await fetch(`/api/decks/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể xóa bộ thẻ.'));
      await refreshBootstrap();
    },
    [refreshBootstrap],
  );

  const fetchCards = useCallback(
    async (filters: CardFilters, signal?: AbortSignal): Promise<Card[]> => {
      const params = new URLSearchParams();
      if (filters.deckId && filters.deckId !== 'all') params.set('deckId', filters.deckId);
      if (filters.search && filters.search.trim().length > 0) params.set('search', filters.search.trim());
      if (filters.state) params.set('state', filters.state);
      if (filters.cardType) params.set('cardType', filters.cardType);
      if (filters.suspended !== undefined) params.set('suspended', String(filters.suspended));
      if (filters.leech) params.set('leech', '1');
      if (filters.tag && filters.tag !== 'all') params.set('tag', filters.tag);
      const qs = params.toString();
      const res = await fetch(qs ? `/api/cards?${qs}` : '/api/cards', {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể tải danh sách thẻ.'));
      const data = (await res.json()) as { cards: Card[] };
      return data.cards;
    },
    [],
  );

  const createCard = useCallback(
    async (
      input: CardContentInput & {
        deckId: string;
        suspended?: boolean;
        autoCreateMissingTypes?: boolean;
      },
    ): Promise<CreateCardResult> => {
      const res = await fetch('/api/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể thêm thẻ mới.'));
      const data = (await res.json()) as {
        card: Card;
        createdCards?: Card[];
        skippedTypes?: unknown[];
      };
      const createdCards =
        Array.isArray(data.createdCards) && data.createdCards.length > 0
          ? data.createdCards
          : [data.card];
      const skippedTypes = Array.isArray(data.skippedTypes)
        ? data.skippedTypes.filter(
            (item): item is CardType => typeof item === 'string' && VALID_CARD_TYPES.has(item),
          )
        : [];
      await refreshBootstrap();
      return { card: data.card, createdCards, skippedTypes };
    },
    [refreshBootstrap],
  );

  const updateCard = useCallback(
    async (
      id: string,
      patch: Partial<CardContentInput> & { deckId?: string; suspended?: boolean },
    ): Promise<Card> => {
      const res = await fetch(`/api/cards/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể cập nhật thẻ.'));
      const data = (await res.json()) as { card: Card };
      await refreshBootstrap();
      return data.card;
    },
    [refreshBootstrap],
  );

  const deleteCard = useCallback(
    async (id: string): Promise<void> => {
      const res = await fetch(`/api/cards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể xóa thẻ.'));
      await refreshBootstrap();
    },
    [refreshBootstrap],
  );

  const resetCard = useCallback(
    async (id: string): Promise<Card> => {
      const res = await fetch(`/api/cards/${encodeURIComponent(id)}/reset`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể đặt lại tiến độ thẻ.'));
      const data = (await res.json()) as { card: Card };
      await refreshBootstrap();
      return data.card;
    },
    [refreshBootstrap],
  );

  const bulkCardAction = useCallback(
    async (action: BulkCardAction): Promise<BulkCardActionResult> => {
      const res = await fetch('/api/cards/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể thực hiện thao tác hàng loạt.'));
      const data = (await res.json()) as BulkCardActionResult;
      await refreshBootstrap();
      return data;
    },
    [refreshBootstrap],
  );

  const fetchStudyQueue = useCallback(
    async (
      deckId?: string,
      includeFuture: boolean = false,
    ): Promise<StudyQueueResult & { latestUndo: UndoSummary | null }> => {
      const params = new URLSearchParams();
      if (deckId) params.set('deckId', deckId);
      if (includeFuture) params.set('includeFuture', '1');
      const qs = params.toString();
      const res = await fetch(qs ? `/api/study/queue?${qs}` : '/api/study/queue', {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể tải hàng đợi ôn tập.'));
      const data = (await res.json()) as StudyQueueResult & { latestUndo: UndoSummary | null };
      setLatestUndo(data.latestUndo);
      return data;
    },
    [],
  );

  const submitReview = useCallback(
    async (
      cardId: string,
      rating: Rating,
    ): Promise<{ card: Card; stats: StatsSummary; latestUndo: UndoSummary }> => {
      const res = await fetch('/api/study/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardId, rating }),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể lưu kết quả ôn tập.'));
      const data = (await res.json()) as {
        card: Card;
        stats: StatsSummary;
        latestUndo: UndoSummary;
      };
      setStats(data.stats);
      setLatestUndo(data.latestUndo);
      return data;
    },
    [],
  );

  const undoLastReview = useCallback(
    async (options?: { logId?: string; deckId?: string }) => {
      const res = await fetch('/api/study/undo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options ?? {}),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể hoàn tác lượt ôn.'));
      const data = (await res.json()) as {
        restoredCard: Card;
        undoneLogId: string;
        latestUndo: UndoSummary | null;
        stats: StatsSummary;
      };
      setStats(data.stats);
      setLatestUndo(data.latestUndo);
      return data;
    },
    [],
  );

  const updateSettings = useCallback(
    async (patch: Partial<StudySettings>): Promise<StudySettings> => {
      const isThemeChange = patch.theme !== undefined;
      const isThemeOnly = isThemeChange && Object.keys(patch).every((k) => k === 'theme');
      const queue = getThemeQueue();

      if (isThemeOnly && patch.theme !== undefined) {
        const nextTheme = patch.theme;
        const shouldAnimate = resolveTheme(nextTheme) !== resolvedThemeRef.current;
        setSettings((prev) => (prev.theme === nextTheme ? prev : { ...prev, theme: nextTheme }));
        const applied = applyThemeWithTransition(nextTheme, shouldAnimate);
        resolvedThemeRef.current = applied;
        setResolvedTheme(applied);

        const result = await queue.enqueue(nextTheme);
        if (result.status === 'confirmed') {
          return result.value.settings;
        }
        return settingsRef.current;
      }

      if (!isThemeChange) {
        const res = await fetch('/api/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (!res.ok) throw new Error(await readApiError(res, 'Không thể lưu cài đặt.'));
        const data = (await res.json()) as { settings: StudySettings };
        if (queue.isBusy()) {
          setSettings((prev) => ({ ...data.settings, theme: prev.theme }));
        } else {
          queue.setConfirmedTheme(data.settings.theme);
          settingsRef.current = data.settings;
          setSettings(data.settings);
        }
        await refreshBootstrap();
        return data.settings;
      }

      // Mixed patch containing theme: optimistically update ONLY theme (R1B-01),
      // leaving other settings untouched until the server confirms.
      if (patch.theme !== undefined) {
        const nextTheme = patch.theme;
        const shouldAnimate = resolveTheme(nextTheme) !== resolvedThemeRef.current;
        if (settingsRef.current.theme !== nextTheme || shouldAnimate) {
          setSettings((prev) => (prev.theme === nextTheme ? prev : { ...prev, theme: nextTheme }));
          const applied = applyThemeWithTransition(nextTheme, shouldAnimate);
          resolvedThemeRef.current = applied;
          setResolvedTheme(applied);
        }
      }

      const barrierResult = await queue.runBarrier(
        async () => {
          const res = await fetch('/api/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
          });
          if (!res.ok) throw new Error(await readApiError(res, 'Không thể lưu cài đặt.'));
          return (await res.json()) as { settings: StudySettings };
        },
        {
          extractTheme: (value) => value.settings.theme,
          rollbackOnError: true,
        },
      );

      if (barrierResult.status === 'cancelled') {
        return settingsRef.current;
      }

      const data = barrierResult.value;
      if (queue.isBusy()) {
        setSettings((prev) => ({ ...data.settings, theme: prev.theme }));
      } else {
        settingsRef.current = data.settings;
        setSettings(data.settings);
        const serverTheme = data.settings.theme;
        const nextResolved = resolveTheme(serverTheme);
        if (handledThemeRef.current !== serverTheme || resolvedThemeRef.current !== nextResolved) {
          const applied = applyThemeWithTransition(serverTheme, false);
          resolvedThemeRef.current = applied;
          setResolvedTheme(applied);
        }
      }

      await refreshBootstrap();
      return data.settings;
    },
    [applyThemeWithTransition, getThemeQueue, refreshBootstrap],
  );

  const previewImport = useCallback(async (formData: FormData): Promise<ImportPreviewResponse> => {
    const res = await fetch('/api/import/preview', {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new Error(await readApiError(res, 'Không thể đọc tệp bảng tính.'));
    return (await res.json()) as ImportPreviewResponse;
  }, []);

  const commitImport = useCallback(
    async (params: {
      file: File;
      sheetName: string;
      hasHeader: boolean;
      mapping: Array<string | null>;
      strategy: DuplicateStrategy;
      cardTypes?: readonly CardType[];
      deckId?: string;
      newDeckName?: string;
    }): Promise<ImportCommitResult> => {
      const fd = new FormData();
      fd.append('file', params.file);
      fd.append('sheetName', params.sheetName);
      fd.append('hasHeader', params.hasHeader ? 'true' : 'false');
      fd.append('mapping', JSON.stringify(params.mapping));
      fd.append('strategy', params.strategy);
      if (params.cardTypes !== undefined) {
        fd.append('cardTypes', JSON.stringify(params.cardTypes));
      }
      if (params.newDeckName && params.newDeckName.trim().length > 0) {
        fd.append('newDeckName', params.newDeckName.trim());
      } else if (params.deckId) {
        fd.append('deckId', params.deckId);
      }
      const res = await fetch('/api/import/commit', {
        method: 'POST',
        body: fd,
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể nhập dữ liệu từ Excel.'));
      const data = (await res.json()) as ImportCommitResult;
      await refreshBootstrap();
      return data;
    },
    [refreshBootstrap],
  );

  const restoreBackup = useCallback(
    async (
      jsonText: string,
    ): Promise<{ deckCount: number; cardCount: number; logCount: number }> => {
      const queue = getThemeQueue();
      const barrierResult = await queue.runBarrier(
        async () => {
          const res = await fetch('/api/backup/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: jsonText,
          });
          if (!res.ok) throw new Error(await readApiError(res, 'Không thể khôi phục bản sao lưu.'));
          return (await res.json()) as {
            deckCount: number;
            cardCount: number;
            logCount: number;
            bootstrap: BootstrapSnapshot;
          };
        },
        {
          extractTheme: (value) => value.bootstrap.settings.theme,
        },
      );

      if (barrierResult.status === 'cancelled') {
        throw new Error('Thao tác khôi phục đã bị thay thế bởi yêu cầu mới hơn.');
      }

      const data = barrierResult.value;
      const restoredTheme = data.bootstrap.settings.theme;
      applySnapshot(data.bootstrap);
      if (!queue.isBusy()) {
        const applied = applyThemeWithTransition(restoredTheme, false);
        resolvedThemeRef.current = applied;
        setResolvedTheme(applied);
      }
      return {
        deckCount: data.deckCount,
        cardCount: data.cardCount,
        logCount: data.logCount,
      };
    },
    [applySnapshot, applyThemeWithTransition, getThemeQueue],
  );

  const resetSeed = useCallback(async (): Promise<void> => {
    const res = await fetch('/api/reset-seed', { method: 'POST' });
    if (!res.ok) throw new Error(await readApiError(res, 'Không thể khôi phục dữ liệu mẫu.'));
    const data = (await res.json()) as { bootstrap: BootstrapSnapshot };
    applySnapshot(data.bootstrap);
  }, [applySnapshot]);

  return {
    decks,
    stats,
    settings,
    resolvedTheme,
    allTags,
    latestUndo,
    toasts,
    pushToast,
    dismissToast,
    refreshBootstrap,
    createDeck,
    updateDeck,
    deleteDeck,
    fetchCards,
    createCard,
    updateCard,
    deleteCard,
    resetCard,
    bulkCardAction,
    fetchStudyQueue,
    submitReview,
    undoLastReview,
    updateSettings,
    previewImport,
    commitImport,
    restoreBackup,
    resetSeed,
  };
}
