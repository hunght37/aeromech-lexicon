'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  CreditCard,
  Keyboard,
  ListChecks,
  ListTodo,
} from 'lucide-react';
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
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { getSiblingCardTypes } from '@/core/card-variants';
import { POS_OPTIONS, parsePosSelection, togglePosToken, type PosCode } from '@/core/pos';
import { splitTagsInput } from '@/core/text';
import type { Card, CardContentInput, CardType, DeckWithStats } from '@/core/types';
import { CARD_TYPE_META, CARD_TYPE_ORDER, MAX_CELL_LENGTH } from '@/core/types';
import { VALID_CARD_TYPES } from '@/core/validation';
import { cn } from '@/lib/utils';

const POS_INPUT_IDS: Record<PosCode, string> = {
  'v.': 'card-pos-v',
  'n.': 'card-pos-n',
  'adj.': 'card-pos-adj',
  'adv.': 'card-pos-adv',
};

const POS_PANEL_WIDTH = 224; // w-56 (14rem)
const POS_PANEL_GAP = 12;
const POS_VIEWPORT_MARGIN = 12;
const POS_PANEL_FALLBACK_HEIGHT = 248;

type PosPopoverPlacement =
  | { readonly mode: 'below' }
  | { readonly mode: 'side'; readonly left: number; readonly top: number };

function isSamePlacement(a: PosPopoverPlacement, b: PosPopoverPlacement): boolean {
  if (a.mode !== b.mode) return false;
  if (a.mode === 'below' || b.mode === 'below') return true;
  return a.left === b.left && a.top === b.top;
}

const CARD_TYPE_LABEL_MAP = new Map<CardType, string>(
  CARD_TYPE_META.map((meta) => [meta.value, meta.labelVi]),
);

const CARD_TYPE_ICONS: Record<CardType, React.ComponentType<{ className?: string }>> = {
  basic: CreditCard,
  reverse: ArrowLeftRight,
  typed: Keyboard,
  mcq_en_vi: ListChecks,
  mcq_vi_en: ListTodo,
};

type CardFormErrorField = 'deck' | 'term' | 'meaningVi';

interface CardFormModalProps {
  open: boolean;
  decks: readonly DeckWithStats[];
  initialDeckId: string;
  editingCard: Card | null;
  onClose: () => void;
  onSave: (
    payload: CardContentInput & {
      deckId: string;
      suspended?: boolean;
      autoCreateMissingTypes?: boolean;
    },
    editingId: string | null,
  ) => Promise<void>;
}

