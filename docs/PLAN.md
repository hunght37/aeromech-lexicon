# Implementation Plan — Lexicon (Chuyên Anh SRS)

> Single source of truth for the 7-subagent pipeline (`planner` → `coder` → `tester` → `reviewer-1` → `security-auditor` → `reviewer-2` → `changelog-writer`). All rules in [`AGENTS.md`](../AGENTS.md) apply strictly.

---

## 1. Product Overview & MVP Scope

**Lexicon — Chuyên Anh SRS** is a 100% client-side, offline-first, Anki-style spaced repetition flashcard web app built for Vietnamese *Chuyên Anh* (C1/C2, HSG, Olympic) learners.

**In Scope (MVP)**
- Multi-deck management (create, rename, delete, export `.xlsx`) with built-in starter decks ready on first load.
- Rich *Chuyên Anh* card schema (`term`, `ipa`, `pos`, `meaningVi`, `definitionEn`, `example`, `collocations`, `wordFamily`, `synonyms`, `antonyms`, `notes`, `tags`). Only `term` and `meaningVi` are required.
- Deterministic Anki-inspired **SM-2** scheduler (`new` / `learning` / `review` / `relearning`), live interval projections on rating buttons, session Undo stack, global daily new/review limits, suspend & leech awareness (`lapses >= 8`).
- Three study modes: **Standard** (`term → meaning`), **Reverse** (`meaning/def → term`), and **Cloze** (`{{cloze}}` or auto-masked `example`, graceful fallback if missing).
- Optional Web Speech API pronunciation (`en-GB` / `en-US`) with graceful fallback.
- `.xlsx` / `.xls` / `.csv` client-side importer with guardrails, multi-sheet switching, UTF-8 Vietnamese CSV decoding, smart EN/VI header auto-detection, interactive column mapping, headerless toggle, live 10-row preview with status counts, duplicate resolution (`skip` / `update` / `keep`), and inline new-deck creation.
- Formula-injection-safe `.xlsx` deck export + versioned `.json` backup/restore.
- Card Browser with diacritic-aware search, filters, add/edit/delete, suspend/unsuspend, and reset SRS progress.
- Compact stats ribbon, streak, and 12-week SVG activity heatmap (no chart library).
- Editorial Scholarly Studio UI in Light (default), Dark, and System themes (`>= 4.5:1` WCAG contrast), full keyboard shortcuts in Study view, `prefers-reduced-motion` support, responsive from `375px` to `1440px`.
- Real downloadable sample workbook `public/mau-tu-vung-chuyen-anh.xlsx` (25 authentic C1/C2 entries across 2 sheets).

**Out of Scope (YAGNI)**
- No backend, auth, cloud sync, or external API keys.
- No audio file uploads/storage, rich-text editors, FSRS, or heavy state/chart/animation libraries.
- No drag-and-drop card reordering or bulk multi-card editors.

---

## 2. Tech Stack, Package Versions & Config Files

Target runtime verified: Node `v22.23.5`, npm `10.9.9`.

| Package | Version | Role |
|---------|---------|------|
| `react` / `react-dom` | `^19.1.0` | UI runtime |
| `xlsx` | `^0.18.5` | Client-side `.xlsx`/`.xls`/`.csv` read & `.xlsx` write (npm-reproducible; guarded by strict caps & parser flags — see Section 10) |
| `lucide-react` | `^0.511.0` | Vector UI icons (zero emojis as structural icons) |
| `vite` | `^6.3.5` | Bundler & dev server (devDep) |
| `@vitejs/plugin-react` | `^4.4.1` | React JSX transform & Fast Refresh (devDep) |
| `typescript` | `^5.8.3` | Strict type checking (devDep) |
| `@types/react` / `@types/react-dom` | `^19.1.2` | React types (devDep) |
| `@types/node` | `^22.15.0` | Node built-in types for disk round-trip test & configs (devDep) |
| `tailwindcss` | `^3.4.17` | Utility CSS with `darkMode: 'class'` (devDep; predictable v3 setup with CSS vars) |
| `postcss` | `^8.5.3` | PostCSS runner (devDep) |
| `autoprefixer` | `^10.4.21` | Vendor prefixes (devDep) |
| `vitest` | `^3.1.4` | Fast Node-only unit test runner for `src/core/` (devDep; no `jsdom` overhead) |

**Required `package.json` Scripts**
- `"dev": "vite"`
- `"build": "vite build"`
- `"preview": "vite preview"`
- `"test": "vitest run"`
- `"typecheck": "tsc --noEmit"`
- `"generate:sample": "node scripts/generate-sample-xlsx.mjs"`

