'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Eye,
  EyeOff,
  Keyboard,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sigma,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card as UiCard, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CardFormModal } from '@/components/CardFormModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { isLeech } from '@/core/srs';
import { CARD_TYPE_META } from '@/core/types';
import type {
  Card,
  CardContentInput,
  CardFilters,
  CardState,
  CardType,
  DeckWithStats,
} from '@/core/types';

interface CardBrowserProps {
  decks: readonly DeckWithStats[];
  allTags: readonly string[];
  initialDeckId: string;
  fetchCards: (filters: CardFilters, signal?: AbortSignal) => Promise<Card[]>;
  createCard: (input: CardContentInput & { deckId: string; suspended?: boolean }) => Promise<Card>;
  updateCard: (
    id: string,
    patch: Partial<CardContentInput> & { deckId?: string; suspended?: boolean },
  ) => Promise<Card>;
  deleteCard: (id: string) => Promise<void>;
  resetCard: (id: string) => Promise<Card>;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const STATE_LABEL: Record<CardState, { text: string; variant: 'easy' | 'hard' | 'good' | 'again' }> = {
  new: { text: 'Mới', variant: 'easy' },
  learning: { text: 'Đang học', variant: 'hard' },
  review: { text: 'Ôn tập', variant: 'good' },
  relearning: { text: 'Học lại', variant: 'again' },
};

const CARD_TYPE_SHORT_LABEL = new Map<CardType, string>(
  CARD_TYPE_META.map((meta) => [meta.value, meta.shortLabelVi]),
);

export function CardBrowser({
  decks,
  allTags,
  initialDeckId,
  fetchCards,
  createCard,
  updateCard,
  deleteCard,
  resetCard,
  onToast,
}: CardBrowserProps): React.JSX.Element {
  const [deckFilter, setDeckFilter] = useState(initialDeckId || 'all');
  const [stateFilter, setStateFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [leechOnly, setLeechOnly] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [deletingCard, setDeletingCard] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);

  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const deckNamesById = useMemo(
    () => new Map<string, string>(decks.map((d) => [d.id, d.name])),
    [decks],
  );

  useEffect(() => {
    setDeckFilter(initialDeckId || 'all');
  }, [initialDeckId]);

  const loadCards = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++reqIdRef.current;

    setLoading(true);
    try {
      const filters: CardFilters = {
        ...(deckFilter !== 'all' ? { deckId: deckFilter } : {}),
        ...(stateFilter !== 'all' ? { state: stateFilter as CardState } : {}),
        ...(tagFilter !== 'all' ? { tag: tagFilter } : {}),
        ...(leechOnly ? { leech: true } : {}),
        ...(searchInput.trim() ? { search: searchInput.trim() } : {}),
      };
      const result = await fetchCards(filters, controller.signal);
      if (reqId !== reqIdRef.current) return;
      setCards(result);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== reqIdRef.current) return;
      onToast(err instanceof Error ? err.message : 'Không thể tải danh sách thẻ.', 'error');
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [deckFilter, stateFilter, tagFilter, leechOnly, searchInput, fetchCards, onToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCards();
    }, 180);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [loadCards]);

  async function handleSaveCard(
    payload: CardContentInput & { deckId: string; suspended?: boolean },
    editingId: string | null,
  ): Promise<void> {
    if (editingId) {
      await updateCard(editingId, payload);
      onToast(`Đã cập nhật thẻ "${payload.term}".`, 'success');
    } else {
      await createCard(payload);
      onToast(`Đã thêm thẻ "${payload.term}".`, 'success');
    }
    await loadCards();
  }

  async function handleToggleSuspend(card: Card): Promise<void> {
    try {
      await updateCard(card.id, { suspended: !card.suspended });
      onToast(
        card.suspended ? `Đã hiện lại thẻ "${card.term}".` : `Đã tạm ẩn thẻ "${card.term}".`,
        'info',
      );
      await loadCards();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể đổi trạng thái thẻ.', 'error');
    }
  }

  async function handleResetProgress(card: Card): Promise<void> {
    try {
      await resetCard(card.id);
      onToast(`Đã đặt lại tiến độ học của "${card.term}".`, 'success');
      await loadCards();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể đặt lại tiến độ.', 'error');
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!deletingCard) return;
    setBusy(true);
    try {
      const term = deletingCard.term;
      await deleteCard(deletingCard.id);
      setDeletingCard(null);
      onToast(`Đã xóa thẻ "${term}".`, 'success');
      await loadCards();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa thẻ.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
            Quản lý kho thẻ
          </h1>
        </div>
        <Button
          size="sm"
          disabled={decks.length === 0}
          onClick={() => {
            setEditingCard(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Thêm thẻ mới</span>
        </Button>
      </div>

      {/* Filters bar */}
      <UiCard>
        <CardContent className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm thuật ngữ, nghĩa, công thức, học phần..."
              className="pl-9"
              aria-label="Tìm kiếm thẻ từ vựng"
            />
          </div>

          <Select value={deckFilter} onValueChange={setDeckFilter}>
            <SelectTrigger aria-label="Lọc theo bộ thẻ">
              <SelectValue placeholder="Tất cả bộ thẻ" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả bộ thẻ</SelectItem>
              {decks.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={stateFilter} onValueChange={setStateFilter}>
            <SelectTrigger aria-label="Lọc theo trạng thái">
              <SelectValue placeholder="Mọi trạng thái" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi trạng thái</SelectItem>
              <SelectItem value="new">Thẻ mới</SelectItem>
              <SelectItem value="learning">Đang học</SelectItem>
              <SelectItem value="review">Ôn tập</SelectItem>
              <SelectItem value="relearning">Học lại</SelectItem>
            </SelectContent>
          </Select>

          <Select value={tagFilter} onValueChange={setTagFilter}>
            <SelectTrigger aria-label="Lọc theo chủ đề">
              <SelectValue placeholder="Mọi chủ đề" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi chủ đề</SelectItem>
              {allTags.map((tag) => (
                <SelectItem key={tag} value={tag}>
                  {tag}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 lg:col-span-5 pt-1">
            <p className="text-xs text-muted tabular-nums">
              Hiển thị <span className="font-mono font-semibold text-ink">{cards.length}</span> thẻ
            </p>
            <Button
              type="button"
              size="sm"
              variant={leechOnly ? 'default' : 'outline'}
              onClick={() => setLeechOnly((prev) => !prev)}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chỉ xem từ khó nhớ (≥ 8 lần quên)</span>
            </Button>
          </div>
        </CardContent>
      </UiCard>

      {/* Cards table */}
      <UiCard className="overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-muted">Đang tải danh sách thẻ...</div>
        ) : cards.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">
            Không tìm thấy thẻ nào phù hợp bộ lọc hiện tại.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Từ vựng</TableHead>
                <TableHead>Nghĩa tiếng Việt</TableHead>
                <TableHead>Bộ thẻ</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cards.map((card) => {
                const st = STATE_LABEL[card.srs.state];
                return (
                  <TableRow key={card.id} className={card.suspended ? 'bg-subtle/40' : undefined}>
                    <TableCell className="min-w-[180px]">
                      <div
                        className={
                          card.suspended
                            ? 'font-serif text-base font-semibold italic text-muted'
                            : 'font-serif text-base font-semibold text-ink'
                        }
                      >
                        {card.term}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        {card.ipa ? <span className="font-ipa">{card.ipa}</span> : null}
                        {card.pos ? <span className="italic">{card.pos}</span> : null}
                        {card.cardType === 'reverse' ? (
                          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                            <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                            <span>{CARD_TYPE_SHORT_LABEL.get('reverse')}</span>
                          </Badge>
                        ) : card.cardType === 'typed' ? (
                          <Badge variant="easy" className="px-1.5 py-0 text-[10px]">
                            <Keyboard className="h-3 w-3" aria-hidden="true" />
                            <span>{CARD_TYPE_SHORT_LABEL.get('typed')}</span>
                          </Badge>
                        ) : null}
                        {card.formula ? (
                          <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                            <Sigma className="h-3 w-3" aria-hidden="true" />
                            <span>Công thức</span>
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="min-w-[200px]">
                      <p className="text-sm text-ink">{card.meaningVi}</p>
                      {card.tags.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {card.tags.slice(0, 3).map((tag) => (
                            <Badge key={tag} variant="outline" className="text-[11px]">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs text-muted whitespace-nowrap">
                      {deckNamesById.get(card.deckId) ?? '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <Badge variant={st.variant}>{st.text}</Badge>
                        {card.suspended ? <Badge variant="outline">Tạm ẩn</Badge> : null}
                        {isLeech(card.srs) ? (
                          <Badge variant="again">Khó nhớ ({card.srs.lapses})</Badge>
                        ) : null}
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          {card.srs.intervalDays > 0
                            ? `Chu kỳ ${card.srs.intervalDays}d`
                            : 'Mới / bước ngắn'}{' '}
                          · EF {card.srs.easeFactor.toFixed(2)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Sửa thẻ ${card.term}`}
                          title="Chỉnh sửa"
                          onClick={() => {
                            setEditingCard(card);
                            setModalOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={
                            card.suspended ? `Hiện lại thẻ ${card.term}` : `Tạm ẩn thẻ ${card.term}`
                          }
                          title={card.suspended ? 'Hiện lại khi ôn' : 'Tạm ẩn khi ôn'}
                          onClick={() => void handleToggleSuspend(card)}
                        >
                          {card.suspended ? (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Đặt lại tiến độ thẻ ${card.term}`}
                          title="Đặt lại SRS"
                          onClick={() => void handleResetProgress(card)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Xóa thẻ ${card.term}`}
                          title="Xóa thẻ"
                          className="hover:text-again"
                          onClick={() => setDeletingCard(card)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </UiCard>

      <CardFormModal
        open={modalOpen}
        decks={decks}
        initialDeckId={deckFilter !== 'all' ? deckFilter : decks[0]?.id ?? ''}
        editingCard={editingCard}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveCard}
      />

      <ConfirmDialog
        open={deletingCard !== null}
        title="Xóa thẻ từ vựng?"
        description={
          deletingCard
            ? `Thẻ "${deletingCard.term}" và lịch sử ôn tập của thẻ này sẽ bị xóa vĩnh viễn.`
            : ''
        }
        confirmLabel="Xóa thẻ"
        destructive
        busy={busy}
        onCancel={() => setDeletingCard(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
