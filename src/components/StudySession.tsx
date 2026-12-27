'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Eye,
  Keyboard,
  Lightbulb,
  ListChecks,
  ListTodo,
  PauseCircle,
  Pencil,
  RotateCcw,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { CardFormModal } from '@/components/CardFormModal';
import { buildMcqOptions, type McqOption, type McqPoolEntry } from '@/core/mcq';
import { normalizeForCompare, splitListField } from '@/core/text';
import { isLeech, previewIntervals } from '@/core/srs';
import {
  buildTypedHint,
  checkTypedAnswer,
  type TypedAnswerResult,
  type TypedDiffStatus,
} from '@/core/typed-answer';
import { ALL_DECKS_ID, CARD_TYPE_META, MAX_CELL_LENGTH } from '@/core/types';
import type {
  Card,
  CardContentInput,
  CardType,
  DeckWithStats,
  PronunciationAccent,
  Rating,
  SpeechRate,
  StudyMode,
  StudyQueueResult,
  UndoSummary,
} from '@/core/types';
import { useSpeech } from '@/hooks/useSpeech';
import { cn } from '@/lib/utils';

interface StudySessionProps {
  deck: DeckWithStats;
  allDecks: readonly DeckWithStats[];
  defaultMode: StudyMode;
  accent: PronunciationAccent;
  autoPlayAudio: boolean;
  speechRate: SpeechRate;
  fetchStudyQueue: (
    deckId?: string,
    includeFuture?: boolean,
  ) => Promise<StudyQueueResult & { latestUndo: UndoSummary | null }>;
  submitReview: (
    cardId: string,
    rating: Rating,
  ) => Promise<{ card: Card; latestUndo: UndoSummary }>;
  undoLastReview: (options?: {
    logId?: string;
    deckId?: string;
  }) => Promise<{ restoredCard: Card; undoneLogId: string; latestUndo: UndoSummary | null }>;
  updateCard: (
    id: string,
    patch: Partial<CardContentInput> & { deckId?: string; suspended?: boolean },
  ) => Promise<Card>;
  onExit: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type StudyOverride = 'card' | 'reverse' | 'typed' | 'mcq';
type EffectiveView = 'standard' | 'reverse' | 'typed' | 'mcq_en_vi' | 'mcq_vi_en';
type McqView = 'mcq_en_vi' | 'mcq_vi_en';
type StudyQueueState = StudyQueueResult & { latestUndo: UndoSummary | null };

function removeCardFromQueueState(prev: StudyQueueState, cardId: string): StudyQueueState {
  const removed = prev.queue.find((item) => item.id === cardId);
  if (!removed) return prev;
  const nextQueue = prev.queue.filter((item) => item.id !== cardId);
  switch (removed.srs.state) {
    case 'new':
      return {
        ...prev,
        queue: nextQueue,
        newAvailableCount: Math.max(0, prev.newAvailableCount - 1),
      };
    case 'learning':
    case 'relearning':
      return {
        ...prev,
        queue: nextQueue,
        learningDueCount: Math.max(0, prev.learningDueCount - 1),
      };
    case 'review':
      return {
        ...prev,
        queue: nextQueue,
        reviewDueCount: Math.max(0, prev.reviewDueCount - 1),
      };
  }
}

function patchMcqPool(
  prevPool: McqPoolEntry[] | undefined,
  remainingQueue: readonly Card[],
  prevCard: Pick<Card, 'id' | 'deckId' | 'term' | 'meaningVi'> | null,
  nextCard: Pick<Card, 'id' | 'deckId' | 'term' | 'meaningVi' | 'suspended'> | null,
): McqPoolEntry[] | undefined {
  if (!prevPool || !prevCard) return prevPool;
  const oldNormTerm = normalizeForCompare(prevCard.term);
  const oldNormMeaning = normalizeForCompare(prevCard.meaningVi);
  const oldStillInQueue = remainingQueue.some(
    (item) =>
      item.id !== prevCard.id &&
      !item.suspended &&
      item.deckId === prevCard.deckId &&
      normalizeForCompare(item.term) === oldNormTerm &&
      normalizeForCompare(item.meaningVi) === oldNormMeaning,
  );
  const nextPool = oldStillInQueue
    ? [...prevPool]
    : prevPool.filter(
        (entry) =>
          !(
            entry.deckId === prevCard.deckId &&
            normalizeForCompare(entry.term) === oldNormTerm &&
            normalizeForCompare(entry.meaningVi) === oldNormMeaning
          ),
      );

  if (nextCard && !nextCard.suspended) {
    const newNormTerm = normalizeForCompare(nextCard.term);
    const newNormMeaning = normalizeForCompare(nextCard.meaningVi);
    if (newNormTerm && newNormMeaning) {
      const alreadyExists = nextPool.some(
        (entry) =>
          entry.deckId === nextCard.deckId &&
          normalizeForCompare(entry.term) === newNormTerm &&
          normalizeForCompare(entry.meaningVi) === newNormMeaning,
      );
      if (!alreadyExists) {
        nextPool.push({
          deckId: nextCard.deckId,
          term: nextCard.term.normalize('NFC').trim(),
          meaningVi: nextCard.meaningVi.normalize('NFC').trim(),
        });
      }
    }
  }
  return nextPool;
}

const MODE_OPTIONS: ReadonlyArray<{ id: StudyOverride; label: string }> = [
  { id: 'card', label: 'Theo thẻ' },
  { id: 'reverse', label: 'Đảo chiều' },
  { id: 'typed', label: 'Gõ từ' },
  { id: 'mcq', label: 'Trắc nghiệm' },
];

const CARD_TYPE_SHORT_LABEL = new Map<CardType, string>(
  CARD_TYPE_META.map((meta) => [meta.value, meta.shortLabelVi]),
);

const DIFF_CLASS: Record<TypedDiffStatus, string> = {
  match: 'text-good',
  wrong: 'rounded-xs bg-again-soft px-0.5 text-again line-through decoration-again',
  extra: 'rounded-xs bg-again-soft px-0.5 text-again line-through decoration-again',
  missing: 'rounded-xs bg-hard-soft px-0.5 text-hard underline decoration-hard underline-offset-2',
};

const DIFF_SR_LABEL: Record<TypedDiffStatus, string> = {
  match: '',
  wrong: ' (sai) ',
  extra: ' (dư) ',
  missing: ' (thiếu) ',
};

function renderDiffText(text: string, status: TypedDiffStatus): React.ReactNode {
  if (status === 'match' || !text.includes(' ')) {
    return text;
  }
  const pieces = text.split(' ');
  return pieces.map((piece, idx) => (
    <span key={idx}>
      {piece}
      {idx < pieces.length - 1 ? (
        <>
          <span aria-hidden="true">␣</span>
          <span className="sr-only">{' khoảng trắng '}</span>
        </>
      ) : null}
    </span>
  ));
}

function isMcqView(view: EffectiveView): view is McqView {
  return view === 'mcq_en_vi' || view === 'mcq_vi_en';
}

function cardTypeToView(cardType: CardType): EffectiveView {
  switch (cardType) {
    case 'reverse':
      return 'reverse';
    case 'typed':
      return 'typed';
    case 'mcq_en_vi':
      return 'mcq_en_vi';
    case 'mcq_vi_en':
      return 'mcq_vi_en';
    default:
      return 'standard';
  }
}

function resolveEffectiveView(override: StudyOverride, cardType: CardType): EffectiveView {
  if (override === 'card') return cardTypeToView(cardType);
  if (override === 'mcq') {
    return cardType === 'reverse' || cardType === 'mcq_vi_en' ? 'mcq_vi_en' : 'mcq_en_vi';
  }
  return override;
}

const RATING_META: ReadonlyArray<{
  rating: Rating;
  en: string;
  vi: string;
  keyHint: string;
  className: string;
}> = [
  {
    rating: 1,
    en: 'Again',
    vi: 'Quên',
    keyHint: '1',
    className:
      'border-again/35 bg-again-soft text-again hover:bg-again hover:text-white dark:hover:text-canvas',
  },
  {
    rating: 2,
    en: 'Hard',
    vi: 'Khó',
    keyHint: '2',
    className:
      'border-hard/35 bg-hard-soft text-hard hover:bg-hard hover:text-white dark:hover:text-canvas',
  },
  {
    rating: 3,
    en: 'Good',
    vi: 'Nhớ',
    keyHint: '3',
    className:
      'border-good/35 bg-good-soft text-good hover:bg-good hover:text-white dark:hover:text-canvas',
  },
  {
    rating: 4,
    en: 'Easy',
    vi: 'Dễ',
    keyHint: '4',
    className:
      'border-easy/35 bg-easy-soft text-easy hover:bg-easy hover:text-white dark:hover:text-canvas',
  },
];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return false;
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'button' || tag === 'a' || tag === 'summary';
}