**Config Files**
- `tsconfig.json`: `target: "ES2022"`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `module: "ESNext"`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `strict: true`, `noUncheckedIndexedAccess: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `isolatedModules: true`, `noEmit: true`, `skipLibCheck: true`. Include: `["src", "tests"]`.
- `vite.config.ts`: `plugins: [react()]` plus a tiny production-only (`apply: 'build'`) `transformIndexHtml` hook injecting `<meta http-equiv="Content-Security-Policy">` so `npm run dev` HMR stays intact while production builds ship strict CSP (asset links use `import.meta.env.BASE_URL`).
- `vitest.config.ts`: `test: { environment: 'node', include: ['tests/**/*.test.ts'] }`.
- `tailwind.config.js`: `darkMode: 'class'`, `content: ['./index.html', './src/**/*.{ts,tsx}']`, `theme.extend.colors` wired to semantic CSS custom properties (`canvas`, `surface`, `subtle`, `ink`, `muted`, `line`, `accent`, `accent-contrast`, `again`, `hard`, `good`, `easy`, plus soft tinted variants), `fontFamily`:
  - `serif`: `["'Lora'", "Georgia", "serif"]`
  - `sans`: `["'Be Vietnam Pro'", "system-ui", "-apple-system", "sans-serif"]`
  - `ipa`: `["'Inter'", "'Noto Sans'", "system-ui", "sans-serif"]`
  - `mono`: `["'JetBrains Mono'", "ui-monospace", "monospace"]`
- `postcss.config.js`: `{ plugins: { tailwindcss: {}, autoprefixer: {} } }`.
- `index.html`: `lang="vi"`, `<title>Lexicon — Chuyên Anh SRS</title>`, optional Google Fonts `<link>` for `Lora`, `Be Vietnam Pro`, `Inter`, `JetBrains Mono` (system fallbacks keep offline rendering crisp).

**Sample Workbook Generator (`scripts/generate-sample-xlsx.mjs`)**
- Uses `xlsx` directly in Node ESM to write `public/mau-tu-vung-chuyen-anh.xlsx`.
- **25 authentic C1/C2 *Chuyên Anh* entries across 2 sheets** (demonstrating multi-sheet selector + both Vietnamese & English header auto-mapping):
  - Sheet 1: `Từ vựng C1-C2` (18 entries spanning academic vocab, collocations, word formation). Vietnamese headers: `Từ vựng`, `Phiên âm (IPA)`, `Loại từ`, `Nghĩa tiếng Việt`, `Định nghĩa tiếng Anh`, `Ví dụ`, `Collocations`, `Họ từ`, `Đồng nghĩa`, `Trái nghĩa`, `Ghi chú`, `Chủ đề`. Mix explicit `{{cloze}}` markers and plain sentences.
  - Sheet 2: `Thành ngữ & Cụm động từ` (7 idioms & phrasal verbs). English headers: `Term`, `IPA`, `POS`, `Meaning`, `Definition`, `Example`, `Synonyms`, `Notes`, `Tags`.

---

## 3. Exact File Tree

```text
AeroMech Lexicon/
├── AGENTS.md
├── docs/
│   ├── PLAN.md
│   ├── TEST_REPORT.md            # created by tester
│   ├── REVIEW_ROUND_1.md         # created by reviewer-1
│   ├── SECURITY_AUDIT.md         # created by security-auditor
│   └── REVIEW_ROUND_2.md         # created by reviewer-2
├── CHANGELOG.md                  # created by changelog-writer
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── tailwind.config.js
├── postcss.config.js
├── scripts/
│   └── generate-sample-xlsx.mjs
├── public/
│   └── mau-tu-vung-chuyen-anh.xlsx
├── src/
│   ├── main.tsx                  # pre-render theme sync + React mount
│   ├── index.css                 # Tailwind directives, :root & .dark tokens, reduced-motion
│   ├── App.tsx                   # top-level shell, view routing state, modals, toasts
│   ├── core/                     # PURE TS — ZERO React/DOM imports
│   │   ├── types.ts              # interfaces, union types, field metadata, constants
│   │   ├── cloze.ts              # normalizeForCompare, splitListField, parseClozeSegments
│   │   ├── srs.ts                # SM-2 engine, preview intervals, queue builder, undo helpers
│   │   ├── stats.ts              # local date key, streak, daily progress, deck stats, heatmap
│   │   ├── storage.ts            # validation guards, prototype-pollution check, storage & backup
│   │   ├── excel.ts              # SheetJS parser, auto-mapper, preview/duplicate logic, safe export
│   │   └── seed.ts               # built-in starter decks (2 decks, 14–16 C1/C2 cards)
│   ├── utils/
│   │   └── download.ts           # tiny browser Blob download helper (.xlsx / .json)
│   ├── hooks/
│   │   ├── useLexiconStore.ts    # AppState, persistence warnings, CRUD, import, undo stack, theme
│   │   └── useSpeech.ts          # Web Speech API wrapper (en-GB / en-US, fallback)
│   └── components/
│       ├── AppHeader.tsx         # nav tabs, theme toggle, settings button
│       ├── DeckDashboard.tsx     # stats ribbon, heatmap, deck cards, CRUD/export, sample CTA
│       ├── ReviewHeatmap.tsx     # crisp 12-week accessible SVG heatmap
│       ├── StudySession.tsx      # flip/reverse/cloze study flow, ratings, undo, shortcuts
│       ├── CardBrowser.tsx       # diacritic-aware search, filters, list/table, card actions
│       ├── CardFormModal.tsx     # add/edit card modal with validation & {{cloze}} hint
│       ├── ImportWizard.tsx      # dropzone, sheet/header/mapping UI, preview, dup policy, commit
│       ├── SettingsModal.tsx     # daily limits, theme, accent, JSON backup/restore, reset seed
│       ├── ConfirmDialog.tsx     # reusable accessible confirmation dialog (no window.confirm)
│       ├── ClozeText.tsx         # safe token renderer (no dangerouslySetInnerHTML)
│       └── ToastHost.tsx         # accessible Vietnamese toast queue
└── tests/
    ├── cloze.test.ts
    ├── srs.test.ts
    ├── stats.test.ts
    ├── storage.test.ts
    └── excel.test.ts
```

*Boundary rule*: `src/core/srs.ts`, `src/core/excel.ts`, `src/core/cloze.ts`, `src/core/storage.ts`, `src/core/stats.ts`, and `src/core/seed.ts` MUST NOT import React, `window`, `document`, `File`, or `localStorage` directly.

---

## 4. Core Data Model & Storage Schema

### `src/core/types.ts`

```ts
export type CardState = 'new' | 'learning' | 'review' | 'relearning';
export type Rating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy
export type StudyMode = 'standard' | 'reverse' | 'cloze';
export type ThemeMode = 'light' | 'dark' | 'system';
export type PronunciationAccent = 'en-GB' | 'en-US';
export type DuplicateStrategy = 'skip' | 'update' | 'keep';

export type CardFieldKey =
  | 'term' | 'ipa' | 'pos' | 'meaningVi' | 'definitionEn' | 'example'
  | 'collocations' | 'wordFamily' | 'synonyms' | 'antonyms' | 'notes' | 'tags';

export interface SrsState {
  state: CardState;
  easeFactor: number;            // finite, >= 1.3, default 2.5
  intervalDays: number;          // integer >= 0 (always >= 1 in 'review' and stored post-relearn interval)
  reps: number;                  // integer >= 0
  lapses: number;                // integer >= 0; increments on Again from 'review'
  stepIndex: number;             // index in LEARNING_STEPS_MINUTES / RELEARNING_STEPS_MINUTES
  dueAt: number;                 // epoch ms
  lastReviewedAt: number | null; // epoch ms or null
}

