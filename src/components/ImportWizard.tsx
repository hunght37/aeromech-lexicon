'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type {
  CardFieldKey,
  CardType,
  DeckWithStats,
  DuplicateStrategy,
  ImportCommitResult,
  ImportPreviewResponse,
} from '@/core/types';
import {
  CARD_FIELD_META,
  CARD_TYPE_META,
  CARD_TYPE_ORDER,
  MAX_FILE_SIZE_BYTES,
  MAX_IMPORT_GENERATED_CARDS,
} from '@/core/types';
import { cn } from '@/lib/utils';

interface ImportWizardProps {
  decks: readonly DeckWithStats[];
  initialDeckId?: string;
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
  onImportDone: (deckId: string) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const SKIP_SENTINEL = '__skip__';
const NEW_DECK_SENTINEL = '__new__';

const STATUS_BADGE: Record<
  ImportPreviewResponse['preview']['sampleRows'][number]['status'],
  { label: string; variant: 'good' | 'again' | 'hard' | 'secondary' }
> = {
  valid: { label: 'Hợp lệ', variant: 'good' },
  invalid: { label: 'Lỗi', variant: 'again' },
  'duplicate-existing': { label: 'Trùng bộ thẻ', variant: 'hard' },
  'duplicate-in-file': { label: 'Trùng trong file', variant: 'secondary' },
};

export function ImportWizard({
  decks,
  initialDeckId,
  previewImport,
  commitImport,
  onImportDone,
  onToast,
}: ImportWizardProps): React.JSX.Element {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [mapping, setMapping] = useState<Array<CardFieldKey | null>>([]);
  const [targetDeckId, setTargetDeckId] = useState(
    initialDeckId || decks[0]?.id || NEW_DECK_SENTINEL,
  );
  const [newDeckName, setNewDeckName] = useState('');
  const [strategy, setStrategy] = useState<DuplicateStrategy>('skip');
  const [cardTypes, setCardTypes] = useState<CardType[]>(['basic']);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');
  const [lastResult, setLastResult] = useState<ImportCommitResult | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialDeckId) {
      setTargetDeckId(initialDeckId);
    } else if (!targetDeckId && decks[0]) {
      setTargetDeckId(decks[0].id);
    }
  }, [initialDeckId, decks, targetDeckId]);

  const requestPreview = useCallback(
    async (params: {
      nextFile: File;
      sheetName?: string;
      headerFlag?: boolean;
      customMapping?: Array<CardFieldKey | null>;
      deckIdForDup?: string;
    }) => {
      setLoading(true);
      setError('');
      setLastResult(null);
      try {
        const fd = new FormData();
        fd.append('file', params.nextFile);
        if (params.sheetName) fd.append('sheetName', params.sheetName);
        if (params.headerFlag !== undefined) {
          fd.append('hasHeader', params.headerFlag ? 'true' : 'false');
        }
        if (params.customMapping) {
          fd.append('mapping', JSON.stringify(params.customMapping));
        }
        if (params.deckIdForDup && params.deckIdForDup !== NEW_DECK_SENTINEL) {
          fd.append('deckId', params.deckIdForDup);
        }
        const data = await previewImport(fd);
        setPreview(data);
        setSelectedSheet(data.selectedSheet);
        setHasHeader(data.hasHeader);
        setMapping(data.mapping);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể đọc tệp bảng tính.');
      } finally {
        setLoading(false);
      }
    },
    [previewImport],
  );

  function handleSelectFile(nextFile: File | null): void {
    if (!nextFile) return;
    if (nextFile.size > MAX_FILE_SIZE_BYTES) {
      setError('Tệp vượt quá dung lượng tối đa 10 MB.');
      return;
    }
    const lower = nextFile.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv')) {
      setError('Định dạng tệp chưa được hỗ trợ. Vui lòng chọn tệp .xlsx, .xls hoặc .csv.');
      return;
    }
    setFile(nextFile);
    void requestPreview({
      nextFile,
      headerFlag: true,
      deckIdForDup: targetDeckId,
    });
  }

  function handleMappingChange(colIndex: number, value: string): void {
    if (!file || !preview) return;
    const nextField: CardFieldKey | null =
      value === SKIP_SENTINEL ? null : (value as CardFieldKey);
    const nextMapping = mapping.map((item, idx) => {
      if (idx === colIndex) return nextField;
      if (nextField !== null && item === nextField) return null;
      return item;
    });
    setMapping(nextMapping);
    void requestPreview({
      nextFile: file,
      sheetName: selectedSheet,
      headerFlag: hasHeader,
      customMapping: nextMapping,
      deckIdForDup: targetDeckId,
    });
  }

  function handleSheetChange(sheet: string): void {
    if (!file) return;
    setSelectedSheet(sheet);
    void requestPreview({
      nextFile: file,
      sheetName: sheet,
      headerFlag: hasHeader,
      deckIdForDup: targetDeckId,
    });
  }

  function handleHeaderToggle(checked: boolean): void {
    if (!file) return;
    setHasHeader(checked);
    void requestPreview({
      nextFile: file,
      sheetName: selectedSheet,
      headerFlag: checked,
      deckIdForDup: targetDeckId,
    });
  }

  function handleTargetDeckChange(value: string): void {
    setTargetDeckId(value);
    if (file && preview) {
      void requestPreview({
        nextFile: file,
        sheetName: selectedSheet,
        headerFlag: hasHeader,
        customMapping: mapping,
        deckIdForDup: value,
      });
    }
  }

  function handleToggleCardType(cardType: CardType, checked: boolean): void {
    setCardTypes((prev) => {
      const nextSet = new Set<CardType>(prev);
      if (checked) {
        nextSet.add(cardType);
      } else {
        nextSet.delete(cardType);
      }
      return CARD_TYPE_ORDER.filter((type) => nextSet.has(type));
    });
  }

  async function handleCommit(): Promise<void> {
    if (!file || !preview) return;
    if (!preview.preview.hasRequiredMapping) {
      setError('Vui lòng ánh xạ đủ 2 cột bắt buộc: Từ vựng và Nghĩa tiếng Việt.');
      return;
    }
    if (cardTypes.length === 0) {
      setError('Vui lòng chọn ít nhất 1 loại thẻ để nhập.');
      return;
    }
    const isCreatingDeck = targetDeckId === NEW_DECK_SENTINEL;
    if (isCreatingDeck && !newDeckName.trim()) {
      setError('Vui lòng nhập tên bộ thẻ mới.');
      return;
    }

    setCommitting(true);
    setError('');
    try {
      const result = await commitImport({
        file,
        sheetName: selectedSheet,
        hasHeader,
        mapping,
        strategy,
        cardTypes,
        ...(isCreatingDeck ? { newDeckName: newDeckName.trim() } : { deckId: targetDeckId }),
      });
      setLastResult(result);
      onToast(
        `Nhập thành công: +${result.insertedCount} thẻ mới, ${result.updatedCount} thẻ cập nhật, ${result.skippedCount} lượt thẻ bỏ qua.`,
        'success',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể hoàn tất nhập dữ liệu.');
    } finally {
      setCommitting(false);
    }
  }

  function handleResetFile(): void {
    setFile(null);
    setPreview(null);
    setMapping([]);
    setSelectedSheet('');
    setCardTypes(['basic']);
    setError('');
    setLastResult(null);
  }

  const hasRequiredMapping = preview?.preview.hasRequiredMapping ?? false;
  const previewCounts = preview?.preview.counts ?? null;
  const selectedTypeCount = cardTypes.length;
  const validRowTotal = previewCounts
    ? previewCounts.valid + previewCounts.duplicateExisting + previewCounts.duplicateInFile
    : 0;
  const estimatedMax =
    previewCounts && hasRequiredMapping
      ? strategy === 'keep'
        ? validRowTotal * selectedTypeCount
        : (previewCounts.valid + previewCounts.duplicateExisting) * selectedTypeCount
      : 0;
  const exceedsImportCardLimit =
    hasRequiredMapping && selectedTypeCount > 0 && estimatedMax > MAX_IMPORT_GENERATED_CARDS;
  const estimatedSummary =
    previewCounts && selectedTypeCount > 0
      ? !hasRequiredMapping
        ? 'Vui lòng ánh xạ đủ 2 cột bắt buộc để xem ước tính số thẻ.'
        : strategy === 'keep'
          ? `Dự kiến tạo ${estimatedMax.toLocaleString('vi-VN')} thẻ (${validRowTotal.toLocaleString('vi-VN')} dòng hợp lệ × ${selectedTypeCount} loại).`
          : strategy === 'skip'
            ? previewCounts.duplicateExisting === 0
              ? `Dự kiến tạo ${(previewCounts.valid * selectedTypeCount).toLocaleString('vi-VN')} thẻ (${previewCounts.valid.toLocaleString('vi-VN')} từ mới × ${selectedTypeCount} loại).`
              : `Dự kiến tạo ${(previewCounts.valid * selectedTypeCount).toLocaleString('vi-VN')}–${estimatedMax.toLocaleString('vi-VN')} thẻ (${selectedTypeCount} loại; tùy loại thẻ đã có của ${previewCounts.duplicateExisting.toLocaleString('vi-VN')} từ trùng).`
            : previewCounts.duplicateExisting === 0
              ? `Dự kiến tạo ${estimatedMax.toLocaleString('vi-VN')} thẻ (${previewCounts.valid.toLocaleString('vi-VN')} từ mới × ${selectedTypeCount} loại).`
              : `Dự kiến tối đa ${estimatedMax.toLocaleString('vi-VN')} thẻ xử lý (${selectedTypeCount} loại; cập nhật thẻ đã có và tạo mới loại còn thiếu).`
      : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
            Nhập từ vựng từ Excel / CSV
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a
              href="/mau-nhap-the-huong-dan.xlsx"
              download="mau-nhap-the-huong-dan.xlsx"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Template hướng dẫn</span>
            </a>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a
              href="/mau-tu-vung-co-khi-hang-khong.xlsx"
              download="mau-tu-vung-co-khi-hang-khong.xlsx"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>File Excel mẫu</span>
            </a>
          </Button>
        </div>
      </div>

      {/* Dropzone */}
      {!file ? (
        <Card>
          <CardContent className="p-6">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0] ?? null;
                handleSelectFile(dropped);
              }}
              className={cn(
                'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors',
                dragActive ? 'border-accent bg-accent-soft/50' : 'border-line bg-subtle/40',
              )}
            >
              <Upload className="mb-3 h-8 w-8 text-accent" aria-hidden="true" />
              <p className="text-base font-medium text-ink">
                Kéo thả tệp .xlsx, .xls hoặc .csv vào đây
              </p>
              <p className="mt-1 text-xs text-muted">
                Tối đa 10 MB · 10.000 dòng / trang tính · Chỉ cần cột Từ vựng và Nghĩa tiếng Việt.
              </p>
              <Button
                type="button"
                className="mt-5"
                onClick={() => inputRef.current?.click()}
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                <span>Chọn tệp từ máy tính</span>
              </Button>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                aria-hidden="true"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  handleSelectFile(chosen);
                }}
              />
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Selected file summary */}
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{file.name}</p>
                  <p className="text-xs text-muted tabular-nums">
                    {(file.size / 1024).toFixed(1)} KB
                    {preview && preview.truncatedCellCount > 0
                      ? ` · ${preview.truncatedCellCount} ô vượt 2.000 ký tự đã được cắt ngắn`
                      : ''}
                  </p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={handleResetFile}>
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Đổi tệp khác</span>
              </Button>
            </CardContent>
          </Card>

          {loading && !preview ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted">
                Đang phân tích tệp...
              </CardContent>
            </Card>
          ) : null}

          {preview ? (
            <>
              {/* Sheet, header toggle, destination deck, duplicate strategy */}
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle>1. Nguồn dữ liệu &amp; Bộ thẻ đích</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="import-sheet">Trang tính (Sheet)</Label>
                      <Select value={selectedSheet} onValueChange={handleSheetChange}>
                        <SelectTrigger id="import-sheet">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {preview.sheetNames.map((name) => (
                            <SelectItem key={name} value={name}>
                              {name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-line bg-subtle/40 px-3.5 py-2.5">
                      <div>
                        <p className="text-sm font-medium text-ink">Dòng đầu là tiêu đề cột</p>
                        <p className="text-xs text-muted">Tắt nếu file không có hàng tên cột.</p>
                      </div>
                      <Switch
                        checked={hasHeader}
                        onCheckedChange={handleHeaderToggle}
                        aria-label="Dòng đầu là tiêu đề cột"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="import-deck">Bộ thẻ đích</Label>
                      <Select value={targetDeckId} onValueChange={handleTargetDeckChange}>
                        <SelectTrigger id="import-deck">
                          <SelectValue placeholder="Chọn bộ thẻ" />
                        </SelectTrigger>
                        <SelectContent>
                          {decks.map((d) => (
                            <SelectItem key={d.id} value={d.id}>
                              {d.name} ({d.stats.total} thẻ)
                            </SelectItem>
                          ))}
                          <SelectItem value={NEW_DECK_SENTINEL}>
                            + Tạo bộ thẻ mới khi nhập
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {targetDeckId === NEW_DECK_SENTINEL ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="import-new-deck-name">Tên bộ thẻ mới *</Label>
                        <Input
                          id="import-new-deck-name"
                          value={newDeckName}
                          onChange={(e) => setNewDeckName(e.target.value)}
                          placeholder="VD: AE4201 — Cơ học bay"
                          maxLength={120}
                        />
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle>2. Xử lý từ trùng lặp</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <RadioGroup
                      value={strategy}
                      onValueChange={(v) => setStrategy(v as DuplicateStrategy)}
                      className="space-y-2.5"
                    >
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-subtle/30 p-3 hover:bg-subtle/60">
                        <RadioGroupItem value="skip" id="dup-skip" className="mt-0.5" />
                        <div>
                          <span className="text-sm font-medium text-ink">Bỏ qua thẻ trùng</span>
                          <p className="text-xs text-muted">
                            Bỏ qua cặp (từ, loại thẻ) đã có và chỉ thêm các loại thẻ còn thiếu.
                          </p>
                        </div>
                      </label>

                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-subtle/30 p-3 hover:bg-subtle/60">
                        <RadioGroupItem value="update" id="dup-update" className="mt-0.5" />
                        <div>
                          <span className="text-sm font-medium text-ink">
                            Cập nhật nội dung (giữ nguyên tiến độ SRS)
                          </span>
                          <p className="text-xs text-muted">
                            Cập nhật cặp (từ, loại thẻ) đã có mà không mất SRS; thêm mới các loại còn thiếu.
                          </p>
                        </div>
                      </label>

                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-subtle/30 p-3 hover:bg-subtle/60">
                        <RadioGroupItem value="keep" id="dup-keep" className="mt-0.5" />
                        <div>
                          <span className="text-sm font-medium text-ink">Giữ tất cả (tạo bản sao)</span>
                          <p className="text-xs text-muted">
                            Thêm toàn bộ dòng hợp lệ cho mọi loại thẻ đã chọn thành thẻ riêng biệt.
                          </p>
                        </div>
                      </label>
                    </RadioGroup>
                  </CardContent>
                </Card>
              </div>

              {/* Card types to generate */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle id="import-card-types-heading">3. Loại thẻ cần tạo</CardTitle>
                      <CardDescription>
                        Chọn 1–5 loại thẻ sẽ được tạo cho mỗi dòng từ vựng hợp lệ.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={committing || cardTypes.length === CARD_TYPE_ORDER.length}
                        onClick={() => setCardTypes([...CARD_TYPE_ORDER])}
                      >
                        Chọn tất cả
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          committing || (cardTypes.length === 1 && cardTypes[0] === 'basic')
                        }
                        onClick={() => setCardTypes(['basic'])}
                      >
                        Chỉ thẻ thường
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div
                    role="group"
                    aria-labelledby="import-card-types-heading"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {CARD_TYPE_META.map((meta) => {
                      const inputId = `import-card-type-${meta.value}`;
                      const checked = cardTypes.includes(meta.value);
                      return (
                        <label
                          key={meta.value}
                          htmlFor={inputId}
                          className={cn(
                            'relative flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition-colors',
                            checked
                              ? 'border-accent bg-accent-soft font-medium text-accent'
                              : 'border-line bg-subtle/30 text-ink hover:bg-subtle/60',
                            committing && 'cursor-not-allowed opacity-60',
                          )}
                        >
                          <input
                            id={inputId}
                            type="checkbox"
                            className="peer sr-only"
                            checked={checked}
                            disabled={committing}
                            aria-invalid={cardTypes.length === 0 || undefined}
                            aria-describedby={
                              cardTypes.length === 0
                                ? 'import-card-types-error'
                                : exceedsImportCardLimit
                                  ? 'import-card-types-summary import-card-limit-warning'
                                  : 'import-card-types-summary'
                            }
                            onChange={(e) => handleToggleCardType(meta.value, e.target.checked)}
                          />
                          <span
                            aria-hidden="true"
                            className={cn(
                              'flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
                              checked
                                ? 'border-accent bg-accent text-accent-contrast'
                                : 'border-muted bg-surface',
                            )}
                          >
                            {checked ? (
                              <Check className="h-3 w-3" strokeWidth={2.75} aria-hidden="true" />
                            ) : null}
                          </span>
                          <span className="min-w-0 leading-snug">{meta.labelVi}</span>
                        </label>
                      );
                    })}
                  </div>

                  {cardTypes.length === 0 ? (
                    <p
                      id="import-card-types-error"
                      role="alert"
                      className="mt-2.5 text-xs font-medium text-again"
                    >
                      Vui lòng chọn ít nhất 1 loại thẻ để nhập.
                    </p>
                  ) : (
                    <>
                      <p
                        id="import-card-types-summary"
                        role="status"
                        className="mt-2.5 text-xs text-muted tabular-nums"
                      >
                        {estimatedSummary}
                      </p>
                      {exceedsImportCardLimit ? (
                        <p
                          id="import-card-limit-warning"
                          role="status"
                          className={cn(
                            'mt-1.5 text-xs font-medium tabular-nums',
                            strategy === 'keep' ? 'text-again' : 'text-hard',
                          )}
                        >
                          {strategy === 'keep'
                            ? `Số thẻ cần tạo (${estimatedMax.toLocaleString('vi-VN')}) vượt quá giới hạn ${MAX_IMPORT_GENERATED_CARDS.toLocaleString('vi-VN')} thẻ mỗi lần nhập. Không thể nhập cho đến khi tách nhỏ tệp Excel hoặc giảm số loại thẻ.`
                            : `Cảnh báo: Ước tính vượt quá giới hạn ${MAX_IMPORT_GENERATED_CARDS.toLocaleString('vi-VN')} thẻ mỗi lần nhập. Vui lòng tách nhỏ tệp Excel hoặc giảm số loại thẻ nếu thực tế vượt ngưỡng.`}
                        </p>
                      ) : null}
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Column mapping */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle>4. Ánh xạ cột dữ liệu</CardTitle>
                  <CardDescription>
                    Bắt buộc ánh xạ <strong className="text-ink">Từ vựng / Cụm từ</strong> và{' '}
                    <strong className="text-ink">Nghĩa tiếng Việt</strong>.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {preview.headers.map((header, idx) => (
                    <div key={`${header}-${idx}`} className="min-w-0 space-y-1">
                      <Label htmlFor={`map-col-${idx}`} className="truncate block text-muted">
                        Cột: <span className="text-ink font-semibold">{header}</span>
                      </Label>
                      <Select
                        value={mapping[idx] ?? SKIP_SENTINEL}
                        onValueChange={(val) => handleMappingChange(idx, val)}
                      >
                        <SelectTrigger id={`map-col-${idx}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={SKIP_SENTINEL}>— Bỏ qua cột này —</SelectItem>
                          {CARD_FIELD_META.map((field) => (
                            <SelectItem key={field.key} value={field.key}>
                              {field.labelVi}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Preview counts & 10-row sample table */}
              <Card className="overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>5. Xem trước 10 dòng đầu</CardTitle>
                      <CardDescription className="tabular-nums">
                        Tổng {preview.preview.counts.total} dòng dữ liệu được quét từ trang tính.
                        &nbsp;&quot;Trùng bộ thẻ&quot; tính theo từ đã có ít nhất 1 thẻ; khi nhập sẽ
                        kiểm tra theo từng cặp (từ, loại thẻ).
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-1.5 font-mono tabular-nums">
                      <Badge variant="good">{preview.preview.counts.valid} hợp lệ</Badge>
                      <Badge variant="again">{preview.preview.counts.invalid} lỗi</Badge>
                      <Badge variant="hard">
                        {preview.preview.counts.duplicateExisting} trùng bộ thẻ
                      </Badge>
                      <Badge variant="secondary">
                        {preview.preview.counts.duplicateInFile} trùng trong file
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Dòng</TableHead>
                        <TableHead>Trạng thái</TableHead>
                        <TableHead>Từ vựng</TableHead>
                        <TableHead>Nghĩa tiếng Việt</TableHead>
                        <TableHead>Ghi chú kiểm tra</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.preview.sampleRows.map((row) => {
                        const badge = STATUS_BADGE[row.status];
                        return (
                          <TableRow key={row.rowNumber}>
                            <TableCell className="font-mono text-xs text-muted tabular-nums">
                              {row.rowNumber}
                            </TableCell>
                            <TableCell>
                              <Badge variant={badge.variant}>{badge.label}</Badge>
                            </TableCell>
                            <TableCell className="font-serif font-medium text-ink">
                              {row.data.term || '—'}
                            </TableCell>
                            <TableCell className="text-sm text-ink">
                              {row.data.meaningVi || '—'}
                            </TableCell>
                            <TableCell className="text-xs text-muted">
                              {row.reason || 'Sẵn sàng nhập'}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              {/* Commit bar */}
              {lastResult ? (
                <Card className="border-good/35 bg-good-soft/50">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="h-5 w-5 text-good shrink-0" aria-hidden="true" />
                      <div className="text-sm text-ink tabular-nums">
                        Đã nhập vào bộ thẻ <strong>{lastResult.deck.name}</strong>:{' '}
                        <strong>+{lastResult.insertedCount}</strong> thẻ mới,{' '}
                        <strong>{lastResult.updatedCount}</strong> thẻ cập nhật,{' '}
                        <strong>{lastResult.skippedCount}</strong> lượt thẻ bỏ qua,{' '}
                        <strong>{lastResult.invalidCount}</strong> dòng lỗi.
                      </div>
                    </div>
                    <Button size="sm" onClick={() => onImportDone(lastResult.deck.id)}>
                      Mở bộ thẻ vừa nhập
                    </Button>
                  </CardContent>
                </Card>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="outline" onClick={handleResetFile} disabled={committing}>
                  Hủy
                </Button>
                <Button
                  onClick={() => void handleCommit()}
                  aria-describedby={
                    exceedsImportCardLimit ? 'import-card-limit-warning' : undefined
                  }
                  disabled={
                    committing ||
                    loading ||
                    !preview.preview.hasRequiredMapping ||
                    cardTypes.length === 0 ||
                    (strategy === 'keep' && exceedsImportCardLimit)
                  }
                >
                  {committing ? 'Đang nhập dữ liệu...' : 'Xác nhận nhập dữ liệu'}
                </Button>
              </div>
            </>
          ) : null}
        </div>
      )}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-again/35 bg-again-soft px-4 py-3 text-sm text-again"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}
