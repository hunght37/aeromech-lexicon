'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, CreditCard, Keyboard } from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import { FormulaBlock } from '@/components/MathText';
import { splitTagsInput } from '@/core/cloze';
import type { Card, CardContentInput, CardType, DeckWithStats } from '@/core/types';
import { CARD_TYPE_META } from '@/core/types';
import { cn } from '@/lib/utils';

const CARD_TYPE_ICONS: Record<CardType, React.ComponentType<{ className?: string }>> = {
  basic: CreditCard,
  reverse: ArrowLeftRight,
  typed: Keyboard,
};

type CardFormErrorField = 'deck' | 'term' | 'meaningVi';

interface CardFormModalProps {
  open: boolean;
  decks: readonly DeckWithStats[];
  initialDeckId: string;
  editingCard: Card | null;
  onClose: () => void;
  onSave: (
    payload: CardContentInput & { deckId: string; suspended?: boolean },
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
  const [definitionEn, setDefinitionEn] = useState('');
  const [formula, setFormula] = useState('');
  const [example, setExample] = useState('');
  const [collocations, setCollocations] = useState('');
  const [synonyms, setSynonyms] = useState('');
  const [antonyms, setAntonyms] = useState('');
  const [notes, setNotes] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [suspended, setSuspended] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<CardFormErrorField | null>(null);
  const prevResetKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      prevResetKeyRef.current = null;
      return;
    }
    const resetKey = editingCard ? editingCard.id : `new::${initialDeckId}`;
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;

    setError('');
    setErrorField(null);
    if (editingCard) {
      setDeckId(editingCard.deckId);
      setCardType(editingCard.cardType);
      setTerm(editingCard.term);
      setIpa(editingCard.ipa);
      setPos(editingCard.pos);
      setMeaningVi(editingCard.meaningVi);
      setDefinitionEn(editingCard.definitionEn);
      setFormula(editingCard.formula);
      setExample(editingCard.example);
      setCollocations(editingCard.collocations);
      setSynonyms(editingCard.synonyms);
      setAntonyms(editingCard.antonyms);
      setNotes(editingCard.notes);
      setTagsText(editingCard.tags.join('; '));
      setSuspended(editingCard.suspended);
    } else {
      setDeckId(initialDeckId);
      setCardType('basic');
      setTerm('');
      setIpa('');
      setPos('');
      setMeaningVi('');
      setDefinitionEn('');
      setFormula('');
      setExample('');
      setCollocations('');
      setSynonyms('');
      setAntonyms('');
      setNotes('');
      setTagsText('');
      setSuspended(false);
    }
  }, [open, editingCard, initialDeckId]);

  useEffect(() => {
    if (!open || editingCard || decks.length === 0) return;
    setDeckId((prev) => prev || initialDeckId || decks[0]?.id || '');
  }, [open, editingCard, initialDeckId, decks]);

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const cleanTerm = term.trim();
    const cleanMeaning = meaningVi.trim();
    if (!deckId) {
      setErrorField('deck');
      setError('Vui lòng chọn bộ thẻ đích.');
      return;
    }
    if (!cleanTerm) {
      setErrorField('term');
      setError('Vui lòng nhập thuật ngữ / cụm từ.');
      return;
    }
    if (!cleanMeaning) {
      setErrorField('meaningVi');
      setError('Vui lòng nhập nghĩa tiếng Việt.');
      return;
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
          definitionEn: definitionEn.trim(),
          formula: formula.trim(),
          example: example.trim(),
          collocations: collocations.trim(),
          synonyms: synonyms.trim(),
          antonyms: antonyms.trim(),
          notes: notes.trim(),
          tags: splitTagsInput(tagsText),
          suspended,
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

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editingCard ? 'Chỉnh sửa thẻ thuật ngữ' : 'Thêm thẻ thuật ngữ mới'}</DialogTitle>
          <DialogDescription className="sr-only">
            Bộ thẻ, Thuật ngữ và Nghĩa tiếng Việt là bắt buộc.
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
                  if (value === 'basic' || value === 'reverse' || value === 'typed') {
                    setCardType(value);
                  }
                }}
                aria-labelledby="card-type-label"
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              >
                {CARD_TYPE_META.map((opt) => {
                  const Icon = CARD_TYPE_ICONS[opt.value];
                  const active = cardType === opt.value;
                  const optionId = `card-type-${opt.value}`;
                  return (
                    <label
                      key={opt.value}
                      htmlFor={optionId}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors cursor-pointer',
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

            <div className="space-y-1.5">
              <Label htmlFor="card-term">Thuật ngữ / Cụm từ *</Label>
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
                maxLength={2000}
                aria-required="true"
                aria-invalid={errorField === 'term' || undefined}
                aria-describedby={error && errorField === 'term' ? 'card-form-error' : undefined}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="card-ipa">Phiên âm</Label>
                <Input
                  id="card-ipa"
                  className="font-ipa"
                  value={ipa}
                  onChange={(e) => setIpa(e.target.value)}
                  placeholder="/lɪft fɔːs/"
                  maxLength={2000}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="card-pos">Từ loại / Phân loại</Label>
                <Input
                  id="card-pos"
                  value={pos}
                  onChange={(e) => setPos(e.target.value)}
                  placeholder="n. / law / abbr. / unit"
                  maxLength={2000}
                />
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="card-meaning-vi">Nghĩa tiếng Việt</Label>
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
                maxLength={2000}
                aria-required="true"
                aria-invalid={errorField === 'meaningVi' || undefined}
                aria-describedby={error && errorField === 'meaningVi' ? 'card-form-error' : undefined}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="card-def-en">Định nghĩa tiếng Anh</Label>
              <Textarea
                id="card-def-en"
                value={definitionEn}
                onChange={(e) => setDefinitionEn(e.target.value)}
                placeholder="Aerodynamic force perpendicular to freestream velocity $v$ over area $S$."
                maxLength={2000}
              />
            </div>

            <div className="min-w-0 space-y-1.5 sm:col-span-2">
              <Label htmlFor="card-formula">Công thức / Phương trình</Label>
              <Textarea
                id="card-formula"
                className="font-mono text-xs"
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
                placeholder="$L = \frac{1}{2}\rho v^2 S C_L$"
                maxLength={2000}
              />
              {formula.trim() ? (
                <div className="min-w-0 space-y-1 pt-1">
                  <p className="text-[11px] text-muted">Xem trước KaTeX:</p>
                  <FormulaBlock formula={formula} />
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="card-example">Câu ví dụ</Label>
              <Textarea
                id="card-example"
                value={example}
                onChange={(e) => setExample(e.target.value)}
                placeholder="At cruise, wings generate enough {{lift force}} to balance aircraft weight."
                maxLength={2000}
              />
            </div>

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
              <Label htmlFor="card-notes">Ghi chú / Đơn vị / Tham chiếu</Label>
              <Textarea
                id="card-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="SI: N · Imperial: lbf · Quy ước dấu, chương giáo trình..."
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
