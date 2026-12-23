# Implementation Plan — Lexicon (Chuyên Anh SRS, Fullstack Next.js)

> Single source of truth for the 7-subagent pipeline (`planner` → `coder` → `tester` → `reviewer-1` → `security-auditor` → `reviewer-2` → `changelog-writer`). All rules in [`AGENTS.md`](../AGENTS.md) apply strictly.
>
> **Current repo state**: `.gitignore` and [`src/app/globals.css`](../src/app/globals.css) (Editorial Scholarly Studio Light/Dark CSS custom properties & animations) already exist. `.gitignore` must be updated to also ignore `.next/` and `data/`.

---

## 1. Product Overview & MVP Scope

**Lexicon — Chuyên Anh SRS** is a zero-config **fullstack Next.js 16 App Router** Anki-style spaced repetition flashcard web app for Vietnamese *Chuyên Anh* (C1/C2, HSG, Olympic) learners, backed by local **SQLite (`node:sqlite` `DatabaseSync`)** and server-side `.xlsx`/`.xls`/`.csv` import/export.

**In Scope (MVP)**
- Runs out of the box with `npm run dev` or `npm run build && npm start` — no login wall, no Docker, no external database, no API keys.
- Auto-created, WAL-mode SQLite database at `data/lexicon.db` (gitignored), auto-seeded once on fresh DB creation with authentic C1/C2 *Chuyên Anh* starter decks.
- Multi-deck CRUD (create, rename, delete with cascade) and formula-injection-safe `.xlsx` export.
- Rich *Chuyên Anh* card schema (`term`, `ipa`, `pos`, `meaningVi`, `definitionEn`, `example`, `collocations`, `wordFamily`, `synonyms`, `antonyms`, `notes`, `tags`). Only `term` and `meaningVi` are required.
- Deterministic **SM-2** scheduler (`new` / `learning` / `review` / `relearning`), live interval projections on rating buttons, **server-persisted Undo** via SQLite `review_logs` snapshot (survives page refresh), global daily new/review limits, suspend & leech awareness (`lapses >= 8`).
- Three study modes: **Standard** (`term → meaning`), **Reverse** (`meaning/def → term`), **Cloze** (`{{cloze}}` or auto-masked `example`, graceful fallback when absent).
- Optional browser Web Speech API pronunciation (`en-GB` / `en-US`) with graceful fallback.
- Server-parsed `.xlsx` / `.xls` / `.csv` Import Wizard: guardrails, multi-sheet switching, UTF-8 Vietnamese CSV decoding, smart EN/VI header auto-detection, interactive mapping override, headerless toggle, 10-row live preview with counts, duplicate resolution (`skip` / `update` / `keep`), inline new-deck creation, and transactional re-validated commit.
- Card Browser with diacritic-aware search, filters (`deckId`, `state`, `leech`, `tag`), add/edit/delete, suspend/unsuspend, and reset SRS progress.
- Compact stats ribbon, streak, and 12-week SVG activity heatmap (no chart library).
- Versioned `.json` backup export/restore inside SQLite transaction + reset starter decks.
- Editorial Scholarly Studio UI in Light (default), Dark, and System themes (`>= 4.5:1` WCAG AA contrast), SSR cookie-based `class="dark"` (zero FOUC, zero inline `<script>`), keyboard shortcuts, `prefers-reduced-motion`, responsive `375px–1440px`.
- Real downloadable sample file `public/mau-tu-vung-chuyen-anh.xlsx` (25 authentic C1/C2 entries across 2 sheets).

**Out of Scope (YAGNI)**
- No authentication/accounts, cloud sync, ORMs, Docker, heavy state managers, chart libraries, or animation frameworks.
- No audio uploads, rich-text editors, FSRS, or drag-and-drop reordering.

---

## 2. Tech Stack, Package Versions & Config Files

Verified runtime: Node `v22.23.5` (includes built-in `node:sqlite` `DatabaseSync`), npm `10.9.9`.

| Package | Version | Role |
|---------|---------|------|
| `next` | `16.5.3` | Fullstack App Router (RSC + REST Route Handlers; Next.js 16 async APIs & Turbopack default) |
| `react` / `react-dom` | `19.3.1` | UI runtime |
| `xlsx` | `^0.18.5` | Server-side `.xlsx`/`.xls`/`.csv` read & `.xlsx` export (guarded by strict caps & flags — see Section 10) |
| `lucide-react` | `^0.511.0` | Vector UI icons (zero emojis as structural icons) |
| `typescript` | `^5.8.3` | Strict type checking (devDep) |
| `@types/react` / `@types/react-dom` | `^19.1.2` | React types (devDep) |
| `@types/node` | `^22.15.0` | Node 22 built-in types including `node:sqlite` (devDep) |
| `tailwindcss` | `^3.4.17` | Matches existing `@tailwind` directives in `src/app/globals.css` with zero churn (devDep) |
| `postcss` | `^8.5.3` | PostCSS runner (devDep) |
| `autoprefixer` | `^10.4.21` | Vendor prefixes (devDep) |
| `vitest` | `^3.1.4` | Fast Node-only unit & `:memory:` SQLite repository tests (devDep) |

**Required `package.json` Scripts**
- `"dev": "next dev"`
- `"build": "next build"`
- `"start": "next start"`
- `"test": "vitest run"`
- `"typecheck": "tsc --noEmit"`
- `"generate:sample": "node scripts/generate-sample-xlsx.mjs"`

**Config Files**
- `.gitignore`: keep existing entries and append `.next/` and `data/`.
- `next.config.ts`:
  - `serverExternalPackages: ['xlsx']` (also verify `node:sqlite` built-in externalization under Next.js 16 Turbopack during `npm run build` and `npm start`; add `'node:sqlite'` or fallback `--webpack` external only if Turbopack rejects the `node:` built-in scheme).
  - `poweredByHeader: false`.
  - No deprecated `middleware.ts` (Next.js 16 uses `proxy.ts` if ever needed; here `src/server/http.ts` enforces Origin/CSRF checks directly inside each Route Handler).
  - `async headers()` applying to `/(.*)`:
    - `Content-Security-Policy`: prod `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` (include `'unsafe-eval'` only when `NODE_ENV !== 'production'` for Next dev HMR). *Note*: `'unsafe-inline'` in `script-src` is required by Next.js RSC inline hydration payloads unless per-request nonce `proxy.ts` middleware is added later.
    - `X-Content-Type-Options: nosniff`
    - `X-Frame-Options: DENY`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- **Next.js 16 Async Conventions**: Always `await context.params` (`params: Promise<{ id: string }>`), `await cookies()`, `await headers()`, and `await searchParams`. Use static `import { DatabaseSync } from 'node:sqlite'` (or dynamic `await import('node:sqlite')` if needed for bundler compatibility) strictly inside `src/server/db.ts`.
