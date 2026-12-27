# Round 2 Adversarial Review (`reviewer-2`) — AeroMech Lexicon

- **Date**: 2026-12-23
- **Role**: Round 2 Adversarial Reviewer (QA, Security, Accessibility & UX Polish)
- **Scope**: Full independent re-verification of `TEST_REPORT.md` (`T-01..T-06`), `REVIEW_ROUND_1.md` (`R1-01..R1-15`), and `SECURITY_AUDIT.md` (`S-01..S-10`), plus fresh adversarial audit across Excel/ZIP/Vietnamese/IPA/KaTeX, SRS/time/Undo/reload, security regressions, WCAG AA contrast, keyboard shortcuts, `375px` responsive layout, unused code, and `public/mau-tu-vung-co-khi-hang-khong.xlsx`.
- **Overall Verdict**: **`CHANGES_REQUESTED`** *(0 P0 · 0 P1 · 5 P2 · 4 P3 — all prior P1/High blockers are verified fixed; 5 small, surgical P2 findings remain covering ZIP-bounds hardening, WCAG contrast failures `< 3.0:1`, and `375px` overflow.)*

> Zero modifications were made to `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/TEST_REPORT.md`, `docs/REVIEW_ROUND_1.md`, `docs/SECURITY_AUDIT.md`, or `CHANGELOG.md`.

---

## 1. Verification Commands & Baseline Scans

Executed in Windows PowerShell 5.1 (using `;`):

| Check | Result | Evidence |
|-------|--------|----------|
| `npm run typecheck` | **PASS (`TYPECHECK_EXIT=0`)** | 0 TypeScript errors (`strict: true`). |
| `npm test` | **PASS (`TEST_EXIT=0`)** | **11 test files, 84 tests — 84 passed, 0 failed** (`1.02s`). Includes new `tests/fixes-regression.test.ts` (8 tests) and all previously failing `edge-cases.test.ts` specs (32/32 green). |
| `npm run build` | **PASS (`BUILD_EXIT=0`)** | Next.js `16.5.3` (Turbopack) compiled in `612ms`, TS finished in `1243ms`, all 20 routes built as Dynamic (`ƒ`). |
| Forbidden-pattern scan (`src/`) | **PASS (0 hits)** | Zero occurrences of `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `renderToString`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `document.cookie`, `target="_blank"`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.*`, `wordFamily`, `word_family`, or `mau-tu-vung-chuyen-anh`. |
| Structural emoji scan (`src/`) | **PASS (0 hits)** | Zero emojis found across all `src/` files; only `lucide-react` icons used (`aria-hidden="true"` on decorative icons, `aria-label` on icon-only buttons). |
| Sample workbook check | **PASS** | `public/mau-tu-vung-co-khi-hang-khong.xlsx` (`39,652` bytes, modified `12/24/2026 4:20:47 AM`; legacy file absent). Parses into 2 sheets (`Cơ khí & Khí động học`: 15 rows, `Propulsion & Structures`: 10 rows = **25 valid entries**, 12 cols each). **0 KaTeX strict errors**, all cells NFC-normalized. *(Minor note: `data/lexicon.db*` untouched from `4:21:23 AM`.)* |

---

## 2. Lens A — Prior Findings Verification Matrix

### A1. `docs/TEST_REPORT.md` (`T-01..T-06`)

| ID | Severity | Status | Code / Test Evidence |
|----|----------|--------|----------------------|
| `T-01` | P1 | **VERIFIED FIXED** | `src/server/db.ts:113-119` adds `migrateLegacySchema(db)` inspecting `PRAGMA table_info(cards)` and executing `ALTER TABLE cards ADD COLUMN formula TEXT NOT NULL DEFAULT '';`. Both `openLexiconDatabase` (`db.ts:127-205`) and `createLexiconRepository` (`repository.ts:248-1112`) close `db` in `catch` on init failure (zero Windows `EBUSY` handle leak). `edge-cases.test.ts` `REP-E05` passes. |
| `T-02` | P2 | **VERIFIED FIXED** | `src/core/cloze.ts:74-114` replaces regex with a linear `indexOf('{{')` scanner tracking `braceDepth`, supporting single `{...}` inside LaTeX (`\frac{1}{2}`). `CLZ-E06` passes. *(See `R2-06` for unmatched earlier `{{` edge case.)* |
| `T-03` | P2 | **VERIFIED FIXED** | `src/core/math.ts:84-89` handles even backslash pairs (`\\`) before checking `\$`, so `\\$x$` opens inline math properly. `MTH-E03` passes. *(See `R2-09` for double-backslash output quirk.)* |
| `T-04` | P2 | **VERIFIED FIXED** | `src/components/ClozeText.tsx:1,20,28` renders non-blank segments and revealed blank segments via `<MathText text={segment.text} />`, leaving unrevealed blanks masked. |
| `T-05` | P3 | **VERIFIED FIXED** | `src/core/excel.ts:249` guards sheet lookup with `Object.hasOwn(workbook.Sheets, sheetName)`. *(Minor symmetry note in `R2-09` regarding `FORBIDDEN_KEYS`.)* |
| `T-06` | P3 | **VERIFIED FIXED** | `src/core/validation.ts:163-166` rejects non-string `description` in `validateDeckCreate`; lines `501-505` & `665-670` reject `state === 'review' && iv < 1` and `iv > MAX_INTERVAL_DAYS` in strict mode; lines `831-838` accept `settings: {}` falling back to `DEFAULT_SETTINGS`. Covered by `tests/fixes-regression.test.ts`. |

### A2. `docs/REVIEW_ROUND_1.md` (`R1-01..R1-15`)

| ID | Severity | Status | Code / Test Evidence |
|----|----------|--------|----------------------|
| `R1-01` | P1 | **VERIFIED FIXED** | Same as `T-01`: `src/server/db.ts:113-119,136` + passing `REP-E05`. |
| `R1-02` | P1 | **VERIFIED FIXED** | `src/components/StudySession.tsx:281` guards shortcut `A` with `if (effectiveMode !== 'standard' && !revealed) return;`, matching speaker button condition at line `450` (`effectiveMode === 'standard' || revealed`). |
| `R1-03` | P2 | **VERIFIED FIXED** | Same as `T-04`: `src/components/ClozeText.tsx:20,28` delegates non-blank and revealed blank text to `<MathText />`. |
| `R1-04` | P2 | **VERIFIED FIXED** | `src/components/StudySession.tsx:507-522` puts Cloze `meaningVi` hint behind an `aria-expanded` toggle (`Hiện gợi ý nghĩa` / `Ẩn gợi ý nghĩa`, defaulting to `false`); lines `545-555` display both `meaningVi` and `definitionEn` (`<MathText />`) after reveal in `cloze` mode. |
| `R1-05` | P2 | **VERIFIED FIXED** | `src/app/api/backup/restore/route.ts:29` calls `setThemeCookie(response, validated.value.state.settings.theme, request)`. Verified in `tests/fixes-regression.test.ts`. |
| `R1-06` | P2 | **VERIFIED FIXED** | `src/core/excel.ts:404-419` maps `Definition (EN)` / `Meaning (EN)` to `definitionEn` and excludes `en/eng/english` from `meaningVi` via negative lookahead. Verified in `tests/fixes-regression.test.ts`. |
| `R1-07` | P2 | **VERIFIED FIXED** | `src/hooks/useLexiconApi.ts:113-140` tracks `resolvedTheme` synced with `matchMedia('(prefers-color-scheme: dark)')` (`light` on SSR initial render to prevent hydration mismatch, then updates cleanly inside `useEffect`). `LexiconApp.tsx:58-59,80` and `AppHeader.tsx:45` toggle/render icon using `resolvedTheme`. |
| `R1-08` | P2 | **VERIFIED FIXED** | `src/components/CardBrowser.tsx:85-134` uses both `AbortController` and monotonic `reqIdRef` sequence counter to abort/ignore stale filter responses and clean up on unmount. |
| `R1-09` | P2 | **VERIFIED FIXED** | `src/server/repository.ts:392-425,769-825` filter undoable logs by `c.last_reviewed_at = rl.reviewed_at` AND latest-log subquery, and validate `options.logId` against latest log for `card_id`. `resetCardProgress` sets `last_reviewed_at = NULL`, invalidating Undo while preserving `review_logs` for stats/heatmap. Verified in `tests/fixes-regression.test.ts`. *(See `R2-06` for NTP clock-backward edge case.)* |
| `R1-10` | P2 | **VERIFIED FIXED** | `src/components/MathText.tsx:48-51` omits `aria-label` from the generic `<span>` wrapper so KaTeX `.katex-mathml` provides accessible math semantics cleanly. |
| `R1-11` | P2 | **VERIFIED FIXED** | `src/app/globals.css:73,75` updated light-mode `--rating-hard` to `#92400e` (`6.01:1` on `#f0ece3`, `6.84:1` on `#fffbeb`) and `--rating-good` to `#166534` (`6.05:1` on `#f0ece3`, `6.81:1` on `#f0fdf4`). |
| `R1-12` | P3 | **PARTIALLY FIXED** | `src/core/excel.ts:207,217,255-285` passes `sheetRows: MAX_ROWS_PER_SHEET + 1` and inspects `!fullref`/`!ref` before `sheet_to_json`. **Remaining**: header row still counts against `MAX_ROWS_PER_SHEET` (verified: 10,000 data rows + 1 header = `!ref: A1:B10001` → rejected). Tracked in `R2-06`. |
| `R1-13` | P3 | **VERIFIED FIXED** | `src/core/excel.ts:466` adds `/\bmath\b/` alias for `formula`; `src/server/repository.ts:563-564` includes `card.ipa` and `card.pos` in `listCards` search haystack. Verified in `tests/fixes-regression.test.ts`. |
| `R1-14` | P3 | **DEFERRED (ACCEPTED)** | Unchanged low-priority polish: `src/core/seed.ts:232` (`entropy` `meaningVi` begins with `'entropy'`), `CardBrowser.tsx:300` (`Công thức` badge has no snippet/tooltip), `ImportWizard.tsx:562` (preview table omits `formula` column). |
| `R1-15` | P3 | **PARTIALLY FIXED** | Fixed: `SettingsModal.tsx:26,113` uses `MAX_BACKUP_BYTES`; `repository.ts:441-449` avoids double `listAllRawCards()` in `getBootstrap`; `import/commit/route.ts:57-59` returns `400` for `deckId: '__new__'` + empty `newDeckName`; `CardBrowser.tsx:88-91` memoizes `deckNamesById`; regression tests added. Remaining low-priority items: `docs/PLAN.md` §4B still references old symbol names (`parseMathSegments`, `extractFormulaExpression`, `MAX_LATEX_LENGTH`), `planImportCommit` updates only the last duplicate card in DB, `FormulaBlock` does not delegate mixed `$a$ + $b$` strings to `MathText`. |

### A3. `docs/SECURITY_AUDIT.md` (`S-01..S-10`)

| ID | Severity | Status | Code / Test Evidence |
|----|----------|--------|----------------------|
| `S-01` | Medium | **PARTIALLY FIXED** | `src/core/excel.ts:25-27,69-139,207-285` adds `MAX_SHEETS_PER_WORKBOOK = 50`, `MAX_ZIP_ENTRIES = 1000`, `MAX_XLSX_UNCOMPRESSED_BYTES = 100 MB`, `sheetRows: MAX_ROWS_PER_SHEET + 1`, and `!fullref`/`!ref` pre-check (verified SheetJS `0.20.3` populates `!fullref: A1:A50000` on tall sheets). **Residual gaps**: see **`R2-01`** (Central Directory bounds, Local File Header `_usz` inflate-before-check, and Data Descriptor `flags & 8` warning downgrade in SheetJS). |
| `S-02` | Medium | **VERIFIED FIXED** | `src/core/validation.ts:58-92` implements iterative `hasDangerousObjectKey()` with explicit stack, `WeakSet` cycle guard, `MAX_OBJECT_DEPTH = 32`, and `Object.getOwnPropertyDescriptor` (getter-safe). Depth-6000 payload returns clean HTTP `400` in `tests/fixes-regression.test.ts`. |
| `S-03` | Medium | **DEFERRED (ACCEPTED)** | `next.config.ts:5-19` keeps `'unsafe-inline'` in production `script-src` (Next.js 16 hydration trade-off) and omits `COOP`/`CORP`. Acceptable for local single-user zero-config use; address with `proxy.ts` nonces before public hosting. |
| `S-04` | Low | **DEFERRED (ACCEPTED)** | Dev-only `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` advisories (`package.json` unchanged; `npm audit --omit=dev` was 0 vulns in Security Audit). |
| `S-05` | Low | **PARTIALLY FIXED** | `src/core/math.ts:7,10-15` sets `MAX_KATEX_EXPAND = 100` and blocks `\def`/`\gdef`/`\edef`/`\xdef`/`\newcommand`/`\renewcommand`/`\providecommand`/`\futurelet`/`\let` (also verified `\long\def`, `\outer\def`, `\expandafter\def` blocked; `\href`/`\url`/`\htmlClass`/`\htmlData`/`\includegraphics` remain neutralized via `trust: false` — verified exact HTML contains zero `<a>`/`<img>`/`href=`/`src=`). **Residual**: non-macro matrix/array/underbrace payloads `< 500` chars expand `150×–415×` (`36–83 KB` HTML, `2–4 ms`), which is low-impact per formula. |
| `S-06` | Low | **PARTIALLY FIXED** | `src/core/excel.ts:249` uses `Object.hasOwn(workbook.Sheets, sheetName)` (blocks inherited prototype keys). Adding `FORBIDDEN_KEYS.has(sheetName)` makes defense explicit (`R2-09`), though `sheets` is a `Map` so prototype pollution cannot occur. |
| `S-07` | Low | **VERIFIED FIXED** *(caveat in `R2-07`)* | `src/server/http.ts:7-34` sets `httpOnly: true` and HTTPS-conditional `secure` on `PATCH /api/settings` and `POST /api/backup/restore`. Caveat: `x-forwarded-proto` is trusted unconditionally (`R2-07`). |
| `S-08` | Low | **VERIFIED FIXED** | `src/core/excel.ts:47-63` neutralizes `=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, fullwidth `＝＋－＠−`, leading whitespace, ASCII control chars `\u0000-\u001f`, zero-width `\u200b-\u200f`, and `\ufeff`. Verified in `tests/fixes-regression.test.ts`. |
| `S-09` | Low | **DEFERRED (ACCEPTED)** | `assertSameOrigin` allows CLI requests missing both `Origin` and `Sec-Fetch-Site` and `same-site` without `Origin` (documented single-user localhost posture). |
| `S-10` | Info | **PARTIALLY FIXED** | Fixed: `sanitizeDownloadFilename`/`toAsciiFilename` preserve `.xlsx` and collapse `..` (`src/server/http.ts:231-267`); backup caps `1,000` decks / `50,000` cards / `200,000` logs (`src/core/validation.ts:46-48,596-602`); `sheetNameRaw.length > 200` cap (`src/app/api/import/commit/route.ts:29`). Remaining info notes: Google Fonts `<link>` privacy note (`layout.tsx:25-30`) and 3× multipart buffer peak copy (`http.ts:183-216`). |

---

## 3. Lens B — New Round 2 Findings

| ID | Severity | Area | Location | Summary |
|----|----------|------|----------|---------|
| `R2-01` | **P2** | Security / DoS | `src/core/excel.ts:69-139` | `validateXlsxZipBounds` misses CD overlap/cursor/disk bounds, trusts only CD `uncompressedSize`, and misses SheetJS LFH inflate-before-check & `flags & 8` warning downgrade. |
| `R2-02` | **P2** | WCAG Contrast | `src/components/MathText.tsx:33-40` | Dark-mode KaTeX parse errors use default `#cc0000` on `#182028` = **`2.80:1`** (FAIL `< 3.0` and `< 4.5`). |
| `R2-03` | **P2** | WCAG Contrast | `src/components/CardBrowser.tsx:288` | Suspended row `opacity-60` drops light-mode `muted` to **`2.74:1`**, `Badge easy` to **`2.76:1`**, dark-mode `muted` to **`3.21:1`**, and light-mode `ink` to **`4.48:1`**. |
| `R2-04` | **P2** | Responsive `375px` | `CardBrowser.tsx:261`, `CardFormModal.tsx:161,236`, `ImportWizard.tsx:480` | Filter summary bar lacks `flex-wrap` (overflows/clips at `375px`); CSS Grid items wrapping `FormulaBlock` (`min-w-max`) and long headers lack `min-w-0`. |
| `R2-05` | **P2** | WCAG Contrast | `src/components/ui/input.tsx:9`, `textarea.tsx:10`, `src/app/globals.css:45` | `placeholder:text-muted/70` fails AA (`3.39:1` light / `3.87:1` dark); `--color-destructive-foreground: #ffffff` yields `1.90:1` against dark `--rating-again`. |
| `R2-06` | **P3** | Cloze / Excel / Undo | `cloze.ts:100`, `excel.ts:47,272`, `repository.ts:399,795` | Unmatched `{{` drops later valid cloze; exported `'`-prefixed formulas stay quoted on re-import; header row counts in 10,000-row cap; Undo subquery breaks on backward NTP clock jump. |
| `R2-07` | **P3** | Security / Cookie | `src/server/http.ts:7-19` | `isHttpsRequest()` unconditionally trusts `X-Forwarded-Proto: https`, allowing a spoofed header on plain HTTP `127.0.0.1`/LAN to attach `Secure` and drop the theme cookie. |
| `R2-08` | **P3** | A11y / React Polish | `StudySession.tsx:169-179,339-371`, `useLexiconApi.ts:144`, `validation.ts:797` | Mode `tablist` lacks arrow-key navigation; auto-refresh timer lacks in-flight guard; toast timeout not cleared on unmount; backup `reviewLogs.newIntervalDays` lacks `<= MAX_INTERVAL_DAYS`. |
| `R2-09` | **P3** | Hygiene / Dead Code | `src/components/ui/tabs.tsx`, `src/core/math.ts:86`, `src/core/excel.ts:249` | `src/components/ui/tabs.tsx` is unused (0 imports); `tokenizeMathText('\\\\$x$')` emits two backslashes in text; `excel.ts:249` omits explicit `FORBIDDEN_KEYS.has(sheetName)`. |

### Detailed New Findings & Fixes

#### `R2-01` [P2] — `validateXlsxZipBounds` Incomplete ZIP Header Validation & Inflate-Before-Check Gap
- **Location**: `src/core/excel.ts:69-139`
- **Empirical Evidence (`node_modules/xlsx/xlsx.js`)**:
  1. `validateXlsxZipBounds` checks `cdOffset + cdSize > bytes.byteLength` (line `110`) instead of `cdOffset + cdSize > eocdOffset`, and never checks `cursor + 46 + nameLen + extraLen + commentLen <= cdOffset + cdSize` or disk numbers (`diskNumber === 0`, `diskEntries === entryCount`). A crafted `cdOffset` can overlap EOCD or walk past `cdSize`.
  2. `validateXlsxZipBounds` checks only Central Directory `uncompressedSize` (line `123`), never cross-checking the Local File Header (`localHeaderOffset`) `uncompressedSize` or `gpFlag & 0x08` (data descriptor).
  3. Inspected directly in `node_modules/xlsx/xlsx.js`:
     ```js
     case 8: data = _inflateRawSync(blob, _usz); break;
     ...
     if (flags & 8) {
       crc32 = blob.read_shift(4);
       if (crc32 == 0x08074b50) { crc32 = blob.read_shift(4); wrn = true; }
       _csz = blob.read_shift(4);
       _usz = blob.read_shift(4);
     }
     if (_usz != usz) warn_or_throw(wrn, "Bad uncompressed size: " + usz + " != " + _usz);
     ```
     SheetJS runs `_inflateRawSync(blob, _usz)` using the **Local File Header** `_usz` *before* comparing against CD `usz`. When bit 3 (data descriptor) with signature `0x08074b50` is set, `wrn = true`, downgrading any CD/LFH mismatch to `console.error` instead of throwing!
  4. **Additional compatibility note**: Valid ZIP files with normal archive comments parse cleanly in both `validateXlsxZipBounds` and SheetJS. Crafted comments containing literal `PK\x05\x06` are rejected by both our backward scan (does not verify `i + 22 + commentLen === bytes.byteLength`) and SheetJS (`Bad compressed size: 0 != 693`).
- **Concrete Fix**:
  1. Match EOCD only when `i + 22 + view.getUint16(i + 20, true) === bytes.byteLength`.
  2. Verify `diskNumber === 0`, `cdStartDisk === 0`, `diskEntries === entryCount`, `cdOffset + cdSize <= eocdOffset`, and `cursor + 46 + nameLen + extraLen + commentLen <= cdOffset + cdSize` for every CD entry.
  3. Read `localHeaderOffset = view.getUint32(cursor + 42, true)`, verify `0x04034b50` signature and bounds, read LFH `uncompressedSize` (`localHeaderOffset + 22`) and `gpFlag` (`localHeaderOffset + 6`), reject if `lfhUncompressed !== uncompressedSize` (unless `gpFlag & 0x08` with `lfhUncompressed === 0`), and sum `Math.max(uncompressedSize, lfhUncompressed)` against `MAX_XLSX_UNCOMPRESSED_BYTES`. Also note: a `22 KB` → `20 MB` forged-CD test threw `Unknown Namespace:` in `50.5ms` after inflating `xl/workbook.xml`/`sheet1.xml`, so cross-checking LFH closes the pre-inflate bypass without breaking normal Excel/LibreOffice/SheetJS files (which store accurate CD & LFH sizes).

#### `R2-02` [P2] — Dark-Mode KaTeX Parse Error Contrast Fails WCAG (`2.80:1`)
- **Location**: `src/components/MathText.tsx:33-40`
- **Reproduction**: Switch to Dark mode and enter invalid LaTeX (e.g. `\frac{1}{`) in `CardFormModal` live preview or on a card. KaTeX defaults `errorColor` to `#cc0000`, which renders on `--bg-surface` (`#182028`) at **`2.80:1`** (`< 3.0` and `< 4.5` WCAG AA).
- **Verified Fix**: Pass `errorColor: 'var(--rating-again)'` to `katex.render(...)` (empirically verified on `katex@0.19.1` that CSS variables are emitted verbatim as `style="color:var(--rating-again)"`, yielding **`6.47:1`** in light mode and **`8.67:1`** in dark mode).

#### `R2-03` [P2] — Suspended Rows in `CardBrowser` Fail WCAG AA Contrast (`2.74:1`)
- **Location**: `src/components/CardBrowser.tsx:288`
- **Reproduction**: Suspend any card and inspect its row in `CardBrowser` (Light or Dark mode). `className={card.suspended ? 'opacity-60' : undefined}` composites the entire row to 60% opacity over `#ffffff` / `#182028`:
  - Light `muted` (`#525b66` @ 60% on `#ffffff`) = **`2.74:1`** (FAIL `< 3.0`)
  - Light `Badge easy` (`#1d4ed8` @ 60% on `#eff6ff` @ 60% over `#ffffff`) = **`2.76:1`** (FAIL `< 3.0`)
  - Dark `muted` (`#94a3b8` @ 60% on `#182028`) = **`3.21:1`** (FAIL `< 4.5`)
  - Light `ink` (`#1a1d21` @ 60% on `#ffffff`) = **`4.48:1`** (just below `4.5:1`)
- **Concrete Fix**: Remove `opacity-60`; style suspended rows with `bg-subtle/40` and dim only the term heading via `text-muted` (keeping `muted` at `6.45:1` light / `6.12:1` dark and badges at full contrast), alongside the existing `Tạm ẩn` badge.

#### `R2-04` [P2] — Responsive Overflow Risks at `375px`
- **Locations & Reproductions**:
  1. `src/components/CardBrowser.tsx:261`: `<div className="flex items-center justify-between gap-2 sm:col-span-2 lg:col-span-5 pt-1">` omits `flex-wrap`. At `375px` (`311px` inner card width), `"Hiển thị 16 thẻ"` plus `whitespace-nowrap` button `"Chỉ xem từ khó nhớ (≥ 8 lần quên)"` (`~336px` combined) overflows horizontally.
  2. `src/components/CardFormModal.tsx:161,236`: `<form className="space-y-4">` inside `DialogContent` (`display: grid`) and `<div className="space-y-1.5 sm:col-span-2">` inside the form grid omit `min-w-0`. Because CSS Grid items default to `min-width: auto`, a wide live-preview equation (`FormulaBlock` child uses `inline-block min-w-max`) can expand the grid track wider than the modal instead of scrolling inside `overflow-x-auto`.
  3. `src/components/ImportWizard.tsx:480`: Column mapping `<div key=... className="space-y-1">` omits `min-w-0`, allowing long spreadsheet header strings to expand grid tracks on narrow screens.
- **Concrete Fix**: Add `flex-wrap` to `CardBrowser.tsx:261`, and add `min-w-0` to the `<form>` and `FormulaBlock` wrapper in `CardFormModal.tsx` plus the mapping cell wrappers in `ImportWizard.tsx`.

#### `R2-05` [P2] — Placeholder Contrast Below WCAG AA & Dark `--color-destructive-foreground` Token
- **Locations**:
  - `src/components/ui/input.tsx:9` & `src/components/ui/textarea.tsx:10`: `placeholder:text-muted/70` measures **`3.39:1`** (light `#868c94` on `#ffffff`) and **`3.87:1`** (dark `#6f7c8d` on `#182028`), both `< 4.5:1`.
  - `src/app/globals.css:45`: `--color-destructive-foreground: #ffffff;` yields **`1.90:1`** against dark `--rating-again` (`#fca5a5`). Active `Button destructive` safely overrides this via `dark:text-canvas` (`9.75:1`), so it is latent today, not currently visible.
- **Concrete Fix**: Change `placeholder:text-muted/70` → `placeholder:text-muted` (`6.89:1` light / `6.42:1` dark), and change `--color-destructive-foreground` → `var(--accent-contrast)` (`#ffffff` in light = `6.47:1`, `#0f1419` in dark = `9.75:1`).

#### `R2-06` [P3] — Cloze, Excel Round-Trip & Clock-Skew Undo Edge Cases
1. **`src/core/cloze.ts:100`**: An unmatched earlier `{{` (e.g., `Set {{a} and test {{lift force}}.`) triggers `if (closeIdx === -1) break;`, skipping valid `{{lift force}}` later in the same sentence. Fix: set `searchFrom = start + 2; continue;` instead of `break;`.
2. **`src/core/excel.ts:47-63` & `parseSpreadsheetBytes`**: By design (`AGENTS.md` §4), `sanitizeSpreadsheetCell` prefixes `'` onto `formula` values beginning with `=`, `+`, `-`, `@` (e.g. `=1/2*rho*v^2` → `'=1/2*rho*v^2`, `-10` → `'-10`). When re-imported, `parseSpreadsheetBytes` retains the literal leading `'`. Document this safety tradeoff in `ImportWizard`/docs (or keep as-is — **do not** blindly strip `'` without user confirmation, as legitimate prose may start with an apostrophe).
3. **`src/core/excel.ts:272`**: Header row counts toward `MAX_ROWS_PER_SHEET` (`10,000` data rows + 1 header = `!ref: A1:B10001` → rejected). Consider allowing `MAX_ROWS_PER_SHEET + 1` rows when `hasHeader` is true, or clarify message as "bao gồm dòng tiêu đề".
4. **`src/server/repository.ts:399,795`**: Both `getLatestUndo` and `undoLastReview` pick the latest log via `ORDER BY r2.reviewed_at DESC, r2.rowid DESC LIMIT 1`. If the system clock steps backward between two reviews of the same card (`rl1`: `1000`, `rl2`: `500`), `c.last_reviewed_at` is `500` while the subquery selects `rl1` (`1000`), causing Undo to return `null`. Fix: order the per-card latest subquery by `r2.rowid DESC` (monotonic insertion order).

#### `R2-07` [P3] — `isHttpsRequest()` Unconditionally Trusts `X-Forwarded-Proto`
- **Location**: `src/server/http.ts:7-19`
- **Issue**: Direct HTTP requests to `http://127.0.0.1:3000/api/settings` carrying a spoofed `X-Forwarded-Proto: https` header cause `setThemeCookie` to emit `Secure`, which plain-HTTP clients may discard — breaking SSR theme persistence. (Note: contrasts with `S-09` guidance not to blindly trust `X-Forwarded-*` without an explicit proxy config.)
- **Concrete Fix**: Read `x-forwarded-proto` only when `process.env.TRUST_PROXY === '1'`; otherwise check `new URL(request.url).protocol === 'https:'`.

#### `R2-08` [P3] — Minor Accessibility, Timer & Validation Polish
1. **`src/components/StudySession.tsx:339-371`**: Mode switcher uses `role="tablist"` / `role="tab"` without `ArrowLeft`/`ArrowRight`/`Home`/`End` roving-tabindex navigation per WAI-ARIA Tabs Pattern. Either add arrow-key handlers or switch to a group with `aria-pressed`.
2. **`src/components/StudySession.tsx:169-179`**: Once `now >= queueState.nextLearningDueAt`, the 1-second `setInterval` fires `void loadQueue(false)` repeatedly if the request takes > 1s. Add an `inFlightRef` guard.
3. **`src/hooks/useLexiconApi.ts:144`**: `window.setTimeout` for auto-dismissing toasts is not cleared on unmount (harmless in React 19, cleaner to track/clear in a cleanup effect).
4. **`src/core/validation.ts:797-804`**: `validateAppState` checks `newIntervalDays >= 0` on `reviewLogs` without checking `newIntervalDays <= MAX_INTERVAL_DAYS` (minor consistency nit vs `cards.srs.intervalDays`).

#### `R2-09` [P3] — Dead Code & Minor Symmetry Cleanup
1. **`src/components/ui/tabs.tsx`**: Unused component (**0 imports** anywhere in `src/`). Remove or adopt in `StudySession.tsx`.
2. **`src/core/math.ts:86`**: `tokenizeMathText('\\\\$x$')` emits literal `'\\\\'` (two backslashes) in text instead of `'\\'` (one unescaped backslash). Confirm intended prose vs LaTeX display behavior.
3. **`src/core/excel.ts:249`**: Add `FORBIDDEN_KEYS.has(sheetName)` next to `Object.hasOwn(workbook.Sheets, sheetName)` for full defense-in-depth symmetry with `S-06`.

---

## 4. WCAG Contrast Verification Table (Computed Relative Luminance)

All ratios computed directly from `src/app/globals.css` hex tokens using standard WCAG 2.1 relative luminance (`alpha` blended against actual rendered parent background).

| Foreground / Background | Light Ratio | Light Status | Dark Ratio | Dark Status |
|-------------------------|-------------|--------------|------------|-------------|
| `ink` / `canvas` | `15.66:1` | PASS | `16.90:1` | PASS |
| `ink` / `surface` | `16.91:1` | PASS | `15.02:1` | PASS |
| `ink` / `subtle` | `14.35:1` | PASS | `13.13:1` | PASS |
| `muted` / `canvas` | `6.38:1` | PASS | `7.22:1` | PASS |
| `muted` / `surface` | `6.89:1` | PASS | `6.42:1` | PASS |
| `muted` / `subtle` | `5.85:1` | PASS | `5.61:1` | PASS |
| `muted` / `subtle/60` on `surface` (`TableHeader`) | `6.27:1` | PASS | `5.91:1` | PASS |
| `muted` / `subtle/40` on `surface` (Dropzone) | `6.45:1` | PASS | `6.12:1` | PASS |
| `muted` / `subtle/70` on `canvas` (Nav strip) | `6.00:1` | PASS | `6.13:1` | PASS |
| `placeholder` (`muted/70`) / `surface` (`R2-05`) | **`3.39:1`** | **WARN (< 4.5)** | **`3.87:1`** | **WARN (< 4.5)** |
| `accent` / `canvas` | `10.65:1` | PASS | `8.21:1` | PASS |
| `accent` / `surface` | `11.50:1` | PASS | `7.30:1` | PASS |
| `accent` / `accentSoft` | `10.04:1` | PASS | `6.24:1` | PASS |
| `accent` / `accentSoft/60` on `subtle/40` (Notes) | `10.34:1` | PASS | `6.55:1` | PASS |
| `accentContrast` / `accent` | `11.50:1` | PASS | `8.21:1` | PASS |
| `accentContrast` / `accentHover` | `13.71:1` | PASS | `10.10:1` | PASS |
| `again` / `againSoft` | `5.91:1` | PASS | `8.30:1` | PASS |
| `again` / `subtle` | `5.49:1` | PASS | `7.58:1` | PASS |
| `hard` / `hardSoft` | `6.84:1` | PASS | `9.59:1` | PASS |
| `hard` / `subtle` (`R1-11` fixed) | `6.01:1` | PASS | `9.97:1` | PASS |
| `good` / `goodSoft` | `6.81:1` | PASS | `10.27:1` | PASS |
| `good` / `subtle` (`R1-11` fixed) | `6.05:1` | PASS | `10.24:1` | PASS |
| `easy` / `easySoft` | `6.16:1` | PASS | `8.47:1` | PASS |
| `easy` / `subtle` | `5.68:1` | PASS | `7.98:1` | PASS |
| Rating hover (`#fff` light / `canvas` dark) on `again`/`hard`/`good`/`easy` | `6.47 / 7.09 / 7.13 / 6.70:1` | PASS | `9.75 / 12.84 / 13.18 / 10.27:1` | PASS |
| `ink` / `goodSoft/50` on `surface` (`ImportWizard` success) | `16.55:1` | PASS | `14.05:1` | PASS |
| `again` / `againSoft/50` on `surface` | `6.21:1` | PASS | `8.59:1` | PASS |
| `suspended` row `ink` @ `opacity-60` / `surface` (`R2-03`) | **`4.48:1`** | **WARN (< 4.5)** | `6.23:1` | PASS |
| `suspended` row `muted` @ `opacity-60` / `surface` (`R2-03`) | **`2.74:1`** | **FAIL (< 3.0)** | **`3.21:1`** | **WARN (< 4.5)** |
| `suspended` row `Badge easy` @ `opacity-60` / `surface` (`R2-03`) | **`2.76:1`** | **FAIL (< 3.0)** | — | — |
| KaTeX default `errorColor` `#cc0000` / `surface` (`R2-02`) | `5.89:1` | PASS | **`2.80:1`** | **FAIL (< 3.0)** |
| `--destructive-foreground` (`#fff`) / `again` (`R2-05`) | `6.47:1` | PASS | **`1.90:1`** *(token only)* | **FAIL (< 3.0)** |
| Disabled button `ink` @ `opacity-50` / `canvas` *(exempt per WCAG 1.4.3)* | `3.21:1` | Exempt | `4.97:1` | Exempt |

---

## 5. Additional Positive Verification Notes

- **Keyboard Shortcut Guards (`StudySession.tsx:103-116,245-301`)**: Properly blocks shortcuts when `[role="dialog"], [role="alertdialog"]` is mounted, when focus is in `<input>`, `<textarea>`, `<select>`, or `[contenteditable]`, ignores `Space`/`Enter` on `<button>`/`<a>`/`<summary>` (including `Hiện gợi ý nghĩa`), guards `Ctrl`/`Meta`/`Alt` except `Ctrl/Cmd+Z` Undo, and guards `A` in Reverse/Cloze modes before reveal.
- **Reduced Motion**: `<MotionConfig reducedMotion="user">` wraps the entire app (`LexiconApp.tsx:76`) plus CSS `@media (prefers-reduced-motion: reduce)` fallback in `globals.css:160-169`.
- **Vietnamese / IPA / Math / Excel Edge Cases**: Sample workbook preserves Vietnamese NFC, IPA symbols, LaTeX Greek (`\rho`, `\mu`, `\eta`, `\Delta`, `\alpha`, `\sigma`, `\tau`, `\omega`, `\nu`, `\varepsilon`, `\gamma`), numeric/boolean/Date cells coerce cleanly with `raw: false`, leading blank rows are stripped cleanly, UTF-8 BOM CSV supported.
- **SRS / Midnight / Reload**: Deterministic `now`, `addLocalDaysStartMs` avoids `23:55`/DST drift, `getBootstrap()` returns `latestUndo` on SSR reload, `pendingLearningCards` auto-refresh cleans up `clearInterval` on unmount, all 3 completion screens render distinctly.
- **Suggested Next Step**: One short surgical `coder` pass fixing **`R2-01`–`R2-05`** (and optionally `R2-06`–`R2-09`, notably removing unused `src/components/ui/tabs.tsx` and switching `repository.ts` per-card latest subquery to `r2.rowid DESC`), then re-running `typecheck`, `test`, and `build` before `changelog-writer` finishes.


---

## Đợt Review Bổ Sung — 2026-12-24 (UI Cleanup & Instant Dark Mode)

- **Ngày thực hiện**: 2026-12-24 (kiểm chứng đối kháng `git diff` + `src/core/theme-queue.ts`, `tests/theme-queue.test.ts`)
- **Phạm vi**: `src/core/theme-queue.ts`, `src/hooks/useLexiconApi.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `src/core/seed.ts`, `src/components/{AppHeader,DeckDashboard,CardBrowser,ImportWizard,CardFormModal,SettingsModal,LexiconApp,LoginForm}.tsx`, `src/components/ui/dialog.tsx`, `tests/theme-queue.test.ts`.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`**
- **Thống kê phát hiện**: **P0: 0** · **P1: 0** · **P2: 4** · **P3: 3** (Tổng: 7 mục)

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`.

### 1. Kết quả lệnh kiểm chứng (read-only)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `npm run typecheck` | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` | **PASS (`TEST_EXIT=0`)** | **14 test files, 105 tests — 105 passed, 0 failed** (`1.19s`), gồm `tests/theme-queue.test.ts` (6/6). |
| Quét mẫu cấm (`src/components/*.tsx`, `src/hooks/*.ts`, `src/core/theme-queue.ts`, `tests/theme-queue.test.ts`) | **PASS (0 hits)** | 0 kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `localStorage`, `sessionStorage`. |
| Quét từ khóa công nghệ thừa trên UI hiển thị | **PASS** | Không còn `SQLite`, `Supabase`, `Postgres`, `SheetJS`, `NFC`, `HttpOnly` trong nội dung UI hiển thị (`supabaseMode` chỉ là tên prop kỹ thuật; các nhắc tới `KaTeX`/`SRS`/`SM-2` còn lại là nhãn chức năng/cú pháp công thức/metadata). |
| Kiểm tra Radix Dialog & bản vá cũ (`R2-03`/`R2-04`) | **PASS** | Cả 4 `<DialogContent>` đều có `<DialogTitle>` + `<DialogDescription className="sr-only">`; `CardBrowser.tsx` giữ `bg-subtle/40` và `flex-wrap`; `CardFormModal.tsx:161,236` và `ImportWizard.tsx:480` giữ `min-w-0`. |
| Kiểm thử đối kháng thực nghiệm `theme-queue.ts` (in-memory qua `esbuild`, không tạo file tạm) | **3 lỗi thực tế** | `T1` (sync throw): PASS (`rb: ['light'], busy: false`). `T5` (`invalidate` + `enqueue` mới): PASS (xếp hàng sau request cũ, `finalBusy: false`). `T7` (`runBarrier` hủy ngay `p2` đã xếp hàng): PASS. **Phát hiện lỗi**: `T2` (stale cache), `T3` (dangling promise), `T4` (concurrent barriers rollback sai mốc), `T8` (`isBusy() === true` ngay sau `await runBarrier()`). |

---

### 2. Lens A — Bảng xác minh bản vá Round 1 (`R1B-01..R1B-07`)

| ID | Mức độ | Trạng thái | Bằng chứng code / test |
|----|--------|------------|------------------------|
| `R1B-01` | P1 | **VERIFIED FIXED** | `src/hooks/useLexiconApi.ts:500-521`: với mixed patch có `theme`, chỉ cập nhật lạc quan trường `theme` (`prev.theme === nextTheme ? prev : { ...prev, theme: nextTheme }`), các trường khác giữ nguyên cho đến khi server xác nhận `status === 'completed'`. Khi lỗi, `rollbackOnError: true` hoàn lại chỉ `theme`. *(Xem `R2B-01` về timing `isBusy()` sau `runBarrier`.)* |
| `R1B-02` | P2 | **VERIFIED FIXED** | `src/core/theme-queue.ts` tuần tự hóa mọi `enqueue()` (tối đa 1 `send()` đang bay, gộp click trung gian) và luôn cập nhật `confirmedTheme` kể cả ở response `superseded` (dòng `157`). Đã có `tests/theme-queue.test.ts` `TQ-01..TQ-04`. *(Còn lỗi phụ `R2B-04` cache cũ và `R2B-05` non-theme patch.)* |
| `R1B-03` | P2 | **PARTIALLY FIXED** | `src/hooks/useLexiconApi.ts:598-603` gọi `getThemeQueue().invalidate(restoredTheme)` chặn callback cũ phía client (`TQ-05` PASS). **Phần còn mở**: `fetch('/api/backup/restore')` chạy *ngoài* `queue.runBarrier()`, nên `PATCH /api/settings` đang bay vẫn có thể đến server *sau* restore và ghi đè DB/cookie `lexicon_theme` (theo dõi ở **`R2B-03`**). |
| `R1B-04` | P2 | **VERIFIED FIXED** | `src/app/globals.css:162-175` bỏ `html.theme-transitioning *` / `*::before` / `*::after` và `!important`, thu hẹp về `html.theme-transitioning, html.theme-transitioning body` (`background-color, color`, `180ms`) trong `@media (prefers-reduced-motion: no-preference)`. `src/hooks/useLexiconApi.ts:458,501-502` chỉ bật animation khi `resolveTheme(nextTheme) !== resolvedThemeRef.current`. |
| `R1B-05` | P2 | **VERIFIED FIXED** | `src/components/AppHeader.tsx:67-69` đã gỡ dòng tagline `"Cơ khí · Hàng không · SRS"`, chỉ giữ thương hiệu `AeroMech Lexicon`. |
| `R1B-06` | P3 | **VERIFIED FIXED** | Cả 4 ý đều xong: `useLexiconApi.ts:258` guard `handledThemeRef.current !== settings.theme`; `SettingsModal.tsx:158` có dấu chấm cuối câu; `DeckDashboard.tsx:175,184` đồng bộ nhãn `"Template hướng dẫn"` / `"File Excel mẫu"` với `ImportWizard.tsx:278,287`; `src/app/layout.tsx:10` bỏ `"SQLite cục bộ"` khỏi `<meta name="description">`. |
| `R1B-07` | P3 | **PARTIALLY FIXED** | Đã thêm `tests/theme-queue.test.ts` (6 test `TQ-01..TQ-06` cho state machine thuần). **Phần còn mở**: chưa có test cho edge cases `T1..T4, T8` của `theme-queue.ts` và chưa có test cho `useLexiconApi` (`prefers-reduced-motion`, mixed-patch error giữ nguyên các trường không phải `theme`, hủy `startViewTransition`). |

---

### 3. Lens B — Phát hiện mới vòng 2 (`R2B-*`)

| ID | Mức độ | Khu vực | Vị trí | Tóm tắt |
|----|--------|---------|--------|---------|
| `R2B-01` | **P2** | Theme Queue / State | `src/core/theme-queue.ts:242-258`, `src/hooks/useLexiconApi.ts:526-537` | `queue.isBusy()` luôn trả về `true` ngay sau `await queue.runBarrier(...)` (lệch 1 microtask), khiến nhánh `else` ở `useLexiconApi.ts:529-537` không bao giờ chạy trên mỗi lần lưu Cài đặt bình thường. |
| `R2B-02` | **P2** | View Transitions | `src/hooks/useLexiconApi.ts:126,143-173,228-238` | Không lưu `ViewTransition` handle để gọi `skipTransition()` và callback đóng gói biến `resolved` cũ → rollback / `restoreBackup` / `matchMedia` / unmount ngay sau khi click có thể bị callback cũ ghi đè ngược `<html>.dark`. |
| `R2B-03` | **P2** | Network Race | `src/hooks/useLexiconApi.ts:583-615` | `restoreBackup()` không bọc `fetch('/api/backup/restore')` trong `queue.runBarrier()`, nên `PATCH /api/settings` đang bay có thể tới server *sau* restore và ghi đè DB + cookie `lexicon_theme`. |
| `R2B-04` | **P2** | Theme Queue | `src/core/theme-queue.ts:135-146,161,266-268` | `setConfirmedTheme()` không xóa `lastConfirmedValue` (có thể phát lại `settings` cũ); nhánh cached gọi `onConfirmed` ngoài `try/catch` → unhandled rejection + **dangling promise** vĩnh viễn khi listener ném lỗi. |
| `R2B-05` | **P3** | Concurrency | `src/core/theme-queue.ts:219-260`, `src/hooks/useLexiconApi.ts:471-490` | 2 `runBarrier()` chồng nhau: `b1` thành công trên server nhưng bị hủy client nên `b2` lỗi sẽ rollback về `confirmedTheme` cũ; non-theme `PATCH` (`!isThemeChange`) bypass queue. |
| `R2B-06` | **P3** | CSS / A11y | `src/app/globals.css:162-185` | `::view-transition-group(root)` giữ mặc định UA `250ms` (khác `180ms` của `old`/`new`); `@media (prefers-reduced-motion: reduce)` chưa khai báo rule cho `::view-transition-*` (hiện được bảo vệ nhờ JS guard). |
| `R2B-07` | **P3** | UX / Tests / Spacing | `src/components/LexiconApp.tsx:66-79`, `src/components/ui/dialog.tsx:56`, `tests/theme-queue.test.ts` | Bấm nhanh Light→Dark→Light phát 2 toast trái chiều; `DialogHeader` có `space-y-1.5` tạo thêm `6px` khoảng trống dưới `<DialogTitle>` do sibling `sr-only`; cần bổ sung test biên `T1..T4, T8` và test hook `useLexiconApi`. |

#### Chi tiết tái hiện & cách sửa

##### `R2B-01` [P2] — `isBusy()` trả về `true` ngay sau `await queue.runBarrier(...)`
- **Bằng chứng thực nghiệm (`T8`, Node `v26.15.1`)**:
  - `T8 isBusy right after await runBarrier: { status: 'completed', isBusyImmediately: true }` (1 microtask sau mới về `false`; trong khi `T9` `enqueue()` trả về `false` ngay).
- **Nguyên nhân**: `barrier.run()` là hàm `async` lồng bên trong `startDrain()`. Khi `resolve({ status: 'completed', value })` chạy tại `src/core/theme-queue.ts:246`, continuation của `await queue.runBarrier(...)` thức dậy **trước** khi `startDrain()` thoát vòng lặp `while (true)` và chạy `finally { running = false; activeEpoch = -1; }`.
- **Tác động**: Tại `src/hooks/useLexiconApi.ts:527`, `if (queue.isBusy())` luôn đúng kể cả khi không có click nào khác → bỏ qua cập nhật `settingsRef.current = data.settings` và xác nhận `serverTheme` ở dòng `529-537` (chỉ dựa vào `refreshBootstrap()` ở dòng `539` cứu lại; nếu refresh lỗi thì lệch state).
- **Khắc phục**: Đặt `activeEpoch = -1;` ngay trước khi gọi `resolve`/`reject` trong `barrier.run()` (dòng `246`, `257`) — và tùy chọn trả thêm `isLatest: !hasPendingWork()` trên `{ status: 'completed', value, isLatest }` để caller không phải đoán qua `isBusy()`.

##### `R2B-02` [P2] — `startViewTransition` chưa được lưu/hủy bằng `skipTransition()` và dùng closure `resolved` cũ
- **Vị trí**: `src/hooks/useLexiconApi.ts:126, 143-173, 228-238`.
- **Tái hiện**:
  1. Người dùng bấm đổi sang Dark → gọi `startVt.call(document, () => root.classList.toggle('dark', resolved === 'dark'))` (dòng `161-163`), không lưu `transition` vào ref.
  2. Trong khung hình kế tiếp (trước khi trình duyệt chạy callback), một thao tác `animate = false` xảy ra (lỗi `PATCH` nhanh kích hoạt `onRollback('light')`, `restoreBackup`, đổi OS `matchMedia`, hoặc unmount).
  3. `applyThemeWithTransition('light', false)` gỡ `.dark` đồng bộ, nhưng ngay sau đó callback đang chờ của `vt1` vẫn chạy và gắn lại `.dark = true` — khiến `<html>` lệch hẳn với `resolvedTheme` và `settings.theme`!
- **Lưu ý bổ sung**: Vì callback không gọi `flushSync`, icon Mặt trời/Mặt trăng ở `AppHeader` (phụ thuộc React state `resolvedTheme`) có thể cập nhật trễ 1 frame so với ảnh chụp mới của màu CSS token.
- **Khắc phục**:
  1. Thêm `activeViewTransitionRef = useRef<ViewTransition | null>(null)` và `mountedRef = useRef(true)`.
  2. Gọi `activeViewTransitionRef.current?.skipTransition()` trước khi khởi tạo transition mới, trong nhánh `!animate || prefersReduced`, và trong cleanup unmount.
  3. Cập nhật `resolvedThemeRef.current = resolved` *trước* (hoặc bên trong) callback và đọc `if (!mountedRef.current) return; root.classList.toggle('dark', resolvedThemeRef.current === 'dark');` thay vì biến closure `resolved`.

##### `R2B-03` [P2] — `restoreBackup()` chưa tuần tự hóa qua `queue.runBarrier()`
- **Vị trí**: `src/hooks/useLexiconApi.ts:583-615`.
- **Tái hiện**: Khi mạng chậm, người dùng bấm đổi sang Dark (`PATCH /api/settings { theme: 'dark' }` đang bay), rồi mở Cài đặt và **Khôi phục từ JSON** có `theme: 'light'`. `POST /api/backup/restore` chạy song song không đợi `PATCH` xong. Nếu `PATCH` đến server *sau* khi restore commit, SQLite và cookie `lexicon_theme` bị ghi đè ngược về `'dark'`, trong khi client hiển thị `'light'` (mất đồng bộ khi tải lại trang).
- **Khắc phục**: Bọc lệnh `fetch('/api/backup/restore', ...)` bên trong `getThemeQueue().runBarrier(...)` với `extractTheme: (data) => data.bootstrap.settings.theme` (không đặt `rollbackOnError` vì nếu restore lỗi thì theme không đổi). Khi `status === 'completed'`, gọi `applySnapshot(data.bootstrap)` và `applyThemeWithTransition(restoredTheme, false)` (chỉ khi `!queue.isBusy()`).

##### `R2B-04` [P2] — Cache `lastConfirmedValue` cũ sau `setConfirmedTheme()` & dangling promise khi `onConfirmed` ném lỗi
- **Vị trí**: `src/core/theme-queue.ts:135-146, 161, 266-268`.
- **Bằng chứng thực nghiệm (Node `v26.15.1`)**:
  - **`T2` (stale cache)**: Sau `enqueue('dark')` trả `{ theme: 'dark', limit: 20 }`, gọi `setConfirmedTheme('light')` rồi `setConfirmedTheme('dark')` (hoặc `applySnapshot()` sau khi `dailyNewLimit` đổi thành `50` mà `theme` vẫn `'dark'`), `enqueue('dark')` tiếp theo **bỏ qua `send()`** (`calls: 1`) và phát lại `{ theme: 'dark', limit: 20 }` vào `onConfirmed` — ghi đè ngược `dailyNewLimit`.
  - **`T3` (dangling promise)**: Trên nhánh cache dòng `141`, `options.onConfirmed?.(...)` nằm **ngoài** `try/catch`. Khi listener ném `'listener crash'`, vòng lặp thoát vào `finally` kèm unhandled rejection, để lại **`p3State: "DANGLING"`** vĩnh viễn.
  - **`T6` (phụ)**: Trên nhánh thường dòng `161`, `onConfirmed` nằm *trong* `try/catch` của `send()`. Nếu `onConfirmed` ném lỗi sau khi server đã lưu `dark`, `catch` gọi `onRollback('dark')` và reject promise dù API thành công.
- **Khắc phục**:
  1. Reset `lastConfirmedValue = { hasValue: false };` trong `setConfirmedTheme()` **và** trong `finally` của `startDrain()` (khi không còn việc đang chờ — vừa giữ trọn hành vi gộp trong 1 đợt burst của `TQ-02`, vừa đảm bảo lần click mới sau đó luôn gửi lên server).
  2. Tách `options.onConfirmed?.(...)` ra khỏi `try/catch` của `send()` và bọc an toàn (hoặc dùng `try { ... } finally { resolveWaiters(...); }`) để promise không bao giờ treo vĩnh viễn.

##### `R2B-05` [P3] — `runBarrier()` chồng nhau & non-theme `PATCH` bypass queue
- **Vị trí**: `src/core/theme-queue.ts:219-260`, `src/hooks/useLexiconApi.ts:471-490`.
- **Bằng chứng (`T4`)**: Gọi `pb1 = runBarrier(b1)` (`b1` trả `{ theme: 'dark' }` thành công trên server) rồi `pb2 = runBarrier(b2)` (`b2` thất bại): `b1` thấy `myEpoch !== epoch` nên bỏ qua `extractTheme`, dẫn tới `b2` rollback về `confirmedTheme = 'light'` cũ (lệch với server `'dark'`). Ngoài ra, trong `useLexiconApi.ts:471-490`, nhánh `!isThemeChange` không đi qua `runBarrier`, nên caller gọi thẳng `updateSettings({ dailyNewLimit: 30 })` song song với đổi theme vẫn có thể nhận response cũ và gọi `queue.setConfirmedTheme(data.settings.theme)` ghi đè DOM. *(Không ảnh hưởng `SettingsModal` vì modal luôn gửi kèm `theme`.)*
- **Khắc phục**: Cân nhắc chạy nhánh `!isThemeChange` qua `queue.runBarrier` (không bật `rollbackOnError`); trong `runBarrier`, nếu `myEpoch !== epoch` nhưng chưa có thao tác mới hơn commit xong thì cân nhắc vẫn ghi nhận `confirmedTheme` (hoặc đồng bộ lại qua `refreshBootstrap` sau lỗi).

##### `R2B-06` [P3] — Hoàn thiện nhỏ `globals.css` cho View Transitions
- **Vị trí**: `src/app/globals.css:162-185`.
- **Chi tiết**:
  - `::view-transition-old(root)` và `::view-transition-new(root)` đều là `180ms`, nhưng `::view-transition-group(root)` giữ mặc định UA `250ms` (giữ pseudo-tree lâu thêm `70ms`; không chặn click vì `pointer-events: none` mặc định). Có thể đặt chung `180ms` cho `::view-transition-group(root)`.
  - `*, *::before, *::after` trong `@media (prefers-reduced-motion: reduce)` không áp dụng cho `::view-transition-*`. Thêm rule `::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation-duration: 0.01ms !important; }` để phòng vệ kép ở tầng CSS (hiện JS guard ở `useLexiconApi.ts:138-140` đã xử lý an toàn).
  - Xác nhận `mix-blend-mode`: `plus-lighter` mặc định của UA trên nền đặc `#f8f6f1` ↔ `#0f1419` chuyển mượt không chớp trắng; trên trình duyệt không hỗ trợ View Transitions (Safari < 18), chỉ nền `html`/`body` mờ 180ms trong khi mặt thẻ đổi tức thì (đánh đổi hợp lý để tránh `!important` của `R1B-04`).

##### `R2B-07` [P3] — Toast trùng ngược chiều, spacing `DialogHeader` & bổ sung test
- `src/components/LexiconApp.tsx:66-79`: khi bấm nhanh `Light → Dark → Light`, promise đầu vẫn resolve với `settingsRef.current` nên bắn 2 toast (`"Đã bật giao diện tối."`, sau đó `"Đã bật giao diện sáng."`). Nên kiểm tra `saved.theme === nextTheme` (hoặc trả trạng thái) trước khi hiện toast.
- `src/components/ui/dialog.tsx:56`: `space-y-1.5` trên `DialogHeader` vẫn cộng `6px` `margin-bottom` cho `<DialogTitle>` vì `<DialogDescription className="sr-only">` là sibling tiếp theo (tạo tổng khoảng hở `22px` thay vì `16px` trước `<form>` — thẩm mỹ rất nhẹ, có thể dùng `gap-1.5` hoặc ẩn margin khi description có `sr-only`).
- `tests/theme-queue.test.ts`: bổ sung test cho `T1` (sync throw), `T2` (`setConfirmedTheme` xóa cache), `T3` (`onConfirmed` ném lỗi không làm treo promise), `T4` (2 `runBarrier` chồng nhau), `T8` (`isBusy()` trả về `false` ngay sau `await runBarrier()`), và test tích hợp nhẹ cho `useLexiconApi` (`prefers-reduced-motion`, mixed patch lỗi, hủy `startViewTransition`).

---

### 4. Bước tiếp theo đề xuất

Một lượt sửa ngắn gọn cho **`R2B-01`–`R2B-04`** (mỗi mục ~5–15 dòng trong `src/core/theme-queue.ts` và `src/hooks/useLexiconApi.ts`, cộng test biên trong `tests/theme-queue.test.ts`, tùy chọn xử lý thêm `R2B-05`–`R2B-07`), sau đó chạy lại `npm run typecheck`, `npm test`, và `npm run build`.


---

## Đợt Review Bổ Sung — 2026-12-24 (3 Loại Thẻ Đơn)

- **Ngày thực hiện**: 2026-12-24 (kiểm chứng đối kháng `git diff` + 3 file mới: `src/core/typed-answer.ts`, `supabase/migrations/20261224172000_add_card_type.sql`, `tests/typed-answer.test.ts`)
- **Phạm vi**: Toàn bộ 20 file modified và 3 file untracked của tính năng **3 Loại Thẻ (`basic` / `reverse` / `typed`)** tạo lẻ & ôn tập.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(0 P0 · 0 P1 · 2 P2 · 3 P3 — mọi kiểm tra bảo mật, SQLite/Supabase migration, WCAG contrast và grapheme diff đều đạt tốt; chỉ còn 2 bản vá rất gọn trong `StudySession.tsx` cho IME `Escape`/`Enter` và khoảng trắng `sr-only` trước khi chốt.)*
- **Thống kê phát hiện**: **P0: 0** · **P1: 0** · **P2: 2** · **P3: 3** (Tổng: 5 mục)

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `supabase/`, `AGENTS.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`.

### 1. Kết quả kiểm chứng (chỉ đọc)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | **15/15 test files, 123/123 tests passed** (`1.48s`), gồm `typed-answer.test.ts` (8), `validation.test.ts` `VAL-05`, `repository.test.ts` `REP-07..09`, và `supabase-helpers.test.ts`. |
| Quét mẫu cấm (18 file modified/added) | **PASS (0 hits)** | 0 kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `eval(`, `new Function`, `window.confirm`, emoji `\p{Extended_Pictographic}`, `console.*`. |
| Đối chiếu SQL migration `20261224172000_add_card_type.sql` | **PASS** | Đủ 28 cột `public.cards` ở cả 4 RPC (`ensure_seeded_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`); `check (card_type in ('basic', 'reverse', 'typed'))`; `commit_import_tx` dùng `coalesce(nullif(u->>'cardType', ''), target.card_type)` giữ nguyên `card_type` khi `null`/`''`/thiếu khóa; `restore_backup_tx` mặc định `'basic'` với backup cũ; `security invoker`, `set search_path = ''`, `revoke`/`grant` khớp đủ chữ ký hàm; `apply_review_tx`/`undo_latest_review_tx` không ghi đè `card_type` (`to_jsonb(v_card)` tự trả kèm cột mới). |
| Đối chiếu read/write paths SQLite & Supabase | **PASS** | `Select-String` xác nhận mọi truy vấn `cards` ở `src/server/repository.ts` và `src/server/supabase-repository.ts` đều đi qua `mapCardRow`/`mapPgCardRow` và `toRpcCardPayload`/`toRpcUpdateCardPayload` / `card_type`. Chuyển `'typed' → 'basic'` khi sửa thẻ hoạt động đúng và bền vững sau reload. |
| Probe đối kháng `src/core/typed-answer.ts` (in-memory qua `esbuild`) | **Ghi nhận** | `İ`/`i\u0307` (cả 2 chiều), tổ hợp dấu lệch thứ tự CCC (`a\u0323\u0302` vs `a\u0302\u0323`), CRLF/tab, emoji ZWJ (`👨‍🚀`), chuỗi 2000 ký tự (`1.35ms`, fallback tuyến tính), `m=10, n=1999` (`1.99ms`), `m=1, n=2000` (`0.75ms`), `normalizeTypedAnswer` 50k khoảng trắng (`0.16ms`, không ReDoS) đều đạt. Phát hiện 2 biên nhỏ (`R2C-03`): chữ Hy Lạp final sigma `'ΟΣ x'` vs `'ος y'` và ký tự ẩn `\u200B`/`\u00AD`. |
| Kiểm tra độ tương phản WCAG 2.1 (tính trực tiếp) | **PASS** | **Light**: diff match `7.13:1`, wrong/extra `5.91:1`, missing `6.84:1`, banner exact `6.81:1` (`caseDiffers` ink `16.16:1`), `typedHint` `7.09:1`, badge `Ngược` `14.35:1`, badge `Gõ từ` `6.16:1`, cardType active `10.04:1`. **Dark**: diff match `11.72:1`, wrong/extra `8.30:1`, missing `9.59:1`, banner exact `10.27:1` (`caseDiffers` `13.16:1`), `typedHint` `11.41:1`, badge `Ngược` `13.13:1`, badge `Gõ từ` `8.47:1`, cardType active `6.24:1`. Tất cả đều vượt ngưỡng AA `4.5:1`. |
| Kiểm tra bố cục `375px` & `sm:640px` | **PASS** | `CardFormModal`: ở `sm:640px`, mỗi ô `sm:grid-cols-3` có `~181px` (`~109px` vùng chữ) với `leading-snug whitespace-normal`, không còn `truncate`. `StudySession`: thanh 4 tab `~272px` ≤ `343px`, nút `Hoàn tác` tự xuống dòng gọn. `DeckDashboard`: 5 nút toolbar có `flex-wrap`, không tràn ngang *(nhưng xếp 2–3 hàng trên mobile, xem `R2C-05`)*. |

---

### 2. Lens A — Bảng xác minh bản vá Round 1 (`R1C-01..R1C-09`)

| ID | Mức độ | Trạng thái | Bằng chứng code / test |
|----|--------|------------|------------------------|
| `R1C-01` | P2 | **VERIFIED FIXED** | `src/components/CardFormModal.tsx:76-127` dùng `prevResetKeyRef` (`${editingCard?.id ?? 'new'}::${initialDeckId}`), bỏ `decks` khỏi dependency của effect reset và tách effect riêng chỉ gán fallback `deckId` khi rỗng. *(Còn ca biên nhỏ khi `initialDeckId` tự đổi lúc modal đang mở — theo dõi ở `R2C-04`.)* |
| `R1C-02` | P2 | **PARTIALLY FIXED** | `src/components/StudySession.tsx:355-360` đã đưa `Escape` lên trên `isTypingTarget` (giữ guard `[role="dialog"], [role="alertdialog"]`), và `lines 387-395` gọi `submitTypedAnswer()` khi nhấn `Enter` ngoài `<Input>` với `typedInput.trim().length > 0`. **Còn mở**: thiếu guard `e.isComposing` / `keyCode === 229` (bộ gõ tiếng Việt/IME bấm `Esc` hủy chữ đang gõ sẽ thoát phiên học), thiếu `[role="listbox"]`, và `Enter` ngoài `<Input>` lúc ô rỗng không hiện `typedHint` (xem **`R2C-02`**). |
| `R1C-03` | P2 | **VERIFIED FIXED** | `src/core/typed-answer.ts:17-27, 146-147` dùng `Intl.Segmenter(undefined, { granularity: 'grapheme' })` (fallback `Array.from`). `tests/typed-answer.test.ts` `TYPED-07` (`v\u0307`, `ρ\u0304`, `p\u0304` vs `p\u0302`) và probe emoji ZWJ đều PASS. |
| `R1C-04` | P2 | **VERIFIED FIXED** | `src/components/CardFormModal.tsx:194-228` đổi sang `<span id="card-type-label">` + `aria-labelledby="card-type-label"` trên `RadioGroup`, bỏ `truncate` thay bằng `leading-snug whitespace-normal`. |
| `R1C-05` | P2 | **VERIFIED FIXED** | `tests/repository.test.ts:238-285` thêm `REP-09` kiểm chứng `commitImport` (`strategy: 'update'`) giữ nguyên `cardType` `'typed'`/`'reverse'` và thẻ mới mặc định `'basic'`. `tests/typed-answer.test.ts:105-143` thêm `TYPED-07` và `TYPED-08`. |
| `R1C-06` | P3 | **PARTIALLY FIXED** | `src/components/StudySession.tsx:86-102, 682` đã thêm ký hiệu `␣` (`aria-hidden="true"`) và `maxLength={MAX_CELL_LENGTH}` trên `<Input>`. **Còn mở**: `<span className="sr-only">khoảng trắng</span>` thiếu khoảng trắng bao quanh nên trình đọc màn hình đọc dính chữ (xem **`R2C-01`**). |
| `R1C-07` | P3 | **PARTIALLY FIXED** | Nhờ `Intl.Segmenter`, cặp `'İx'` vs `'i\u0307y'` (và chiều ngược `'i\u0307x'` vs `'İy'`) đã khớp `'İ'`/`'i\u0307'` nhất quán (`TYPED-08` PASS). Dấu nháy cong `’` giữ strict theo hợp đồng `TYPED-04`. **Còn biên nhỏ**: chữ Hy Lạp final sigma `'ΟΣ x'` vs `'ος y'` (xem **`R2C-03`**). |
| `R1C-08` | P3 | **PARTIALLY FIXED** | `src/components/CardBrowser.tsx:73-75, 323-331` đã tái sử dụng `CARD_TYPE_META` (`CARD_TYPE_SHORT_LABEL`), và `src/components/StudySession.tsx:969-992` đã ẩn `Space hiện đáp án` sau reveal. **Còn mở**: `StudySession.tsx:557-578` vẫn ghi cứng `'Ngược'`/`'Gõ từ'`/`'Tiêu chuẩn'`; `exportDeckToXlsxBytes` chưa xuất cột `cardType` (chấp nhận được với phạm vi tạo thẻ lẻ). |
| `R1C-09` | P3 | **DEFERRED / OPEN** | Còn giữ nguyên: reset kép ở `StudySession.tsx:212-218` và `255-259`, `tablist` chưa hỗ trợ mũi tên trái/phải roving tabindex, và hàng tiêu đề bộ thẻ trong `DeckDashboard` có 4 nút icon (không tràn ngang tại `375px`). |

---

### 3. Lens B — Phát hiện mới vòng 2 (`R2C-*`)

| ID | Mức độ | Khu vực | Vị trí | Tóm tắt |
|----|--------|---------|--------|---------|
| `R2C-01` | **P2** | A11y / Screen Reader | `src/components/StudySession.tsx:86-101` | `<span className="sr-only">khoảng trắng</span>` thiếu dấu cách bao quanh khiến trình đọc màn hình đọc dính liền với ký tự/từ kề bên. |
| `R2C-02` | **P2** | Keyboard / IME | `src/components/StudySession.tsx:351-396` | Thiếu guard `e.isComposing` / `keyCode === 229` (bấm `Esc` hủy gõ Telex/IME sẽ thoát phiên học), thiếu guard `[role="listbox"]`, và `Enter` ngoài `<Input>` khi ô rỗng chưa hiện `typedHint`. |
| `R2C-03` | **P3** | Unicode / Diff | `src/core/typed-answer.ts:30-32, 44-46, 134` | Lệch xử lý chữ Hy Lạp final sigma (`'ΟΣ x'` vs `'ος y'`); ký tự điều khiển vô hình (`\u200B`, `\u00AD`) dán từ PDF không được lọc hoặc hiển thị ký hiệu cảnh báo trong diff. |
| `R2C-04` | **P3** | Modal State | `src/components/CardFormModal.tsx:82-84`, `src/components/CardBrowser.tsx:446` | `resetKey` vẫn chứa `initialDeckId` nên có thể reset form khi `decks[0]` thay đổi lúc modal đang mở trên `CardBrowser` (`deckFilter === 'all'`), kể cả khi đang sửa thẻ. |
| `R2C-05` | **P3** | UX / Consistency | `src/components/DeckDashboard.tsx:189-225`, `src/components/StudySession.tsx:557-578, 734, 771` | 5 nút toolbar `DeckDashboard` xếp 2–3 hàng ở `375px`; `StudySession` ghi cứng nhãn loại thẻ thay vì dùng `CARD_TYPE_META`; khi gõ sai, `currentCard.term` hiển thị lặp lại liên tiếp (`Đáp án:` + heading serif). |

#### Chi tiết tái hiện & cách sửa

##### `R2C-01` [P2] — `renderDiffText()` làm dính chữ khi đọc bằng trình đọc màn hình
- **Vị trí**: `src/components/StudySession.tsx:86-101`.
- **Tái hiện**:
  - `text = 'a b'`, `status = 'wrong'` → DOM xuất `a<span aria-hidden="true">␣</span><span class="sr-only">khoảng trắng</span>b<span class="sr-only"> (sai) </span>` → screen reader đọc **`"akhoảng trắngb (sai) "`**.
  - `checkTypedAnswer('skin friction', 'skin-friction')` → screen reader đọc **`"skinkhoảng trắng (sai) - (thiếu) friction"`**.
- **Cách khắc phục**: Thêm khoảng trắng đầu/cuối bên trong `<span className="sr-only"> khoảng trắng </span>` (dòng `96`) để tách rõ khỏi ký tự/từ liền kề (đồng bộ với `DIFF_SR_LABEL` ở dòng `79-82`).

##### `R2C-02` [P2] — `onKeyDown` thiếu kiểm tra `e.isComposing` (bộ gõ IME/Telex) & `[role="listbox"]`
- **Vị trí**: `src/components/StudySession.tsx:351-396`.
- **Tái hiện & tác động**:
  1. Ở thẻ `typed`, người dùng bật bộ gõ IME/Telex/CJK và đang ở giữa chuỗi tổ hợp phím trong `<Input>`. Bấm `Escape` để hủy tổ hợp IME sẽ kích hoạt dòng `355-360` và **thoát ngay khỏi phiên học** (tương tự `Enter`/`Space`/`1-4`/`A`/`Z` cũng chưa kiểm tra `e.isComposing`).
  2. Dòng `351` chỉ chặn `[role="dialog"], [role="alertdialog"]`; nếu sau này thêm `<Select>`/dropdown (`[role="listbox"]`) trong phiên học, bấm `Escape` đóng dropdown sẽ đồng thời thoát cả phiên học.
  3. Nhấn `Enter` khi focus ở `document.body` trên thẻ `typed` với ô nhập rỗng (`lines 389-394`) không làm gì cả, khác với nhấn `Enter` trong `<Input>` hoặc bấm `Kiểm tra` (vốn hiển thị `typedHint` và focus ô nhập).
- **Cách khắc phục**:
  1. Thêm `if (e.isComposing || e.keyCode === 229) return;` ngay đầu `onKeyDown` (sau check `dialog`/`alertdialog`, hoặc kèm `[role="listbox"]`).
  2. Trong nhánh `effectiveView === 'typed'`, gọi `submitTypedAnswer()` khi `key === 'enter'` kể cả khi `typedInput.trim().length === 0` (giữ `isInteractiveControl(e.target)` phía trên để không chặn nút `Hiện đáp án`).

##### `R2C-03` [P3] — Greek final sigma (`ΟΣ` vs `ος`) & ký tự ẩn (`\u200B`, `\u00AD`)
- **Vị trí**: `src/core/typed-answer.ts:30-32, 44-46, 134`.
- **Bằng chứng thực nghiệm (Node probe)**:
  - `checkTypedAnswer('ΟΣ', 'ος')` → `isExact: true, caseDiffers: true`.
  - `checkTypedAnswer('ΟΣ x', 'ος y')` → `[{ text: 'Ο', status: 'match' }, { text: 'Σ', status: 'wrong' }, { text: 'ς', status: 'missing' }, { text: ' ', status: 'match' }, { text: 'x', status: 'wrong' }, { text: 'y', status: 'missing' }]` (do `'Σ'.toLowerCase() === 'σ' !== 'ς'`).
  - `checkTypedAnswer('lift\u200Bforce', 'lift force')` → đánh dấu `wrong: '\u200B'` (một ô đỏ trống rỗng không nhìn thấy) và `missing: ' '`. Tương tự với soft hyphen `\u00AD` khi copy từ PDF/tài liệu kỹ thuật.
- **Cách khắc phục**: Cân nhắc loại bỏ `[\u200B-\u200D\uFEFF\u00AD]` (chỉ với ký tự định dạng vô hình, thận trọng không phá ZWJ emoji nếu cần) trong `normalizeTypedAnswer`, hoặc hiển thị nhãn rõ trong `renderDiffText`; với Greek final sigma có thể so sánh `a.toLowerCase()` sau khi chuẩn hóa `ς → σ` nếu muốn đồng nhất hoàn toàn với `isExact` (cũng có thể bổ sung case test tương ứng).

##### `R2C-04` [P3] — `CardFormModal` `resetKey` vẫn nhạy với `initialDeckId` đổi trong lúc mở
- **Vị trí**: `src/components/CardFormModal.tsx:82-84` và `src/components/CardBrowser.tsx:446`.
- **Tái hiện**: Mở modal tạo/sửa thẻ từ `CardBrowser` khi `deckFilter === 'all'`. `initialDeckId` được tính động từ `decks[0]?.id ?? ''`. Nếu một đợt `refreshBootstrap()` nền làm đổi thứ tự hoặc xóa `decks[0]`, `resetKey` đổi và xóa dữ liệu đang gõ dở (kể cả khi `editingCard !== null`, vốn bỏ qua `initialDeckId`).
- **Cách khắc phục**: Khi `editingCard !== null`, đặt `resetKey = editingCard.id`; khi tạo mới, chỉ reset khi `open` chuyển `false → true` (hoặc giữ `prevOpenRef` thay vì reset khi `initialDeckId` đổi giữa phiên nhập).

##### `R2C-05` [P3] — Tinh chỉnh UX di động `DeckDashboard` & đồng bộ hiển thị `StudySession`
- **Vị trí**: `src/components/DeckDashboard.tsx:189-225`, `src/components/StudySession.tsx:557-578, 734, 771`.
- **Chi tiết**:
  - Trên `375px`, 5 nút toolbar ở `DeckDashboard` (`Template hướng dẫn`, `File Excel mẫu`, `Nhập Excel`, `Thêm thẻ`, `Tạo bộ thẻ`) wrap an toàn không tràn ngang nhưng chiếm 2–3 hàng phía trên ribbon thống kê; có thể nhóm 2 nút tải file mẫu gọn hơn trên `< sm` nếu muốn ưu tiên hiển thị nhanh.
  - `StudySession.tsx:557-578` vẫn ghi cứng `'Ngược'` / `'Gõ từ'` / `'Tiêu chuẩn'` — nên tái sử dụng `CARD_TYPE_META` giống `CardBrowser.tsx`.
  - Khi gõ sai ở chế độ `typed`, `currentCard.term` hiển thị hai lần sát nhau (dòng `Đáp án:` ở dòng `734` và tiêu đề serif ở dòng `771`). Có thể cân nhắc ẩn bớt 1 dòng lặp nếu muốn thẻ gọn hơn.

---

### 4. Ghi chú xác minh bổ sung (`typed` focus & flow)
- Khi bấm `Enter` trong `<Input>` của chế độ `typed` để chấm điểm, `{!revealed ? <form>...</form> : null}` unmount `<Input>`, trình duyệt trả focus về `document.body` → người học bấm ngay `1`/`2`/`3`/`4`/`A`/`Z` ở nhịp tiếp theo đều hoạt động tức thì (không bị kẹt bởi `isTypingTarget`).
- Khi bấm `Again` trên thẻ duy nhất còn lại trong hàng đợi (khi `currentCardId` không đổi), `resetCardTransientState()` xóa `typedInput`/`typedResult`/`typedHint`/`revealed`, và effect auto-focus chạy lại vì `revealed` chuyển `true → false`.
- Khi `effectiveView === 'typed'` hoặc `'reverse'` và `!revealed`, cả nút loa lẫn phím tắt `A`, `formula`, `example`, `collocations`, `synonyms`, `antonyms`, `notes`, `tags` đều ẩn sạch, không lộ đáp án.

### 5. Bước tiếp theo đề xuất
Một lượt vá rất nhỏ (~10 dòng) trong `src/components/StudySession.tsx` cho **`R2C-01`** (thêm dấu cách trong `sr-only`) và **`R2C-02`** (guard `e.isComposing`/`keyCode === 229` + `[role="listbox"]` + `Enter` ô rỗng hiện `typedHint`), tùy chọn dọn thêm **`R2C-03`–`R2C-05`**, rồi chạy lại `npm run typecheck`, `npm test` và `npm run build`.


---

## Đợt Review Bổ Sung — 2026-12-24 (Dọn nhãn CardFormModal)

- **Ngày thực hiện**: 2026-12-24 (kiểm chứng độc lập `git diff -- src/components/CardFormModal.tsx` và mục `## Kế Hoạch Bổ Sung — 2026-12-24 (Dọn nhãn CardFormModal)` trong `docs/PLAN.md`)
- **Yêu cầu người dùng**: *"xóa hết mấy cái trong ngoặc () và xóa cái trước để lại thẻ phân loại thôi . Cái nghĩa tiếng việt bỏ cái \* phía sau này đi thừa thải"*
- **Phán quyết (Verdict)**: **`APPROVE`** *(0 P0 · 0 P1 · 1 P2 · 2 P3 — thay đổi nhãn bám sát 100% yêu cầu, không gây regression tới validation/Excel/state/layout; ghi nhận 1 P2 a11y có sẵn được khuyến nghị bổ sung không làm thay đổi giao diện hiển thị)*

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`.

### 1. Kết quả kiểm chứng độc lập

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| Phạm vi `git diff --name-only` & untracked | **PASS** | Chỉ 3 file modified: `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `src/components/CardFormModal.tsx` (+9/-15 dòng). Không file untracked; không chạm `src/core/types.ts`, `src/core/excel.ts`, `src/core/validation.ts`, `ImportWizard.tsx`, `scripts/`, `public/*.xlsx`, `tests/`. |
| `npm run typecheck` | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`). |
| `npm test` | **PASS (`TEST_EXIT=0`)** | **15/15 test files, 123/123 tests passed** (`10.43s`). |
| `npm run build` | **PASS (`BUILD_EXIT=0`)** | Next.js `16.5.3` (Turbopack) biên dịch thành công (`4.2s`), TypeScript `6.7s`, 25 route `ƒ (Dynamic)` hợp lệ. |
| Audit NFC, `()`, `*`, `<code>`, `Học phần` (`Node`) | **PASS** | Toàn bộ file `CardFormModal.tsx` (413 dòng) chuẩn **NFC 100%**. 13/13 `<Label>` khớp `htmlFor` ↔ `id`. 0 dấu `(` hoặc `)` trong mọi `<Label>`/`DialogTitle`/`DialogDescription`/`<p>`/`<span>` hiển thị. 0 chuỗi `Học phần`. 0 thẻ `<code>` thừa trong `<Label>`. `Nghĩa tiếng Việt` (dòng `279`) không còn `*`. |
| Quét mẫu cấm & emoji (`CardFormModal.tsx`) | **PASS** | 0 kết quả cho `any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `window.confirm`, `localStorage`, `sessionStorage`, `eval(`, `new Function`, hoặc emoji `\p{Extended_Pictographic}`. |
| Bảo toàn `CARD_FIELD_META`, Excel & validation | **PASS** | `src/core/types.ts:292,294,302` (`Phiên âm (IPA)`, `Nghĩa tiếng Việt *`, `Học phần / Thẻ phân loại`, `exportHeader`), `src/core/excel.ts:887` và `ImportWizard.tsx` giữ nguyên. `CardFormModal.tsx:131–141` vẫn chặn `!deckId`, `!cleanTerm`, `!cleanMeaning` (`'Vui lòng nhập nghĩa tiếng Việt.'`). |
| Bảo toàn state & `min-w-0` (`R1C-01`, `R2-04`) | **PASS** | `prevResetKeyRef` (`CardFormModal.tsx:77–126`) không bị đụng; `<form>` (`:185`), khung `card-formula` (`:300`) và khung xem trước KaTeX (`:311`) giữ nguyên `min-w-0`. |
| Quét chéo toàn repo | **PASS** | Không còn bất kỳ bản sao nhãn ngoặc cũ nào trong `src/` hay `tests/` ngoài `CARD_FIELD_META` có chủ đích tại `src/core/types.ts`. |

### 2. Bảng đối chiếu toàn bộ nhãn `CardFormModal.tsx` (tự kiểm từ mã nguồn)

| Dòng | `htmlFor` | Nội dung hiện tại | NFC | `()` | `*` | Khớp yêu cầu |
|------|-----------|-------------------|-----|------|-----|--------------|
| 188 | `card-deck` | `Bộ thẻ *` | Có | Không | Có | Giữ nguyên (ngoài phạm vi) |
| 204–206 | *(id `card-type-label`)* | `Loại thẻ *` | Có | Không | Có | Giữ nguyên (ngoài phạm vi) |
| 244 | `card-term` | `Thuật ngữ / Cụm từ *` | Có | Không | Có | Giữ nguyên (ngoài phạm vi) |
| 256 | `card-ipa` | `Phiên âm` | Có | Không | Không | Đã xóa `(IPA)` |
| 267 | `card-pos` | `Từ loại / Phân loại` | Có | Không | Không | Giữ nguyên |
| 279 | `card-meaning-vi` | `Nghĩa tiếng Việt` | Có | Không | Không | Đã bỏ `*` thừa |
| 290 | `card-def-en` | `Định nghĩa tiếng Anh` | Có | Không | Không | Đã xóa `(hỗ trợ KaTeX ...)` & `<code>` |
| 301 | `card-formula` | `Công thức / Phương trình` | Có | Không | Không | Đã xóa `(LaTeX / KaTeX)` |
| 319 | `card-example` | `Câu ví dụ` | Có | Không | Không | Đã xóa `(hỗ trợ đánh dấu ...)` & `<code>` |
| 330 | `card-colloc` | `Cụm từ đi kèm / Thuật ngữ liên quan` | Có | Không | Không | Đã xóa `(ngăn bằng ; hoặc \|)` |
| 341 | `card-syn` | `Đồng nghĩa` | Có | Không | Không | Đã xóa `(Synonyms)` |
| 352 | `card-ant` | `Trái nghĩa` | Có | Không | Không | Đã xóa `(Antonyms)` |
| 363 | `card-notes` | `Ghi chú / Đơn vị / Tham chiếu` | Có | Không | Không | Giữ nguyên |
| 374 | `card-tags` | `Thẻ phân loại` | Có | Không | Không | Đã xóa `Học phần / ` và `(ngăn bằng ...)` |

### 3. Lens A — Xác minh độc lập phát hiện Round 1 (`R1D-*`)

| ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|----|--------|------------|--------------------|
| `R1D-01` | P2 | **CONFIRMED / ACCEPTED BY USER REQUEST** | Đúng thực tế tại `CardFormModal.tsx:188,205,244,279` và `DialogDescription` `:180–181`: `Nghĩa tiếng Việt` không còn `*` nhưng vẫn bắt buộc ở `:139–141` và `src/core/validation.ts:260–263`. Không hoàn tác vì bám sát chỉ định trực tiếp của người dùng; bổ sung ngữ nghĩa ARIA không hiển thị được tách thành **`R2D-01`**. |
| `R1D-02` | P3 | **CONFIRMED (LOW)** | `src/core/cloze.ts:20–41` vẫn hỗ trợ `;`/`\|` cho `collocations` và `,`/`;`/`\|` cho `tags`, nhưng placeholder hiện chỉ minh họa `;` và biến mất khi gõ. Chấp nhận được theo mục tiêu tối giản hóa nhãn. |
| `R1D-03` | P3 | **CONFIRMED (DOC NIT)** | Khác biệt `CardFormModal` vs `CARD_FIELD_META` (`src/core/types.ts:292,294,302`) là đánh đổi đúng đắn để bảo vệ header Excel & `ImportWizard`. Xác nhận `docs/PLAN.md` §2/§5 (dòng `310–311`, `347`) vẫn ghi số dòng *trước khi sửa* (`303–305` → `301`, `323–325` → `319`, `336` → `330`, `347` → `341`, `358` → `352`, `369` → `363`, `380` → `374`). |

### 4. Lens B — Phát hiện độc lập vòng 2 (`R2D-*`)

*(Lưu ý: các mục dưới đây là khiếm khuyết **có sẵn từ trước**, không phải regression do diff nhãn gây ra.)*

#### `R2D-01` [P2] — Thiếu `role="alert"` cho thông báo lỗi và `aria-required` / `aria-invalid` / `aria-describedby` trên trường bắt buộc
- **Vị trí**: `src/components/CardFormModal.tsx:190, 245, 280, 398`.
- **Tái hiện & tác động**:
  1. Dòng `398`: `{error ? <p className="text-xs font-medium text-again">{error}</p> : null}` không có `role="alert"` (hay `aria-live="polite"`). Khi submit form thiếu `Nghĩa tiếng Việt` (hoặc lỗi API) — đặc biệt sau khi dấu `*` đã được bỏ khỏi nhãn `Nghĩa tiếng Việt` — trình đọc màn hình **không thông báo lỗi** và modal cuộn dài có thể che khuất dòng lỗi dưới đáy.
  2. Dòng `245` (`card-term`) và `280` (`card-meaning-vi`) chưa có `aria-required="true"`, `aria-invalid`, hay `aria-describedby` trỏ tới thông báo lỗi. Do đó người dùng trình đọc màn hình duyệt từng ô không nhận được tín hiệu trường bắt buộc trên chính `<Input>` `Nghĩa tiếng Việt`. (Dòng `190` `SelectTrigger` `card-deck` cũng tương tự.)
- **Khắc phục không đổi giao diện hiển thị (đề xuất đợt sau)**: Gắn `id="card-form-error" role="alert"` lên `<p>` dòng `398`; gắn `aria-required="true"` lên `card-term` và `card-meaning-vi` (giữ không dùng HTML5 `required` để tránh popup mặc định tiếng Anh của trình duyệt); gắn `aria-invalid` + `aria-describedby="card-form-error"` khi có lỗi tương ứng.

#### `R2D-02` [P3] — Đánh đổi gợi ý nhập liệu & số dòng cũ trong `docs/PLAN.md`
- Tổng hợp từ `R1D-02` / `R1D-03`: (a) placeholder `card-colloc` và `card-tags` chưa thể hiện ký tự phân cách phụ (`|` và `,`), gợi ý `$...$` và `{{...}}` ẩn khi bắt đầu nhập; (b) `docs/PLAN.md` §2/§5 còn số dòng trước sửa (`303–305` → `301`, `323–325` → `319`, ..., `380` → `374`). Không cần sửa mã nguồn trong đợt này.

#### `R2D-03` [P3] — Tinh chỉnh nhỏ `375px` & liên kết `<Switch>` / `DialogDescription`
- **Vị trí**: `src/components/CardFormModal.tsx:180–181, 272, 384–394`.
- **Chi tiết**:
  1. Dòng `384`: `<div className="flex items-center justify-between ...">` chưa có `gap-3` giữa khối mô tả và `<Switch>` (ở `375px`, nội dung còn `~231px`, có thể sát nút gạt khi chữ xuống dòng; `<Switch>` đã có `shrink-0` và `aria-label`, nhưng bấm vào dòng chữ chưa gạt được công tắc và mô tả chưa gắn `aria-describedby`).
  2. Dòng `272`: ở `375px`, lưới `grid-cols-2 gap-3` trong `DialogContent` (`343px - 48px = 295px` → `141.5px`/cột, vùng chữ `<input>` `~115.5px`), placeholder `"n. / law / abbr. / unit"` bị cắt nhẹ bên trong ô input (không tràn ngang trang; nhãn `Phiên âm` và `Từ loại / Phân loại` đều hiển thị đủ).
  3. Dòng `180–181`: `DialogDescription` ghi *"Chỉ Thuật ngữ và Nghĩa tiếng Việt là bắt buộc."* trong khi `Bộ thẻ *` (`:188`) cũng có validation bắt buộc ở `:131–132` (tuy luôn có giá trị mặc định khi tồn tại bộ thẻ).

### 5. Kiểm chứng WCAG 2.1 Contrast & Responsive (`CardFormModal.tsx`)

*(Tính trực tiếp từ token `src/app/globals.css`, có pha alpha trên nền cha thực tế.)*

| Cặp màu trong `CardFormModal` | Light | Dark | Trạng thái AA (`≥ 4.5:1`) |
|-------------------------------|-------|------|---------------------------|
| `Label` / `DialogTitle` / giá trị ô nhập (`ink` / `surface`) | `16.91:1` | `15.02:1` | **PASS** |
| Placeholder / `"Xem trước KaTeX:"` (`muted` / `surface`) | `6.89:1` | `6.42:1` | **PASS** |
| Tiêu đề hàng `Tạm ẩn` (`ink` / `subtle/40` trên `surface`) | `15.85:1` | `14.27:1` | **PASS** |
| Mô tả hàng `Tạm ẩn` (`muted` / `subtle/40` trên `surface`) | `6.46:1` | `6.10:1` | **PASS** |
| Radio loại thẻ đang chọn (`accent` / `accentSoft`) | `10.04:1` | `6.24:1` | **PASS** |
| Nút chính `Thêm thẻ` / `Lưu thay đổi` (`accentContrast` / `accent`) | `11.50:1` | `8.21:1` | **PASS** |
| Thông báo lỗi & lỗi cú pháp KaTeX (`again` / `surface`) | `6.47:1` | `8.67:1` | **PASS** |

- **Responsive `375px`–`1440px`**: `DialogContent` dùng `w-[calc(100vw-2rem)] max-w-2xl`, `grid-cols-2` (`minmax(0, 1fr)`) cho cặp `Phiên âm` / `Từ loại / Phân loại` và `min-w-0` trên `<form>` + `FormulaBlock` — **không có nguy cơ tràn ngang**. Việc rút gọn 9 nhãn còn làm bố cục `375px` thoáng và dễ quét hơn trước.


---

## Đợt Review Bổ Sung — 2026-12-24 (Cổng sửa lỗi & ARIA CardFormModal)

- **Ngày thực hiện**: 2026-12-24 (kiểm chứng độc lập đối kháng `git diff -- AGENTS.md src/components/CardFormModal.tsx docs/PLAN.md` sau khi khắc phục `R1E-01` và `R1E-02`)
- **Phạm vi**: `AGENTS.md` (dòng `10`, §7, §8, §9; đối chiếu bảo toàn dòng `1–9`, §1–§6 và 2 block Next.js tự sinh), `src/components/CardFormModal.tsx` (ARIA, máy trạng thái `errorField`, hàng công tắc `card-suspended`, WCAG, responsive `375px–1440px`), và `docs/PLAN.md` (`R1E-02` tại dòng `457` cùng bảng đối chiếu lịch sử).
- **Phán quyết (Verdict)**: **`APPROVE`** *(**0 P0 · 0 P1 · 0 P2 · 0 P3 cần hành động** — đủ điều kiện chuyển sang cổng `security-auditor`)*
- **Thống kê phát hiện**: **Actionable**: `0` | **Explicitly kept / deferred**: `8` mục (6 mục kế thừa + 2 quan sát mới có sẵn từ `HEAD`/ngoài phạm vi diff: `R2E-01`, `R2E-02`)

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào `docs/REVIEW_ROUND_2.md`.

### 1. Kết quả kiểm chứng độc lập

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status --short` | **PASS** | Chỉ 4 tệp modified: `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `src/components/CardFormModal.tsx` (không file untracked; `docs/REVIEW_ROUND_1.md` thuộc cổng trước). |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`exit 0`)** | 0 lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **PASS (`exit 0`)** | **15/15 test files, 123/123 tests passed** (`1.57s`). |
| `npm run build` (`next build`) | **PASS (`exit 0`)** | Next.js `16.5.3` (Turbopack) biên dịch thành công (`968ms`), TypeScript `1728ms`, 25 route `ƒ (Dynamic)` + `ƒ Proxy (Middleware)`. |
| `AGENTS.md` byte-diff vs `HEAD` | **PASS** | Dòng `1–9`: khớp 100%; §1–§6 (`11–159`): khớp 100%; 2 block `BEGIN:nextjs-agent-rules` và `BEGIN:nextjs-agent-upgrade`: khớp 100%. Toàn tệp chuẩn **NFC**. |
| `CardFormModal.tsx` nhãn & mẫu cấm | **PASS** | **13/13** thẻ `<Label>` khớp **byte-for-byte** với `HEAD` (`Nghĩa tiếng Việt` không có `*`, không còn `(...)` hay `Học phần`). Toàn tệp chuẩn **NFC**. **0** kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `console.`, HTML5 `required`, `aria-invalid="false"`, emoji `\p{Extended_Pictographic}`. |
| Radix UI forwarding (`node_modules`) | **PASS** | `@radix-ui/react-select@2.5.1` truyền `...triggerProps` **sau** `"aria-required": context.required` trên `<button type="button" role="combobox">`. `@radix-ui/react-switch@1.4.6` truyền `...switchProps` (`id`, `aria-describedby`) **chỉ** lên `SwitchTrigger` (`<button type="button" role="switch">`), **không** đẩy xuống `SwitchBubbleInput` (chỉ nhận `__scopeSwitch`) → 0 trùng `id`, 0 rò rỉ `aria-describedby`. |
| Luồng bàn phím, `DialogHeader` & `errorField` | **PASS** | `DialogHeader` dùng `flex flex-col gap-1.5` (không còn `space-y-1.5` gây lệch khoảng trống với `<DialogDescription className="sr-only">`). `SelectTrigger` (`card-deck`) không nhận HTML5 `required` trên `<Select>` gốc nên giữ nguyên thông báo lỗi tiếng Việt; `Switch` có `type="button"` và bấm `<label htmlFor="card-suspended">` chỉ gạt công tắc, không submit form; `Esc` khi `Select` mở đóng dropdown trước mà không đóng `Dialog` (hành vi chuẩn Radix). Cả 9 điểm cập nhật `error`/`errorField` (`useEffect` reset `:89–90`, 3 nhánh `handleSubmit` `:135–149`, hợp lệ `:151–153`, `catch` API `:176–179`, 3 handler sửa đúng ô `:200–206, :271–277, :315–321`) đồng bộ tuyệt đối — 0 ID `aria-describedby` treo, 0 gắn sai `aria-invalid` khi API ném lỗi. |
| WCAG 2.1 Contrast (tính trực tiếp) | **PASS** | Thông báo lỗi `text-again` / `surface`: **Light `6.47:1` · Dark `8.67:1`**. Nhãn hàng công tắc `text-ink` / `subtle/40` trên `surface`: **Light `15.82:1` · Dark `14.32:1`**. Mô tả `text-muted` / `subtle/40` trên `surface`: **Light `6.45:1` · Dark `6.12:1`**. Vòng focus `ring` / `surface`: **Light `11.50:1` · Dark `7.30:1`**. Track bật `accent` / thumb `surface`: **Light `11.50:1` · Dark `7.30:1`**. *(Xem `R2E-01` về track/viền tắt có sẵn trong primitive `switch.tsx`.)* |
| Responsive `375px–1440px` | **PASS** | Hàng công tắc `card-suspended` có `gap-3` và khối chữ `min-w-0` (`375 - 32 - 48 - 28 - 36 - 12 = 219px` khả dụng cho tiêu đề + mô tả, xuống dòng gọn không tràn). `<form>` và vùng xem trước KaTeX giữ `min-w-0`. |

### 2. Xác minh bản vá Round 1 (`R1E-01`, `R1E-02`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|-------|--------|------------|--------------------|
| `R1E-01` | P3 | **VERIFIED FIXED** | `AGENTS.md` thống nhất hoàn toàn thứ tự `planner → coder (+ tester) → reviewer-1 → [sửa hết mục cần hành động + exit 0] → reviewer-2 → [sửa hết mục cần hành động + exit 0] → security-auditor → [sửa Critical/High & Medium cần hành động + exit 0] → changelog-writer` tại **dòng `10`**, **§7 (`:160–167`)**, **§8 (`:174, :177, :179–182`)**, và **§9 (`:190–191`)**. Mục `5. reviewer-2` (`:180`) nêu rõ *"sau khi vòng 1 đã sửa và kiểm chứng xong"*, mục `6. security-auditor` (`:181`) nêu rõ *"Sau khi vòng 2 đã sửa và kiểm chứng xong"*, mục `7. changelog-writer` (`:182`) nêu rõ *"Sau khi cả 2 vòng review và kiểm toán bảo mật đều đã khép kín"*. Dòng `1–9`, §1–§6 và 2 block Next.js tự sinh khớp byte-for-byte với `HEAD`. |
| `R1E-02` | P3 | **VERIFIED FIXED** | `docs/PLAN.md:457` đã sửa chính xác thành `` `R2D-03(2)` (placeholder `card-pos` ở `375px`) ``, khớp với thực tế là `R2D-03(1)` (hàng `card-suspended`) và `R2D-03(3)` (`DialogDescription`) đã được khắc phục trong đợt này. Toàn bộ 4 dòng tại `docs/PLAN.md` §4 (`:454–457`) đều có đủ mã ID, lý do và nguồn quyết định. |

### 3. Phát hiện CẦN HÀNH ĐỘNG (phải sửa trước `security-auditor`)

*Không có phát hiện cần hành động (**0 P0 · 0 P1 · 0 P2 · 0 P3**).* Đủ điều kiện chuyển sang cổng **`security-auditor`**.

### 4. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `security-auditor`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1D-01` (dấu `*` thị giác) | P2 | Không khôi phục dấu `*` sau `Nghĩa tiếng Việt`; đã bù trừ hoàn toàn ngữ nghĩa trợ năng qua `aria-required="true"`, `aria-invalid`, `aria-describedby`, `role="alert"`, và `DialogDescription`. | Yêu cầu trực tiếp của người dùng (*"bỏ cái \* phía sau này đi thừa thải"*) |
| `R1D-02` / `R2D-02(a)` | P3 | Không thêm lại gợi ý trong ngoặc `(...)` / `$...$` / `{{...}}` trên `<Label>` để giữ form gọn thoáng. | Yêu cầu trực tiếp của người dùng (*"xóa hết mấy cái trong ngoặc ()"*) |
| `R1D-03` (chênh nhãn vs `CARD_FIELD_META`) | P3 | Giữ nguyên `CARD_FIELD_META` trong `src/core/types.ts` để bảo toàn header xuất/nhập Excel, `ImportWizard` và 2 file `.xlsx` mẫu. | Quyết định kiến trúc đã chốt tại `docs/PLAN.md` |
| `R2D-03(2)` (placeholder `card-pos` ở `375px`) | P3 | Placeholder `"n. / law / abbr. / unit"` chỉ cắt nhẹ bên trong `<input>` cột hẹp ở `375px` (không tràn trang, cả 2 nhãn vẫn đủ chữ). | Ngoài phạm vi đợt ARIA không đổi giao diện (`docs/PLAN.md` §4) |
| `R1E-03` (`useEffect` fallback `decks` tại `CardFormModal.tsx:125–128`) | P3 | Nhánh gán `deckId` khi `decks` nạp trễ không xóa `errorField === 'deck'`; cả `CardBrowser.tsx:212` và `DeckDashboard.tsx:217` đều `disabled={decks.length === 0}` nên không kích hoạt được qua UI hiện tại. | YAGNI / ngoài phạm vi (`docs/REVIEW_ROUND_1.md` §3) |
| `R1E-04` (bấm Submit lặp lại cùng lỗi / không tự `.focus()` ô lỗi / `Loại thẻ *` không có `aria-required`) | P3 | Giữ nguyên node `role="alert"` khi bấm Submit 2 lần cùng thông báo (đã chấp nhận tại `docs/PLAN.md` `CFM-A11Y-02`); `cardType` luôn mặc định `'basic'` và không thể xóa rỗng nên `DialogDescription` chỉ liệt kê đúng 3 trường kiểm tra trong `handleSubmit`. | YAGNI / phạm vi `docs/PLAN.md` §3 & §5 |
| `R2E-01` *(mới ghi nhận, có sẵn)* — tương phản track/viền `<Switch>` khi tắt (`src/components/ui/switch.tsx:13`) | P3 | Khi `checked=false`, `bg-subtle` vs thumb `bg-surface` đạt **`1.18:1`** (sáng) / **`1.14:1`** (tối), `border-line` vs nền hàng `bg-subtle/40` đạt **`1.23:1`** (sáng) / **`1.20:1`** (tối), dưới khuyến nghị WCAG 1.4.11 (`3:1`) cho ranh giới control. Tuy nhiên `src/components/ui/switch.tsx` là primitive dùng chung **có sẵn từ `HEAD` và nằm ngoài phạm vi sửa** (cấm sửa trong `docs/PLAN.md` §1); nên tách thành đợt tinh chỉnh UI primitive riêng (ví dụ dùng `border-muted` / `bg-line` khi tắt). | Ngoài phạm vi đợt ARIA không đổi giao diện (`docs/PLAN.md` §1 — không sửa `src/components/ui/*`) |
| `R2E-02` *(mới ghi nhận, có sẵn)* — thứ tự liệt kê tên file báo cáo tại `AGENTS.md:189` | P3 | Dòng `189` liệt kê `docs/SECURITY_AUDIT.md` trước `docs/REVIEW_ROUND_2.md` trong danh sách tệp bàn giao (kế thừa từ `HEAD`). Không mâu thuẫn với thứ tự cổng bắt buộc vì ngay dòng `190` (§9) cùng §7 và §8 đều chốt rõ `reviewer-1 → reviewer-2 → security-auditor → changelog-writer`. | Ngoài phạm vi sửa đổi cần thiết (thuần thẩm mỹ danh sách tệp có sẵn, không ảnh hưởng quy trình) |


---

## Đợt Review Bổ Sung — 2026-12-25 (Nâng cấp màu sắc Heatmap chuỗi học)

- **Ngày thực hiện**: 2026-12-25 (kiểm chứng độc lập đối kháng `git diff -- src/app/globals.css src/components/ReviewHeatmap.tsx docs/PLAN.md`)
- **Phạm vi**: Đối chiếu thay đổi với `AGENTS.md`, `docs/PLAN.md` (§1–§6 đợt 2026-12-25), `docs/REVIEW_ROUND_1.md` (`R1F-01..05`), và phản hồi người dùng (*"đoạn này từng ô cho steak nên thêm màu sắc vào chứ nhỉ. Tôi thấy hơi tối"*).
- **Phán quyết (Verdict)**: **`APPROVE`** *(**0 P0 · 0 P1 · 0 P2 · 0 P3 cần hành động** — đủ điều kiện chuyển sang cổng `security-auditor`)*
- **Thống kê phát hiện**: **Actionable**: `0` | **Explicitly kept / deferred**: `8` mục P3 (`R1F-01..05` kế thừa + `R2F-01..03` mới ghi nhận ở mức tinh chỉnh/tài liệu, kèm 1 đính chính nhỏ cho mô tả legend ở Round 1)

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào `docs/REVIEW_ROUND_2.md`.

### 1. Kết quả lệnh kiểm chứng & stress-test độc lập

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status` & phạm vi diff | **PASS** | Chỉ 4 tệp modified: `src/app/globals.css` (+18/-9), `src/components/ReviewHeatmap.tsx` (+59/-31), `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md` (cổng trước); 0 file untracked. Quét toàn bộ `src/` xác nhận `--heat-*` / `ReviewHeatmap` chỉ được dùng trong `globals.css`, `ReviewHeatmap.tsx`, và `DeckDashboard.tsx` (không bleed sang class khác). |
| `npm run typecheck` | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`). |
| `npm test` | **PASS (`TEST_EXIT=0`)** | **15/15 test files, 123/123 tests passed** (`1.09s`), gồm `STA-03` (`tests/stats.test.ts:70`) và `STA-E03` (`tests/edge-cases.test.ts:967`). |
| `npm run build` | **PASS (`BUILD_EXIT=0`)** | Next.js `16.5.3` (Turbopack) compiled `622ms`, TypeScript `1328ms`, 25 route `ƒ (Dynamic)` + `ƒ Proxy (Middleware)`. |
| NFC, BOM, mẫu cấm & 0 inline hex | **PASS** | `globals.css`, `ReviewHeatmap.tsx`, `docs/PLAN.md`: **NFC 100%, không BOM**. `ReviewHeatmap.tsx`: **0** mã `#hex`, **0** `any`/`@ts-ignore`/`@ts-expect-error`/`as unknown as`/`dangerouslySetInnerHTML`/`innerHTML`/`eval`/`new Function`/`console.*`/emoji `\p{Extended_Pictographic}`. |
| Tailwind v4 CSS bundle (`.next/static/chunks/1nzp1q8_j7hrl.css`, `68.865` bytes) | **PASS** | Phát sinh đủ `.bg-heat-0..4` (`background-color:var(--heat-N)`), `.border-heat-0-border`, `.border-transparent`, `.rounded-\[2\.5px\]`, cả 8 biến `--heat-*` trong `:root` lẫn `.dark`, không override `background-clip`. *(Ghi chú: `--color-heat-0`, `--color-heat-0-border`, `--color-heat-future-border`, `--color-heat-today-ring` được emit ở khối `@theme inline`; `--color-heat-1..4` được Tailwind v4 lược khỏi `:root` vì `.bg-heat-1..4` trỏ thẳng `var(--heat-1..4)` — hoạt động bình thường.)* |
| View Transitions & `prefers-reduced-motion` | **PASS** | `git diff -- src/app/globals.css` chỉ chạm dòng `31–33`, `84–90`, `117–124`. Built CSS giữ nguyên `::view-transition-{group,old,new}(root)` (`180ms cubic-bezier(.22,1,.36,1)`), `html.theme-transitioning` chỉ transition `background-color, color` (trình duyệt có View Transitions cross-fade cả SVG heatmap mượt; fallback không hỗ trợ View Transitions đổi màu ô SVG tức thì như thiết kế sẵn ở `R2B-06`), và `@media (prefers-reduced-motion:reduce)` tắt toàn bộ animation (`animation:none!important`). `useLexiconApi.ts:140–206` có `skipTransition()` và `resolvedThemeRef` chống snap-back. |
| Độ tương phản, `ΔE76`/`ΔE2000` & CVD (Machado 2009) | **PASS (kèm ghi nhận `R1F-03`, `R2F-01`)** | Tự tính độc lập bằng Node khớp 100% số liệu `L`/`ΔL`/`CR`/`ΔE76` trong `docs/PLAN.md` §3.B–C. **Dark**: `0→1` `CR = 1.95:1`, `ΔE76 = 44.7`, `ΔE2000 = 29.7` (CVD: protan `2.03:1`/`35.3`, deuter `1.89:1`/`29.5`, tritan `1.95:1`/`26.8`); bậc `1→2→3→4` đơn điệu tăng (`0.0959→0.2178→0.4221→0.6554`), `ΔE2000 = 16.7 / 15.1 / 10.8` (CVD `1.47–1.86:1`). **Light**: đơn điệu giảm (`1.0000→0.7942→0.6632→0.4363→0.2049→0.0733`), `0→1` `ΔE76 = 32.5`, `ΔE2000 = 21.9`, `CR = 1.18:1` (xem `R1F-03`/`R2F-01` về CVD Light). Chữ phụ `text-secondary`/`surface`: `6.42:1` tối / `6.89:1` sáng. |
| Vòng `isToday` trên `level 0` & `level 4` (tính cả pixel anti-aliasing `1× DPR`) | **PASS** | Đã vá lỗi nghiêm trọng của `HEAD` (vòng cũ `1.00:1` trên `level 4`). Dù tương phản trực tiếp vòng↔`heat-4` là `1.36:1` (tối, CVD `1.28–1.42:1`) / `1.99:1` (sáng, CVD `1.92–2.09:1`), hào quang `--bg-surface` `0.75px` tạo pixel trung gian `[38..39]` (`75% surface + 25% ring`: `#4e555c` tối / `#c6c7c8` sáng) đạt **`5.08:1` / `5.03:1`** so với `heat-4` và **`6.90:1` / `9.99:1`** so với vòng (`15.02:1` / `16.91:1` ở mép ngoài với `surface`). Trên `level 0`, vòng↔fill đạt `12.80:1` (tối) / `13.60:1` (sáng) và cách mép ngoài `heat-0-border` `0.375px`. |
| Viền nét đứt `isFuture` | **PASS (kèm ghi nhận `R2F-02`)** | Danh nghĩa vs `surface`: **Dark `3.04:1`** (protan `3.12`, **deuter `2.99`**, tritan `3.05`); **Light `3.03:1`** (protan `3.08`, deuter `3.00`, tritan `3.04`) — cải thiện mạnh so với cũ (`1.26:1` / `1.32:1`). Lưu ý anti-aliasing ở `1× DPR` được ghi nhận tại `R2F-02`. |
| Edge cases `ReviewHeatmap.tsx` | **PASS** | `days = []` → `weeksCount = 0`, `svgWidth = 28`, `svgHeight = 129` (đủ chỗ cho nhãn thứ `~10.8px`, không âm/vỡ); tuần lẻ (`1`, `5`, `8` ngày) dựng gọn top→down T2–CN; `isToday && isFuture` bị chặn vẽ vòng (`day.isToday && !day.isFuture`), tooltip `"chưa tới"`; `isToday` ở cả 4 góc `(col=0/11, row=0/6)` nằm gọn `[21.75..238.25, 0.75..127.25]` trong `[0..240, 0..129]` (không cắt viền); `count` lớn (`99999`) clamp `level = 4`, không tràn bố cục; `375px` (`375 - 32 - 40 - 2 = 301px` thực tế) dư `61px` so với `240px`; `1440px` (`1062px` thực tế) giữ nguyên tỷ lệ ô vuông left-aligned; `role="img"` + `aria-label` + `<title>` không bị vòng `isToday` (`pointerEvents="none"`, `aria-hidden="true"`) cản trở. |
| **Đính chính mô tả legend (so với Round 1)** | **PASS** | Round 1 viết cả 5 ô legend có *"vùng fill `10×10px`"*. Thực tế trong CSS bundle, `background-clip` không bị ghi đè nên mặc định là **`border-box`**: ở bậc `1..4` (`border border-transparent`), màu nền vẽ phủ cả dưới viền trong suốt nên **khối màu hiển thị là `12×12px`**, khớp chính xác khung ngoài `12×12px` của bậc `0` (`border border-heat-0-border`, fill trong `10×10px` + viền `1px`) với khoảng cách đều `6px` (`gap-1.5`). Đây là hành vi đúng và đẹp hơn Round 1 mô tả. |
| Nhất quán `docs/PLAN.md` | **PASS (kèm ghi nhận `R2F-03`)** | Toàn bộ 8 token × 2 mode, `L`/`ΔL`/`CR`/`ΔE76`, `ΔE` vs `--rating-good` (`7.1` sáng / `3.7` tối), `old` metrics (`1.37:1`, `ΔE = 14.3`, `ΔL = 0.0273`), tham chiếu `STA-03`/`STA-E03`, và phạm vi đúng 2 tệp mã nguồn đều khớp thực tế. Có 5 chi tiết nhỏ được ghi nhận ở `R2F-03`. |

### 2. Xác minh độc lập 5 mục Round 1 (`R1F-01..05`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|-------|--------|------------|--------------------|
| `R1F-01` | P3 | **VERIFIED DEFERRED** | `ReviewHeatmap.tsx:45`: `padTop = 3` → khe trên vòng `isToday` hàng `0` là `0.75px` (`> 0`, không cắt biên) so với `1.75px` ở đáy/phải. Đúng là chỉ là tinh chỉnh đối xứng tùy chọn. |
| `R1F-02` | P3 | **VERIFIED DEFERRED** | `ReviewHeatmap.tsx:137–138`: `rx={4} ry={4}` lệch `0.5px` so với bán kính đồng tâm `4.5`; không nhận thấy ở cỡ `14px`. |
| `R1F-03` | P3 | **VERIFIED DEFERRED (bổ sung số liệu `R2F-01`)** | Light Mode `heat-0` (`#ebe6dc`) vs `heat-1` (`#9fe4b8`) có `CR = 1.18:1` (giảm nhẹ so với `1.24:1` cũ), `ΔE76 = 32.5`, `ΔE2000 = 21.9`; dưới CVD Machado 2009 giảm còn `1.12:1` (protan) / `1.23:1` (deuter) / `1.19:1` (tritan) và viền `heat-0-border` vs `heat-1` sát `1.02–1.12:1`. Được bù bằng tín hiệu phi màu (chỉ bậc `0` có viền) và giữ đúng bảng màu mint sáng đã chốt tại `docs/PLAN.md` §3. |
| `R1F-04` | P3 | **VERIFIED DEFERRED** | `ReviewHeatmap.tsx:83`: `<svg className="block max-w-full">` chưa kèm `h-auto`. An toàn từ `320px` trở lên với `12` tuần (`240px`); chỉ phát sinh letterbox dọc nếu truyền `days` dài (vd. `52` tuần = `960px`) vào khung `< 960px`. |
| `R1F-05` | P3 | **VERIFIED DEFERRED** | Vitest chạy môi trường `node` (không cài `jsdom`/`@testing-library/react`), logic dữ liệu `buildHeatmapSeries`/`getHeatLevel` đã được phủ bởi `STA-03` và `STA-E03`. |

### 3. Phát hiện CẦN HÀNH ĐỘNG (phải sửa trước `security-auditor`)

*Không có phát hiện cần hành động (**0 P0 · 0 P1 · 0 P2 · 0 P3**).* Đủ điều kiện chuyển sang cổng **`security-auditor`**.

### 4. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `security-auditor`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1F-01` (`padTop = 3` lệch `1px` so với `padBottom`/`padRight = 4`, `ReviewHeatmap.tsx:45`) | P3 | Không cắt biên (`0.75px > 0`); giữ nguyên để khớp `docs/PLAN.md` §4. | Phạm vi đã chốt tại `docs/PLAN.md` §4 / YAGNI |
| `R1F-02` (`rx={4}` vs `4.5` trên vòng `isToday`, `ReviewHeatmap.tsx:137–138`) | P3 | Chênh `0.5px` không nhìn thấy rõ ở `14px`; giữ nguyên để khớp `docs/PLAN.md` §4. | Phạm vi đã chốt tại `docs/PLAN.md` §4 / YAGNI |
| `R1F-03` (Light Mode `heat-0` vs `heat-1` `CR = 1.18:1`) | P3 | Giữ sắc xanh ngọc sáng đúng bảng màu đã duyệt (`ΔE76 = 32.5`, `ΔE2000 = 21.9`), bù bằng viền `heat-0-border` chỉ gắn trên bậc `0`; Dark Mode (nền phản hồi người dùng) đạt `1.95:1` / `ΔE76 = 44.7`. | Thiết kế đã chốt tại `docs/PLAN.md` §3 |
| `R1F-04` (`<svg className="block max-w-full">` thiếu `h-auto`, `ReviewHeatmap.tsx:83`) | P3 | Với `12` tuần (`240px`), SVG không bao giờ co ở viewport `320px–1440px`. | Ngoài phạm vi / YAGNI |
| `R1F-05` (thiếu DOM unit test cho `ReviewHeatmap.tsx`) | P3 | Giữ nguyên dependency tối giản (`node` Vitest, không thêm `jsdom`/`@testing-library/react`). | `AGENTS.md` §1 & `docs/PLAN.md` §1 |
| `R2F-01` *(mới ghi nhận)* — Light Mode `heat-0-border` vs `heat-1` dưới CVD Machado 2009 (`1.02:1` deuter / `1.12:1` protan / `1.06:1` tritan) & Dark Mode `3→4` `ΔE2000 = 10.8` | P3 | Gắn liền với bảng màu đã chốt: người dùng deuter/protan ở Light Mode vẫn phân biệt ô trống qua sự hiện diện của viền + bố cục hàng cột (và Dark Mode `3→4` `ΔE2000 = 10.8` vẫn cao hơn nhiều ngưỡng `JND ≈ 2.3`, CVD `1.47–1.52:1`). Nếu sau này tối ưu thêm khả năng tiếp cận Light Mode cho CVD, có thể hạ nhẹ độ sáng `--heat-1` sáng (vd. `#86dca7`). | Bảng màu đã chốt tại `docs/PLAN.md` §3 / YAGNI |
| `R2F-02` *(mới ghi nhận)* — `isFuture` dashed border: Dark deuter `2.99:1` & hiệu ứng anti-aliasing `1× DPR` (`1.70:1` tối / `1.65:1` sáng) | P3 | Ô `isFuture` chỉ là chỉ báo lịch không tương tác (`chưa tới`), đạt ngưỡng danh nghĩa WCAG 1.4.11 ở thị lực thường (`3.04:1` tối / `3.03:1` sáng) và nét sắc đầy đủ trên màn hình `2× DPR`. Anti-aliasing chỉ xảy ra vì `<rect strokeWidth={1}>` nằm trên tọa độ nguyên ở `1× DPR`; có thể tinh chỉnh ở đợt sau (dịch `+0.5px` và làm sáng nhẹ `#586c81` → `#5f758a`). | Phạm vi đã chốt tại `docs/PLAN.md` §3–§4 / YAGNI |
| `R2F-03` *(mới ghi nhận)* — 5 chi tiết nhỏ tài liệu & pre-existing UX: (1) `docs/PLAN.md:610–611` chưa trừ `2px` viền card (`301px`/`1062px` thay vì `303px`/`1064px`); (2) `docs/PLAN.md:587` chưa ghi nhánh guard `weeksCount > 0` tại `ReviewHeatmap.tsx:48–49`; (3) `docs/PLAN.md:550–578` dùng `ΔE76` thay vì `ΔE2000` (bậc Dark `3→4` hẹp hơn theo `ΔE2000`); (4) `ReviewHeatmap.tsx:58,60,82` hardcode `"12 tuần"` & `count` không format dấu nghìn & tooltip `<title>` chưa truy cập được bằng bàn phím/cảm ứng (pre-existing từ `HEAD`); (5) `PLAN.md:606` nói viền legend khớp 1:1 SVG dù SVG bậc `0` dùng `0.75px` centered (`14.75px`) còn legend dùng `1px border-box` (`12px`). | P3 | Thuần tài liệu / hành vi kế thừa từ `HEAD`, không ảnh hưởng chức năng, bố cục hay độ chính xác của mã nguồn (`DeckDashboard` luôn gọi `weeks = 12`). | Ngoài phạm vi đợt nâng cấp màu / YAGNI |

*(Lưu ý kiểm chứng cuối: bước kiểm tra trực quan trên trình duyệt thực tại `1440px` và `375px` ở cả Dark/Light Mode theo `docs/PLAN.md` §6.4 nằm ngoài phạm vi CLI review tĩnh; khuyến nghị mở app kiểm mắt nhanh trước khi chốt phát hành và tiếp tục cổng `security-auditor` → `changelog-writer`.)*


---

## Đợt Review Bổ Sung — 2026-12-25 (Xóa formula/example/notes/Cloze & quy tắc commit/changelog)

- **Ngày thực hiện**: 2026-12-25 (kiểm chứng đối kháng độc lập toàn bộ uncommitted diff sau khi sửa `R1G-01`, `R1G-02`)
- **Phạm vi**: `src/` (gỡ `formula`, `FormulaBlock`, `example`, `notes`, `cloze`, `ClozeText`; thêm `src/core/text.ts`; `StudySession.tsx`, `CardFormModal.tsx`, `CardBrowser.tsx`, `SettingsModal.tsx`, `ImportWizard.tsx`, `MathText.tsx`; SQLite `migrateLegacySchema`; Supabase mappers & repository), `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql`, `scripts/generate-sample-xlsx.mjs`, `scripts/generate-template-xlsx.mjs`, 2 file `.xlsx` 9 cột trong `public/`, `tests/`, `AGENTS.md`, `changes/README.md`.
- **Phán quyết (Verdict)**: **`APPROVE`** *(**0 P0 · 0 P1 · 0 P2 · 0 P3 cần hành động** — đủ điều kiện chuyển thẳng sang cổng `security-auditor`)*
- **Thống kê phát hiện**: **Actionable**: `0` | **Explicitly kept / deferred**: `9` mục P3 (`R1G-03..08` kế thừa + `R2G-01..03` quan sát mới có sẵn/ngoài phạm vi)

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `scripts/`, `supabase/`, `public/`, `AGENTS.md`, `CHANGELOG.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md`.

### 1. Kết quả lệnh kiểm chứng & probe độc lập

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`exit 0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (`exit 0`)** | **15/15 test files, 114/114 tests passed** (`1.28s`), gồm `text.test.ts` (3), `math.test.ts` (4), `excel.test.ts` (9, có `XLS-10`), `repository.test.ts` (8, có `REP-08`), `validation.test.ts` (6, có `DEL-02`), `supabase-helpers.test.ts` (5), `edge-cases.test.ts` (26), `fixes-regression.test.ts` (11), `api-integration.test.ts` (6). |
| `npm run build` (`next build`) | **PASS (`exit 0`)** | Next.js `16.5.3` (Turbopack) compiled `813ms`, TypeScript `1546ms`, 25 route `ƒ (Dynamic)` + `ƒ Proxy (Middleware)`. |
| Xóa tệp & quét tham chiếu sót | **PASS** | `src/core/cloze.ts`, `src/components/ClozeText.tsx`, `tests/cloze.test.ts` đều `exists: false`. Toàn bộ consumer đã chuyển sang `@/core/text`. `git grep` không còn tham chiếu code sót tới `formula`/`example`/`notes`/`cloze`/`FormulaBlock`/`ClozeText`/`12 cột`/`12/12` (ngoài migration, coercion v1 backup, chống formula injection và chuỗi vô hại). |
| Quét mẫu cấm & độ thuần `src/core/` | **PASS** | 0 kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `document.cookie`, `_blank`; 0 import React/DOM/`next/*`/`node:sqlite` trong `src/core/`. |
| Kiểm tra UI / UX / A11y / Responsive `375px` | **PASS** | **`StudySession.tsx`**: 3 chế độ (`Theo thẻ`, `Đảo chiều`, `Gõ từ`) bọc `flex-wrap` không tràn ngang `375px`; thẻ trống không có `collocations`/`synonyms`/`antonyms`/`tags` không vẽ hộp phụ rỗng (dòng `795–857`, kể cả khi chuỗi chỉ chứa `; \| `); chống lộ đáp án giữ nguyên (ẩn nút loa & chặn phím `A` khi `effectiveView !== 'standard' && !revealed`, ẩn `term`/`ipa` trước reveal); guard `[role="dialog"], [role="alertdialog"], [role="listbox"]` và `e.isComposing \|\| e.keyCode === 229` đầy đủ; `Esc` hoạt động cả trong `<Input>`. **`CardFormModal.tsx`**: 9 trường chia lưới 2 cột gọn gàng, không lỗ trống, giữ `min-w-0` trên `<form>` và toàn bộ `errorField`/`aria-*`/`role="alert"`. **`SettingsModal.tsx`**: 3 `<Select>` giữ nguyên `sm:grid-cols-3`, `Chế độ mặc định` có 2 mục (`standard`/`reverse`), không lỗ trống. **`CardBrowser.tsx`**: bỏ icon/badge `Sigma`, placeholder cập nhật khớp 9 trường tìm kiếm ở cả SQLite lẫn Supabase repo. **`ImportWizard.tsx`**: dòng `476` cập nhật `"Ghi đè nghĩa/định nghĩa..."`. **`MathText.tsx`**: bỏ `FormulaBlock`, giữ `trust: false`, `throwOnError: false`, `errorColor: 'var(--rating-again)'`, `maxSize: 10`, `maxExpand: 100`, `hasForbiddenLatexMacro`. |
| WCAG Contrast (token không đổi) | **PASS** | Light: `ink`/`surface` `16.91:1`, `muted`/`surface` `6.89:1`, `again`/`surface` `6.47:1`. Dark: `ink`/`surface` `15.02:1`, `muted`/`surface` `6.42:1`, `again`/`surface` `8.67:1`. |
| SQLite `migrateLegacySchema()` probe thực tế (SQLite `3.54.1`) | **PASS** | Chạy `openLexiconDatabase` trên thư mục tạm (đã dọn sạch): **Case A** (DB WAL thiếu `example`/`notes` nhưng còn `formula`, có sẵn `card_type='typed'`, `settings` strict, `review_logs` có FK + `PRAGMA foreign_keys = ON`): drop sạch `formula` còn 24 cột, `fkCheck: []`, giữ nguyên `card_type`, `settings`, `review_logs`. **Case B** (bảng `settings` rỗng + `CHECK` chứa `'cloze'`): rebuild sạch, chèn mặc định `id=1`, chặn `'cloze'`. **Case C** (mở lại DB đã migrate): idempotent. **Case D** (`settings` chứa `'reverse'` + hạn mức tùy chỉnh `42`/`333` + `en-US` + `system`): bảo toàn 100%. |
| Supabase migration `20261225000000_drop_formula_example_notes_cloze.sql` | **PASS** | Cả 4 RPC (`ensure_seeded_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`) insert đúng **25** cột vào `public.cards` (giữ `card_type`, 0 tham chiếu `formula`/`example`/`notes`), giữ `security invoker`, `set search_path = ''`, và chữ ký `revoke`/`grant` khớp byte-for-byte với `20261224172000`. `commit_import_tx` `UPDATE` giữ `card_type` qua `coalesce(nullif(u->>'cardType', ''), target.card_type)` và khóa `target.user_id = v_uid`. `restore_backup_tx` khớp `review_logs` **18:18** và `settings` **6:6**. Block `DO $$` drop động mọi `CHECK` khớp `ilike '%default_study_mode%'` trên `'public.settings'::regclass` bằng `format('... %I', r.conname)` sau khi ép `'cloze' → 'standard'`, idempotent khi chạy lại. |
| 2 file `.xlsx` 9 cột & KaTeX parse probe | **PASS** | `public/mau-tu-vung-co-khi-hang-khong.xlsx` (`32,123` bytes): 2 sheet (`15 + 10 = 25` dòng × 9 cột), 0 công thức Excel, 0 `{{cloze}}`, NFC 100%. `public/mau-nhap-the-huong-dan.xlsx` (`15,687` bytes): `Hướng dẫn` 30 dòng × 4 cột (17 merge khớp dòng, ghi rõ `9/9 cột`, bỏ hết Cloze/12 cột), `Nhập thẻ tại đây` 3 dòng ví dụ × 9 cột, 0 công thức Excel, NFC 100%. Parse KaTeX thực tế trên toàn bộ **16** thẻ seed + **25** dòng file mẫu + **3** dòng template: **0 lỗi cú pháp, 0 macro cấm, 0 dấu `$` lẻ**. Upload file 12 cột cũ kiểm chứng qua `XLS-10` (3 cột cũ map `null`, bỏ qua sạch). |
| `defaultMode` runtime & backup cũ | **PASS** | `StudyMode = 'standard' \| 'reverse'`. Cả `mapSettingsRow` (`src/server/repository.ts:174`) lẫn `mapPgSettingsRow` (`src/server/supabase-mappers.ts:169`) đều ép `'cloze'` hoặc giá trị lạ về `'standard'`. `validateAppState` (`DEL-02`) chặn `__proto__` lồng bên trong trường cũ `notes` rồi mới bỏ 3 trường cũ và ép `'cloze' → 'standard'`; `validateSettingsPatch` giữ strict `400` cho `'cloze'`. |
| `AGENTS.md` & `changes/README.md` | **PASS** | Quy tắc commit (`1 task = 1 atomic commit`, Conventional Commits `≤ 72` ký tự, push & chờ `READY` trước khi `DROP COLUMN`), `changes/` (4 mục ngắn, `~25–40` dòng) và `CHANGELOG.md` (bullet ngắn hướng người dùng) rõ ràng, không mâu thuẫn. `R2E-02` đã sửa (`AGENTS.md:33,189`). Cả 2 block Next.js tự sinh (`BEGIN:nextjs-agent-rules`, `BEGIN:nextjs-agent-upgrade`) khớp **byte-for-byte** với `HEAD`. Cả 2 file chuẩn NFC; `changes/README.md` giữ đủ **11/11** liên kết lịch sử và tất cả đều tồn tại. |
| Đối chiếu test diffs | **PASS** | Không có assertion hồi quy nào bị nới lỏng trái phép: `api-integration.test.ts` chuyển vector formula injection sang `collocations` và `tags`, kiểm tra đủ 9 cột ánh xạ và cập nhật `definitionEn`; `fixes-regression.test.ts` giữ kiểm tra `hasForbiddenLatexMacro` trên KaTeX nội tuyến trong `seed.cards`. |

### 2. Xác minh bản vá Round 1 (`R1G-01`, `R1G-02`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|-------|--------|------------|--------------------|
| `R1G-01` | P3 | **VERIFIED FIXED** | `AGENTS.md:140`: `Giao diện điều hướng tiếng Việt tự nhiên; thuật ngữ và định nghĩa bằng tiếng Anh kèm nhãn đánh giá (\`Again / Quên\`, \`Hard / Khó\`, \`Good / Nhớ\`, \`Easy / Dễ\`).` (đã bỏ `"ví dụ"`). |
| `R1G-02` | P3 | **VERIFIED FIXED** | `tests/math.test.ts:7`: `describe('math tokenizer', () => {` (đã bỏ `"& formula normalization"`). |

### 3. Phát hiện CẦN HÀNH ĐỘNG (phải sửa trước `security-auditor`)

*Không có phát hiện cần hành động (**0 P0 · 0 P1 · 0 P2 · 0 P3**).* Đủ điều kiện chuyển sang cổng **`security-auditor`**.

### 4. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `security-auditor`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1G-03` (cửa sổ rolling deploy với `commit_import_tx` cũ, `20261224172000_add_card_type.sql:129,131`) | P3 | Nếu có lượt import `strategy: 'update'` đúng giữa lúc Vercel `READY` và lúc áp dụng `20261225000000`, RPC cũ sẽ đặt 3 cột sắp xóa về `''` trên dòng bị update (không lỗi runtime; chỉ ảnh hưởng nếu rollback sau đó). | Đánh đổi zero-downtime đã chốt tại `docs/PLAN.md` §4 (`DEL-08`) & §5 |
| `R1G-04` (`AGENTS.md:26` còn liệt kê `import-store.ts`) | P3 | Sai lệch tài liệu có sẵn từ trước (không tồn tại file này do dùng multipart stateless), ngoài phạm vi đợt xóa 2026-12-25. | Ngoài phạm vi task (`docs/PLAN.md` §1) |
| `R1G-05` (`<autoFilter ref="A1:I4"/>` trong `mau-nhap-the-huong-dan.xlsx` vs `'A1:I1'` ở script) | P3 | Hành vi chuẩn khi SheetJS `0.20.3` serialize `!autofilter` bao phủ 3 dòng ví dụ, không ảnh hưởng import. | Hành vi mặc định của SheetJS |
| `R1G-06` (`migrateLegacySchema` không drop cột di sản `word_family`) | P3 | Chỉ drop allowlist `['formula', 'example', 'notes']` đúng phạm vi yêu cầu, tránh xóa ngoài ý muốn. | Phạm vi đã chốt tại `docs/PLAN.md` §2.3 / YAGNI |
| `R1G-07` (chuỗi giữ nguyên có chủ đích & `SCHEMA_VERSION = 1`) | P3 | Giữ bảo vệ formula injection (`excel.ts`), mô tả/CSS KaTeX nội tuyến, text UI không liên quan (`DeckDashboard.tsx`, `ImportWizard.tsx`, `LoginForm.tsx`), từ đồng nghĩa `'ideal thrust formula'` (`generate-sample-xlsx.mjs:222`), code migration/compat và `SCHEMA_VERSION = 1`. | Quyết định tại `docs/PLAN.md` §1 |
| `R1G-08` (migration `20261225000000` không bọc `begin;/commit;` & lọc `ilike '%default_study_mode%'`) | P3 | Khớp quy ước hai migration trước (Supabase runner tự quản lý transaction); `public.settings` chỉ có 1 `CHECK` tham chiếu `default_study_mode`. | Quy ước migration repo |
| `R2G-01` *(mới ghi nhận, có sẵn)* — `autoMapColumns` khớp sai khi cột `Đồng nghĩa` / `Trái nghĩa` tiếng Việt đứng *trước* `Nghĩa tiếng Việt` (`src/core/excel.ts:482`) | P3 | Đã tái hiện: `autoMapColumns(['Thuật ngữ', 'Đồng nghĩa', 'Nghĩa tiếng Việt'])` → `['term', 'meaningVi', null]` do `/\bnghia\b/` chạy trước `synonyms`/`antonyms` (tương tự với `'Trái nghĩa'`). Không ảnh hưởng file mẫu 9 cột hay 12 cột cũ vì `Nghĩa tiếng Việt` luôn đứng trước (`XLS-10` PASS). Đề xuất đợt sau: đưa rule `synonyms`/`antonyms` lên trước `meaningVi` (hoặc loại trừ `đồng`/`trái`). | Lỗi có sẵn từ `HEAD`, ngoài phạm vi task xóa trường |
| `R2G-02` *(mới ghi nhận, kế thừa/có sẵn)* — nhánh `:` fallback sang `typed` (`StudySession.tsx:635`), nhãn cứng `'Ngược'`/`'Gõ từ'` (`:557-570`, `R2C-05`), `tablist` thiếu arrow-key (`:450-479`, `R2-08`) | P3 | Nhánh `:` được bảo vệ kép bởi kiểu `StudyMode = 'standard' \| 'reverse'` và coercion tại cả 2 mapper DB (`mapSettingsRow`, `mapPgSettingsRow`). Các mục UI còn lại kế thừa từ đợt trước, không ảnh hưởng chức năng. | Ngoài phạm vi task / YAGNI |
| `R2G-03` *(mới ghi nhận, ghi chú)* — 3 lệnh `ALTER TABLE cards DROP COLUMN` trong `migrateLegacySchema()` (`src/server/db.ts:121–125`) chạy ngoài `runInTransaction` | P3 | Đã kiểm chứng thành công trên SQLite `3.54.1` (`WAL`, `foreign_keys = ON`, có `review_logs`, partial legacy schema). Không có index/FK/CHECK nào phụ thuộc 3 cột này; mỗi lần mở lại DB sẽ kiểm tra lại `PRAGMA table_info(cards)` (idempotent) và `catch` đóng handle SQLite sạch. | Độ phức tạp tối thiểu / YAGNI |

*(Nhắc nhở triển khai từ `AGENTS.md` §7: sau khi `security-auditor` và `changelog-writer` khép kín, **push code & chờ Vercel production `READY` trước** rồi mới chạy `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql` trên Supabase Postgres.)*



---

## Đợt Review Bổ Sung — 2026-12-27 (Gói A: sửa lỗi tồn đọng & hoàn thiện UI)

- **Ngày thực hiện**: 2026-12-27 (kiểm chứng đối kháng độc lập toàn bộ 11 file modified trong `git diff -- AGENTS.md src/ tests/` sau khi sửa `R1H-01`..`R1H-05`)
- **Phạm vi**: `AGENTS.md`, `src/app/globals.css`, `src/components/CardFormModal.tsx`, `src/components/DeckDashboard.tsx`, `src/components/ReviewHeatmap.tsx`, `src/components/StudySession.tsx`, `src/components/ui/switch.tsx`, `src/core/excel.ts`, `src/core/typed-answer.ts`, `tests/excel.test.ts`, `tests/typed-answer.test.ts` — đối chiếu với `AGENTS.md`, `docs/PLAN.md` (`## Kế Hoạch Bổ Sung — 2026-12-27`), và `docs/REVIEW_ROUND_1.md` (`R1H-01..R1H-13`).
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(**0 P0 · 0 P1 · 1 P2 · 2 P3 cần hành động** — sửa gọn `R2H-01`..`R2H-03` và chạy lại `npm run typecheck`, `npm test`, `npm run build` exit code `0` trước khi chuyển sang cổng `security-auditor`)*
- **Thống kê phát hiện**: **Actionable**: `3` (`R2H-01` P2, `R2H-02` P3, `R2H-03` P3) | **Explicitly kept / deferred**: `10` mục (`R1H-06..R1H-13` kế thừa + `R2H-04`, `R2H-05` ghi nhận mới)

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ nội dung trước đó).

### 1. Kết quả lệnh kiểm chứng & probe độc lập

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status --short` & `git diff --stat -- AGENTS.md src/ tests/` | **PASS** | Đúng 11 file modified (`363 insertions(+), 81 deletions(-)`); không chạm `src/server/*`, `supabase/*`, `src/app/api/*`, `scripts/*`, `public/*.xlsx`, `CHANGELOG.md`, `changes/`. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | **15/15 test files, 120/120 tests passed** (`1.28s`), gồm `excel.test.ts` (13), `typed-answer.test.ts` (10). |
| `npm run build` (`next build`) | **PASS (`BUILD_EXIT=0`)** | Next.js `16.5.3` (Turbopack) compiled `841ms`, TypeScript `1767ms`, 25 route `ƒ (Dynamic)` + `ƒ Proxy (Middleware)`. |
| Tailwind v4 CSS bundle (`.next/static/chunks/1svzlu-ahtzia.css`, `68.628` bytes) | **PASS** | Phát sinh đầy đủ `.px-0\.5`, `.pt-0\.5`, `.pb-1`, `.min-h-\[1rem\]`, `.gap-1\.5`, `.sm\:gap-2`, `.px-2`, `.sm\:px-3`, `.border-muted`, `.bg-muted`, `data-[state=checked]:bg-surface`, `data-[state=checked]:border-accent`, `data-[state=checked]:bg-accent`, `.flex-1`, `.justify-center`, `.whitespace-nowrap`, `--heat-1:#86dca7`, `--heat-future-border:#5f758a`, `outline:2px solid var(--focus-ring)`, `outline-offset:2px`. |
| Quét NFC, BOM, mẫu cấm & emoji (11 file) | **PASS** | Cả **11/11** file đều `NFC=true`, `BOM=false`, **0** hit cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `console.*`. Emoji duy nhất nằm trong dữ liệu test `tests/typed-answer.test.ts` (`👨‍🚀`, `👨`). |
| `AGENTS.md` & sự vắng mặt `import-store.ts` | **PASS** | `git diff -- AGENTS.md` chỉ xóa `, \`import-store.ts\`` ở dòng `26`; `Test-Path 'src/server/import-store.ts'` = `False`. Cả hai block `BEGIN:nextjs-agent-rules` và `BEGIN:nextjs-agent-upgrade` **khớp byte-for-byte với `HEAD`**. |
| 2 file `.xlsx` mẫu (`public/`) | **PASS** | `mau-tu-vung-co-khi-hang-khong.xlsx` (`32.123` bytes): 2 sheet (`16` + `11` dòng × `9` cột = 25 mục dữ liệu); `mau-nhap-the-huong-dan.xlsx` (`15.687` bytes): 2 sheet (`30 × 4`, `4 × 9`). Parse sạch với `cellFormula: false, cellHTML: false, cellStyles: false, raw: false`. |
| Probe `src/core/excel.ts` (`R2G-01`, 22 ca + ReDoS) | **PASS** | Đã kiểm chứng qua `esbuild` CJS in-memory: `'Đồng nghĩa'`, `'Trái nghĩa'`, `'Từ đồng nghĩa'`, `'Từ trái nghĩa'`, `'Đồng-nghĩa'`, `'Trái/nghĩa'`, `'Đồng  nghĩa'`, `'Dong nghia'`, `'Không đồng nghĩa'`, `'Synonyms'` + `'Đồng nghĩa'` lặp, NFD tiếng Việt, `'Meaning (EN)'`, `'Definition (EN)'`, `'Nghĩa đen'`, `'Nghĩa (chính)'` đều ánh xạ đúng (không lọt sang `meaningVi`). ReDoS probe (`'dong '.repeat(50000) + 'nghia' + ' tieng'.repeat(50000)`): **`8.06ms`**. |
| Probe `src/core/typed-answer.ts` (`R2C-03`, 26 ca) | **Phát hiện `R2H-01`** | Greek final sigma (`'ΟΣ'`/`'ος'`, `'ΟΣ x'`/`'ος y'`, `'ος'`/`'οσ'`, `'Σ'`/`'ς'`, `'σ'`/`'ς'`, `'ς\u0301'`/`'σ\u0301'`, `'ΣΟΣ'`/`'σος'`, `'ςα'`/`'σα'`, `'σ\u0301 x'`/`'ς\u0301 y'`), `'İx'`/`'i\u0307y'`, `'lift\u200Bforce'`, `'lift\u200B force'`, `'\u200B  lift \u200B'`, `'\u00AD\u200B\u200E\u200F\uFEFFlift\uFEFF'`, `'   \u200B   '`, và cụm emoji ZWJ (`'👨‍🚀'`, `'👩‍🔬'`) đều đúng. **Phát hiện lỗi thứ tự chuẩn hóa** với `'a\u200B\u0301'` vs `'á'`, `'e\u200B\u0302\u0301'` vs `'ế'`, `'a\u0323\u200B\u0302'` vs `'ậ'` (xem **`R2H-01`**). |
| WCAG 2.1 Contrast & CVD (Machado 2009) độc lập | **PASS** | Chi tiết bảng mục §4 bên dưới: `--heat-1: #86dca7` đơn điệu giảm & đối xứng `1.32:1` / `1.32:1`; Dark `--heat-future-border: #5f758a` đạt `3.45:1` (`CVD 3.39–3.54:1`); `<Switch>` tắt đạt `5.61–6.89:1`, bật đạt `6.96–11.50:1` (tất cả `> 3:1` theo WCAG 1.4.11). |
| Hình học SVG `ReviewHeatmap` & `DeckDashboard` Row 2 | **PASS (kèm `R2H-02`)** | `svgWidth = 241`, `svgHeight = 132` (`12` tuần); `29 × 132` (`0` tuần). Outline `4px` nằm gọn trong `viewBox` cả 4 góc (`top: 1..23`, `bottom: 109..131`, `left: 20`, `right: 240`). `375px` (`297px` khả dụng) dư `56px`; `320px` (`242px`) dư `1px`. **Phát hiện chồng lấn `0.25px` giữa vòng `isToday` và viền `focus-visible`** (xem **`R2H-02`**). Row 2 `DeckDashboard` ở `375px` (`343px` khả dụng): chrome `~130px` (gồm `4px` viền 2 nút outline) + chữ `~182–199px` ≈ **`312–329px`** (**dư `~14–31px`**). |
| `CardFormModal.tsx:291` | **PASS** | Placeholder `#card-pos` rút gọn thành `"n., abbr., law"` (`14` ký tự), hiển thị trọn trong ô cột hẹp ở `375px`. |

---

### 2. Lens A — Xác minh 5 bản vá Round 1 (`R1H-01`..`R1H-05`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|-------|--------|------------|--------------------|
| `R1H-01` | P2 | **VERIFIED FIXED** *(kèm phát hiện mới `R2H-02`)* | `src/components/ReviewHeatmap.tsx:52-54, 116`: tăng `padTop = padRight = padBottom = 5` (`viewBox` `241 × 132`) và đổi `overflow-x-auto pb-1 p-0.5` → `overflow-x-auto px-0.5 pt-0.5 pb-1`. Outline `4px` của cả 4 góc nằm hoàn toàn bên trong `viewBox` (`x ∈ [20, 240]`, `y ∈ [1, 131]`), cách `DAY_LABELS` `~7–9px`. *(Phát hiện riêng việc vòng `isToday` chồng `0.25px` lên viền `focus-visible` tại **`R2H-02`**.)* |
| `R1H-02` | P2 | **VERIFIED FIXED** | `src/components/ReviewHeatmap.tsx:83-87, 253-262`: đã gỡ `aria-live="polite" aria-atomic="true"` khỏi `<p>` caption hiển thị và tách `<span className="sr-only" aria-live="polite" aria-atomic="true">{pinAnnouncement}</span>` chỉ cập nhật trong `togglePinDay()`. Kiểm tra bỏ ghim / ghim lại cùng 1 ngày: `pinAnnouncement` đổi luân phiên `'Đã bỏ ghim ngày.'` ↔ `'Đã ghim ${formatDayLabel(day)}'` nên trình đọc màn hình luôn phát thông báo mới; điều hướng phím mũi tên và hover không còn đọc lặp 2 lần hay spam live region. |
| `R1H-03` | P2 | **PARTIALLY FIXED** *(xem `R2H-03`)* | `src/components/StudySession.tsx:201, 263-274, 495, 524`: `skipTypedAutofocusRef` đã chặn việc cướp focus vào `<Input>` khi duyệt vòng tròn 3 tab bằng `ArrowLeft`/`ArrowRight`/`Home`/`End` trong các luồng thông thường, và xóa cờ trước kiểm tra `[role="dialog"], [role="alertdialog"]`. **Còn khe hở nhỏ**: gán `skipTypedAutofocusRef.current = true` vô điều kiện kể cả khi chuyển sang chế độ khác `'typed'` và không xóa cờ khi `revealed` chuyển `true` trước khi `rAF` kịp chạy (xem **`R2H-03`**). |
| `R1H-04` | P3 | **VERIFIED FIXED** | `src/components/ReviewHeatmap.tsx:178-185`: cả `onPointerEnter` lẫn `onPointerLeave` đều chặn `if (e.pointerType !== 'mouse') return;`, ngăn kẹt `hoveredIdx` trên thiết bị cảm ứng/bút. *(Ghi nhận thêm hành vi `onFocus` khi chạm trên mobile ở `R2H-04`.)* |
| `R1H-05` | P3 | **VERIFIED FIXED** | `src/components/DeckDashboard.tsx:222-250`: hàng 2 dùng `gap-1.5 sm:gap-2` và 3 nút dùng `flex-1 justify-center gap-1.5 whitespace-nowrap px-2 sm:flex-none sm:gap-2 sm:px-3` (đã xác nhận class tồn tại trong CSS bundle và `cn()`/`tailwind-merge` ghi đè `px-3`/`gap-2` mặc định của `Button`). Biên dự phòng ở `375px` tăng lên `~14–31px`, vẫn tự wrap an toàn ở `320px`, 2 hàng gọn ở `640px`, 1 hàng ở `1024px–1440px`. |

---

### 3. Lens B — Phát hiện CẦN HÀNH ĐỘNG (phải sửa & kiểm chứng lại trước `security-auditor`)

#### P0 / P1 (0)
*Không phát hiện lỗi P0 hoặc P1.*

#### P2 — Minor (1)

##### `R2H-01` — `normalizeTypedAnswer()` gọi `.normalize('NFC')` *trước* `.replace(INVISIBLE_FORMAT_RE, '')` làm hỏng ghép dấu tổ hợp khi có ký tự ẩn chen giữa
- **Vị trí**: `src/core/typed-answer.ts:32-38` (bổ sung test tại `tests/typed-answer.test.ts`).
- **Bằng chứng tái hiện (Node probe)**:
  - `checkTypedAnswer('a\u200B\u0301', 'á')` → `isExact: false`, `submitted: 'a\u0301'`, `diff: [{ text: 'a\u0301', status: 'wrong' }, { text: 'á', status: 'missing' }]`
  - `normalize('e\u200B\u0302\u0301')` (chữ `ế` bị chèn `\u200B` khi copy PDF): trước sửa = `'e\u0302\u0301'` (`!== 'ế'`); sau sửa = `'ế'` (`=== 'ế'`).
  - `normalize('a\u0323\u200B\u0302')` (chữ `ậ` bị chèn `\u200B`): trước sửa = `'ạ\u0302'` (`!== 'ậ'`); sau sửa = `'ậ'` (`=== 'ậ'`).
- **Tác động**: Khi `\u200B`/`\u00AD`/`\u200E`/`\u200F`/`\uFEFF` nằm giữa ký tự gốc và dấu tổ hợp, `.normalize('NFC')` không thể ghép dấu; sau đó ký tự ẩn bị xóa đi nhưng chuỗi không được ghép lại, dẫn tới chấm sai và hiển thị hai ký tự giống hệt nhau trên màn hình (`wrong` + `missing`).
- **Cách khắc phục**: Đổi thứ tự trong `normalizeTypedAnswer()` thành `.replace(INVISIBLE_FORMAT_RE, '').normalize('NFC').trim().replace(/\s+/g, ' ')` và bổ sung assertion `'a\u200B\u0301'` vs `'á'`, `'e\u200B\u0302\u0301'` vs `'ế'` vào `TYPED-10` trong `tests/typed-answer.test.ts`.

#### P3 — Actionable trong phạm vi Gói A (2)

##### `R2H-02` — `ReviewHeatmap`: vòng `isToday` chồng lấn `0.25px` lên viền `focus-visible` trên ô mặc định của Tab stop
- **Vị trí**: `src/components/ReviewHeatmap.tsx:52-54, 177, 231-244` (tương tác với `src/app/globals.css:151-154`).
- **Bằng chứng hình học & tương phản**:
  - Vòng `isToday` (`x={x - 1.5}`, `y={y - 1.5}`, `width={17}`, `height={17}`, `strokeWidth={1.5}`) chiếm vùng **`[+0.75px, +2.25px]`** ngoài biên ô `<rect>`.
  - `*:focus-visible` toàn cục (`outline: 2px solid var(--focus-ring); outline-offset: 2px;`) chiếm vùng **`[+2.00px, +4.00px]`** ngoài biên hộp `<rect>` (một số trình duyệt bao theo stroke box nên ô `level 0` bắt đầu từ `+2.375px`, sát `0.125px`).
  - Hai vòng chồng/dính vào nhau với độ tương phản thấp giữa hai màu viền: **Light `1.47:1`** (`#1e3a5f` vs `#1a1d21`), **Dark `2.06:1`** (`#7fb3d5` vs `#f1f5f9`). Vì ô `isToday` là **Tab stop mặc định** (`defaultFocusIdx`), đây là trạng thái người dùng bàn phím thấy đầu tiên khi nhấn `Tab` vào heatmap.
- **Cách khắc phục**: Thêm `focus-visible:outline-offset-[3px]` lên `<rect>` (`@layer utilities` ghi đè `@layer base`, tạo khe hở sạch `0.75px` giữa vòng `isToday` `[0.75..2.25]` và viền focus `[3.00..5.00]`; hoặc chỉ áp dụng trên ô `day.isToday && !day.isFuture`), đồng thời tăng `padTop`/`padRight`/`padBottom` từ `5` lên `6` (`svgWidth = 242`, `svgHeight = 134` — vẫn chừa `1px` dự phòng trong `viewBox` và khớp gọn ở `320px`/`375px`).

##### `R2H-03` — `StudySession`: `skipTypedAutofocusRef` được gán `true` cả khi chuyển sang chế độ không phải `'typed'` và có thể tồn đọng qua `revealed` → `Again` trên cùng 1 thẻ
- **Vị trí**: `src/components/StudySession.tsx:263-274, 524`.
- **Tái hiện**:
  1. Ở `onKeyDown` (`:524`), `skipTypedAutofocusRef.current = true` chạy vô điều kiện kể cả khi `target` dẫn tới `'reverse'` hoặc `'standard'` (ví dụ trên thẻ `basic` chuyển `card → reverse`). Vì effect autofocus (`:268`) thoát sớm khi `effectiveView !== 'typed'`, cờ bị kẹt `true` cho đến khi đổi `currentCardId` hoặc click tab.
  2. Trên cùng một thẻ `typed` duy nhất trong hàng đợi: nhấn `ArrowRight` / `ArrowLeft` để chuyển tới view `'typed'` (`skipTypedAutofocusRef = true`, xếp hàng `rAF #1`), rồi `revealed` chuyển `false → true` trước khi `rAF #1` kịp chạy (ví dụ thao tác nhanh / main thread chậm / frame bị cancel khi cleanup). Cleanup hủy `rAF #1` nhưng **không** xóa cờ. Khi người học đánh giá `Again`, `currentCardId` không đổi (effect `:263` không chạy lại), `revealed` chuyển `true → false`, và `rAF #2` nuốt mất lần autofocus mong muốn vào ô `<Input>`.
- **Cách khắc phục**:
  1. Trong `onKeyDown` (`:524`), tính `const nextView: EffectiveView = target.id === 'card' ? cardOwnView : target.id;` và chỉ gán `skipTypedAutofocusRef.current = nextView === 'typed';`.
  2. Xóa cờ khi `revealed` chuyển `true` (hoặc đặt `skipTypedAutofocusRef.current = false;` trong `handleRate` và `handleUndo` / cleanup của effect khi `revealed === true`).

---

### 4. Bảng kiểm chứng độc lập WCAG 2.1 Contrast & CVD (Gói A)

*(Tính trực tiếp từ `src/app/globals.css`, có pha alpha trên nền cha thực tế `bg-subtle/40` trên `bg-surface` và ma trận Machado 2009 mức `1.0` trong linear sRGB.)*

| Cặp màu / Phần tử | Light | Dark | Ngưỡng | Trạng thái |
|-------------------|-------|------|--------|------------|
| `--heat-1` (`#86dca7`) vs `surface` (`#ffffff`) | `1.64:1` (`L=0.5904`) | — | Đơn điệu & bật rõ | **PASS** |
| Light `heat-0` (`#ebe6dc`) → `heat-1` (`#86dca7`) | `1.32:1` (CVD: `p=1.24 / d=1.38 / t=1.33`) | — | Cân đối `0→1` | **PASS** |
| Light `heat-1` (`#86dca7`) → `heat-2` (`#48c77a`) | `1.32:1` (CVD: `p=1.29 / d=1.34 / t=1.32`) | — | Đối xứng `1:1` với `0→1` | **PASS** |
| Light `heat-1` vs `heat-today-ring` (`#1a1d21`) | `10.32:1` | — | Rất cao | **PASS** |
| `heat-future-border` vs `surface` | `3.03:1` (CVD: `p=3.08 / d=3.00 / t=3.04`) | `3.45:1` (CVD: `p=3.54 / d=3.39 / t=3.46`) | WCAG 1.4.11 `≥ 3:1` | **PASS** |
| `<Switch>` tắt: `border-muted` vs `surface` / `subtle/40` / `subtle` | `6.89 / 6.45 / 5.85:1` | `6.42 / 6.12 / 5.61:1` | WCAG 1.4.11 `≥ 3:1` | **PASS** |
| `<Switch>` tắt: `thumb(bg-muted)` vs `track(bg-subtle)` | `5.85:1` | `5.61:1` | WCAG 1.4.11 `≥ 3:1` | **PASS** |
| `<Switch>` bật: `track(bg-accent)` vs `thumb(bg-surface)` / `subtle/40` | `11.50 / 10.76:1` | `7.30 / 6.96:1` | WCAG 1.4.11 `≥ 3:1` | **PASS** |
| `<Switch>` focus ring vs `subtle/40` | `10.76:1` | `6.96:1` | WCAG 1.4.11 `≥ 3:1` | **PASS** |
| `focus-ring` vs `heat-today-ring` (`R2H-02`) | `1.47:1` *(chồng `0.25px`)* | `2.06:1` *(chồng `0.25px`)* | Tách biệt rõ 2 vòng | **ACTION (`R2H-02`)** |

---

### 5. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `security-auditor`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1H-06` (`ReviewHeatmap.tsx:72`: `useState(defaultFocusIdx)` chỉ chạy lúc mount) | P3 | SSR bootstrap luôn nạp sẵn `days` khi mount; `safeTabStopIdx` đã clamp an toàn tránh `tabIndex` âm hoặc lỗi runtime. | Ngoài phạm vi / YAGNI (`docs/REVIEW_ROUND_1.md` §3) |
| `R1H-07` (`src/core/excel.ts:479-495`: header ghép kiểu `'meaning / synonym'` → `'synonyms'`, `'meaningVi'` camelCase → `null`, bỏ dấu tiếng Việt `'Dòng nghĩa'`/`'Trại nghĩa'`) | P3 | Đánh đổi chủ đích để sửa dứt điểm `R2G-01` (người dùng vẫn đổi tay ở `ImportWizard`); hạn chế sẵn có với camelCase/bỏ dấu không phải regression Gói A. | Quyết định thiết kế tại `docs/PLAN.md` §2.1 |
| `R1H-08` (`src/core/typed-answer.ts:30`: giữ `\u200C`, `\u200D`, chưa strip `\u2060` / bidi isolates `\u202A-\u202C`, `'ß'` vs `'ss'` giữ strict) | P3 | Chọn tập tối thiểu `[\u00AD\u200B\u200E\u200F\uFEFF]` để bảo vệ emoji ZWJ (`👨‍🚀`, `👩‍🔬`) và giữ hợp đồng grapheme strict. *(Riêng lỗi thứ tự `NFC` đã tách thành `R2H-01`.)* | Quyết định thiết kế tại `docs/PLAN.md` §2.4 |
| `R1H-09` (`StudySession.tsx:766-770`: nhánh `caseDiffers` giữ `Dạng chuẩn: {typedResult.expected}`) | P3 | Chủ đích giữ nguyên; Gói A chỉ xóa dòng `Đáp án:` lặp trong nhánh **gõ sai** (`!typedResult.isExact`). | Ngoài phạm vi Gói A (`docs/PLAN.md` §1) |
| `R1H-10` (`StudySession.tsx:480-485`: mode `tablist` chưa có `aria-controls` / `role="tabpanel"`) | P3 | Đã có roving `tabIndex`, mũi tên trái/phải/`Home`/`End`, `aria-selected`, và guard IME. | Ngoài phạm vi (`docs/PLAN.md` §2.3) |
| `R1H-11` (`StudySession.tsx:70-72` & `CardBrowser.tsx:70-72` lặp `Map` 3 dòng `CARD_TYPE_SHORT_LABEL`) | P3 | Tách export chỉ cho 3 dòng là không cần thiết trong Gói A. | `docs/PLAN.md` §2.3 / YAGNI |
| `R1H-12` (ternary cuối `StudySession.tsx:635`, `rx={4}` vòng `isToday`, chưa có DOM unit test `ReviewHeatmap`) | P3 | Union `EffectiveView` đã ép chặt bởi TypeScript & DB mapper; Vitest chạy môi trường `node` giữ tối giản phụ thuộc (`AGENTS.md` §1). | `docs/PLAN.md` §2.3 & `AGENTS.md` §1 |
| `R1H-13` (kiểm thử trực quan trình duyệt thật `MAN-01..04`: `1× DPR`, `320/375/640/1440px`, Sáng/Tối) | P3 | Môi trường review CLI không chạy headless browser; cần mở trình duyệt kiểm tra nhanh sau khi sửa `R2H-01`..`R2H-03`. | Giới hạn môi trường CLI |
| `R2H-04` *(mới ghi nhận)* — trên thiết bị cảm ứng, chạm lần 2 để bỏ ghim ngày trong `ReviewHeatmap` vẫn có thể giữ caption trực quan nếu trình duyệt mobile kích hoạt `onFocus` cho `<rect tabIndex>` | P3 | `R1H-04` đã gỡ kẹt hover (`pointerType === 'mouse'`); khi chạm bỏ ghim, `aria-pressed` đổi về `false` và `sr-only` `pinAnnouncement` phát `"Đã bỏ ghim ngày."`. Caption tự về mặc định khi chạm ra ngoài (`onBlur`), tránh phải phức tạp hóa máy trạng thái focus bàn phím (`Space`/`Enter`). | YAGNI / ngoài phạm vi sửa tối thiểu |
| `R2H-05` *(mới ghi nhận)* — lệch làm tròn nhỏ trong `docs/PLAN.md` §2.5 (`deuter 3.42` vs `3.39` với ma trận Machado 2009) & `XLS-11d` chưa kèm trường hợp cột lặp `'Từ trái nghĩa'` | P3 | Cả hai giá trị đều vượt xa `3.0:1` (`3.39:1` / `3.42:1`); lookbehind `trai ` đã được kiểm chứng đối kháng trực tiếp bằng Node probe (đúng 100%). | Thuần tài liệu / tùy chọn bổ sung test |


---

## Đợt Review Bổ Sung — 2026-12-27 (Giai đoạn 2A)

- **Ngày thực hiện**: 2026-12-27 (kiểm chứng đối kháng độc lập toàn bộ 15 file thay đổi/tạo mới cho **Giai đoạn 2A** trong `git status --short`: 14 file modified `src/`/`tests/` + 1 file mới `src/components/StudyInsights.tsx`, đối chiếu `AGENTS.md`, `docs/PLAN.md` và `docs/REVIEW_ROUND_1.md` mục `R1I-01`..`R1I-12`).
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(**0 P0 · 0 P1 · 0 P2 · 3 P3 cần hành động** — sửa gọn `R2I-01`..`R2I-03` và chạy lại `npm run typecheck`, `npm test`, `npm run build` exit code `0` trước khi chuyển sang cổng `security-auditor`)*
- **Thống kê phát hiện**: **Actionable**: `3` (`R2I-01` P3, `R2I-02` P3, `R2I-03` P3) | **Explicitly kept / deferred**: `11` (`R1I-06`..`R1I-12` kế thừa + `R2I-04`..`R2I-07` mới ghi nhận)

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên 100% các mục trước đó).

### 1. Kết quả lệnh kiểm chứng & probe độc lập

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status --short` & `git diff --stat -- src/ tests/` | **PASS** | Đúng 14 file modified (`1188 insertions(+), 42 deletions(-)`) + `src/components/StudyInsights.tsx` mới (+ `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`). Không chạm `src/server/db.ts`, `supabase/migrations/*`, `package.json`, `AGENTS.md`, `CHANGELOG.md`, `changes/`. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`exit 0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`). |
| `npm test` (`vitest run`) | **PASS (`exit 0`)** | **15/15 test files, 130/130 tests passed** (`1.06s`), gồm `typed-answer.test.ts` (14), `stats.test.ts` (7), `repository.test.ts` (9), `api-integration.test.ts` (7). |
| `TZ=America/New_York npx vitest run tests/stats.test.ts` | **PASS (`NY_EXIT=0`)** | **7/7 passed** (`307ms`) dưới múi giờ DST Bắc Mỹ. |
| `npm run build` (`next build`) | **PASS (`exit 0`)** | Next.js `16.5.3` (Turbopack) biên dịch `678ms`, TypeScript `1177ms`, đủ 25 route `ƒ (Dynamic)` + `ƒ Proxy (Middleware)`. |
| Tailwind v4 CSS bundle (`.next/static/chunks/2jg4w2pz3yiqp.css`, `69.505` bytes) | **PASS** | Phát sinh đủ `lg:grid-cols-12`, `lg:col-span-6`, `lg:col-span-3`, `lg:border-l`, `lg:pl-5`, `focus-visible:outline-offset-[1px]`, `tracking-[0.18em]`, `max-w-44`, `bg-again-soft`, `text-again`, `overflow-hidden`, `rounded-full`, cùng toàn bộ CSS token `--bg-surface`, `--rating-again/hard/good/easy`, `--accent`, `--text-secondary`, `--border`, `--bg-subtle`. |
| Quét mẫu cấm, inline `#hex`, `target="_blank"`, emoji, NFC & BOM (15 file) | **PASS** | **15/15** file `bom: false`, `nfc: true`; **0** hit cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `renderToString`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `#[0-9a-fA-F]{3,8}`, `console.*`, `target="_blank"`. Emoji duy nhất nằm trong dữ liệu test `tests/typed-answer.test.ts`. |
| Probe `buildTypedHint()` (Node `v26.15.1` via `esbuild`, 48 ca cơ bản + 15 ca Unicode thực) | **PASS** | `48/48` ca cơ bản không bao giờ lộ toàn bộ đáp án (`revealedCount < totalMaskables` khi `total > 0`), metadata `level/maxLevel/revealedCount` hữu hạn hợp lệ; `15/15` ca Unicode thực (`a\u200B\u0301` → `'_'`, `a\u200B\u0301 x` → `'á _'`, `e\u200B\u0301 x` → `'é _'`, `e\u200B\u0302\u0301 y` → `'ế _'`, `a\u0323\u200B\u0302 z` → `'ậ _'`, `v\u0307 x` → `'v\u0307 _'`, `ρ\u0304 y` → `'ρ\u0304 _'`, `1\u20E3 x` → `'1\u20E3 _'`, `a\u200D x` → `'a\u200D _'`, `👨‍🚀 x` → `'👨‍🚀 _'`, `👩‍🔬 y` → `'👩‍🔬 _'`, `\u00AD\u200B\u200E\u200F\uFEFFlift\uFEFF` → `'l___'`, `'   \u200B\uFEFF   '` → `''`, `'lift\u200Bforce'` → `'li_______'`, `'ΣΟΣ x'` → `'Σ__ _'`) đều đạt chuẩn. |
| Probe `computeStudyInsights()` / `buildDueForecast()` / `computeRatingBreakdown()` / `computeCardDistribution()` | **PASS** | `days` clamp `[1, 90]` (`0→2` phần tử, `NaN→15`, `500→91`, `3.9→4`); `windowDays` clamp `[1, 365]` (`0→1`, `NaN→30`, `999→365`); loại đúng `NaN`, `±Infinity`, `new`, `suspended`, `rating` ngoài `1..4`, `dayKey` rỗng/tương lai/quá 30 ngày; `accuracyPct === null` khi rỗng; `leechCount` đếm cả thẻ `suspended` (`lapses >= 8`) khớp `computeDeckStats`. |
| Nhất quán `ALL_DECKS_ID` (REST, SQLite, Supabase RPC, UI) | **PASS** | `GET /api/study/queue?deckId=all` → `deckId = undefined`; `POST /api/study/undo` với `{ deckId: 'all' }` → `{}`, `{}` → `{}`, `{ deckId: 'all', logId }` → `{ logId }`. `assertSameOrigin` + `readOptionalJsonBody` + `validateUndoRequest` (`FORBIDDEN_KEYS` chặn `__proto__`) đầy đủ. SQLite `undoLastReview` (`src/server/repository.ts:756-864`) và Supabase RPC `undo_latest_review_tx(p_log_id := null)` (`supabase/migrations/20261224000000_init_aeromech_schema.sql:317-390`) đồng nhất về filter `c.last_reviewed_at = rl.reviewed_at`, latest-per-card (`rowid DESC` / `seq DESC`), giữ nguyên cờ `suspended`/nội dung khi hoàn tác, và gọi `getLatestUndo(options.deckId)`. `createDeck` luôn sinh `deck-${randomUUID()}` nên không va chạm ID `'all'`. |
| `StudySession.tsx` (phím `E`/`H`, `override === 'card'` khi đổi `cardType`, `editingCard`) | **PASS (kèm `R2I-01`, `R2I-02`)** | `onKeyDown` (`:571-653`) chặn `e.defaultPrevented`, `[role="dialog"], [role="alertdialog"], [role="listbox"]`, IME (`e.isComposing \|\| e.keyCode === 229`), `isTypingTarget` (trừ `Esc`), `Ctrl/Meta/Alt`, `!currentCard`, và `busy`. `E` mở `CardFormModal` với `allDecks` thật; `H` chỉ chạy khi `effectiveView === 'typed' && !revealed && canRequestHint && !busy`. Đủ 6 chuyển đổi `cardType` khi `override === 'card'` đều reset `revealed = false` + `typed*`/`hintLevel = 0`. `CardFormModal` chặn reset form khi `decks` đổi tham chiếu (`prevResetKeyRef`) và reset lại snapshot khi `open` đóng→mở (`editingCard` luôn tươi). |
| `DeckDashboard.tsx` (`Ôn tất cả` CTA wrapping & contrast) | **PASS** | Single primary CTA chuyển đúng: `decks.length > 0 && stats.totalDue > 0` → `Ôn tất cả` `variant="default"`, `Tạo bộ thẻ` `variant="outline"`; ngược lại đảo lại. Disable khi `stats.totalCards === 0`. Hàng tiêu đề `flex-wrap` không tràn ngang `375px` (`Bàn học từ vựng` + `gap-3` + `Ôn tất cả (16)` ≈ `333px / 343px`, tự wrap ở `320px` hoặc `totalDue >= 100`). |

---

### 2. Lens A — Bảng xác minh 5 bản vá Round 1 (`R1I-01`..`R1I-05`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|-------|--------|------------|--------------------|
| `R1I-01` | P2 | **VERIFIED FIXED** | `src/components/StudyInsights.tsx:364-373`: `<p>` caption hiển thị đã gỡ `aria-live="polite"`; chỉ còn duy nhất 1 vùng `<span className="sr-only" aria-live="polite" aria-atomic="true">{pinAnnouncement}</span>` cập nhật riêng trong `togglePinDay()` (`:157-161`). Không còn đọc lặp 2 lần khi dùng phím mũi tên hay spam live region khi hover. |
| `R1I-02` | P2 | **PARTIALLY FIXED** *(xem `R2I-01`)* | `src/components/StudySession.tsx:385-408` (`handleSaveEditedCard`) và `:476-491` (`handleSuspendCurrentCard`): đã loại thẻ lỗi khỏi `prev.queue`, đồng bộ `latestUndo` (xóa nếu `!isAllDecks && updated.deckId !== deck.id`), gọi `resetCardTransientState()`, phát duy nhất 1 toast `'error'` rồi `return`. **Còn khe hở nhỏ**: chưa giảm bộ đếm `newAvailableCount` / `learningDueCount` / `reviewDueCount` khi lọc bỏ thẻ trong nhánh `catch` (theo dõi ở **`R2I-01`**). |
| `R1I-03` | P2 | **VERIFIED FIXED** | `src/components/StudyInsights.tsx:60-106`: bỏ `<defs>/<clipPath rx={6}>`; trạng thái rỗng render `<div role="img" ... className="h-3 w-full rounded-full border border-line bg-subtle" />`; trạng thái có dữ liệu bọc `<svg>` trong `<div className="h-3 w-full overflow-hidden rounded-full">` nên bo góc tròn chuẩn không méo elip ở mọi viewport (`320–1440px`). Vạch phân cách `<line>` giảm xuống `strokeWidth={1}` (`vectorEffect="non-scaling-stroke"`) và bỏ qua khi `prev.width < 2 \|\| seg.width < 2` (`< 1%`) để không che mất phân đoạn rất nhỏ. *(Ghi nhận hiển thị sub-pixel `1/500` tại `R2I-05`.)* |
| `R1I-04` | P3 | **VERIFIED FIXED** | `src/components/StudyInsights.tsx:169-172, 182-185, 187, 214, 240-248, 351`: đồng bộ `.toLocaleString('vi-VN')` trong `ratingAriaLabel`, `distributionAriaLabel`, và `<svg aria-label>`; thay điều kiện cứng `=== 14` bằng `lastOffset` (`forecast14d[forecast14d.length - 1]?.offsetDays`); tăng nhãn trục X lên `fontSize={10}` (`8.4px` tại `375px`, khe hở giữa nhãn `30.7u – 79.3u`, không va chạm). |
| `R1I-05` | P3 | **VERIFIED FIXED** | `tests/api-integration.test.ts:547,551,566-580,604,624` (`API-I07`: `expect(status).toBe(200)` đủ cả 2 `postReview` + 2 `unsuspend`, và test `POST /api/study/undo` `{ deckId: 'all', logId }`); `tests/repository.test.ts:328` (`REP-10`: kiểm tra hạn mức toàn cục `dailyReviewLimit: 1` xuyên 2 deck); `tests/typed-answer.test.ts:304` (`TYPED-13`: ca `'e\u200B\u0301 x'` → `'é _'`). |

---

### 3. Lens B — Phát hiện CẦN HÀNH ĐỘNG (phải sửa & kiểm chứng lại trước `security-auditor`)

#### P0 / P1 / P2 (0)
*Không phát hiện lỗi P0, P1 hoặc P2.*

#### P3 — Actionable trong phạm vi Giai đoạn 2A (3)

##### `R2I-01` — `StudySession.tsx`: bộ đếm `newAvailableCount` / `learningDueCount` / `reviewDueCount` bị cũ khi lưu/tạm ẩn thành công nhưng `fetchStudyQueue` lỗi
- **Vị trí**: `src/components/StudySession.tsx:385-400` (`handleSaveEditedCard`) và `src/components/StudySession.tsx:476-486` (`handleSuspendCurrentCard`).
- **Tái hiện**:
  1. Đang ở thẻ cuối cùng của hàng đợi (vd: `Mới: 1 · Đang học: 0 · Đến hạn: 0`).
  2. Tạm ẩn thẻ (hoặc sửa thẻ và bật `Tạm ẩn` / chuyển sang bộ thẻ khác). `updateCard()` trả `200`, nhưng `fetchStudyQueue()` lỗi mạng tạm thời.
  3. Nhánh `catch` lọc thẻ khỏi `prev.queue` (đúng) nên hiện màn hình `"Hoàn thành phiên ôn tập"`, **nhưng** không giảm `prev.newAvailableCount` / `prev.learningDueCount` / `prev.reviewDueCount` — dòng tiến độ phía trên vẫn ghi `Mới: 1` cho tới lượt làm mới/tải lại tiếp theo.
- **Cách khắc phục đề xuất**: Thêm helper nhỏ `removeCardFromQueueState(prev, cardId)` (dùng chung cho cả hai `catch` block): tìm `removed = prev.queue.find((item) => item.id === cardId)`, lọc bỏ khỏi `queue`, và nếu `removed` tồn tại thì giảm đúng 1 bộ đếm theo `removed.srs.state` (`'new'` → `newAvailableCount`, `'learning' | 'relearning'` → `learningDueCount`, `'review'` → `reviewDueCount`), kẹp `Math.max(0, count - 1)`.

##### `R2I-02` — `StudySession.tsx`: `handleSaveEditedCard` không đặt trạng thái `busy` nên vẫn có thể đua nếu người dùng đóng `CardFormModal` giữa lúc đang lưu
- **Vị trí**: `src/components/StudySession.tsx:365-459` (liên quan `src/components/CardFormModal.tsx:171` cho phép `onOpenChange` đóng hộp thoại bất chấp `busy`).
- **Tái hiện**: Trên mạng chậm, người dùng mở `Sửa`, nhấn **Lưu**, rồi nhấn `X` / `Esc` trước khi `updateCard()` (hoặc `fetchStudyQueue()` khi `removedFromQueue === true`) hoàn tất. Hộp thoại đóng (`editingCard = null`), mở lại toàn bộ nút/phím tắt học (`1–4`, `E`, `Tạm ẩn`) trong khi request sửa vẫn đang bay:
  - Nếu `removedFromQueue === true` và người dùng kịp đánh giá thẻ đó sang thẻ kế, `fetchStudyQueue()` muộn gọi `resetCardTransientState()` xóa mất chữ đang gõ trên thẻ kế.
  - Nếu người dùng mở `E` sửa lần 2 và lưu trước khi request #1 trả về, response #1 có thể ghi đè cục bộ `prev.queue` bằng bản cũ hơn.
- **Cách khắc phục đề xuất**: Bọc thân `handleSaveEditedCard` bằng `setBusy(true)` / `try ... finally { setBusy(false); }` (và chặn sớm `if (busy) return;` — hoặc dùng `editInFlightRef` để đồng thời chặn race trong cùng 1 tick). *(Nếu được phép chạm `CardFormModal.tsx` ở đợt sau, nên chặn thêm `!busy` trong `onOpenChange` dòng `171`.)*

##### `R2I-03` — `StudyInsights.tsx`: tại `320px`, viền `focus-visible` của `<rect>` chạm nhẹ vào đỉnh chữ `"Hôm nay"` (`ô`)
- **Vị trí**: `src/components/StudyInsights.tsx:143-148, 281-297, 347-357`.
- **Bằng chứng hình học độc lập**:
  - `viewBox="0 0 360 132"`, `padTop = 14`, `padBottom = 24`, `plotHeight = 94`, `baselineY = 108`.
  - Hit `<rect>` có `y = 10`, `height = 102` → đáy `112`. Không bị cắt ở cả 4 biên `viewBox` tại mọi viewport (`clear L/R/T/B = 8/8/10/20` so với `outline = 4.39u` ở `320px`, `3.59u` ở `375px`, `2.11u` ở `1440px`).
  - Tuy nhiên ở **`320px`** (`scale = 0.683`, `focus-visible` `2px` + `outline-offset: 1px` = `3px` CSS = `4.39u`), đáy viền focus vươn xuống **`116.39u`**, chạm/đè nhẹ `~0.5–1px` lên đỉnh dấu mũ `ô` của nhãn `"Hôm nay"` (`y = 125`, `fontSize = 10`, đỉnh chữ `~115.5–116.5u`). Ở `375px` (`bottom = 115.59u`), khoảng cách `< 1px`.
- **Cách khắc phục đề xuất**: Tăng `svgHeight` từ `132` → `136` và `padBottom` từ `24` → `28`, đồng thời đặt `<text y={svgHeight - 6}>` (`130`). Khi đó `plotHeight` (`94`), `baselineY` (`108`), và đáy hit rect (`112`) giữ nguyên, đỉnh `"Hôm nay"` lùi xuống `~120.5u` (tạo khe sạch `~4.1u` dưới viền focus kể cả ở `320px`), còn đáy nét descender `"y"` (`~132.2u`) vẫn cách mép dưới `~3.8u`.

---

### 4. Bảng kiểm chứng độc lập WCAG 2.1 Contrast & SVG Geometry (Giai đoạn 2A)

*(Tính trực tiếp từ `src/app/globals.css`, có pha alpha trên nền cha thực tế.)*

| Cặp màu / Phần tử | Light | Dark | Ngưỡng | Trạng thái |
|-------------------|-------|------|--------|------------|
| `Ôn tất cả` CTA (`default`: `accent-contrast` / `accent`) | `11.50:1` | `8.21:1` | AA `≥ 4.5:1` | **PASS** |
| `Ôn tất cả` CTA hover (`accent-contrast` / `accent-hover`) | `13.71:1` | `10.10:1` | AA `≥ 4.5:1` | **PASS** |
| Forecast bar (`accent @ 0.68`) vs `surface` / `subtle` | `4.45:1 / 4.12:1` | `4.13:1 / 3.76:1` | SC 1.4.11 `≥ 3.0:1` | **PASS** |
| Forecast `focus-ring` vs `surface` | `11.50:1` | `7.30:1` | SC 1.4.11 `≥ 3.0:1` | **PASS** |
| `activeHint` box (`accent` / `subtle/50` trên `surface`) | `10.65:1` | `6.81:1` | AA `≥ 4.5:1` | **PASS** |
| `activeHint` meta (`muted` / `subtle/50` trên `surface`) | `6.38:1` | `5.99:1` | AA `≥ 4.5:1` | **PASS** |
| `leechCount` pill (`again` / `again-soft`) | `5.91:1` | `8.30:1` | AA `≥ 4.5:1` | **PASS** |
| `StackedBar` segments (`again`/`hard`/`good`/`easy`/`accent`/`muted`) vs `surface` | `6.47 – 11.50:1` | `6.42 – 11.72:1` | SC 1.4.11 `≥ 3.0:1` | **PASS** |
| Trạng thái rỗng (`border` / `subtle` & zero-bar `border` / `surface`) | `1.12:1 / 1.32:1` | `1.10:1 / 1.26:1` | Trang trí (có text & `aria-label`) | **PASS (Info)** |

**Hình học `StudyInsights` Forecast SVG & `StackedBar`**:

| Viewport | Forecast avail (`px`) | Scale | `outlineUnits` (`3px`) | `fontSize=10` thực | Hit target (`px`) | `StackedBar` (`1%` / `1/500`) |
|----------|-----------------------|-------|------------------------|--------------------|-------------------|--------------------------------|
| `320px` | `246.0` | `0.683×` | `4.39u` *(không cắt `viewBox`, chạm nhẹ `ô` → `R2I-03`)* | `6.8px` | `15.7 × 69.7` | `2.46px` / `0.49px` |
| `375px` | `301.0` | `0.836×` | `3.59u` *(không cắt, sát `ô` `< 1px` → `R2I-03`)* | `8.4px` | `19.2 × 85.3` | `3.01px` / `0.60px` |
| `768px` | `678.0` | `1.883×` | `1.59u` | `18.8px` *(xem `R2I-07`)* | `43.2 × 192.1` | `6.78px` / `1.36px` |
| `1024px` | `447.0` | `1.242×` | `2.42u` | `12.4px` | `28.5 × 126.7` | `2.02px` / `0.41px` |
| `1440px` | `511.0` | `1.419×` | `2.11u` | `14.2px` | `32.6 × 144.8` | `2.35px` / `0.47px` |

---

### 5. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `security-auditor`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1I-06` (`StudyInsights.tsx:277`: `fillOpacity={0.68}` trên cột dự báo không phải hôm nay) | P3 | Đạt tương phản `4.45/4.12:1` (Sáng) và `4.13/3.76:1` (Tối), vượt WCAG 2.1 SC 1.4.11 (`≥ 3.0:1`). | Thiết kế `docs/PLAN.md` §4.1 |
| `R1I-07` (`StudyInsights.tsx`: vùng chạm cột rộng `~19.2px` ở `375px`) | P3 | Ràng buộc vật lý để hiển thị đủ 15 cột trong `301px` không cuộn ngang (cao `~85.3px`); có đầy đủ điều hướng phím mũi tên và caption. | `docs/PLAN.md` §4.1 |
| `R1I-08` (`LexiconApp.tsx:165`: `activeView` giữ `'study'` nếu `api.decks` rỗng đột ngột) | P3 | Không thể kích hoạt qua UI thường (không có xóa bộ thẻ trong `StudySession`); `studyDeck` trả `null` an toàn rơi về `DeckDashboard`. | Ngoài phạm vi / YAGNI |
| `R1I-09` (`src/core/typed-answer.ts:218`: `WORD_SEPARATOR_RE = /[\s\-\/]/u` không tách `–` / `_`) | P3 | Tập phân tách tối giản theo thiết kế (giữ nguyên `'` trong `"Bernoulli's principle"`). | `docs/PLAN.md` §2.2 |
| `R1I-10` (`StudySession.tsx`: `hintPreview` vẫn tính khi `revealed === true`; nhắc phím ghi `H gợi ý` khi hết lượt/0 ký tự) | P3 | Chi phí không đáng kể trên thẻ đơn, không gây lỗi chức năng hay lộ đáp án. | Ngoài phạm vi / YAGNI |
| `R1I-11` (chưa có DOM unit test & chưa mở trình duyệt thực `MAN-2A`) | P3 | Vitest chạy `node` không cài `jsdom` để giữ tối giản phụ thuộc (`AGENTS.md` §1); CLI review không có headless browser. Nên lướt nhanh trình duyệt thật `320/375/768/1440px` Sáng & Tối sau khi sửa `R2I-01`..`R2I-03`. | `AGENTS.md` §1 & giới hạn CLI |
| `R1I-12` (`DeckDashboard.tsx:187-205` tại `375px` khi `totalDue >= 100`) | P3 | Với 3 chữ số, `flex-wrap` tự xuống dòng an toàn, không tràn ngang hay xáo trộn toolbar dưới. | `docs/PLAN.md` §4.2 |
| `R2I-04` *(mới ghi nhận)* — `StudySession.tsx:975-976` gắn thừa `aria-live="polite"` lên `<div role="status">` của `activeHint`; `:832` badge bộ thẻ bị `truncate` thiếu `title` tooltip | P3 | `role="status"` mặc định đã hàm ý `aria-live="polite"` (vô hại trên hầu hết trình đọc màn hình); tooltip tên bộ thẻ là tinh chỉnh nhỏ ngoài phạm vi tối thiểu. | Ngoài phạm vi / YAGNI |
| `R2I-05` *(mới ghi nhận)* — `StudyInsights.tsx:64-105` phân đoạn rất nhỏ (vd: `1/500 = 0.2%`) hiển thị `0.41px–0.60px` không có `min-width` | P3 | Vạch phân cách đã được ẩn (`< 2u`) nên không che lấp đoạn nhỏ; số liệu chính xác luôn nằm ngay ở bảng chú thích bên dưới. Đặt `min-width` giả tạo sẽ làm sai lệch tỷ lệ trực quan của các nhóm lân cận. | Đánh đổi trực quan / độ chính xác tỷ lệ |
| `R2I-06` *(mới ghi nhận)* — hành vi có sẵn khi gửi `{ deckId: 'deck-A', logId: 'log-in-deck-B' }` (lookup bỏ qua `deckId`, chỉ lọc `latestUndo` sau đó), `onBlur` vs `togglePinDay` trên mobile (giống `R2H-04`), và `FORECAST_LABEL_OFFSETS` cố định `{0,3,7,10,14}` | P3 | Các ca `deckId: 'all'` và `{}` đã khớp 100% giữa SQLite và Supabase RPC; `FORECAST_DAYS` cố định `14` trong ứng dụng. | Có sẵn / YAGNI |
| `R2I-07` *(mới ghi nhận)* — ở tablet dọc `768px` (`< lg`), cột biểu đồ `StudyInsights` trải rộng `678px` (`1.883×`) khiến nhãn trục X `fontSize={10}` phóng to thành `18.8px` (lớn hơn `h2` `14px` và `h3` `12px`) | P3 | Không gây lỗi chức năng, tràn ngang hay va chạm; có thể cân nhắc `max-w-xl` hoặc chuyển lưới `md:` ở đợt tinh chỉnh bố cục tablet sau. | Ngoài phạm vi tối thiểu / UX polish tùy chọn |


---

## Đợt Review Bổ Sung — 2026-12-27 (Giai đoạn 2B)

- **Ngày thực hiện**: 2026-12-27 (kiểm chứng đối kháng độc lập toàn bộ **21 file thay đổi/tạo mới** của **Giai đoạn 2B** trong `git status --short`: 15 file `src/` sửa, 4 file `tests/` sửa, 2 file mới `src/app/api/cards/bulk/route.ts` và `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql`, đối chiếu `AGENTS.md`, `docs/PLAN.md` và `docs/REVIEW_ROUND_1.md` mục `R1J-01`..`R1J-11`).
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(**0 P0 · 0 P1 · 1 P2 · 2 P3 cần hành động** — sửa gọn `R2J-01`..`R2J-03` và chạy lại `npm run typecheck`, `npm test`, `npm run build` exit code `0` trước khi chuyển sang cổng `security-auditor`)*
- **Thống kê phát hiện**: **Actionable**: `3` (`R2J-01` P2, `R2J-02` P3, `R2J-03` P3) | **Explicitly kept / deferred**: `10` (`S-14`, `R1J-06`..`R1J-11` kế thừa + `R2J-04`..`R2J-06` mới ghi nhận)

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `supabase/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ các mục trước đó).

### 1. Kết quả lệnh kiểm chứng & probe độc lập (Windows PowerShell 5.1)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status --short` & `git diff --stat` | **PASS** | Đúng 21 file mã nguồn/test (`19` modified `src/`/`tests/` — `1684 insertions(+), 45 deletions(-)` kể cả `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md` — cộng `2` file mới: `src/app/api/cards/bulk/route.ts`, `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql`). Không chạm `package.json`, `AGENTS.md`, `CHANGELOG.md`, `changes/`. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | **15/15 test files, 135/135 tests passed** (`1.03s`), gồm `validation.test.ts` (8), `repository.test.ts` (10), `supabase-helpers.test.ts` (6), `api-integration.test.ts` (8). |
| `npm run build` (`next build`) | **PASS (`BUILD_EXIT=0`)** | Next.js `16.5.3` (Turbopack), compile `658ms`, TypeScript `1078ms`, route động `ƒ /api/cards/bulk` + đủ 25 routes + `ƒ Proxy (Middleware)`. |
| Quét mẫu cấm, NFC & UTF-8 BOM (21 file Giai đoạn 2B) | **PASS** | **21/21** file `bom=false`, `nfc=true`; **`TOTAL_HITS=0`** cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `renderToString`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `target="_blank"`, `console.*`, inline `#hex` (loại trừ `tests/`), emoji. |
| Kiểm tra CSS bundle Tailwind v4 (`.next/static/chunks/*.css`) | **PASS** | Đã xác nhận phát sinh đủ 23 class mới: `.w-44`, `.-m-1\.5`, `.h-8`, `.w-8`, `.w-10`, `.pt-3\.5`, `.bg-accent\/5`, `.border-accent\/30`, `.bg-subtle\/80`, `.accent-accent`, `.focus-visible\:outline-2`, `.focus-visible\:outline-ring`, `.focus-visible\:outline-offset-2`, `.w-40`, `.sm\:self-end`, `.min-h-10`, `.sm\:grid-cols-2`, `.lg\:grid-cols-5`, `.lg\:col-span-5`, `.border-line`, `.bg-surface`, `.bg-subtle\/40`. |
| Probe SQLite 2A → 2B migration (`node:sqlite` `:memory:`) | **PASS** | Schema 2A (không chứa `cloze`) chạy 2 lệnh `ALTER TABLE settings ADD COLUMN` từ `src/server/db.ts:164-174` giữ nguyên dữ liệu cũ (`daily_new_limit=15`, `accent='en-US'`, `theme='dark'`, `default_study_mode='reverse'`), điền `auto_play_audio=0`, `speech_rate=1`, và **cả hai `CHECK` constraint** chặn `auto_play_audio=2` & `speech_rate=1.5` (`CHECK_OK: true true`). |
| Đối chiếu SQL Migration `20261227000000_add_speech_and_bulk_rpc.sql` vs schema gốc (`20261224000000` + `20261225000000`) | **PASS** | • `restore_backup_tx`: `decks` **6:6**, `cards` **25:25** (0 `formula`/`example`/`notes`), `review_logs` **18:18**, `settings` **8:8**; cả `autoPlayAudio` & `speechRate` đều dùng `coalesce(nullif(..., ''), default)` tương thích ngược (`null` / `""` → `false` / `1`, `'NaN'` bị `CHECK` `23514` chặn).<br>• `bulk_cards_tx`: `SECURITY INVOKER`, `set search_path = ''`, 0 dynamic SQL, `auth.uid()` guard (`42501`); `p_action` `NULL`/lạ → `else` (`22P02`); `p_card_ids` `NULL`/`'{}'`/2D/`> 500`/toàn `NULL`/toàn khoảng trắng → `22P02`; `btrim` + `distinct` + `char_length 1..120`; `v_now := coalesce(p_now, floor(extract(epoch from clock_timestamp()) * 1000)::bigint)` an toàn cho `resetSrs` khi `p_now` là `NULL`; `moveToDeck` kiểm tra quyền sở hữu (`P0002` → `404`); `get diagnostics v_affected = row_count;` chạy ngay sau DML; `delete` cascade `review_logs`; `revoke`/`grant` đúng chữ ký cả 2 RPC. |
| Đối chiếu parity SQLite (`repository.ts`) ↔ Supabase (`supabase-repository.ts`) | **PASS** | Cả 6 bulk actions (`setCardType`, `moveToDeck`, `suspend`, `unsuspend`, `resetSrs`, `delete`), `moveToDeck` rollback `404 'Không tìm thấy bộ thẻ đích.'`, `affectedCount`/`skippedCount` (tính theo số dòng khớp `WHERE id IN (...)`), bảo toàn `last_reviewed_at` (trừ `resetSrs` đặt `null`), `delete` cascade `review_logs`, và toàn bộ filter `listCards` (`deckId`, `state`, `cardType`, `suspended`, `leech`, `tag`, `search`) khớp 100%. |
| Đối chiếu `StudySession.tsx` & `useSpeech.ts` (`autoPlayAudio` anti-spoiler) | **PASS** | • `useSpeech.ts:43-51`: `stop` có deps `[]` (ổn định tham chiếu 100%); `speak` (`:53-94`) có deps `[defaultAccent, defaultRate]`, kẹp tốc độ qua `normalizeSpeechRate`. `resetCardTransientState`, `handleRate`, `handleSuspendCurrentCard`, `handleUndo` chỉ phụ thuộc `speech.stop` (không làm `loadQueue` refetch khi đổi `accent`/`speechRate`).<br>• Đổi tab `Theo thẻ` ↔ `Đảo chiều` ↔ `Gõ từ` (cả click & `ArrowLeft`/`ArrowRight`/`Home`/`End`): `resetCardTransientState()` gọi `speech.stop()` và `setRevealed(false)`; `reverse`/`typed` khi `!revealed` có `isAllowedSide = false` (0 lộ đáp án).<br>• Đánh giá `Again` trên thẻ đơn: `handleRate` gọi `speech.stop()` ngay đầu, reset `lastAutoPlayedKeyRef.current = null` và `setRevealed(false)` batched cùng `setQueueState` — thẻ `standard` đọc lại đúng 1 lần khi quay lại; `reverse`/`typed` không lộ trước khi lật; khi rơi vào `pendingLearningCards`, `loadQueue(false)` lúc đến hạn cũng reset `lastAutoPlayedKeyRef.current = null`.<br>• `Edit` đổi `cardType` `'basic'` → `'typed'` khi `!revealed` (`isAllowedSide = false`) hoặc khi `revealed` (`StudySession.tsx:519-521` ép `setRevealed(false)`): không lộ đáp án.<br>• `CardFormModal.tsx:160-170`: gọi `onClose()` sau `await onSave(...)`, `DialogContent` không giữ exit animation kẹt `[role="dialog"]`; `editingCard` trong deps giúp effect chạy sạch sau khi modal đóng nếu thẻ cũ bị rời hàng đợi. |
| Đối chiếu WCAG 2.1 contrast các bề mặt mới Giai đoạn 2B | **PASS** | • Bulk bar (`text-ink`/`text-muted`/`text-again` trên `bg-subtle/80` pha `canvas`): Sáng **`14.60 / 5.95 / 5.59:1`**, Tối **`13.93 / 5.95 / 8.04:1`**.<br>• Dòng đang chọn (`bg-accent/5` trên `surface` & kết hợp `bg-subtle/40` khi tạm ẩn): `ink`/`muted` Sáng **`15.51 / 6.32 / 5.93:1`**, Tối **`13.78 / 5.89 / 5.58:1`**.<br>• `SettingsModal` khung `Tự động phát âm` (`bg-subtle/40` trên `surface`): `ink` Sáng **`15.85:1`**, Tối **`14.27:1`**; `<Switch>` tắt `5.61–6.89:1`, bật `6.96–11.50:1` (SC 1.4.11 `≥ 3:1`).<br>• Checkbox `accent-accent` trên `surface`: Sáng **`11.50:1`**, Tối **`7.30:1`**. |

### 2. Lens A — Xác minh 5 bản vá Round 1 (`R1J-01`..`R1J-05`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|-------|--------|------------|--------------------|
| `R1J-01` | P2 | **VERIFIED FIXED** | `src/components/CardBrowser.tsx:504`: `<SelectTrigger className="h-8 w-44 text-xs">` (`176px`, trừ `px-3` + `gap-2` + chevron `16px` + viền `2px` còn `~126px` cho `"Nhập chính xác từ"` `~95–105px`). Class `.w-44` có trong CSS bundle. Trên `375px` (`343px` trong `<main px-4>`, `313px` trong bulk bar `px-3.5` + viền): nhóm `bulkCardType` + `Đổi loại` rộng `176 + 6 + ~76 ≈ 258px < 313px`; nhóm `bulkTargetDeckId` (`w-40`) + `Chuyển bộ` rộng `160 + 6 + ~88 ≈ 254px < 313px`. |
| `R1J-02` | P2 | **VERIFIED FIXED** *(kèm `R2J-01`, `R2J-02`)* | `src/components/CardBrowser.tsx:623-637` (tiêu đề) và `:659-669` (từng dòng): bọc mỗi `<input type="checkbox">` trong `<label className="inline-flex h-8 w-8 -m-1.5 cursor-pointer items-center justify-center rounded-md">` (`32×32px ≥ 24×24px` WCAG 2.2 SC 2.5.8). Không xảy ra double-toggle (liên kết `<label>` ngầm chuẩn HTML, không có `onClick` trên `<label>` hay lệch `htmlFor`). Không chồng lấn chữ/nút kế cận (vùng mở rộng `6px` nằm trọn trong đệm `px-3` `12px`, cách nội dung cột `"Từ vựng"` `18px`; theo chiều dọc nằm trong `[4..36px]` của header `40px` và `[8..40px]` của dòng `≥ 60px`, không bị `overflow-x-auto` cắt). `<label>` không chứa text node nên `aria-label` trên `<input>` là tên truy cập chuẩn; tiêu đề đổi động sang `Chọn tối đa 500 thẻ đầu tiên đang hiển thị` khi `cards.length > MAX_BULK_CARD_IDS`. |
| `R1J-03` | P3 | **VERIFIED FIXED** | `src/components/StudySession.tsx:545` (`handleSuspendCurrentCard`), `:591` (`handleRate`), `:623` (`handleUndo`): cả ba hàm đều gọi `speech.stop()` ngay sau điều kiện guard đầu hàm, khai báo `speech.stop` trong dependency array của `useCallback` (ổn định tham chiếu nhờ `[]` ở `useSpeech.ts:43-51`). |
| `R1J-04` | P3 | **VERIFIED FIXED** | `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql:88`: đổi thành `coalesce(nullif(p_settings->>'autoPlayAudio', '')::boolean, false)`, đối xứng hoàn toàn với dòng `89` (`coalesce(nullif(p_settings->>'speechRate', '')::double precision, 1)`). |
| `R1J-05` | P3 | **VERIFIED FIXED** | • `tests/supabase-helpers.test.ts:204-218`: kiểm chứng `mapSupabaseError` với `P0002` (`404 'Không tìm thấy bộ thẻ đích.'`) và `22P02` (`400 'Dữ liệu gửi lên không hợp lệ.'`).<br>• `tests/validation.test.ts:202-215`: kiểm chứng biên `length === MAX_BULK_CARD_IDS (500)` hợp lệ, ID `'a'.repeat(121)`, `123`, và `null` bị từ chối.<br>• `tests/api-integration.test.ts:694-768`: đọc lại `GET /api/cards` kiểm chứng trạng thái thực tế sau `setCardType`, `suspend`, `unsuspend`, `moveToDeck`; test `moveToDeck` thiếu `targetDeckId` → `400`; test `POST /api/study/undo` trả `404` sau `resetSrs`. |

### 3. Lens B — Phát hiện CẦN HÀNH ĐỘNG (phải sửa & kiểm chứng lại trước `security-auditor`)

#### P0 / P1 (0)
*Không phát hiện lỗi P0 hoặc P1.*

#### P2 — Minor (1)

##### `R2J-01` — `CardBrowser.tsx`: trạng thái `indeterminate` của checkbox tiêu đề bị mất (hiện bỏ chọn) sau khi `loadCards()` unmount/remount `<Table>` trong lúc vẫn đang chọn một phần thẻ
- **Vị trí**: `src/components/CardBrowser.tsx:125-128` và `:612-626`.
- **Tái hiện**:
  1. Danh sách hiển thị `[c1, c2, c3]`. Tích chọn `c1` (`selectedIds = {c1}`, `someSelected = true`, `allSelectableSelected = false` → checkbox tiêu đề hiển thị gạch ngang `indeterminate`).
  2. Bấm nút **Sửa** đơn lẻ trên `c1` rồi lưu (hoặc **Tạm ẩn** `c1`, **Đặt lại SRS** `c1`, **Xóa** `c2`, hoặc **Thêm thẻ mới**).
  3. `loadCards()` chạy `setLoading(true)`, làm nhánh ternary ở `:612` **unmount `<Table>`** và hủy node `<input ref={selectAllRef} />` cũ.
  4. Khi `loadCards()` xong (`setLoading(false)`), React mount một node `<input>` mới (mặc định DOM `indeterminate === false`).
  5. Vì `someSelected` vẫn là `true` và `allSelectableSelected` vẫn là `false`, `useEffect` với deps `[someSelected, allSelectableSelected]` tại `:125-128` **không chạy lại**.
  6. Kết quả: thanh thao tác hàng loạt ghi `"Đã chọn 1 thẻ"` với dòng `c1` vẫn đang tích, nhưng checkbox tiêu đề lại hiển thị **trống (bỏ chọn)** thay vì dấu gạch ngang `–`.
- **Cách khắc phục đề xuất**: Thêm `loading` và `selectableCards` vào dependency array ở `src/components/CardBrowser.tsx:128`:
  ```ts
  useEffect(() => {
    if (!selectAllRef.current) return;
    selectAllRef.current.indeterminate = someSelected && !allSelectableSelected;
  }, [someSelected, allSelectableSelected, loading, selectableCards]);
  ```

#### P3 — Actionable trong phạm vi Giai đoạn 2B (2)

##### `R2J-02` — `CardBrowser.tsx`: `<label>` bọc checkbox bị vô hiệu hóa vẫn hiển thị `cursor-pointer`
- **Vị trí**: `src/components/CardBrowser.tsx:623` và `:659`.
- **Mô tả & tác động**: Thẻ `<input>` có `disabled:cursor-not-allowed`, nhưng vùng đệm `8px` của `<label>` bao quanh lại gắn cứng `cursor-pointer`. Khi `bulkBusy === true` hoặc `selectableCards.length === 0`, rê chuột vào viền vùng chạm vẫn hiện hình bàn tay bấm được thay vì `cursor-not-allowed`.
- **Cách khắc phục đề xuất**: Dùng `cn()` để chuyển động class con trỏ theo đúng điều kiện `disabled` của `<input>` (`bulkBusy || selectableCards.length === 0` ở tiêu đề, `bulkBusy` ở từng dòng).

##### `R2J-03` — `CardBrowser.tsx`: 4 nút thao tác đơn lẻ (`Sửa`, `Tạm ẩn`, `Đặt lại SRS`, `Xóa`) vẫn bấm được khi `bulkBusy === true`
- **Vị trí**: `src/components/CardBrowser.tsx:731-775`.
- **Mô tả & tác động**: Trong lúc một lệnh hàng loạt (`delete`, `moveToDeck`, `resetSrs`, `suspend`, ...) đang bay (đặc biệt trên mạng chậm/Supabase), toàn bộ checkbox và nút bulk đã bị khóa, nhưng 4 nút thao tác đơn lẻ trên từng dòng vẫn hoạt động. Người dùng có thể bấm `Xóa`/`Tạm ẩn`/`Đặt lại SRS` lên đúng các thẻ đang nằm trong batch `bulkCardAction`, dẫn tới thông báo lệch `skippedCount`, toast mâu thuẫn và race `loadCards()`.
- **Cách khắc phục đề xuất**: Thêm `disabled={bulkBusy}` vào cả 4 `<Button>` thao tác đơn lẻ tại `src/components/CardBrowser.tsx:731-775`.

### 4. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `security-auditor`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `S-14` (Chỉnh màu swatch trong `StudyInsights`) | P3 | Chủ đích hoãn khỏi Giai đoạn 2B để tập trung vào thao tác thẻ hàng loạt và cài đặt phát âm. | Chỉ đạo trực tiếp của Project Owner (`docs/PLAN.md` §1, mục Giai đoạn 2B) |
| `R1J-06` (`review_logs.deck_id` giữ bộ thẻ cũ sau `moveToDeck`) | P2 | Hành vi khóa ngoại có sẵn tương đương `updateCard({ deckId })`; giữ nguyên trong 2B để không lệch hành vi giữa sửa lẻ và chuyển hàng loạt. Nên tách task riêng nếu muốn `review_logs` đi theo thẻ. | Thiết kế schema hiện hữu (`20261224000000_init_aeromech_schema.sql:52`, `src/server/db.ts:73`) |
| `R1J-07` (`src/hooks/useLexiconApi.ts:563-580`: nhánh `!isThemeChange` của `updateSettings` không đi qua `queue.runBarrier`) | P3 | Không có luồng UI nào gọi `updateSettings` thiếu `theme` (`SettingsModal` luôn gửi đủ 7 trường qua `queue.runBarrier`). | YAGNI / hợp đồng UI hiện hành (`SettingsModal.tsx:96-105`) |
| `R1J-08` (`SettingsModal.tsx:68-78` reset state khi prop `settings` đổi lúc mở modal; bật `autoPlayAudio` khi đang ở `StudySession` chờ lượt kế mới đọc) | P3 | Giữ pattern hiện hữu và tránh phát âm thanh bất ngờ ngay khi đóng modal cài đặt. | Thiết kế anti-spam & pattern hiện hữu (`docs/PLAN.md` §5.5) |
| `R1J-09` (`CardBrowser.tsx`: nút `Đặt lại SRS` đơn lẻ không mở `ConfirmDialog`) | P3 | Thao tác hàng loạt `resetSrs` và `delete` đều đã dùng `ConfirmDialog` (0 `window.confirm`); nút đơn lẻ giữ hành vi cũ ngoài phạm vi 2B. | Phạm vi `docs/PLAN.md` §5.3 |
| `R1J-10` (`ToastHost.tsx:15` `z-[60]` trên `AlertDialog` `z-50` khi lỗi thao tác hàng loạt) | P3 | Toast vẫn đọc qua `aria-live` và tự tắt sau `4.8s` (hành vi phân tầng sẵn có). | Kiến trúc `ToastHost` / Radix `AlertDialog` hiện hữu |
| `R1J-11` (Chưa có DOM unit test & chưa kiểm tra trình duyệt thực `MAN-2B`) | P3 | Vitest chạy `node` không cài `jsdom` để tối giản phụ thuộc; CLI review không chạy headless browser. Cần lướt nhanh trình duyệt thật `375px`/`1440px`, Sáng & Tối sau khi sửa `R2J-01`..`R2J-03`. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R2J-04` *(mới ghi nhận)* — `StudySession.tsx:391-421`: chuyển `Theo thẻ` → `Đảo chiều`/`Gõ từ` (chưa lật) → `Theo thẻ` (chưa lật) hoặc sửa `term` trên thẻ `standard` chưa lật giữ nguyên `lastAutoPlayedKeyRef` nên không tự đọc lại | P3 | Tránh spam âm thanh khi người dùng lướt nhanh qua lại giữa các tab hoặc sửa chính tả; nút loa và phím `A` vẫn đọc lại ngay tức thì. | Thiết kế anti-spam & ngoài phạm vi tối thiểu |
| `R2J-05` *(mới ghi nhận)* — `tests/repository.test.ts` (`REP-08`) kiểm tra nhánh rebuild `cloze` cũ thay vì nhánh 2A → 2B `ALTER TABLE settings ADD COLUMN` trực tiếp (`src/server/db.ts:164-174`) | P3 | Nhánh 2A → 2B đã được kiểm chứng trực tiếp bằng `node:sqlite` `:memory:` probe (cả 2 cột mặc định và `CHECK` constraint đều pass); bổ sung test riêng là tùy chọn. | Ngoài phạm vi tối thiểu / không phải bug |
| `R2J-06` *(mới ghi nhận)* — `CardBrowser.tsx:144-146, 375-469`: bộ lọc vẫn bấm được trong lúc `bulkBusy === true` nên đổi bộ lọc giữa request sẽ ẩn thanh bulk bar sớm | P3 | Không gây lỗi hay mất dữ liệu vì `selectedCardIds` đã được chụp khi bấm gửi và toast kết quả vẫn hiển thị bình thường; chỉ là tinh chỉnh UX nhỏ. | YAGNI / ngoài phạm vi tối thiểu |


---

## Đợt Review Bổ Sung — 2026-12-27 (Đổi tên dự án sang TechLex)

- **Ngày thực hiện**: 2026-12-27 (kiểm chứng đối kháng độc lập toàn bộ **15 file thay đổi** của đợt đổi tên — 14 file văn bản + `public/mau-nhap-the-huong-dan.xlsx` sinh lại — đối chiếu `AGENTS.md`, `docs/PLAN.md` mục `## Kế Hoạch Bổ Sung — 2026-12-27 (Đổi tên dự án sang TechLex)` và `docs/REVIEW_ROUND_1.md`).
- **Phán quyết (Verdict)**: **`APPROVE`** *(**0 P0 · 0 P1 · 0 P2 · 0 P3 cần hành động** — đủ điều kiện chuyển sang cổng `security-auditor` theo `AGENTS.md` §7)*.
- **Thống kê phát hiện**: **Actionable**: `0` | **Explicitly kept / deferred**: `16` (`R1K-01`..`R1K-12` kế thừa từ Round 1 + `R2K-01`..`R2K-04` ghi nhận độc lập mới ở Round 2).

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `scripts/`, `public/`, `package.json`, `package-lock.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ các phần trước đó).

### 1. Kết quả kiểm chứng độc lập (Windows PowerShell 5.1)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | **15/15 test files, 135/135 tests passed** (`1.30s`), gồm `API-I06` (`REN-01`), `XLS-06` (`REN-02`), `XLS-09` (`REN-03`), `XLS-07` (`REN-04`). |
| `npm run build` (`next build`) | **PASS (`BUILD_EXIT=0`)** | Next.js `16.5.3` (Turbopack), compile `837ms`, TypeScript `1604ms`, `Generating static pages (2/2)` sạch sẽ. |
| `npm ls --depth=0` (`REN-05`) | **PASS (`NPM_LS_EXIT=0`)** | Hiển thị `techlex@1.0.0`, toàn bộ dependency khớp `package.json`/`package-lock.json`. |
| `git status` & `git diff --stat` | **PASS** | 17 file modified (đúng **15 file** đổi tên + `docs/PLAN.md` + `docs/REVIEW_ROUND_1.md`), 0 file untracked. 14/14 file văn bản đổi tên không BOM và chuẩn NFC 100% (`docs/REVIEW_ROUND_1.md` báo `nfc: false` do ví dụ NFD lịch sử ở mục cũ). |
| `package.json` & `package-lock.json` | **PASS** | `package.json`: chỉ đổi 2 key `name` (`aeromech-lexicon` → `techlex`) và `description` (`AeroMech Lexicon` → `TechLex`). `package-lock.json`: chỉ đổi top-level `name` và `packages[""].name` (0 thay đổi dependency, version hay integrity hash). |
| `AGENTS.md` (2 block Next.js) | **PASS** | Chỉ sửa dòng `2`, `5`, `7` (giữ `AeroMech Lexicon` kèm ghi chú tên thư mục vật lý), `8`. So khớp byte-for-byte với `HEAD`: `BEGIN:nextjs-agent-rules` (`exactMatch: true`, len `674`) và `BEGIN:nextjs-agent-upgrade` (`exactMatch: true`, len `347`). |
| `changes/README.md` (kiểm tra link lịch sử) | **PASS** | Chỉ sửa dòng `3` (`**AeroMech Lexicon**` → `**TechLex**`). Đếm tự động **15/15 liên kết `./2026-*.md`** đều tồn tại thực trên đĩa (`Missing links: []`). |
| Quét brand sót (`src/`, `scripts/`, `package*.json`, toàn repo) | **PASS** | • `git grep -i -n -E 'aeromech|aero[\s_-]mech|chuyen[\s_-]anh|chuyên anh'` (loại trừ `docs/`, `CHANGELOG.md`, `changes/`): **0 kết quả** trong `src/`, `scripts/`, `package.json`, `package-lock.json`; chỉ còn `AGENTS.md:7`, 3 comment migration cũ và test allowlist (`tests/api-integration.test.ts:102`, `tests/edge-cases.test.ts:45`, `tests/fixes-regression.test.ts:39`, `tests/repository.test.ts:172`, `tests/auth-email-confirm.test.ts`, và assertion phủ định `tests/excel.test.ts:269`).<br>• `git grep -i -n 'lexicon'` trên `src/`, `scripts/`, `package*.json`: chỉ còn định danh kỹ thuật nội bộ (`LexiconApp`, `useLexiconApi`, `LexiconCard`, `LexiconRepository`, `openLexiconDatabase`, `layoutId`, `THEME_COOKIE_NAME`, `data/lexicon.db`, fallback `'lexicon-export'`).<br>• `git grep -i -n 'aero'` trên `src/`, `scripts/`, `package*.json`: chỉ còn thuật ngữ chuyên ngành (`Aerodynamics`, `Aerospace`, `aerodynamic`, `AERODYNAMICS_ENTRIES`, `deck-aerodynamics-flight`, `seed-aero-*`).<br>• `git grep` URL/email trong `src/` & `scripts/`: chỉ còn `placeholder="ban@example.com"` ở `src/components/LoginForm.tsx:315` (cùng Google Fonts / W3C / SheetJS). |
| `public/mau-nhap-the-huong-dan.xlsx` (SheetJS + XML ZIP thô) | **PASS** | Diff từng ô `HEAD` vs hiện tại: chỉ đổi đúng 2 ô **`Hướng dẫn!A1`** (`... — AEROMECH LEXICON` → `... — TECHLEX`, 46 → 37 ký tự) và **`Hướng dẫn!B9`** (`Mở AeroMech Lexicon → ...` → `Mở TechLex → ...`, 59 → 50 ký tự). `docProps/app.xml` (`Application: SheetJS`) và `docProps/core.xml` có `0` `aeromech`/`lexicon`/`techlex`. Quét đủ **11/11 entry ZIP XML**: `0` thẻ công thức `<f[\s>]`, dung lượng `15687 → 15671` bytes. |
| `public/mau-tu-vung-co-khi-hang-khong.xlsx` | **PASS** | Không thay đổi (`git diff` rỗng); kiểm tra lại 11/11 entry ZIP XML: `0` `aeromech`, `0` `lexicon`, `0` `techlex`, `0` công thức. |
| Backup/restore & `sanitizeSheetName` | **PASS** | `src/app/api/backup/route.ts:16` và `src/components/SettingsModal.tsx:119` đều dùng `` `techlex-backup-${getLocalDateKey(...)}.json` ``. `serializeBackup` (`src/core/validation.ts:980-990`) chỉ xuất `{ schemaVersion, exportedAt, decks, cards, reviewLogs, settings }`, và `validateAppState` (`:680-978`) cùng `POST /api/backup/restore` (`route.ts:27-35`) không kiểm tra tên file hay trường thương hiệu → **mọi bản sao lưu `aeromech-lexicon-backup-*.json` cũ đều khôi phục tương thích 100%**. `sanitizeSheetName` (`src/core/excel.ts:210-211`) trả `'TechLex'` khi rỗng hoặc chỉ chứa ký tự bị loại bỏ. |
| Bố cục & Accessibility khi tên rút gọn (`AeroMech Lexicon` → `TechLex`) | **PASS** | • `AppHeader.tsx:59-112`: logo `<button>` có tên truy cập `"TechLex"` (`Compass` gắn `aria-hidden="true"`). Ở **`375px`** (`343px` khả dụng trong `px-4`): logo `~102px` + gap `12px` + nút phải `70px` (local) / `108px` (Supabase) = `184–222px << 343px` (rộng rãi hơn trước, không tràn ngang). Ở **`1440px`**: `max-w-6xl`, không chồng lấn/cắt chữ (xem ghi chú nhỏ `R2K-02`).<br>• `LoginForm.tsx:203-211`: `h1` `"TechLex"` căn giữa trong `max-w-md` gọn sạch ở cả `375px` và `1440px`.<br>• `LexiconApp.tsx:223-225`: `<footer>` `"TechLex"` căn giữa sạch sẽ.<br>• `mau-nhap-the-huong-dan.xlsx`: `Hướng dẫn!A1` gộp `A1:D1` (tổng `wch = 166`, chứa 37 ký tự dư dả); `B9` (`wch: 28`, 50 ký tự) ngắn hơn 9 ký tự so với bản cũ (xem `R2K-03`). |

### 2. Xác minh lại kết quả Round 1 (`R1K-01`..`R1K-12`)

Round 1 ghi nhận `0` phát hiện cần hành động (`APPROVE`) và `12` mục chủ đích giữ nguyên/hoãn (`R1K-01`..`R1K-12`). Kiểm chứng độc lập xác nhận:
- **12/12 mục `R1K-01`..`R1K-12` ĐỀU ĐÚNG** và khớp hoàn toàn với `docs/PLAN.md` §1, §2B, §4 và trạng thái thực tế trong repo.
- `<title>` tại `src/app/layout.tsx:8` (`'TechLex — Cơ khí & Hàng không SRS'`) được `/login` kế thừa tự động (`src/app/login/page.tsx` không ghi đè `metadata`).

### 3. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings — phải sửa trước `security-auditor`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Actionable trong phạm vi (0)
*Không phát hiện lỗi P3 cần hành động trong phạm vi đợt đổi tên sang TechLex.*

### 4. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN & Ghi chú quan sát không chặn (`security-auditor`)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `R1K-01` (`AGENTS.md:7`: ``Thư mục gốc (Workspace root): `AeroMech Lexicon` ``) | Chủ đích giữ nguyên | Phản ánh tên thư mục vật lý hiện tại trên ổ đĩa (`c:\Users\ADMIN\Documents\AeroMech Lexicon`). | `docs/PLAN.md` §2A, §4.4 |
| `R1K-02` (`docs/*` các mục cũ, `CHANGELOG.md`, `changes/2026-*.md`, `changes/README.md:22`) | Chủ đích giữ nguyên | Hồ sơ lịch sử dự án — không viết lại lịch sử các đợt trước. | `docs/PLAN.md` §2B |
| `R1K-03` (`supabase/migrations/20261224000000_init_aeromech_schema.sql`, `20261225000000_*.sql`, `20261227000000_*.sql` — tên file & dòng 1 `-- AeroMech Lexicon`) | Chủ đích giữ nguyên | Migration SQL đã áp dụng — cấm sửa hoặc đổi tên để tránh lệch lịch sử migration. | `docs/PLAN.md` §2B |
| `R1K-04` (`data/lexicon.db` & `src/server/db.ts:94`) | Chủ đích giữ nguyên | Giữ đường dẫn SQLite cục bộ tránh tạo DB rỗng mới và mất dữ liệu hiện có. | `docs/PLAN.md` §2B |
| `R1K-05` (`THEME_COOKIE_NAME = 'lexicon_theme'` tại `src/core/types.ts:306`) | Chủ đích giữ nguyên | Tránh làm mất tùy chọn giao diện Sáng/Tối đã lưu của người dùng. | `docs/PLAN.md` §2B |
| `R1K-06` (`seed-aero-*` tại `src/core/seed.ts:239`) | Chủ đích giữ nguyên | Tránh phá tính lũy đẳng khi re-seed và khóa ngoại thẻ mẫu. | `docs/PLAN.md` §2B |
| `R1K-07` (`public/mau-tu-vung-co-khi-hang-khong.xlsx`, `scripts/generate-sample-xlsx.mjs`, URL `/mau-*.xlsx` tại `DeckDashboard.tsx:216-231` & `ImportWizard.tsx:274-284`) | Chủ đích giữ nguyên | Bảo toàn URL/bookmark tải template; file sample đã kiểm chứng `0` `aeromech`, `0` `lexicon`, `0` `techlex`, `0` công thức. | `docs/PLAN.md` §2B |
| `R1K-08` (Định danh TypeScript / animation nội bộ: `LexiconApp`, `useLexiconApi`, `UseLexiconApiResult`, `LexiconCard`, `layoutId="lexicon-active-nav"`, `layoutId="lexicon-study-mode"`, `openLexiconDatabase`, `LexiconRepository`, `AsyncLexiconRepository`, `createLexiconRepository`, `globalForLexicon`, `__lexiconRepository`, fallback `'lexicon-export'` tại `http.ts:260,274` & `download.ts:1`, tiền tố thư mục tạm test `aeromech-*`) | Chủ đích giữ nguyên | Ký hiệu kỹ thuật nội bộ / tiền tố thư mục tạm test, không hiển thị tới người dùng; tránh diff thừa gây rủi ro. | `docs/PLAN.md` §2B |
| `R1K-09` (`tests/auth-email-confirm.test.ts` — URL `https://aeromech-lexicon.vercel.app`) | Chủ đích giữ nguyên | Khớp tên miền Vercel live hiện tại; chỉ cập nhật nếu Project Owner đổi dự án/subdomain Vercel. | `docs/PLAN.md` §2B, §4.2 |
| `R1K-10` (Phụ đề chuyên ngành `Cơ khí & Hàng không SRS` / `Mechanical & Aerospace Engineering` trong `src/app/layout.tsx:8-10`, `package.json:5`, `scripts/generate-template-xlsx.mjs:14`) | Chủ đích giữ nguyên | Yêu cầu người dùng chỉ đổi tên thương hiệu sang `TechLex`, giữ nguyên phạm vi chuyên ngành. | `docs/PLAN.md` §1 |
| `R1K-11` (Hạ tầng ngoài code: GitHub remote `https://github.com/hunght37/aeromech-lexicon.git`, Vercel project/subdomain & Supabase Auth Site/Redirect URLs, tên dự án Supabase, tên thư mục cục bộ) | Hoãn / Ngoài phạm vi code | Cần thao tác thủ công tùy chọn từ Project Owner bên ngoài repo. | `docs/PLAN.md` §4 |
| `R1K-12` (`REN-06`: kiểm chứng trực quan trình duyệt thực trên `/` và `/login` Sáng/Tối) | Hoãn (giới hạn môi trường CLI) | CLI review không chạy headless browser; đã kiểm chứng mã nguồn SSR/client, tính toán bố cục `375px`/`1440px` và bản build production. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R2K-01` *(mới ghi nhận)* — `tests/api-integration.test.ts:485` kiểm tra `toContain('techlex-backup-')` thay vì regex chặt `techlex-backup-\d{4}-\d{2}-\d{2}\.json` | Ghi nhận không chặn (Info) | Giữ đúng phong cách assertion cũ và khớp đặc tả `REN-01` trong `docs/PLAN.md` §5; `src/app/api/backup/route.ts:16` vẫn dùng `getLocalDateKey(now)` cho định dạng `YYYY-MM-DD.json`. | `docs/PLAN.md` §5 (`REN-01`) & YAGNI |
| `R2K-02` *(mới ghi nhận)* — `AppHeader.tsx:58-112` ở `1440px`: do `TechLex` hẹp hơn `AeroMech Lexicon` (~72px), cụm `<nav>` nằm giữa `justify-between` dịch trái nhẹ (~36px) so với trước (đặc biệt khi hiện email pill ở `lg:`) | Ghi nhận không chặn (Cosmetic) | Hành vi flexbox `justify-between` chuẩn, không tràn/chồng lấn/cắt chữ; không cần thêm CSS grid 3 cột ngoài phạm vi đổi tên. | YAGNI / phạm vi đổi tên tối thiểu |
| `R2K-03` *(mới ghi nhận)* — `public/mau-nhap-the-huong-dan.xlsx` (`xl/styles.xml`): SheetJS CE không ghi thuộc tính `wrapText` cho `Hướng dẫn!B9` (`wch: 28`, 50 ký tự) | Ghi nhận không chặn (Pre-existing) | Giống hệt `HEAD` trước đó (cải thiện 9 ký tự so với 59 ký tự cũ); các dòng kế cận `B6..B8, B10` đã dài 61–84 ký tự. | Giới hạn định dạng SheetJS CE & ngoài phạm vi |
| `R2K-04` *(mới ghi nhận)* — `SettingsModal.tsx:119` (`Date.now()` client) vs `src/app/api/backup/route.ts:16` (`Date.now()` server) khi bấm tải ngay sát mốc `00:00` địa phương | Ghi nhận không chặn (Pre-existing) | Có thể lệch 1 ngày tên file nếu bấm lúc `23:59:59.999` và server xử lý lúc `00:00:00.001`; hành vi có sẵn trước đợt đổi tên, không ảnh hưởng dữ liệu hay khôi phục. | Hành vi có sẵn / ngoài phạm vi |


---

## Đợt Review Bổ Sung — 2026-12-27 (Rút gọn title trang thành TechLex)

- **Ngày thực hiện**: 2026-12-27 (kiểm chứng đối kháng độc lập `git diff -- src/app/layout.tsx` đối chiếu `AGENTS.md`, `docs/PLAN.md` mục `## Kế Hoạch Bổ Sung — 2026-12-27 (Rút gọn title trang thành TechLex)` và `docs/REVIEW_ROUND_1.md`).
- **Phán quyết (Verdict)**: **`APPROVE`** *(**0 P0 · 0 P1 · 0 P2 · 0 P3 cần hành động** — đủ điều kiện chuyển sang cổng `security-auditor` theo `AGENTS.md` §7)*.
- **Thống kê phát hiện**: **Actionable**: `0` | **Explicitly kept / deferred**: `4` (`R1L-01`..`R1L-03` xác minh độc lập từ Round 1 + `R2L-01` ghi nhận quan sát không chặn mới ở Round 2).

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ các phần trước đó).

### 1. Kết quả kiểm chứng độc lập (Windows PowerShell 5.1)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status --short` & `git diff -- src/app/layout.tsx` | **PASS** | Chỉ `M src/app/layout.tsx` (`1` dòng: `-  title: 'TechLex — Cơ khí & Hàng không SRS',` → `+  title: 'TechLex',`), cùng `M docs/PLAN.md` (`+30`) và `M docs/REVIEW_ROUND_1.md` (`+29`); `0` file untracked, `0` sửa ngoài phạm vi. |
| Không có route/file ghi đè `<title>` hay `metadata` | **PASS** | `src/app/` chỉ có 1 layout duy nhất (`src/app/layout.tsx`) và 2 trang (`src/app/page.tsx`, `src/app/login/page.tsx` — đều không khai báo `metadata`/`generateMetadata` nên kế thừa `title: 'TechLex'`). Quét `src/`, `tests/`, `next.config.ts`, `src/proxy.ts`: `0` kết quả cho `document.title`, `openGraph`, `twitter:`, `appleWebApp`, `applicationName`, `manifest`, `titleTemplate`, `template:`, `TechLex —`. Các khớp khác chỉ là `ConfirmDialog.tsx:18` (prop `title: string`), SVG tooltip `<title>` tại `ReviewHeatmap.tsx:230` & `StudyInsights.tsx:343`. `src/proxy.ts` chỉ ủy quyền `updateSession(request)`. Mọi tham chiếu `document.` trong `src/` chỉ là `querySelector`, `documentElement.classList`, `createElement('a')`, hoặc MIME `.xlsx`. `public/` chỉ có 2 file `.xlsx`. |
| Bảo toàn `metadata.description` & SSR dark mode cookie | **PASS** | `src/app/layout.tsx` (37 dòng): giữ nguyên `metadata.description` (`:9–10`, khớp duy nhất khi quét `Cơ khí & Hàng không` trong `src/`), `import 'katex/dist/katex.min.css'` (`:3`), Google Fonts `<link>` (`:25–30`), không inline `<script>`, đọc `THEME_COOKIE_NAME` (`'lexicon_theme'`) qua `await cookies()` (`:18–20`) để gắn `className={isDark ? 'dark' : undefined}` lên `<html lang="vi" ... suppressHydrationWarning>` (`:23`). |
| Mã hóa UTF-8 & chuẩn hóa NFC | **PASS** | `src/app/layout.tsx`: `1424` bytes, `hasBOM: false`, `isNFC: true`, `hasCR: false` (LF), `hasReplacementChar: false`, dòng 8 chính xác là `"  title: 'TechLex',"`. |
| `npm run typecheck` | **PASS (`TYPECHECK_EXIT=0`)** | `tsc --noEmit` 0 lỗi. |
| `npm test` | **PASS (`TEST_EXIT=0`)** | `15/15` test files, `135/135` tests passed (`1.40s`). |
| `npm run build` | **PASS (`BUILD_EXIT=0`)** | Next.js `16.5.3` (Turbopack), compile `835ms`, TypeScript `1941ms`, `Generating static pages (2/2)` (`122ms`), toàn bộ 27 route (gồm `/_not-found`) + proxy build sạch. |

### 2. Xác minh Round 1 (`R1L-01`..`R1L-03`) & Phát hiện mới

- Round 1 báo `0` phát hiện cần hành động (`APPROVE`); kiểm chứng độc lập xác nhận cả 3 mục `R1L-01`..`R1L-03` đều chính xác.
- **Phát hiện CẦN HÀNH ĐỘNG (Actionable)**: **P0: 0 · P1: 0 · P2: 0 · P3: 0** (Tổng: `0`).

### 3. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN & Ghi chú không chặn (`security-auditor`)

| Mã ID | Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|------|-------------------------|------------------|
| `R1L-01` (`src/app/layout.tsx:9–10`: `metadata.description`) | Chủ đích giữ nguyên | Yêu cầu người dùng chỉ rút gọn `title` thành `TechLex`; mô tả chuyên ngành Cơ khí & Hàng không – Vũ trụ giữ nguyên. | `docs/PLAN.md` §1 |
| `R1L-02` (Không thêm test riêng cho literal `metadata.title`) | Chủ đích giữ nguyên | YAGNI cho thay đổi literal 1 dòng; `tsc --noEmit` và `next build` đã xác nhận kiểu `Metadata` hợp lệ. | `docs/PLAN.md` §4.1 |
| `R1L-03` (Kiểm chứng trực tiếp `<title>TechLex</title>` trên server sống / trình duyệt cho `/` và `/login`) | Hoãn (giới hạn môi trường CLI) | Không chạy server/headless browser trong bước review tĩnh; cấu trúc kế thừa `RootLayout`, diff 1 dòng và `next build` đã xác nhận đạt. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R2L-01` *(mới ghi nhận)* — Route mặc định `/_not-found` của Next.js | Ghi nhận không chặn (Info / Pre-existing) | Dự án chưa có `src/app/not-found.tsx` tùy chỉnh, nên trang 404 mặc định của Next.js có thể tự đặt title 404 mặc định dù dùng chung `RootLayout`. Ngoài phạm vi task rút gọn `title` ứng dụng (YAGNI). | Hành vi mặc định Next.js 16 & phạm vi `docs/PLAN.md` §1 |


---

## Đợt Review Bổ Sung — 2026-12-27 (Tự động tạo 2 loại thẻ còn lại chưa có)

- **Ngày thực hiện**: 2026-12-27 (kiểm chứng đối kháng độc lập `git diff`, 3 file mới chưa track `src/core/card-variants.ts`, `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql`, `tests/card-variants.test.ts` và toàn bộ caller/migration liên kết, đối chiếu `AGENTS.md`, `docs/PLAN.md` mục `## Kế Hoạch Bổ Sung — 2026-12-27 (Tự động tạo 2 loại thẻ còn lại chưa có)` và `docs/REVIEW_ROUND_1.md` mục `R1M-01..09`).
- **ID prefix mới**: `R2M-*` *(tiếp nối `R2K-*` và `R2L-*` trong tệp này)*.
- **Phán quyết (Verdict)**: **`APPROVE`** *(**0 P0 · 0 P1 · 0 P2 · 0 P3 cần hành động** — cả 3 mục cần hành động của Round 1 (`R1M-01`, `R1M-02`, `R1M-03`) đều đã được sửa thực chất và kiểm chứng; đủ điều kiện chuyển sang cổng `security-auditor` theo `AGENTS.md` §7)*.
- **Thống kê phát hiện**: **Actionable**: `0` | **Explicitly kept / deferred / info**: `10` (`R1M-04`..`R1M-09` kế thừa từ Round 1 + `R2M-01`..`R2M-04` ghi nhận độc lập mới ở Round 2).

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `supabase/`, `scripts/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ lịch sử trước đó).

### 1. Kết quả kiểm chứng độc lập (Windows PowerShell 5.1)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status` & phạm vi file | **PASS** | Đúng 16 file code/test sửa + 3 file mới (`src/core/card-variants.ts`, `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql`, `tests/card-variants.test.ts`) + `docs/PLAN.md` & `docs/REVIEW_ROUND_1.md`; `0` sửa ngoài phạm vi (`StudySession.tsx`, `src/server/db.ts`, `api/cards/[id]/route.ts`, `package.json` nguyên vẹn). |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | **16/16 test files, 142/142 tests passed** (`1.38s`), bao gồm `VAR-01..03`, `VAL-08`, `REP-12`, `API-I09`, `SUP-02`. |
| `npm run build` (`next build`) | **PASS (`BUILD_EXIT=0`)** | Next.js `16.5.3` (Turbopack), compile `843ms`, TypeScript `1682ms`, `Generating static pages (2/2)` (`138ms`), toàn bộ 26 route + proxy build sạch. |
| Quét BOM, NFC, mẫu cấm & `aeromech` (19 file code/test/migration) | **PASS** | **19/19** file `BOM=false`, `NFC=true`; `0` hit cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `renderToString`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `console.*`. `0` hit `aeromech` trong `src/` và migration mới (chỉ còn 2 tiền tố thư mục tạm test `aeromech-api-`/`aeromech-migrate-` trong `tests/api-integration.test.ts` & `tests/repository.test.ts`, thuộc allowlist `R1K-08`). |
| Đồng bộ `norm_term` / `normTerm` trên toàn bộ đường ghi | **PASS** | `git grep` xác nhận mọi đường ghi SQLite (`db.ts`, `repository.ts`) và Supabase (`supabase-mappers.ts`, `supabase-repository.ts`) đều tính `norm_term` qua `normalizeForCompare(term)` (`src/core/text.ts:1-3`: NFC → `trim()` → gộp `\s+` → `toLowerCase()`). Không lọc `suspended` khi truy vấn trùng loại. *(Xem lưu ý biên cực hiếm `R2M-03`.)* |
| Đối chiếu tĩnh PL/pgSQL từng dòng `20261227010000_add_create_card_variants_rpc.sql` | **PASS** | • Dòng `1`: `-- TechLex — ...`. `SECURITY INVOKER`, `set search_path = ''`, mọi hàm hệ thống đều `pg_catalog.*` (`jsonb_typeof`, `btrim`, `jsonb_array_length`, `jsonb_array_elements`, `pg_advisory_xact_lock`, `hashtextextended`, `chr`, `array_agg`, `to_jsonb`, `jsonb_build_array`, `jsonb_build_object`) + `auth.uid()`; `char_length`, `coalesce`, `nullif` là keyword/builtin phân giải thẳng về `pg_catalog`, toán tử `->`/`->>`/`?`/`#>>`/`||` luôn hiện hữu trong `pg_catalog`.<br>• **`tags` (`:126-140`)**: tách riêng kiểm tra `is distinct from 'array'` (tránh lỗi `22023` nếu truyền scalar/object) trước `jsonb_array_length > 20` và `exists (select 1 from pg_catalog.jsonb_array_elements(...) as tag(elem) where ... tag.elem #>> '{}' ...)`. Kiểm chứng biên: lược bỏ/`null` → `'[]'::jsonb`; `'[]'` → `'[]'::jsonb`; `20` phần tử / tag `60` ký tự → hợp lệ; `21` phần tử / tag `61` ký tự / `[123]` / `[null]` / `[true]` / `[{}]` / `[[]]` → `22P02`; `#>> '{}'` an toàn ngay cả khi PG đánh giá lại `OR`. *(Xem ghi chú tag rỗng/khoảng trắng `R2M-02`.)*<br>• **`p_primary_card` & `p_sibling_cards`**: `p_sibling_cards` default `'[]'::jsonb`, truyền `null` tường minh → `22P02`, tối đa 2 phần tử, `id` đã `btrim` khác rỗng/`<= 120`/không trùng `v_primary_id` hay nhau, `cardType` thuộc `('basic','reverse','typed')`/khác `v_primary_type`/không trùng nhau; `v_created_at`/`v_updated_at`/`v_due_at` bắt cả `invalid_text_representation` và `numeric_value_out_of_range`.<br>• **Concurrency & RLS**: kiểm tra quyền sở hữu `decks` (`P0002` → `404`), khóa `pg_advisory_xact_lock(hashtextextended(v_uid::text || chr(31) || v_deck_id || chr(31) || v_norm_term, 0))` trước `SELECT ... array_agg(distinct card_type)` (dưới `READ COMMITTED`, statement kế tiếp thấy bản ghi vừa commit của transaction trước). Đúng **25:25 cột** khớp schema sau `20261225000000` (không có `formula`/`example`/`notes`); `returning * into v_row` + `pg_catalog.to_jsonb(v_row)` tự bỏ qua cột dropped; tái sử dụng `v_sib_rec` qua 2 vòng lặp cùng shape `select elem` hợp lệ trong PL/pgSQL; `revoke ... from public, anon; grant ... to authenticated;`. |
| `CardFormModal`, `DeckDashboard`, `CardBrowser`, `StudySession` (A11y / Focus / `375px` / Dark Mode / Undo) | **PASS** | • `CardFormModal.tsx:265-288`: Switch mặc định ON (`useState(true)`), ẩn hoàn toàn và không gửi cờ khi `editingCard !== null`, reset về `true` khi đóng/mở lại tạo mới (`prevResetKeyRef`), giữ nguyên trạng thái toggle khi đổi `cardType`/`deckId` trong cùng phiên mở hoặc khi lỗi API. `CardBrowser.tsx:374` & `DeckDashboard.tsx:261` đều `disabled={decks.length === 0}` nên không thể mở form tạo khi chưa có deck.<br>• **Focus/Keyboard/ARIA**: `<label htmlFor="card-auto-create-variants">` + `aria-describedby="card-auto-create-variants-desc"` cập nhật động theo `cardType`; Switch dùng Radix `<button type="button" role="switch">` (ổn định `id` khi đổi `cardType`, `Space` bật/tắt không submit form, `Enter` không submit form, `Esc` đóng dialog). Không sửa bất kỳ `<Label>` đã duyệt nào.<br>• **Responsive `375px` & WCAG AA**: `min-w-0` trên `<form>` và khối text + `shrink-0` trên Switch (`w-9`) giúp mô tả tự xuống dòng không tràn ngang. Cặp màu `text-ink`/`text-muted` trên `bg-subtle/40` pha `surface` đã kiểm chứng đạt `15.85 / 6.45:1` (Sáng) và `14.27 / 6.12:1` (Tối); track/thumb `Switch` vượt SC 1.4.11 (`>= 3:1`). Tôn trọng `<MotionConfig reducedMotion="user">`.<br>• **Tương tác Undo**: `createCardWithVariants` không ghi `review_logs` và đặt `last_reviewed_at = null`, nên `latestUndo` hoàn toàn không bị ảnh hưởng. |

### 2. Lens A — Xác minh bản vá Round 1 (`R1M-01..03`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|-------|--------|------------|--------------------|
| `R1M-01` | P3 | **VERIFIED FIXED** | `src/core/card-variants.ts:36` đổi sang `result.createdCards.filter((c) => c.id !== result.card.id)`. Kiểm tra đủ mọi nhánh: `[primary]`+`[]`, `[primary, sib1, sib2]`+`[]`, `[primary, sib1]`+`[sib2]`, `[primary]`+`[sib1, sib2]`, `[reverse, basic]`+`[typed]`, và `[typed]` (mất `primary` ở index 0)+`[]` — không nhánh nào bỏ sót thẻ anh em (`tests/card-variants.test.ts:116-135`). *(Với payload mâu thuẫn phi thực tế `[primary, sib1, sib2]` kèm `skippedTypes: [sib1]`, nhánh 3 vẫn in chuỗi không crash; không thể xảy ra từ SQLite/Postgres vì created và skipped loại trừ nhau.)* |
| `R1M-02` | P3 | **VERIFIED FIXED** | `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql:1` đổi comment sang `-- TechLex — ...`; `:126-140` tách guard `array` rồi kiểm tra `<= 20` phần tử, kiểu `string`, độ dài `char_length(tag.elem #>> '{}') <= 60` với đầy đủ tiền tố `pg_catalog.*`. *(Ghi chú nhỏ tag rỗng `""`/`"   "` tại `R2M-02`.)* |
| `R1M-03` | P3 | **VERIFIED FIXED** | `tests/supabase-helpers.test.ts:328-355` (`SUP-02`) kiểm tra đủ các nhánh fallback `createdCards` (lược bỏ, rỗng `[]`, toàn phần tử lỗi, mảng trộn `[null, row3, 'bad']`); `tests/repository.test.ts:660-662` (`REP-12` bước 10) khẳng định `missingDeckError instanceof RepositoryError` và `status === 404`. |

### 3. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings — phải sửa trước `security-auditor`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Actionable trong phạm vi (0)
*Không phát hiện lỗi P3 cần hành động chặn cổng trong phạm vi đợt này.*

### 4. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / QUAN SÁT KHÔNG CHẶN (`security-auditor`)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `R1M-04` (`CardFormModal.tsx:32-34` lặp `CARD_TYPE_LABEL_MAP` 3 dòng từ `card-variants.ts:4-6`; `:285` dư `className="shrink-0"` vì `switch.tsx:13` đã có sẵn) | P3 / Chủ đích giữ nguyên | Không gây lỗi, giữ diff tối thiểu; đồng nhất pattern `CARD_TYPE_SHORT_LABEL` trong `CardBrowser.tsx`. | YAGNI / minimal diff (`R1M-04`) |
| `R1M-05` (`useLexiconApi.ts:428-443` `createCard` gọi `await refreshBootstrap()` sau khi `POST` đã trả `201`) | P3 / Mẫu kiến trúc sẵn có | Nếu `refreshBootstrap()` lỗi sau `201`, modal báo lỗi dù 1–3 thẻ đã commit; nếu người dùng bấm lưu lại với toggle ON thì rơi vào Case D (chỉ thêm 1 thẻ chính, không nhân ba thêm thẻ anh em; nếu toggle OFF sẽ tạo thêm 1 thẻ trùng). Đồng nhất với `createDeck`/`updateCard`/`deleteCard`. | Kiến trúc `useLexiconApi` hiện hữu (`R1M-05`) |
| `R1M-06` (`CardFormModal.tsx` không disable inputs/`Switch`/close backdrop khi `busy === true`) | P3 / Mẫu UI sẵn có | Đồng nhất với dòng `card-suspended` và toàn bộ ô nhập liệu khác trong `CardFormModal.tsx`. | Mẫu UI hiện hữu (`R1M-06`) |
| `R1M-07` (`20261227010000_add_create_card_variants_rpc.sql:67` nhận `normTerm` từ JS và không thêm `UNIQUE (deck_id, norm_term, card_type)`) | Chủ đích thiết kế | Bảo toàn chuẩn hóa Unicode NFC tiếng Việt giống JS (tránh lệch `lower()` locale `C` trong Postgres) và cho phép Case D chủ động tạo thêm thẻ trùng loại. | `docs/PLAN.md` §4.3 & §7 |
| `R1M-08` (`PATCH /api/cards/[id]`, `StudySession.tsx`, `POST /api/import/commit`, `POST /api/cards/bulk`, seed/backup/restore, phương thức `createCard` cũ, các chuỗi `<Label>` đã duyệt trong `CardFormModal.tsx`) | Ngoài phạm vi | Chủ đích không nhân bản thẻ ở luồng sửa/nhập/hàng loạt và bảo toàn nguyên vẹn nhãn UI đã duyệt. | `docs/PLAN.md` §5.2 & §7 |
| `R1M-09` (`MAN-VAR` kiểm thử trình duyệt thực `375px`/`1440px`, Sáng/Tối, bàn phím/screen reader & chạy thực tế RPC `create_card_with_variants_tx` trên Postgres sống kể cả test đồng thời advisory lock) | Hoãn (giới hạn môi trường CLI) | Phiên CLI không có headless browser hay instance Postgres sống; cần áp migration `20261227010000_add_create_card_variants_rpc.sql` **TRƯỚC** khi deploy code và kiểm tra nhanh trên Supabase/trình duyệt thực. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R2M-01` *(mới ghi nhận)* — `src/hooks/useLexiconApi.ts:428-443`: `createCard` kiểm tra `Array.isArray(data.createdCards)` và lọc `skippedTypes` nhưng chưa lọc phần tử `null`/không phải object trong `data.createdCards` hay kiểm tra `data.card` như `mapPgCreateCardVariantsResult` | Ghi nhận không chặn (Info / Defense-in-depth) | Không thể xảy ra với phản hồi từ `/api/cards` thật (SQLite và `mapPgCreateCardVariantsResult` luôn trả object `Card` hợp lệ); chỉ lộ ra nếu proxy ngoài làm hỏng JSON `201`. Có thể siết đồng bộ nếu muốn ở đợt cứng hóa chung của `useLexiconApi`. | Đánh giá rủi ro thực tế & mẫu `R1M-05` |
| `R2M-02` *(mới ghi nhận)* — `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql:134-135`: caller gọi thẳng PostgREST RPC có thể chèn phần tử tag rỗng/chỉ khoảng trắng (`""`, `"   "`) do chưa có `or char_length(pg_catalog.btrim(tag.elem #>> '{}')) = 0` | Ghi nhận không chặn (Info / DB hygiene) | Đường `/api/cards` đã loại bỏ tag rỗng qua `normalizeTags`, và `parseTagsArray` (`supabase-mappers.ts:81`) lọc bỏ khi đọc nên không gây lỗi UI/XSS/DoS (vẫn bị chặn `<= 20` phần tử × `60` ký tự). Có thể bổ sung 1 dòng trước khi áp migration nếu muốn tối ưu. | Ngoài phạm vi `R1M-02` & không ảnh hưởng runtime |
| `R2M-03` *(mới ghi nhận)* — Lệch biên cực hiếm SQLite vs Supabase với ký tự Unicode giãn độ dài khi `.toLowerCase()` (VD kiểm chứng Node: `'\u0130'.repeat(1001)` có `term.length = 1001 <= 2000` nhưng `normTerm.length = 2002 > 2000`) | Ghi nhận không chặn (Info / Pre-existing drift) | SQLite không chặn độ dài `norm_term` (trả `201`), trong khi RPC Postgres `:85` chặn `char_length(v_norm_term) > 2000` (`400`). Đầu vào phi thực tế (`1001+` chữ `İ` liên tiếp); không ảnh hưởng thuật ngữ tiếng Anh/Việt/Hy Lạp thực tế. | Edge case lý thuyết / ngoài phạm vi tối thiểu |
| `R2M-04` *(mới ghi nhận)* — Khoảng trống nhỏ trong độ phủ test: `REP-12` chưa gọi `listCardsByDeck()` đối chiếu lại hàng đã ghi và chưa test rollback giả lập lỗi giữa transaction; `API-I09` chưa test `reverse`/`typed`/Case B/Case C/`Sec-Fetch-Site`/đọc lại `GET /api/cards` xác nhận 3 thẻ sau `POST`; `SUP-02` chưa mock `supabase.rpc` để kiểm tra payload `p_primary_card`/`p_sibling_cards`; `VAL-08` chưa thử `0`/`{}`/`[]`/`'false'` | Ghi nhận không chặn (Info / Test coverage) | Logic chính, transaction SQLite (`runInTransaction`), guard boolean (`typeof !== 'boolean'`) và mapper đã được kiểm chứng đầy đủ; các assertion trên là tùy chọn tăng cường, không che khuất lỗi hiện hữu. | YAGNI / phạm vi ma trận `docs/PLAN.md` §9 |


---

## Đợt Review Bổ Sung — 2026-12-27 (Xóa definitionEn, KaTeX & chuẩn hóa 8 cột)

- **Ngày thực hiện**: 2026-12-27 (kiểm chứng đối kháng độc lập `git diff`, migration mới `supabase/migrations/20261227020000_drop_definition_en.sql`, 2 tệp nhị phân `public/*.xlsx`, SQLite `data/lexicon.db` ở chế độ chỉ đọc, và đối chiếu toàn bộ tệp kết nối với `AGENTS.md`, `docs/PLAN.md` dòng `2078–2259` và `docs/REVIEW_ROUND_1.md` mục `R1N-*`).
- **ID prefix mới**: `R2N-*` *(tiếp nối `R2K-*`, `R2L-*`, `R2M-*` trong tệp này)*.
- **Phán quyết (Verdict)**: **`APPROVE`** *(**0 P0 · 0 P1 · 0 P2 · 0 P3 cần hành động** — đủ điều kiện chuyển sang cổng `security-auditor` theo `AGENTS.md` §7)*.
- **Thống kê phát hiện**: **Actionable**: `0` | **Explicitly kept / deferred / info**: `14` (`R1N-01`..`R1N-08` xác minh độc lập từ Round 1 + `R2N-01`..`R2N-06` ghi nhận đối kháng mới ở Round 2).

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `supabase/`, `scripts/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ lịch sử trước đó).

### 1. Kết quả kiểm chứng đối kháng độc lập (Windows PowerShell 5.1, Node `v26.15.1`)

| Hạng mục kiểm chứng | Trạng thái | Bằng chứng thực tế |
|---------------------|------------|--------------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | `15/15` test files, `131/131` tests passed (`1.15s`); `tests/math.test.ts` đã xóa. |
| `npm run build` (`next build`) | **PASS (kế thừa `reviewer-1`)** | Không sửa tệp nguồn/cấu hình sau `reviewer-1`; ghi nhận exit `0` từ `docs/REVIEW_ROUND_1.md` (Next.js `16.5.3` Turbopack). |
| 1. `src/core/excel.ts` (`meaningVi` regex + round-trip `8/8`) | **PASS (kèm ghi chú pre-existing `R2N-01`)** | Probe trực tiếp `normalizeHeader` + `HEADER_RULES` trên **70+ tiêu đề Unicode NFC/NFD/dấu câu**: cả **16/16** tiêu đề mục tiêu đều đạt (`'Định nghĩa'`, `'dinh nghia'`, `'Định nghĩa (EN)'`, `'Định nghĩa tiếng Anh'`, `'Meaning (EN)'`, `'EN - Meaning'`, `'English_Meaning'`, `'nghia_tieng_anh'`, `'meaning_en'`, `'def'`, `'definition'` → `null`; `'Định nghĩa tiếng Việt'`, `'nghia_tieng_viet'`, `'Nghĩa VN'`, `'VN Meaning'`, `'meaning'` → `meaningVi`). Các tổ hợp đa cột (`['Term', 'English Meaning', 'Nghĩa tiếng Việt']`, `['Term', 'Meaning (EN)', 'Meaning (VI)']`, `['Term', 'Nghĩa tiếng Anh', 'Nghĩa tiếng Việt']`, `['Term', 'EN Meaning', 'VN Meaning']`, `['Term', 'Definition (EN)', 'Meaning']`) đều map `['term', null, 'meaningVi']`. Round-trip `CARD_FIELD_META` (8 `exportHeader`) → XLSX → `autoMapColumns` khớp chính xác **`8/8`** (`['term','ipa','pos','meaningVi','collocations','synonyms','antonyms','tags']`). `sanitizeSpreadsheetCell` còn nguyên vẹn trên cả 8 cột xuất. |
| 2. Zero-downtime deploy safety & `20261227020000_drop_definition_en.sql` | **PASS (kèm lưu ý vận hành `R2N-02`)** | • **App mới trên DB 25 cột cũ (`20261227010000` đã áp, `20261227020000` chưa áp)**: `createCard` bỏ `definition_en` (cột có `not null default ''`); `updateCard` bỏ `definition_en` (giữ nguyên giá trị cũ); `create_card_with_variants_tx` (`20261227010000:23,100-105`) khởi tạo `v_definition_en := ''` và kiểm tra `p_primary_card ? 'definitionEn'`; `commit_import_tx` (`20261225000000:138,158`), `restore_backup_tx` (`20261227000000:42`), `reset_seed_tx` (`20261225000000:290`), `ensure_seeded_tx` (`20261225000000:79`) đều dùng `coalesce(..., '')`; `mapPgCardRow` bỏ qua `row['definition_en']`; `bulk_cards_tx` (`20261227000000:109-214`) không chạm `definition_en`. **Tất cả đều an toàn khi app mới chạy trước migration.**<br>• **Diff từng RPC trong `20261227020000_drop_definition_en.sql`**: so khớp tự động với bản nền mới nhất (`ensure_seeded_tx`/`commit_import_tx`/`reset_seed_tx` vs `20261225000000`, `restore_backup_tx` vs `20261227000000`, `create_card_with_variants_tx` vs `20261227010000`) xác nhận chỉ bỏ `definition_en`/`definitionEn`/`v_definition_en` và nâng cấp `pg_catalog.jsonb_array_elements` trên 4 RPC cũ; `restore_backup_tx` bảo toàn đầy đủ `auto_play_audio` & `speech_rate`.<br>• **6/6** block `insert into public.cards` khớp đúng **24 cột = 24 biểu thức** (tên, thứ tự, kiểu khớp `20261224000000` − `{formula, example, notes, definition_en}` + `{card_type}`). `0` lời gọi hàm `pg_catalog` thiếu tiền tố, `0` `SECURITY DEFINER`, đủ `revoke`/`grant` cho cả 5 chữ ký hàm. Quét toàn bộ migration cũ xác nhận `0` trigger/view/index/policy nào tham chiếu `definition_en`. |
| 3. SQLite legacy migration (`src/server/db.ts`) & `data/lexicon.db` | **PASS (kèm ghi chú `R2N-03`)** | • Đã thử nghiệm thực tế trên Node `v26.15.1` (`node:sqlite`, `:memory:`) với bảng legacy chứa đồng thời `definition_en`, `formula`, `example`, `notes` + dữ liệu thẻ + 3 index: sau khi thêm `card_type` và `DROP COLUMN` cả 4 cột, bảng còn đúng **23 cột**, giữ nguyên dữ liệu, `PRAGMA integrity_check = 'ok'`.<br>• Kiểm tra chỉ đọc `data/lexicon.db` (`4096` bytes + `lexicon.db-wal` `741632` bytes): `PRAGMA integrity_check = 'ok'`, hiện đang ở schema legacy 26 cột với 4 index (`idx_cards_due`, `idx_cards_deck_norm`, `idx_cards_deck_id`, `sqlite_autoindex_cards_1`) — không có index/FK/CHECK nào tham chiếu `definition_en`.<br>• Đối chiếu số lượng tham số SQLite: `insertCardStmt` = **23/23 `?`**, `writeCardInsert` = **23** đối số, `db.ts` seed insert = **23/23 `?`/23** đối số, `updateCardContentStmt` = **14 `?`**, `updateCard` & `commitImport` = **14** đối số. |
| 4. UI (`StudySession`, `CardFormModal`, `CardBrowser`, `ImportWizard`) | **PASS** | • `StudySession.tsx`: đã gỡ `MathText` và cả 3 khối `definitionEn`. `reverse` front (`:1005-1012`) & `typed` front (`:1013-1097`) gọn trong `space-y-3` (khi `revealed` không thừa wrapper rỗng hay ngoặc kép `“”`); `standard` back (`:1183-1187`) chỉ còn `meaningVi` trong `space-y-1.5 text-center`, khung chi tiết (`:1191-1255`) ẩn hoàn toàn khi trống cả 4 trường tùy chọn. Toàn bộ `aria-describedby`, `role=`, và phím tắt (`Space`/`Enter`, `1–4`, `A`, `H`, `E`, `Z`/`Ctrl+Z`/`Cmd+Z`, `Esc`) nguyên vẹn.<br>• `CardFormModal.tsx`: đã gỡ import `Textarea` (giữ `src/components/ui/textarea.tsx` vì `DeckDashboard.tsx:28` còn dùng) và khối `card-def-en`. Kiểm tra toàn bộ **9 hàng** trong `grid gap-4 sm:grid-cols-2`: không có ô lẻ khuyết cột ở cả chế độ tạo lẫn sửa, ổn định ở `375px`, giữ đủ 11 `<Label>`/`<label>` đã duyệt + Switch `card-auto-create-variants`, không còn `aria-describedby` đứt gãy.<br>• `CardBrowser.tsx:396`: placeholder `"Tìm thuật ngữ, nghĩa, học phần..."`, đồng nhất haystack tìm kiếm giữa `repository.ts` và `supabase-repository.ts` (không còn `definitionEn`).<br>• `ImportWizard.tsx:476`: `"Ghi đè nghĩa/nội dung có dữ liệu mới mà không làm mất lịch sử ôn tập."`; `0` nhắc `9 cột` / `định nghĩa` / `KaTeX` / `LaTeX`. |
| 5. `public/*.xlsx` (SheetJS + giải nén ZIP XML thô) | **PASS (kèm ghi chú pre-existing `R2N-04`, `R2N-06`)** | • `mau-tu-vung-co-khi-hang-khong.xlsx` (`28,885` bytes, `11` entry XML): 2 sheet `A1:H16` (15 dòng) và `A1:H11` (10 dòng) = **25** thuật ngữ, đúng **8** cột & **8** `<col>`/sheet, **0** thẻ `<f>`, **0** hit `katex`/`latex`/`definition`/`định nghĩa`/`9 cột`/`9/9`/`$v$`/`$`/`aeromech`.<br>• `mau-nhap-the-huong-dan.xlsx` (`15,047` bytes, `11` entry XML): `Hướng dẫn` `A1:D29` (**17** `<mergeCell>` đều hợp lệ trong phạm vi và chỉ che ô `""`) và `Nhập thẻ tại đây` `A1:H4` (3 ví dụ, **8** cột & **8** `<col>`, `<autoFilter ref="A1:H4"/>`), **0** thẻ `<f>`, **0** hit `katex`/`latex`/`definition`/`định nghĩa`/`9 cột`/`9/9`/`$v$`/`$`/`aeromech`. |
| 6. `layout.tsx`, `globals.css`, `seed.ts`, `package.json`, `package-lock.json` | **PASS** | `layout.tsx` bỏ `katex.min.css` và `KaTeX` trong `metadata.description`, giữ SSR cookie `lexicon_theme`; `globals.css` bỏ `.katex`/`.katex-display`; `seed.ts` xóa `definitionEn` trên cả 16 thẻ và 2 builder; `package.json` & `package-lock.json` sạch `katex`, `@types/katex` và transitive `commander`; quét `src/`, `scripts/`, `package.json`, `package-lock.json` chỉ còn duy nhất `src/server/db.ts:112` (`LEGACY_DROPPED_CARD_COLUMNS`). *(Lưu ý: `progress.tsx:20` khớp regex `$v$` giả do substring `-`? Không, do `-${100 - safeValue}%` khớp `$` vô hại khi chạy không escaped — đã kiểm chứng `0` match thật.)* |

### 2. Xác minh độc lập Round 1 (`R1N-*`)

- Round 1 báo `0` phát hiện cần hành động (`APPROVE`); rà soát đối kháng độc lập xác nhận không phát sinh lỗi `P0`/`P1`/`P2`/`P3` cần hành động nào trong phạm vi đợt xóa `definitionEn`, KaTeX & chuẩn hóa 8 cột.

### 3. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings — phải sửa trước `security-auditor`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Actionable trong phạm vi (0)
*Không phát hiện lỗi P3 cần hành động chặn cổng trong phạm vi đợt này.*

### 4. Mục CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / GHI NHẬN KHÔNG CHẶN (`security-auditor`)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `R1N-01` (`src/core/excel.ts:477-478`: `'Nghĩa Anh'` và `'Meaning in English'` khớp `meaningVi`) | P3 / Hoãn (pre-existing) | Xác nhận từ `git show HEAD:src/core/excel.ts`: cả 2 tiêu đề đều không khớp rule `definitionEn` cũ và đã khớp `meaningVi` từ trước. | Không phải hồi quy; `docs/PLAN.md` §2B.4 |
| `R1N-02` (`next.config.ts`: CSP `font-src 'self' https://fonts.gstatic.com data:`) | Chủ đích giữ nguyên | Giữ diff tối giản, không mở rộng bề mặt bảo mật. | `docs/PLAN.md` §5 |
| `R1N-03` (`src/components/ui/textarea.tsx`) | Chủ đích giữ nguyên | Xác nhận vẫn được dùng tại `src/components/DeckDashboard.tsx:28` (`:510,553`). | `docs/PLAN.md` §5 |
| `R1N-04` (11 `<Label>`/`<label>` còn lại trong `CardFormModal.tsx`, Switch `autoCreateMissingTypes`, `StudyMode`, `sanitizeSpreadsheetCell`) | Chủ đích giữ nguyên | Các nhãn và luồng nghiệp vụ đã được người dùng duyệt trước đó. | `docs/PLAN.md` §5 |
| `R1N-05` (`supabase/migrations/20261227010000_add_create_card_variants_rpc.sql` và lịch sử cũ trong `docs/PLAN.md`) | Chủ đích giữ nguyên | Không sửa ngược migration cũ hoặc hồ sơ kế hoạch lịch sử. | `docs/PLAN.md` §3B, §5 |
| `R1N-06` (Các block `BEGIN:nextjs-agent-rules` / `BEGIN:nextjs-agent-upgrade` và quy trình cổng §7–§9 trong `AGENTS.md`) | Chủ đích giữ nguyên | Chỉ bỏ `` `math.ts`, `` ở dòng `155`, giữ nguyên cấu trúc khung Next.js & quy trình cổng. | `docs/PLAN.md` §2E, §5 |
| `R1N-07` (`.gitignore`, `.agents/`, `.gitattributes` và phần code đã duyệt của tính năng `Tự động tạo 2 loại thẻ còn lại chưa có`) | Ngoài phạm vi | Tồn tại trong working tree trước đợt này, không đánh giá lại. | Phạm vi task từ caller |
| `R1N-08` (Kiểm thử trình duyệt thực `375px`/`1440px` Sáng/Tối và thực thi trực tiếp `20261227020000_drop_definition_en.sql` trên Postgres sống) | Hoãn (giới hạn môi trường CLI) | Phiên CLI không có headless browser hay instance Postgres sống; đã kiểm chứng tĩnh/programmatic đầy đủ. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R2N-01` *(mới ghi nhận, mở rộng `R1N-01`)* — `src/core/excel.ts:477`: biến thể hiếm `'Nghĩa (Anh)'`, `'Nghĩa - Anh'`, `'Nghĩa TA'` / `'nghia_ta'` cũng khớp `meaningVi` (giống `HEAD`); `'Định nghĩa / Nghĩa'` và `'Definition & Meaning'` khớp `meaningVi`; `'Định nghĩa (VI)'` / `'Định nghĩa VN'` / `'dinh_nghia_vn'` / `'dinh-nghia-vi'` trả `null` | Ghi nhận không chặn (Pre-existing / Info) | Trong file song ngữ hiếm gặp kiểu `['Term', 'Nghĩa Anh', 'Nghĩa Việt']`, cột tiếng Anh có thể chiếm trước slot `meaningVi` (lỗi có sẵn từ `HEAD`, không phải hồi quy của đợt này). Có thể siết thêm `(?!\s+(?:tieng\s+anh|anh|en|eng|english|ta)\b)` và `in\s+english` ở đợt tinh chỉnh parser Excel sau. | Đánh giá `git show HEAD:src/core/excel.ts` & phạm vi `docs/PLAN.md` §2B.4 |
| `R2N-02` *(mới ghi nhận)* — Ràng buộc thứ tự triển khai & rollback Supabase (`20261227020000_drop_definition_en.sql`) | Ghi nhận vận hành (Info) | **Không** chạy `20261227020000` trước khi: (1) áp `20261227010000` nếu chưa có trên production, và (2) deploy mã nguồn mới đạt `READY`. Sau khi `DROP COLUMN definition_en`, rollback về bản code cũ sẽ lỗi `42703` trên `createCard`/`updateCard` vì code cũ ghi trực tiếp `definition_en`. | `AGENTS.md` §7 & `docs/PLAN.md` §3B |
| `R2N-03` *(mới ghi nhận)* — `src/server/db.ts:112-126`: `ALTER TABLE cards DROP COLUMN` dựa trên giả định không có index/trigger/view ngoài schema chuẩn tham chiếu `definition_en` | Ghi nhận không chặn (Info) | TechLex sở hữu schema SQLite cục bộ và chưa từng tạo index/FK/trigger trên `definition_en`; đã kiểm chứng `data/lexicon.db` chỉ có 4 index chuẩn và `integrity_check = 'ok'`. | Kiến trúc SQLite hiện hữu |
| `R2N-04` *(mới ghi nhận)* — `scripts/generate-template-xlsx.mjs:39` (`Hướng dẫn!A28`): nhãn `"Cỡ chữ & ký hiệu đặc biệt"` (nội dung mô tả UTF-8, IPA, ký hiệu Hy Lạp) | Ghi nhận không chặn (Pre-existing typo) | Câu chữ có sẵn từ trước đợt xóa `definitionEn`/KaTeX, không ảnh hưởng dữ liệu hay ánh xạ. | Ngoài phạm vi task |
| `R2N-05` *(mới ghi nhận)* — Khoảng trống nhỏ độ phủ test: `tests/excel.test.ts` chưa có 1 test đơn ghép trực tiếp `exportDeckToXlsxBytes` → `parseSpreadsheetBytes` → `autoMapColumns` `8/8`, và `tests/fixes-regression.test.ts` chưa liệt kê thêm `'EN - Meaning'`, `'English_Meaning'`, `'nghia_tieng_anh'`, `'nghia_tieng_viet'`, `'Nghĩa VN'`, `'VN Meaning'` | Ghi nhận không chặn (Info / Test coverage) | Toàn bộ các ca trên đã được probe độc lập bằng Node và đạt **100%** trong vòng này; `XLS-06`/`XLS-07`/`XLS-09` đã phủ riêng export và ánh xạ `8/8`. | YAGNI / phạm vi ma trận `docs/PLAN.md` §6 |
| `R2N-06` *(mới ghi nhận)* — `CHANGELOG.md` & `changes/*.md` cũ vẫn chứa tham chiếu `KaTeX`/`definitionEn`/`9 cột` của các bản phát hành trước | Chủ đích giữ nguyên | Hồ sơ lịch sử không viết lại; đợt cập nhật mới cho `Xóa definitionEn, KaTeX & chuẩn hóa 8 cột` sẽ do `changelog-writer` ghi sau khi `security-auditor` hoàn tất. | `AGENTS.md` §7 & §8 |

---

**Phán quyết cuối cùng (Round 2 — `R2N-*`):** `APPROVE`


---

## Đợt Review Bổ Sung — 2026-12-27 (Cải tiến `CardFormModal`: nhãn `Từ loại`, multi-select checkbox & đảo cặp `Tiếng Anh` / `Tiếng Việt`)

- **Ngày thực hiện**: 2026-12-27 (kiểm chứng đối kháng độc lập `git diff`, `src/core/pos.ts`, `tests/pos.test.ts`, `src/components/CardFormModal.tsx`, `src/core/types.ts`, `src/core/validation.ts`, `src/app/globals.css`, các UI primitive `dialog.tsx`/`input.tsx`/`label.tsx`/`radio-group.tsx`/`select.tsx`/`switch.tsx`, `src/core/text.ts`, `src/core/card-variants.ts`, `src/core/seed.ts`, 3 caller `CardBrowser.tsx`/`DeckDashboard.tsx`/`StudySession.tsx`, `ImportWizard.tsx`, artifact CSS `.next/static/chunks/0nahnndy64w6l.css`, và đối chiếu `docs/REVIEW_ROUND_1.md` mục `R1O-*` cùng `docs/PLAN.md` dòng `2261–2455`).
- **ID prefix mới**: `R2O-*` *(tiếp nối `R2K-*`, `R2L-*`, `R2M-*`, `R2N-*` trong tệp này)*.
- **Phán quyết (Verdict)**: **`REQUEST_CHANGES`** *(cả 3 bản vá Round 1 `R1O-01`, `R1O-02`, `R1O-03` đều đã xác minh đạt; phát hiện **2 mục `P3` nhỏ, gọn, nằm trực tiếp trong file của task** (`R2O-01`, `R2O-02`) cần sửa & kiểm chứng lại trước khi chuyển cổng `security-auditor` theo `AGENTS.md` §7)*.
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 2** (Tổng: 2 mục cần hành động).
- **Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi**: 15 mục (`R1O-04`..`R1O-11` kế thừa từ Round 1 + `R2O-03`..`R2O-09` ghi nhận độc lập ở Round 2).

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ các phần trước đó).

### 1. Kết quả kiểm chứng đối kháng độc lập (Windows PowerShell 5.1, Node `v26.15.1`)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`), 0 import thừa. |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | **16/16 test files, 139/139 tests passed** (`1.12s`), gồm `tests/pos.test.ts` (**8/8** tests). |
| Artifact CSS Tailwind v4 (`.next/static/chunks/0nahnndy64w6l.css`) | **PASS** | File build `45,455` bytes (timestamp `12/27/2026 11:52:43 PM`, sau `CardFormModal.tsx` `11:52:34 PM` và `pos.ts` `11:49:07 PM`). Đã kiểm chứng tồn tại đầy đủ rule phát sinh: `:is(:where(.peer):focus-visible~.peer-focus-visible\:outline-2)`, `outline-offset-2`, `outline-ring`, `@property --tw-outline-style` (`initial-value: solid`), `@media (min-width:48rem){.md\:inline{display:inline}}`, `sm:grid-cols-4`, `sm:px-2.5`, `rounded-[4px]`, `border-muted`, `.border-line,.border-line\/50`, `border-accent`, `bg-accent-soft`, `text-accent-contrast`, `hover:border-accent/40`, `hover:bg-subtle/50`, `gap-1.5`, `text-[11px]`, `leading-snug`, `font-mono`, `sr-only`, `truncate`, `min-w-0`, `shrink-0`, `mb-2`, `rounded-xl`. Preflight `*` reset `box-sizing:border-box;border:0 solid;margin:0;padding:0` bao trùm `<fieldset>`/`<legend>`. |
| Mã hóa UTF-8, NFC, mẫu cấm, duplicate IDs & ranh giới | **PASS** | Cả 5 file (`src/core/pos.ts`, `tests/pos.test.ts`, `src/components/CardFormModal.tsx`, `src/core/types.ts`, `src/core/validation.ts`): `hasBOM: false`, `isNFC: true`, `hasCR: false`, `hasFFFD: false`. `0` hit mẫu cấm (`any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `console.*`). `pos.ts` chỉ import `MAX_CELL_LENGTH` từ `./types`. `0` chuỗi sót `'Từ loại / Phân loại'` trong `src/`, `tests/`, `scripts/`. Toàn bộ **16** static `id`, **4** dynamic `POS_INPUT_IDS`, **3** dynamic `card-type-*` không trùng lặp; mọi `htmlFor` và `aria-describedby` đều khớp ID tồn tại. |
| Probe đối kháng `src/core/pos.ts` (Unicode, zero-width, fullwidth, toggle, bounds) | **PASS *(kèm `R2O-01`)*** | Đã chạy bundle in-memory `esbuild` trên Node `v26.15.1`: NFC/NFD và viết hoa của cả 4 từ tiếng Việt (`động từ`, `danh từ`, `tính từ`, `trạng từ`) đều khớp; `\u00A0`, `\u2003`, `\u3000`, `\uFEFF`, `\t`, `\r\n` đều được gộp/cắt qua `\s`; `đ\u0309ộng từ`, `v\u200B`, `\u200Bn.`, `n.\u200C`, `n.\u200D`, `động\u200Btừ`, `v.\u0300`, `n. / v.`, `n./v.`, `adj./adv.` trả `null` đúng thiết kế. `n., n.` bỏ chọn → `''`; `n., n., abbr.` bỏ chọn → `'abbr.'`; `n., ` thêm `v.` → `'n., v.'`; `n., ` bỏ `n.` → `''`; `n., ` bật lại `n.` → `'n., '`; `Danh từ; Tính từ` bỏ `n.` → `'Tính từ'`, bỏ `adj.` → `'Danh từ'`; `v.` ↔ `adv.` không nhiễu lẫn nhau. **Phát hiện 2 ca lỗi ở đầu vào `> 2000` ký tự: xem `R2O-01`.** |
| Hoán đổi `basic` ↔ `reverse` ↔ `typed`, Tab order & `autoCreateMissingTypes` | **PASS** | • `englishField` (`key="card-term"`, `L202-224`), `ipaField` (`key="card-ipa"`, `L225-238`), `vietnameseField` (`key="card-meaning-vi"`, `L239-261`) giữ nguyên DOM identity & binding ngôn ngữ (`term` = Anh, `meaningVi` = Việt) khi đổi `cardType`.<br>• Tab/DOM order khớp 100% thứ tự thị giác: `basic`/`typed` → `#card-term` → `#card-ipa` → `#card-meaning-vi`; `reverse` → `#card-meaning-vi` → `#card-term` → `#card-ipa`.<br>• Validation order trong `handleSubmit` (`L145-167`) khớp thứ tự thị giác (`deck` → Slot 1 → Slot 2). Khi `errorField === 'term'` (hoặc `'meaningVi'`) đang kích hoạt rồi đổi `cardType`, `aria-invalid` và `aria-describedby="card-form-error"` vẫn bám đúng ô trống kèm thông báo ngôn ngữ rõ ràng (`'Vui lòng nhập tiếng Anh.'` / `'Vui lòng nhập tiếng Việt.'`). *(Xem `R2O-03` về việc `Input`/`SelectTrigger` chưa có viền đỏ `aria-invalid:border-again` từ trước.)*<br>• Subtitle `autoCreateMissingTypes` (`L349-352`) dùng `getSiblingCardTypes(cardType)` (`src/core/card-variants.ts:12-14`) → khi `reverse` hiển thị đúng `'Thẻ bình thường và Nhập chính xác từ'`.<br>• `editingCard` reset (`L92-129`) nạp đúng `cardType`/`term`/`meaningVi`/`pos` vào các ô tương ứng khi mở sửa thẻ `reverse` hoặc `pos = "Danh từ; Tính từ"`. `DialogDescription` (`L265`) rõ ràng và nhất quán. |
| Phép tính độ rộng chip `Từ loại` (`375px` → `1440px`, cả scrollbar `0px` & `17px`) | **PASS *(lưu ý `768px` scrollbar ở `R1O-10`)*** | `DialogContent` (`src/components/ui/dialog.tsx:36-37`): `w-[calc(100vw-2rem)] max-w-2xl` (`672px`), `p-6` (`48px`), `border` (`2px`), `overflow-y-auto`:<br>• `375px` (2 cột, `px-2`, ẩn code): chip `142.50px` (`134.00px` w/ `17px` sb) → **`102.50px` (`94.00px`)** cho `labelVi`.<br>• `639px` (2 cột, `px-2`, ẩn code): chip `274.50px` (`266.00px` w/ sb) → **`234.50px` (`226.00px`)**.<br>• `640px` (4 cột, `sm:px-2.5`, ẩn code nhờ `md:inline`): chip `133.50px` (`129.25px` w/ sb) → **`89.50px` (`85.25px`)** (cải thiện mạnh từ `57.10px` / `52.85px` trước `R1O-01`).<br>• `704px`–`767px` (4 cột, `max-w-2xl`, ẩn code): chip `149.50px` (`145.25px` w/ sb) → **`105.50px` (`101.25px`)**.<br>• `768px` & `1440px` (4 cột, `max-w-2xl`, hiện code `gap-1.5` `6px` + `adj.`/`adv.` `~26.4px`): chip `149.50px` (`145.25px` w/ sb) → **`73.10px` (`68.85px` w/ sb)** cho `labelVi`. Đủ cho `'Trạng từ'` (`~56–62px` ở `Be Vietnam Pro` `14px` `font-medium`), nhưng biên khá sát (~`7–13px`) khi có scrollbar cổ điển Windows `17px` — cần kiểm chứng trực quan tại `MAN-POS-01` (`R1O-10`). |
| Reduced motion & tương tác bàn phím/checkbox | **PASS *(kèm `R2O-02`)*** | `globals.css:169-174` ép `transition-duration: 0.01ms !important` dưới `@media (prefers-reduced-motion: reduce)`. `Space` bật/tắt native `<input type="checkbox">`, click bất kỳ vị trí nào trên chip `<label>` toggle đúng ô, click `<legend>` không gây tác dụng phụ. `const nextChecked = e.target.checked;` (`L395`) an toàn với React 19 Strict Mode và double-click nhanh (nhờ `togglePosToken` idempotent). |

### 2. Lens A — Xác minh bản vá Round 1 (`R1O-01..03`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập |
|-------|--------|------------|--------------------|
| `R1O-01` | P3 | **VERIFIED FIXED** | `src/components/CardFormModal.tsx:413` đã đổi `sm:inline` → `md:inline`; CSS build chứa `@media (min-width:48rem){.md\:inline{display:inline}}`. Ở `640px`, vùng `labelVi` tăng từ `57.10px` lên **`89.50px`** (`85.25px` kể cả scrollbar `17px`); ở `768px+` đạt **`73.10px`** (`68.85px` w/ sb). |
| `R1O-02` | P3 | **VERIFIED FIXED** | `src/components/CardFormModal.tsx:421-423` đổi `<Label htmlFor="card-pos" className="sr-only">` thành `"Từ loại đầy đủ hoặc nhập thêm (tùy chọn)"`, mô tả đúng ô nhập đồng bộ 2 chiều. |
| `R1O-03` | P3 | **VERIFIED FIXED** | `tests/pos.test.ts` đã thêm đủ 3 nhóm assertion: `MAX_CELL_LENGTH - 3` (`L103-105`), `\t`/`\n`/`\u00A0` trong `splitPosTokens` và `parsePosSelection` (`L69,74`, kiểm chứng gián tiếp `normalizePosKey` của `resolvePosCode`), và giữ thứ tự khi thêm mã mới vào chuỗi trộn (`L87`: `'n., abbr., v.'` + `'adj.'` → `'n., abbr., v., adj.'`). |

### 3. Bảng kiểm chứng độ tương phản WCAG (`src/app/globals.css`, tất cả trạng thái `CardFormModal`)

| Cặp màu / trạng thái | Light | Light Đạt? | Dark | Dark Đạt? | Ghi chú chuẩn |
|----------------------|------:|------------|-----:|-----------|---------------|
| `ink` / `surface` (chip chưa chọn & `<legend>`) | `16.91:1` | PASS | `15.02:1` | PASS | AA `>= 4.5:1` |
| `ink` / `hoverBg` (`subtle/50` trên `surface`, chip chưa chọn hover) | `15.66:1` | PASS | `14.02:1` | PASS | AA `>= 4.5:1` |
| `muted` / `surface` (mã ngắn chưa chọn & `#card-pos-hint`) | `6.89:1` | PASS | `6.42:1` | PASS | AA `>= 4.5:1` |
| `muted` / `hoverBg` (mã ngắn chưa chọn hover) | `6.38:1` | PASS | `5.99:1` | PASS | AA `>= 4.5:1` |
| `muted` / `accentSoft` (mã ngắn đã chọn) | `6.01:1` | PASS | `5.49:1` | PASS | AA `>= 4.5:1` |
| `accent` / `accentSoft` (chữ chip đã chọn) | `10.04:1` | PASS | `6.24:1` | PASS | AA `>= 4.5:1` |
| `accentContrast` / `accent` (icon `<Check>` trên ô đã chọn) | `11.50:1` | PASS | `8.21:1` | PASS | SC 1.4.11 `>= 3:1` |
| `border-muted` / `surface` (viền ô vuông chưa chọn) | `6.89:1` | PASS | `6.42:1` | PASS | SC 1.4.11 `>= 3:1` |
| `border-muted` / `hoverBg` (viền ô vuông chưa chọn hover) | `6.38:1` | PASS | `5.99:1` | PASS | SC 1.4.11 `>= 3:1` |
| `border-accent` / `accentSoft` (viền ô vuông & chip đã chọn) | `10.04:1` | PASS | `6.24:1` | PASS | SC 1.4.11 `>= 3:1` |
| `border-accent` / `surface` (mép ngoài chip đã chọn) | `11.50:1` | PASS | `7.30:1` | PASS | SC 1.4.11 `>= 3:1` |
| `outline-ring` / `surface` (vòng focus-visible chưa chọn) | `11.50:1` | PASS | `7.30:1` | PASS | SC 1.4.11 `>= 3:1` (`offset-2` hở `2px`) |
| `outline-ring` / `hoverBg` (vòng focus-visible khi hover) | `10.65:1` | PASS | `6.81:1` | PASS | SC 1.4.11 `>= 3:1` |
| `outline-ring` / `accentSoft` (vòng focus-visible khi **đã chọn**) | `10.04:1` | PASS | `6.24:1` | PASS | SC 1.4.11 `>= 3:1` (`offset-2` tách khỏi `border-accent` bằng khe `accentSoft` `2px`) |
| `again` / `surface` (thông báo `#card-form-error`) | `6.47:1` | PASS | `8.67:1` | PASS | AA `>= 4.5:1` |
| `border-line` / `surface` (viền ngoài chip trang trí) | `1.32:1` | Trang trí (`R2O-07`) | `1.26:1` | Trang trí (`R2O-07`) | Đồng nhất `Loại thẻ *` (`L325`); viền điều khiển thật là `border-muted` |
| `border-accent/40` / `surface` (viền ngoài chip hover trang trí) | `2.20:1` | Trang trí (`R2O-07`) | `2.31:1` | Trang trí (`R2O-07`) | Như trên |

### 4. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings — sửa & kiểm chứng trước `security-auditor`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Suggestion trong phạm vi (2)

##### `R2O-01` — `clampToMaxCellLength` & nhánh bỏ chọn của `togglePosToken` cắt hỏng surrogate pair và cắt giữa token khi đầu vào `> MAX_CELL_LENGTH`
- **Vị trí**: `src/core/pos.ts:40-42`, `src/core/pos.ts:106`; assertion liên quan: `tests/pos.test.ts:98,113-118`.
- **Bằng chứng tái hiện (Node probe)**:
  1. `togglePosToken('n., ' + 'a'.repeat(1999) + ', v.', 'n.', false)` (`len = 2007`) → trả về `'a'.repeat(1999) + ','` (`len = 2000`), **cắt cụt giữa token `', v.'` và để lại dấu phẩy thừa**, mâu thuẫn với mô tả của `POS-07` (`tests/pos.test.ts:98`: *"without mid-token truncation"*).
  2. `togglePosToken('a'.repeat(1999) + '😀', 'v.', true)` (`len = 2001`) và `togglePosToken('n., ' + 'a'.repeat(1999) + '😀', 'n.', false)` (`len = 2005`) → `value.slice(0, MAX_CELL_LENGTH)` cắt đôi cặp surrogate UTF-16 và sinh **lone high surrogate `\uD83D`** ở cuối chuỗi (tương tự với ký hiệu toán học astral như `𝑣` U+1D463).
- **Tác động**: Thấp ở luồng nhập tay (vì `#card-pos` gắn `maxLength={2000}`), nhưng có thể xảy ra nếu caller/test gọi trực tiếp `togglePosToken` với chuỗi `> 2000` UTF-16 code units.
- **Cách khắc phục đề xuất**:
  1. Làm `clampToMaxCellLength` an toàn với UTF-16 surrogate pair:
     ```ts
     function clampToMaxCellLength(value: string): string {
       if (value.length <= MAX_CELL_LENGTH) return value;
       const end = value.charCodeAt(MAX_CELL_LENGTH - 1);
       const cut = end >= 0xd800 && end <= 0xdbff ? MAX_CELL_LENGTH - 1 : MAX_CELL_LENGTH;
       return value.slice(0, cut);
     }
     ```
  2. Ở nhánh bỏ chọn (`src/core/pos.ts:106`), thay vì cắt chuỗi sau `join(', ')`, chỉ giữ lại các token vừa khít `MAX_CELL_LENGTH` (hoặc fallback `clampToMaxCellLength(filtered[0])` nếu token đầu tiên tự thân `> MAX_CELL_LENGTH`):
     ```ts
     const joined = filtered.join(', ');
     if (joined.length <= MAX_CELL_LENGTH) {
       return joined;
     }
     const kept: string[] = [];
     let used = 0;
     for (const token of filtered) {
       const extra = kept.length === 0 ? token.length : token.length + 2;
       if (used + extra > MAX_CELL_LENGTH) break;
       kept.push(token);
       used += extra;
     }
     return kept.length > 0 ? kept.join(', ') : clampToMaxCellLength(filtered[0] ?? '');
     ```
  3. Bổ sung 2 assertion vào `POS-07` (`tests/pos.test.ts`): `'n., ' + 'a'.repeat(1999) + ', v.'` (bỏ `'n.'` không còn dấu `,` treo) và đầu vào astral surrogate vắt qua mốc `1999..2000` (không sinh lone high surrogate).

##### `R2O-02` — Thiếu `relative` trên `<label>` bao quanh `<input type="checkbox" className="peer sr-only">`
- **Vị trí**: `src/components/CardFormModal.tsx:383-398`.
- **Mô tả**: `<input className="peer sr-only">` dùng `position: absolute; width: 1px; height: 1px; margin: -1px;` nằm trong `<label>` chưa có `position: relative` (`containing block` gần nhất là `DialogContent` `position: fixed`). Trên các trình duyệt hiện đại static position vẫn ở cạnh flex item, nhưng thiếu `relative` khiến một số trình đọc màn hình / WebKit cũ tính lệch vùng highlight/tap-target hoặc scroll-into-view trong container `overflow-y-auto`.
- **Cách khắc phục đề xuất**: Thêm `relative` vào class của `<label>` tại `src/components/CardFormModal.tsx:385` (không đặt `overflow-hidden` để giữ nguyên focus ring `peer-focus-visible:outline-offset-2`):
  ```tsx
  'relative flex min-w-0 cursor-pointer items-center gap-1.5 rounded-xl border px-2 py-2 text-sm transition-colors sm:px-2.5',
  ```

### 5. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Lý do không sửa / hoãn | Nguồn quyết định |
|-------|------------------------|------------------|
| `R1O-04` (Slot 2 không có `*` thị giác — giữ `aria-required="true"` & `<DialogDescription className="sr-only">`) | Chủ đích UX làm nổi bật ô mặt trước theo `cardType`, vẫn bảo đảm accessibility. | Yêu cầu trực tiếp người dùng; `docs/PLAN.md` §3.2.A (`AGENTS.md` §7) |
| `R1O-05` (`src/core/types.ts:345`, `src/core/validation.ts:281,355-374`, `src/components/ImportWizard.tsx:500` giữ copy Excel/API chung) | Chuỗi ánh xạ cột Excel và thông báo API/server không gắn `cardType`. | `docs/PLAN.md` §4 |
| `R1O-06` (`CardFormModal.tsx:446,457,468` giữ `maxLength={2000}`; `:39-41` lặp `CARD_TYPE_LABEL_MAP`; `:303` giữ `text-sm` cho `Loại thẻ *`) | Code có sẵn ngoài phạm vi diff; giữ diff tối giản (YAGNI). | `R1M-04` & `docs/REVIEW_ROUND_1.md` (`R1O-06`) |
| `R1O-07` (`togglePosToken` trả `clamped` không hiện cảnh báo inline khi `#card-pos` đầy `2000` ký tự) | Biên không xảy ra khi nhập từ loại thực tế. | `docs/PLAN.md` §2.2 |
| `R1O-08` (`CardFormModal.tsx:180` gửi `pos: pos.trim()`, giữ nguyên dấu phẩy cuối như `'n.,'`) | Nhất quán nhập tự do với `validation.ts:289`; `parsePosSelection` bỏ qua token rỗng an toàn. | `docs/PLAN.md` §3.2.B |
| `R1O-09` (`CardFormModal.tsx:413-415` không gắn `aria-hidden="true"` cho `{opt.code}`) | Trên `>= 768px`, đọc `"Động từ v."` tự nhiên và hữu ích cho người học song ngữ. | `docs/PLAN.md` §3.2.C / minimal diff |
| `R1O-10` (Kiểm thử trình duyệt thực `MAN-POS-01`, `MAN-POS-02` ở `375px`/`640px`/`768px`/`1440px` — đặc biệt `768px` với scrollbar Windows `17px` nơi `'Trạng từ'` còn dư `~7–13px` — cùng Sáng/Tối, IME tiếng Việt, `Tab`/`Space`, screen reader) | Hoãn do môi trường CLI không có headless browser; dự án không cài jsdom/Testing Library. | `AGENTS.md` §1 & `docs/PLAN.md` §5 |
| `R1O-11` (File working-tree ngoài phạm vi: `.gitignore`, `.agents/`, `.gitattributes`, `src/core/excel.ts`, `src/server/*`, `scripts/*`, `public/*.xlsx`, `supabase/*`) | Tồn tại sẵn hoặc ngoài phạm vi task. | `docs/PLAN.md` §1, §4 & phạm vi từ caller |
| `R2O-03` *(mới ghi nhận)* — `src/components/ui/input.tsx:9` & `src/components/ui/select.tsx:19` chưa có style viền đỏ `aria-invalid:border-again` (chỉ có thuộc tính `aria-invalid`/`aria-describedby` + dòng `<p id="card-form-error" role="alert">`) | Hành vi có sẵn (pre-existing) ở primitive dùng chung ngoài phạm vi diff; `aria-invalid` và `aria-describedby` bám đúng ô kể cả khi đổi `cardType`. *(Ghi chú: nếu bổ sung sau, `border-again` đạt `6.47:1` L / `8.67:1` D.)* | Primitive dùng chung ngoài phạm vi task |
| `R2O-04` *(mới ghi nhận)* — `src/core/pos.ts:36-38,51` không loại zero-width (`\u200B`/`\u200C`/`\u200D`) và không gập dấu câu/chữ fullwidth (`，`, `；`, `｜`, `ｎ．`, `ｖ`) | Nhất quán chủ đích với `src/core/text.ts:1-3,17` (`normalizeForCompare`, `splitTagsInput`) và bảo toàn nguyên văn token tùy chỉnh. | `src/core/text.ts` & `docs/PLAN.md` §2.1 |
| `R2O-05` *(mới ghi nhận)* — `togglePosToken('Danh từ; Tính từ', 'v.', true)` đổi `;` thành `, ` (`'Danh từ, Tính từ, v.'`), `togglePosToken('n., ', 'n.', true)` giữ nguyên `'n., '` | Đúng đặc tả hợp đồng idempotent / nối chuỗi `', '` đã chốt trong kế hoạch. | `docs/PLAN.md` §2.2 |
| `R2O-06` *(mới ghi nhận)* — `CardFormModal.tsx:145-167` chưa gọi `.focus()` về ô lỗi khi submit thất bại; `L97-99` đưa `initialDeckId` vào `resetKey` (có thể reset form đang tạo nếu `CardBrowser` đổi `decks[0]?.id` lúc `deckFilter === 'all'`) | Hành vi có sẵn (pre-existing) ngoài phạm vi diff 2026-12-27; lỗi đã được thông báo tức thì qua `role="alert"`. | Ngoài phạm vi diff & YAGNI |
| `R2O-07` *(mới ghi nhận)* — Viền ngoài chip trang trí `border-line` (`1.32:1` L / `1.26:1` D) và `hover:border-accent/40` (`2.20:1` L / `2.31:1` D) | Đồng nhất hoàn toàn với `Loại thẻ *` (`CardFormModal.tsx:325`); ranh giới điều khiển checkbox thực sự là ô vuông `16×16px` `border-muted` (`6.89:1` L / `6.42:1` D). | Mẫu UI hiện hữu & WCAG 1.4.11 |
| `R2O-08` *(mới ghi nhận)* — `src/core/seed.ts` chứa `'abbr.'`, `'law'`, `'phenomenon'`, `'unit'` không tick sẵn ô nào trong 4 checkbox | Đúng yêu cầu chỉ hỗ trợ 4 checkbox chuẩn (`v.`, `n.`, `adj.`, `adv.`); các giá trị chuyên ngành khác giữ nguyên trong `#card-pos`. | `docs/PLAN.md` §2.1 |
| `R2O-09` *(mới ghi nhận)* — `reviewer-2` không chạy lại `npm run build` | Tránh xung đột `.next`; đã kiểm chứng trực tiếp artifact build sẵn `.next/static/chunks/0nahnndy64w6l.css` mới hơn `CardFormModal.tsx` và `pos.ts`. | Quy ước kiểm chứng song song & timestamp file |

---

**Phán quyết cuối cùng (Round 2 — `R2O-*`):** `REQUEST_CHANGES`


---

## Đợt Review Bổ Sung — 2026-12-28 (Bố cục 2 hàng & Popover `Từ loại` nổi bên phải trong `CardFormModal`)

- **Ngày thực hiện**: 2026-12-28 (kiểm chứng đối kháng độc lập qua `graphify`, `git diff`, đọc toàn bộ `src/components/ui/dialog.tsx`, `src/components/CardFormModal.tsx`, `src/app/globals.css`, `src/components/ui/input.tsx`, `src/components/ui/label.tsx`, `src/components/ui/select.tsx`, `src/components/ToastHost.tsx`, caller `DeckDashboard.tsx:480-560` & `SettingsModal.tsx:155-190`, `src/core/pos.ts`, bundle CSS `.next/static/chunks/0a0vcore15wk1.css`, và đối chiếu `docs/REVIEW_ROUND_1.md` mục `R1P-*` cùng `docs/PLAN.md` dòng `2457–2643`).
- **Phạm vi**: Delta 2026-12-28 trên đúng 2 file mã nguồn: `src/components/ui/dialog.tsx` và `src/components/CardFormModal.tsx`.
- **ID prefix mới**: `R2P-*` *(tiếp nối `R2O-*`)*.
- **Phán quyết (Verdict)**: **`REQUEST_CHANGES`** *(cả 4 bản vá Round 1 `R1P-01`..`R1P-04` đều đã xác minh đạt; phát hiện **3 mục `P3` nhỏ cần hành động** nằm gọn trong `src/components/CardFormModal.tsx` — sửa & kiểm chứng lại `npm run typecheck`, `npm test`, `npm run build` đều exit code `0` trước khi chuyển sang `security-auditor` theo `AGENTS.md` §7)*.
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 3** (Tổng: 3 mục cần hành động).
- **Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi**: 11 mục (`R1P-05`..`R1P-11` kế thừa từ Round 1 + `R2P-04`..`R2P-07` ghi nhận độc lập ở Round 2).

> Không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `public/`, `package.json`, `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `CHANGELOG.md` hay `changes/`. Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ lịch sử trước đó).

### 1. Kết quả kiểm chứng đối kháng độc lập (Windows PowerShell 5.1)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git diff --name-only` | **PASS** | Chỉ `src/components/CardFormModal.tsx`, `src/components/ui/dialog.tsx`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`; `0` sửa ngoài phạm vi. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`), 0 dead code / unused imports. |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | **16/16 test files, 139/139 tests passed** (`1.10s`), gồm `tests/pos.test.ts` (**8/8** tests). |
| Artifact CSS Tailwind v4 & `tailwind-merge` | **PASS** *(không chạy lại `next build`)* | `.next/static/chunks/0a0vcore15wk1.css` (`47,021` bytes, `12/28/2026 12:13:21 AM`, mới hơn `CardFormModal.tsx` `12:13:13 AM` và `dialog.tsx` `12:09:22 AM`). Kiểm tra chuỗi chính xác `CSS_LITERAL_MISSING: []` (đủ `overflow-visible`, `p-0`, `rounded-[calc(1rem-1px)]`, `max-h-[calc(90vh-2px)]`, `z-[60]`, `w-56`, `sm:w-56`, `pr-9`, `rotate-180`, `motion-reduce:transition-none`, `peer-focus-visible:outline-2/offset-2/ring`, `--tw-outline-style:solid`, `-translate-x-1/2`, `-translate-y-1/2` dùng CSS `translate`). `twMerge` xác nhận không nuốt class trên `DialogContent`, `posPopover` (`side`/`below`) và `Input`. |
| Mã hóa UTF-8, NFC, mẫu cấm & duplicate IDs | **PASS** | Cả 2 file nguồn: `bom=false`, `nfc=true`, `fffd=false`, `0` hit mẫu cấm (`any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `new Function`, `window.confirm`, `useLayoutEffect`, `localStorage`, `sessionStorage`, `console.*`). Toàn bộ **17** static `id` (+ 4 `POS_INPUT_IDS` + 3 `card-type-*`) không trùng lặp; mọi `htmlFor`, `aria-describedby`, `aria-controls`, `aria-labelledby` đều trỏ đúng ID hợp lệ. |
| Tương thích ngược `DialogContent` & Stacking Context | **PASS** | `graphify importers` xác nhận chỉ 3 caller: `CardFormModal.tsx`, `DeckDashboard.tsx`, `SettingsModal.tsx`. Nhánh `!unclipped` giữ nguyên 100% DOM/class. Nhánh `unclipped={true}` dùng `translate: var(--tw-translate-x) var(--tw-translate-y)` làm containing block cho `fixed z-[60]`; không có tổ tiên trung gian nào tạo transform/filter/contain mới nên popover `side` thoát `overflow-y-auto` mà vẫn ở trong Radix `FocusScope`/`DismissableLayer` và phía trên `DialogOverlay` (`z-50`). `ToastHost` (`z-[60]` trên `document.body`) vẫn nằm trên toàn bộ modal (`z-50`). |
| Toán học định vị `375px` → `1440px` + `1440×500` / `1440×280` | **PASS *(kèm `R2P-01`, `R2P-02`)*** | • `375×667` / `375×812` (`dw=343`, `colW=293`): `mode=below`, `w-full` (`293px`), 0 tràn ngang.<br>• `640×800` (`dw=608`, `colW=271`): `mode=below`, `sm:w-56` (`224px ≤ 271px`), căn phải gọn trong cột 2.<br>• `768×1024` (`rightSpace=48`), `1024×768` (`176`), `1167×800` (`247.5`): `mode=below`.<br>• `1168×800` (`sb=0`): `rightSpace=248 ≥ 248` → `mode=side`, `absX=[932..1156]/1168` (`12px` lề phải chính xác).<br>• `1168×800` (`sb=17`): `clientWidth=1151`, `rightSpace=239.5 < 248` → rơi an toàn về `below`.<br>• `1185×800` (`sb=17`): `clientWidth=1168`, `rightSpace=248` → `mode=side`, `absX=[932..1156]/1168`.<br>• `1280×720`: `mode=side`, `absX=[988..1212]/1280`, `absY=[316..592]/720`.<br>• `1440×900`: `mode=side`, `absX=[1068..1292]/1440`, `absY=[390..666]/900`; chiều cao form tạo mới ước tính `~784px < 810px` (`90vh`).<br>• `1440×500`: `mode=side`, `absY=[210..488]/500` (với `panelHeight ≈ 278px`, nằm trọn trong `[12..488]`).<br>• `1440×280`: `panelHeight ≈ 278px > 256px` → ghim `minTop` (`absTop=12`, `absBottom=288 > 280`, cắt `8px` dưới) → **`R2P-02`**. |
| Tương tác focus / click / Tab / `cardType` / checkbox `<label>` | **PASS *(kèm `R2P-03`, `R2P-04`)*** | • Click `#card-pos` khi chưa focus: `onFocus` đặt `posOpen=true`, sau commit `onClick` gọi `openPosPopover()` (`isSamePlacement` no-op), **không** tự đóng.<br>• Click nút chevron khi focus ở `#card-pos`: `pointerdown` & `focusin` nằm trong `posFieldRef` (không đóng trước), `click` đóng gọn cả trên Chromium/Firefox lẫn Safari.<br>• Click `<Label htmlFor="card-pos">` sau `Esc`: nằm trong `posFieldRef`, focus/click tổng hợp gọi `openPosPopover()` mở lại sạch.<br>• Checkbox `<label>` (`CardFormModal.tsx:455`) có `relative`, `<input className="peer sr-only">` (`:464`) neo gọn trong hàng, chụp `const nextChecked = e.target.checked` trước updater React 19.<br>• Đổi `cardType` qua UI khi `posOpen === true`: `RadioGroup` nằm ngoài `posFieldRef` nên `pointerdown` & `focusin` luôn đóng popover trước khi `cardType` đổi (không có rủi ro `autoCreateMissingTypes` wrap dòng làm lệch popover đang mở).<br>• **Thứ tự Tab**: `#card-deck` → `RadioGroup` → `#card-auto-create-variants` (khi tạo mới) → Hàng 1 (`basic`/`typed`: `Tiếng Anh` → `Tiếng Việt`; `reverse`: `Tiếng Việt` → `Tiếng Anh`) → Hàng 2 (`Phiên âm` → `#card-pos` mở popover → nút chevron → `#card-pos-v` → `#card-pos-n` → `#card-pos-adj` → `#card-pos-adv`) → `#card-colloc` (`focusin` đóng popover gọn) → `Đồng nghĩa` → `Trái nghĩa` → `Thẻ phân loại` → `Tạm ẩn` → `Hủy` → `Thêm thẻ` → nút đóng `X`. `Shift+Tab` từ `#card-pos` về `Phiên âm` cũng đóng popover gọn. |
| Reduced Motion & SSR / React 19 / `AGENTS.md` | **PASS** | Chevron có `motion-reduce:transition-none` (kèm fallback `@media (prefers-reduced-motion: reduce)` trong `globals.css:169-185`). `window` và `document` chỉ đọc trong event handler / `useEffect` (an toàn Next.js 16 SSR). Không đổi `src/core/pos.ts`, không dùng `any`/inline HTML/emoji/cài gói mới. |

### 2. Lens A — Xác minh 4 bản vá Round 1 (`R1P-01..R1P-04`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập & lần vết cả hai nhánh |
|-------|--------|------------|-------------------------------------------|
| `R1P-01` | P3 | **VERIFIED FIXED** | `src/components/CardFormModal.tsx:516-520`:<br>• **Nhánh đồng bộ** (focus trong checkbox, nhấn `Esc`): `setPosOpen(false)` xếp hàng state → `skipNextFocusOpenRef.current = true` → `posInputRef.current?.focus()` phát `focusin`/`onFocus` đồng bộ (React 19 đọc `true`, đặt lại `false`, không mở lại) → `skipNextFocusOpenRef.current = false` chạy lại idempotent.<br>• **Nhánh không đồng bộ** (cửa sổ mất focus / DevTools / synthetic `Escape` / `posInputRef.current === null`): `skipNextFocusOpenRef.current = false` xóa ngay cờ sau lệnh `.focus()` nên lần `Tab` kế tiếp vẫn mở popover bình thường. |
| `R1P-02` | P3 | **VERIFIED FIXED** | `src/components/CardFormModal.tsx:251-254`: `setPosOpen(false); skipNextFocusOpenRef.current = false;` chạy ngay sau `e.preventDefault();`, trước cả 3 nhánh validate sớm (`deckId`, `meaningVi`, `term`). |
| `R1P-03` | P3 | **VERIFIED FIXED** | `src/components/CardFormModal.tsx:407`: `aria-controls={posOpen ? 'card-pos-popover' : undefined}` — không còn ID treo khi popover chưa mount. |
| `R1P-04` | P3 | **VERIFIED FIXED** | `src/components/CardFormModal.tsx:122-123` dùng `document.documentElement.clientWidth \|\| window.innerWidth` và `document.documentElement.clientHeight \|\| window.innerHeight` (loại trừ thanh cuộn cổ điển đúng chuẩn); dòng `:205` dùng `anchorRect.bottom <= scrollRect.top \|\| anchorRect.top >= scrollRect.bottom` (đóng ngay tại biên `0px`). |

### 3. Bảng kiểm chứng độ tương phản WCAG 2.1 (`src/app/globals.css`, Sáng & Tối)

| Cặp màu / Thành phần | Light | Dark | Ngưỡng | Trạng thái |
|----------------------|------:|-----:|--------|------------|
| Tiêu đề, hint & mã ngắn (`v.`/`n.`/`adj.`/`adv.`) — `muted` / `surface` | `6.89:1` | `6.42:1` | AA `>= 4.5:1` | **PASS** |
| Item chưa chọn — `ink` / `surface` | `16.91:1` | `15.02:1` | AA `>= 4.5:1` | **PASS** |
| Item chưa chọn hover — `ink` / `subtle@0.6` trên `surface` | `15.38:1` | `13.84:1` | AA `>= 4.5:1` | **PASS** |
| Mã ngắn item chưa chọn hover — `muted` / `subtle@0.6` trên `surface` | `6.27:1` | `5.91:1` | AA `>= 4.5:1` | **PASS** |
| Chip đang chọn — `accent` / `accentSoft` | `10.04:1` | `6.24:1` | AA `>= 4.5:1` | **PASS** |
| Mã ngắn trên chip đang chọn — `muted` / `accentSoft` | `6.01:1` | `5.49:1` | AA `>= 4.5:1` | **PASS** |
| Viền checkbox chưa chọn — `border-muted` / `surface` (`hover: subtle@0.6`) | `6.89:1` (`6.27:1`) | `6.42:1` (`5.91:1`) | SC 1.4.11 `>= 3:1` | **PASS** |
| Icon `Check` checkbox đã chọn — `accentContrast` / `accent` | `11.50:1` | `8.21:1` | SC 1.4.11 `>= 3:1` | **PASS** |
| Viền chip đang chọn — `border-accent` / `surface` (và vs `accentSoft`) | `11.50:1` (`10.04:1`) | `7.30:1` (`6.24:1`) | SC 1.4.11 `>= 3:1` | **PASS** |
| Nút chevron nghỉ (`muted`/`surface`) & hover (`ink`/`subtle`) | `6.89:1` / `14.35:1` | `6.42:1` / `13.13:1` | AA/1.4.11 `>= 3:1` | **PASS** |
| Focus-visible ring (`outline-ring`) trên `surface` / `subtle@0.6` / `accentSoft` / `subtle` | `11.50 / 10.46 / 10.04 / 9.76:1` | `7.30 / 6.72 / 6.24 / 6.38:1` | SC 1.4.11 `>= 3:1` | **PASS** |
| Placeholder `Input` (`muted`/`surface`) & lỗi `#card-form-error` (`again`/`surface`) | `6.89:1` / `6.47:1` | `6.42:1` / `8.67:1` | AA `>= 4.5:1` | **PASS** |
| Bề mặt popover vs `DialogOverlay` (`bg-ink/40` trên `canvas`) *(pre-existing `R2P-05`)* | `2.65:1` | `3.20:1` | Trang trí | Info (`R2P-05`) |
| Viền ngoài `border-line` popover/chip hover vs `surface` / `canvas` / overlay | `1.20–2.01:1` | `1.16–2.53:1` | Trang trí | Info (`R2P-07`) |

### 4. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings — sửa & kiểm chứng trước `security-auditor`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Actionable trong phạm vi (3)

##### `R2P-01` — `handleResize` gọi `syncPlacement(false)` khiến popover đang ẩn trong chế độ `below` nhảy nổi mồ côi khi mở rộng cửa sổ sang `side`
- **Vị trí**: `src/components/CardFormModal.tsx:216-218`.
- **Tái hiện**:
  1. Ở viewport `1024×768` (`mode === 'below'`), nhấn/focus `#card-pos` mở popover.
  2. Cuộn `scrollContainerRef` xuống cho tới khi `#card-pos` khuất hẳn trên mép trên (`anchorRect.bottom <= scrollRect.top`; chế độ `below` giữ popover mở khi cuộn).
  3. Kéo rộng cửa sổ lên `1280px` / `1440px` (`mode` chuyển sang `'side'`).
  4. `handleResize` gọi `syncPlacement(false)` nên bỏ qua kiểm tra khuất vùng nhìn — popover `side` nhảy nổi mồ côi ở `minTop` (`12px` từ đỉnh viewport) trong khi ô `#card-pos` không hề hiển thị.
- **Cách khắc phục đề xuất**: Đổi dòng `:217` thành `syncPlacement(true);`. Khi `#card-pos` vẫn còn nhìn thấy dù `1px`, hàm vẫn giữ mở và tính lại tọa độ; chỉ đóng khi `#card-pos` đã khuất hoàn toàn `0px`.

##### `R2P-02` — Popover chế độ `side` thiếu `max-h` + `overflow-y-auto` nên bị cắt mất dòng cuối trên viewport rất thấp (`< ~302px`)
- **Vị trí**: `src/components/CardFormModal.tsx:438-440`.
- **Mô tả & bằng chứng hình học**: Với `w-56` (`224px`, ruột `202px`), chiều cao thực `#card-pos-popover` ≈ `2` (border) + `20` (`p-2.5`) + `24.5` (header + `mb-2`) + `161` (4 `label`) + `70.6` (`border-t` + hint `11px` 3 dòng) ≈ **`278px`**. Trên viewport ngang rất thấp (vd. `1440×280`, màn chia đôi `1280×260`), `maxTop < minTop` ghim `absTop = 12px` và `absBottom = 290px > 280px`, làm cắt mất phần dưới (`Trạng từ` / `#card-pos-hint`) mà không có thanh cuộn bên trong popover. *(Ở `1440×500`, `476px >= 278px`, vẫn hiển thị đầy đủ.)*
- **Cách khắc phục đề xuất**: Thêm `max-h-[calc(100vh-1.5rem)] overflow-y-auto` vào nhánh `'side'` tại `src/components/CardFormModal.tsx:439`:
  ```tsx
  posPlacement.mode === 'side'
    ? 'fixed z-[60] max-h-[calc(100vh-1.5rem)] w-56 overflow-y-auto'
    : 'absolute right-0 top-full z-20 mt-1.5 w-full sm:w-56',
  ```
  *(Lưu ý: giữ nguyên `w-56` khi không cần cuộn; nếu cần cuộn nội bộ ở viewport siêu thấp, `border-t`/`px-2.5` vẫn gọn gàng và không tràn màn hình.)*

##### `R2P-03` — Khi `onSave` thất bại lúc mạng chậm và người dùng mở lại popover khi `busy === true`, `#card-form-error` đẩy `dialogRect.top` khiến popover `side` đã kẹp `minTop`/`maxTop` lệch khỏi lề `12px`
- **Vị trí**: `src/components/CardFormModal.tsx:249, 251-254, 387-397, 696-700`.
- **Tái hiện**:
  1. Bấm **Thêm thẻ** hợp lệ trên mạng chậm (`handleSubmit` đóng popover ở `:253`, đặt `busy = true`, `await onSave(...)`).
  2. Do ô nhập vẫn mở tương tác khi `busy === true` (`R1M-06`), bấm vào `#card-pos` mở popover ở chế độ `side` trên viewport thấp (`1440×500`, kẹp sát `minTop` hoặc `maxTop`).
  3. `onSave` ném lỗi → `#card-form-error` mount (`:696-700`), làm tăng chiều cao modal `~32px` và đẩy `dialogRect.top` dịch lên `~16px` (`-translate-y-1/2`).
  4. `useEffect` định vị (`:194-249`) không chạy lại nên `top` cũ (tính theo `dialogEl`) bị dịch theo modal ra ngoài lề `12px` (tối đa lệch `~16px` qua mép trên).
- **Cách khắc phục đề xuất**: Thêm `error` vào dependency array của `useEffect` định vị tại `src/components/CardFormModal.tsx:249` (`[open, posOpen, error]`). *(Chỉ 1 token, tự động căn chỉnh lại ngay khi `#card-form-error` xuất hiện hoặc biến mất; muốn bao phủ thêm thay đổi chiều cao do webfont tải muộn cũng có thể gắn `ResizeObserver` gọn lên `dialogEl`.)*

### 5. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Lý do không sửa / hoãn | Nguồn quyết định |
|-------|------------------------|------------------|
| `R1P-05` (`POS_PANEL_FALLBACK_HEIGHT = 248` ở `CardFormModal.tsx:42` thấp hơn chiều cao thực `~278px` khoảng `~30px` trên frame đầu) | Chỉ ảnh hưởng 1 frame đầu gần sát mép dưới viewport và được `useEffect` (`syncPlacement(false)`) đo lại `offsetHeight` thật ngay sau commit. | `docs/PLAN.md` §4.1 (minimal diff) |
| `R1P-06` (`src/components/ui/dialog.tsx:33,42-81` — `scrollContainerRef` bị bỏ qua khi `!unclipped`; truyền thêm `p-*` khi `unclipped` tạo padding kép) | Đã ghi rõ trong JSDoc; hiện chỉ `CardFormModal` bật `unclipped` (`className="max-w-2xl"`) và nhánh `!unclipped` bảo vệ nguyên vẹn `DeckDashboard`/`SettingsModal`. | `docs/PLAN.md` §3 & tương thích ngược |
| `R1P-07` (Kéo thanh cuộn cổ điển của `scrollContainerRef` trong chế độ `below` phát `pointerdown` ngoài `posFieldRef` và đóng popover) | Cuộn bằng chuột/trackpad không đóng panel; phân biệt tọa độ thanh cuộn gây giòn. | YAGNI / `docs/PLAN.md` §4.2 |
| `R1P-08` (`DialogPrimitive.Close` cuộn theo nội dung trong `scrollContainerRef` khi `unclipped={true}`) | Đồng nhất với nhánh `!unclipped` hiện có và tránh đè thanh cuộn cổ điển Windows. | `docs/PLAN.md` §3 |
| `R1P-09` (Slot 2 ẩn `*` thị giác dù giữ `aria-required="true"`; `R1O-03` & `R1O-05..09` ngoài diff) | Ẩn `*` ở Slot 2 là chủ đích UX của người dùng; `tests/pos.test.ts` và các file ngoài phạm vi không thuộc đợt sửa 2026-12-28. | Yêu cầu trực tiếp người dùng & `docs/PLAN.md` §1 |
| `R1P-10` (Chưa chạy lại `npm run build` và chưa kiểm thử trình duyệt thực `CFM-POS-01..06` ở `375px`–`1440px`, Sáng/Tối, IME, screen reader) | Đã kiểm chứng trực tiếp bundle CSS `.next/static/chunks/0a0vcore15wk1.css` (`12:13:21 AM`) mới hơn cả 2 file nguồn; CLI không chạy headless browser. `coder` bắt buộc chạy lại `npm run build` sau khi sửa `R2P-01..03`. | `AGENTS.md` §1, §7 & giới hạn CLI |
| `R1P-11` (Đóng/thay thế `R1O-01` và `R1O-02` từ đợt 2026-12-27) | Popover dọc `w-full sm:w-56` loại bỏ nguy cơ `truncate` tại `640px`, và `#card-pos` nay có `<Label>` hiển thị trực tiếp. | `docs/PLAN.md` §2 & §4.2 (2026-12-28) |
| `R2P-04` *(mới ghi nhận)* — Chế độ `below` trên di động cảm ứng (`375×667` khi bàn phím ảo thu gọn viewport còn `~350px`): nếu `#card-pos` sát đáy vùng cuộn, thao tác vuốt màn hình ngoài `posFieldRef` để kéo xem popover sẽ phát `pointerdown` và đóng popover | Chưa tự động gọi `scrollIntoView` vì sẽ gây nhảy màn khó chịu mỗi khi `Tab` đi qua `#card-pos`; ghi nhận để xử lý nếu kiểm thử thiết bị thật thấy bất tiện (gợi ý: lật lên `bottom-full` khi khoảng dưới `< panelHeight < khoảng trên` hoặc đóng theo tap không kéo). | YAGNI / tránh hồi quy `Tab` focus |
| `R2P-05` *(mới ghi nhận)* — Nền tối `DialogOverlay` dùng `bg-ink/40` (`src/components/ui/dialog.tsx:20`, làm sáng `#0f1419` thành `#697078`) và `shadow-lg` dùng `rgba(0,0,0,0.1)` khá mờ trên nền tối | Hành vi có sẵn (pre-existing) ngoài `git diff` 2026-12-28, dùng chung cho `DialogContent`, `SelectContent`, `ToastHost`; không sửa trong đợt này. | Phạm vi diff & component dùng chung |
| `R2P-06` *(mới ghi nhận)* — Chuỗi trùng `"Chọn từ loại"` ở `aria-label` nút chevron (`:405`), `role="group" aria-label` popover (`:430`), và thẻ `<p>` tiêu đề (`:443`) | Đều là accessible name hợp lệ; tinh chỉnh nối `<p id="card-pos-popover-title">` qua `aria-labelledby` là tùy chọn nhỏ không ảnh hưởng chức năng. | YAGNI / minimal diff |
| `R2P-07` *(mới ghi nhận)* — `CardFormModal.tsx` không khóa inputs/popover khi `busy === true` (`R1M-06`), và viền ngoài `border-line` trang trí của popover/chip hover (`1.20–2.53:1`) | Đồng nhất mẫu UI hiện hữu (`Loại thẻ *`, `R1M-06`, `R2O-07`); ranh giới điều khiển checkbox thực (`border-muted` / `border-accent`) đạt `>= 6.24:1` (SC 1.4.11). | Mẫu UI hiện hữu & `R1M-06` / `R2O-07` |

---

**Phán quyết cuối cùng (Round 2 — `R2P-*`):** `REQUEST_CHANGES`


## Đợt Review Bổ Sung — 2026-12-28 (Trắc nghiệm / Multiple Choice Card Types)

- **Ngày thực hiện**: 2026-12-28 (kiểm chứng đối kháng độc lập qua `graphify`, `git diff`, đọc toàn bộ `src/core/mcq.ts`, `supabase/migrations/20261228000000_add_mcq_card_types.sql`, `tests/mcq.test.ts`, các đoạn sửa/liên quan trong `StudySession.tsx`, `CardFormModal.tsx`, `CardBrowser.tsx`, `db.ts`, `repository.ts`, `supabase-repository.ts`, `types.ts`, `validation.ts`, `card-variants.ts`, `text.ts`, `dialog.tsx`, `button.tsx`, `select.tsx`, `radio-group.tsx`, `badge.tsx`, `globals.css`, `src/app/api/study/queue/route.ts`, `tests/repository.test.ts` (`REP-13`), `tests/card-variants.test.ts`, `tests/api-integration.test.ts`, `tests/supabase-helpers.test.ts`, `tests/validation.test.ts`, đối chiếu migration `20261227000000` & `20261227020000`, bundle CSS `.next/static/chunks/0jjjc16edoer7.css`, và `docs/REVIEW_ROUND_1.md` mục `R1Q-*`).
- **Phạm vi**: Đủ **16 file** của tính năng Trắc nghiệm (`3` file tạo mới + `13` file chỉnh sửa) và kiểm chứng độc lập toàn bộ 7 bản vá Round 1 (`R1Q-01`..`R1Q-07`).
- **ID prefix mới**: `R2Q-*` *(tiếp nối `R2P-*`)*.
- **Phán quyết (Verdict)**: **`REQUEST_CHANGES`** *(0 P0 · 0 P1 · 0 P2 · **5 P3** trong phạm vi — cả 7 bản vá Round 1 về cốt lõi đều đã hoạt động đúng; phát hiện **5 điểm P3 nhỏ cần hành động** gọn trong `StudySession.tsx` và `CardBrowser.tsx`. Theo `AGENTS.md` §7, sửa xong và kiểm chứng lại `npm run typecheck`, `npm test`, `npm run build` đều exit code `0` trước khi chuyển sang `security-auditor`.)*
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 5** (Tổng: 5 mục cần hành động).
- **Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi**: 14 mục (`R1Q-08`..`R1Q-15` kế thừa từ Round 1 + `R2Q-06`..`R2Q-11` ghi nhận độc lập ở Round 2).

> Chỉ nối thêm mục này vào cuối `docs/REVIEW_ROUND_2.md` (giữ nguyên toàn bộ lịch sử trước đó); không chỉnh sửa bất kỳ tệp nào trong `src/`, `tests/`, `supabase/`, hay các tài liệu khác.

### 1. Kết quả kiểm chứng đối kháng độc lập (Windows PowerShell 5.1)

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status` & phạm vi file | **PASS** | Đúng 16 file mã nguồn/test/migration (+ `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`); 0 file ngoài phạm vi. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`TYPECHECK_EXIT=0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`), 0 dead code / unused imports. |
| `npm test` (`vitest run`) | **PASS (`TEST_EXIT=0`)** | **17/17 test files, 147/147 tests passed** (`1.12s`), gồm `tests/mcq.test.ts` (**7/7**), `REP-13`, `VAL-05`, `VAR-01..03`, `SUP-02`, `API-I03/I08/I09`. |
| Bundle CSS Tailwind v4 | **PASS** *(không chạy lại `next build`)* | `.next/static/chunks/0jjjc16edoer7.css` (`48,206` bytes, `12/28/2026 12:36:29 AM`, mới hơn toàn bộ file nguồn sửa lúc `12:36:17 AM`). Kiểm tra chuỗi chính xác `CSS_MISSING: []` (đủ `min-h-13`, `sm:grid-cols-6`, `sm:col-span-3`, `sm:col-span-2`, `bg-good-soft`, `bg-again-soft`, `border-good/40`, `border-again/40`, `border-good/35`, `border-again/35`, `border-accent/50`, `bg-accent-soft/40`, `bg-subtle/40`, `bg-surface/60`, `w-56`, `max-w-full`, `grid-cols-1`, `sm:grid-cols-2`, `sr-only`, `break-words`, `focus-visible:outline-2/offset-2/ring`, `border-hard/25`, `bg-hard-soft`, `text-hard`). |
| Mã hóa UTF-8, NFC, mẫu cấm & duplicate IDs | **PASS** | Toàn bộ 11 file mã nguồn/migration/test chính: `bom=false`, `nfc=true`, `fffd=false`, `0` hit mẫu cấm (`any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`). Kiểm tra ID tĩnh: `CardFormModal.tsx` (`17` ID, `DUPS: []`, `MISSING_FOR: []`, `MISSING_ARIA_REF: []`), `StudySession.tsx`/`CardBrowser.tsx` (`0` static ID, `0` trùng lặp). |
| `src/core/mcq.ts` & tích hợp API/repo | **PASS** *(lưu ý `R2Q-09`)* | Thuần TypeScript (chỉ import `normalizeForCompare` và `type { Card }`), không mutate mảng đầu vào, dùng `Map`/`Set` (chống prototype pollution), `safeRandom` kẹp `[0, 1 - Number.EPSILON]`, Fisher–Yates sau đó mới gán `opt-0..opt-3`, xử lý đúng `preferredDeckIds` (`Set` rỗng → `null`, vượt `maxEntries` → thoát sớm ở vòng lặp 1), loại trừ đồng thời `candNormTerm === targetNormTerm` lẫn `candNormMeaning === targetNormMeaning`, ưu tiên cùng bộ (`otherDeckMap.delete`). `src/app/api/study/queue/route.ts` trả thẳng `mcqPool` không cắt bỏ; SQLite & Supabase đều không phát sinh truy vấn/round-trip thêm. |
| `supabase/migrations/20261228000000_add_mcq_card_types.sql` | **PASS** *(lưu ý `R1Q-11`)* | `Compare-Object` từng dòng xác nhận: `bulk_cards_tx` chỉ đổi đúng 1 dòng (`5` loại), `create_card_with_variants_tx` chỉ đổi đúng 3 dòng (`5` loại, `> 4` siblings). Không tái xuất hiện `definition_en`; `array_ndims`/`array_length` chặn `NULL`, mảng rỗng, 2D và `> 500`; `SECURITY INVOKER`, `set search_path = ''`, `pg_advisory_xact_lock`, `revoke`/`grant` khớp chữ ký hàm; `public.cards` không có `CHECK` nào khác chứa `card_type` trên toàn bộ `supabase/migrations/*.sql`; chạy lại idempotent. |
| Audio anti-spoiler (`mcq_vi_en`) & phím số | **PASS** *(lưu ý `R2Q-04`, `R2Q-05`)* | Cả 3 đường: auto-play (`StudySession.tsx:497-500`), nút loa (`:1167`), phím `A` (`:908-913`) đều chặn `mcq_vi_en` khi `!revealed` và cho phép khi `revealed` hoặc trên `mcq_en_vi`. Phím tắt lựa chọn đánh số `1/2/3/4` (không dùng `A/B/C/D`), không nhầm với phím `A` phát âm. Gợi ý phím tắt trước/sau khi lật (`:1681`, `:1713`) phản ánh đúng ngữ cảnh. |
| Responsive `375px` → `1440px` & bọc chữ tiếng Việt | **PASS** *(lưu ý `R2Q-03`)* | • **`StudySession.tsx` 4 tab `MODE_OPTIONS` ở `375px`**: `<main>` có `px-4` (`343px` khả dụng); 4 tab `px-2 text-[11px] whitespace-nowrap` + chrome ≈ `~276px <= 343px` (1 hàng gọn gàng, có `max-w-full flex-wrap`); nút `Hoàn tác` xuống hàng kế tiếp sạch sẽ.<br>• **Ô đáp án MCQ**: `min-h-13 py-3 leading-snug break-words min-w-0 flex-1` — không cắt dấu tiếng Việt xếp tầng (`ế`, `ể`, `ệ`, `ổ`, `ữ`, `ậ`), tự giãn chiều cao theo nội dung.<br>• **`CardFormModal.tsx` grid `sm:grid-cols-6` (`3+2`)**: ở `375px` xếp 5 dòng (`293px` ruột, đủ 1 dòng cho `"Trắc nghiệm (Anh → Việt)"`); ở `640px` hàng 1 rộng `180.67px`/ô (tự xuống dòng đều chiều cao), hàng 2 rộng `275px`/ô (`~203px` chữ, vừa 1 dòng, lấp kín 6/6 cột); ở `768px`/`1440px` (`max-w-2xl`) rộng rãi (`202px` / `307px`). Radix `RadioGroup` hỗ trợ đầy đủ phím mũi tên xoay vòng.<br>• **`CardBrowser.tsx` badge `TN A→V` / `TN V→A`**: `whitespace-nowrap`, `flex-wrap`, gọn (`~56px`) trong cột `min-w-[180px]`. |
| Reduced Motion & `AGENTS.md` | **PASS** | `globals.css:169-185` giảm chuyển động toàn cục; `MotionConfig reducedMotion="user"`; không dùng emoji, mọi icon trang trí có `aria-hidden="true"`, không vi phạm ranh giới `src/core/`. |

### 2. Lens A — Xác minh 7 bản vá Round 1 (`R1Q-01`..`R1Q-07`)

| Mã ID | Mức độ | Trạng thái | Bằng chứng độc lập & lần vết |
|-------|--------|------------|-------------------------------|
| `R1Q-01` | P2 | **VERIFIED FIXED** *(mở rộng thêm `R2Q-04`)* | `StudySession.tsx:916` (`1–4` pre-reveal), `:927` (`Space`/`Enter`), `:942` (`1–4` post-reveal) đều có `if (e.repeat) return;`. Giữ phím `1–4` không còn tự chấm SRS sau khi chọn đáp án. Phần `A`/`H`/`Z`/`Ctrl+Z` chưa có `e.repeat` được tách ghi nhận ở **`R2Q-04`**. |
| `R1Q-02` | P3 | **VERIFIED FIXED** *(lưu ý `R2Q-01`)* | `buildMcqOptions()` đã rời khỏi `useMemo` sang `useEffect` (`StudySession.tsx:370-398`) lưu trong `mcqState` (render thuần khiết React 19). Chuyển `basic` → `Trắc nghiệm` → `Đảo chiều` → `Trắc nghiệm` đặt `mcqKey = null` rồi gọi `setMcqState(null)` nên lần quay lại xáo trộn sạch. Undo gọi `resetCardTransientState()` trước khi `mcqPool` mới tạo phương án mới. Không tìm thấy luồng hiện tại nào đổi `mcqPool` mà không xóa `selectedOptionId`; tuy nhiên rủi ro tiềm ẩn khi decouple `selectedOptionId` & khung trống 1 frame được ghi nhận ở **`R2Q-01`**. |
| `R1Q-03` | P3 | **VERIFIED FIXED** | `CardFormModal.tsx:630` đổi `.join(' và ')` → `.join(', ')` (khớp `card-variants.ts:44`). Kiểm chứng hình học `sm:grid-cols-6` (`3+2`) ở `375px`/`640px`/`768px`/`1440px` không cắt chữ hay trống ô. |
| `R1Q-04` | P3 | **VERIFIED FIXED** | `src/core/mcq.ts:42-93` hỗ trợ `preferredDeckIds?: string \| ReadonlySet<string>`; `new Set()` (`size === 0`) quy về `null` (chạy nhánh `else` an toàn); tập ưu tiên `> maxEntries` trả sớm trong vòng 1 đúng cap. `repository.ts:856` và `supabase-repository.ts:755` đều truyền `deckId ?? new Set(result.queue.map((c) => c.deckId))`. Đã có test trong `MCQ-07`. |
| `R1Q-05` | P3 | **VERIFIED FIXED** *(mở rộng thêm `R2Q-02`)* | `StudySession.tsx:623-669` xử lý an toàn khi `prev.mcqPool` là `undefined`, kiểm tra `deckId` độc lập khi trùng `term` khác bộ, xóa entry cũ (nếu không còn thẻ khác trùng trong `prev.queue`) và thêm entry mới NFC-trimmed nếu `!updated.suspended`. Giới hạn thẻ trùng ngoài `prev.queue` ghi ở `R2Q-06`; 3 nhánh cập nhật cục bộ khác còn thiếu ghi ở **`R2Q-02`**. |
| `R1Q-06` | P3 | **VERIFIED FIXED** | `src/server/db.ts:141` tắt `PRAGMA foreign_keys = OFF` ngoài transaction; `:195-198` chạy `PRAGMA foreign_key_check` **bên trong** `runInTransaction` trước `COMMIT` (tự `ROLLBACK` nếu có lỗi FK); `:201` khôi phục `PRAGMA foreign_keys = ON` trong `finally`. `cards_new` khớp 23/23 cột & 3/3 index với `SCHEMA_SQL`. (Xem thêm `R2Q-07` về phạm vi test `REP-13`.) |
| `R1Q-07` | P3 | **VERIFIED FIXED** *(còn khe hẹp `R2Q-03`)* | `CardBrowser.tsx:519` mở rộng `w-44` → `w-56 max-w-full`, đủ chỗ cho `"Trắc nghiệm (Anh → Việt)"`. Ở `375px` thanh cuộn `0px`, `224 + 6 + ~72 ≈ 302px <= 313px`. Khe hẹp khi có thanh cuộn cổ điển `17px` trên Windows (`296px < 302px`) ghi ở **`R2Q-03`**. |

### 3. Bảng kiểm chứng độ tương phản WCAG 2.1 (`src/app/globals.css`, Sáng & Tối)

| Cặp màu / Thành phần | Light | Dark | Ngưỡng | Trạng thái |
|----------------------|------:|-----:|--------|------------|
| Ô lựa chọn mặc định — `ink` / `surface` | `16.91:1` | `15.02:1` | AA `>= 4.5:1` | **PASS** |
| Ô lựa chọn hover — `ink` / `accent-soft@40%` | `16.03:1` | `14.20:1` | AA `>= 4.5:1` | **PASS** |
| Ô không chọn sau lật — `muted` / `subtle@40%` | `6.45:1` | `6.12:1` | AA `>= 4.5:1` | **PASS** |
| Phím `<kbd>` mặc định (`muted`/`subtle`) & không chọn (`muted`/`surface@60%`) | `5.85:1` / `6.73:1` | `5.61:1` / `6.28:1` | AA `>= 4.5:1` | **PASS** |
| Ô đúng & banner đúng — `good` / `good-soft` (`<kbd>`: `good`/`surface`) | `6.81:1` (`7.13:1`) | `10.27:1` (`11.72:1`) | AA `>= 4.5:1` | **PASS** |
| Ô sai & banner sai — `again` / `again-soft` (`<kbd>`: `again`/`surface`) | `5.91:1` (`6.47:1`) | `8.30:1` (`8.67:1`) | AA `>= 4.5:1` | **PASS** |
| Viền ô đúng (`border-good`/`good-soft`) & ô sai (`border-again`/`again-soft`) | `6.81:1` / `5.91:1` | `10.27:1` / `8.30:1` | SC 1.4.11 `>= 3:1` | **PASS** |
| Focus ring (`outline-ring`) trên `surface` / `accent-soft@40%` / `good-soft` | `11.50 / 10.90 / 10.99:1` | `7.30 / 6.90 / 6.39:1` | SC 1.4.11 `>= 3:1` | **PASS** |
| Badge `TN A→V` (`accent`/`accent-soft`) & `TN V→A` (`hard`/`hard-soft`) | `10.04:1` / `6.84:1` | `6.24:1` / `9.59:1` | AA `>= 4.5:1` | **PASS** |
| Tab `MODE_OPTIONS` active (`ink`/`surface`) & inactive (`muted`/`subtle`) | `16.91:1` / `5.85:1` | `15.02:1` / `5.61:1` | AA `>= 4.5:1` | **PASS** |
| CardForm thẻ loại thẻ active (`accent`/`accent-soft`), inactive (`ink`/`surface`), hover (`ink`/`subtle@50%`) | `10.04 / 16.91 / 15.66:1` | `6.24 / 15.02 / 14.02:1` | AA `>= 4.5:1` | **PASS** |
| CardForm viền radio chưa chọn (`muted`/`surface`) & đã chọn (`accent`/`accent-soft`) | `6.89:1` / `10.04:1` | `6.42:1` / `6.24:1` | SC 1.4.11 `>= 3:1` | **PASS** |
| Viền trang trí `border-line`, `border-accent/50` hover, `<kbd>` border `good/40` / `again/40` | `1.32–2.76:1` | `1.26–3.02:1` | Trang trí | Info (`R2Q-08`) |

### 4. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings — sửa & kiểm chứng trước `security-auditor`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Actionable trong phạm vi (5)

##### `R2Q-01` — `StudySession.tsx`: `mcqState` tách rời `selectedOptionId` (rủi ro tiềm ẩn đảo `isCorrect`) và khung lựa chọn rỗng `0px` trong 1 frame đầu
- **Vị trí**: `src/components/StudySession.tsx:370-401`, `:419-425`, `:1263-1325`.
- **Mô tả**:
  1. `useEffect` (`:370-398`) phụ thuộc tham chiếu `mcqPool` và xáo trộn lại `opt-0..opt-3` bất kể trạng thái `revealed`, trong khi effect reset `selectedOptionId` (`:419-425`) chỉ phụ thuộc `[currentCardId, effectiveView]`. Hiện chưa có nhánh UI nào đổi `mcqPool` mà không reset `selectedOptionId`, nhưng nếu sau này có bất kỳ làm mới nền hoặc chỉnh sửa thẻ khác khi người học đã chọn `opt-2`, `mcqState` sẽ xáo trộn lại và đảo ngược `selectedMcqOption.isCorrect`.
  2. Mỗi khi đổi thẻ, bấm `Trắc nghiệm`, hoặc bấm `Again` trên hàng đợi 1 thẻ, `mcqReady` tạm thời là `false` trong 1 render frame (`mcqOptions = []`), làm lưới lựa chọn co về `0px` rồi bật mở lại ngay frame sau (giật bố cục nhẹ nút **Hiện đáp án**).
- **Cách khắc phục đề xuất**: Gộp `selectedOptionId` vào chung `mcqState` (hoặc reset `setSelectedOptionId(null)` mỗi khi effect `:370-398` sinh lại phương án khi `!revealed`, và giữ nguyên `options` cũ nếu `revealed === true`); đồng thời đặt `min-h-[7.25rem]` (hoặc placeholder giữ chỗ khi `!mcqReady`) cho vùng `<div role="group">` (`:1263`) để tránh nhảy dọc trong frame chuyển tiếp.

##### `R2Q-02` — `StudySession.tsx`: 3 nhánh cập nhật cục bộ `queueState` bỏ sót `prev.mcqPool`
- **Vị trí**: `src/components/StudySession.tsx:561-576`, `:696-708`, `:759`.
- **Mô tả**: Bản vá `R1Q-05` đã cập nhật `prev.mcqPool` cho nhánh fallback `termOrMeaningChanged` (`:623-669`), nhưng còn sót 3 nhánh cùng tệp:
  1. `handleSaveEditedCard` khi `removedFromQueue === true` (tạm ẩn hoặc chuyển bộ ở chế độ 1 bộ) và `fetchStudyQueue` lỗi (`:561-576`) → gọi `removeCardFromQueueState` nhưng **chưa loại bỏ** thẻ vừa tạm ẩn khỏi `prev.mcqPool`.
  2. `handleSuspendCurrentCard` khi `suspendedOk === true` và `fetchStudyQueue` lỗi (`:759`) → tương tự, thẻ vừa tạm ẩn vẫn nằm lại trong `prev.mcqPool` và có thể hiện làm đáp án nhiễu cho thẻ kế tiếp.
  3. `handleSaveEditedCard` khi `isAllDecks === true`, đổi `deckId` nhưng **không đổi** `term`/`meaningVi` (`:696-708`) → `prev.queue` mang `deckId` mới nhưng `prev.mcqPool` vẫn giữ `deckId` cũ (sai lệch ưu tiên nhiễu cùng bộ cho tới lần `fetchStudyQueue` sau).
- **Cách khắc phục đề xuất**: Tách một helper nhỏ `patchMcqPool(prevPool, prevQueue, prevCard, nextCard)` dùng chung logic `:623-669` và gọi trong cả 3 nhánh trên (xóa entry khi `nextCard.suspended` hoặc đổi `deckId`, thêm entry mới khi `!nextCard.suspended`).

##### `R2Q-03` — `CardBrowser.tsx`: Hàng thao tác hàng loạt `Đổi loại` tràn nhẹ `~6px` ở `375px` khi có thanh cuộn cổ điển `17px`
- **Vị trí**: `src/components/CardBrowser.tsx:513`, `:519`, `:530-544`.
- **Mô tả & bằng chứng hình học**: Với thanh cuộn `0px`, bề rộng ruột thanh thao tác hàng loạt ở `375px` là `375 - 32 (<main> px-4) - 30 (px-3.5 + border) = 313px`, đủ chứa `w-56` (`224px`) + `gap-1.5` (`6px`) + `Đổi loại` (`~72px`) = `~302px`. Tuy nhiên trên Windows với thanh cuộn cổ điển `17px` (`clientWidth = 358px`), ruột thanh chỉ còn **`296px < 302px`**. Do wrapper `<div className="flex items-center gap-1.5">` (`:513`) thiếu `min-w-0 max-w-full`, thuộc tính `max-w-full` trên `SelectTrigger` (`:519`) bị kẹp theo chính wrapper (`302px`) thay vì thanh cha (`296px`), gây tràn ngang `~6px` (và mạnh hơn dưới `364px` hoặc khi phóng to chữ).
- **Cách khắc phục đề xuất**: Đổi dòng `:513` thành `<div className="flex min-w-0 max-w-full items-center gap-1.5">`, thêm `min-w-0` vào `SelectTrigger` (`:519`), và thêm `shrink-0` vào nút `Đổi loại` (`:530`).

##### `R2Q-04` — `StudySession.tsx`: Phím `A`, `H`, `Z` / `Ctrl+Z` / `Cmd+Z` còn thiếu chặn `e.repeat`
- **Vị trí**: `src/components/StudySession.tsx:872`, `:883`, `:890`, `:902`, `:908`.
- **Mô tả**: Ba nhánh `1–4` pre-reveal (`:916`), `Space`/`Enter` (`:927`) và `1–4` post-reveal (`:942`) đã chặn `e.repeat` sạch (`R1Q-01`). Tuy nhiên (tồn tại từ trước nhưng liên quan trực tiếp đến kiểm toán `e.repeat` trên mọi đường phím tắt học tập): giữ `A` (`:908`) lặp `speech.speak()` liên tục (ngắt âm / spam toast nếu không hỗ trợ); giữ `H` (`:902`) bung toàn bộ các mức gợi ý tức thì; giữ `Z` / `Ctrl+Z` (`:872`, `:883`, `:890`) có thể hoàn tác nối tiếp nhiều thẻ liên tục khi SQLite cục bộ phản hồi nhanh.
- **Cách khắc phục đề xuất**: Thêm `if (e.repeat) return;` ngay trong nhánh `Ctrl/Cmd+Z` (`:872`), `Z` (`:883`, `:890`), `H` (`:902`) và `A` (`:908`) — giữ nguyên hoàn toàn hành vi nhấn đơn và không ảnh hưởng `Esc`.

##### `R2Q-05` — `StudySession.tsx`: Banner `aria-live="polite"` khi chọn sai MCQ chưa công bố đáp án đúng cho trình đọc màn hình
- **Vị trí**: `src/components/StudySession.tsx:1514-1524`.
- **Mô tả**: Khi người học chọn sai một phương án trắc nghiệm, banner `role="status" aria-live="polite"` chỉ đọc `"Chưa chính xác"`. Người dùng trình đọc màn hình phải di chuyển tiêu điểm tìm nút mang `(Đáp án đúng)` hoặc xuống khối đáp án bên dưới mới biết kết quả đúng.
- **Cách khắc phục đề xuất**: Bổ sung chuỗi `sr-only` ngay bên trong banner chọn sai tại `:1521`:
  ```tsx
  <span>Chưa chính xác</span>
  <span className="sr-only">
    {' '}— Đáp án đúng: {effectiveView === 'mcq_en_vi' ? currentCard.meaningVi : currentCard.term}
  </span>
  ```

### 5. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Lý do không sửa / hoãn | Nguồn quyết định |
|-------|------------------------|------------------|
| `R1Q-08` (`excel.ts`, `ImportWizard.tsx`, `scripts/generate-*-xlsx.mjs`, `public/*.xlsx`, `seed.ts` giữ 8 cột & `cardType: 'basic'` khi nhập mới) | Ngoài phạm vi đợt Trắc nghiệm; chiến lược `update` vẫn bảo toàn `cardType` hiện có. | `docs/PLAN.md` §1 (`:2669-2671`) |
| `R1Q-09` (`StudyMode`, `SettingsModal.tsx`, cột `default_study_mode` không thêm `'mcq'`) | Chủ đích giữ gọn schema DB và cấu hình mặc định hiện hữu. | `docs/PLAN.md` §1 (`:2672`) |
| `R1Q-10` (`buildStudyQueue()`, `GET /api/study/queue`, `useLexiconApi.ts` giữ nguyên chữ ký; chuỗi `'mcq'` trơn tiếp tục bị từ chối) | Giữ sạch động cơ SRS và tương thích ngược API + negative test `'mcq'`. | `docs/PLAN.md` §1 (`:2673-2675`) |
| `R1Q-11` (`supabase/migrations/20261228000000_add_mcq_card_types.sql:14` dùng `like '%card_type%'` & chưa chạy trên Postgres sống trong CLI) | Đã quét toàn bộ migration xác nhận `public.cards` không có `CHECK` khác chứa `card_type` và `Compare-Object` khớp 100% logic cũ; môi trường CLI không có Postgres sống. | Quét `supabase/migrations/*.sql` & giới hạn CLI |
| `R1Q-12` (`src/server/db.ts:136-138` nhận diện bảng cần rebuild bằng `.includes("'mcq_en_vi'")` / `"'mcq_vi_en'"`) | Nhất quán với pattern `settingsMeta.sql.toLowerCase().includes('cloze')` sẵn có tại dòng `208`. | `docs/PLAN.md` §3.4 & pattern `src/server/db.ts:208` |
| `R1Q-13` (Kiểm chứng trình duyệt thực `375px`–`1440px`, Sáng/Tối, IME, screen reader & chạy lại `npm run build` từ `coder`) | Dự án không cài jsdom/Testing Library theo `AGENTS.md` §1; `reviewer-2` đã kiểm chứng CSS bundle `.next/static/chunks/0jjjc16edoer7.css`, contrast WCAG, `tsc --noEmit` (`exit 0`) và `vitest run` (`147/147`). `coder` chạy lại `typecheck`/`test`/`build` sau khi sửa `R2Q-01..05`. | `AGENTS.md` §1, §7 & giới hạn CLI |
| `R1Q-14` (`mcqOptions.length === 1` chiếm nửa trái `sm:grid-cols-2`; `mcq_en_vi` không tự phát lại âm thanh sau khi lộ đáp án) | Chỉ là thẩm mỹ nhẹ; không phát lặp trên `mcq_en_vi` tránh khó chịu khi ôn nhanh. | `docs/PLAN.md` §4.2 & YAGNI |
| `R1Q-15` (Các mục `R1P-*` / `R2P-*` của popover `Từ loại` trong `CardFormModal.tsx`) | Ngoài phạm vi diff của đợt Trắc nghiệm. | Phạm vi task từ caller |
| `R2Q-06` *(mới ghi nhận)* — `R1Q-05` fallback (`StudySession.tsx:627-634`): `oldStillInQueue` chỉ quét `prev.queue` nên khi xóa/sửa thẻ có thẻ trùng `(deckId, term, meaningVi)` **chưa đến hạn** ngoài queue thì tạm thời rụng 1 đáp án nhiễu hợp lệ cho tới lần `fetchStudyQueue` kế tiếp | Fail-closed an toàn (không bao giờ tạo đáp án nhiễu sai/trùng) và client không giữ toàn bộ danh sách thẻ ngoài queue. | Giới hạn dữ liệu client & YAGNI |
| `R2Q-07` *(mới ghi nhận)* — `REP-13` (`tests/repository.test.ts:734-875`) chỉ kiểm thử luồng chuẩn của migration 3→5 loại, chưa có test tiêm lỗi vi phạm khóa ngoại để xác nhận nhánh `ROLLBACK` | Vị trí `PRAGMA foreign_key_check` trước `COMMIT` đã được xác minh trực tiếp tại `src/server/db.ts:195-198`; bổ sung test lỗi là tùy chọn ngoài phạm vi bug. | Kiểm tra mã nguồn & YAGNI |
| `R2Q-08` *(mới ghi nhận)* — Viền trang trí mảnh `border-line` (`1.26–1.32:1`), hover `border-accent/50` (`2.76–2.88:1`), `<kbd>` border `good/40` & `again/40` (`1.95–3.02:1`) | Thuộc hệ viền trang trí Editorial Scholarly Studio; chữ (`5.61–16.91:1`), viền kết quả (`5.91–11.72:1`) và focus ring (`6.39–11.50:1`) đều vượt chuẩn WCAG AA / SC 1.4.11. | Hệ thiết kế hiện hữu & `R2O-07` / `R2P-07` |
| `R2Q-09` *(mới ghi nhận)* — `src/core/mcq.ts:62` ghép khóa dedupe bằng `\u001f` (va chạm lý thuyết nếu chuỗi chứa ký tự điều khiển ASCII `0x1F`) | Rủi ro cực thấp với dữ liệu từ vựng học thuật; không gây lỗi bảo mật hay treo ứng dụng. | YAGNI / minimal diff |
| `R2Q-10` *(mới ghi nhận)* — `StudySession.tsx:992` `role="tablist"` chưa gắn `aria-controls`/`role="tabpanel"`; banner `role="status"` (`:1501`) mount có điều kiện theo đúng mẫu typed banner (`:1456`, `:1471`); chiều cao modal tạo mới `CardFormModal` trên `1440×900` (`~832px > 810px`) cuộn êm trong `scrollContainerRef` | Hành vi sẵn có của layout/a11y chung (`role="tablist"` và typed banner nằm ngoài diff MCQ); modal tạo mới cuộn tự nhiên bên trong `max-h-[calc(90vh-2px)] overflow-y-auto`. | Phạm vi diff & mẫu UI hiện hữu |
| `R2Q-11` *(mới ghi nhận)* — `StudySession.tsx:1275`: nút đáp án khi `!revealed && busy === true` vẫn giữ `tabIndex` và chưa giảm độ đậm thị giác dù `aria-disabled={true}` chặn click | `busy` chỉ diễn ra rất ngắn trong lúc lưu sửa/tạm ẩn; tránh nhấp nháy opacity gây rối mắt. | YAGNI / minimal diff |

---

**Phán quyết cuối cùng (Round 2 — `R2Q-*`):** `REQUEST_CHANGES`


---

## Đợt 2026-12-28 — Multi-Card-Type Excel Import (`reviewer-2`)

- **Ngày kiểm tra**: 2026-12-28
- **Phạm vi**: Kiểm toán độc lập toàn bộ diff 14 file code/test (cùng `docs/PLAN.md` và `docs/REVIEW_ROUND_1.md`) và xác minh độc lập toàn bộ 6 bản vá vòng 1 (`R1I-01`..`R1I-06`):
  - Core: `src/core/types.ts`, `src/core/validation.ts`, `src/core/excel.ts`
  - Server / API: `src/server/repo-types.ts`, `src/server/repository.ts`, `src/server/supabase-repository.ts`, `src/app/api/import/commit/route.ts`
  - Client: `src/hooks/useLexiconApi.ts`, `src/components/ImportWizard.tsx`
  - Tests: `tests/excel.test.ts`, `tests/validation.test.ts`, `tests/repository.test.ts`, `tests/api-integration.test.ts`, `tests/supabase-helpers.test.ts`
- **Kiểm chứng CLI đã chạy**:
  - `graphify` (`query`, `callers`, `def`, `tests`) trên các symbol `resolveImportCardTypes`, `formatMaxImportCardsError`, `buildCommitImportRpcPayload`, `planImportCommit`, `ImportWizard`, `commitImport`, `toRpcCardPayload`
  - `npm run typecheck` (`tsc --noEmit`) → **PASS (exit 0)**
  - `npm test` (`vitest run`) → **PASS (exit 0)** (`17/17` test files, `156/156` tests)
  - Kiểm chứng toán byte UTF-8 độc lập trên logic `buildCommitImportRpcPayload` (`12/12` trường hợp biên: tiếng Việt NFC/NFD, emoji, `\u0000`, `""`, dấu ngoặc kép/backslash/ký tự điều khiển, Hy Lạp/toán học, lone surrogate `\uD800`/`\uDFFF`, trường `undefined`, `newDeckPayload != null`, `p_target_deck_id = null`) → **100% khớp byte-for-byte** với cả `Buffer.byteLength(JSON.stringify(payload), 'utf8')` và `TextEncoder().encode(...).byteLength`
  - Kiểm chứng độ tương phản WCAG AA trên toàn bộ token màu `src/app/globals.css` (Light & Dark) và kiểm tra trực tiếp bundle CSS build sẵn `.next/static/chunks/2-8ftmgepkexl.css` (`12/28/2026 1:18:32 AM`, sau `ImportWizard.tsx` `1:18:00 AM`) → đầy đủ utility `peer-focus-visible`, `outline-ring`, `outline-offset-2`, `outline-2`, `sr-only`, `rounded-[4px]`, `bg-subtle/30`, `bg-subtle/60`, `bg-accent-soft`, `border-good/35`, `bg-good-soft/50`, `sm:grid-cols-2`, `lg:grid-cols-3`, `opacity-60`, `truncate`, `min-w-0`, `tabular-nums`
  - Quét mẫu cấm trên toàn bộ 14 file code/test: **0** `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `window.confirm`, `eval(`, `new Function`
  - Quét ID tĩnh trùng lặp trên toàn bộ `src/components/**/*.tsx`: **0** ID trùng
- **ID prefix mới**: `R2I-*`
- **Phán quyết (Verdict)**: **`REQUEST_CHANGES`** *(0 P0 · 0 P1 · 0 P2 · 3 P3 nhỏ trong phạm vi task — sửa xong & chạy lại `typecheck`/`test`/`build` exit `0` trước khi vào `security-auditor` theo `AGENTS.md` §7)*

### 1. Xác minh 6 bản vá Round 1 (`R1I-01`..`R1I-06`)

| Mã Round 1 | Trạng thái | Bằng chứng xác minh độc lập |
|---|---|---|
| `R1I-01` (`src/core/excel.ts:748,780,818-866,888-890`, `repository.ts:1156,1161`, `supabase-repository.ts:1047,1052`) | **ĐÃ KHẮC PHỤC** | - `strategy: 'update'` thêm thẻ mới rồi gặp dòng trùng trong file: `toInsert.length` giữ `1`, `updatedCount` giữ `0`, `toInsertIndexById` ghi đè tại chỗ (`:848-849`) → không đếm đôi.<br>- `strategy: 'update'` cập nhật thẻ DB có sẵn 2 lần do trùng trong file: `prevUpdated` (`:818-819`) chặn tăng `updatedCount` và bỏ qua check limit ở lần 2 → `updatedCount` giữ `1`.<br>- `strategy: 'skip'` khi DB đã có `20.000` thẻ và file trùng toàn bộ: bỏ qua tại `:813-815` trước check limit → vẫn cho phép (`0` tạo/cập nhật, `skippedCount = 20.000`).<br>- `strategy: 'keep'` biên `20.000` vs `20.001`: pre-flight (`> 20_000`) và nội bộ (`>= 20_000` trước khi thêm) khớp chính xác — `20.000` qua, `20.001` trả `400`.<br>- `toInsertIndexById.set(...)` chỉ ghi khi `strategy === 'update'` (`:888-890`). |
| `R1I-02` (`src/server/supabase-repository.ts:60-127,1056-1061`) | **ĐÃ KHẮC PHỤC** | `buildCommitImportRpcPayload` đo phần khung `{ p_new_deck, p_target_deck_id, p_to_insert: [], p_to_update: [] }` rồi cộng dồn `Buffer.byteLength(JSON.stringify(entry), 'utf8') + (i > 0 ? 1 : 0)` cho từng phần tử `p_to_insert` / `p_to_update`. Kiểm chứng độc lập `12/12` payload biên đều khớp tuyệt đối từng byte (`running === actual === TextEncoder.byteLength`). |
| `R1I-03` (`src/components/ImportWizard.tsx:304-317,608-617,648-666,795-799`) | **ĐÃ KHẮC PHỤC** | Khi `!hasRequiredMapping`, `estimatedSummary` hiển thị `'Vui lòng ánh xạ đủ 2 cột bắt buộc để xem ước tính số thẻ.'` thay vì `0 thẻ`. Cảnh báo `> 20.000` gắn `role="status"` và `text-hard` (`7.09:1` L / `11.41:1` D). Mọi ID trong `aria-describedby` (`import-card-types-error`, `import-card-types-summary`, `import-card-limit-warning`) đều chắc chắn đã mount trong DOM đúng lúc được tham chiếu. |
| `R1I-04` (`src/core/excel.ts:846`) | **ĐÃ KHẮC PHỤC** | Nhánh cập nhật thẻ `staged` trùng trong file truyền `Math.max(now, staged.createdAt)` vào `mergeCardContent`, đảm bảo bất biến `updatedAt >= createdAt` kể cả khi `i > 0` hoặc `typeIdx > 0`. |
| `R1I-05` (`src/components/ImportWizard.tsx:269-272` vs `:777-781`) | **ĐÃ KHẮC PHỤC** | Toast thành công đã khớp đơn vị với banner `lastResult` (`thẻ mới`, `thẻ cập nhật`, `lượt thẻ bỏ qua`). |
| `R1I-06` (`src/core/validation.ts:636-649`, `repository.ts:1086,1145,1162`, `supabase-repository.ts:976,1036,1053`, `tests/validation.test.ts:421-427`, `tests/supabase-helpers.test.ts:382-439`) | **ĐÃ KHẮC PHỤC** | Dùng chung `resolveImportCardTypes` và `formatMaxImportCardsError` (không lộ stack trace, đường dẫn hay SQL; `vi-VN` trả `20.000`). Đã bổ sung unit test biên chính xác, `-1 byte` và vượt khung envelope cho `buildCommitImportRpcPayload`. |

### 2. Bảng độ tương phản WCAG AA trên `ImportWizard.tsx` (`src/app/globals.css`)

| Thành phần | Light Mode | Dark Mode | Ngưỡng | Kết quả |
|---|---|---|---|---|
| Chip đã chọn (`text-accent` trên `bg-accent-soft`) | `10.04:1` | `6.24:1` | `≥ 4.5:1` | PASS |
| Dấu tick (`accent-contrast` trên `bg-accent`) | `11.50:1` | `8.21:1` | `≥ 3.0:1` | PASS |
| Viền chip đã chọn (`border-accent` trên `surface`) | `11.50:1` | `7.30:1` | `≥ 3.0:1` | PASS |
| Focus ring trên chip đã chọn (`outline-ring` trên `bg-accent-soft`) | `10.04:1` | `6.24:1` | `≥ 3.0:1` | PASS |
| Focus ring trên chip chưa chọn (`outline-ring` trên `bg-subtle/30`) | `10.95:1` | `7.05:1` | `≥ 3.0:1` | PASS |
| Chip chưa chọn (`text-ink` trên `bg-subtle/30` / hover `/60`) | `16.10:1` / `15.38:1` | `14.51:1` / `13.84:1` | `≥ 4.5:1` | PASS |
| Viền ô vuông checkbox chưa chọn (`border-muted` trên `surface`) | `6.89:1` | `6.42:1` | `≥ 3.0:1` | PASS |
| Nút nhanh (`text-ink` trên `surface` / hover `subtle`) | `16.91:1` / `14.35:1` | `15.02:1` / `13.13:1` | `≥ 4.5:1` | PASS |
| Lỗi `role="alert"` (`text-again` trên `surface`) / banner (`bg-again-soft`) | `6.47:1` / `5.91:1` | `8.67:1` / `8.30:1` | `≥ 4.5:1` | PASS |
| Ước tính `role="status"` (`text-muted` trên `surface`) | `6.89:1` | `6.42:1` | `≥ 4.5:1` | PASS |
| Cảnh báo `> 20.000` (`text-hard` trên `surface`) | `7.09:1` | `11.41:1` | `≥ 4.5:1` | PASS |
| Badge preview (`valid` / `invalid` / `dup-existing` / `dup-in-file`) | `6.81` / `5.91` / `6.84` / `14.35:1` | `10.27` / `8.30` / `9.59` / `13.13:1` | `≥ 4.5:1` | PASS |
| Banner `lastResult` (`text-ink` / icon `text-good` trên `bg-good-soft/50`) | `16.55:1` / `6.98:1` | `14.05:1` / `10.96:1` | `≥ 4.5:1` / `3.0:1` | PASS |
| Nút submit (`accent-contrast` trên `bg-accent`) | `11.50:1` | `8.21:1` | `≥ 4.5:1` | PASS |

*(Các cặp disabled/viền trang trí miễn trừ được ghi riêng ở mục 4 — `R2I-07`.)*

### 3. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Suggestion trong phạm vi (3)

##### `R2I-01` — `ImportWizard.tsx`: Nhóm 5 checkbox loại thẻ thiếu `role="group"` / `aria-labelledby` (WCAG 1.3.1)
- **Vị trí**: `src/components/ImportWizard.tsx:557` và `:587`.
- **Mô tả**: Khối 5 checkbox trong Card 3 (`3. Loại thẻ cần tạo`) chỉ được bọc bằng thẻ `<div>` thuần (`:587`). Khi người dùng trình đọc màn hình nhảy thẳng tới các checkbox (ví dụ phím `X` trên NVDA/JAWS), họ chỉ nghe `"Thẻ bình thường, checkbox, checked"` mà không nghe tên nhóm `"3. Loại thẻ cần tạo"` gắn với tập lựa chọn này.
- **Cách khắc phục đề xuất**: Gắn `id="import-card-types-heading"` vào `<CardTitle>` (`:557`) và thêm `role="group" aria-labelledby="import-card-types-heading"` vào `<div>` lưới checkbox (`:587`).

##### `R2I-02` — `ImportWizard.tsx`: Class `truncate` trên nhãn chip có thể cắt mất phần `(Anh → Việt)` / `(Việt → Anh)` tại `640px` hoặc khi phóng to chữ
- **Vị trí**: `src/components/ImportWizard.tsx:632`.
- **Mô tả & bằng chứng hình học**: Trên `375px` (`grid-cols-1`: `249px` cho chữ), `768px` (`283px`), `1024px` (`254px`) và `1440px` (`296px`), nhãn `"Trắc nghiệm (Anh → Việt)"` (24 ký tự) hiển thị thoải mái. Tuy nhiên ngay tại breakpoint **`640px`** (`sm:grid-cols-2`, `sm:px-6` trong `LexiconApp.tsx:157`), bề rộng còn lại cho chữ chỉ là `(640 - 48 - 2 - 40 - 8) / 2 - 26 - 26 = 219px`. Khi trình duyệt rơi về font dự phòng rộng hơn hoặc phóng to `125%–200%`, `truncate` sẽ cắt ellipsis đúng phần phân biệt hướng `(Anh → Việt)` / `(Việt → Anh)` mà không có cơ chế xem phần bị cắt.
- **Cách khắc phục đề xuất**: Bỏ `truncate` tại `:632` (đổi thành `className="min-w-0 leading-snug"`; `<label>` cha đã có `items-center` nên tự căn giữa đẹp khi nhãn xuống 2 dòng ở viewport hẹp/zoom lớn).

##### `R2I-03` — `ImportWizard.tsx`: Câu cảnh báo `> 20.000` dùng wording `"nếu thực tế vượt ngưỡng"` cả khi `strategy === 'keep'` (và vẫn cho bấm submit để nhận `400`)
- **Vị trí**: `src/components/ImportWizard.tsx:655-665` (liên kết `:800-805`).
- **Mô tả**: Dưới chiến lược `skip`/`update`, `estimatedMax` là cận trên an toàn nên wording `"nếu thực tế vượt ngưỡng"` là chính xác. Ngược lại, dưới `strategy === 'keep'`, `estimatedMax === validRowTotal * selectedTypeCount` là **số lượng chính xác**, chắc chắn bị cả 2 repository từ chối với lỗi `400` (`repository.ts:1144-1146`, `supabase-repository.ts:1035-1037`). Hiện người dùng vẫn thấy câu mang tính giả định và có thể upload cả tệp `10 MB` chỉ để nhận lỗi `400`.
- **Cách khắc phục đề xuất**: Tách nội dung cảnh báo theo `strategy === 'keep'`, ví dụ:
  ```tsx
  {strategy === 'keep'
    ? `Cảnh báo: Chế độ giữ tất cả sẽ tạo ${estimatedMax.toLocaleString('vi-VN')} thẻ, vượt quá giới hạn ${MAX_IMPORT_GENERATED_CARDS.toLocaleString('vi-VN')} thẻ mỗi lần nhập. Vui lòng tách nhỏ tệp Excel hoặc giảm số loại thẻ.`
    : `Cảnh báo: Ước tính vượt quá giới hạn ${MAX_IMPORT_GENERATED_CARDS.toLocaleString('vi-VN')} thẻ mỗi lần nhập. Vui lòng tách nhỏ tệp Excel hoặc giảm số loại thẻ nếu thực tế vượt ngưỡng.`}
  ```
  (Tùy chọn thêm `|| (strategy === 'keep' && exceedsImportCardLimit)` vào `disabled` tại `:800-805` để tránh gửi request chắc chắn thất bại; giữ mở cho `skip`/`update` vì `estimatedMax` có thể cao hơn thực tế.)

### 4. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Lý do không sửa / hoãn | Nguồn quyết định |
|---|---|---|
| `R2I-04` (`src/core/excel.ts:821,856`, `src/server/supabase-repository.ts:97,105,115` — tham số tùy chọn `maxGeneratedCards`/`maxBytes` không kiểm `Number.isFinite` nên giá trị `NaN` lý thuyết sẽ bỏ qua giới hạn) | Hai tham số nội bộ chỉ nhận hằng số dương `MAX_IMPORT_GENERATED_CARDS` (`20_000`) và `MAX_IMPORT_RPC_BYTES` (`16_777_216`). | YAGNI / minimal diff |
| `R2I-05` (`tests/repository.test.ts:914-1025` — `REP-14` kiểm thử rollback `400` qua pre-flight `keep`, chưa có test repo-level cho `skip`/`update` chạm `plan.limitExceeded`; chưa chạy test trực tiếp RPC Supabase trên Postgres sống) | Nhánh dừng sớm `skip`/`update` đã có unit test `XLS-16` (`tests/excel.test.ts:696-740`) và cả hai repo dùng chung cùng nhánh `if (plan.limitExceeded \|\| ...)`; môi trường CLI không có Postgres sống. | Kiểm thử hiện hữu & giới hạn CLI |
| `R2I-06` (`src/core/excel.ts:835` — nhánh `update` thẻ DB có sẵn truyền `now` thay vì `Math.max(now, base.createdAt)`) | Hành vi sẵn có trước task (chỉ xảy ra khi đồng hồ lệch lùi so với `createdAt` cũ trong DB); bug `R1I-04` trên thẻ `staged` đã được sửa sạch. | Ngoài phạm vi hồi quy task |
| `R2I-07` (`ImportWizard.tsx` — chip `disabled` `opacity-60` có độ tương phản `3.30:1` L / `3.21:1` D, nút submit `disabled:opacity-50` `2.94:1` L / `2.96:1` D, viền trang trí `border-line` `1.32:1` L / `1.26:1` D, viền `lastResult` `border-good/35` `1.78:1` L / `2.61:1` D) | Thành phần đang vô hiệu hóa được miễn trừ theo WCAG 2.1 SC 1.4.3; viền checkbox thật (`border-muted`: `6.89:1` L / `6.42:1` D), viền chip đã chọn (`11.50:1` / `7.30:1`), focus ring (`10.04–10.95:1` / `6.24–7.05:1`) và mọi chữ kích hoạt (`5.91–16.91:1`) đều vượt chuẩn. | WCAG 2.1 SC 1.4.3 & nhất quán `R2Q-08` / `R2O-07` / `R2P-07` |
| `R2I-08` (`ImportWizard.tsx:563-582` — focus rơi về `<body>` khi nhấn `"Chọn tất cả"`/`"Chỉ thẻ thường"` vì nút lập tức chuyển `disabled`; `:323` `<h1>` nhảy sang `<h3>` của `CardTitle`) | Hành vi chuẩn của thuộc tính `disabled` trên HTML và cấp tiêu đề sẵn có của component dùng chung `src/components/ui/card.tsx:27`. | Pattern UI hiện hữu & YAGNI |
| `R2I-09` (`ImportWizard.tsx` — `requestPreview` thiếu `AbortController`, `RadioGroup`/`Select` chưa `disabled={committing}`, `lastResult` không tự xóa khi đổi `strategy`/`cardTypes`; `npm run build` không chạy lại trong phiên chỉ đọc này) | Kế thừa từ `R1I-10` & `R1I-13`; đã đối chiếu trực tiếp bundle CSS mới nhất `.next/static/chunks/2-8ftmgepkexl.css` (`1:18:32 AM`). `coder` bắt buộc chạy lại đủ `typecheck`/`test`/`build` exit `0` sau khi sửa `R2I-01`..`R2I-03`. | `AGENTS.md` §7 & phạm vi diff |
| `R2I-10` (`src/core/excel.ts:808`, `src/server/supabase-repository.ts:103,113` — toán tử `!` trên `selectedTypes[typeIdx]!`, `toInsert[i]!`, `toUpdate[i]!`) | Truy cập chỉ mục an toàn bên trong vòng lặp chặn chặt `< length`, đồng nhất mẫu sẵn có (`src/core/validation.ts:96`). | Style hiện hữu & an toàn kiểu thực tế |
| `R2I-11` (Các mục `R1I-07`, `R1I-08`, `R1I-09`, `R1I-11`, `R1I-12` từ vòng 1 và kiểm thử thủ công trình duyệt thực `375px–1440px` / screen reader) | Giữ nguyên quyết định thiết kế trong `docs/PLAN.md` §1, §2.2–§2.3, §3; dự án không cài jsdom/Playwright theo `AGENTS.md` §1. | `docs/PLAN.md`, `AGENTS.md` §1 & giới hạn CLI |
| `R2I-12` (`ImportWizard.tsx:662` định dạng `MAX_IMPORT_GENERATED_CARDS.toLocaleString('vi-VN')` trực tiếp; `commit/route.ts:78` gọi `validateImportCardTypes` thay vì `resolveImportCardTypes`) | Chủ đích: `ImportWizard.tsx` cần câu cảnh báo riêng (khác lỗi `400` API), còn `commit/route.ts` kiểm tra dữ liệu `unknown` sau `parseJsonSafe`. | Hợp đồng kiểu & ngữ nghĩa copy |

---

**Phán quyết cuối cùng (Round 2 — `R2I-*`):** `REQUEST_CHANGES`
