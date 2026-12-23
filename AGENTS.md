---
description: "Project-specific engineering, domain, SRS, Excel import, UI/UX, testing, security, and 7-agent workflow rules for Lexicon — Chuyên Anh SRS web app."
---

# AGENTS.md — Lexicon (Chuyên Anh SRS) Project Rules

Workspace root: `AeroMech Lexicon`.
App identity: **Lexicon — Chuyên Anh SRS** (100% client-side, offline-first Anki-style spaced repetition flashcard web app for Vietnamese *Chuyên Anh* / C1–C2 / HSG / Olympic English learners, with `.xlsx`/`.xls`/`.csv` vocabulary import).

All 7 subagents (`planner`, `coder`, `tester`, `reviewer-1`, `security-auditor`, `reviewer-2`, `changelog-writer`) MUST read and follow these rules strictly.

---

## 1. Architecture & Tech Stack Constraints

- **Stack**: Vite + React 18+ (or 19) + TypeScript (`strict: true`) + Tailwind CSS + SheetJS (`xlsx`) + `lucide-react` + Vitest (with `jsdom` / React Testing Library for component tests where helpful).
- **100% Client-Side & Local-First**: No backend, no login, no external API keys required for core learning or `.xlsx` import/export. Optional browser Web Speech API (`speechSynthesis`) may be used for English pronunciation with graceful fallback when unsupported.
- **Minimal Dependencies**: Do not install heavy state managers, ORMs, chart libraries, or animation frameworks. Use React hooks/context + clean pure TypeScript modules (`src/core/`), Tailwind transitions, and crisp SVG visuals (e.g., review heatmap & mastery bar) when needed.
- **Separation of Concerns**:
  - `src/core/` — Pure, framework-free TypeScript domain logic (types, SM-2 SRS scheduler, `.xlsx`/`.csv` parser & column mapper, duplicate resolver, CSV/XLSX formula-injection sanitizer, cloze/quiz helpers, storage migrations, sample seed data). Zero DOM/React imports inside `src/core/srs.ts`, `src/core/excel.ts`, `src/core/cloze.ts`, `src/core/storage.ts`.
  - `src/components/` — Focused, cohesive UI components (one clear responsibility each).
  - `src/hooks/` — Stateful React hooks bridging `src/core/` storage/SRS to UI.
  - `src/styles/` or `src/index.css` — Semantic CSS custom properties (`:root` and `.dark` theme tokens).
  - `tests/` — Vitest unit tests covering all `src/core/` modules and edge cases.
  - `docs/` — `PLAN.md`, `TEST_REPORT.md`, `REVIEW_ROUND_1.md`, `SECURITY_AUDIT.md`, `REVIEW_ROUND_2.md`.
  - `CHANGELOG.md` — Canonical Markdown change log maintained solely by `changelog-writer`.
- **No `any`, No Suppression Comments**: Avoid `any`, `@ts-ignore`, and unguarded type assertions (`as unknown as X`). Validate untrusted inputs (imported spreadsheets, `localStorage`/JSON backups) with explicit runtime guards.

---

## 2. Chuyên Anh Vocabulary Domain Rules

A card must support rich *Chuyên Anh* study fields (only `term` and `meaningVi` are required on import; all others are optional and gracefully omitted from card UI when empty):

