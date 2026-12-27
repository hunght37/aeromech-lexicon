'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Download,
  FileSpreadsheet,
  Flame,
  Pencil,
  Plus,
  Trash2,
  BookOpen,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { CardFormModal } from '@/components/CardFormModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ReviewHeatmap } from '@/components/ReviewHeatmap';
import { StudyInsights } from '@/components/StudyInsights';
import { formatCardCreateToastMessage } from '@/core/card-variants';
import {
  ALL_DECKS_ID,
  type CardContentInput,
  type CreateCardResult,
  type DeckWithStats,
  type StatsSummary,
} from '@/core/types';
import { triggerDownloadFromUrl } from '@/utils/download';

interface DeckDashboardProps {
  decks: readonly DeckWithStats[];
  stats: StatsSummary;
  onStartStudy: (deckId: string) => void;
  onOpenBrowser: (deckId: string) => void;
  onOpenImport: (deckId?: string) => void;
  onCreateDeck: (input: { name: string; description: string }) => Promise<DeckWithStats>;
  onUpdateDeck: (id: string, patch: { name?: string; description?: string }) => Promise<DeckWithStats>;
  onDeleteDeck: (id: string) => Promise<void>;
  createCard: (
    input: CardContentInput & {
      deckId: string;
      suspended?: boolean;
      autoCreateMissingTypes?: boolean;
    },
  ) => Promise<CreateCardResult>;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export function DeckDashboard({
  decks,
  stats,
  onStartStudy,
  onOpenBrowser,
  onOpenImport,
  onCreateDeck,
  onUpdateDeck,
  onDeleteDeck,
  createCard,
  onToast,
}: DeckDashboardProps): React.JSX.Element {
  const [createOpen, setCreateOpen] = useState(false);
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardModalDeckId, setCardModalDeckId] = useState('');
  const [editingDeck, setEditingDeck] = useState<DeckWithStats | null>(null);
  const [deletingDeck, setDeletingDeck] = useState<DeckWithStats | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const dailyPct =
    stats.daily.newLimit + stats.daily.reviewLimit > 0
      ? Math.min(
          100,
          Math.round(
            ((stats.daily.newStudied + stats.daily.reviewsStudied) /
              Math.max(1, stats.daily.newLimit + stats.daily.reviewLimit)) *
              100,
          ),
        )
      : 0;

  function openCreateDialog(): void {
    setFormError('');
    setNameInput('');
    setDescInput('');
    setCreateOpen(true);
  }

  function openEditDialog(deck: DeckWithStats): void {
    setFormError('');
    setNameInput(deck.name);
    setDescInput(deck.description);
    setEditingDeck(deck);
  }

  function openCreateCardModal(deckId?: string): void {
    setCardModalDeckId(deckId || decks[0]?.id || '');
    setCardModalOpen(true);
  }

  async function handleSaveCard(
    payload: CardContentInput & {
      deckId: string;
      suspended?: boolean;
      autoCreateMissingTypes?: boolean;
    },
  ): Promise<void> {
    const result = await createCard(payload);
    onToast(formatCardCreateToastMessage(payload.term, result), 'success');
  }

