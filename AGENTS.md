---
description: "Project-specific fullstack Next.js, domain, SRS, Excel import, SQLite persistence, security, UI/UX, and 7-agent workflow rules for Lexicon — Chuyên Anh SRS."
---

# AGENTS.md — Lexicon (Chuyên Anh SRS) Project Rules

Workspace root: `AeroMech Lexicon`.
App identity: **Lexicon — Chuyên Anh SRS** (**Fullstack Next.js App Router** Anki-style spaced repetition flashcard web app for Vietnamese *Chuyên Anh* / C1–C2 / HSG / Olympic English learners, with server-side `.xlsx`/`.xls`/`.csv` vocabulary import/export and local SQLite persistence).

All 7 subagents (`planner`, `coder`, `tester`, `reviewer-1`, `security-auditor`, `reviewer-2`, `changelog-writer`) MUST read and follow these rules strictly.

---

## 1. Architecture & Tech Stack Constraints

- **Stack**: **Next.js 16 (latest `16.5.3`, App Router)** + React 19 (`19.3.1`) + TypeScript (`strict: true`) + **Tailwind CSS v4 (`@tailwindcss/postcss`)** + **shadcn/ui (Radix UI + `class-variance-authority` + `clsx` + `tailwind-merge`)** + **Framer Motion** + SheetJS (`xlsx`) + `lucide-react` + **SQLite via Node 22 built-in `node:sqlite`** (`DatabaseSync`, zero Docker/native build tools/external DB required) + Vitest.
  - Follow Next.js 16 conventions strictly: async `params` / `searchParams` / `cookies()` / `headers()`, `serverExternalPackages: ['xlsx', 'node:sqlite']` (or compatible config verified under Next 16 Turbopack/Webpack), and `proxy.ts` (never legacy `middleware.ts`) if request interception is ever needed.
  - **Tailwind CSS v4**: Use `@import "tailwindcss";`, `@custom-variant dark (&:where(.dark, .dark *));`, and `@theme inline` in `src/app/globals.css` with `@tailwindcss/postcss` in `postcss.config.mjs` (no legacy `tailwind.config.js`).
  - **shadcn/ui**: Maintain `components.json`, `src/lib/utils.ts` (`cn()`), and accessible Radix-backed primitives in `src/components/ui/*`. Use shadcn `Dialog` / `AlertDialog` instead of custom modals or `window.confirm`.
  - **Framer Motion**: Wrap app root in `<MotionConfig reducedMotion="user">` so OS `prefers-reduced-motion` is respected everywhere; keep motion calm, editorial, and subtle (never bouncy/toy-like).
- **Zero-Config Local Fullstack**: Runs out of the box with `npm run dev` or `npm run build && npm start` — no login wall, no external API keys, no Docker required. SQLite database lives at `data/lexicon.db` (gitignored, WAL mode, `foreign_keys = ON`, auto-created & seeded on first access). Optional browser Web Speech API (`speechSynthesis`) for English pronunciation with graceful fallback when unsupported.
- **Minimal Dependencies**: Do not install heavy state managers, ORMs, or chart libraries. Use Next.js Server/Client Components + React hooks + clean pure TypeScript modules (`src/core/`) + thin SQLite repository (`src/server/`) + Tailwind CSS v4 + shadcn/ui (Radix primitives) + Framer Motion (`<MotionConfig reducedMotion="user">`) + crisp SVG visuals (review heatmap).
- **Separation of Concerns**:
  - `src/app/` — Next.js App Router `layout.tsx`, `page.tsx` (Server Component initial snapshot), `globals.css`, and REST Route Handlers under `src/app/api/**`.
  - `src/core/` — Pure, framework-free TypeScript domain logic (types, SM-2 SRS scheduler, `.xlsx`/`.csv` parser & column mapper, duplicate resolver, CSV/XLSX formula-injection sanitizer, cloze helper, stats, runtime validation guards, starter seed data). **Zero React, DOM, `next/*`, or `node:sqlite` imports** inside `src/core/`.
  - `src/server/` — Server-only persistence & HTTP helpers (`db.ts`, `repository.ts`, `http.ts`, `import-store.ts` or stateless parse/commit). Keep `node:sqlite` strictly server-side (`serverExternalPackages` in `next.config.ts`). Note: keep `repository.ts` clean so cloud deployment could swap SQLite for Postgres/Turso later.
  - `src/lib/` — Tiny UI helpers (`utils.ts` exporting `cn()` for shadcn/ui).
  - `src/components/ui/` — shadcn/ui Radix-backed primitives (`button.tsx`, `card.tsx`, `dialog.tsx`, `alert-dialog.tsx`, `tabs.tsx`, `select.tsx`, `radio-group.tsx`, `switch.tsx`, `badge.tsx`, `input.tsx`, `textarea.tsx`, `label.tsx`, `progress.tsx`, `separator.tsx`, `table.tsx`, etc.).
  - `src/components/` — Focused UI components (mark `'use client'` only where interactivity/hooks are needed).
  - `src/hooks/` — Cohesive client hooks (`useLexiconApi` / `useSpeech`, etc.).
  - `src/utils/` — Tiny shared helpers (e.g., safe browser download helper).
  - `tests/` — Vitest unit & integration tests covering all `src/core/` modules AND `src/server/repository.ts` (using `:memory:` SQLite!) plus API/Excel round-trip tests.
  - `docs/` — `PLAN.md`, `TEST_REPORT.md`, `REVIEW_ROUND_1.md`, `SECURITY_AUDIT.md`, `REVIEW_ROUND_2.md`.
  - `CHANGELOG.md` — Canonical Markdown change log maintained solely by `changelog-writer`.