- `tsconfig.json`: `target: "ES2022"`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `module: "ESNext"`, `moduleResolution: "bundler"`, `jsx: "preserve"`, `strict: true`, `noUncheckedIndexedAccess: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `isolatedModules: true`, `noEmit: true`, `skipLibCheck: true`, `incremental: true`, `plugins: [{ "name": "next" }]`, `paths: { "@/*": ["./src/*"] }`. Include: `["next-env.d.ts", "src", "tests", ".next/types/**/*.ts"]`.
- `tailwind.config.ts`: `darkMode: 'class'`, `content: ['./src/**/*.{ts,tsx}']`, `theme.extend.colors` wired to CSS vars already in `src/app/globals.css` (`canvas`, `surface`, `subtle`, `ink`, `muted`, `line`, `accent`, `accent-hover`, `accent-contrast`, `accent-soft`, `again`, `hard`, `good`, `easy`, plus `-soft` tints and `heat-0..4`), `fontFamily`:
  - `serif`: `["'Lora'", "Georgia", "serif"]`
  - `sans`: `["'Be Vietnam Pro'", "system-ui", "-apple-system", "sans-serif"]`
  - `ipa`: `["'Inter'", "'Noto Sans'", "system-ui", "sans-serif"]`
  - `mono`: `["'JetBrains Mono'", "ui-monospace", "monospace"]`
- `postcss.config.mjs`: `{ plugins: { tailwindcss: {}, autoprefixer: {} } }`.
- `vitest.config.ts`: `test: { environment: 'node', include: ['tests/**/*.test.ts'] }`, `resolve: { alias: { '@': path.resolve(__dirname, 'src') } }`.
- `scripts/generate-sample-xlsx.mjs`: emits `public/mau-tu-vung-chuyen-anh.xlsx` with **25 authentic C1/C2 entries across 2 sheets**:
  - Sheet 1: `Từ vựng C1-C2` (18 entries, Vietnamese headers: `Từ vựng`, `Phiên âm (IPA)`, `Loại từ`, `Nghĩa tiếng Việt`, `Định nghĩa tiếng Anh`, `Ví dụ`, `Collocations`, `Họ từ`, `Đồng nghĩa`, `Trái nghĩa`, `Ghi chú`, `Chủ đề`; mixes explicit `{{cloze}}` and plain examples).
  - Sheet 2: `Thành ngữ & Cụm động từ` (7 entries, English headers: `Term`, `IPA`, `POS`, `Meaning`, `Definition`, `Example`, `Synonyms`, `Notes`, `Tags`).

---

## 3. Exact File Tree

```text
AeroMech Lexicon/
├── AGENTS.md
├── .gitignore                        # add .next/ and data/
├── next.config.ts                    # serverExternalPackages + HTTP security headers
├── package.json
├── tsconfig.json                     # @/* alias + next plugin
├── tailwind.config.ts
├── postcss.config.mjs
├── vitest.config.ts                  # @/* alias + node env
├── docs/
│   ├── PLAN.md
│   ├── TEST_REPORT.md                # tester
│   ├── REVIEW_ROUND_1.md             # reviewer-1
│   ├── SECURITY_AUDIT.md             # security-auditor
│   └── REVIEW_ROUND_2.md             # reviewer-2
├── CHANGELOG.md                      # changelog-writer
├── data/                             # gitignored; runtime SQLite lexicon.db (+ WAL/SHM)
├── public/
│   └── mau-tu-vung-chuyen-anh.xlsx   # generated by npm run generate:sample
├── scripts/
│   └── generate-sample-xlsx.mjs
├── src/
│   ├── app/
│   │   ├── globals.css               # ALREADY EXISTS — preserve tokens & animations
│   │   ├── layout.tsx                # Server Component: cookies() theme class + offline-safe fonts link
│   │   ├── page.tsx                  # Server Component (force-dynamic): initial SQLite snapshot
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── bootstrap/route.ts
│   │       ├── decks/
│   │       │   ├── route.ts          # GET, POST
│   │       │   └── [id]/
│   │       │       ├── route.ts      # PATCH, DELETE
│   │       │       └── export/route.ts # GET (.xlsx stream)
│   │       ├── cards/
│   │       │   ├── route.ts          # GET, POST
│   │       │   └── [id]/
│   │       │       ├── route.ts      # PATCH, DELETE
│   │       │       └── reset/route.ts # POST
│   │       ├── study/
│   │       │   ├── queue/route.ts    # GET
│   │       │   ├── review/route.ts   # POST
│   │       │   └── undo/route.ts     # POST
│   │       ├── stats/route.ts        # GET
│   │       ├── settings/route.ts     # GET, PATCH (sets lexicon_theme cookie)
│   │       ├── import/
│   │       │   ├── preview/route.ts  # POST (multipart/form-data)
│   │       │   └── commit/route.ts   # POST (multipart/form-data, re-validated in TX)
│   │       ├── backup/
│   │       │   ├── route.ts          # GET (.json download)
│   │       │   └── restore/route.ts  # POST (JSON in TX)
│   │       └── reset-seed/route.ts   # POST (TX)
│   ├── core/                         # PURE TS — ZERO React/DOM/next/*/node:sqlite imports
│   │   ├── types.ts                  # domain types, API DTOs, field metadata, constants
│   │   ├── cloze.ts                  # normalizeForCompare, splitListField, escapeRegExp, parseClozeSegments
│   │   ├── srs.ts                    # deterministic SM-2 scheduler, queue builder, formatIntervalVi
│   │   ├── stats.ts                  # getLocalDateKey, streak, daily progress, deck stats, 12w heatmap
│   │   ├── validation.ts             # JSON safety, prototype-pollution guard, runtime validators, backup helpers
│   │   ├── excel.ts                  # SheetJS parser, EN/VI auto-mapper, preview/dup logic, safe export
│   │   └── seed.ts                   # starter decks (2 decks, 14–16 authentic C1/C2 cards)
│   ├── server/                       # SERVER-ONLY — never imported by 'use client' files
│   │   ├── db.ts                     # SQLite DatabaseSync init, schema DDL, PRAGMAs, globalThis singleton
│   │   ├── repository.ts             # createLexiconRepository(dbPathOrMemory) + transactions
│   │   └── http.ts                   # assertSameOrigin, readJsonBody, readMultipartFile, error/headers helpers
│   ├── utils/
│   │   └── download.ts               # tiny browser Blob download helper + filename sanitizer
│   ├── hooks/
│   │   ├── useLexiconApi.ts          # client state + REST mutations hydrated from SSR snapshot
│   │   └── useSpeech.ts              # Web Speech API pronunciation wrapper (en-GB / en-US, fallback)
│   └── components/                   # 'use client' only where hooks/interactivity are needed
│       ├── LexiconApp.tsx            # main interactive shell hydrated with initialBootstrap
│       ├── AppHeader.tsx
│       ├── DeckDashboard.tsx
│       ├── ReviewHeatmap.tsx
│       ├── StudySession.tsx
│       ├── CardBrowser.tsx
│       ├── CardFormModal.tsx
│       ├── ImportWizard.tsx
│       ├── SettingsModal.tsx
│       ├── ConfirmDialog.tsx
│       ├── ClozeText.tsx
│       └── ToastHost.tsx
└── tests/
    ├── cloze.test.ts
    ├── srs.test.ts
    ├── stats.test.ts
    ├── validation.test.ts
    ├── excel.test.ts
    ├── repository.test.ts            # :memory: SQLite tests
    └── http.test.ts                  # CSRF/Origin, body cap, Content-Disposition tests