| Field | Key | Purpose |
|-------|-----|---------|
| Term / Phrase | `term` | Word, idiom, phrasal verb, or collocation (front) |
| Phonetic (IPA) | `ipa` | UK/US pronunciation, rendered with IPA-safe font fallback |
| Part of Speech | `pos` | `n.`, `v.`, `adj.`, `adv.`, `phr.v.`, `idiom`, `colloc.`, etc. |
| Vietnamese Meaning | `meaningVi` | Primary concise Vietnamese gloss (back) |
| English Definition | `definitionEn` | C1/C2 monolingual nuance definition |
| Example Sentence | `example` | Authentic sentence using the term; supports `{{cloze}}` or auto-masking |
| Collocations | `collocations` | Common word combinations (`;` or `\|` separated list or text) |
| Word Family | `wordFamily` | Derivatives (e.g., *ubiquity (n), ubiquitous (adj), ubiquitously (adv)*) |
| Synonyms / Antonyms | `synonyms`, `antonyms` | Nuance clusters for exam rewriting & MCQ traps |
| Notes / Exam Tip | `notes` | Register, usage trap, *HSG / Olympic / Chuyên Anh* note |
| Source / Tag | `tags` | Comma/semicolon separated tags (e.g., `Destination C2`, `Collocations`, `Unit 4`) |

- **Preserve Vietnamese Diacritics & Unicode**: Always normalize comparisons carefully (`NFC`), never strip Vietnamese diacritics in displayed content, and support UTF-8 BOM in CSV imports.
- **Cloze / Active Recall**: Study modes must support:
  1. **Standard Flip Card** (Term → Meaning & Chuyên Anh breakdown)
  2. **Reverse Card** (Vietnamese meaning / English definition → Recall term)
  3. **Cloze / Fill-in** (Mask the target term inside `example` sentence, fallback cleanly if `example` is absent)
- **Decks**: Cards belong to decks (e.g., *Destination C1&C2*, *Idioms & Phrasal Verbs*, or a deck created during `.xlsx` import). Include a small, high-quality built-in starter deck of authentic C1/C2 *Chuyên Anh* entries so first-time users can study immediately, AND provide a real downloadable sample Excel file (`public/mau-tu-vung-chuyen-anh.xlsx`) generated via a script or SheetJS.

---

## 3. Spaced Repetition (SRS) Engine Rules

- Implement a deterministic, Anki-inspired **SM-2** scheduler in `src/core/srs.ts` accepting an explicit `now: number` (timestamp ms) parameter so tests never depend on wall-clock time.
- **Card States**: `new`, `learning`, `review`, `relearning`.
- **Rating Actions**:
  - `1` = **Again** (Quên) — resets to learning/relearning step (`1m` / `10m`), increments `lapses` if previously in `review`, lowers ease factor by `0.20` (clamped at floor `1.30`).
  - `2` = **Hard** (Khó) — modest interval multiplier (`1.2x` in review, clamped `>= interval + 1` day when progressing), lowers ease factor by `0.15` (floor `1.30`).
  - `3` = **Good** (Nhớ) — graduates from learning steps (`1m → 10m → 1d`), then `interval * easeFactor`.
  - `4` = **Easy** (Dễ) — graduates immediately (`4d`), or `interval * easeFactor * 1.3`, increases ease factor by `0.15`.
- **Invariants**:
  - `easeFactor` is always finite and `>= 1.3` (default `2.5`).
  - `intervalDays` is always a finite non-negative integer for review cards (`>= 1` day), never `NaN` or `Infinity`.
  - Every rating button MUST display its live projected next-review interval (e.g., `< 1 phút`, `10 phút`, `1 ngày`, `4 ngày`, `12 ngày`, `1.2 tháng`).
  - **Undo (`Z` / Ctrl+Z / button)**: Maintain a review-history undo stack for the current session so accidental key presses revert both card scheduling state and daily review counter accurately.
  - **Daily Limits**: Configurable per-deck or global daily *new cards* limit (default `20`) and *max reviews* limit (default `200`).
  - **Fuzz/Determinism**: Keep core scheduling deterministic when `fuzz` is disabled (default for predictable testing).
  - **Queue Priority**: Due `learning`/`relearning` cards first, then overdue `review` cards, then `new` cards up to the daily new limit.
  - **Suspended / Leech Awareness**: Optionally mark cards as suspended/starred; warn cleanly if `lapses >= 8` (leech badge).

---

## 4. Excel (`.xlsx` / `.xls` / `.csv`) Import & Export Rules