- **No `any`, No Suppression Comments**: Avoid `any`, `@ts-ignore`, and unguarded type assertions (`as unknown as X`). Validate ALL untrusted inputs (API request JSON, query params, uploaded spreadsheets, JSON backup restores, DB rows) with explicit runtime guards.
- **Offline-Safe Fonts**: Do NOT rely on build-time network fetches that break offline builds (use `<link>` to Google Fonts in `layout.tsx` with rock-solid local system fallbacks rather than failing builds when offline, OR handle gracefully).

---

## 2. Chuyên Anh Vocabulary Domain Rules

A card must support rich *Chuyên Anh* study fields (only `term` and `meaningVi` are required on import/create; all others are optional and gracefully omitted from card UI when empty):

| Field | Key | Purpose |
|-------|-----|---------|
| Term / Phrase | `term` | Word, idiom, phrasal verb, or collocation (front) |
| Phonetic (IPA) | `ipa` | UK/US pronunciation, rendered with IPA-safe font fallback |
| Part of Speech | `pos` | `n.`, `v.`, `adj.`, `adv.`, `phr.v.`, `idiom`, `colloc.`, etc. |
| Vietnamese Meaning | `meaningVi` | Primary concise Vietnamese gloss (back) |
| English Definition | `definitionEn` | C1/C2 monolingual nuance definition |
| Example Sentence | `example` | Authentic sentence using the term; supports `{{cloze}}` or auto-masking |
| Collocations | `collocations` | Common word combinations (`;` or `\|` separated) |
| Word Family | `wordFamily` | Derivatives (e.g., *ubiquity (n), ubiquitous (adj), ubiquitously (adv)*) |
| Synonyms / Antonyms | `synonyms`, `antonyms` | Nuance clusters for exam rewriting & MCQ traps |
| Notes / Exam Tip | `notes` | Register, usage trap, *HSG / Olympic / Chuyên Anh* note |
| Source / Tag | `tags` | Comma/semicolon separated tags (e.g., `Destination C2`, `Collocations`, `Unit 4`) |

- **Preserve Vietnamese Diacritics & Unicode**: Normalize comparisons carefully (`NFC`), never strip Vietnamese diacritics in displayed content, and support UTF-8 CSV imports with or without BOM.
- **Cloze / Active Recall**: Study modes must support:
  1. **Standard Flip Card** (`term` → Meaning & *Chuyên Anh* breakdown)
  2. **Reverse Card** (Vietnamese meaning / English definition → Recall `term`)
  3. **Cloze / Fill-in** (Mask target term inside `example` sentence, fallback cleanly if `example` is absent)
- **Decks & Sample File**: Auto-seed built-in starter decks of authentic C1/C2 *Chuyên Anh* entries on first run, AND provide a real downloadable sample Excel file (`public/mau-tu-vung-chuyen-anh.xlsx`) generated via `scripts/generate-sample-xlsx.mjs`.

---

## 3. Spaced Repetition (SRS) Engine Rules

