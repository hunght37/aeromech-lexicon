'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Eye,
  EyeOff,
  Keyboard,
  ListChecks,
  ListTodo,
  Pencil,
  Plus,
  RotateCcw,
  Search,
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
import { formatCardCreateToastMessage } from '@/core/card-variants';
import { isLeech } from '@/core/srs';
import { CARD_TYPE_META, MAX_BULK_CARD_IDS } from '@/core/types';
import type {
  BulkCardAction,
  BulkCardActionResult,
  Card,
  CardContentInput,
  CardFilters,
  CardState,
  CardType,
  CreateCardResult,
  DeckWithStats,
} from '@/core/types';
import { cn } from '@/lib/utils';

interface CardBrowserProps {
  decks: readonly DeckWithStats[];
  allTags: readonly string[];
  initialDeckId: string;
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
  bulkCardAction,
  onToast,
}: CardBrowserProps): React.JSX.Element {
  const [deckFilter, setDeckFilter] = useState(initialDeckId || 'all');
  const [stateFilter, setStateFilter] = useState('all');
  const [cardTypeFilter, setCardTypeFilter] = useState<'all' | CardType>('all');
  const [suspendedFilter, setSuspendedFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [leechOnly, setLeechOnly] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [deletingCard, setDeletingCard] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkCardType, setBulkCardType] = useState<CardType>('basic');
  const [bulkTargetDeckId, setBulkTargetDeckId] = useState<string>(() => decks[0]?.id ?? '');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkAction, setConfirmBulkAction] = useState<null | 'resetSrs' | 'delete'>(null);

  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const deckNamesById = useMemo(
    () => new Map<string, string>(decks.map((d) => [d.id, d.name])),
    [decks],
  );

  const selectableCards = useMemo(() => cards.slice(0, MAX_BULK_CARD_IDS), [cards]);
  const allSelectableSelected = useMemo(
    () => selectableCards.length > 0 && selectableCards.every((c) => selectedIds.has(c.id)),
    [selectableCards, selectedIds],
  );
  const someSelected = selectedIds.size > 0;
  const headerDisabled = bulkBusy || selectableCards.length === 0;

  useEffect(() => {
    if (!selectAllRef.current) return;
    selectAllRef.current.indeterminate = someSelected && !allSelectableSelected;
  }, [someSelected, allSelectableSelected, loading, selectableCards]);

  useEffect(() => {
    if (decks.length === 0) {
      setBulkTargetDeckId('');
      return;
    }
    if (!decks.some((d) => d.id === bulkTargetDeckId)) {
      setBulkTargetDeckId(decks[0]!.id);
    }
  }, [decks, bulkTargetDeckId]);

  useEffect(() => {
    setDeckFilter(initialDeckId || 'all');
  }, [initialDeckId]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [deckFilter, stateFilter, cardTypeFilter, suspendedFilter, tagFilter, leechOnly, searchInput]);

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
        ...(cardTypeFilter !== 'all' ? { cardType: cardTypeFilter } : {}),
        ...(suspendedFilter === 'active'
          ? { suspended: false }
          : suspendedFilter === 'suspended'
            ? { suspended: true }
            : {}),
        ...(tagFilter !== 'all' ? { tag: tagFilter } : {}),
        ...(leechOnly ? { leech: true } : {}),
        ...(searchInput.trim() ? { search: searchInput.trim() } : {}),
      };
      const result = await fetchCards(filters, controller.signal);
      if (reqId !== reqIdRef.current) return;
      setCards(result);
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev;
        const validIds = new Set(result.map((c) => c.id));
        let changed = false;
        const next = new Set<string>();
        for (const id of prev) {
          if (validIds.has(id)) next.add(id);
          else changed = true;
        }
        return changed ? next : prev;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== reqIdRef.current) return;
      onToast(err instanceof Error ? err.message : 'Không thể tải danh sách thẻ.', 'error');
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [
    deckFilter,
    stateFilter,
    cardTypeFilter,
    suspendedFilter,
    tagFilter,
    leechOnly,
    searchInput,
    fetchCards,
    onToast,
  ]);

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
    payload: CardContentInput & {
      deckId: string;
      suspended?: boolean;
      autoCreateMissingTypes?: boolean;
    },
    editingId: string | null,
  ): Promise<void> {
    if (editingId) {
      await updateCard(editingId, payload);
      onToast(`Đã cập nhật thẻ "${payload.term}".`, 'success');
    } else {
      const result = await createCard(payload);
      onToast(formatCardCreateToastMessage(payload.term, result), 'success');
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
      const deletedId = deletingCard.id;
      const term = deletingCard.term;
      await deleteCard(deletedId);
      setDeletingCard(null);
      setSelectedIds((prev) => {
        if (!prev.has(deletedId)) return prev;
        const next = new Set(prev);
        next.delete(deletedId);
        return next;
      });
      onToast(`Đã xóa thẻ "${term}".`, 'success');
      await loadCards();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa thẻ.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleToggleSelectAll(): void {
    if (allSelectableSelected) {
      setSelectedIds(new Set());
      return;
    }
    const next = new Set(selectableCards.map((c) => c.id));
    setSelectedIds(next);
    if (cards.length > MAX_BULK_CARD_IDS) {
      onToast(
        `Đã chọn ${MAX_BULK_CARD_IDS} thẻ đầu tiên (giới hạn tối đa mỗi lần thao tác).`,
        'info',
      );
    }
  }

  function handleToggleSelectRow(cardId: string): void {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        if (next.size >= MAX_BULK_CARD_IDS) {
          onToast(`Mỗi lần thao tác chỉ chọn tối đa ${MAX_BULK_CARD_IDS} thẻ.`, 'info');
          return prev;
        }
        next.add(cardId);
      }
      return next;
    });
  }

  async function executeBulkAction(action: BulkCardAction): Promise<void> {
    if (action.cardIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const result = await bulkCardAction(action);
      const skipNote =
        result.skippedCount > 0 ? ` (bỏ qua ${result.skippedCount} thẻ không khả dụng)` : '';
      let summary = '';
      switch (action.action) {
        case 'setCardType':
          summary = `Đã đổi loại ${result.affectedCount} thẻ${skipNote}.`;
          break;
        case 'moveToDeck': {
          const targetName = deckNamesById.get(action.targetDeckId) ?? 'bộ thẻ đích';
          summary = `Đã chuyển ${result.affectedCount} thẻ sang "${targetName}"${skipNote}.`;
          break;
        }
        case 'suspend':
          summary = `Đã tạm ẩn ${result.affectedCount} thẻ${skipNote}.`;
          break;
        case 'unsuspend':
          summary = `Đã hiện lại ${result.affectedCount} thẻ${skipNote}.`;
          break;
        case 'resetSrs':
          summary = `Đã đặt lại tiến độ ${result.affectedCount} thẻ${skipNote}.`;
          break;
        case 'delete':
          summary = `Đã xóa ${result.affectedCount} thẻ${skipNote}.`;
          break;
      }
      setConfirmBulkAction(null);
      setSelectedIds(new Set());
      onToast(summary, result.affectedCount > 0 ? 'success' : 'info');
      await loadCards();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Không thể thực hiện thao tác hàng loạt.',
        'error',
      );
    } finally {
      setBulkBusy(false);
    }
  }

  const selectedCardIds = useMemo(() => [...selectedIds], [selectedIds]);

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
          <div className="relative sm:col-span-2 lg:col-span-5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm thuật ngữ, nghĩa, học phần..."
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

          <Select
            value={cardTypeFilter}
            onValueChange={(v) => setCardTypeFilter(v as 'all' | CardType)}
          >
            <SelectTrigger aria-label="Lọc theo loại thẻ">
              <SelectValue placeholder="Mọi loại thẻ" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi loại thẻ</SelectItem>
              {CARD_TYPE_META.map((meta) => (
                <SelectItem key={meta.value} value={meta.value}>
                  {meta.labelVi}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={suspendedFilter}
            onValueChange={(v) => setSuspendedFilter(v as 'all' | 'active' | 'suspended')}
          >
            <SelectTrigger aria-label="Lọc theo trạng thái ẩn">
              <SelectValue placeholder="Tất cả (hiện & ẩn)" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả (hiện &amp; ẩn)</SelectItem>
              <SelectItem value="active">Đang hoạt động</SelectItem>
              <SelectItem value="suspended">Đang tạm ẩn</SelectItem>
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

      {/* Bulk action bar */}
      {selectedIds.size > 0 ? (
        <div
          role="region"
          aria-label="Thao tác hàng loạt"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-accent/30 bg-subtle/80 px-3.5 py-2.5"
        >
          <span className="text-xs font-medium text-ink tabular-nums">
            Đã chọn <span className="font-mono font-semibold">{selectedIds.size}</span> thẻ
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={bulkBusy}
            onClick={() => setSelectedIds(new Set())}
          >
            Bỏ chọn
          </Button>

          <div className="flex min-w-0 max-w-full items-center gap-1.5">
            <Select
              value={bulkCardType}
              onValueChange={(v) => setBulkCardType(v as CardType)}
              disabled={bulkBusy}
            >
              <SelectTrigger
                className="h-8 w-56 min-w-0 max-w-full text-xs"
                aria-label="Chọn loại thẻ hàng loạt"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CARD_TYPE_META.map((meta) => (
                  <SelectItem key={meta.value} value={meta.value}>
                    {meta.labelVi}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              disabled={bulkBusy}
              onClick={() =>
                void executeBulkAction({
                  action: 'setCardType',
                  cardIds: selectedCardIds,
                  cardType: bulkCardType,
                })
              }
            >
              Đổi loại
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            <Select
              value={bulkTargetDeckId}
              onValueChange={setBulkTargetDeckId}
              disabled={bulkBusy || decks.length === 0}
            >
              <SelectTrigger className="h-8 w-40 text-xs" aria-label="Chọn bộ thẻ đích">
                <SelectValue placeholder="Chọn bộ thẻ" />
              </SelectTrigger>
              <SelectContent>
                {decks.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkBusy || decks.length === 0 || !bulkTargetDeckId}
              onClick={() =>
                void executeBulkAction({
                  action: 'moveToDeck',
                  cardIds: selectedCardIds,
                  targetDeckId: bulkTargetDeckId,
                })
              }
            >
              Chuyển bộ
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={bulkBusy}
            onClick={() =>
              void executeBulkAction({ action: 'suspend', cardIds: selectedCardIds })
            }
          >
            Tạm ẩn
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={bulkBusy}
            onClick={() =>
              void executeBulkAction({ action: 'unsuspend', cardIds: selectedCardIds })
            }
          >
            Hiện lại
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={bulkBusy}
            onClick={() => setConfirmBulkAction('resetSrs')}
          >
            Đặt lại SRS
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={bulkBusy}
            className="text-again hover:bg-again-soft hover:text-again"
            onClick={() => setConfirmBulkAction('delete')}
          >
            Xóa
          </Button>
        </div>
      ) : null}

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
                <TableHead className="w-10">
                  <label
                    className={cn(
                      'inline-flex h-8 w-8 -m-1.5 items-center justify-center rounded-md',
                      headerDisabled ? 'cursor-not-allowed' : 'cursor-pointer',
                    )}
                  >
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allSelectableSelected}
                      disabled={headerDisabled}
                      onChange={handleToggleSelectAll}
                      aria-label={
                        cards.length > MAX_BULK_CARD_IDS
                          ? `Chọn tối đa ${MAX_BULK_CARD_IDS} thẻ đầu tiên đang hiển thị`
                          : 'Chọn tất cả thẻ đang hiển thị'
                      }
                      className="h-4 w-4 rounded border-line accent-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </label>
                </TableHead>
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
                const isSelected = selectedIds.has(card.id);
                return (
                  <TableRow
                    key={card.id}
                    className={cn(
                      card.suspended && 'bg-subtle/40',
                      isSelected && 'bg-accent/5',
                    )}
                  >
                    <TableCell className="w-10 pt-3.5">
                      <label
                        className={cn(
                          'inline-flex h-8 w-8 -m-1.5 items-center justify-center rounded-md',
                          bulkBusy ? 'cursor-not-allowed' : 'cursor-pointer',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={bulkBusy}
                          onChange={() => handleToggleSelectRow(card.id)}
                          aria-label={`Chọn thẻ ${card.term}`}
                          className="h-4 w-4 rounded border-line accent-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        />
                      </label>
                    </TableCell>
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
                        ) : card.cardType === 'mcq_en_vi' ? (
                          <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                            <ListChecks className="h-3 w-3" aria-hidden="true" />
                            <span>{CARD_TYPE_SHORT_LABEL.get('mcq_en_vi')}</span>
                          </Badge>
                        ) : card.cardType === 'mcq_vi_en' ? (
                          <Badge variant="hard" className="px-1.5 py-0 text-[10px]">
                            <ListTodo className="h-3 w-3" aria-hidden="true" />
                            <span>{CARD_TYPE_SHORT_LABEL.get('mcq_vi_en')}</span>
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
                          disabled={bulkBusy}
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
                          disabled={bulkBusy}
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
                          disabled={bulkBusy}
                          aria-label={`Đặt lại tiến độ thẻ ${card.term}`}
                          title="Đặt lại SRS"
                          onClick={() => void handleResetProgress(card)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={bulkBusy}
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

      <ConfirmDialog
        open={confirmBulkAction === 'resetSrs'}
        title={`Đặt lại tiến độ SRS cho ${selectedIds.size} thẻ?`}
        description="Các thẻ đã chọn sẽ trở về trạng thái Thẻ mới (chưa học). Lịch sử ôn tập tổng quan vẫn được giữ lại."
        confirmLabel="Đặt lại SRS"
        busy={bulkBusy}
        onCancel={() => setConfirmBulkAction(null)}
        onConfirm={() =>
          void executeBulkAction({ action: 'resetSrs', cardIds: selectedCardIds })
        }
      />

      <ConfirmDialog
        open={confirmBulkAction === 'delete'}
        title={`Xóa ${selectedIds.size} thẻ đã chọn?`}
        description="Toàn bộ các thẻ đang chọn và lịch sử ôn tập liên quan sẽ bị xóa vĩnh viễn. Thao tác này không thể hoàn tác."
        confirmLabel="Xóa các thẻ"
        destructive
        busy={bulkBusy}
        onCancel={() => setConfirmBulkAction(null)}
        onConfirm={() =>
          void executeBulkAction({ action: 'delete', cardIds: selectedCardIds })
        }
      />
    </div>
  );
}