- Use SheetJS (`xlsx`) for client-side parsing — zero server upload.
- **Supported Formats**: `.xlsx`, `.xls`, `.csv` (case-insensitive extension check).
- **Guardrails**:
  - Reject unsupported extensions and empty/corrupt workbooks with clear Vietnamese error messages (never crash or silently swallow errors).
  - Enforce reasonable client safety caps (e.g., max `10 MB` file size, max `10,000` rows per sheet) with an explicit actionable message if exceeded.
  - Never execute workbook formulas, macros, or HTML cells; read **display values** (`defval: ""`, `raw: false` or safe string conversion) and strip leading/trailing whitespace safely.
- **Multi-Sheet Support**: If a workbook has multiple sheets, render a sheet selector defaulting to the first non-empty sheet and re-run header detection & preview when switched.
- **Smart Auto-Detection + Interactive Mapping**:
  - Normalize headers (lowercase, trim, strip accents/punctuation for matching only) to auto-map English and Vietnamese column names (e.g., `word`/`term`/`từ`/`từ vựng`, `meaning`/`nghĩa`/`nghĩa tiếng việt`/`định nghĩa vi`, `ipa`/`phiên âm`/`pronunciation`, `pos`/`loại từ`/`part of speech`, `example`/`ví dụ`, `collocation`/`cụm từ`, `synonym`/`đồng nghĩa`, `antonym`/`trái nghĩa`, `word family`/`họ từ`, `note`/`ghi chú`, `tag`/`chủ đề`/`nguồn`).
  - Always let the user manually override every column dropdown in the UI, including a "Không dùng" (Skip) option.
  - Support toggling **"Hàng đầu tiên là tiêu đề"** (First row is header) when spreadsheets omit header rows.
  - Require `term` AND `meaningVi` to be mapped before enabling commit (display inline explanation if missing).
- **Preview & Validation Before Import**:
  - Show a live preview table (first 8–10 rows) with mapped field names, plus counts of: **Hợp lệ** (Valid), **Bỏ qua / Thiếu trường** (Invalid/empty term or meaning), and **Trùng lặp** (Duplicates matching existing deck or within file by normalized `term`).
- **Duplicate Strategy**: Let user choose `skip` (Bỏ qua trùng), `update` (Cập nhật nội dung, giữ nguyên lịch ôn SRS), or `keep` (Thêm mới cả hai).
- **Target Deck**: Import into an existing deck OR create a new named deck inline (defaulting to the file/sheet name).
- **Export Safety**:
  - Support exporting a deck to `.xlsx` AND full app backup/restore as versioned `.json`.
  - Neutralize spreadsheet **formula injection** on all exported string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (prefix with `'` unless strictly non-formula numeric display when appropriate) — verify with unit tests.

---

## 5. Persistence & State Integrity Rules

- Persist decks, cards, review logs, settings, and active theme in `localStorage` under versioned keys (e.g., `lexicon_state_v1`) with a `schemaVersion` field — OR IndexedDB if chosen, provided the storage adapter in `src/core/storage.ts` is synchronous-friendly/cleanly testable and handles quota/corruption safely.
- Every read from storage MUST wrap `JSON.parse` in `try/catch` and validate structure/types before hydrating. Corrupt data must fall back safely without blank-screening the app (and warn the user non-destructively).
- Wrap writes in `try/catch` to handle `QuotaExceededError` gracefully and surface a clear Vietnamese toast/banner rather than silently losing progress.
- Never wipe user study history during app upgrades or duplicate-update imports.

---

## 6. UI/UX, Visual Design & Accessibility Rules