- Implement a deterministic, Anki-inspired **SM-2** scheduler in `src/core/srs.ts` accepting an explicit `now: number` (timestamp ms) parameter.
- **Card States**: `new`, `learning`, `review`, `relearning`.
- **Rating Actions**:
  - `1` = **Again** (Quên) — resets to learning/relearning step (`1m` / `10m`), increments `lapses` if previously in `review`, lowers ease factor by `0.20` (floor `1.30`).
  - `2` = **Hard** (Khó) — learning steps (`6m` / `15m`); in `review`: `max(interval + 1, round(interval * 1.2))` days, lowers ease factor by `0.15` (floor `1.30`).
  - `3` = **Good** (Nhớ) — graduates from learning steps (`1m → 10m → 1d`), then `max(interval + 1, round(interval * easeFactor))` days.
  - `4` = **Easy** (Dễ) — graduates immediately (`4d`), or `max(good + 1, round(interval * easeFactor * 1.3))` days, increases ease factor by `0.15`.
- **Invariants**:
  - `easeFactor` is always finite and `>= 1.3` (default `2.5`).
  - `intervalDays` is always a finite non-negative integer (`>= 1` in `review`, capped at `3650`).
  - Every rating button MUST display its live projected next-review interval (`< 1 phút`, `10 phút`, `1 ngày`, `4 ngày`, `12 ngày`, `1.2 tháng`, `1.5 năm`).
  - **Undo (`Z` / `Ctrl+Z` / button)**: Server-persisted undo (`POST /api/study/undo` backed by SQLite transaction) using `review_logs` snapshot so reverting restores both card SRS state and daily review counter accurately even across page refreshes.
  - **Daily Limits**: Configurable global daily *new cards* limit (default `20`, range `1–500`) and *max reviews* limit (default `200`, range `1–2000`).
  - **Day-Boundary Rule**: Review cards (`intervalDays >= 1`) schedule at local midnight (`addLocalDaysStartMs`) to avoid `23:55` rollover & DST bugs.
  - **Queue Priority**: Due `learning`/`relearning` cards first, then overdue `review` cards (capped), then `new` cards (capped).
  - **Suspended / Leech Awareness**: Support suspending/unsuspending cards and show a leech warning badge when `lapses >= 8`.

---

## 4. Fullstack API & Excel Import/Export Rules

- **REST API Contract** (`src/app/api/**` — all using `export const runtime = 'nodejs';` when touching SQLite or Node buffers):
  - `GET /api/health` — app & SQLite health status.
  - `GET /api/bootstrap` — single parallel server snapshot for initial/refresh state (no request waterfalls).
  - `GET /api/decks`, `POST /api/decks`, `PATCH /api/decks/[id]`, `DELETE /api/decks/[id]`
  - `GET /api/decks/[id]/export` — formula-injection-safe `.xlsx` stream with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
  - `GET /api/cards` (`?deckId=&search=&state=&leech=&tag=`), `POST /api/cards`, `PATCH /api/cards/[id]`, `DELETE /api/cards/[id]`, `POST /api/cards/[id]/reset`
  - `GET /api/study/queue` (`?deckId=`), `POST /api/study/review`, `POST /api/study/undo`
  - `GET /api/stats`
  - `GET /api/settings`, `PATCH /api/settings`
  - `POST /api/import/preview` — `multipart/form-data` upload (`.xlsx`/`.xls`/`.csv`), parsed server-side via SheetJS.
  - `POST /api/import/commit` — server-side **re-validated** transactional import into SQLite (supports `skip`, `update` preserving SRS state, `keep`, and inline new deck creation).
  - `GET /api/backup`, `POST /api/backup/restore` — versioned JSON backup export/restore inside SQLite transaction.
  - `POST /api/reset-seed` — restore starter decks inside SQLite transaction.
- **Excel Guardrails**:
  - Supported extensions: `.xlsx`, `.xls`, `.csv` (case-insensitive).
  - Reject unsupported/empty/corrupt files with clear Vietnamese errors.
  - Enforce server-side caps: max `10 MB` file size, max `10,000` rows/sheet, max `100` cols/sheet, max `2,000` chars/cell (truncate with warning).
  - Never execute formulas/macros/HTML (`cellFormula: false, cellHTML: false, cellStyles: false, raw: false`). Decode `.csv` explicitly via `TextDecoder('utf-8')` stripping optional BOM.
  - Multi-sheet selector (defaulting to first non-empty sheet), leading blank row skip, duplicate header disambiguation, headerless toggle, smart EN/VI header auto-detection + interactive mapping override, required `term` & `meaningVi` check, 10-row live preview with counts (`valid`, `invalid`, `duplicate-existing`, `duplicate-in-file`).
  - Neutralize **formula injection** on all exported string cells starting with `=`, `+`, `-`, `@`, `\t`, `\r` (and leading whitespace before `=`, `+`, `-`, `@`) by prefixing `'`.
  - Sanitize sheet names (max 31 chars) and `Content-Disposition` download filenames.

