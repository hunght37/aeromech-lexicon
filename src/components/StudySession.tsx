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
import { ClozeText } from '@/components/ClozeText';
import { FormulaBlock, MathText } from '@/components/MathText';
import { parseClozeSegments, splitListField } from '@/core/cloze';
import { isLeech, previewIntervals } from '@/core/srs';
import { checkTypedAnswer, type TypedAnswerResult, type TypedDiffStatus } from '@/core/typed-answer';
import { MAX_CELL_LENGTH } from '@/core/types';
import type {
  Card,
  CardType,
  DeckWithStats,
  PronunciationAccent,
  Rating,
  StudyMode,
  StudyQueueResult,
  UndoSummary,
} from '@/core/types';
import { useSpeech } from '@/hooks/useSpeech';
import { cn } from '@/lib/utils';

interface StudySessionProps {
  deck: DeckWithStats;
  defaultMode: StudyMode;
  accent: PronunciationAccent;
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
  onExit: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type StudyOverride = 'card' | 'reverse' | 'cloze' | 'typed';
type EffectiveView = 'standard' | 'reverse' | 'cloze' | 'typed';

const MODE_OPTIONS: ReadonlyArray<{ id: StudyOverride; label: string }> = [
  { id: 'card', label: 'Theo thẻ' },
  { id: 'reverse', label: 'Đảo chiều' },
  { id: 'cloze', label: 'Cloze' },
  { id: 'typed', label: 'Gõ từ' },
];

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

function cardTypeToView(cardType: CardType): EffectiveView {
  if (cardType === 'reverse') return 'reverse';
  if (cardType === 'typed') return 'typed';
  return 'standard';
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
  defaultMode,
  accent,
  fetchStudyQueue,
  submitReview,
  undoLastReview,
  onExit,
  onToast,
}: StudySessionProps): React.JSX.Element {
  const [override, setOverride] = useState<StudyOverride>(() =>
    defaultMode === 'standard' ? 'card' : defaultMode,
  );
  const [queueState, setQueueState] = useState<
    (StudyQueueResult & { latestUndo: UndoSummary | null }) | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const [showClozeHint, setShowClozeHint] = useState(false);
  const [typedInput, setTypedInput] = useState('');
  const [typedResult, setTypedResult] = useState<TypedAnswerResult | null>(null);
  const [typedHint, setTypedHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessionReviewedCount, setSessionReviewedCount] = useState(0);
  const [includeFuture, setIncludeFuture] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const typedInputRef = useRef<HTMLInputElement | null>(null);
  const speech = useSpeech(accent);

  const resetCardTransientState = useCallback(() => {
    setRevealed(false);
    setShowClozeHint(false);
    setTypedInput('');
    setTypedResult(null);
    setTypedHint('');
  }, []);

  const loadQueue = useCallback(
    async (early: boolean = false) => {
      setLoading(true);
      try {
        const result = await fetchStudyQueue(deck.id, early);
        setQueueState(result);
        setNowTick(Date.now());
        resetCardTransientState();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Không thể tải hàng đợi học.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [deck.id, fetchStudyQueue, onToast, resetCardTransientState],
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

  const canCloze = useMemo(() => {
    if (!currentCard || !currentCard.example.trim()) return false;
    return parseClozeSegments(currentCard.example, currentCard.term).blankCount > 0;
  }, [currentCard]);

  const cardOwnView: EffectiveView = currentCard ? cardTypeToView(currentCard.cardType) : 'standard';
  const effectiveView: EffectiveView =
    override === 'card'
      ? cardOwnView
      : override === 'cloze' && !canCloze
        ? cardOwnView
        : override;

  const currentCardId = currentCard?.id ?? null;

  useEffect(() => {
    setTypedInput('');
    setTypedResult(null);
    setTypedHint('');
  }, [currentCardId, effectiveView]);

  useEffect(() => {
    if (!currentCardId || effectiveView !== 'typed' || revealed) return;
    const raf = window.requestAnimationFrame(() => {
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

  const handlePronounce = useCallback(() => {
    if (!currentCard) return;
    if (!speech.supported) {
      onToast('Trình duyệt hiện tại không hỗ trợ phát âm Web Speech API.', 'info');
      return;
    }
    const ok = speech.speak(currentCard.term, accent);
    if (!ok) {
      onToast('Không thể phát âm từ vựng này trên thiết bị hiện tại.', 'info');
    }
  }, [currentCard, speech, accent, onToast]);

  const handleRate = useCallback(
    async (rating: Rating) => {
      if (!currentCard || busy || !revealed) return;
      setBusy(true);
      try {
        await submitReview(currentCard.id, rating);
        setSessionReviewedCount((c) => c + 1);
        const refreshed = await fetchStudyQueue(deck.id, includeFuture);
        setQueueState(refreshed);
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
      submitReview,
      fetchStudyQueue,
      deck.id,
      includeFuture,
      onToast,
      resetCardTransientState,
    ],
  );

  const handleUndo = useCallback(async () => {
    if (busy || !queueState?.latestUndo) return;
    setBusy(true);
    try {
      const res = await undoLastReview({ deckId: deck.id });
      setSessionReviewedCount((c) => Math.max(0, c - 1));
      const refreshed = await fetchStudyQueue(deck.id, includeFuture);
      setQueueState(refreshed);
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
    undoLastReview,
    deck.id,
    fetchStudyQueue,
    includeFuture,
    onToast,
    resetCardTransientState,
  ]);

  // Study view keyboard shortcuts (strictly guarded against form controls and open dialogs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
        if (queueState?.latestUndo) {
          e.preventDefault();
          void handleUndo();
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (!currentCard) {
        if (key === 'z' && queueState?.latestUndo) {
          e.preventDefault();
          void handleUndo();
        }
        return;
      }

      if (key === 'z' && queueState?.latestUndo) {
        e.preventDefault();
        void handleUndo();
        return;
      }

      if (key === 'a') {
        if (effectiveView !== 'standard' && !revealed) return;
        e.preventDefault();
        handlePronounce();
        return;
      }

      if (!revealed && (key === ' ' || key === 'enter')) {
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
    queueState?.latestUndo,
    submitTypedAnswer,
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
            className="inline-flex items-center rounded-xl border border-line bg-subtle p-1"
          >
            {MODE_OPTIONS.map((opt) => {
              const active = override === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setOverride(opt.id);
                    resetCardTransientState();
                  }}
                  className={cn(
                    'relative rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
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
                  {override === 'card' && currentCard.cardType === 'reverse' ? (
                    <Badge variant="secondary">
                      <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                      <span>Ngược</span>
                    </Badge>
                  ) : override === 'card' && currentCard.cardType === 'typed' ? (
                    <Badge variant="easy">
                      <Keyboard className="h-3 w-3" aria-hidden="true" />
                      <span>Gõ từ</span>
                    </Badge>
                  ) : null}
                  {currentCard.pos ? <Badge variant="secondary">{currentCard.pos}</Badge> : null}
                  {override === 'cloze' && !canCloze ? (
                    <Badge variant="outline">
                      Không có ví dụ Cloze — dùng{' '}
                      {currentCard.cardType === 'reverse'
                        ? 'Ngược'
                        : currentCard.cardType === 'typed'
                          ? 'Gõ từ'
                          : 'Tiêu chuẩn'}
                    </Badge>
                  ) : null}
                  {isLeech(currentCard.srs) ? (
                    <Badge variant="again">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      <span>Khó nhớ ({currentCard.srs.lapses} lần quên)</span>
                    </Badge>
                  ) : null}
                </div>

                {effectiveView === 'standard' || revealed ? (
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
                    {currentCard.definitionEn ? (
                      <p className="mx-auto max-w-xl text-base italic text-muted">
                        “<MathText text={currentCard.definitionEn} />”
                      </p>
                    ) : null}
                  </div>
                ) : effectiveView === 'typed' ? (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                      Nhập chính xác từ vựng
                    </p>
                    <h2 className="text-2xl font-semibold leading-snug text-ink sm:text-3xl">
                      {currentCard.meaningVi}
                    </h2>
                    {currentCard.definitionEn ? (
                      <p className="mx-auto max-w-xl text-base italic text-muted">
                        “<MathText text={currentCard.definitionEn} />”
                      </p>
                    ) : null}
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
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                      Điền từ thích hợp vào câu
                    </p>
                    <ClozeText
                      example={currentCard.example}
                      term={currentCard.term}
                      reveal={revealed}
                      className="mx-auto max-w-xl font-serif text-xl sm:text-2xl leading-relaxed"
                    />
                    {!revealed ? (
                      <div className="pt-1 flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowClozeHint((prev) => !prev)}
                          aria-expanded={showClozeHint}
                          className="rounded-lg border border-line bg-subtle/60 px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:text-ink cursor-pointer"
                        >
                          {showClozeHint ? 'Ẩn gợi ý nghĩa' : 'Hiện gợi ý nghĩa'}
                        </button>
                        {showClozeHint ? (
                          <p className="text-sm text-muted">Gợi ý: {currentCard.meaningVi}</p>
                        ) : null}
                      </div>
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
                            <p className="break-words font-mono text-xs text-muted">
                              <span className="font-sans font-medium">Đáp án: </span>
                              <span className="font-serif text-sm font-semibold text-ink">
                                {typedResult.expected}
                              </span>
                            </p>
                          </div>
                        </div>
                      )
                    ) : null}

                    {/* Core reveal block */}
                    <div className="space-y-1.5 text-center">
                      {effectiveView !== 'standard' ? (
                        <div className="flex flex-col items-center">
                          <p className="font-serif text-2xl font-semibold text-accent sm:text-3xl">
                            {currentCard.term}
                          </p>
                          {currentCard.ipa ? (
                            <p className="mt-1 font-ipa text-base text-muted">{currentCard.ipa}</p>
                          ) : null}
                        </div>
                      ) : null}

                      {effectiveView === 'standard' || effectiveView === 'cloze' ? (
                        <>
                          <p className="text-xl font-semibold text-ink sm:text-2xl">
                            {currentCard.meaningVi}
                          </p>
                          {currentCard.definitionEn ? (
                            <p className="mx-auto max-w-xl text-sm text-muted leading-relaxed">
                              <MathText text={currentCard.definitionEn} />
                            </p>
                          ) : null}
                        </>
                      ) : null}
                    </div>

                    {/* Structured Mechanical & Aerospace fields */}
                    <div className="space-y-4 rounded-2xl border border-line bg-subtle/40 p-4 sm:p-5 text-left">
                      {currentCard.formula ? (
                        <div>
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                            Công thức / Phương trình
                          </p>
                          <FormulaBlock formula={currentCard.formula} />
                        </div>
                      ) : null}

                      {currentCard.example && effectiveView !== 'cloze' ? (
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                            Ví dụ ngữ cảnh
                          </p>
                          <ClozeText
                            example={currentCard.example}
                            term={currentCard.term}
                            reveal
                            className="mt-1 text-sm sm:text-base"
                          />
                        </div>
                      ) : null}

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

                      {currentCard.notes ? (
                        <div className="rounded-xl border border-accent/20 bg-accent-soft/60 px-3.5 py-2.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">
                            Ghi chú / Đơn vị / Tham chiếu
                          </p>
                          <p className="mt-1 text-sm text-ink leading-relaxed">
                            <MathText text={currentCard.notes} />
                          </p>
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
                Tuyệt vời — bạn đã xử lý hết các thẻ đến hạn trong bộ{' '}
                <span className="font-medium text-ink">{deck.name}</span>. Hẹn gặp lại bạn ở lượt
                nhắc tiếp theo!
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
    </div>
  );
}