```

*Strict boundaries*:
- `src/core/*`: ZERO imports from React, DOM, `next/*`, or `node:sqlite`.
- `src/server/*`: imported ONLY from `src/app/page.tsx`, `src/app/api/**/route.ts`, and `tests/repository.test.ts`.
- Every `src/app/api/**/route.ts` touching SQLite or SheetJS exports `export const runtime = 'nodejs';` and `export const dynamic = 'force-dynamic';`. `src/app/page.tsx` also exports `export const dynamic = 'force-dynamic';`.

---

## 4. Core Data Model, Validation & Shared DTOs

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
  intervalDays: number;          // integer >= 0 (>= 1 in 'review' and stored post-relearn)
  reps: number;                  // integer >= 0
  lapses: number;                // integer >= 0; increments on Again from 'review'
  stepIndex: number;
  dueAt: number;                 // epoch ms
  lastReviewedAt: number | null;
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
  collocations: string;          // ';' or '|' split into chips in UI
  wordFamily: string;            // kept as string to preserve parenthetical commas
  synonyms: string;
  antonyms: string;
  notes: string;
  tags: string[];                // max 20 tags, <= 60 chars each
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
  dayKey: string;                // local 'YYYY-MM-DD'
  prevState: CardState;
  prevSnapshot: ReviewLogSnapshot;
  newState: CardState;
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

export interface UndoSummary {
  logId: string;
  cardId: string;
  deckId: string;
  term: string;
  rating: Rating;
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

export interface DeckWithStats extends Deck {
  stats: DeckStats;
}

export interface StatsSummary {
  daily: DailyProgress;
  streak: number;
  heatmap: HeatmapDay[];         // 84 cells (12 weeks Mon–Sun)
  totalCards: number;
  totalDue: number;
}

export interface BootstrapSnapshot {
  decks: DeckWithStats[];
  stats: StatsSummary;
  settings: StudySettings;
  allTags: string[];
  latestUndo: UndoSummary | null;
  serverNow: number;
}
```

- `CARD_FIELD_META`: ordered constant array mapping every `CardFieldKey` to `{ key, labelVi, required, exportHeader }` (single source of truth for `ImportWizard` dropdowns and `exportDeckToXlsx`).
- Constants: `LEECH_THRESHOLD = 8`, `THEME_COOKIE_NAME = 'lexicon_theme'`, `MAX_CELL_LENGTH = 2_000`, `MAX_TAGS_PER_CARD = 20`, `MAX_TAG_LENGTH = 60`, `MAX_BACKUP_BYTES = 20 * 1024 * 1024`.

### `src/core/validation.ts` (replaces browser `localStorage` adapter)

```ts
export const SCHEMA_VERSION = 1;
export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function hasDangerousObjectKey(value: unknown): boolean;
export function parseJsonSafe(raw: string): ValidationResult<unknown>;
export function validateDeckCreate(raw: unknown): ValidationResult<{ name: string; description: string }>;
export function validateDeckUpdate(raw: unknown): ValidationResult<{ name?: string; description?: string }>;
export function validateCardCreate(raw: unknown): ValidationResult<CardContentInput & { deckId: string; suspended?: boolean }>;
export function validateCardUpdate(raw: unknown): ValidationResult<Partial<CardContentInput> & { deckId?: string; suspended?: boolean }>;
export function validateSettingsPatch(raw: unknown): ValidationResult<Partial<StudySettings>>;
export function validateReviewRequest(raw: unknown): ValidationResult<{ cardId: string; rating: Rating }>;
export function validateUndoRequest(raw: unknown): ValidationResult<{ logId?: string; deckId?: string }>;
export function validateColumnMapping(raw: unknown, maxCols: number): ValidationResult<Array<CardFieldKey | null>>;
export function validateAppState(raw: unknown, options?: { strict?: boolean }): ValidationResult<{ state: AppState; repairedCount: number }>;
export function serializeBackup(state: AppState, now: number): string;
export function parseAndValidateBackup(jsonText: string): ValidationResult<AppState>;
```

- `parseJsonSafe` uses a `JSON.parse` reviver rejecting `'__proto__'`, `'constructor'`, `'prototype'` immediately.
- `validateCard*` trims strings, normalizes `NFC`, requires non-empty `term` & `meaningVi`, caps text fields at `MAX_CELL_LENGTH` (`2,000`), caps `tags` at `20` items (`<= 60` chars each).
- `validateSettingsPatch` enforces `dailyNewLimit` integer `[1, 500]`, `dailyReviewLimit` integer `[1, 2000]`, enum checks for `accent`/`theme`/`defaultStudyMode`.
- `parseAndValidateBackup` rejects payloads `> 20 MB`, invalid JSON, prototype-pollution keys, `schemaVersion !== 1`, duplicate IDs, orphan `deckId`s, and malformed SRS numbers (`strict: true`). Uses `Set`/`Map` for all ID tracking.