- **Aesthetic Direction — Editorial Scholarly Studio**:
  - Inspired by crisp archival index cards + quiet focus apps (not playful/toy-like). Serious, refined, distraction-free for *Chuyên Anh* learners.
  - **Light Theme (default)**: Warm archival paper canvas (`#F8F6F1`), crisp white card surface (`#FFFFFF`), deep ink text (`#1A1D21`), muted slate secondary (`#525B66`), subtle warm border (`#E5E0D6`), deep Oxford/scholarly indigo-teal primary (`#1E3A5F`), emerald Good (`#15803D`), amber Hard (`#B45309`), crimson Again (`#B91C1C`), cobalt Easy (`#1D4ED8`).
  - **Dark Theme**: Calm slate night canvas (`#0F1419`), elevated card surface (`#182028`), soft parchment ink (`#F1F5F9`), muted text (`#94A3B8`), subtle border (`#27323E`), accessible lighter semantic tints for all ratings.
  - Every normal text/background pair MUST meet **≥ 4.5:1 contrast** in both Light and Dark themes.
- **Typography**:
  - Display/Term Serif: `'Lora', Georgia, serif` (supports full Vietnamese diacritics & refined academic feel).
  - UI Sans: `'Be Vietnam Pro', system-ui, -apple-system, sans-serif` (designed natively for crisp Vietnamese).
  - IPA / Shortcuts Mono: `'Inter', 'Noto Sans', system-ui, sans-serif` for IPA glyphs (zero missing glyph boxes) and `'JetBrains Mono', ui-monospace, monospace` for keyboard hints/stats.
  - Always include solid local system fallbacks so the app looks sharp offline.
- **Language**: UI chrome, labels, empty states, errors, tooltips, and guidance in clear, natural **Vietnamese**; English vocabulary terms, definitions, collocations, examples, and rating tags (`Again / Quên`, `Hard / Khó`, `Good / Nhớ`, `Easy / Dễ`) clearly styled.
- **Icons & Visuals**: Use `lucide-react` vector icons exclusively — **zero emojis as structural UI icons**. Decorative icons beside visible labels must carry `aria-hidden="true"`. Icon-only buttons must have descriptive `aria-label` attributes.
- **Study Flow Ergonomics**:
  - Keyboard shortcuts active **only** during study view and **never** when focus is inside `<input>`, `<textarea>`, `<select>`, or `[contenteditable]`:
    - `Space` / `Enter`: Flip card / Reveal answer (only `Space` when focused on non-button body to avoid double-triggering buttons)
    - `1` / `2` / `3` / `4`: Rate Again / Hard / Good / Easy (only after answer revealed)
    - `Z`: Undo last rating
    - `A`: Pronounce term (Web Speech API)
    - `Esc`: Return from modal / study overlay
  - Respect `prefers-reduced-motion` for all card flips and transitions.
  - Responsive across `375px` mobile, `768px` tablet, `1024px` laptop, and `1440px` desktop — no horizontal page overflow.
  - **Zero `dangerouslySetInnerHTML`**, zero `eval`, zero `innerHTML`. Render all Excel-imported text as safe React text nodes (with structured parsing for `{{cloze}}` highlights).

---

## 7. Code Quality & Verification Rules

- Required npm scripts in `package.json`:
  - `dev`, `build`, `preview`, `test` (`vitest run`), `typecheck` (`tsc --noEmit`).
- Every core module (`srs.ts`, `excel.ts`, `cloze.ts`, `storage.ts`, `stats.ts`) MUST have focused Vitest unit tests covering happy paths AND edge cases (Vietnamese diacritics, empty/merged rows, duplicate modes, formula injection neutralization, SM-2 interval math & ease floor, undo state rollback, corrupt storage recovery, midnight/day-boundary rollover).
- Zero TypeScript errors, zero build errors, zero failing tests before advancing past any review gate.

---

## 8. Seven-Subagent Workflow & Ownership Rules

The Project Owner orchestrates 7 specialized subagents in sequence (with targeted `coder` fix passes between gates):

