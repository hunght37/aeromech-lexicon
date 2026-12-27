'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { getLocalDateKey } from '@/core/stats';
import type {
  PronunciationAccent,
  SpeechRate,
  StudyMode,
  StudySettings,
  ThemeMode,
} from '@/core/types';
import { MAX_BACKUP_BYTES } from '@/core/types';
import { normalizeSpeechRate } from '@/core/validation';
import { triggerDownloadFromUrl } from '@/utils/download';

interface SettingsModalProps {
  open: boolean;
  settings: StudySettings;
  onClose: () => void;
  onSaveSettings: (patch: Partial<StudySettings>) => Promise<StudySettings>;
  onRestoreBackup: (jsonText: string) => Promise<{ deckCount: number; cardCount: number; logCount: number }>;
  onResetSeed: () => Promise<void>;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export function SettingsModal({
  open,
  settings,
  onClose,
  onSaveSettings,
  onRestoreBackup,
  onResetSeed,
  onToast,
}: SettingsModalProps): React.JSX.Element {
  const [dailyNewLimit, setDailyNewLimit] = useState(String(settings.dailyNewLimit));
  const [dailyReviewLimit, setDailyReviewLimit] = useState(String(settings.dailyReviewLimit));
  const [accent, setAccent] = useState<PronunciationAccent>(settings.accent);
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [defaultStudyMode, setDefaultStudyMode] = useState<StudyMode>(settings.defaultStudyMode);
  const [autoPlayAudio, setAutoPlayAudio] = useState<boolean>(settings.autoPlayAudio);
  const [speechRate, setSpeechRate] = useState<SpeechRate>(settings.speechRate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmSeedOpen, setConfirmSeedOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDailyNewLimit(String(settings.dailyNewLimit));
    setDailyReviewLimit(String(settings.dailyReviewLimit));
    setAccent(settings.accent);
    setTheme(settings.theme);
    setDefaultStudyMode(settings.defaultStudyMode);
    setAutoPlayAudio(settings.autoPlayAudio);
    setSpeechRate(settings.speechRate);
    setError('');
  }, [open, settings]);

  async function handleSave(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const newLim = Number(dailyNewLimit);
    const revLim = Number(dailyReviewLimit);
    if (!Number.isInteger(newLim) || newLim < 1 || newLim > 500) {
      setError('Giới hạn thẻ mới mỗi ngày phải là số nguyên từ 1 đến 500.');
      return;
    }
    if (!Number.isInteger(revLim) || revLim < 1 || revLim > 2000) {
      setError('Giới hạn thẻ ôn mỗi ngày phải là số nguyên từ 1 đến 2000.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await onSaveSettings({
        dailyNewLimit: newLim,
        dailyReviewLimit: revLim,
        accent,
        theme,
        defaultStudyMode,
        autoPlayAudio,
        speechRate,
      });
      onToast('Đã lưu cài đặt học tập.', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cài đặt.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadBackup(): Promise<void> {
    try {
      await triggerDownloadFromUrl(
        '/api/backup',
        `aeromech-lexicon-backup-${getLocalDateKey(Date.now())}.json`,
      );
      onToast('Đã tải xuống bản sao lưu JSON.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xuất sao lưu.', 'error');
    }
  }

  async function handleRestoreFile(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      onToast('Tệp sao lưu vượt quá giới hạn 20 MB.', 'error');
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      const counts = await onRestoreBackup(text);
      onToast(
        `Đã khôi phục ${counts.deckCount} bộ thẻ, ${counts.cardCount} thẻ và ${counts.logCount} lượt ôn.`,
        'success',
      );
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể khôi phục tệp sao lưu.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmResetSeed(): Promise<void> {
    setBusy(true);
    try {
      await onResetSeed();
      setConfirmSeedOpen(false);
      onToast('Đã khôi phục bộ thẻ mẫu ban đầu.', 'success');
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể đặt lại dữ liệu mẫu.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Cài đặt học tập &amp; Dữ liệu</DialogTitle>
            <DialogDescription className="sr-only">
              Cấu hình học tập, giao diện và sao lưu dữ liệu.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="set-new-limit">Thẻ mới tối đa / ngày</Label>
                <Input
                  id="set-new-limit"
                  type="number"
                  min={1}
                  max={500}
                  value={dailyNewLimit}
                  onChange={(e) => setDailyNewLimit(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="set-rev-limit">Lượt ôn tối đa / ngày</Label>
                <Input
                  id="set-rev-limit"
                  type="number"
                  min={1}
                  max={2000}
                  value={dailyReviewLimit}
                  onChange={(e) => setDailyReviewLimit(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="set-theme">Giao diện</Label>
                <Select value={theme} onValueChange={(v) => setTheme(v as ThemeMode)}>
                  <SelectTrigger id="set-theme">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">Sáng (Giấy ấm)</SelectItem>
                    <SelectItem value="dark">Tối (Đêm dịu)</SelectItem>
                    <SelectItem value="system">Theo hệ thống</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-accent">Giọng phát âm</Label>
                <Select
                  value={accent}
                  onValueChange={(v) => setAccent(v as PronunciationAccent)}
                >
                  <SelectTrigger id="set-accent">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en-GB">Anh – Anh (UK)</SelectItem>
                    <SelectItem value="en-US">Anh – Mỹ (US)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-mode">Chế độ mặc định</Label>
                <Select
                  value={defaultStudyMode}
                  onValueChange={(v) => setDefaultStudyMode(v as StudyMode)}
                >
                  <SelectTrigger id="set-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="standard">Tiêu chuẩn</SelectItem>
                    <SelectItem value="reverse">Đảo chiều</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="set-speech-rate">Tốc độ đọc</Label>
                <Select
                  value={String(speechRate)}
                  onValueChange={(v) => setSpeechRate(normalizeSpeechRate(Number(v)))}
                >
                  <SelectTrigger id="set-speech-rate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0.8">0.8×</SelectItem>
                    <SelectItem value="1">1.0×</SelectItem>
                    <SelectItem value="1.2">1.2×</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex min-h-10 items-center justify-between gap-3 rounded-xl border border-line bg-subtle/40 px-3 py-2 sm:self-end">
                <Label htmlFor="set-auto-play" className="cursor-pointer">
                  Tự động phát âm
                </Label>
                <Switch
                  id="set-auto-play"
                  checked={autoPlayAudio}
                  onCheckedChange={setAutoPlayAudio}
                />
              </div>
            </div>

            {error ? <p className="text-xs font-medium text-again">{error}</p> : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Đóng
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu cài đặt'}
              </Button>
            </DialogFooter>
          </form>

          <Separator />

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Sao lưu &amp; Khôi phục dữ liệu
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleDownloadBackup}>
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Xuất sao lưu JSON</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Khôi phục từ JSON</span>
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreFile}
                className="hidden"
                aria-hidden="true"
              />

              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => setConfirmSeedOpen(true)}
                className="text-again hover:bg-again-soft hover:text-again"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Đặt lại dữ liệu mẫu</span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmSeedOpen}
        title="Đặt lại về bộ thẻ mẫu ban đầu?"
        description="Toàn bộ bộ thẻ, thẻ thuật ngữ và lịch sử ôn tập hiện tại sẽ bị thay thế bằng dữ liệu mẫu Cơ khí – Hàng không ban đầu. Hãy xuất sao lưu JSON trước nếu cần giữ lại."
        confirmLabel="Đặt lại dữ liệu"
        destructive
        busy={busy}
        onCancel={() => setConfirmSeedOpen(false)}
        onConfirm={handleConfirmResetSeed}
      />
    </>
  );
}