---

## 5. Persistence & Security Rules

- **SQLite (`node:sqlite`)**:
  - Parameterized prepared statements (`?` placeholders) exclusively — **zero SQL string interpolation**.
  - Foreign keys enabled (`PRAGMA foreign_keys = ON;`), WAL mode (`PRAGMA journal_mode = WAL;`), `busy_timeout = 5000`.
  - Multi-step writes (deck deletion, review+log, undo, import commit, backup restore, seed reset) MUST run inside `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` transactions.
- **HTTP Security Headers** in `next.config.ts`:
  - `Content-Security-Policy` (dev-compatible or strict prod CSP without blocking Next.js runtime), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
- **Origin / CSRF & Payload Safety**:
  - Validate `Origin` / `Sec-Fetch-Site` on mutating API routes (`POST`/`PATCH`/`DELETE`) so cross-site web pages cannot mutate the local SQLite database.
  - Enforce request body size limits before parsing JSON or multipart uploads.
  - Never return raw stack traces, SQL errors, or filesystem paths in API responses.
- **Prototype Pollution & XSS**:
  - Use `Map` / `Set` for untrusted keys (sheet names, headers, normalized terms, deck IDs, day counts).
  - Reject `'__proto__'`, `'constructor'`, `'prototype'` in `JSON.parse` revivers and runtime validators.
  - Zero `dangerouslySetInnerHTML`, zero `innerHTML`, zero `eval`, zero `new Function`, zero `window.confirm`. Render all imported text and `{{cloze}}` highlights as safe React text nodes.
  - Use flat, escaped regexes (`escapeRegExp`) with length cap (`<= 120` chars) in `cloze.ts`.

---

## 6. UI/UX, Visual Design & Accessibility Rules

- **Aesthetic Direction — Editorial Scholarly Studio**:
  - Serious, calm, archival index-card aesthetic tailored for *Chuyên Anh* learners (not playful/toy-like).
  - **Light Theme (default)**: Canvas `#F8F6F1`, Surface `#FFFFFF`, Subtle `#F0ECE3`, Ink `#1A1D21`, Muted `#525B66`, Border `#E5E0D6`, Primary `#1E3A5F` (contrast text `#FFFFFF`), Again `#B91C1C`, Hard `#B45309`, Good `#15803D`, Easy `#1D4ED8`.
  - **Dark Theme**: Canvas `#0F1419`, Surface `#182028`, Subtle `#202B36`, Ink `#F1F5F9`, Muted `#94A3B8`, Border `#27323E`, Primary `#7FB3D5` (contrast text `#0F1419`), accessible lighter semantic tints for ratings.
  - Every normal text/background pair MUST meet **≥ 4.5:1 WCAG AA contrast** in both themes.
  - Persist theme preference cleanly in DB `settings` AND mirror to `localStorage` key `lexicon_theme` solely so initial paint matches without FOUC (with no inline `<script>` violating strict CSP if avoidable, or cookie-based SSR `class="dark"` on `<html>`!).
- **Typography**: `'Lora', Georgia, serif` (terms), `'Be Vietnam Pro', system-ui, sans-serif` (UI), `'Inter', 'Noto Sans', system-ui, sans-serif` (IPA glyphs), `'JetBrains Mono', ui-monospace, monospace` (shortcuts/stats).
- **Language & Icons**: Clear natural **Vietnamese** UI chrome; English vocabulary/definitions/examples & rating tags (`Again / Quên`, `Hard / Khó`, `Good / Nhớ`, `Easy / Dễ`). Use `lucide-react` exclusively — **zero emojis as structural UI icons**; `aria-hidden="true"` on decorative icons; `aria-label` on icon-only buttons.
- **Study Flow Shortcuts**: Active only during study view, never when focus is inside `<input>`, `<textarea>`, `<select>`, `[contenteditable]`, or with Ctrl/Meta/Alt (except Ctrl/Cmd+Z undo):
  - `Space` / `Enter`: Reveal answer (skip on buttons/links/summary)
  - `1` / `2` / `3` / `4`: Rate (after reveal)
  - `Z` / `Ctrl+Z` / `Cmd+Z`: Undo last rating
  - `A`: Pronounce term
  - `Esc`: Close open modal or exit study view