export interface Card {
  id: string;
  deckId: string;
  term: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  definitionEn: string;
  example: string;
  collocations: string;          // plain string; ';' or '|' split into chips in UI
  wordFamily: string;            // kept as string to preserve parenthetical commas
  synonyms: string;
  antonyms: string;
  notes: string;
  tags: string[];                // split on ',' or ';' during import/edit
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

export interface ReviewLog {
  id: string;
  cardId: string;
  deckId: string;
  rating: Rating;
  reviewedAt: number;
  dayKey: string;                // local 'YYYY-MM-DD'
  prevState: CardState;
  newState: CardState;
  prevIntervalDays: number;
  newIntervalDays: number;
}

export interface StudySettings {
  dailyNewLimit: number;         // default 20, clamped [1, 500]
  dailyReviewLimit: number;      // default 200, clamped [1, 2000]
  accent: PronunciationAccent;   // default 'en-GB'
  theme: ThemeMode;              // default 'light'
  defaultStudyMode: StudyMode;   // default 'standard'
}

export interface AppState {
  schemaVersion: 1;
  decks: Deck[];
  cards: Card[];
  reviewLogs: ReviewLog[];
  settings: StudySettings;
}

export interface UndoEntry {
  cardId: string;
  previousSrs: SrsState;
  previousUpdatedAt: number;
  logId: string;
  deckId: string;
}

export interface CardContentInput {
  term: string;
  ipa?: string;
  pos?: string;
  meaningVi: string;
  definitionEn?: string;
  example?: string;
  collocations?: string;
  wordFamily?: string;
  synonyms?: string;
  antonyms?: string;
  notes?: string;
  tags?: string[];
}
```

- **Daily limit scope decision (YAGNI)**: Global limits in `StudySettings` (`dailyNewLimit: 20`, `dailyReviewLimit: 200`), satisfying `AGENTS.md` ("per-deck or global") without adding per-deck override UI complexity.
- **`CARD_FIELD_META`**: Ordered constant array mapping every `CardFieldKey` to `{ key, labelVi, required, exportHeader }` (single source of truth for `ImportWizard` dropdowns and `exportDeckToXlsx` headers).
- **`LEECH_THRESHOLD = 8`**, **`MAX_BACKUP_BYTES = 20 * 1024 * 1024`**.

### `src/core/storage.ts`

```ts
export const STORAGE_KEY = 'lexicon_state_v1';
export const SCHEMA_VERSION = 1;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type LoadResult =
  | { status: 'ok'; state: AppState }
  | { status: 'empty' }
  | { status: 'recovered'; state: AppState; warning: string };

export type SaveResult =
  | { ok: true }
  | { ok: false; reason: 'quota' | 'unknown'; error: string };

export type BackupParseResult =
  | { ok: true; state: AppState }
  | { ok: false; error: string };

export function hasDangerousObjectKey(value: unknown): boolean;
export function parseJsonSafe(raw: string): { ok: true; data: unknown } | { ok: false; error: string };
export function validateAppState(raw: unknown, options?: { strict?: boolean }):
  { ok: true; state: AppState; repairedCount: number } | { ok: false; error: string };
export function loadState(storage: KeyValueStorage, fallbackFactory: () => AppState): LoadResult;
export function saveState(storage: KeyValueStorage, state: AppState): SaveResult;
export function serializeBackup(state: AppState, now: number): string;
export function parseAndValidateBackup(jsonText: string): BackupParseResult;
```

**Invariants & Guards**
- `parseJsonSafe` uses a `JSON.parse` reviver that rejects `'__proto__'`, `'constructor'`, and `'prototype'` keys immediately (prevents prototype pollution even before validation runs).
- `validateAppState` checks plain objects via `Object.prototype.toString`, uses `Set` for `deckIds`/`seenIds`, validates required string/number/enum fields, deduplicates or rejects duplicate IDs, drops or rejects orphan cards whose `deckId` is absent, enforces tag caps (`<= 20` tags/card, `<= 60` chars/tag), and clamps minor numeric drift (`easeFactor >= 1.3`, integer `intervalDays >= 0`, `dailyNewLimit` in `[1, 500]`, `dailyReviewLimit` in `[1, 2000]`).
- `loadState` uses lenient mode (`strict: false`): corrupt JSON or invalid root schema never throws and never blank-screens; returns `{ status: 'recovered', state: fallbackFactory(), warning }` with a clear Vietnamese message (and does NOT overwrite the corrupt raw value until the user makes a change or restores).
- `parseAndValidateBackup` uses strict mode (`strict: true`): rejects unsupported `schemaVersion !== 1`, missing `decks`/`cards`, malformed entries, or dangerous keys with actionable Vietnamese errors.
- `saveState` wraps `setItem` in `try/catch` and detects `QuotaExceededError` (`name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014`).

---

## 5. SM-2 SRS Engine Spec (`src/core/srs.ts`)

**Constants**
- `MIN_EASE_FACTOR = 1.3`, `DEFAULT_EASE_FACTOR = 2.5`
- `LEARNING_STEPS_MINUTES = [1, 10] as const`
- `RELEARNING_STEPS_MINUTES = [10] as const`
- `GRADUATING_INTERVAL_DAYS = 1`, `EASY_INTERVAL_DAYS = 4`, `MAX_INTERVAL_DAYS = 3650`
- `LEECH_THRESHOLD = 8`
- `MS_PER_MINUTE = 60_000`

**Day-Boundary Rule (DST-safe)**
- `addLocalDaysStartMs(now: number, days: number): number` returns local midnight `00:00:00.000` of `(localYear, localMonth, localDate + days)`.
- Learning / relearning steps schedule at exact `now + minutes * MS_PER_MINUTE`.
- Review cards (`intervalDays >= 1`) schedule at `addLocalDaysStartMs(now, intervalDays)`, so a card rated `Good (1 ngày)` at `23:55` becomes due at `00:00` the next local day and never drifts across DST transitions.

**Deterministic State Transitions (`scheduleCard(srs, rating, now)`)**

| Current State | `1` Again (Quên) | `2` Hard (Khó) | `3` Good (Nhớ) | `4` Easy (Dễ) |
|---------------|------------------|----------------|----------------|---------------|
| `new` | `learning`, step `0`, `+1m`, `interval=0`, ease unchanged | `learning`, step `0`, `+6m`, `interval=0`, ease unchanged | `learning`, step `1`, `+10m`, `interval=0`, ease unchanged | `review`, step `0`, `4d` (local midnight), `reps=1`, `ease+0.15` |
| `learning` (step `0`) | `learning`, step `0`, `+1m` | `learning`, step `0`, `+6m` | `learning`, step `1`, `+10m` | `review`, step `0`, `4d`, `reps+1`, `ease+0.15` |
| `learning` (step `1`) | `learning`, step `0`, `+1m` | `learning`, step `1`, `+15m` | `review`, step `0`, `1d`, `reps+1` | `review`, step `0`, `4d`, `reps+1`, `ease+0.15` |
| `review` (`base = max(1, round(interval))`) | `relearning`, step `0`, `+10m`, `interval=max(1, round(base*0.25))`, `lapses+1`, `reps=0`, `ease-0.20` | `review`, `max(base+1, round(base*1.2))d`, `reps+1`, `ease-0.15` | `review`, `max(base+1, round(base*ease))d`, `reps+1` | `review`, `max(good+1, round(base*ease*1.3))d`, `reps+1`, `ease+0.15` |
| `relearning` | `relearning`, step `0`, `+10m`, `interval` kept (`>=1`) | `relearning`, step `0`, `+15m`, `interval` kept (`>=1`) | `review`, step `0`, `max(1, round(interval))d`, `reps=1` | `review`, step `0`, `max(2, round(interval)+1)d`, `reps=1`, `ease+0.15` |

*Notes*:
- `clampEase(ef)`: non-finite → `DEFAULT_EASE_FACTOR`; otherwise `Math.round(Math.max(1.3, ef) * 10000) / 10000`.
- `clampInterval(days)`: non-finite or `< 1` → `1`; otherwise `Math.min(MAX_INTERVAL_DAYS, Math.round(days))`.
- `isLeech(srs)`: `srs.lapses >= LEECH_THRESHOLD`.
- `easeFactor` is only decremented in `review` to avoid "ease hell" before graduation; `Easy` boosts ease by `+0.15` on graduation and review.

**Public Signatures**

```ts
export function createInitialSrs(now?: number): SrsState;
export function isLeech(srs: SrsState): boolean;
export function addLocalDaysStartMs(now: number, days: number): number;
export function scheduleCard(srs: SrsState, rating: Rating, now: number): SrsState;
export function applyReview(
  card: Card,
  rating: Rating,
  now: number,
  logId: string,
): { updatedCard: Card; log: ReviewLog; undo: UndoEntry };
export function revertReview(
  cards: readonly Card[],
  logs: readonly ReviewLog[],
  undo: UndoEntry,
): { cards: Card[]; logs: ReviewLog[] };
export function getProjectedIntervals(srs: SrsState, now: number): Record<Rating, string>;
export function formatIntervalVi(srs: SrsState, now: number): string;

export interface StudyQueueResult {
  queue: Card[];
  dueLearningCount: number;
  pendingLearningCards: Card[];  // learning/relearning cards with dueAt > now
  nextLearningDueAt: number | null;
  remainingNew: number;
  remainingReviews: number;
  limitReachedNew: boolean;
  limitReachedReview: boolean;
}

export function buildStudyQueue(
  cards: readonly Card[],
  logs: readonly ReviewLog[],
  settings: StudySettings,
  now: number,
  deckId?: string,
): StudyQueueResult;
```

**Queue & Daily Limit Rules**
- Suspended cards (`card.suspended === true`) are always excluded.
- Priority order:
  1. Due `learning` / `relearning` (`dueAt <= now`), sorted by `dueAt ASC, createdAt ASC` (never capped by review limit).
  2. Due `review` (`dueAt <= now`), sorted by `dueAt ASC, createdAt ASC`, capped by `remainingReviews = max(0, dailyReviewLimit - reviewsUsedToday)`.
  3. `new` cards, sorted by `createdAt ASC, id ASC`, capped by `remainingNew = max(0, dailyNewLimit - newUsedToday)`.
- Daily usage counted **globally** across all decks for `dayKey === getLocalDateKey(now)`:
  - `newUsedToday` = logs where `prevState === 'new'`.
  - `reviewsUsedToday` = logs where `prevState === 'review'`.
- `formatIntervalVi`:
  - `learning`/`relearning`: `diffMin = (dueAt - now) / 60_000`; `< 1` → `'< 1 phút'`; `< 60` → `` `${Math.round(diffMin)} phút` ``; `< 1440` → `` `${Math.round(diffMin / 60)} giờ` ``. (Note: exact `1m` displays `'1 phút'`; `0` or `< 60s` displays `'< 1 phút'`.)
  - `review`: format from `intervalDays` (independent of clock hour): `< 30` → `` `${d} ngày` ``; `< 365` → `` `${oneDecTrim(d / 30)} tháng` ``; `>= 365` → `` `${oneDecTrim(d / 365)} năm` ``.

---

## 6. Excel Import & Export Spec (`src/core/excel.ts`)

**Constants**: `SUPPORTED_EXTENSIONS = ['.xlsx', '.xls', '.csv']`, `MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024`, `MAX_ROWS_PER_SHEET = 10_000`, `MAX_COLUMNS_PER_SHEET = 100`, `MAX_CELL_LENGTH = 2_000`, `PREVIEW_ROW_LIMIT = 10`.

**Public Signatures**

```ts
export type SupportedExtension = '.xlsx' | '.xls' | '.csv';
export type ColumnMapping = Array<CardFieldKey | null>; // index = column index

export interface ParsedWorkbook {
  fileName: string;
  extension: SupportedExtension;
  sheetNames: string[];
  defaultSheetName: string;
  sheets: Map<string, string[][]>;    // Map immune to '__proto__' / 'constructor' sheet names
  truncatedCellCount: number;         // count of cells capped at MAX_CELL_LENGTH
}

export interface SheetTable {
  sheetName: string;
  hasHeader: boolean;
  headers: string[];                  // disambiguated display labels ("Tag", "Tag (2)", "Cột 3")
  rawHeaders: string[];               // raw header text for auto-mapping
  rows: string[][];                   // normalized width = headers.length
}

export type ImportRowStatus = 'valid' | 'invalid' | 'duplicate-existing' | 'duplicate-in-file';

export interface PreviewRow {
  rowNumber: number;                  // 1-based data row index for UI display
  fields: Partial<Record<CardFieldKey, string>>;
  status: ImportRowStatus;
  reason?: string;
}

export interface ImportPreview {
  missingRequiredFields: Array<'term' | 'meaningVi'>;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateExistingCount: number;
  duplicateInFileCount: number;
  duplicateCount: number;
  previewRows: PreviewRow[];          // first 10 rows
  allRows: PreviewRow[];
}

export interface ImportCommitPlan {
  toInsert: Card[];
  toUpdate: Card[];
  skippedCount: number;
  invalidCount: number;
}

export function validateImportFile(fileName: string, byteLength: number):
  { ok: true; ext: SupportedExtension } | { ok: false; error: string };
export function parseWorkbookBytes(bytes: Uint8Array, fileName: string):
  { ok: true; workbook: ParsedWorkbook } | { ok: false; error: string };
export function extractSheetTable(workbook: ParsedWorkbook, sheetName: string, hasHeader: boolean):
  { ok: true; table: SheetTable } | { ok: false; error: string };
export function normalizeHeader(raw: string): string;
export function autoMapColumns(rawHeaders: readonly string[]): ColumnMapping;
export function buildImportPreview(
  table: SheetTable,
  mapping: ColumnMapping,
  existingDeckCards: readonly Card[],
): ImportPreview;
export function planImportCommit(
  preview: ImportPreview,
  existingDeckCards: readonly Card[],
  deckId: string,
  strategy: DuplicateStrategy,
  now: number,
  createId: () => string,
): ImportCommitPlan;
export function sanitizeSpreadsheetCell(value: string): string;
export function sanitizeSheetName(name: string): string;
export function exportDeckToXlsx(deck: Deck, cards: readonly Card[]): Uint8Array;
```

**Critical Parsing & Security Details**
- **CSV UTF-8 safety**: For `.csv`, decode `bytes` via `new TextDecoder('utf-8', { fatal: false }).decode(bytes)`, strip leading `\uFEFF`, then call `XLSX.read(text, { type: 'string', cellFormula: false, cellHTML: false, cellStyles: false, raw: false })` — prevents SheetJS `0.18.5` from mis-decoding Vietnamese UTF-8 without BOM as Latin-1.
- **`.xlsx`/`.xls`**: Call `XLSX.read(bytes, { type: 'array', cellFormula: false, cellHTML: false, cellStyles: false, raw: false })`. Never evaluate workbook formulas/macros/HTML.
- **Leading blank rows & widths**: Use `sheet_to_json(sheet, { header: 1, defval: '', raw: false, blankrows: false })`, stringify every cell safely + `.normalize('NFC').trim()`. Pad ragged rows to `maxCols`.
- **Duplicate header disambiguation**: Track seen normalized labels; repeat becomes `"Tag (2)"`, `"Tag (3)"`; blank header becomes `"Cột N"`.
- **Headerless toggle**: When `hasHeader === false`, headers become `["Cột 1", "Cột 2", ...]` and row 0 stays in `rows`.
- **Multi-sheet**: `defaultSheetName` picks the first sheet with at least 1 non-empty row; switching sheets re-runs `extractSheetTable`, `autoMapColumns`, and `buildImportPreview`.
- **Row/Column/Cell caps**: Reject sheets with data row count `> 10_000` or column count `> 100` (prevents sparse-range OOM like `XFD1048576`) with an explicit Vietnamese error. Cap individual cell strings at `MAX_CELL_LENGTH = 2_000` chars (incrementing `truncatedCellCount` and showing a non-blocking warning banner in `ImportWizard`).
- **Prototype-safe containers**: Use `Map` / `Set` (or `Object.create(null)`) for `ParsedWorkbook.sheets`, `seenHeaders`, `seenTerms`, `existingByNormTerm`, and `autoMapColumns` tracking — terms or sheet names literally equal to `__proto__`, `constructor`, `toString`, or `hasOwnProperty` never collide with `Object.prototype`.
- **Header normalization**: `raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()`.
- **Auto-mapping priority**: Check `definitionEn` aliases **before** `meaningVi` aliases so `"định nghĩa tiếng anh"` / `"definition"` never map to `meaningVi`. Each `CardFieldKey` can be auto-assigned at most once (first column wins).
  - Core EN/VI aliases cover: `term`/`word`/`tu`/`tu vung`/`vocabulary`/`phrase`/`idiom`; `ipa`/`phien am`/`pronunciation`/`phonetic`; `pos`/`loai tu`/`tu loai`/`part of speech`/`word class`; `meaningVi`/`meaning`/`nghia`/`nghia tieng viet`/`dinh nghia vi`/`vietnamese`/`translation`/`gloss`; `definitionEn`/`definition`/`english definition`/`dinh nghia anh`/`dinh nghia tieng anh`/`en def`; `example`/`vi du`/`sentence`/`context`; `collocations`/`collocation`/`cum tu`/`cum tu di kem`; `wordFamily`/`word family`/`ho tu`/`derivatives`/`gia dinh tu`; `synonyms`/`synonym`/`dong nghia`; `antonyms`/`antonym`/`trai nghia`; `notes`/`note`/`ghi chu`/`exam tip`/`luu y`/`meo`; `tags`/`tag`/`chu de`/`nguon`/`source`/`topic`/`unit`.
- **Duplicate matching**: `normalizeForCompare(term)` against existing target deck cards (`duplicate-existing`) and earlier valid rows in the same file (`duplicate-in-file`).
  - `skip`: ignore all duplicates.
  - `update`: update mapped **non-empty** fields of existing card while preserving `id`, `srs`, `createdAt`, `suspended`, and any unmapped/blank fields. Repeated in-file rows for the same `term` fold into the same update (later non-empty wins) rather than inserting duplicates.
  - `keep`: insert all rows that have non-empty `term` and `meaningVi`.
- **Formula-injection sanitization**: `sanitizeSpreadsheetCell(value)` prefixes `'` if `/^[=+\-@\t\r]/.test(value) || /^\s+[=+\-@]/.test(value)`. Applied to every string cell in `exportDeckToXlsx`.
- **Sheet & download filename sanitization**: `sanitizeSheetName` strips `[:\\/?*\[\]]`, trims, fallback `'Lexicon'`, max 31 chars. `src/utils/download.ts` sanitizes download filenames (`[<>:"/\\|?*\x00-\x1f]` → `_`, trim dots/spaces, max 80 chars, fallback `'lexicon-export'`) and revokes object URLs via `setTimeout` after anchor click.
- **Export round-trip**: Uses `CARD_FIELD_META.map(f => f.exportHeader)` so re-importing an exported `.xlsx` auto-maps all 12 fields.

---

## 7. Cloze & Text Helper Spec (`src/core/cloze.ts`)

```ts
export interface ClozeSegment {
  type: 'text' | 'blank';
  value: string;
}

export interface ClozeResult {
  segments: ClozeSegment[];
  matched: boolean;
  mode: 'explicit' | 'auto' | 'none';
}

export function normalizeForCompare(value: string): string;
export function splitListField(value: string): string[];
export function escapeRegExp(value: string): string;
export function parseClozeSegments(sentence: string, targetTerm: string): ClozeResult;
```

- `normalizeForCompare`: `value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()` — **preserves Vietnamese diacritics** while unifying NFC/NFD.
- `splitListField`: split on `;` or `|`, trim, drop empty strings (preserves commas inside phrases).
- `parseClozeSegments`:
  1. Empty sentence → `{ segments: [], matched: false, mode: 'none' }`.
  2. Explicit `{{...}}` markers (`/\{\{([^{}]+)\}\}/g`) with non-empty trimmed inner text take priority → `mode: 'explicit'`.
  3. Auto fallback: skip auto-regex if `targetTerm.trim()` is empty or `> 120` chars (prevents pathological regex work); escape `targetTerm` with `escapeRegExp`. Use flat non-backtracking patterns only (zero nested quantifiers — ReDoS-safe). If term starts/ends with Unicode letter/digit, wrap with `(?<![\p{L}\p{N}])` / `(?![\p{L}\p{N}])` (single-word terms length `>= 3` allow simple inflection suffix `(?:s|es|ed|ing|d)?`); if term has leading/trailing punctuation (e.g., `a.k.a.`, `C++`, `(one's)`), match case-insensitively without `\b` so metacharacters never break or throw.
  4. No match → single `{ type: 'text', value: sentence }`, `matched: false`, `mode: 'none'`.
  5. **Security**: pure token array — zero HTML strings, rendered exclusively via `ClozeText.tsx` text nodes.

---

## 8. Stats Helper Spec (`src/core/stats.ts`)

```ts
export interface DailyProgress {
  todayKey: string;
  newIntroduced: number;
  reviewsDone: number;
  totalRatings: number;
  remainingNew: number;
  remainingReviews: number;
}

export interface DeckStats {
  total: number;
  newCount: number;
  learningCount: number;
  dueLearningCount: number;
  dueReviewCount: number;
  masteredCount: number;       // state === 'review' && intervalDays >= 21 && !suspended
  suspendedCount: number;
  leechCount: number;          // srs.lapses >= LEECH_THRESHOLD
}

export interface HeatmapDay {
  dayKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;    // 0, 1-5, 6-15, 16-30, 31+
  isFuture: boolean;
}

export function getLocalDateKey(timestamp: number): string;
export function computeDailyProgress(logs: readonly ReviewLog[], settings: StudySettings, now: number): DailyProgress;
export function computeStreak(logs: readonly ReviewLog[], now: number): number;
export function computeDeckStats(deckId: string, cards: readonly Card[], now: number): DeckStats;
export function buildHeatmapSeries(logs: readonly ReviewLog[], now: number, weeks?: number): HeatmapDay[];
```

- `computeStreak`: steps backward via local calendar dates `new Date(y, m, d - 1)` (DST-safe); keeps yesterday's streak alive if today has 0 reviews yet.
- `buildHeatmapSeries`: defaults to `weeks = 12` (84 cells), Mon–Sun week-aligned ending on the week containing `now`, using a `Map<string, number>` for day counts and flagging cells after today with `isFuture: true`.

---

## 9. UI Architecture & Editorial Scholarly Design Tokens

### Design Tokens (`src/index.css`) — all text pairs `>= 4.5:1` WCAG AA

| Token | Light (`:root`) | Dark (`.dark`) | Usage |
|-------|-----------------|----------------|-------|
| `--bg-canvas` | `#F8F6F1` | `#0F1419` | Page canvas |
| `--bg-surface` | `#FFFFFF` | `#182028` | Card & modal surface |
| `--bg-subtle` | `#F0ECE3` | `#202B36` | Toolbar / chips / hover |
| `--text-primary` | `#1A1D21` | `#F1F5F9` | Primary ink (~17:1 / ~14.8:1) |
| `--text-secondary` | `#525B66` | `#94A3B8` | Muted text (~6.9:1 / ~6.0:1) |
| `--border` | `#E5E0D6` | `#27323E` | Subtle hairline borders |
| `--accent` | `#1E3A5F` | `#7FB3D5` | Primary brand/buttons |
| `--accent-contrast` | `#FFFFFF` | `#0F1419` | Ink on solid `--accent` (~11.4:1 / ~8.4:1) |
| `--rating-again` / soft | `#B91C1C` / `#FEF2F2` | `#FCA5A5` / `#3B181C` | Again (`1`) |
| `--rating-hard` / soft | `#B45309` / `#FFFBEB` | `#FCD34D` / `#3A2A10` | Hard (`2`) |
| `--rating-good` / soft | `#15803D` / `#F0FDF4` | `#86EFAC` / `#132F21` | Good (`3`) |
| `--rating-easy` / soft | `#1D4ED8` / `#EFF6FF` | `#93C5FD` / `#172540` | Easy (`4`) |

### Views & Responsibilities
1. **Bộ thẻ (`DeckDashboard.tsx`)**: Compact stats ribbon (today's reviewed vs limit, new introduced, streak, due total), 12-week SVG `ReviewHeatmap`, deck cards grid (new / learning / due / mastered counts, quick **Học ngay** button, rename/delete/export `.xlsx`), create deck inline form/modal, CTA to download `mau-tu-vung-chuyen-anh.xlsx` or jump to **Nhập Excel**.
2. **Phòng ôn tập (`StudySession.tsx`)**: Distraction-free centered flashcard, mode switcher (`Tiêu chuẩn` / `Đảo chiều` / `Điền khuyết Cloze`), pronunciation button (`useSpeech`, hidden/disabled gracefully if unsupported), progress bar + **Hoàn tác** button, structured *Chuyên Anh* reveal (IPA in `font-ipa`, POS pill, Vietnamese meaning, English nuance definition, `ClozeText` example, collocations chips, word family, synonyms/antonyms, exam notes, tags, leech warning banner when `lapses >= 8`), rating bar `1`–`4` displaying live `getProjectedIntervals()`, shortcut strip (`Space`/`1–4`/`Z`/`A`/`Esc`). Three distinct empty/done states:
   - Waiting on short learning step (`nextLearningDueAt !== null`) with auto-refresh timer + **Ôn sớm** option.
   - Daily cap reached (`limitReachedNew || limitReachedReview`) with link to Settings.
   - All due cards complete.
3. **Quản lý thẻ (`CardBrowser.tsx`)**: Diacritic-aware search (`term`, `meaningVi`, `notes`, `tags`), filters (deck, state, leech only, tag), responsive table (with horizontal scroll wrapper on small screens), add/edit via `CardFormModal`, delete via `ConfirmDialog`, suspend/unsuspend, reset SRS progress.
4. **Nhập Excel (`ImportWizard.tsx`)**: Drag-and-drop / file picker (`.xlsx`/`.xls`/`.csv`), sample `.xlsx` download link, multi-sheet selector, **"Hàng đầu tiên là tiêu đề"** toggle, interactive column mapping table (each column → field dropdown or `Không dùng`), inline notice if `term`/`meaningVi` unmapped, live 10-row preview table with status badges & summary counts (`Hợp lệ`, `Thiếu trường`, `Trùng lặp`), duplicate policy radios (`Bỏ qua trùng` / `Cập nhật nội dung, giữ lịch SRS` / `Thêm mới cả hai`), target deck selector or inline new-deck input, commit button + result toast.
5. **Cài đặt & Sao lưu (`SettingsModal.tsx`)**: Global `dailyNewLimit` & `dailyReviewLimit`, theme selector (`Sáng` / `Tối` / `Hệ thống`), pronunciation accent (`en-GB` / `en-US`), JSON backup export & validated restore file picker, reset starter data (behind `ConfirmDialog`).

### Keyboard & Accessibility Rules
- Active **only** in `StudySession`; ignored when focus is in `input`, `textarea`, `select`, or `[contenteditable]` (and ignored with `Ctrl`/`Meta`/`Alt`, except `Ctrl+Z`/`Cmd+Z` for Undo).
- `Space` / `Enter`: reveal answer (skip when active element is a `button`, `a`, or summary to prevent double-trigger).
- `1`–`4`: rate (only when answer revealed).
- `Z` / `Ctrl+Z` / `Cmd+Z`: undo last rating.
- `A`: pronounce term.
- `Esc`: close open modal first; otherwise exit study view.
- `aria-hidden="true"` on decorative Lucide icons beside text; `aria-label` on all icon-only buttons; `aria-live="polite"` on toast host & interval/card announcements; visible focus rings; `@media (prefers-reduced-motion: reduce)` suppresses flip/scale animations.
- Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `window.confirm`.

---

## 10. Security-Hardening Posture (for `coder` & `security-auditor`)

| Threat Surface | Control & Requirement |
|----------------|-----------------------|
| XSS / HTML injection | Zero `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function`. `ClozeText.tsx` renders plain React text nodes from `ClozeSegment[]`. No dynamic `href`/`src` constructed from imported cell data. |
| Spreadsheet formula injection | `sanitizeSpreadsheetCell()` prefixes `'` on strings matching `/^[=+\-@\t\r]/` or `/^\s+[=+\-@]/` for every exported `.xlsx` cell. |
| Prototype pollution | `parseJsonSafe()` rejects `'__proto__'`, `'constructor'`, `'prototype'` inside the `JSON.parse` reviver. All untrusted-key lookups (`sheets`, `seenHeaders`, `seenTerms`, `existingByNormTerm`, `deckIds`, `dayCounts`) use `Map` / `Set` (or `Object.create(null)`). |
| DoS / resource exhaustion | File cap `10 MB`, sheet row cap `10_000`, column cap `100`, cell length cap `2_000` chars (with warning), backup JSON cap `20 MB`, `tags` cap (`<= 20` tags/card, `<= 60` chars/tag). |
| ReDoS & regex injection | `escapeRegExp()` on all user terms in `cloze.ts`; flat non-backtracking regexes only; skip auto-regex fallback when `term.length > 120`. |
| SheetJS (`xlsx`) parser hardening | `cellFormula: false`, `cellHTML: false`, `cellStyles: false`, `raw: false`; CSV decoded explicitly via `TextDecoder('utf-8')`. Note for `security-auditor`: npm `xlsx@0.18.5` carries published SheetJS advisories resolved in SheetJS CDN `0.20.x`; document compensating controls and evaluate tarball upgrade only if build environment permits. |
| Storage tampering / quota | Runtime schema guards on every `localStorage` read and JSON backup restore; lenient recovery (never blank-screen) on load, strict rejection on backup import; `QuotaExceededError` caught and surfaced in Vietnamese. |
| CSP & security headers | Production-only `<meta http-equiv="Content-Security-Policy">` injected by `vite.config.ts` (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`). No inline `<script>` in `index.html`. Note `frame-ancestors 'none'` / `X-Content-Type-Options: nosniff` require host HTTP headers (out of static HTML `<meta>` scope). |
| Filename safety | `download.ts` strips path/control/reserved characters and revokes Blob URLs after download; `sanitizeSheetName` enforces Excel's 31-char safe subset. |

---

## 11. Test Matrix & Critical Edge Cases (for `coder` & `tester`)

Core suite runs fast in Node (`vitest run`). `tester` may add additional edge-case/integration suites inside `tests/` (strictly without modifying `src/`).

| ID | Suite | Scenario / Edge Case | Expected Assertion |
|----|-------|----------------------|--------------------|
| `CLZ-01` | `tests/cloze.test.ts` | Explicit `{{cloze}}` overrides auto-masking | Returns `mode: 'explicit'`, exact `text`/`blank` segments |
| `CLZ-02` | `tests/cloze.test.ts` | Regex-special terms (`C++`, `a.k.a.`, `(one's)`, `state-of-the-art`) & `> 120`-char term | Masks cleanly with zero thrown regex errors; `> 120`-char term returns `mode: 'none'` safely |
| `CLZ-03` | `tests/cloze.test.ts` | XSS payload (`<script>alert(1)</script>`, `{{<b>x</b>}}`) | Kept verbatim as string token values (`text`/`blank`) |
| `CLZ-04` | `tests/cloze.test.ts` | Vietnamese NFC/NFD & diacritics sensitivity | `normalizeForCompare('từ')` NFC===NFD; `'hào' !== 'hảo'` |
| `CLZ-05` | `tests/cloze.test.ts` | `splitListField` with `;`, `\|`, and commas inside phrase | Preserves internal commas, trims, drops empty entries |
| `SRS-01` | `tests/srs.test.ts` | `new` → `Good` (`10m`) → `Good` (`1d`) → `Easy` | Exact state transitions, `intervalDays`, `dueAt` |
| `SRS-02` | `tests/srs.test.ts` | Repeated `Again` on `review` card | `easeFactor` never `< 1.30`, finite, no float drift; `lapses` increments only from `review`; `isLeech` true at `8` |
| `SRS-03` | `tests/srs.test.ts` | `Hard` on `1`-day review card | Advances to `2` days (`>= base + 1`), never stalls |
| `SRS-04` | `tests/srs.test.ts` | `revertReview` undo rollback | Restores exact `previousSrs` & `updatedAt`, removes `ReviewLog`, reverts daily quota |
| `SRS-05` | `tests/srs.test.ts` | Queue priority, suspended exclusion & global daily caps | Due learning/relearning → overdue review (capped) → new (capped); `pendingLearningCards` & `limitReached*` flags accurate |
| `SRS-06` | `tests/srs.test.ts` | Local day-boundary rollover (`23:55` → `00:00` Day+1) | `dueAt` equals local midnight Day+1; `formatIntervalVi` matches projected intervals across units (`< 1 phút`, `phút`, `ngày`, `tháng`, `năm`) |
| `STA-01` | `tests/stats.test.ts` | `computeStreak` across month/year boundary & before today's review | Preserves yesterday's streak; returns `0` after 1-day gap |
| `STA-02` | `tests/stats.test.ts` | `computeDailyProgress` vs `prevState` distinction | Only `prevState === 'new'` burns new limit; only `'review'` burns review limit |
| `STA-03` | `tests/stats.test.ts` | `computeDeckStats` & `buildHeatmapSeries(12)` | Accurate `mastered` (`>= 21d`), `leech`, `suspended`; 84 week-aligned cells with `isFuture` and levels `0–4` |
| `STG-01` | `tests/storage.test.ts` | Round-trip `saveState` / `loadState` & empty storage | Returns `'empty'` first time, `'ok'` after save |
| `STG-02` | `tests/storage.test.ts` | Corrupt JSON, wrong `schemaVersion`, orphan cards | `loadState` recovers cleanly with Vietnamese warning; does not blank-screen or overwrite raw corrupt key |
| `STG-03` | `tests/storage.test.ts` | Prototype pollution (`__proto__`, `constructor`, `prototype`) | Rejected by `parseJsonSafe` & `parseAndValidateBackup`; `Object.prototype` untouched |
| `STG-04` | `tests/storage.test.ts` | Simulated `QuotaExceededError` (both DOMException name & code `22`) | Returns `{ ok: false, reason: 'quota' }` with Vietnamese error |
| `STG-05` | `tests/storage.test.ts` | Strict JSON backup export/restore & `> 20 MB` cap | Valid backup restores; malformed/oversize/wrong-version backup rejected |
| `XLS-01` | `tests/excel.test.ts` | UTF-8 Vietnamese `.csv` without BOM + with BOM | Preserves full Vietnamese diacritics (`nghĩa tiếng Việt`, `đồng nghĩa`) |
| `XLS-02` | `tests/excel.test.ts` | Header normalization (`NFD`, `đ`/`Đ`) & EN/VI priority | `"Định nghĩa tiếng Anh"` → `definitionEn`, `"Nghĩa tiếng Việt"` → `meaningVi`, `"Đồng nghĩa"` → `synonyms` |
| `XLS-03` | `tests/excel.test.ts` | Leading blank rows, duplicate headers, headerless toggle | Skips blank top rows; `Tag`/`Tag (2)`/`Cột 3`; `hasHeader: false` preserves row 1 |
| `XLS-04` | `tests/excel.test.ts` | File/sheet/col/cell guardrails & prototype-named sheet/term | Rejects `.pdf`/`.xlsm`/empty/`> 10 MB`/`> 10,000` rows/`> 100` cols; caps `> 2,000`-char cell; sheet/term `__proto__` or `constructor` safe |
| `XLS-05` | `tests/excel.test.ts` | Duplicate strategies (`skip` / `update` / `keep`) | `update` keeps `id`, `srs`, `createdAt`, `suspended`, and unmapped/empty optional fields; folds repeated in-file terms |
| `XLS-06` | `tests/excel.test.ts` | Formula injection sanitization & round-trip `.xlsx` export | Prefixes `'` on `=`, `+`, `-`, `@`, `\t`, `\r` and leading-space variants; re-import auto-maps 12/12 headers |
| `XLS-07` | `tests/excel.test.ts` | Disk smoke test on `public/mau-tu-vung-chuyen-anh.xlsx` | Parses cleanly, 2 sheets, 25 total valid entries, both VI and EN headers auto-map |
| `INT-01` | `tests/integration.test.ts` (recommended for `tester`) | Import `.xlsx` → study queue → rate → undo → backup JSON → restore | End-to-end state integrity across all pure `src/core/` modules |

---

## 12. Step-by-Step Build Tasks for `coder`

1. **Scaffold & Config**: Create `package.json`, `tsconfig.json`, `vite.config.ts` (with production-only CSP `<meta>` hook), `vitest.config.ts`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `src/index.css`; run `npm install`.
2. **Domain Types & Cloze**: Write `src/core/types.ts`, `src/core/cloze.ts`, and `tests/cloze.test.ts`.
3. **SRS & Stats**: Write `src/core/srs.ts`, `src/core/stats.ts`, `tests/srs.test.ts`, and `tests/stats.test.ts`.
4. **Storage & Seed**: Write `src/core/storage.ts`, `src/core/seed.ts` (2 starter decks, 14–16 authentic C1/C2 *Chuyên Anh* cards), and `tests/storage.test.ts`.
5. **Excel Engine**: Write `src/core/excel.ts` (using `Map`/`Set`, all size/row/col/cell caps, CSV UTF-8 decoding, formula sanitizer) and `tests/excel.test.ts`.
6. **Sample `.xlsx` & Smoke Test**: Write `scripts/generate-sample-xlsx.mjs`, run `npm run generate:sample` to create `public/mau-tu-vung-chuyen-anh.xlsx` (25 entries, 2 sheets), and add the disk smoke test (`XLS-07`) in `tests/excel.test.ts`.
7. **Utils & Hooks**: Write `src/utils/download.ts` (filename sanitizer + Blob cleanup), `src/hooks/useSpeech.ts`, and `src/hooks/useLexiconStore.ts`.
8. **Shared Components**: Write `ToastHost.tsx`, `ConfirmDialog.tsx`, `ClozeText.tsx`, `ReviewHeatmap.tsx`, `AppHeader.tsx`.
9. **Feature Views**: Write `DeckDashboard.tsx`, `StudySession.tsx`, `CardBrowser.tsx`, `CardFormModal.tsx`, `ImportWizard.tsx`, `SettingsModal.tsx`.
10. **App Entry**: Wire `src/App.tsx` and `src/main.tsx` (sync saved/system `.dark` class before `createRoot().render()` to avoid flash, with no inline script in `index.html`).
11. **Verify**: Run `npm run typecheck`, `npm test`, and `npm run build` — all must exit `0`. Confirm `public/mau-tu-vung-chuyen-anh.xlsx` exists, and grep `src/` to verify zero `any`, `@ts-ignore`, `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `window.confirm`. Then hand off to `tester` → `reviewer-1` → `security-auditor` → `reviewer-2` → `changelog-writer`.
