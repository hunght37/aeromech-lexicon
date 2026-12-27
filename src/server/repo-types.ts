import type {
  AppState,
  BootstrapSnapshot,
  BulkCardAction,
  BulkCardActionResult,
  Card,
  CardContentInput,
  CardFilters,
  CardType,
  ColumnMapping,
  CreateCardResult,
  Deck,
  DeckWithStats,
  DuplicateStrategy,
  ImportCommitResult,
  Rating,
  ReviewLog,
  StatsSummary,
  StudyQueueResult,
  StudySettings,
  UndoSummary,
} from '@/core/types';

export {
  AuthRequiredError,
  RepositoryError,
  isAuthRequiredError,
  isRepositoryError,
} from './errors';

export type HealthCheckResult =
  | { ok: true; db: 'sqlite'; deckCount: number; cardCount: number }
  | { ok: true; db: 'supabase'; mode: 'supabase'; authenticated: boolean };

export interface AsyncLexiconRepository {
  healthCheck(): Promise<HealthCheckResult>;
  getBootstrap(now?: number): Promise<BootstrapSnapshot>;
  listDecks(now?: number): Promise<DeckWithStats[]>;
  getDeck(id: string): Promise<Deck | null>;
  createDeck(input: { name: string; description: string }, now?: number): Promise<DeckWithStats>;
  updateDeck(
    id: string,
    patch: { name?: string; description?: string },
    now?: number,
  ): Promise<DeckWithStats | null>;
  deleteDeck(id: string): Promise<boolean>;
  listCards(filters?: CardFilters): Promise<Card[]>;
  listCardsByDeck(deckId: string): Promise<Card[]>;
  getCard(id: string): Promise<Card | null>;
  createCard(
    input: CardContentInput & { deckId: string; suspended?: boolean },
    now?: number,
  ): Promise<Card>;
  createCardWithVariants(
    input: CardContentInput & { deckId: string; suspended?: boolean },
    now?: number,
  ): Promise<CreateCardResult>;
  updateCard(
    id: string,
    patch: Partial<CardContentInput> & { deckId?: string; suspended?: boolean },
    now?: number,
  ): Promise<Card | null>;
  deleteCard(id: string): Promise<boolean>;
  resetCardProgress(id: string, now?: number): Promise<Card | null>;
  bulkCardAction(action: BulkCardAction, now?: number): Promise<BulkCardActionResult>;
  getStudyQueue(
    now?: number,
    deckId?: string,
    options?: { includeFutureLearning?: boolean },
  ): Promise<StudyQueueResult & { latestUndo: UndoSummary | null }>;
  submitReview(
    cardId: string,
    rating: Rating,
    now?: number,
  ): Promise<{ card: Card; log: ReviewLog; stats: StatsSummary; latestUndo: UndoSummary } | null>;
  undoLastReview(
    options?: { logId?: string; deckId?: string },
    now?: number,
  ): Promise<{
    restoredCard: Card;
    undoneLogId: string;
    latestUndo: UndoSummary | null;
    stats: StatsSummary;
  } | null>;
  getLatestUndo(deckId?: string): Promise<UndoSummary | null>;
  getStats(now?: number): Promise<StatsSummary>;
  getAllTags(): Promise<string[]>;
  getSettings(): Promise<StudySettings>;
  updateSettings(patch: Partial<StudySettings>): Promise<StudySettings>;
  commitImport(params: {
    fileBytes: Uint8Array;
    fileName: string;
    sheetName: string;
    hasHeader: boolean;
    mapping: ColumnMapping;
    strategy: DuplicateStrategy;
    cardTypes?: readonly CardType[];
    deckId?: string;
    newDeckName?: string;
    now?: number;
  }): Promise<ImportCommitResult>;
  exportFullState(): Promise<AppState>;
  restoreFullState(
    state: AppState,
  ): Promise<{ deckCount: number; cardCount: number; logCount: number }>;
  resetToSeed(now?: number): Promise<BootstrapSnapshot>;
}