function formatWaitLabel(dueAt: number, now: number): string {
  const diffSec = Math.max(0, Math.ceil((dueAt - now) / 1000));
  if (diffSec < 60) return `${diffSec} giây`;
  const diffMin = Math.ceil(diffSec / 60);
  return `${diffMin} phút`;
}

export function StudySession({
  deck,
  allDecks,
  defaultMode,
  accent,
  autoPlayAudio,
  speechRate,
  fetchStudyQueue,
  submitReview,
  undoLastReview,
  updateCard,
  onExit,
  onToast,
}: StudySessionProps): React.JSX.Element {
  const isAllDecks = deck.id === ALL_DECKS_ID;
  const queueDeckParam = isAllDecks ? undefined : deck.id;
  const deckNameById = useMemo(
    () => new Map<string, string>(allDecks.map((d) => [d.id, d.name])),
    [allDecks],
  );

  const [override, setOverride] = useState<StudyOverride>(() =>
    defaultMode === 'standard' ? 'card' : defaultMode,
  );
  const [queueState, setQueueState] = useState<StudyQueueState | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const [typedInput, setTypedInput] = useState('');
  const [typedResult, setTypedResult] = useState<TypedAnswerResult | null>(null);
  const [typedHint, setTypedHint] = useState('');
  const [hintLevel, setHintLevel] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [sessionReviewedCount, setSessionReviewedCount] = useState(0);
  const [includeFuture, setIncludeFuture] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const typedInputRef = useRef<HTMLInputElement | null>(null);
  const modeTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const skipTypedAutofocusRef = useRef(false);
  const editInFlightRef = useRef(false);
  const lastAutoPlayedKeyRef = useRef<string | null>(null);
  const speech = useSpeech(accent, speechRate);

  const resetCardTransientState = useCallback(() => {
    speech.stop();
    setRevealed(false);
    setTypedInput('');
    setTypedResult(null);
    setTypedHint('');
    setHintLevel(0);
    setSelectedOptionId(null);
  }, [speech.stop]);

  const loadQueue = useCallback(
    async (early: boolean = false) => {
      setLoading(true);
      try {
        const result = await fetchStudyQueue(queueDeckParam, early);
        setQueueState(result);
        lastAutoPlayedKeyRef.current = null;
        setNowTick(Date.now());
        resetCardTransientState();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Không thể tải hàng đợi học.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [queueDeckParam, fetchStudyQueue, onToast, resetCardTransientState],
  );

  useEffect(() => {
    void loadQueue(includeFuture);
  }, [loadQueue, includeFuture]);

  const currentCard: Card | null = queueState?.queue[0] ?? null;

  // Auto-refresh when waiting on a learning step.
  useEffect(() => {
    if (currentCard || !queueState?.nextLearningDueAt) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (queueState.nextLearningDueAt && now >= queueState.nextLearningDueAt) {
        void loadQueue(false);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [currentCard, queueState?.nextLearningDueAt, loadQueue]);

  const intervals = useMemo(() => {
    if (!currentCard) return null;
    return previewIntervals(currentCard.srs, nowTick);
  }, [currentCard, nowTick]);

  const effectiveView: EffectiveView = currentCard
    ? resolveEffectiveView(override, currentCard.cardType)
    : override === 'card'
      ? 'standard'
      : override === 'mcq'
        ? 'mcq_en_vi'
        : override;

  const currentCardId = currentCard?.id ?? null;
  const currentCardDeckId = currentCard?.deckId ?? null;
  const currentCardTerm = currentCard?.term ?? null;
  const currentCardMeaningVi = currentCard?.meaningVi ?? null;
  const mcqPool = queueState?.mcqPool;

  const mcqKey =
    currentCardId &&
    currentCardDeckId !== null &&
    currentCardTerm !== null &&
    currentCardMeaningVi !== null &&
    isMcqView(effectiveView)
      ? `${currentCardId}\u001f${currentCardDeckId}\u001f${currentCardTerm}\u001f${currentCardMeaningVi}\u001f${effectiveView}`
      : null;

  const [mcqState, setMcqState] = useState<{
    key: string;
    pool: readonly McqPoolEntry[] | undefined;
    options: McqOption[];
  } | null>(null);
  const revealedRef = useRef(revealed);
  const selectedOptionIdRef = useRef(selectedOptionId);

  useEffect(() => {
    revealedRef.current = revealed;
    selectedOptionIdRef.current = selectedOptionId;
  }, [revealed, selectedOptionId]);

  useEffect(() => {
    if (
      mcqKey === null ||
      currentCardDeckId === null ||
      currentCardTerm === null ||
      currentCardMeaningVi === null ||
      !isMcqView(effectiveView)
    ) {
      setMcqState(null);
      return;
    }
    setMcqState((prev) => {
      if (prev && prev.key === mcqKey) {
        if (prev.pool === mcqPool) return prev;
        if (revealedRef.current || selectedOptionIdRef.current !== null) return prev;
      }
      const nextOptions = buildMcqOptions(
        {
          deckId: currentCardDeckId,
          term: currentCardTerm,
          meaningVi: currentCardMeaningVi,
        },
        mcqPool ?? [],
        effectiveView === 'mcq_en_vi' ? 'en_vi' : 'vi_en',
      );
      return { key: mcqKey, pool: mcqPool, options: nextOptions };
    });
  }, [
    mcqKey,
    currentCardDeckId,
    currentCardTerm,
    currentCardMeaningVi,
    effectiveView,
    mcqPool,
  ]);

  const mcqReady = mcqKey !== null && mcqState?.key === mcqKey;
  const mcqOptions = mcqReady ? mcqState.options : [];

  const selectedMcqOption = useMemo(
    () => (selectedOptionId ? mcqOptions.find((opt) => opt.id === selectedOptionId) ?? null : null),
    [mcqOptions, selectedOptionId],
  );

  const hintPreview = useMemo(() => {
    if (!currentCard || effectiveView !== 'typed') return null;
    return buildTypedHint(currentCard.term, Math.max(1, hintLevel));
  }, [currentCard, effectiveView, hintLevel]);

  const activeHint = hintLevel > 0 ? hintPreview : null;
  const canRequestHint =
    hintPreview !== null &&
    hintPreview.totalMaskables > 0 &&
    (hintLevel === 0 || hintPreview.canRevealMore);

  useEffect(() => {
    setTypedInput('');
    setTypedResult(null);
    setTypedHint('');
    setHintLevel(0);
    setSelectedOptionId(null);
  }, [currentCardId, effectiveView]);

  useEffect(() => {
    skipTypedAutofocusRef.current = false;
  }, [currentCardId]);

  useEffect(() => {
    if (revealed) {
      skipTypedAutofocusRef.current = false;
      return;
    }
    if (!currentCardId || effectiveView !== 'typed') return;
    const raf = window.requestAnimationFrame(() => {
      if (skipTypedAutofocusRef.current) {
        skipTypedAutofocusRef.current = false;
        return;
      }
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      typedInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [currentCardId, effectiveView, revealed]);

  const submitTypedAnswer = useCallback(() => {
    if (!currentCard || revealed) return;
    if (typedInput.trim().length === 0) {
      setTypedHint('Nhập từ vựng hoặc bấm Hiện đáp án.');
      typedInputRef.current?.focus({ preventScroll: true });
      return;
    }
    setTypedResult(checkTypedAnswer(typedInput, currentCard.term));
    setTypedHint('');
    setRevealed(true);
  }, [currentCard, revealed, typedInput]);

  const handleCheckTypedAnswer = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      submitTypedAnswer();
    },
    [submitTypedAnswer],
  );

  const handleSelectMcqOption = useCallback(
    (opt: McqOption) => {
      if (!currentCard || revealed || busy) return;
      setSelectedOptionId(opt.id);
      setRevealed(true);
    },
    [currentCard, revealed, busy],
  );

  const handlePronounce = useCallback(() => {
    if (!currentCard) return;
    if (!speech.supported) {
      onToast('Trình duyệt hiện tại không hỗ trợ phát âm Web Speech API.', 'info');
      return;
    }
    const ok = speech.speak(currentCard.term, accent, speechRate);
    if (!ok) {
      onToast('Không thể phát âm từ vựng này trên thiết bị hiện tại.', 'info');
    }
  }, [currentCard, speech, accent, speechRate, onToast]);

  // Spoiler-safe, fail-silent automatic pronunciation on card/answer reveal transitions.
  useEffect(() => {
    if (!autoPlayAudio || !speech.supported || loading || !currentCard || editingCard !== null) {
      return;
    }
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
      return;
    }
    const isAllowedSide =
      ((effectiveView === 'standard' || effectiveView === 'mcq_en_vi') && !revealed) ||
      ((effectiveView === 'reverse' || effectiveView === 'typed' || effectiveView === 'mcq_vi_en') &&
        revealed);
    if (!isAllowedSide) {
      return;
    }
    const transitionKey = `${currentCard.id}:${effectiveView}:${revealed ? 'back' : 'front'}`;
    if (lastAutoPlayedKeyRef.current === transitionKey) {
      return;
    }
    lastAutoPlayedKeyRef.current = transitionKey;
    speech.speak(currentCard.term, accent, speechRate);
  }, [
    autoPlayAudio,
    speech.supported,
    speech.speak,
    loading,
    currentCard,
    editingCard,
    effectiveView,
    revealed,
    accent,
    speechRate,
  ]);

  const handleRequestHint = useCallback(() => {
    if (!currentCard || effectiveView !== 'typed' || revealed || !hintPreview) return;
    if (hintPreview.totalMaskables === 0) return;
    setHintLevel((prev) => {
      if (prev === 0) return 1;
      if (prev >= hintPreview.maxLevel) return prev;
      return prev + 1;
    });
  }, [currentCard, effectiveView, revealed, hintPreview]);

  const handleSaveEditedCard = useCallback(
    async (
      payload: CardContentInput & { deckId: string; suspended?: boolean },
      editingId: string | null,
    ): Promise<void> => {
      if (!editingId) return;
      if (busy || editInFlightRef.current) {
        throw new Error('Đang xử lý thao tác khác, vui lòng thử lại.');
      }
      const prevCard =
        editingCard && editingCard.id === editingId
          ? editingCard
          : queueState?.queue.find((item) => item.id === editingId) ?? null;

      editInFlightRef.current = true;
      setBusy(true);
      try {
        const updated = await updateCard(editingId, payload);
        const removedFromQueue = updated.suspended || (!isAllDecks && updated.deckId !== deck.id);

        if (removedFromQueue) {
          try {
            const refreshed = await fetchStudyQueue(queueDeckParam, includeFuture);
            setQueueState(refreshed);
            lastAutoPlayedKeyRef.current = null;
            setNowTick(Date.now());
            resetCardTransientState();
          } catch (refreshErr) {
            setQueueState((prev) => {
              if (!prev) return prev;
              const movedOutOfDeck = !isAllDecks && updated.deckId !== deck.id;
              const nextLatestUndo =
                prev.latestUndo && prev.latestUndo.cardId === updated.id
                  ? movedOutOfDeck
                    ? null
                    : { ...prev.latestUndo, term: updated.term, deckId: updated.deckId }
                  : prev.latestUndo;
              const nextState = removeCardFromQueueState(prev, updated.id);
              return {
                ...nextState,
                mcqPool: patchMcqPool(
                  prev.mcqPool,
                  nextState.queue,
                  prevCard,
                  updated.suspended ? null : updated,
                ),
                latestUndo: nextLatestUndo,
              };
            });
            lastAutoPlayedKeyRef.current = null;
            resetCardTransientState();
            onToast(
              refreshErr instanceof Error
                ? `Đã lưu thẻ nhưng không thể làm mới hàng đợi: ${refreshErr.message}`
                : 'Đã lưu thẻ nhưng không thể làm mới hàng đợi.',
              'error',
            );
            return;
          }
          onToast(
            updated.suspended
              ? `Đã lưu và tạm ẩn "${updated.term}".`
              : `Đã chuyển "${updated.term}" sang bộ thẻ khác.`,
            'info',
          );
          return;
        }

        const termOrMeaningChanged =
          prevCard !== null &&
          (updated.term !== prevCard.term || updated.meaningVi !== prevCard.meaningVi);
        const contentChanged =
          termOrMeaningChanged ||
          (prevCard !== null && updated.cardType !== prevCard.cardType);
        const shouldHideAnswer =
          isMcqView(effectiveView) ||
          (override === 'card' && prevCard !== null && updated.cardType !== prevCard.cardType);

        if (termOrMeaningChanged) {
          try {
            const refreshed = await fetchStudyQueue(queueDeckParam, includeFuture);
            setQueueState(refreshed);
            lastAutoPlayedKeyRef.current = null;
            setNowTick(Date.now());
            setTypedInput('');
            setTypedResult(null);
            setTypedHint('');
            setHintLevel(0);
            setSelectedOptionId(null);
            if (shouldHideAnswer) {
              setRevealed(false);
            }
          } catch (refreshErr) {
            setQueueState((prev) => {
              if (!prev) return prev;
              const nextQueue = prev.queue.map((item) => (item.id === updated.id ? updated : item));
              return {
                ...prev,
                queue: nextQueue,
                mcqPool: patchMcqPool(
                  prev.mcqPool,
                  nextQueue,
                  prevCard,
                  updated.suspended ? null : updated,
                ),
                latestUndo:
                  prev.latestUndo && prev.latestUndo.cardId === updated.id
                    ? { ...prev.latestUndo, term: updated.term, deckId: updated.deckId }
                    : prev.latestUndo,
              };
            });
            setTypedInput('');
            setTypedResult(null);
            setTypedHint('');
            setHintLevel(0);
            setSelectedOptionId(null);
            if (shouldHideAnswer) {
              setRevealed(false);
            }
            onToast(
              refreshErr instanceof Error
                ? `Đã lưu thẻ nhưng không thể làm mới hàng đợi: ${refreshErr.message}`
                : 'Đã lưu thẻ nhưng không thể làm mới hàng đợi.',
              'error',
            );
            return;
          }
          onToast(`Đã cập nhật thẻ "${updated.term}".`, 'success');
          return;
        }

        setQueueState((prev) => {
          if (!prev) return prev;
          const nextQueue = prev.queue.map((item) => (item.id === updated.id ? updated : item));
          const deckChanged = prevCard !== null && updated.deckId !== prevCard.deckId;
          return {
            ...prev,
            queue: nextQueue,
            mcqPool:
              isAllDecks && deckChanged
                ? patchMcqPool(prev.mcqPool, nextQueue, prevCard, updated)
                : prev.mcqPool,
            latestUndo:
              prev.latestUndo && prev.latestUndo.cardId === updated.id
                ? { ...prev.latestUndo, term: updated.term, deckId: updated.deckId }
                : prev.latestUndo,
          };
        });

        if (contentChanged) {
          setTypedInput('');
          setTypedResult(null);
          setTypedHint('');
          setHintLevel(0);
          setSelectedOptionId(null);
          if (shouldHideAnswer) {
            setRevealed(false);
          }
        }
        onToast(`Đã cập nhật thẻ "${updated.term}".`, 'success');
      } finally {
        editInFlightRef.current = false;
        setBusy(false);
      }
    },
    [
      busy,
      editingCard,
      queueState?.queue,
      updateCard,
      isAllDecks,
      deck.id,
      fetchStudyQueue,
      queueDeckParam,
      includeFuture,
      resetCardTransientState,
      onToast,
      override,
      effectiveView,
    ],
  );

  const handleSuspendCurrentCard = useCallback(async () => {
    if (!currentCard || busy) return;
    speech.stop();
    const suspendedTerm = currentCard.term;
    setBusy(true);
    let suspendedOk = false;
    try {
      await updateCard(currentCard.id, { suspended: true });
      suspendedOk = true;
      const refreshed = await fetchStudyQueue(queueDeckParam, includeFuture);
      setQueueState(refreshed);
      lastAutoPlayedKeyRef.current = null;
      setNowTick(Date.now());
      resetCardTransientState();
      onToast(`Đã tạm ẩn "${suspendedTerm}". Có thể mở lại trong Kho thẻ.`, 'info');
    } catch (err) {
      if (suspendedOk) {
        const suspendedId = currentCard.id;
        setQueueState((prev) => {
          if (!prev) return prev;
          const nextState = removeCardFromQueueState(prev, suspendedId);
          return {
            ...nextState,
            mcqPool: patchMcqPool(prev.mcqPool, nextState.queue, currentCard, null),
          };
        });
        lastAutoPlayedKeyRef.current = null;
        resetCardTransientState();
        onToast(
          err instanceof Error
            ? `Đã tạm ẩn "${suspendedTerm}" nhưng không thể làm mới hàng đợi: ${err.message}`
            : `Đã tạm ẩn "${suspendedTerm}" nhưng không thể làm mới hàng đợi.`,
          'error',
        );
      } else {
        onToast(err instanceof Error ? err.message : 'Không thể tạm ẩn thẻ.', 'error');
      }
    } finally {
      setBusy(false);
    }
  }, [
    currentCard,
    busy,
    speech.stop,
    updateCard,
    fetchStudyQueue,
    queueDeckParam,
    includeFuture,
    resetCardTransientState,
    onToast,
  ]);

  const handleRate = useCallback(
    async (rating: Rating) => {
      if (!currentCard || busy || !revealed) return;
      speech.stop();
      setBusy(true);
      try {
        await submitReview(currentCard.id, rating);
        setSessionReviewedCount((c) => c + 1);
        const refreshed = await fetchStudyQueue(queueDeckParam, includeFuture);
        setQueueState(refreshed);
        lastAutoPlayedKeyRef.current = null;
        setNowTick(Date.now());
        resetCardTransientState();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Không thể lưu kết quả ôn tập.', 'error');
      } finally {
        setBusy(false);
      }
    },
    [
      currentCard,
      busy,
      revealed,
      speech.stop,
      submitReview,
      fetchStudyQueue,
      queueDeckParam,
      includeFuture,
      onToast,
      resetCardTransientState,
    ],
  );

  const handleUndo = useCallback(async () => {
    if (busy || !queueState?.latestUndo) return;
    speech.stop();
    setBusy(true);
    try {
      const res = await undoLastReview(isAllDecks ? {} : { deckId: deck.id });
      setSessionReviewedCount((c) => Math.max(0, c - 1));
      const refreshed = await fetchStudyQueue(queueDeckParam, includeFuture);
      setQueueState(refreshed);
      lastAutoPlayedKeyRef.current = null;
      setNowTick(Date.now());
      resetCardTransientState();
      onToast(`Đã hoàn tác thẻ "${res.restoredCard.term}".`, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể hoàn tác lượt ôn.', 'error');
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    queueState?.latestUndo,
    speech.stop,
    undoLastReview,
    isAllDecks,
    deck.id,
    fetchStudyQueue,
    queueDeckParam,
    includeFuture,
    onToast,
    resetCardTransientState,
  ]);

  // Study view keyboard shortcuts (strictly guarded against form controls and open dialogs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      // Do not intercept while any Radix Dialog / AlertDialog / Select listbox is open.
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="listbox"]')) return;

      // Ignore keystrokes produced by an active IME composition (e.g. Vietnamese Telex).
      if (e.isComposing || e.keyCode === 229) return;

      const key = e.key.toLowerCase();

      if (!e.ctrlKey && !e.metaKey && !e.altKey && key === 'escape') {
        e.preventDefault();
        onExit();
        return;
      }

      if (isTypingTarget(e.target)) return;

      if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.altKey) {
        if (e.repeat) return;
        if (queueState?.latestUndo) {
          e.preventDefault();
          void handleUndo();
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (!currentCard) {
        if (key === 'z' && queueState?.latestUndo) {
          if (e.repeat) return;
          e.preventDefault();
          void handleUndo();
        }
        return;
      }

      if (key === 'z' && queueState?.latestUndo) {
        if (e.repeat) return;
        e.preventDefault();
        void handleUndo();
        return;
      }

      if (key === 'e' && !busy) {
        e.preventDefault();
        setEditingCard(currentCard);
        return;
      }

      if (key === 'h' && effectiveView === 'typed' && !revealed && canRequestHint && !busy) {
        if (e.repeat) return;
        e.preventDefault();
        handleRequestHint();
        return;
      }

      if (key === 'a') {
        if (e.repeat) return;
        if (effectiveView !== 'standard' && effectiveView !== 'mcq_en_vi' && !revealed) return;
        e.preventDefault();
        handlePronounce();
        return;
      }

      if (!revealed && isMcqView(effectiveView) && (key === '1' || key === '2' || key === '3' || key === '4')) {
        if (e.repeat) return;
        const idx = Number(key) - 1;
        const opt = mcqOptions[idx];
        if (opt && !busy) {
          e.preventDefault();
          handleSelectMcqOption(opt);
        }
        return;
      }

      if (!revealed && (key === ' ' || key === 'enter')) {
        if (e.repeat) return;
        if (isInteractiveControl(e.target)) return;
        if (effectiveView === 'typed') {
          if (key === 'enter') {
            e.preventDefault();
            submitTypedAnswer();
          }
          return;
        }
        e.preventDefault();
        setRevealed(true);
        return;
      }

      if (revealed && (key === '1' || key === '2' || key === '3' || key === '4')) {
        if (e.repeat) return;
        e.preventDefault();
        void handleRate(Number(key) as Rating);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentCard,
    revealed,
    effectiveView,
    busy,
    canRequestHint,
    mcqOptions,
    queueState?.latestUndo,
    submitTypedAnswer,
    handleSelectMcqOption,
    handleRequestHint,
    handleUndo,
    handlePronounce,
    handleRate,
    onExit,
  ]);

  const remainingTotal = queueState?.queue.length ?? 0;
  const sessionTotal = sessionReviewedCount + remainingTotal;
  const progressPct = sessionTotal > 0 ? Math.round((sessionReviewedCount / sessionTotal) * 100) : 100;

  const collocations = currentCard ? splitListField(currentCard.collocations) : [];
  const synonyms = currentCard ? splitListField(currentCard.synonyms) : [];
  const antonyms = currentCard ? splitListField(currentCard.antonyms) : [];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Top study toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="ghost" size="sm" onClick={onExit}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Quay lại</span>
          </Button>
          <span className="truncate font-serif text-base font-semibold text-ink">
            {deck.name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Study mode switcher */}
          <div
            role="tablist"
            aria-label="Chế độ học"
            className="inline-flex max-w-full flex-wrap items-center rounded-xl border border-line bg-subtle p-1"
          >
            {MODE_OPTIONS.map((opt, idx) => {
              const active = override === opt.id;
              return (
                <button
                  key={opt.id}
                  ref={(el) => {
                    modeTabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => {
                    skipTypedAutofocusRef.current = false;
                    setOverride(opt.id);
                    resetCardTransientState();
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.ctrlKey ||
                      e.metaKey ||
                      e.altKey ||
                      e.nativeEvent.isComposing ||
                      e.keyCode === 229
                    ) {
                      return;
                    }
                    let nextIdx: number | null = null;
                    if (e.key === 'ArrowLeft') {
                      nextIdx = (idx - 1 + MODE_OPTIONS.length) % MODE_OPTIONS.length;
                    } else if (e.key === 'ArrowRight') {
                      nextIdx = (idx + 1) % MODE_OPTIONS.length;
                    } else if (e.key === 'Home') {
                      nextIdx = 0;
                    } else if (e.key === 'End') {
                      nextIdx = MODE_OPTIONS.length - 1;
                    }
                    if (nextIdx === null) return;
                    e.preventDefault();
                    if (nextIdx === idx) return;
                    const target = MODE_OPTIONS[nextIdx];
                    if (!target) return;
                    const nextView: EffectiveView = resolveEffectiveView(
                      target.id,
                      currentCard?.cardType ?? 'basic',
                    );
                    skipTypedAutofocusRef.current = nextView === 'typed';
                    setOverride(target.id);
                    resetCardTransientState();
                    modeTabRefs.current[nextIdx]?.focus();
                  }}
                  className={cn(
                    'relative rounded-lg px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap sm:px-2.5 sm:text-xs',
                    active ? 'text-ink' : 'text-muted hover:text-ink',
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="lexicon-study-mode"
                      transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-surface border border-line/70 shadow-xs"
                    />
                  ) : null}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleUndo()}
            disabled={!queueState?.latestUndo || busy}
            title={
              queueState?.latestUndo
                ? `Hoàn tác "${queueState.latestUndo.term}" (Z)`
                : 'Chưa có lượt ôn nào để hoàn tác'
            }
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hoàn tác</span>
          </Button>
        </div>
      </div>

      {/* Queue counters & progress */}
      {queueState ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="text-easy font-medium">Mới: {queueState.newAvailableCount}</span>
              <span className="text-hard font-medium">
                Đang học: {queueState.learningDueCount}
              </span>
              <span className="text-good font-medium">
                Đến hạn: {queueState.reviewDueCount}
              </span>
            </div>
            <span className="font-mono tabular-nums">
              Đã ôn phiên này: {sessionReviewedCount}
            </span>
          </div>
          <Progress value={progressPct} aria-label={`Tiến độ phiên học: ${progressPct}%`} />
        </div>
      ) : null}

      {/* Main card area */}
      {loading && !queueState ? (
        <div className="flex h-72 items-center justify-center rounded-3xl border border-line bg-surface">
          <p className="text-sm text-muted">Đang chuẩn bị thẻ học...</p>
        </div>
      ) : currentCard ? (
        <div className="space-y-4">
          <AnimatePresence mode="wait">
            <motion.article
              key={`${currentCard.id}-${effectiveView}`}
              initial={{ opacity: 0, y: 10, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.992 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-3xl border border-line bg-surface p-6 shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)] sm:p-9"
            >
              {/* Card metadata row */}
              <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">
                    {currentCard.srs.state === 'new'
                      ? 'Thẻ mới'
                      : currentCard.srs.state === 'learning'
                        ? 'Đang học'
                        : currentCard.srs.state === 'relearning'
                          ? 'Học lại'
                          : 'Ôn tập'}
                  </Badge>
                  {isAllDecks && deckNameById.has(currentCard.deckId) ? (
                    <Badge variant="outline" className="max-w-44 truncate">
                      {deckNameById.get(currentCard.deckId)}
                    </Badge>
                  ) : null}
                  {override === 'card' && currentCard.cardType === 'reverse' ? (
                    <Badge variant="secondary">
                      <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                      <span>{CARD_TYPE_SHORT_LABEL.get('reverse')}</span>
                    </Badge>
                  ) : override === 'card' && currentCard.cardType === 'typed' ? (
                    <Badge variant="easy">
                      <Keyboard className="h-3 w-3" aria-hidden="true" />
                      <span>{CARD_TYPE_SHORT_LABEL.get('typed')}</span>
                    </Badge>
                  ) : override === 'card' && currentCard.cardType === 'mcq_en_vi' ? (
                    <Badge variant="default">
                      <ListChecks className="h-3 w-3" aria-hidden="true" />
                      <span>{CARD_TYPE_SHORT_LABEL.get('mcq_en_vi')}</span>
                    </Badge>
                  ) : override === 'card' && currentCard.cardType === 'mcq_vi_en' ? (
                    <Badge variant="hard">
                      <ListTodo className="h-3 w-3" aria-hidden="true" />
                      <span>{CARD_TYPE_SHORT_LABEL.get('mcq_vi_en')}</span>
                    </Badge>
                  ) : null}
                  {currentCard.pos ? <Badge variant="secondary">{currentCard.pos}</Badge> : null}
                  {isLeech(currentCard.srs) ? (
                    <Badge variant="again">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      <span>Khó nhớ ({currentCard.srs.lapses} lần quên)</span>
                    </Badge>
                  ) : null}
                </div>

                <div className="flex items-center gap-1">
                  {effectiveView === 'standard' || effectiveView === 'mcq_en_vi' || revealed ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handlePronounce}
                      aria-label={
                        speech.supported
                          ? `Phát âm từ ${currentCard.term}`
                          : 'Trình duyệt không hỗ trợ phát âm'
                      }
                      className="text-muted hover:text-ink"
                    >
                      {speech.supported ? (
                        <Volume2
                          className={cn('h-4 w-4', speech.speaking && 'text-accent')}
                          aria-hidden="true"
                        />
                      ) : (
                        <VolumeX className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span className="font-mono text-xs">{accent === 'en-GB' ? 'UK' : 'US'}</span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => setEditingCard(currentCard)}
                    aria-label="Sửa thẻ"
                    title="Sửa thẻ (E)"
                    className="text-muted hover:text-ink"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Sửa</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleSuspendCurrentCard()}
                    aria-label="Tạm ẩn thẻ"
                    title="Tạm ẩn thẻ"
                    className="text-muted hover:text-again"
                  >
                    <PauseCircle className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Tạm ẩn</span>
                  </Button>
                </div>
              </div>

              {/* Front prompt */}
              <div className="text-center py-4 sm:py-6">
                {effectiveView === 'standard' ? (
                  <>
                    <h2 className="font-serif text-3xl font-semibold tracking-tight text-ink sm:text-5xl break-words">
                      {currentCard.term}
                    </h2>
                    {currentCard.ipa ? (
                      <p className="mt-3 font-ipa text-lg text-muted">{currentCard.ipa}</p>
                    ) : null}
                  </>
                ) : effectiveView === 'reverse' ? (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                      Gợi ý nghĩa — Nhớ lại từ vựng
                    </p>
                    <h2 className="text-2xl font-semibold leading-snug text-ink sm:text-3xl">
                      {currentCard.meaningVi}
                    </h2>
                  </div>
                ) : isMcqView(effectiveView) ? (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                      {effectiveView === 'mcq_en_vi'
                        ? 'Chọn nghĩa tiếng Việt đúng'
                        : 'Chọn thuật ngữ tiếng Anh đúng'}
                    </p>
                    {effectiveView === 'mcq_en_vi' ? (
                      <>
                        <h2 className="font-serif text-3xl font-semibold tracking-tight text-ink sm:text-5xl break-words">
                          {currentCard.term}
                        </h2>
                        {currentCard.ipa ? (
                          <p className="mt-2 font-ipa text-lg text-muted">{currentCard.ipa}</p>
                        ) : null}
                      </>
                    ) : (
                      <h2 className="text-2xl font-semibold leading-snug text-ink sm:text-3xl break-words">
                        {currentCard.meaningVi}
                      </h2>
                    )}

                    <div
                      role="group"
                      aria-label="Các lựa chọn trắc nghiệm"
                      className={cn(
                        'mt-5 grid grid-cols-1 gap-2.5 text-left sm:grid-cols-2',
                        !mcqReady && 'min-h-[14rem] sm:min-h-[6.5rem]',
                      )}
                    >
                      {mcqOptions.map((opt, idx) => {
                        const isSelected = selectedOptionId === opt.id;
                        const isCorrectRevealed = revealed && opt.isCorrect;
                        const isWrongSelected = revealed && isSelected && !opt.isCorrect;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-disabled={revealed || busy || undefined}
                            tabIndex={revealed ? -1 : undefined}
                            onClick={() => {
                              if (revealed || busy) return;
                              handleSelectMcqOption(opt);
                            }}
                            className={cn(
                              'flex min-h-13 items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                              !revealed
                                ? 'border-line bg-surface text-ink hover:border-accent/50 hover:bg-accent-soft/40 cursor-pointer'
                                : isCorrectRevealed
                                  ? 'border-good bg-good-soft text-good cursor-default'
                                  : isWrongSelected
                                    ? 'border-again bg-again-soft text-again cursor-default'
                                    : 'border-line bg-subtle/40 text-muted cursor-default',
                            )}
                          >
                            <kbd
                              aria-hidden="true"
                              className={cn(
                                'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-medium',
                                !revealed
                                  ? 'border-line bg-subtle text-muted'
                                  : isCorrectRevealed
                                    ? 'border-good/40 bg-surface text-good'
                                    : isWrongSelected
                                      ? 'border-again/40 bg-surface text-again'
                                      : 'border-line bg-surface/60 text-muted',
                              )}
                            >
                              {idx + 1}
                            </kbd>
                            <span
                              className={cn(
                                'min-w-0 flex-1 break-words text-sm font-medium leading-snug',
                                effectiveView === 'mcq_vi_en' && 'font-serif text-base',
                              )}
                            >
                              {opt.label}
                            </span>
                            {isCorrectRevealed ? (
                              <>
                                <CheckCircle2
                                  className="h-4 w-4 shrink-0 text-good"
                                  aria-hidden="true"
                                />
                                <span className="sr-only"> (Đáp án đúng)</span>
                              </>
                            ) : isWrongSelected ? (
                              <>
                                <XCircle
                                  className="h-4 w-4 shrink-0 text-again"
                                  aria-hidden="true"
                                />
                                <span className="sr-only"> (Bạn chọn sai)</span>
                              </>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    {mcqReady && mcqOptions.length < 4 ? (
                      <p className="mt-2 text-xs text-muted">
                        Thư viện hiện chỉ có {mcqOptions.length} lựa chọn khác nhau cho thẻ này.
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                      Nhập chính xác từ vựng
                    </p>
                    <h2 className="text-2xl font-semibold leading-snug text-ink sm:text-3xl">
                      {currentCard.meaningVi}
                    </h2>
                    {!revealed ? (
                      <form
                        onSubmit={handleCheckTypedAnswer}
                        className="mx-auto max-w-md space-y-3 pt-2"
                      >
                        <Input
                          ref={typedInputRef}
                          value={typedInput}
                          onChange={(e) => {
                            setTypedInput(e.target.value);
                            if (typedHint) setTypedHint('');
                          }}
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          maxLength={MAX_CELL_LENGTH}
                          aria-label="Nhập chính xác từ vựng"
                          placeholder="Nhập từ vựng tiếng Anh..."
                          className="h-11 text-center font-mono text-base"
                        />
                        {typedHint ? (
                          <p className="text-xs font-medium text-hard" role="status">
                            {typedHint}
                          </p>
                        ) : null}
                        {activeHint ? (
                          <div
                            role="status"
                            aria-live="polite"
                            className="rounded-xl border border-line bg-subtle/50 px-3.5 py-2.5 text-center"
                          >
                            <p className="text-[11px] font-medium text-muted tabular-nums">
                              Gợi ý {activeHint.level}/{activeHint.maxLevel} (
                              {activeHint.revealedCount}/{activeHint.totalMaskables} ký tự)
                            </p>
                            <p className="mt-1 font-mono text-base tracking-[0.18em] text-accent whitespace-pre-wrap break-words">
                              {activeHint.hintText}
                            </p>
                          </div>
                        ) : null}
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <Button type="submit" size="lg" className="min-w-36 flex-1 sm:flex-none">
                            <span>Kiểm tra</span>
                            <span className="ml-1 rounded border border-accent-contrast/35 px-1.5 py-0.5 font-mono text-[11px]">
                              Enter
                            </span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="lg"
                            disabled={!canRequestHint || busy}
                            onClick={handleRequestHint}
                          >
                            <Lightbulb className="h-4 w-4" aria-hidden="true" />
                            <span>
                              {hintLevel === 0
                                ? 'Gợi ý'
                                : hintPreview && hintPreview.canRevealMore
                                  ? `Gợi ý (${hintLevel}/${hintPreview.maxLevel})`
                                  : 'Đã gợi ý tối đa'}
                            </span>
                            {canRequestHint ? (
                              <kbd className="ml-0.5 rounded border border-line bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-muted">
                                H
                              </kbd>
                            ) : null}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="lg"
                            onClick={() => {
                              setTypedResult(null);
                              setTypedHint('');
                              setRevealed(true);
                            }}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                            <span>Hiện đáp án</span>
                          </Button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Answer breakdown */}
              <AnimatePresence initial={false}>
                {revealed ? (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="mt-6 space-y-5"
                  >
                    <Separator />

                    {/* Typed answer verification banner */}
                    {effectiveView === 'typed' && typedResult !== null ? (
                      typedResult.isExact ? (
                        <div
                          role="status"
                          className="mx-auto max-w-lg rounded-2xl border border-good/35 bg-good-soft px-4 py-3 text-center text-good"
                        >
                          <div className="flex items-center justify-center gap-2 text-sm font-semibold">
                            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Chính xác</span>
                          </div>
                          {typedResult.caseDiffers ? (
                            <p className="mt-1 font-mono text-xs text-ink">
                              Dạng chuẩn: {typedResult.expected}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <div
                          role="status"
                          className="mx-auto max-w-lg space-y-2.5 rounded-2xl border border-again/35 bg-again-soft px-4 py-3 text-left"
                        >
                          <div className="flex items-center justify-center gap-2 text-sm font-semibold text-again">
                            <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Chưa chính xác</span>
                          </div>
                          <div className="space-y-1.5 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm">
                            <p className="break-words font-mono text-xs text-muted">
                              <span className="font-sans font-medium">Bạn nhập: </span>
                              <span className="text-ink">{typedResult.submitted}</span>
                            </p>
                            <p className="break-words font-mono text-sm leading-relaxed">
                              <span className="font-sans text-xs font-medium text-muted">
                                Đối chiếu:{' '}
                              </span>
                              {typedResult.diff.map((part, idx) => (
                                <span key={idx} className={DIFF_CLASS[part.status]}>
                                  {renderDiffText(part.text, part.status)}
                                  {DIFF_SR_LABEL[part.status] ? (
                                    <span className="sr-only">{DIFF_SR_LABEL[part.status]}</span>
                                  ) : null}
                                </span>
                              ))}
                            </p>
                          </div>
                        </div>
                      )
                    ) : null}

                    {/* MCQ verification banner */}
                    {isMcqView(effectiveView) && selectedMcqOption !== null ? (
                      selectedMcqOption.isCorrect ? (
                        <div
                          role="status"
                          aria-live="polite"
                          className="mx-auto max-w-lg rounded-2xl border border-good/35 bg-good-soft px-4 py-3 text-center text-good"
                        >
                          <div className="flex items-center justify-center gap-2 text-sm font-semibold">
                            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Chính xác</span>
                          </div>
                        </div>
                      ) : (
                        <div
                          role="status"
                          aria-live="polite"
                          className="mx-auto max-w-lg rounded-2xl border border-again/35 bg-again-soft px-4 py-3 text-center text-again"
                        >
                          <div className="flex items-center justify-center gap-2 text-sm font-semibold">
                            <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Chưa chính xác</span>
                            <span className="sr-only">
                              {' — Đáp án đúng: '}
                              {effectiveView === 'mcq_en_vi'
                                ? currentCard.meaningVi
                                : currentCard.term}
                            </span>
                          </div>
                        </div>
                      )
                    ) : null}

                    {/* Core reveal block */}
                    <div className="space-y-1.5 text-center">
                      {effectiveView !== 'standard' && effectiveView !== 'mcq_en_vi' ? (
                        <div className="flex flex-col items-center">
                          <p className="font-serif text-2xl font-semibold text-accent sm:text-3xl">
                            {currentCard.term}
                          </p>
                          {currentCard.ipa ? (
                            <p className="mt-1 font-ipa text-base text-muted">{currentCard.ipa}</p>
                          ) : null}
                        </div>
                      ) : null}

                      {effectiveView === 'standard' || effectiveView === 'mcq_en_vi' ? (
                        <p className="text-xl font-semibold text-ink sm:text-2xl">
                          {currentCard.meaningVi}
                        </p>
                      ) : null}
                    </div>

                    {/* Structured Mechanical & Aerospace fields */}
                    {collocations.length > 0 ||
                    synonyms.length > 0 ||
                    antonyms.length > 0 ||
                    currentCard.tags.length > 0 ? (
                      <div className="space-y-4 rounded-2xl border border-line bg-subtle/40 p-4 sm:p-5 text-left">
                        {collocations.length > 0 ? (
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                              Cụm từ đi kèm / Thuật ngữ liên quan
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {collocations.map((item, i) => (
                                <Badge key={i} variant="secondary" className="font-normal">
                                  {item}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {synonyms.length > 0 || antonyms.length > 0 ? (
                          <div className="grid gap-3 sm:grid-cols-2">
                            {synonyms.length > 0 ? (
                              <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                                  Đồng nghĩa
                                </p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {synonyms.map((item, i) => (
                                    <Badge key={i} variant="good" className="font-normal">
                                      {item}
                                    </Badge>
                                  ))}
                                </div>
                              </div>
                            ) : null}
                            {antonyms.length > 0 ? (
                              <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                                  Trái nghĩa
                                </p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {antonyms.map((item, i) => (
                                    <Badge key={i} variant="again" className="font-normal">
                                      {item}
                                    </Badge>
                                  ))}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        ) : null}

                        {currentCard.tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {currentCard.tags.map((tag) => (
                              <Badge key={tag} variant="outline">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </motion.article>
          </AnimatePresence>

          {/* Reveal / Rating controls */}
          {!revealed ? (
            effectiveView !== 'typed' ? (
              <Button
                size="lg"
                className="w-full h-12 text-base"
                onClick={() => setRevealed(true)}
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span>Hiện đáp án</span>
                <span className="ml-1 rounded border border-accent-contrast/35 px-1.5 py-0.5 font-mono text-[11px]">
                  Space
                </span>
              </Button>
            ) : null
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {RATING_META.map((item) => (
                <button
                  key={item.rating}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRate(item.rating)}
                  className={cn(
                    'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-3 py-3 transition-all cursor-pointer disabled:opacity-50',
                    item.className,
                  )}
                >
                  <span className="text-sm font-semibold">
                    {item.en} / {item.vi}
                  </span>
                  <span className="font-mono text-xs opacity-90 tabular-nums">
                    {intervals ? intervals[item.rating] : ''} · [{item.keyHint}]
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Subtle keyboard hint */}
          <p className="text-center text-xs text-muted">
            {effectiveView === 'typed' && !revealed ? (
              <>
                Phím tắt:{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  Enter
                </kbd>{' '}
                kiểm tra ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  H
                </kbd>{' '}
                gợi ý ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  E
                </kbd>{' '}
                sửa ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  Esc
                </kbd>{' '}
                thoát
              </>
            ) : isMcqView(effectiveView) && !revealed ? (
              <>
                Phím tắt:{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  1–4
                </kbd>{' '}
                chọn đáp án ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  Space
                </kbd>{' '}
                hiện đáp án ·{' '}
                {effectiveView === 'mcq_en_vi' ? (
                  <>
                    <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                      A
                    </kbd>{' '}
                    phát âm ·{' '}
                  </>
                ) : null}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  E
                </kbd>{' '}
                sửa ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  Z
                </kbd>{' '}
                hoàn tác ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  Esc
                </kbd>{' '}
                thoát
              </>
            ) : (
              <>
                Phím tắt:{' '}
                {!revealed ? (
                  <>
                    <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                      Space
                    </kbd>{' '}
                    hiện đáp án ·{' '}
                  </>
                ) : null}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  1–4
                </kbd>{' '}
                đánh giá ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  A
                </kbd>{' '}
                phát âm ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  E
                </kbd>{' '}
                sửa ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  Z
                </kbd>{' '}
                hoàn tác ·{' '}
                <kbd className="rounded border border-line bg-subtle px-1 py-0.5 font-mono text-[11px]">
                  Esc
                </kbd>{' '}
                thoát
              </>
            )}
          </p>
        </div>
      ) : (
        /* 3 Distinct Completion States */
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-3xl border border-line bg-surface p-8 text-center shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)] sm:p-10"
        >
          {queueState && queueState.pendingLearningCards > 0 && queueState.nextLearningDueAt ? (
            <>
              <Clock className="mx-auto mb-3 h-10 w-10 text-hard" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-semibold text-ink">
                Còn {queueState.pendingLearningCards} thẻ đang chờ nhịp ôn ngắn
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted leading-relaxed">
                Thẻ tiếp theo sẽ quay lại sau khoảng{' '}
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {formatWaitLabel(queueState.nextLearningDueAt, nowTick)}
                </span>
                . Trang sẽ tự động cập nhật khi tới giờ, hoặc bạn có thể ôn sớm ngay bây giờ.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                <Button onClick={() => setIncludeFuture(true)}>
                  Ôn sớm ngay ({queueState.pendingLearningCards})
                </Button>
                <Button variant="outline" onClick={onExit}>
                  Về bàn học
                </Button>
              </div>
            </>
          ) : queueState && (queueState.limitReachedNew || queueState.limitReachedReview) ? (
            <>
              <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-accent" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-semibold text-ink">
                Bạn đã hoàn thành hạn mức hôm nay
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted leading-relaxed">
                Hôm nay bạn đã học{' '}
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {queueState.daily.totalStudied}
                </span>{' '}
                lượt ({queueState.daily.newStudied}/{queueState.daily.newLimit} thẻ mới,{' '}
                {queueState.daily.reviewsStudied}/{queueState.daily.reviewLimit} lượt ôn). Bạn có thể
                tăng hạn mức trong phần Cài đặt nếu muốn học tiếp.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                <Button onClick={onExit}>Về bàn học</Button>
                {queueState.latestUndo ? (
                  <Button variant="outline" onClick={() => void handleUndo()}>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Hoàn tác lượt cuối</span>
                  </Button>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-good" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-semibold text-ink">
                Hoàn thành phiên ôn tập
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted leading-relaxed">
                Tuyệt vời — bạn đã xử lý hết các thẻ đến hạn trong{' '}
                {isAllDecks ? (
                  'tất cả các bộ thẻ'
                ) : (
                  <>
                    bộ <span className="font-medium text-ink">{deck.name}</span>
                  </>
                )}
                . Hẹn gặp lại bạn ở lượt nhắc tiếp theo!
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                <Button onClick={onExit}>Về bàn học</Button>
                {queueState?.latestUndo ? (
                  <Button variant="outline" onClick={() => void handleUndo()}>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Hoàn tác lượt cuối</span>
                  </Button>
                ) : null}
              </div>
            </>
          )}
        </motion.div>
      )}

      <CardFormModal
        open={editingCard !== null}
        decks={allDecks}
        initialDeckId={editingCard?.deckId ?? allDecks[0]?.id ?? ''}
        editingCard={editingCard}
        onClose={() => setEditingCard(null)}
        onSave={handleSaveEditedCard}
      />
    </div>
  );
}
