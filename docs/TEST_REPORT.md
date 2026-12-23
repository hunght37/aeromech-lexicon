# Test Report — AeroMech Lexicon

> Authored by `tester` (QA & Automated Test Engineer). Strictly zero modifications made to `src/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `CHANGELOG.md`, or `data/lexicon.db*`.

---

## 1. Executive Summary

- **Existing baseline tests**: 8 files, 38 tests (all passing).
- **New test files added**: 2 files, 38 new tests (`tests/edge-cases.test.ts` with 32 tests, `tests/api-integration.test.ts` with 6 end-to-end Route Handler integration tests).
- **Latest suite total**: **10 test files, 76 tests — 73 passed, 3 failed** (`TEST_EXIT=1`). The 3 failing tests are intentional spec-compliance assertions that expose real defects in `src/` (`T-01`, `T-02`, `T-03`) for `coder` to fix.
- **Typecheck (`npm run typecheck`)**: **PASS** (`TSC_EXIT=0`, 0 errors).
- **Production build (`npm run build`)**: **PASS** (`BUILD_EXIT=0`, Next.js `16.5.3` Turbopack, 20 dynamic routes compiled cleanly).
- **Sample workbook smoke check**: `public/mau-tu-vung-co-khi-hang-khong.xlsx` exists (`39,652` bytes; old `mau-tu-vung-chuyen-anh.xlsx` removed), parses cleanly into **2 sheets** (`Cơ khí & Khí động học` = 15 rows, `Propulsion & Structures` = 10 rows, **25 valid entries total**, 0 invalid), auto-maps all 12/12 fields including `formula`, and every formula passes `isRenderableFormula()`.
- **DB isolation**: `data/lexicon.db*` timestamps remained unchanged (`12/24/2026 4:21:23 AM`). All new SQLite/API tests run against `:memory:` or temp files under `os.tmpdir()` and clean up in `afterEach`.
- **UI component test note**: `package.json` ships `vitest` (`environment: 'node'`) without `jsdom` or `@testing-library/react`, so React component / keyboard-shortcut DOM tests could not be added without modifying `package.json`. Covered via core unit tests, SQLite repository tests, and full API Route Handler integration tests instead.

---

## 2. Tests Added

| File | Tests | Scenarios Covered |
|------|-------|-------------------|
| `tests/edge-cases.test.ts` | 32 | **Cloze (`CLZ-E01..E06`)**: `(L/D)`, `C_L`, `Re > 4000`, `C++`, `a.k.a.`, `[sb]`, clean identifier boundaries (`coeff_C_L`), Greek symbols (`η`, `ρ`, `μ`), symmetric Vietnamese NFC/NFD & diacritic contrast (`lực` vs `lục`), exact `120` vs `121` char boundary, missing/whitespace example, explicit `{{cloze}}` with math/punctuation/multiple blanks/empty fallback, explicit `{{cloze}}` with LaTeX braces (`\frac{1}{2}` — exposes **`T-02`**).<br>**Math (`MTH-E01..E06`)**: adjacent `$a$$b$` / `$$a$$$$b$$`, escaped `\$`, escaped backslash `\\$x$` (exposes **`T-03`**), multi-line display `$$...$$`, unclosed `$` / `$$`, currency prose `$100 and $200` & `$5.50 to $9.99` alongside real math, `> 500` char LaTeX rejection, inert `\href`/`\url` tokenizer check.<br>**SRS (`SRS-E01..E06`)**: full `new → learning → review → relearning → review` transitions incl. final-step Hard (`15m`), ease floor `1.30` after 15 lapses, leech threshold `7` (`false`) vs `8` (`true`), `intervalDays` max `3650` clamp, local midnight rollover across `23:55` / year boundary / leap day / DST-safe jump, global daily limits across 2 decks, suspended exclusion, pending vs `includeFutureLearning`, corrupted non-finite SRS clamping, overdue/hour interval formatting.<br>**Excel (`XLS-E01..E06`)**: multi-sheet picking first non-empty sheet, numeric/boolean/Date cells, `.xls` (BIFF8) parsing, empty/corrupt/unsupported/whitespace-CSV/empty-workbook/`> 10 MB` rejection, formula-injection neutralization across `=`, `+`, `-`, `@`, `\t`, `\r` and leading-whitespace variants (`  =1+1`, `  +1+1`, `  -2+3`, `  @SUM(A1)`) + export round-trip, `skip`/`update`/`keep` preserving SRS & blank incoming optional fields + duplicate-in-file handling, prototype-named sheet/terms (`constructor`, `__proto__`), case/diacritic duplicate headers, `> 2,000` char truncation warning, disk smoke check on `public/mau-tu-vung-co-khi-hang-khong.xlsx` including `isRenderableFormula()` for all 25 entries.<br>**Repository (`REP-E01..E05`)**: persisted undo surviving DB close/reopen + multiple sequential undos at same timestamp across 2 decks, `app_meta` seeded guard after deleting all decks & reopening DB, `restoreFullState` rollback on SQLite `CHECK` failure (`ease_factor < 1.3`), formula search / case-insensitive tag filter / leech filter / import rollback on missing sheet, missing deck, or width mismatch, legacy `word_family` DB migration without `formula` column (exposes **`T-01`**).<br>**Stats (`STA-E01..E03`)**: leap-year streak, gap & two-day-old reset, `learning`/`relearning` ignored by daily caps & remaining floor at `0`, 12-week Monday–Sunday heatmap alignment with Sunday future count `= 0` and levels `0–4`, `computeDeckStats` scoping & suspended exclusion. |
| `tests/api-integration.test.ts` | 6 | Direct invocation of Next.js Route Handlers against isolated temp SQLite files (`globalThis.__lexiconRepository` swapped & cleaned up per test):<br>- `API-I01`: `GET /api/health`, `GET /api/bootstrap`, `/api/decks` CRUD + cascade, CSRF `403`, oversized JSON `413`, prototype-pollution JSON `400`, `404` checks.<br>- `API-I02`: `/api/cards` CRUD, query filters (`deckId`, `state`, `search` on formula, `tag`), invalid filter `400`, suspend PATCH, `/api/cards/[id]/reset`, `GET /api/decks/[id]/export` headers (`Content-Type`, `Content-Disposition`, `nosniff`, `no-store`) & formula-injection neutralization.<br>- `API-I03`: `GET /api/study/queue`, `POST /api/study/review` (`400` on rating `5`), `GET /api/stats`, **close & reopen DB file**, `POST /api/study/undo` with empty body + second undo `404`.<br>- `API-I04`: `GET/PATCH /api/settings`, invalid limit `400`, `Set-Cookie: lexicon_theme=dark`.<br>- `API-I05`: `POST /api/import/preview` & `POST /api/import/commit` with real `public/mau-tu-vung-co-khi-hang-khong.xlsx` (Sheet 2), new-deck commit, `update` preserving SRS, invalid multipart `400`, invalid strategy `400`, CSRF `403`, rollback on invalid mapping with `newDeckName`, UTF-8 BOM CSV preview.<br>- `API-I06`: `GET /api/backup` (`aeromech-lexicon-backup-` filename, `nosniff`), `POST /api/backup/restore` (invalid version `400` preserves DB, valid restore round-trips), `POST /api/reset-seed` (CSRF `403`, happy path resets to 2 decks / 16 cards). |

---

## 3. Verification Command Results

Executed in Windows PowerShell 5.1 using `;`:

1. **Initial run (`npm test; npm run typecheck; npm run build`)**:
   - `npm test` → `TEST_EXIT=1` — `Test Files 1 failed | 9 passed (10)`, `Tests 3 failed | 73 passed (76)` (plus 1 teardown `EBUSY` caused by leaked handle in `REP-E05` before `afterEach` cleanup update).
   - `npm run typecheck` → `TSC_EXIT=0` (0 TypeScript errors).
   - `npm run build` → `BUILD_EXIT=0` — Next.js `16.5.3` (Turbopack), compiled in `656ms`, TypeScript finished in `1601ms`, all 20 routes built as Dynamic (`ƒ`).
2. **Final run after polishing `MTH-E03` assertion & `EBUSY` teardown note in `tests/edge-cases.test.ts` (`npm test; npm run typecheck`)**:
   - `tests/math.test.ts`: 5 passed
   - `tests/cloze.test.ts`: 5 passed
   - `tests/stats.test.ts`: 3 passed
   - `tests/srs.test.ts`: 6 passed
   - `tests/http.test.ts`: 2 passed
   - `tests/validation.test.ts`: 4 passed
   - `tests/repository.test.ts`: 5 passed
   - `tests/excel.test.ts`: 8 passed
   - `tests/api-integration.test.ts`: 6 passed
   - `tests/edge-cases.test.ts`: 29 passed, **3 failed** (`CLZ-E06 [BUG T-02]`, `MTH-E03 [BUG T-03]`, `REP-E05 [BUG T-01]`)
   - **Summary**: `Test Files 1 failed | 9 passed (10)`, `Tests 3 failed | 73 passed (76)`, `Duration 1.03s`, `TEST_EXIT=1`
   - `npm run typecheck`: `TSC_EXIT=0`

---

## 4. Defects & Observations Uncovered

### `T-01` (`P1` — High): Missing legacy SQLite migration (`word_family` → `formula`) + DB handle leak on init error
- **Locations**:
  - `src/server/db.ts:113-128` (`openLexiconDatabase` omits `migrateLegacySchema(db)` specified in `docs/PLAN.md` §4.D)
  - `src/server/repository.ts:259` (`db.prepare` throws before returning `{ close() }`, leaking open `DatabaseSync` handle → `EBUSY` on Windows)
- **Failing test**: `tests/edge-cases.test.ts` → `REP-E05 [BUG T-01]`
- **Reproduction**: Open an existing SQLite DB file whose `cards` table has legacy `word_family` and no `formula` column (with `app_meta.seeded = '1'`). Calling `createLexiconRepository(dbPath)` throws `Error: table cards has no column named formula`. On Windows, the leaked file descriptor prevents unlinking the DB file (`EBUSY`).
- **Recommended fix**:
  1. In `src/server/db.ts` right after `db.exec(SCHEMA_SQL);`, inspect `PRAGMA table_info(cards)`. If `formula` column is absent, execute `ALTER TABLE cards ADD COLUMN formula TEXT NOT NULL DEFAULT '';`.
  2. In `src/server/repository.ts`, wrap `db.prepare(...)` initialization inside `try { ... } catch (err) { db.close(); throw err; }` so failed startup never leaks handles.

### `T-02` (`P2` — Medium): Explicit `{{cloze}}` fails to parse LaTeX expressions containing `{...}`
- **Location**: `src/core/cloze.ts:14` (`const EXPLICIT_CLOZE_PATTERN = /\{\{([^{}]+)\}\}/g;`)
- **Failing test**: `tests/edge-cases.test.ts` → `CLZ-E06 [BUG T-02]`
- **Reproduction**: `parseClozeSegments('Lift equation is {{$L = \\frac{1}{2}\\rho v^2 S C_L$}} at cruise.', 'lift')` returns `mode: 'auto'` (matching only `'Lift'`) instead of `mode: 'explicit'` with blank `$L = \frac{1}{2}\rho v^2 S C_L$`, because `[^{}]+` forbids single braces inside `\frac{1}{2}`.
- **Recommended fix**: Replace regex matching with a simple linear `indexOf('{{')` / `indexOf('}}')` scanner (zero ReDoS risk, handles arbitrary nested single `{...}` inside `{{...}}`). Pair with `T-04` if math inside cloze examples should render via KaTeX.

### `T-03` (`P2` — Medium): `tokenizeMathText` misparses `\\$x$` (escaped backslash before inline math)
- **Location**: `src/core/math.ts:77-81`
- **Failing test**: `tests/edge-cases.test.ts` → `MTH-E03 [BUG T-03]`
- **Reproduction**: `tokenizeMathText('\\\\$x$')` returns `[{ type: 'text', content: '\\$x$' }]` (length `1`). At `i = 0`, `input[1]` is `'\\'`, so it appends one literal `'\\'`, advances `i` by `1`, and then mistakenly treats `input[1..2]` (`'\\$'`) as an escaped dollar instead of recognizing that the first backslash escaped the second.
- **Recommended fix**: Before checking `ch === '\\' && input[i + 1] === '$'`, check `if (ch === '\\' && input[i + 1] === '\\')` and consume both characters (`i += 2`), appending `'\\\\'` (or `'\\'` if unescaping prose backslashes) so a following `$x$` still opens inline math.

### `T-04` (`P2` — Medium, UI defect verified by static inspection): `ClozeText.tsx` does not render inline KaTeX present in seed/sample `example` sentences
- **Locations**:
  - `src/components/ClozeText.tsx:21-28` (renders `{segment.text}` as plain text)
  - `src/core/seed.ts:64`: `'Compressibility effects become significant once the flight {{Mach number}} exceeds roughly $0.3$.'`
  - `scripts/generate-sample-xlsx.mjs:276`: `'Vacuum-optimized bells widen $A_e$ to raise net force in the {{rocket thrust equation}}.'`
  - `scripts/generate-sample-xlsx.mjs:360`: `'Isotropic metals typically exhibit a {{Poisson\'s ratio}} near $0.30$ to $0.33$.'`
- **Impact**: Study cards display raw `$0.3$`, `$A_e$`, `$0.30$`, and `$0.33$` verbatim instead of rendered KaTeX.
- **Recommended fix**: Render non-blank segments (and revealed blank segments) in `ClozeText.tsx` via `<MathText text={segment.text} />` (note: keep blank placeholder masked while unrevealed).

### `T-05` (`P3` — Low, defensive hardening): Unchecked property lookup on `workbook.Sheets[sheetName]`
- **Location**: `src/core/excel.ts:142` (`const ws = workbook.Sheets[sheetName];`)
- **Impact**: Low in SheetJS `0.20.3` for valid files, though checking `Object.hasOwn(workbook.Sheets, sheetName)` guards against prototype property lookup (`constructor`, `toString`, etc.) if a malformed workbook ever lists prototype keys in `SheetNames`.

### `T-06` (`P3` — Low, minor validation inconsistencies)
- `src/core/validation.ts:682` (`validateAppState` strict mode): allows `state === 'review'` with `intervalDays === 0` (violating `AGENTS.md` §3 invariant `>= 1` when in `review`), and silently clamps `intervalDays > 3650` instead of rejecting.
- `src/core/validation.ts:143` (`validateDeckCreate`): non-string `description` is silently coerced to `''`, whereas `validateDeckUpdate` rejects non-string `description` with `400`.
- `src/core/validation.ts:798` (`validateAppState`): rejects backups containing `settings: {}` in strict mode because `validateSettingsPatch({})` returns an error.