  async function handleCreateSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setFormError('Vui lòng nhập tên bộ thẻ.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      await onCreateDeck({ name: trimmed, description: descInput.trim() });
      setCreateOpen(false);
      onToast(`Đã tạo bộ thẻ "${trimmed}".`, 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể tạo bộ thẻ.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEditSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!editingDeck) return;
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setFormError('Tên bộ thẻ không được để trống.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      await onUpdateDeck(editingDeck.id, { name: trimmed, description: descInput.trim() });
      setEditingDeck(null);
      onToast('Đã cập nhật thông tin bộ thẻ.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể cập nhật bộ thẻ.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!deletingDeck) return;
    setBusy(true);
    try {
      const deletedName = deletingDeck.name;
      await onDeleteDeck(deletingDeck.id);
      setDeletingDeck(null);
      onToast(`Đã xóa bộ thẻ "${deletedName}".`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa bộ thẻ.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleExportDeck(deck: DeckWithStats): Promise<void> {
    try {
      await triggerDownloadFromUrl(
        `/api/decks/${encodeURIComponent(deck.id)}/export`,
        `${deck.name}.xlsx`,
      );
      onToast(`Đã xuất "${deck.name}.xlsx".`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xuất tệp Excel.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & quick actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Bàn học từ vựng
          </h1>
          {decks.length > 0 ? (
            <Button
              variant={stats.totalDue > 0 ? 'default' : 'outline'}
              size="sm"
              disabled={stats.totalCards === 0}
              onClick={() => onStartStudy(ALL_DECKS_ID)}
              className="whitespace-nowrap"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              <span>
                {stats.totalDue > 0 ? `Ôn tất cả (${stats.totalDue})` : 'Ôn tất cả'}
              </span>
            </Button>
          ) : null}
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 justify-center whitespace-nowrap px-2.5 sm:flex-none sm:px-3"
              asChild
            >
              <a
                href="/mau-nhap-the-huong-dan.xlsx"
                download="mau-nhap-the-huong-dan.xlsx"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Template hướng dẫn</span>
              </a>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 justify-center whitespace-nowrap px-2.5 sm:flex-none sm:px-3"
              asChild
            >
              <a
                href="/mau-tu-vung-co-khi-hang-khong.xlsx"
                download="mau-tu-vung-co-khi-hang-khong.xlsx"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>File Excel mẫu</span>
              </a>
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 justify-center gap-1.5 whitespace-nowrap px-2 sm:flex-none sm:gap-2 sm:px-3"
              onClick={() => onOpenImport()}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Nhập Excel</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 justify-center gap-1.5 whitespace-nowrap px-2 sm:flex-none sm:gap-2 sm:px-3"
              disabled={decks.length === 0}
              onClick={() => openCreateCardModal()}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm thẻ</span>
            </Button>
            <Button
              variant={decks.length > 0 && stats.totalDue > 0 ? 'outline' : 'default'}
              size="sm"
              className="flex-1 justify-center gap-1.5 whitespace-nowrap px-2 sm:flex-none sm:gap-2 sm:px-3"
              onClick={openCreateDialog}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tạo bộ thẻ</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Stats ribbon */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)]">
          <p className="text-xs font-medium text-muted">Cần ôn hôm nay</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-accent tabular-nums">
            {stats.totalDue}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            Trên tổng số {stats.totalCards} thẻ
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)]">
          <p className="text-xs font-medium text-muted">Đã học hôm nay</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
            {stats.daily.totalStudied}
          </p>
          <div className="mt-2">
            <Progress value={dailyPct} aria-label={`Tiến độ hạn mức ngày: ${dailyPct}%`} />
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)]">
          <p className="text-xs font-medium text-muted">Hạn mức còn lại</p>
          <div className="mt-1 flex items-baseline gap-3 font-mono text-sm tabular-nums">
            <span className="text-easy font-semibold">+{stats.daily.remainingNew} mới</span>
            <span className="text-good font-semibold">{stats.daily.remainingReviews} ôn</span>
          </div>
          <p className="mt-1.5 text-xs text-muted tabular-nums">
            Giới hạn: {stats.daily.newLimit} mới · {stats.daily.reviewLimit} ôn/ngày
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)]">
          <p className="text-xs font-medium text-muted">Chuỗi ngày liên tiếp</p>
          <div className="mt-1 flex items-center gap-2">
            <Flame className="h-5 w-5 text-hard" aria-hidden="true" />
            <span className="font-mono text-2xl font-semibold text-ink tabular-nums">
              {stats.streak}
            </span>
            <span className="text-sm text-muted">ngày</span>
          </div>
        </div>
      </div>

      {/* Heatmap */}
      <ReviewHeatmap
        days={stats.heatmap}
        streak={stats.streak}
        totalStudiedToday={stats.daily.totalStudied}
      />

      {stats.insights ? <StudyInsights insights={stats.insights} /> : null}

      {/* Deck list */}
      <section aria-labelledby="decks-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="decks-heading" className="text-sm font-semibold text-ink">
            Các bộ thẻ ({decks.length})
          </h2>
        </div>

