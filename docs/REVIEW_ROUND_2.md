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