- **Motion & Responsiveness**: Respect `prefers-reduced-motion`; responsive from `375px` to `1440px` without horizontal overflow.

---

## 7. Code Quality & Verification Rules

- Required npm scripts in `package.json`:
  - `dev`, `build`, `start`, `test` (`vitest run`), `typecheck` (`tsc --noEmit`), `generate:sample` (`node scripts/generate-sample-xlsx.mjs`).
- Every core module (`srs.ts`, `excel.ts`, `cloze.ts`, `validation.ts`, `stats.ts`) AND `src/server/repository.ts` (using `:memory:` SQLite!) MUST have focused Vitest tests covering happy paths AND edge cases.
- Zero TypeScript errors, zero build errors, zero failing tests before advancing past any review gate.

---

## 8. Seven-Subagent Workflow & Ownership Rules

1. **`planner`** — Designs architecture, schema, API contracts, file tree, security controls, and test matrix in `docs/PLAN.md`. **Does NOT write `src/` application code.**
2. **`coder`** — Builds the complete fullstack Next.js app + SQLite backend + Route Handlers + UI + unit/integration tests + sample `.xlsx`, and executes targeted fix passes after `tester`, `reviewer-1`, `security-auditor`, and `reviewer-2`.
3. **`tester`** — Audits existing tests, adds missing edge-case, SQLite repository, API/validation, and end-to-end flow tests (strictly inside `tests/`), verifies `public/mau-tu-vung-chuyen-anh.xlsx`, runs `typecheck`, `test`, `build`, and writes `docs/TEST_REPORT.md`. **Does NOT edit `src/`.**
4. **`reviewer-1`** — Round 1 Code & Functional Review (Next.js App Router, RSC/Client boundaries, SQLite transactions, SRS math, Excel import/export, TypeScript hygiene, AGENTS.md compliance). Writes `docs/REVIEW_ROUND_1.md` (`P0`/`P1`/`P2`/`P3`). **Does NOT edit `src/`.**
5. **`security-auditor`** — Audits SQL injection, CSRF/Origin checks, XSS, formula injection, prototype pollution, multipart/JSON DoS caps, ReDoS, HTTP security headers/CSP, error leakage, and `npm audit` (including SheetJS advisories). Writes `docs/SECURITY_AUDIT.md` (`Critical`/`High`/`Medium`/`Low`). **Does NOT edit `src/`.**
6. **`reviewer-2`** — Round 2 Adversarial Audit: verifies all prior fixes AND hunts deeper defects (diacritics/IPA, keyboard conflicts, WCAG contrast, ARIA, focus, reduced motion, responsive 375px, DST/midnight rollover, Undo across refresh, unused code). Writes `docs/REVIEW_ROUND_2.md`. **Does NOT edit `src/`.**
7. **`changelog-writer`** — Writes truthful, Keep-a-Changelog formatted `CHANGELOG.md` in Vietnamese from actual repo state, verified command outputs, and review/test/security reports. **Does NOT edit `src/`.**

---

## 9. Definition of Done

- All rules in `AGENTS.md` satisfied.
- `docs/PLAN.md`, `docs/TEST_REPORT.md`, `docs/REVIEW_ROUND_1.md`, `docs/SECURITY_AUDIT.md`, `docs/REVIEW_ROUND_2.md`, and `CHANGELOG.md` exist and reflect actual repository state.
- Every `P0`/`P1` (and `Critical`/`High` security) issue resolved and verified.
- `npm run typecheck`, `npm test`, and `npm run build` exit `0`.
- `public/mau-tu-vung-chuyen-anh.xlsx` exists and parses cleanly via the importer.
- Live fullstack Next.js app verified end-to-end (SSR load, decks CRUD, study/rate/undo persisted in SQLite across reload, search/edit/add/delete cards, `.xlsx` import with preview & mapping, `.xlsx`/JSON export, dark mode toggle).
