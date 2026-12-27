import type { McqPoolEntry } from './mcq';

export type CardState = 'new' | 'learning' | 'review' | 'relearning';
export type CardType = 'basic' | 'reverse' | 'typed' | 'mcq_en_vi' | 'mcq_vi_en';
export type Rating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy
export type StudyMode = 'standard' | 'reverse';
export type ThemeMode = 'light' | 'dark' | 'system';
export type PronunciationAccent = 'en-GB' | 'en-US';
export type SpeechRate = 0.8 | 1 | 1.2;
export type DuplicateStrategy = 'skip' | 'update' | 'keep';

export type CardFieldKey =
  | 'term'
  | 'ipa'
  | 'pos'
  | 'meaningVi'
  | 'collocations'
  | 'synonyms'
  | 'antonyms'
  | 'tags';

export interface SrsState {
  state: CardState;
  easeFactor: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  stepIndex: number;
  dueAt: number;
  lastReviewedAt: number | null;
}

export interface Card {
  id: string;
  deckId: string;
  cardType: CardType;
  term: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  collocations: string;
  synonyms: string;
  antonyms: string;
  tags: string[];
  suspended: boolean;
  srs: SrsState;
  createdAt: number;
  updatedAt: number;
}

export interface Deck {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface ReviewLogSnapshot {
  state: CardState;
  easeFactor: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  stepIndex: number;
  dueAt: number;
  lastReviewedAt: number | null;
  updatedAt: number;
}

export interface ReviewLog {
  id: string;
  cardId: string;
  deckId: string;
  rating: Rating;
  reviewedAt: number;
  dayKey: string;
  prevState: CardState;
  prevSnapshot: ReviewLogSnapshot;
  newState: CardState;
  newIntervalDays: number;
}

export interface StudySettings {
  dailyNewLimit: number;
  dailyReviewLimit: number;
  accent: PronunciationAccent;
  theme: ThemeMode;
  defaultStudyMode: StudyMode;
  autoPlayAudio: boolean;
  speechRate: SpeechRate;
}

export interface AppState {
  schemaVersion: 1;
  decks: Deck[];
  cards: Card[];
  reviewLogs: ReviewLog[];
  settings: StudySettings;
}

export interface UndoSummary {
  logId: string;
  cardId: string;
  deckId: string;
  term: string;
  rating: Rating;
}

export interface CardContentInput {
  cardType?: CardType;
  term: string;
  ipa?: string;
  pos?: string;
  meaningVi: string;
  collocations?: string;
  synonyms?: string;
  antonyms?: string;
  tags?: string[];
}

export interface DeckStats {
  total: number;
  dueNow: number;
  learningDue: number;
  reviewDue: number;
  newCount: number;
  mastered: number;
  suspended: number;
  leechCount: number;
}

export interface DeckWithStats extends Deck {
  stats: DeckStats;
}

export interface DailyProgress {
  dayKey: string;
  newStudied: number;
  reviewsStudied: number;
  totalStudied: number;
  newLimit: number;
  reviewLimit: number;
  remainingNew: number;
  remainingReviews: number;
}

export interface HeatmapDay {
  dayKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
}

export interface DueForecastDay {
  dayKey: string;
  offsetDays: number;
  dueCount: number;
  isToday: boolean;
}

export interface RatingBreakdown {
  windowDays: number;
  again: number;
  hard: number;
  good: number;
  easy: number;
  total: number;
  accuracyPct: number | null;
}

export interface CardDistribution {
  total: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  masteredCount: number;
  suspendedCount: number;
  leechCount: number;
}

export interface StudyInsightsData {
  forecast14d: DueForecastDay[];
  rating30d: RatingBreakdown;
  distribution: CardDistribution;
}

export interface StatsSummary {
  daily: DailyProgress;
  streak: number;
  heatmap: HeatmapDay[];
  totalCards: number;
  totalDue: number;
  insights?: StudyInsightsData;
}

export interface StudyQueueResult {
  queue: Card[];
  learningDueCount: number;
  reviewDueCount: number;
  newAvailableCount: number;
  pendingLearningCards: number;
  nextLearningDueAt: number | null;
  limitReachedNew: boolean;
  limitReachedReview: boolean;
  daily: DailyProgress;
  mcqPool?: McqPoolEntry[];
}

export interface BootstrapSnapshot {
  decks: DeckWithStats[];
  stats: StatsSummary;
  settings: StudySettings;
  allTags: string[];
  latestUndo: UndoSummary | null;
  serverNow: number;
}

export interface CardFieldMeta {
  key: CardFieldKey;
  labelVi: string;
  required: boolean;
  exportHeader: string;
}

export type ColumnMapping = Array<CardFieldKey | null>;

export type ImportRowStatus =
  | 'valid'
  | 'invalid'
  | 'duplicate-existing'
  | 'duplicate-in-file';

export interface ImportPreviewRow {
  rowNumber: number;
  status: ImportRowStatus;
  reason?: string;
  rawValues: string[];
  data: Partial<CardContentInput>;
}

export interface ImportPreviewCounts {
  total: number;
  valid: number;
  invalid: number;
  duplicateExisting: number;
  duplicateInFile: number;
}

export interface ImportPreviewResult {
  counts: ImportPreviewCounts;
  sampleRows: ImportPreviewRow[];
  hasRequiredMapping: boolean;
  missingRequiredFields: Array<'term' | 'meaningVi'>;
}

export interface ImportPreviewResponse {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  hasHeader: boolean;
  headers: string[];
  rawHeaders: string[];
  mapping: ColumnMapping;
  truncatedCellCount: number;
  preview: ImportPreviewResult;
}

export interface ImportCommitResult {
  deck: DeckWithStats;
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  invalidCount: number;
  truncatedCellCount: number;
}

export interface CardFilters {
  deckId?: string;
  search?: string;
  state?: CardState;
  cardType?: CardType;
  suspended?: boolean;
  leech?: boolean;
  tag?: string;
}

export type BulkCardAction =
  | { action: 'setCardType'; cardIds: string[]; cardType: CardType }
  | { action: 'moveToDeck'; cardIds: string[]; targetDeckId: string }
  | { action: 'suspend'; cardIds: string[] }
  | { action: 'unsuspend'; cardIds: string[] }
  | { action: 'resetSrs'; cardIds: string[] }
  | { action: 'delete'; cardIds: string[] };

export interface BulkCardActionResult {
  action: BulkCardAction['action'];
  affectedCount: number;
  skippedCount: number;
}

export const SCHEMA_VERSION = 1 as const;
export const ALL_DECKS_ID = 'all' as const;
export const LEECH_THRESHOLD = 8;
export const THEME_COOKIE_NAME = 'lexicon_theme';
export const VALID_SPEECH_RATES: readonly SpeechRate[] = [0.8, 1, 1.2];
export const MAX_BULK_CARD_IDS = 500;
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS_PER_SHEET = 10_000;
export const MAX_IMPORT_GENERATED_CARDS = 20_000;
export const MAX_IMPORT_RPC_BYTES = 16 * 1024 * 1024;
export const MAX_COLUMNS_PER_SHEET = 100;
export const MAX_CELL_LENGTH = 2_000;
export const MAX_TAGS_PER_CARD = 20;
export const MAX_TAG_LENGTH = 60;
export const MAX_JSON_BODY_BYTES = 64 * 1024;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
export const PREVIEW_ROW_LIMIT = 10;

export const DEFAULT_SETTINGS: StudySettings = {
  dailyNewLimit: 20,
  dailyReviewLimit: 200,
  accent: 'en-GB',
  theme: 'light',
  defaultStudyMode: 'standard',
  autoPlayAudio: false,
  speechRate: 1,
};

export const CARD_TYPE_ORDER = [
  'basic',
  'reverse',
  'typed',
  'mcq_en_vi',
  'mcq_vi_en',
] as const satisfies readonly CardType[];

export interface CreateCardResult {
  card: Card;
  createdCards: Card[];
  skippedTypes: CardType[];
}

export const CARD_TYPE_META: ReadonlyArray<{
  value: CardType;
  labelVi: string;
  shortLabelVi: string;
}> = [
  { value: 'basic', labelVi: 'Thẻ bình thường', shortLabelVi: 'Thường' },
  { value: 'reverse', labelVi: 'Thẻ ngược', shortLabelVi: 'Ngược' },
  { value: 'typed', labelVi: 'Nhập chính xác từ', shortLabelVi: 'Gõ từ' },
  { value: 'mcq_en_vi', labelVi: 'Trắc nghiệm (Anh → Việt)', shortLabelVi: 'TN A→V' },
  { value: 'mcq_vi_en', labelVi: 'Trắc nghiệm (Việt → Anh)', shortLabelVi: 'TN V→A' },
];

export const CARD_FIELD_META: ReadonlyArray<CardFieldMeta> = [
  { key: 'term', labelVi: 'Thuật ngữ / Cụm từ *', required: true, exportHeader: 'Thuật ngữ' },
  { key: 'ipa', labelVi: 'Phiên âm (IPA)', required: false, exportHeader: 'Phiên âm (IPA)' },
  { key: 'pos', labelVi: 'Từ loại', required: false, exportHeader: 'Từ loại' },
  { key: 'meaningVi', labelVi: 'Nghĩa tiếng Việt *', required: true, exportHeader: 'Nghĩa tiếng Việt' },
  { key: 'collocations', labelVi: 'Cụm từ đi kèm / Thuật ngữ liên quan', required: false, exportHeader: 'Cụm từ đi kèm' },
  { key: 'synonyms', labelVi: 'Đồng nghĩa', required: false, exportHeader: 'Đồng nghĩa' },
  { key: 'antonyms', labelVi: 'Trái nghĩa', required: false, exportHeader: 'Trái nghĩa' },
  { key: 'tags', labelVi: 'Học phần / Thẻ phân loại', required: false, exportHeader: 'Học phần / Tags' },
];
