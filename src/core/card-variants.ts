import type { CardType, CreateCardResult } from './types';
import { CARD_TYPE_META, CARD_TYPE_ORDER } from './types';

const CARD_TYPE_LABEL_MAP = new Map<CardType, string>(
  CARD_TYPE_META.map((meta) => [meta.value, meta.labelVi]),
);

function getCardTypeLabel(cardType: CardType): string {
  return CARD_TYPE_LABEL_MAP.get(cardType) ?? cardType;
}

export function getSiblingCardTypes(primaryType: CardType): CardType[] {
  return CARD_TYPE_ORDER.filter((cardType) => cardType !== primaryType);
}

export function planMissingSiblingCardTypes(
  primaryType: CardType,
  existingTypes: Iterable<CardType>,
): { typesToCreate: CardType[]; skippedTypes: CardType[] } {
  const existing = new Set<CardType>(existingTypes);
  const typesToCreate: CardType[] = [];
  const skippedTypes: CardType[] = [];

  for (const siblingType of getSiblingCardTypes(primaryType)) {
    if (existing.has(siblingType)) {
      skippedTypes.push(siblingType);
    } else {
      typesToCreate.push(siblingType);
    }
  }

  return { typesToCreate, skippedTypes };
}

export function formatCardCreateToastMessage(term: string, result: CreateCardResult): string {
  const createdSiblings = result.createdCards.filter((c) => c.id !== result.card.id);
  const { skippedTypes } = result;

  if (createdSiblings.length === 0 && skippedTypes.length === 0) {
    return `Đã thêm thẻ "${term}".`;
  }
  if (createdSiblings.length > 0 && skippedTypes.length === 0) {
    const siblingLabels = createdSiblings.map((c) => getCardTypeLabel(c.cardType)).join(', ');
    return `Đã thêm thẻ "${term}" và tự tạo thêm ${siblingLabels}.`;
  }
  if (createdSiblings.length > 0 && skippedTypes.length > 0) {
    const createdLabel = createdSiblings.map((c) => getCardTypeLabel(c.cardType)).join(', ');
    const skippedLabel = skippedTypes.map(getCardTypeLabel).join(', ');
    return `Đã thêm thẻ "${term}" (+ ${createdLabel}; bỏ qua ${skippedLabel} đã có).`;
  }
  const skippedLabels = skippedTypes.map(getCardTypeLabel).join(', ');
  return `Đã thêm thẻ "${term}" (đã có sẵn ${skippedLabels} trong bộ thẻ).`;
}
