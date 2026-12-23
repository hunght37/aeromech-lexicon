'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  BootstrapSnapshot,
  Card,
  CardContentInput,
  CardFilters,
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

function applyThemeToDom(theme: ThemeMode): 'light' | 'dark' {
  const resolved = resolveTheme(theme);
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
  }
  return resolved;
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
  createCard: (input: CardContentInput & { deckId: string; suspended?: boolean }) => Promise<Card>;
  updateCard: (
    id: string,
    patch: Partial<CardContentInput> & { deckId?: string; suspended?: boolean },
  ) => Promise<Card>;
  deleteCard: (id: string) => Promise<void>;
  resetCard: (id: string) => Promise<Card>;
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

  const applySnapshot = useCallback((snap: BootstrapSnapshot) => {
    setDecks(snap.decks);
    setStats(snap.stats);
    setSettings(snap.settings);
    setAllTags(snap.allTags);
    setLatestUndo(snap.latestUndo);
  }, []);

  useEffect(() => {
    setResolvedTheme(applyThemeToDom(settings.theme));
    if (settings.theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      setResolvedTheme(applyThemeToDom('system'));
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [settings.theme]);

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
    async (input: CardContentInput & { deckId: string; suspended?: boolean }): Promise<Card> => {
      const res = await fetch('/api/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể thêm thẻ mới.'));
      const data = (await res.json()) as { card: Card };
      await refreshBootstrap();
      return data.card;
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
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể lưu cài đặt.'));
      const data = (await res.json()) as { settings: StudySettings };
      setSettings(data.settings);
      setResolvedTheme(applyThemeToDom(data.settings.theme));
      await refreshBootstrap();
      return data.settings;
    },
    [refreshBootstrap],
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
      deckId?: string;
      newDeckName?: string;
    }): Promise<ImportCommitResult> => {
      const fd = new FormData();
      fd.append('file', params.file);
      fd.append('sheetName', params.sheetName);
      fd.append('hasHeader', params.hasHeader ? 'true' : 'false');
      fd.append('mapping', JSON.stringify(params.mapping));
      fd.append('strategy', params.strategy);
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
      const res = await fetch('/api/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: jsonText,
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Không thể khôi phục bản sao lưu.'));
      const data = (await res.json()) as {
        deckCount: number;
        cardCount: number;
        logCount: number;
        bootstrap: BootstrapSnapshot;
      };
      applySnapshot(data.bootstrap);
      return {
        deckCount: data.deckCount,
        cardCount: data.cardCount,
        logCount: data.logCount,
      };
    },
    [applySnapshot],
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