---

## 5. SQLite Schema & Repository Layer (`src/server/`)

### `src/server/db.ts`
- Uses `import { DatabaseSync } from 'node:sqlite'`.
- Default DB path: `path.join(process.cwd(), 'data', 'lexicon.db')` (creates `data/` directory recursively if missing when not `':memory:'`).
- Applies on every opened connection:
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA busy_timeout = 5000;`
  - `PRAGMA journal_mode = WAL;` (skipped safely if `:memory:`)
- Caches default file-backed instance on `globalThis.__lexiconDb` to survive Next.js dev HMR without handle leaks.
- **DDL**:

```sql
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL,
  term TEXT NOT NULL,
  norm_term TEXT NOT NULL,
  ipa TEXT NOT NULL DEFAULT '',
  pos TEXT NOT NULL DEFAULT '',
  meaning_vi TEXT NOT NULL,
  definition_en TEXT NOT NULL DEFAULT '',
  example TEXT NOT NULL DEFAULT '',
  collocations TEXT NOT NULL DEFAULT '',
  word_family TEXT NOT NULL DEFAULT '',
  synonyms TEXT NOT NULL DEFAULT '',
  antonyms TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0, 1)),
  state TEXT NOT NULL CHECK (state IN ('new', 'learning', 'review', 'relearning')),
  ease_factor REAL NOT NULL CHECK (ease_factor >= 1.3),
  interval_days INTEGER NOT NULL CHECK (interval_days >= 0),
  reps INTEGER NOT NULL CHECK (reps >= 0),
  lapses INTEGER NOT NULL CHECK (lapses >= 0),
  step_index INTEGER NOT NULL CHECK (step_index >= 0),
  due_at INTEGER NOT NULL,
  last_reviewed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_cards_deck_id ON cards(deck_id);
CREATE INDEX IF NOT EXISTS idx_cards_deck_norm ON cards(deck_id, norm_term);
CREATE INDEX IF NOT EXISTS idx_cards_due ON cards(suspended, state, due_at);