1. **`planner`** — Reads `AGENTS.md`, designs architecture, file tree, data schema, UX screens, edge cases, and task-by-task plan in `docs/PLAN.md`. **Does NOT write `src/` application code.**
2. **`coder`** — Reads `AGENTS.md` and `docs/PLAN.md`, scaffolds and builds the complete web app + core unit tests + sample `.xlsx`, runs `typecheck`, `test`, and `build`. Also executes targeted fix passes after `tester`, `reviewer-1`, `security-auditor`, and `reviewer-2`.
3. **`tester`** — Dedicated QA & Automated Test Engineer. Audits existing tests, adds missing edge-case, integration, and component/UI tests (strictly inside `tests/`), verifies `public/mau-tu-vung-chuyen-anh.xlsx` parses cleanly, runs `npm run typecheck`, `npm test`, and `npm run build`, and writes `docs/TEST_REPORT.md` detailing coverage, pass/fail results, and any functional defects (`T-01`, ...). **Does NOT edit `src/` application code.**
4. **`reviewer-1`** — Round 1 Code & Functional Review. Audits correctness, SRS math, `.xlsx` import/export edge cases, TypeScript hygiene, architecture, and rules compliance. Runs `typecheck`, `test`, and `build`. Writes severity-tagged findings (`P0`/`P1`/`P2`/`P3`) to `docs/REVIEW_ROUND_1.md`. **Does NOT edit `src/` files.**
5. **`security-auditor`** — Dedicated Application Security Auditor. Audits XSS vectors, spreadsheet formula injection, prototype pollution in JSON/XLSX parsing, ReDoS/DoS caps (file size, rows, cell length, regex escaping), unsafe DOM/URL handling, `localStorage` tampering/corruption safety, CSP/security header posture, and dependency vulnerabilities (`npm audit`). Writes severity-tagged findings (`S-01`, ...; `Critical`/`High`/`Medium`/`Low`) to `docs/SECURITY_AUDIT.md`. **Does NOT edit `src/` files.**
6. **`reviewer-2`** — Round 2 Adversarial Audit (fresh perspective). Verifies every fix from `tester`, `reviewer-1`, and `security-auditor`, AND hunts deeper defects: Vietnamese diacritics & IPA edge cases, keyboard shortcut conflicts, accessibility (contrast, ARIA, focus, reduced motion), responsive layout, storage quota/corruption, daily limit & day-boundary bugs, unused code/bloat. Runs `typecheck`, `test`, and `build`. Writes `docs/REVIEW_ROUND_2.md`. **Does NOT edit `src/` files.**
7. **`changelog-writer`** — Reads `AGENTS.md`, `docs/PLAN.md`, `docs/TEST_REPORT.md`, `docs/REVIEW_ROUND_1.md`, `docs/SECURITY_AUDIT.md`, `docs/REVIEW_ROUND_2.md`, and inspects the actual repository state/diff. Writes an accurate, human-readable `CHANGELOG.md` following Keep a Changelog format (Vietnamese summary with exact file paths, features, test/security/review fixes, and verified commands/results). **Does NOT edit `src/` files or fabricate test outputs.**

---

## 9. Definition of Done

The project is complete only when:
- All project rules in `AGENTS.md` are satisfied.
- `docs/PLAN.md`, `docs/TEST_REPORT.md`, `docs/REVIEW_ROUND_1.md`, `docs/SECURITY_AUDIT.md`, `docs/REVIEW_ROUND_2.md`, and `CHANGELOG.md` exist and reflect actual repository state.
- Every `P0`/`P1` (and `Critical`/`High` security) issue across testing, security audit, and both review rounds is resolved and verified.
- `npm run typecheck`, `npm test`, and `npm run build` all pass with exit code `0`.
- A real downloadable sample file `public/mau-tu-vung-chuyen-anh.xlsx` exists and can be parsed cleanly by the importer.
- Core flows (browse decks, flip/study/rate/undo, search/edit/add/delete cards, import `.xlsx` with preview & column mapping, export `.xlsx`/JSON, toggle dark mode) are verified end-to-end.