export function CardFormModal({
  open,
  decks,
  initialDeckId,
  editingCard,
  onClose,
  onSave,
}: CardFormModalProps): React.JSX.Element {
  const [deckId, setDeckId] = useState(initialDeckId);
  const [cardType, setCardType] = useState<CardType>('basic');
  const [term, setTerm] = useState('');
  const [ipa, setIpa] = useState('');
  const [pos, setPos] = useState('');
  const [meaningVi, setMeaningVi] = useState('');
  const [collocations, setCollocations] = useState('');
  const [synonyms, setSynonyms] = useState('');
  const [antonyms, setAntonyms] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [suspended, setSuspended] = useState(false);
  const [autoCreateMissingTypes, setAutoCreateMissingTypes] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<CardFormErrorField | null>(null);
  const [posOpen, setPosOpen] = useState(false);
  const [posPlacement, setPosPlacement] = useState<PosPopoverPlacement>({ mode: 'below' });
  const prevResetKeyRef = useRef<string | null>(null);
  const dialogContentRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const posFieldRef = useRef<HTMLDivElement>(null);
  const posTriggerWrapRef = useRef<HTMLDivElement>(null);
  const posInputRef = useRef<HTMLInputElement>(null);
  const posPopoverRef = useRef<HTMLDivElement>(null);
  const skipNextFocusOpenRef = useRef(false);

  function computePosPlacement(): PosPopoverPlacement {
    const dialogEl = dialogContentRef.current;
    const anchorEl = posTriggerWrapRef.current;
    if (!dialogEl || !anchorEl) {
      return { mode: 'below' };
    }
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
    const dialogRect = dialogEl.getBoundingClientRect();
    const rightSpace = viewportWidth - dialogRect.right;
    if (rightSpace < POS_PANEL_WIDTH + POS_PANEL_GAP + POS_VIEWPORT_MARGIN) {
      return { mode: 'below' };
    }
    const anchorRect = anchorEl.getBoundingClientRect();
    const panelHeight = posPopoverRef.current?.offsetHeight || POS_PANEL_FALLBACK_HEIGHT;
    const left = dialogRect.width - dialogEl.clientLeft + POS_PANEL_GAP;
    const rawTop = anchorRect.top - dialogRect.top - dialogEl.clientTop;
    const minTop = POS_VIEWPORT_MARGIN - dialogRect.top - dialogEl.clientTop;
    const maxTop =
      viewportHeight - POS_VIEWPORT_MARGIN - panelHeight - dialogRect.top - dialogEl.clientTop;
    const top = Math.max(minTop, Math.min(rawTop, Math.max(minTop, maxTop)));
    return { mode: 'side', left, top };
  }

  function openPosPopover(): void {
    const next = computePosPlacement();
    setPosPlacement((prev) => (isSamePlacement(prev, next) ? prev : next));
    setPosOpen(true);
  }

  useEffect(() => {
    if (!open) {
      prevResetKeyRef.current = null;
      setPosOpen(false);
      skipNextFocusOpenRef.current = false;
      return;
    }
    const resetKey = editingCard ? editingCard.id : `new::${initialDeckId}`;
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;

    setPosOpen(false);
    skipNextFocusOpenRef.current = false;
    setError('');
    setErrorField(null);
    if (editingCard) {
      setDeckId(editingCard.deckId);
      setCardType(editingCard.cardType);
      setTerm(editingCard.term);
      setIpa(editingCard.ipa);
      setPos(editingCard.pos);
      setMeaningVi(editingCard.meaningVi);
      setCollocations(editingCard.collocations);
      setSynonyms(editingCard.synonyms);
      setAntonyms(editingCard.antonyms);
      setTagsText(editingCard.tags.join('; '));
      setSuspended(editingCard.suspended);
    } else {
      setDeckId(initialDeckId);
      setCardType('basic');
      setTerm('');
      setIpa('');
      setPos('');
      setMeaningVi('');
      setCollocations('');
      setSynonyms('');
      setAntonyms('');
      setTagsText('');
      setSuspended(false);
      setAutoCreateMissingTypes(true);
    }
  }, [open, editingCard, initialDeckId]);

  useEffect(() => {
    if (!open || editingCard || decks.length === 0) return;
    setDeckId((prev) => prev || initialDeckId || decks[0]?.id || '');
  }, [open, editingCard, initialDeckId, decks]);

  useEffect(() => {
    if (!open || !posOpen) return;

    const syncPlacement = (closeIfHidden: boolean): void => {
      const next = computePosPlacement();
      if (closeIfHidden && next.mode === 'side') {
        const scrollEl = scrollContainerRef.current;
        const anchorEl = posTriggerWrapRef.current;
        if (scrollEl && anchorEl) {
          const scrollRect = scrollEl.getBoundingClientRect();
          const anchorRect = anchorEl.getBoundingClientRect();
          if (anchorRect.bottom <= scrollRect.top || anchorRect.top >= scrollRect.bottom) {
            setPosOpen(false);
            return;
          }
        }
      }
      setPosPlacement((prev) => (isSamePlacement(prev, next) ? prev : next));
    };

    syncPlacement(false);

    const handleResize = (): void => {
      syncPlacement(true);
    };
    const handleScroll = (): void => {
      syncPlacement(true);
    };
    const handlePointerDown = (e: PointerEvent): void => {
      const target = e.target;
      if (target instanceof Node && posFieldRef.current?.contains(target)) {
        return;
      }
      setPosOpen(false);
    };
    const handleFocusIn = (e: FocusEvent): void => {
      const target = e.target;
      if (target instanceof Node && posFieldRef.current?.contains(target)) {
        return;
      }
      setPosOpen(false);
    };

    const scrollEl = scrollContainerRef.current;
    window.addEventListener('resize', handleResize);
    scrollEl?.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('focusin', handleFocusIn);

    return () => {
      window.removeEventListener('resize', handleResize);
      scrollEl?.removeEventListener('scroll', handleScroll);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [open, posOpen, error]);

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setPosOpen(false);
    skipNextFocusOpenRef.current = false;
    const cleanTerm = term.trim();
    const cleanMeaning = meaningVi.trim();
    if (!deckId) {
      setErrorField('deck');
      setError('Vui lòng chọn bộ thẻ đích.');
      return;
    }
    if (cardType === 'reverse' || cardType === 'mcq_vi_en') {
      if (!cleanMeaning) {
        setErrorField('meaningVi');
        setError('Vui lòng nhập tiếng Việt.');
        return;
      }
      if (!cleanTerm) {
        setErrorField('term');
        setError('Vui lòng nhập tiếng Anh.');
        return;
      }
    } else {
      if (!cleanTerm) {
        setErrorField('term');
        setError('Vui lòng nhập tiếng Anh.');
        return;
      }
      if (!cleanMeaning) {
        setErrorField('meaningVi');
        setError('Vui lòng nhập tiếng Việt.');
        return;
      }
    }

    setBusy(true);
    setError('');
    setErrorField(null);
    try {
      await onSave(
        {
          deckId,
          cardType,
          term: cleanTerm,
          ipa: ipa.trim(),
          pos: pos.trim(),
          meaningVi: cleanMeaning,
          collocations: collocations.trim(),
          synonyms: synonyms.trim(),
          antonyms: antonyms.trim(),
          tags: splitTagsInput(tagsText),
          suspended,
          ...(!editingCard ? { autoCreateMissingTypes } : {}),
        },
        editingCard?.id ?? null,
      );
      onClose();
    } catch (err) {
      setErrorField(null);
      setError(err instanceof Error ? err.message : 'Không thể lưu thẻ.');
    } finally {
      setBusy(false);
    }
  }

  const isReversedPrompt = cardType === 'reverse' || cardType === 'mcq_vi_en';
  const selectedPosCodes = parsePosSelection(pos);

  const englishField = (
    <div key="card-term" className="space-y-1.5">
      <Label htmlFor="card-term">{isReversedPrompt ? 'Tiếng Anh' : 'Tiếng Anh *'}</Label>
      <Input
        id="card-term"
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          if (errorField === 'term') {
            setError('');
            setErrorField(null);
          }
        }}
        placeholder="VD: lift force"
        maxLength={MAX_CELL_LENGTH}
        aria-required="true"
        aria-invalid={errorField === 'term' || undefined}
        aria-describedby={error && errorField === 'term' ? 'card-form-error' : undefined}
      />
    </div>
  );

  const ipaField = (
    <div key="card-ipa" className="space-y-1.5">
      <Label htmlFor="card-ipa">Phiên âm</Label>
      <Input
        id="card-ipa"
        className="font-ipa"
        value={ipa}
        onChange={(e) => setIpa(e.target.value)}
        placeholder="/lɪft fɔːs/"
        maxLength={MAX_CELL_LENGTH}
      />
    </div>
  );

  const vietnameseField = (
    <div key="card-meaning-vi" className="space-y-1.5">
      <Label htmlFor="card-meaning-vi">{isReversedPrompt ? 'Tiếng Việt *' : 'Tiếng Việt'}</Label>
      <Input
        id="card-meaning-vi"
        value={meaningVi}
        onChange={(e) => {
          setMeaningVi(e.target.value);
          if (errorField === 'meaningVi') {
            setError('');
            setErrorField(null);
          }
        }}
        placeholder="lực nâng khí động"
        maxLength={MAX_CELL_LENGTH}
        aria-required="true"
        aria-invalid={errorField === 'meaningVi' || undefined}
        aria-describedby={error && errorField === 'meaningVi' ? 'card-form-error' : undefined}
      />
    </div>
  );

  const posField = (
    <div key="card-pos" ref={posFieldRef} className="space-y-1.5">
      <Label htmlFor="card-pos">Từ loại</Label>
      <div ref={posTriggerWrapRef} className="relative">
        <Input
          ref={posInputRef}
          id="card-pos"
          className="pr-9"
          value={pos}
          onChange={(e) => setPos(e.target.value)}
          onFocus={() => {
            if (skipNextFocusOpenRef.current) {
              skipNextFocusOpenRef.current = false;
              return;
            }
            openPosPopover();
          }}
          onClick={() => {
            skipNextFocusOpenRef.current = false;
            openPosPopover();
          }}
          placeholder="Chọn hoặc gõ: v., n., abbr."
          autoComplete="off"
          maxLength={MAX_CELL_LENGTH}
          aria-describedby={posOpen ? 'card-pos-hint' : undefined}
        />
        <button
          type="button"
          aria-label="Chọn từ loại"
          aria-expanded={posOpen}
          aria-controls={posOpen ? 'card-pos-popover' : undefined}
          onClick={() => {
            if (posOpen) {
              setPosOpen(false);
            } else {
              openPosPopover();
            }
          }}
          className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-subtle hover:text-ink"
        >
          <ChevronDown
            className={cn(
              'h-4 w-4 transition-transform duration-150 motion-reduce:transition-none',
              posOpen && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>
        {posOpen ? (
          <div
            id="card-pos-popover"
            ref={posPopoverRef}
            role="group"
            aria-label="Chọn từ loại"
            style={
              posPlacement.mode === 'side'
                ? { left: posPlacement.left, top: posPlacement.top }
                : undefined
            }
            className={cn(
              'rounded-xl border border-line bg-surface p-2.5 text-ink shadow-lg',
              posPlacement.mode === 'side'
                ? 'fixed z-[60] w-56 max-h-[calc(100vh-1.5rem)] overflow-y-auto'
                : 'absolute right-0 top-full z-20 mt-1.5 w-full sm:w-56',
            )}
          >
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted">
              Chọn từ loại
            </p>
            <div className="space-y-1">
              {POS_OPTIONS.map((opt) => {
                const optionId = POS_INPUT_IDS[opt.code];
                const checked = selectedPosCodes.has(opt.code);
                return (
                  <label
                    key={opt.code}
                    htmlFor={optionId}
                    className={cn(
                      'relative flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-sm transition-colors',
                      checked
                        ? 'border-accent bg-accent-soft font-medium text-accent'
                        : 'border-transparent bg-surface text-ink hover:border-line hover:bg-subtle/60',
                    )}
                  >
                    <input
                      id={optionId}
                      type="checkbox"
                      className="peer sr-only"
                      checked={checked}
                      onChange={(e) => {
                        const nextChecked = e.target.checked;
                        setPos((prev) => togglePosToken(prev, opt.code, nextChecked));
                      }}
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
                    <span className="min-w-0 truncate leading-snug">{opt.labelVi}</span>
                    <span className="ml-auto shrink-0 font-mono text-[11px] font-normal text-muted">
                      {opt.code}
                    </span>
                  </label>
                );
              })}
            </div>
            <p
              id="card-pos-hint"
              className="mt-2 border-t border-line pt-2 text-[11px] leading-relaxed text-muted"
            >
              Tích chọn nhanh hoặc gõ thêm (ngăn bằng dấu phẩy, lưu dạng v., n., adj., adv.).
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        ref={dialogContentRef}
        unclipped
        scrollContainerRef={scrollContainerRef}
        className="max-w-2xl"
        onEscapeKeyDown={(e) => {
          if (!posOpen) return;
          e.preventDefault();
          const returnFocus = posPopoverRef.current?.contains(document.activeElement) ?? false;
          setPosOpen(false);
          if (returnFocus) {
            skipNextFocusOpenRef.current = true;
            posInputRef.current?.focus();
            skipNextFocusOpenRef.current = false;
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{editingCard ? 'Chỉnh sửa thẻ thuật ngữ' : 'Thêm thẻ thuật ngữ mới'}</DialogTitle>
          <DialogDescription className="sr-only">
            Bộ thẻ, Tiếng Anh và Tiếng Việt là bắt buộc.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="min-w-0 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="card-deck">Bộ thẻ *</Label>
              <Select
                value={deckId}
                onValueChange={(nextDeckId) => {
                  setDeckId(nextDeckId);
                  if (errorField === 'deck') {
                    setError('');
                    setErrorField(null);
                  }
                }}
              >
                <SelectTrigger
                  id="card-deck"
                  aria-required="true"
                  aria-invalid={errorField === 'deck' || undefined}
                  aria-describedby={error && errorField === 'deck' ? 'card-form-error' : undefined}
                >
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
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <span id="card-type-label" className="block text-sm font-medium leading-none text-ink">
                Loại thẻ *
              </span>
              <RadioGroup
                value={cardType}
                onValueChange={(value) => {
                  if (VALID_CARD_TYPES.has(value)) {
                    setCardType(value as CardType);
                  }
                }}
                aria-labelledby="card-type-label"
                className="grid grid-cols-1 gap-2 sm:grid-cols-6"
              >
                {CARD_TYPE_META.map((opt) => {
                  const Icon = CARD_TYPE_ICONS[opt.value];
                  const active = cardType === opt.value;
                  const optionId = `card-type-${opt.value}`;
                  const colSpanClass =
                    opt.value === 'mcq_en_vi' || opt.value === 'mcq_vi_en'
                      ? 'sm:col-span-3'
                      : 'sm:col-span-2';
                  return (
                    <label
                      key={opt.value}
                      htmlFor={optionId}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors cursor-pointer',
                        colSpanClass,
                        active
                          ? 'border-accent bg-accent-soft text-accent font-medium'
                          : 'border-line bg-surface text-ink hover:border-accent/40 hover:bg-subtle/50',
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="leading-snug whitespace-normal">{opt.labelVi}</span>
                      </span>
                      <RadioGroupItem value={opt.value} id={optionId} className="shrink-0" />
                    </label>
                  );
                })}
              </RadioGroup>
            </div>

            {!editingCard ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-subtle/40 px-3.5 py-2.5 sm:col-span-2">
                <div className="min-w-0">
                  <label
                    htmlFor="card-auto-create-variants"
                    className="block cursor-pointer text-sm font-medium text-ink"
                  >
                    {`Tự động tạo ${CARD_TYPE_ORDER.length - 1} loại thẻ còn lại chưa có`}
                  </label>
                  <p id="card-auto-create-variants-desc" className="text-xs text-muted">
                    {`Tự tạo thêm ${getSiblingCardTypes(cardType)
                      .map((t) => CARD_TYPE_LABEL_MAP.get(t) ?? t)
                      .join(', ')} nếu thuật ngữ chưa có trong bộ thẻ.`}
                  </p>
                </div>
                <Switch
                  id="card-auto-create-variants"
                  checked={autoCreateMissingTypes}
                  onCheckedChange={setAutoCreateMissingTypes}
                  aria-describedby="card-auto-create-variants-desc"
                  className="shrink-0"
                />
              </div>
            ) : null}

            {isReversedPrompt
              ? [vietnameseField, englishField, ipaField, posField]
              : [englishField, vietnameseField, ipaField, posField]}

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="card-colloc">Cụm từ đi kèm / Thuật ngữ liên quan</Label>
              <Input
                id="card-colloc"
                value={collocations}
                onChange={(e) => setCollocations(e.target.value)}
                placeholder="lift coefficient; wing loading; aerodynamic lift"
                maxLength={2000}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="card-syn">Đồng nghĩa</Label>
              <Input
                id="card-syn"
                value={synonyms}
                onChange={(e) => setSynonyms(e.target.value)}
                placeholder="upward aerodynamic force"
                maxLength={2000}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="card-ant">Trái nghĩa</Label>
              <Input
                id="card-ant"
                value={antonyms}
                onChange={(e) => setAntonyms(e.target.value)}
                placeholder="downforce; weight"
                maxLength={2000}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="card-tags">Thẻ phân loại</Label>
              <Input
                id="card-tags"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="ME3041; Aerodynamics; UAV"
                maxLength={1000}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-subtle/40 px-3.5 py-2.5 sm:col-span-2">
              <div className="min-w-0">
                <label
                  htmlFor="card-suspended"
                  className="block cursor-pointer text-sm font-medium text-ink"
                >
                  Tạm ẩn thẻ khi ôn tập
                </label>
                <p id="card-suspended-desc" className="text-xs text-muted">
                  Thẻ tạm ẩn vẫn lưu trong kho nhưng không xuất hiện trong hàng đợi.
                </p>
              </div>
              <Switch
                id="card-suspended"
                checked={suspended}
                onCheckedChange={setSuspended}
                aria-describedby="card-suspended-desc"
              />
            </div>
          </div>

          {error ? (
            <p id="card-form-error" role="alert" className="text-xs font-medium text-again">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Đang lưu...' : editingCard ? 'Lưu thay đổi' : 'Thêm thẻ'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