CREATE TABLE IF NOT EXISTS review_logs (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating IN (1, 2, 3, 4)),
  reviewed_at INTEGER NOT NULL,
  day_key TEXT NOT NULL,
  prev_state TEXT NOT NULL CHECK (prev_state IN ('new', 'learning', 'review', 'relearning')),
  prev_ease_factor REAL NOT NULL,
  prev_interval_days INTEGER NOT NULL,
  prev_reps INTEGER NOT NULL,
  prev_lapses INTEGER NOT NULL,
  prev_step_index INTEGER NOT NULL,
  prev_due_at INTEGER NOT NULL,
  prev_last_reviewed_at INTEGER,
  prev_updated_at INTEGER NOT NULL,
  new_state TEXT NOT NULL CHECK (new_state IN ('new', 'learning', 'review', 'relearning')),
  new_interval_days INTEGER NOT NULL,
  FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE,
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_logs_day_key ON review_logs(day_key);
CREATE INDEX IF NOT EXISTS idx_logs_reviewed_at ON review_logs(reviewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_card_id ON review_logs(card_id);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  daily_new_limit INTEGER NOT NULL DEFAULT 20 CHECK (daily_new_limit BETWEEN 1 AND 500),
  daily_review_limit INTEGER NOT NULL DEFAULT 200 CHECK (daily_review_limit BETWEEN 1 AND 2000),
  accent TEXT NOT NULL DEFAULT 'en-GB' CHECK (accent IN ('en-GB', 'en-US')),
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
  default_study_mode TEXT NOT NULL DEFAULT 'standard' CHECK (default_study_mode IN ('standard', 'reverse', 'cloze'))
);
INSERT OR IGNORE INTO settings (id) VALUES (1);
```

- **One-time auto-seed**: Check `SELECT value FROM app_meta WHERE key = 'seeded'`. Only if missing (fresh DB), insert `createSeedState(now)` decks/cards and `INSERT INTO app_meta (key, value) VALUES ('seeded', '1')` inside `BEGIN IMMEDIATE` — deleting all decks later will NOT resurrect starter decks.

### `src/server/repository.ts`
- **Testability**: Exports `createLexiconRepository(dbPathOrMemory?: string)` and `getRepository()` (singleton for app runtime). All SQL uses **parameterized prepared statements (`?`) exclusively** — zero string interpolation.
- **Transactions**: Helper `runInTransaction<T>(fn: () => T): T` executing `BEGIN IMMEDIATE` → `fn()` → `COMMIT`, and `ROLLBACK` on any thrown error (rethrows).
- **Row guards**: Validate/coerce SQLite rows via explicit type-safe mappers (`mapDeckRow`, `mapCardRow`, `mapReviewLogRow`, `mapSettingsRow`) without `any` or blind casts.
- **Key Methods**:
  - `healthCheck(): { ok: boolean; deckCount: number; cardCount: number }`
  - `getBootstrap(now: number): BootstrapSnapshot`
  - `listDecks(now: number): DeckWithStats[]`, `getDeck(id: string): Deck | null`, `createDeck(input, now): Deck`, `updateDeck(id, patch, now): Deck | null`, `deleteDeck(id): boolean` (TX; cascade removes cards/logs)
  - `listCards(filters: { deckId?: string; search?: string; state?: CardState; leech?: boolean; tag?: string }): Card[]` (diacritic-aware JS filter via `normalizeForCompare` for `search`/`tag` so Vietnamese NFC/NFD searches work accurately)
  - `listCardsByDeck(deckId: string): Card[]`, `getCard(id: string): Card | null`, `createCard(input, now): Card`, `updateCard(id, patch, now): Card | null`, `deleteCard(id): boolean`, `resetCardProgress(id, now): Card | null`
  - `getStudyQueue(now: number, deckId?: string): StudyQueueResult & { latestUndo: UndoSummary | null }`
  - `submitReview(cardId: string, rating: Rating, now: number): { card: Card; log: ReviewLog; stats: StatsSummary; latestUndo: UndoSummary } | null` (**TX**: load card → `applyReview` → update `cards` → insert `review_logs` with full `prevSnapshot`)
  - `undoLastReview(options: { logId?: string; deckId?: string }): { restoredCard: Card; undoneLogId: string; latestUndo: UndoSummary | null; stats: StatsSummary } | null` (**TX**: find latest matching `review_logs` row by `reviewed_at DESC, rowid DESC` → restore `cards` SRS columns from `prev_*` → delete `review_logs` row)
  - `getStats(now: number): StatsSummary`, `getAllTags(): string[]`
  - `getSettings(): StudySettings`, `updateSettings(patch: Partial<StudySettings>): StudySettings`
  - `commitImport(params: { fileBytes: Uint8Array; fileName: string; sheetName: string; hasHeader: boolean; mapping: ColumnMapping; strategy: DuplicateStrategy; deckId?: string; newDeckName?: string; now: number }): ImportCommitResult` (**TX**: create new deck if needed OR verify `deckId` exists → re-parse workbook server-side → fetch live target deck cards → run `buildImportPreview` + `planImportCommit` → insert/update inside TX; rolls back if anything fails)
  - `exportFullState(): AppState`, `restoreFullState(state: AppState): { deckCount: number; cardCount: number; logCount: number }` (**TX**: wipe `review_logs`, `cards`, `decks` → insert restored rows → upsert `settings` → mark `seeded='1'`)
  - `resetToSeed(now: number): BootstrapSnapshot` (**TX**: wipe user rows → insert `createSeedState(now)` → keep `seeded='1'`)
  - `close(): void` (used in `tests/repository.test.ts` `afterEach`)

### `src/server/http.ts`
- `assertSameOrigin(request: Request): NextResponse | null`:
  - On mutating requests (`POST`, `PATCH`, `DELETE`): reject `403` if `Sec-Fetch-Site === 'cross-site'`; if `Origin` header is present, compare `new URL(origin).host === (request.headers.get('host') ?? new URL(request.url).host)`, returning `403` on mismatch. Requests without `Origin`/`Sec-Fetch-Site` (local CLI/tests) pass.
- `readJsonBody(request: Request, maxBytes: number): Promise<ValidationResult<unknown>>`: checks `Content-Length` and streams/counts raw bytes before `parseJsonSafe()`, returning `413` / `400` metadata cleanly.
- `readMultipartUpload(request: Request, maxBytes: number)`: enforces `Content-Length <= maxBytes + 256 KB` overhead and verifies `file instanceof File`, `file.size > 0`, `file.size <= MAX_FILE_SIZE_BYTES`.
- `makeContentDisposition(fileName: string): string`: builds safe ASCII fallback (`filename="..."`) + `filename*=UTF-8''...` stripping CR/LF/quotes/path separators.
- `apiError(status: number, message: string): NextResponse`: returns `{ error: message }` — **never** leaks stack traces, SQL errors, or filesystem paths.

---

## 6. REST Route Handler Contract (`src/app/api/**`)

Every mutating handler (`POST`/`PATCH`/`DELETE`) calls `assertSameOrigin(req)` first. Every handler exports `runtime = 'nodejs'` and `dynamic = 'force-dynamic'`. Dynamic routes use Next.js 16 async params signature `(request: Request, context: { params: Promise<{ id: string }> })` and `const { id } = await context.params`.

| Method & Path | Request | Success Response | Error Codes |
|---------------|---------|------------------|-------------|
| `GET /api/health` | — | `200 { ok: true, db: 'sqlite', deckCount, cardCount }` | `500` |
| `GET /api/bootstrap` | — | `200 BootstrapSnapshot` | `500` |
| `GET /api/decks` | — | `200 { decks: DeckWithStats[] }` | `500` |
| `POST /api/decks` | JSON `{ name, description? }` (`<= 64 KB`) | `201 { deck }` | `400, 403, 413` |
| `PATCH /api/decks/[id]` | JSON `{ name?, description? }` | `200 { deck }` | `400, 403, 404` |
| `DELETE /api/decks/[id]` | — | `200 { deleted: true, id }` | `403, 404` |
| `GET /api/decks/[id]/export` | — | `200` `.xlsx` bytes (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`) | `404` |
| `GET /api/cards` | `?deckId=&search=&state=&leech=&tag=` | `200 { cards: Card[], total }` | `400` |
| `POST /api/cards` | JSON `CardContentInput & { deckId, suspended? }` (`<= 64 KB`) | `201 { card }` | `400, 403, 404, 413` |
| `PATCH /api/cards/[id]` | JSON partial card fields | `200 { card }` | `400, 403, 404, 413` |
| `DELETE /api/cards/[id]` | — | `200 { deleted: true, id }` | `403, 404` |
| `POST /api/cards/[id]/reset` | — | `200 { card }` | `403, 404` |
| `GET /api/study/queue` | `?deckId=` | `200 StudyQueueResult & { latestUndo }` | `404` |
| `POST /api/study/review` | JSON `{ cardId, rating }` | `200 { card, log, stats, latestUndo }` | `400, 403, 404` |
| `POST /api/study/undo` | JSON `{ logId?, deckId? }` | `200 { restoredCard, undoneLogId, latestUndo, stats }` | `400, 403, 404` |
| `GET /api/stats` | — | `200 StatsSummary` | `500` |
| `GET /api/settings` | — | `200 { settings }` | `500` |
| `PATCH /api/settings` | JSON partial `StudySettings` | `200 { settings }` + `Set-Cookie: lexicon_theme=<theme>; Path=/; Max-Age=31536000; SameSite=Lax` | `400, 403` |
| `POST /api/import/preview` | `multipart/form-data` (`file`, `sheetName?`, `hasHeader?`, `deckId?`, `mapping?`) | `200 { fileName, sheetNames, selectedSheet, hasHeader, headers, rawHeaders, mapping, truncatedCellCount, preview }` | `400, 403, 413` |
| `POST /api/import/commit` | `multipart/form-data` (`file`, `sheetName`, `hasHeader`, `mapping`, `strategy`, `deckId \| newDeckName`) | `200 { deck, insertedCount, updatedCount, skippedCount, invalidCount, truncatedCellCount }` | `400, 403, 404, 413` |
| `GET /api/backup` | — | `200` `.json` attachment (`lexicon-backup-YYYY-MM-DD.json`) | `500` |
| `POST /api/backup/restore` | JSON backup (`<= 20 MB`) | `200 { restored: true, deckCount, cardCount, logCount, bootstrap }` | `400, 403, 413` |
| `POST /api/reset-seed` | — | `200 { bootstrap }` | `403, 500` |

**Stateless Import Choice**: `POST /api/import/commit` re-submits the `File` held in client React state via `FormData` instead of persisting temporary files on disk or trusting client-submitted preview counts. The server re-parses, enforces all caps, validates `mapping`, checks duplicates against live SQLite inside `BEGIN IMMEDIATE`, and commits atomically (zero orphan temp files, zero client-tampering risk).

---

## 7. Pure Domain Specs (`src/core/`)

### A. SM-2 SRS Engine (`src/core/srs.ts`)
- Constants: `MIN_EASE_FACTOR = 1.3`, `DEFAULT_EASE_FACTOR = 2.5`, `LEARNING_STEPS_MINUTES = [1, 10]`, `RELEARNING_STEPS_MINUTES = [10]`, `GRADUATING_INTERVAL_DAYS = 1`, `EASY_INTERVAL_DAYS = 4`, `MAX_INTERVAL_DAYS = 3650`, `LEECH_THRESHOLD = 8`.
- **Day-boundary rule (DST-safe)**: learning/relearning schedule at `now + minutes * 60_000`; `review` cards (`intervalDays >= 1`) schedule at `addLocalDaysStartMs(now, intervalDays)` (local `00:00:00.000` of day + `intervalDays`).
- **State transitions (`scheduleCard(srs, rating, now)`)**:

| State | `1` Again | `2` Hard | `3` Good | `4` Easy |
|-------|-----------|----------|----------|----------|
| `new` | `learning` step `0`, `+1m` | `learning` step `0`, `+6m` | `learning` step `1`, `+10m` | `review`, `4d`, `reps=1`, `ease+0.15` |
| `learning` (0) | step `0`, `+1m` | step `0`, `+6m` | step `1`, `+10m` | `review`, `4d`, `reps+1`, `ease+0.15` |
| `learning` (1) | step `0`, `+1m` | step `1`, `+15m` | `review`, `1d`, `reps+1` | `review`, `4d`, `reps+1`, `ease+0.15` |
| `review` (`base = max(1, round(interval))`) | `relearning` step `0`, `+10m`, `interval=max(1, round(base*0.25))`, `lapses+1`, `reps=0`, `ease-0.20` | `review`, `max(base+1, round(base*1.2))d`, `reps+1`, `ease-0.15` | `review`, `max(base+1, round(base*ease))d`, `reps+1` | `review`, `max(good+1, round(base*ease*1.3))d`, `reps+1`, `ease+0.15` |
| `relearning` | step `0`, `+10m` | step `0`, `+15m` | `review`, `max(1, round(interval))d`, `reps=1` | `review`, `max(2, round(interval)+1)d`, `reps=1`, `ease+0.15` |

- `clampEase`: non-finite → `2.5`; else `Math.round(Math.max(1.3, ef) * 10000) / 10000`.
- `buildStudyQueue(cards, logs, settings, now, deckId?)`: excludes `suspended`; priority: due `learning`/`relearning` (uncapped) → due `review` (capped by `remainingReviews`) → `new` (capped by `remainingNew`). Global daily usage from `logs` matching `todayKey`: `prevState === 'new'` burns new cap, `prevState === 'review'` burns review cap. Returns `pendingLearningCards`, `nextLearningDueAt`, `limitReachedNew`, `limitReachedReview`.
- `applyReview(card, rating, now, logId)`: produces `{ updatedCard, log }` where `log.prevSnapshot` captures full pre-review SRS + `updatedAt`.
- `formatIntervalVi(srs, now)`: `< 1 phút`, `N phút`, `N giờ`, `N ngày`, `X tháng` (trim `.0`), `X năm` (trim `.0`). Format `review` from `intervalDays` so labels stay clock-hour independent.

### B. Excel Import & Export (`src/core/excel.ts`)
- Caps: `SUPPORTED_EXTENSIONS = ['.xlsx', '.xls', '.csv']`, `MAX_FILE_SIZE_BYTES = 10 MB`, `MAX_ROWS_PER_SHEET = 10_000`, `MAX_COLUMNS_PER_SHEET = 100`, `MAX_CELL_LENGTH = 2_000`, `PREVIEW_ROW_LIMIT = 10`.
- Parsing flags: `cellFormula: false, cellHTML: false, cellStyles: false, raw: false`. **CSV UTF-8 safety**: decode bytes with `new TextDecoder('utf-8', { fatal: false })`, strip optional `\uFEFF`, pass `{ type: 'string' }` to `XLSX.read`.
- Leading blank rows skipped (`blankrows: false`), ragged rows padded, duplicate headers disambiguated (`Tag`, `Tag (2)`, `Cột 3`), headerless toggle keeps row 0 as data.
- `normalizeHeader`: NFD strip combining marks + `[đĐ] → d` + lowercase + non-alnum collapse. `autoMapColumns`: check `definitionEn` before `meaningVi` so `"Định nghĩa tiếng Anh"` never misroutes; first match wins per `CardFieldKey`.
- `Map`/`Set` for `sheets` (`Map<string, string[][]>`), `seenHeaders`, `seenTerms`, `existingByNormTerm`.
- Duplicate strategies: `skip`, `update` (preserves `id`, `srs`, `createdAt`, `suspended`, and unmapped/empty optional fields; folds repeated in-file terms), `keep`.
- Formula injection: `sanitizeSpreadsheetCell` prefixes `'` if `/^[=+\-@\t\r]/.test(value) || /^\s+[=+\-@]/.test(value)`.
- `sanitizeSheetName`: strip `[:\\/?*\[\]]`, trim, fallback `'Lexicon'`, max 31 chars.
- Export uses `CARD_FIELD_META.map(f => f.exportHeader)` so re-import auto-maps 12/12 fields.

### C. Cloze (`src/core/cloze.ts`)
- `normalizeForCompare`: `value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()` (preserves Vietnamese diacritics).
- `splitListField`: split on `;` or `|`, trim, drop empties.
- `parseClozeSegments`: explicit `{{...}}` first → auto fallback via `escapeRegExp`, flat non-backtracking regex, skip auto-regex if `targetTerm.length > 120` → punctuation-safe match for `C++`, `a.k.a.`, `(one's)` → fallback `mode: 'none'`. Pure `ClozeSegment[]` tokens (zero HTML strings).

### D. Stats (`src/core/stats.ts`)
- `getLocalDateKey(ts)` (`YYYY-MM-DD`), `computeDailyProgress`, `computeStreak` (DST-safe `new Date(y, m, d - 1)`, preserves yesterday's streak before today's first review), `computeDeckStats` (`mastered` = `review && intervalDays >= 21 && !suspended`), `buildHeatmapSeries(logs, now, weeks = 12)` (84 Mon–Sun cells, `Map<string, number>`, `isFuture`, levels `0–4`).

---

## 8. UI Architecture, Theme SSR & Accessibility

- **Existing Design Tokens**: Reuse [`src/app/globals.css`](../src/app/globals.css) as-is (`#F8F6F1`/`#FFFFFF`/`#1E3A5F` light; `#0F1419`/`#182028`/`#7FB3D5` with `#0F1419` contrast ink dark; semantic ratings & `--heat-0..4` all `>= 4.5:1` WCAG AA).
- **Zero-FOUC SSR Theme**: `src/app/layout.tsx` reads `await cookies()` for `lexicon_theme` and sets `className="dark"` on `<html lang="vi">` when value is `'dark'` (zero inline `<script>`). For `'system'`, `useLexiconApi` syncs `.dark` via `matchMedia('(prefers-color-scheme: dark)')` on client mount. Fonts loaded via `<link>` to Google Fonts with offline-safe system fallbacks (`Georgia`, `system-ui`, `Noto Sans`, `ui-monospace`).
- **Views & Components**:
  - `AppHeader.tsx`: nav tabs (`Bộ thẻ`, `Quản lý thẻ`, `Nhập Excel`), theme toggle, settings button.
  - `DeckDashboard.tsx`: stats ribbon, 12-week SVG `ReviewHeatmap`, deck grid with due/learning/new/mastered counts, create/rename/delete/export `.xlsx`, sample download (`/mau-tu-vung-chuyen-anh.xlsx`).
  - `StudySession.tsx`: distraction-free flashcard, mode switcher (`Tiêu chuẩn`/`Đảo chiều`/`Cloze`), Web Speech pronunciation (`useSpeech`), `ClozeText` & structured *Chuyên Anh* breakdown, leech badge (`lapses >= 8`), live rating intervals (`1`–`4`), DB-persisted Undo button, shortcut strip, 3 distinct completion states (waiting on learning step w/ auto-refresh & **Ôn sớm**, daily cap reached, all done).
  - `CardBrowser.tsx`: server-backed search/filter (`deckId`, `state`, `leech`, `tag`), responsive scroll table, `CardFormModal`, `ConfirmDialog`, suspend/unsuspend, reset SRS.
  - `ImportWizard.tsx`: drag-and-drop/picker `.xlsx`/`.xls`/`.csv`, hits `POST /api/import/preview` live on sheet/header/mapping/deck change, 10-row preview + status counts, duplicate policy radios, target deck/inline new deck, commits via `POST /api/import/commit`.
  - `SettingsModal.tsx`: daily limits, theme (`Sáng`/`Tối`/`Hệ thống`), accent (`en-GB`/`en-US`), JSON backup download (`/api/backup`) & restore (`POST /api/backup/restore`), reset starter data (`POST /api/reset-seed` behind `ConfirmDialog`).
- **Shortcuts (Study view only, ignored in form fields & with Ctrl/Meta/Alt except Ctrl/Cmd+Z)**: `Space`/`Enter` reveal (skip on button/link/summary), `1`–`4` rate (after reveal), `Z`/`Ctrl+Z`/`Cmd+Z` undo, `A` pronounce, `Esc` close modal or exit study.
- **Accessibility**: `lucide-react` only (zero structural emojis), `aria-hidden="true"` on decorative icons, `aria-label` on icon-only buttons, `aria-live="polite"` on toasts, `prefers-reduced-motion` already wired in `globals.css`, responsive `375px–1440px`.

---

## 9. Security-Hardening Posture (for `coder` & `security-auditor`)

| Threat Surface | Control & Requirement |
|----------------|-----------------------|
| SQL injection | 100% parameterized prepared statements (`?` placeholders) in `src/server/repository.ts`. Zero SQL template interpolation. Literal SQL strings tested in `REP-06`. |
| CSRF / Cross-origin mutation | `assertSameOrigin()` checks `Sec-Fetch-Site` and `Origin` vs `Host` on every `POST`/`PATCH`/`DELETE` route handler, returning `403` on mismatch. |
| XSS / HTML injection | Zero `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval`, `new Function`, or `window.confirm`. `ClozeText.tsx` renders plain React text nodes. |
| Formula injection | `sanitizeSpreadsheetCell()` prefixes `'` on `/^[=+\-@\t\r]/` and `/^\s+[=+\-@]/` for every exported `.xlsx` string cell. |
| Prototype pollution | `parseJsonSafe()` reviver rejects `'__proto__'`, `'constructor'`, `'prototype'`; `Map`/`Set` for untrusted keys (`sheets`, headers, terms, IDs, day counts). |
| DoS / payload caps | Multipart upload `10 MB`, sheets `10,000` rows / `100` cols / `2,000` chars per cell, JSON mutations `64 KB`, backup JSON `20 MB`, tags `<= 20` / `<= 60` chars. |
| ReDoS | `escapeRegExp()` + flat patterns + skip auto-regex fallback if `term.length > 120`. |
| SheetJS (`xlsx@0.18.5`) | `cellFormula: false, cellHTML: false, cellStyles: false, raw: false`; explicit UTF-8 CSV decode. Note for `security-auditor`: document `npm audit` findings for npm `xlsx@0.18.5` alongside compensating controls & evaluate SheetJS CDN `0.20.x` if permitted. |
| HTTP headers & CSP | `next.config.ts` emits CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`. |
| Error leakage & filenames | API errors return safe Vietnamese messages only (no stack traces, SQL text, or FS paths). `makeContentDisposition()` & `download.ts` sanitize export filenames. |
| Server-only boundary | `node:sqlite` and `data/lexicon.db` isolated in `src/server/` (`serverExternalPackages` + `runtime = 'nodejs'`). |

---

## 10. Test Matrix (`tests/`)

| ID | Suite | Scenario / Edge Case | Expected Assertion |
|----|-------|----------------------|--------------------|
| `CLZ-01..05` | `tests/cloze.test.ts` | Explicit `{{cloze}}`, regex-special terms (`C++`, `a.k.a.`, `(one's)`), `> 120`-char guard, XSS literal tokens, NFC/NFD & diacritic contrast (`hào ≠ hảo`), `splitListField` | Exact token output, zero throws, diacritics preserved |
| `SRS-01..06` | `tests/srs.test.ts` | `new→Good→Good→Easy`, repeated `Again` ease floor `1.30` & leech at `8`, `Hard` `1d→2d`, queue priority & global daily limits, `23:55` local midnight rollover, `formatIntervalVi` | Deterministic `now` math, finite ints, DST-safe `dueAt` |
| `STA-01..03` | `tests/stats.test.ts` | Streak across month/year boundary, `prevState` daily cap attribution, deck breakdown (`mastered >= 21d`) & 84-cell heatmap | Exact counts, levels `0–4`, `isFuture` flags |
| `VAL-01..04` | `tests/validation.test.ts` | Prototype pollution (`__proto__`, `constructor`, `prototype`), strict card/deck/settings validation, backup `> 20 MB` & wrong `schemaVersion`, orphan `deckId` rejection | Clean rejection with Vietnamese errors; `Object.prototype` untouched |
| `XLS-01..07` | `tests/excel.test.ts` | UTF-8 CSV w/ & w/o BOM, NFD/`đ` EN/VI priority (`definitionEn` vs `meaningVi`), blank top rows/dup headers/headerless toggle, `10 MB`/`10k rows`/`100 cols`/`2k chars` & `__proto__` sheet/term, dup strategies (`skip`/`update`/`keep`), formula neutralization & 12/12 round-trip, disk smoke test on `public/mau-tu-vung-chuyen-anh.xlsx` | Accurate mapping, caps enforced, safe export, 2 sheets / 25 entries valid |
| `REP-01` | `tests/repository.test.ts` | Deck & card CRUD + `ON DELETE CASCADE` on `:memory:` SQLite | Deleting deck removes child cards & review logs; one-time seed does not resurrect deleted decks |
| `REP-02` | `tests/repository.test.ts` | Atomic `submitReview` (card update + `review_logs` snapshot) | Both commit together; rollback leaves DB untouched on failure |
| `REP-03` | `tests/repository.test.ts` | Server-persisted `undoLastReview` across fresh repository handle | Restores exact `srs` + `updatedAt`, removes log row, reverts daily quota |
| `REP-04` | `tests/repository.test.ts` | Transactional `commitImport` (`skip`/`update`/`keep` + inline `newDeckName`) | `update` preserves SRS & unmapped fields; invalid commit rolls back new deck creation |
| `REP-05` | `tests/repository.test.ts` | Full backup export/restore & `resetToSeed` | Restores exact state; bad backup leaves existing data intact |
| `REP-06` | `tests/repository.test.ts` | SQL-injection literal strings (`'; DROP TABLE cards; --`, `" OR 1=1 --`) | Stored & searched verbatim; tables intact |
| `API-01..02` | `tests/http.test.ts` | `assertSameOrigin` (`cross-site` / mismatched `Origin` → `403`, same-host allowed), `makeContentDisposition` CRLF/quote stripping, `readJsonBody` oversize `413` & invalid JSON `400` | Exact status codes & sanitized headers |

---

## 11. Step-by-Step Build Tasks for `coder`

1. **Scaffold Next.js Configs**: Update `.gitignore` (add `.next/`, `data/`), create `package.json`, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `postcss.config.mjs`, `vitest.config.ts` (keep existing `src/app/globals.css`), install dependencies (`npm install`).
2. **Core Domain Modules**: Write `src/core/types.ts`, `cloze.ts`, `srs.ts`, `stats.ts`, `validation.ts`, `excel.ts`, `seed.ts`.
3. **Sample `.xlsx`**: Write `scripts/generate-sample-xlsx.mjs`, run `npm run generate:sample` to generate `public/mau-tu-vung-chuyen-anh.xlsx` (25 authentic entries, 2 sheets).
4. **Core Unit Tests**: Write `tests/cloze.test.ts`, `srs.test.ts`, `stats.test.ts`, `validation.test.ts`, `excel.test.ts` (including disk smoke test `XLS-07`).
5. **Server Persistence & HTTP Helpers**: Write `src/server/db.ts`, `src/server/repository.ts`, `src/server/http.ts`, plus `tests/repository.test.ts` (`:memory:` SQLite) and `tests/http.test.ts`.
6. **REST Route Handlers**: Implement all routes under `src/app/api/**` matching Section 6 (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `assertSameOrigin`, size limits, safe Vietnamese errors, `lexicon_theme` cookie on `PATCH /api/settings`).
7. **Utils & Client Hooks**: Write `src/utils/download.ts`, `src/hooks/useSpeech.ts`, `src/hooks/useLexiconApi.ts`.
8. **UI Components**: Write `ToastHost.tsx`, `ConfirmDialog.tsx`, `ClozeText.tsx`, `ReviewHeatmap.tsx`, `AppHeader.tsx`, `DeckDashboard.tsx`, `StudySession.tsx`, `CardBrowser.tsx`, `CardFormModal.tsx`, `ImportWizard.tsx`, `SettingsModal.tsx`, `LexiconApp.tsx`.
9. **App Router Pages**: Write `src/app/layout.tsx` (SSR cookie theme class + offline-safe Google Fonts `<link>`), `src/app/page.tsx` (`force-dynamic`, initial `getRepository().getBootstrap(Date.now())` snapshot).
10. **Verify**: Run `npm run typecheck`, `npm test`, and `npm run build` — all must exit `0` (verifying `node:sqlite` + `xlsx` under Next.js 16 Turbopack/Webpack). Also boot `npm start` briefly and verify a live `GET /api/health` request returns `200 { ok: true, db: 'sqlite', ... }` before stopping it cleanly. Confirm `public/mau-tu-vung-chuyen-anh.xlsx` exists, and grep `src/` for zero `any`, `@ts-ignore`, `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `window.confirm`. Then hand off to `tester` → `reviewer-1` → `security-auditor` → `reviewer-2` → `changelog-writer`.