        {decks.length === 0 ? (
          <Card className="border-dashed bg-subtle/40">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <BookOpen className="mb-3 h-8 w-8 text-muted" aria-hidden="true" />
              <h3 className="text-base font-semibold text-ink">Chưa có bộ thẻ nào</h3>
              <p className="mt-1 max-w-md text-sm text-muted">
                Hãy tạo bộ thẻ mới, nhập tệp Excel từ vựng kỹ thuật hoặc tải file mẫu để bắt đầu học.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button onClick={openCreateDialog}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tạo bộ thẻ đầu tiên</span>
                </Button>
                <Button variant="outline" onClick={() => onOpenImport()}>
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  <span>Nhập từ Excel</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {decks.map((deck, idx) => (
              <motion.div
                key={deck.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: Math.min(idx * 0.04, 0.2),
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <Card className="flex h-full flex-col transition-colors hover:border-accent/40">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="font-serif text-lg leading-snug text-ink">
                          {deck.name}
                        </CardTitle>
                        {deck.description ? (
                          <CardDescription className="mt-1 line-clamp-2">
                            {deck.description}
                          </CardDescription>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openCreateCardModal(deck.id)}
                          aria-label={`Thêm thẻ vào bộ thẻ ${deck.name}`}
                          title="Thêm thẻ"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => handleExportDeck(deck)}
                          aria-label={`Xuất Excel bộ thẻ ${deck.name}`}
                          title="Xuất .xlsx"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openEditDialog(deck)}
                          aria-label={`Sửa bộ thẻ ${deck.name}`}
                          title="Sửa bộ thẻ"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setDeletingDeck(deck)}
                          aria-label={`Xóa bộ thẻ ${deck.name}`}
                          title="Xóa bộ thẻ"
                          className="hover:text-again"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="pb-4 mt-auto">
                    <div className="grid grid-cols-4 gap-2 rounded-xl border border-line/80 bg-subtle/50 p-3 text-center">
                      <div>
                        <p className="font-mono text-base font-semibold text-easy tabular-nums">
                          {deck.stats.newCount}
                        </p>
                        <p className="text-[11px] text-muted">Mới</p>
                      </div>
                      <div>
                        <p className="font-mono text-base font-semibold text-hard tabular-nums">
                          {deck.stats.learningDue}
                        </p>
                        <p className="text-[11px] text-muted">Đang học</p>
                      </div>
                      <div>
                        <p className="font-mono text-base font-semibold text-good tabular-nums">
                          {deck.stats.reviewDue}
                        </p>
                        <p className="text-[11px] text-muted">Đến hạn</p>
                      </div>
                      <div>
                        <p className="font-mono text-base font-semibold text-ink tabular-nums">
                          {deck.stats.mastered}
                        </p>
                        <p className="text-[11px] text-muted">Thuộc</p>
                      </div>
                    </div>
                    <p className="mt-2.5 text-xs text-muted tabular-nums">
                      Tổng cộng {deck.stats.total} thẻ
                      {deck.stats.suspended > 0 ? ` · ${deck.stats.suspended} tạm ẩn` : ''}
                      {deck.stats.leechCount > 0 ? ` · ${deck.stats.leechCount} từ khó nhớ` : ''}
                    </p>
                  </CardContent>

                  <CardFooter className="gap-2 border-t border-line/70 pt-3.5">
                    <Button
                      className="flex-1"
                      onClick={() => onStartStudy(deck.id)}
                      disabled={deck.stats.total === 0}
                    >
                      <span>{deck.stats.dueNow > 0 ? `Học ngay (${deck.stats.dueNow})` : 'Mở phiên học'}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button variant="outline" onClick={() => onOpenBrowser(deck.id)}>
                      Quản lý
                    </Button>
                  </CardFooter>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      {/* Create Deck Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tạo bộ thẻ mới</DialogTitle>
            <DialogDescription className="sr-only">
              Nhập tên và mô tả tùy chọn để tạo bộ thẻ mới.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="create-deck-name">Tên bộ thẻ *</Label>
              <Input
                id="create-deck-name"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="VD: ME3041 — Khí động lực học"
                maxLength={120}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="create-deck-desc">Mô tả ngắn</Label>
              <Textarea
                id="create-deck-desc"
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                placeholder="Ghi chú phạm vi từ vựng hoặc mục tiêu ôn tập..."
                maxLength={500}
              />
            </div>
            {formError ? <p className="text-xs font-medium text-again">{formError}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang tạo...' : 'Tạo bộ thẻ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Deck Dialog */}
      <Dialog open={editingDeck !== null} onOpenChange={(next) => !next && setEditingDeck(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Chỉnh sửa bộ thẻ</DialogTitle>
            <DialogDescription className="sr-only">
              Cập nhật tên hoặc mô tả cho bộ thẻ.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-deck-name">Tên bộ thẻ *</Label>
              <Input
                id="edit-deck-name"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={120}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-deck-desc">Mô tả ngắn</Label>
              <Textarea
                id="edit-deck-desc"
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                maxLength={500}
              />
            </div>
            {formError ? <p className="text-xs font-medium text-again">{formError}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingDeck(null)}>
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu thay đổi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <CardFormModal
        open={cardModalOpen}
        decks={decks}
        initialDeckId={cardModalDeckId}
        editingCard={null}
        onClose={() => setCardModalOpen(false)}
        onSave={handleSaveCard}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deletingDeck !== null}
        title="Xóa bộ thẻ này?"
        description={
          deletingDeck
            ? `Bộ thẻ "${deletingDeck.name}" cùng toàn bộ ${deletingDeck.stats.total} thẻ và lịch sử ôn tập bên trong sẽ bị xóa vĩnh viễn.`
            : ''
        }
        confirmLabel="Xóa bộ thẻ"
        destructive
        busy={busy}
        onCancel={() => setDeletingDeck(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
