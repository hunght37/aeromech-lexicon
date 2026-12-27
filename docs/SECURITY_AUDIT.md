# Security Audit Report — AeroMech Lexicon

- **Target**: AeroMech Lexicon (Fullstack Next.js `16.5.3` App Router + React `19.3.1` + `node:sqlite` + KaTeX `0.19.1` + SheetJS `xlsx@0.20.3`)
- **Audit Scope**: All 64 files under `src/`, `scripts/generate-sample-xlsx.mjs`, `public/`, `next.config.ts`, `package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, and read-only checks on `.next/static` and `data/`
- **Execution Mode**: Read-only security audit (`npm audit`, `npm audit --omit=dev`, lockfile verification, static pattern scans, in-memory Node PoCs for KaTeX, SheetJS, formula injection, filename sanitization, and recursion depth; no build executed and `data/lexicon.db` untouched)
- **Overall Security Verdict**: **`APPROVE_WITH_NOTES`**

> Zero **Critical** or **High** vulnerabilities exist in the production application code or production dependencies (`npm audit --omit=dev` reports **0 vulnerabilities** across 74 production packages). Three **Medium** defense-in-depth / DoS hardening items (`S-01`, `S-02`, `S-03`) are recommended prior to any public/shared deployment; `S-01` and `S-02` are small, surgical fixes worth addressing during the hardening pass.

---

## 1. Findings Summary

| ID | Severity | Area | File / Line | Summary |
|----|----------|------|-------------|---------|
| `S-01` | **Medium** | Excel / DoS | `src/core/excel.ts:115-175` | No ZIP uncompressed-size pre-check, no sheet-count cap, no `sheetRows` cap, and `sheet_to_json(..., { defval: '' })` runs before checking `!ref` row/col bounds (plus CSV `cellFormula: false` still populates `.f` metadata though unread). |
| `S-02` | **Medium** | JSON / Availability | `src/core/validation.ts:60-78` & API routes | Recursive `hasDangerousObjectKey()` throws uncaught `RangeError: Maximum call stack size exceeded` on deeply nested JSON (`~36 KB`, depth `6,000`) *after* `parseJsonSafe()` succeeds and *outside* route `try/catch` blocks. |
| `S-03` | **Medium** | CSP / Headers | `next.config.ts:5-19` | Production `Content-Security-Policy` retains `'unsafe-inline'` in `script-src` (default Next.js App Router hydration trade-off); missing `COOP` / `CORP` headers. |
| `S-04` | **Low** | Dependencies (dev) | `package.json:45`, `package-lock.json` | `npm audit` flags `vitest@3.2.7`, `tinypool@1.1.1`, and `@vitest/mocker@3.2.7` (`dev: true` only; 0 production impact). |
| `S-05` | **Low** | KaTeX / Client DoS | `src/components/MathText.tsx:25-33`, `src/core/math.ts:6` | Valid `446`-char `\def` + `\begin{matrix}` payload expands **1,105×** into `492,830` bytes of HTML inside `MAX_MATH_EXPR_LENGTH = 500` with `maxExpand: 1000`. |
| `S-06` | **Low** | Prototype Guard | `src/core/excel.ts:146-148` | `workbook.Sheets[sheetName]` lookup omits `Object.prototype.hasOwnProperty.call(...)` and `FORBIDDEN_KEYS` check. |
| `S-07` | **Low** | Cookie Hardening | `src/app/api/settings/route.ts:33-38` | `lexicon_theme` cookie sets `httpOnly: false` (never read by client JS) and omits HTTPS-conditional `secure`. |
| `S-08` | **Low** | Export / Formula Inj. | `src/core/excel.ts:48-58` | `sanitizeSpreadsheetCell` blocks standard triggers (`= + - @ \t \r \n`, leading space, `\uFEFF`, `\u000B`), but skips `\u200B`, `\u0000`, and fullwidth Unicode (`＝ ＋ － ＠ −`). |
| `S-09` | **Low** | CSRF / Proxy | `src/server/http.ts:11-44` | `assertSameOrigin` allows requests lacking both `Origin` and `Sec-Fetch-Site` (CLI-friendly) and lacks `Sec-Fetch-Site: same-site` check when `Origin` is absent; proxy `Host` rewriting can cause false `403`. |
| `S-10` | **Info** | Polish & Privacy | Multiple (see details) | 120-char deck export drops `.xlsx` suffix; no explicit record-count caps inside 20 MB backup; external Google Fonts `<link>` privacy note; unbounded `sheetNameRaw` length; 3× multipart buffer copy. |

**Counts by Severity (Effective Application Risk)**: Critical: **0** · High: **0** · Medium: **3** · Low: **6** · Info: **1**

*(Note: raw `npm audit` reports 2 `critical` and 1 `moderate` advisories — all strictly confined to `dev: true` test tooling `vitest`/`tinypool`/`@vitest/mocker`, tracked accurately in Section 3 and `S-04`.)*

---

## 2. Detailed Findings & Remediation

### `S-01` [Medium] — `.xlsx` Import Decompression-Bomb, Sparse-Range & Multi-Sheet DoS
- **Location**: `src/core/excel.ts:115-175`
- **Evidence / Attack Vector**:
  1. `MAX_FILE_SIZE_BYTES = 10 MB` caps only the *compressed* upload size; there is no `.xlsx` ZIP Central Directory check for total uncompressed size or compression ratio before calling `XLSX.read(bytes, ...)`.
  2. `workbook.SheetNames.length` is uncapped (an attacker can bundle hundreds of sheets, each up to `10,000 × 100` cells).
  3. `XLSX.read(bytes, ...)` does not pass `sheetRows: MAX_ROWS_PER_SHEET + 1`.
  4. `XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false, raw: false })` runs *before* checking `ws['!ref']` bounds (`rawMatrix.length > MAX_ROWS_PER_SHEET` at line `157` and `maxCols > MAX_COLUMNS_PER_SHEET` at line `170` only execute after full materialization).
  5. **Empirical PoC (Node `v22.23.5`, `xlsx@0.20.3`)**:
     - Tiny `15,905`-byte sparse `.xlsx` (`!ref: A1:A50000`): took `11 ms` to scan 50,000 rows without `sheetRows`, vs `1 ms` truncated to `A1` when `sheetRows: 10001` is set.
     - Sparse wide `.xlsx` (`!ref: A1:XFD1`): `sheet_to_json` materialized all `16,384` columns (`8 ms` for 1 row) before the column-limit check ran; a multi-row `A1:XFD10000` sheet with `defval: ''` can stall the event loop / OOM Node.
  6. **Additional Observation on CSV `cellFormula: false`**: Empirically verified on `xlsx@0.20.3` that `XLSX.read("=1+1,hello", { type: 'string', cellFormula: false, cellHTML: false, cellStyles: false, raw: false })` still attaches `f: '1+1'` metadata on cell `A1` (`{ w: '=1+1', t: 's', f: '1+1', v: '=1+1' }`). Because `sheet_to_json(..., { raw: false })` reads the literal string `'=1+1'` and never evaluates formulas, this does **not** cause formula execution — recorded for accuracy.
- **Impact**: A crafted small `.xlsx` upload can spike memory or block the single-threaded Node.js event loop (Denial of Service).
- **Recommended Fix**:
  1. Before `XLSX.read`, verify total uncompressed size from `.xlsx` ZIP Central Directory headers (reject e.g. `> 100 MB` uncompressed or `> 1,000` ZIP entries).
  2. Cap `workbook.SheetNames.length` (e.g., `<= 50` sheets).
  3. Pass `sheetRows: MAX_ROWS_PER_SHEET + 1` to `XLSX.read`.
  4. Inspect `ws['!ref']` with `XLSX.utils.decode_range(ref)` and reject sheets whose declared row count `> MAX_ROWS_PER_SHEET` or column count `> MAX_COLUMNS_PER_SHEET` **before** calling `sheet_to_json`.

### `S-02` [Medium] — Uncaught `RangeError` (Stack Overflow) via Deeply Nested JSON in `hasDangerousObjectKey`
- **Location**: `src/core/validation.ts:60-78`
- **Unprotected Route Callers** (outside `try/catch`):
  - `src/app/api/decks/route.ts:26` (`validateDeckCreate`)
  - `src/app/api/decks/[id]/route.ts:24` (`validateDeckUpdate`)
  - `src/app/api/cards/route.ts:62` (`validateCardCreate`)
  - `src/app/api/cards/[id]/route.ts:24` (`validateCardUpdate`)
  - `src/app/api/study/review/route.ts:17` (`validateReviewRequest`)
  - `src/app/api/study/undo/route.ts:17` (`validateUndoRequest`)
  - `src/app/api/settings/route.ts:26` (`validateSettingsPatch`)
  - `src/app/api/backup/restore/route.ts:17` (`validateAppState`)
- **Evidence / Empirical PoC**:
  - Payload: `'{"a":'.repeat(6000) + '1' + '}'.repeat(6000)` (`36,001` bytes — well below `MAX_JSON_BODY_BYTES = 65,536`).
  - Executed directly in Node `v22.23.5`:
    - `depth 3000 (18,001 bytes)` → `JSON.parse` OK, `hasDangerousObjectKey` returns `false`.
    - `depth 6000 (36,001 bytes)` → `JSON.parse` OK, `hasDangerousObjectKey` **throws uncaught `RangeError: Maximum call stack size exceeded`**.
    - `depth 10000 (60,001 bytes)` → `JSON.parse` OK, `hasDangerousObjectKey` **throws uncaught `RangeError: Maximum call stack size exceeded`**.
- **Impact**: Any mutating endpoint rejects valid HTTP requests only *after* throwing an unhandled exception (HTTP `500` via Next.js fallback instead of clean `400`).
- **Recommended Fix**: Rewrite `hasDangerousObjectKey()` iteratively using an explicit stack array with a strict nesting cap (e.g., `MAX_OBJECT_DEPTH = 32`, returning `true` to trigger a clean `400`), and optionally keep validation inside route `try/catch` blocks.

### `S-03` [Medium] — Production CSP Keeps `'unsafe-inline'` in `script-src`
- **Location**: `next.config.ts:5-19`
- **Current Header (Production)**:
  ```text
  default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  ```
- **Assessment**: Next.js 16 App Router emits inline RSC/hydration scripts (`self.__next_f.push(...)`) unless configured with per-request nonces via `proxy.ts`. Because `src/` has zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `renderToString`, and KaTeX uses `trust: false`, there is **no active XSS vector** today. However, `'unsafe-inline'` removes the browser's CSP backstop if a future DOM injection bug occurs. `style-src 'unsafe-inline'` is also required by Framer Motion, Radix UI inline styles, and KaTeX metric styles (`style="height:..."`).
- **Recommended Fix**: For defense-in-depth (especially before public hosting), add a Next.js 16 `src/proxy.ts` generating a per-request CSPRNG nonce (`x-nonce`) and switch `script-src` to `'self' 'nonce-<n>' 'strict-dynamic'` (`src/app/page.tsx` already uses `dynamic = 'force-dynamic'`). Also consider adding `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin`.

### `S-04` [Low] — Dev-Only Advisories in `vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`
- **Location**: `package.json:45`, `package-lock.json`
- **Real-World Exposure**: **Low / Minimal** — all three packages are `dev: true` only and excluded from production (`npm audit --omit=dev`: **0 vulnerabilities**). `npm test` executes `vitest run` CLI against local trusted test files (no exposed Vitest dev/browser mock server). Full exact advisory breakdown is in Section 3.
- **Recommended Fix**: Upgrade `vitest` to a patched major release (`>=4.1.12` / `5.1.2` as reported by `npm audit`) in a dedicated tooling update and re-run `npm test`.

### `S-05` [Low] — KaTeX Macro / Matrix Expansion Amplification Within 500-Char Limit
- **Location**: `src/components/MathText.tsx:25-33`, `src/core/math.ts:6`
- **Empirical Verification (`katex@0.19.1`)**:
  - `trust: false` **completely blocks** XSS macros (`\href{javascript:alert(1)}{click}`, `\url{...}`, `\htmlClass`, `\htmlStyle`, `\htmlData`, `\htmlId`, `\includegraphics`) — verified exact HTML output of `\href`: `<span class="mord" style="color:#cc0000;">\href</span>` with zero `<a>`/`<img>`/`href=`/`src=` attributes.
  - `maxSize: 10` clamps `\rule{9999em}{9999em}` to `style="height:10em;"`.
  - `maxExpand: 1000` halts recursive `\def\a{\a\a}\a` and exponential chains in `1–2 ms`.
  - Shared `macros` object is **not** passed, preventing `\gdef` persistence across renders.
  - **Gap found**: A valid `446`-char payload `\def\a{\begin{matrix}1&2&3\\4&5&6\end{matrix}}` + `\a` × 200 (under `MAX_MATH_EXPR_LENGTH = 500`) expands to **`492,830` bytes of HTML (`1,105.0×` amplification, `31 ms`)** with zero parse error! Repeating 3–4 such expressions in `definitionEn` or `notes` (`2,000` chars max) can create ~2 MB of DOM nodes per card and freeze the tab during card view or live preview in `CardFormModal.tsx`.
- **Recommended Fix**: Reduce `maxExpand` to `100` (or disallow user-defined `\def`/`\gdef`/`\edef`/`\xdef` tokens since no engineering formula in the app needs them), and consider capping total math tokens rendered per field (e.g., `<= 16`).

### `S-06` [Low] — Unchecked Prototype-Key Lookup on `workbook.Sheets[sheetName]`
- **Location**: `src/core/excel.ts:146-148`
- **Details**: `workbook.Sheets` is a plain object, not `Object.create(null)`. On a non-standard/crafted workbook containing a sheet name such as `toString`, `workbook.Sheets['toString']` resolves to `Function.prototype.toString` (truthy) instead of `undefined`. `ParsedWorkbook.sheets` itself safely uses `new Map<string, string[][]>()`, so `Object.prototype` is not polluted, but skipping forbidden/inherited keys aligns with `AGENTS.md` §5.
- **Recommended Fix**:
  ```ts
  if (FORBIDDEN_KEYS.has(sheetName) || !Object.prototype.hasOwnProperty.call(workbook.Sheets, sheetName)) {
    continue;
  }
  ```

### `S-07` [Low] — `lexicon_theme` Cookie Missing `HttpOnly` and Conditional `Secure`
- **Location**: `src/app/api/settings/route.ts:33-38`
- **Details**: The cookie value is strictly allowlisted (`light | dark | system`), uses `SameSite=Lax`, `Path=/`, `Max-Age=31536000`, and `src/app/layout.tsx:19-20` checks exact equality (`themeCookie === 'dark'`). Zero references to `document.cookie` exist across all 64 files in `src/`.
- **Recommended Fix**: Set `httpOnly: true` unconditionally, and set `secure: request.headers.get('x-forwarded-proto') === 'https' || new URL(request.url).protocol === 'https:'` so plain HTTP `localhost` keeps working while HTTPS deployments automatically protect the cookie.

### `S-08` [Low] — Formula Injection Neutralization Edge Cases (`\u200B`, `\u0000`, Fullwidth Unicode)
- **Location**: `src/core/excel.ts:48-58`
- **Empirical Verification**:
  - **Neutralized (`true`)**: `=1+1`, `+1`, `-1`, `@SUM(A1)`, `\t=1+1`, `\r=1+1`, `\n=1+1`, `  =1+1`, `\uFEFF=1+1`, `\u000B=1+1`.
  - **Not neutralized (`false`)**: `\u200B=1+1` (zero-width space), `\u0000=1+1` (NUL byte), `＝1+1`, `＋1`, `－1`, `＠SUM`, `−1` (fullwidth/Unicode math operators).
- **Impact**: Low — SheetJS exports cells as explicit string type (`t: 's'`), not formulas, so modern Excel does not execute them natively. Edge payloads matter mainly if exported sheets are later converted to CSV and opened in lenient parsers that strip invisible control characters or fold fullwidth characters.
- **Recommended Fix**: Test a normalized copy that strips leading ASCII control chars (`\u0000-\u001f`) and zero-width format chars (`\u200B-\u200F\uFEFF`) and checks fullwidth `[＝＋－＠−]` before deciding whether to prefix `'`.

### `S-09` [Low] — `assertSameOrigin` Hardening Edge Cases
- **Location**: `src/server/http.ts:11-44`
- **Details**:
  - Rejects `Sec-Fetch-Site: cross-site`, malformed/`null` `Origin` (`new URL('null')` throws → `403`), and `Origin` host/port mismatch against `Host` (case-insensitive).
  - Requests lacking *both* `Origin` and `Sec-Fetch-Site` are allowed (deliberate for CLI/`curl`/Vitest API tests).
  - `Sec-Fetch-Site: same-site` without `Origin` is currently permitted (defense-in-depth note: browsers normally send `Origin` on non-GET fetches, but explicitly disallowing `same-site` when `Origin` is absent closes a theoretical edge case on shared domains).
  - Behind a reverse proxy that rewrites `Host`, comparing only against `Host` can produce false `403` errors (availability note — do **not** blindly trust `X-Forwarded-Host` unless a trusted proxy is explicitly configured).
  - All `GET` routes are strictly read-only with no CORS headers (`Access-Control-Allow-Origin` absent).
- **Recommended Fix**: Document single-user localhost trust boundary clearly; add authentication + CSRF tokens before any multi-user internet deployment.

### `S-10` [Info] — Filename Truncation, Backup Record Caps, Fonts Privacy & Minor Polish
1. **Export filename drops `.xlsx` at max deck name length** (`src/server/http.ts:201-225`, `src/app/api/decks/[id]/export/route.ts:25`): `A` × 120 + `.xlsx` truncates to 120 chars (`sanitizeDownloadFilename`) / 100 chars (`toAsciiFilename`), verified `endsWith('.xlsx') === false`. Truncate the *stem* before appending `.xlsx` and collapse `..` runs.
2. **Backup record-count caps** (`src/core/validation.ts:545-815`): `MAX_BACKUP_BYTES = 20 MB` limits payload bytes, but adding explicit caps (e.g., `decks <= 1,000`, `cards <= 50,000`, `reviewLogs <= 200,000`) bounds synchronous event-loop blocking during `restoreFullState`.
3. **External Google Fonts `<link>`** (`src/app/layout.tsx:25-30`): Requests leak learner IP/User-Agent to Google Fonts (mitigated by `Referrer-Policy: strict-origin-when-cross-origin` and offline fallback font stack). Self-hosting `.woff2` fonts eliminates third-party requests completely.
4. **Unbounded `sheetNameRaw` length** (`src/app/api/import/commit/route.ts:25`): Safely matched via `Map.get()`, bounded indirectly by `MULTIPART_OVERHEAD_BYTES = 256 KB`; adding a `<= 200`-char cap is cleaner.
5. **Multipart 3× memory copy** (`src/server/http.ts:165-178`): `rawRes.bytes` → `Buffer.from(rawRes.bytes)` → `fileEntry.arrayBuffer()` peaks at ~30 MB per concurrent 10 MB upload (acceptable for local single-user use).

---

## 3. Dependency Audit Summary (`npm audit` & Lockfile Verification)

### Critical Supply-Chain Verification (`package-lock.json`)
| Package | Version | Resolved Source | Integrity Present | Dev Only |
|---------|---------|-----------------|-------------------|----------|
| `xlsx` | **`0.20.3`** | **`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`** | Yes (`sha512-...`) | No |
| `katex` | `0.19.1` | `https://registry.npmjs.org/katex/-/katex-0.19.1.tgz` | Yes | No |
| `next` | `16.5.3` | `https://registry.npmjs.org/next/-/next-16.5.3.tgz` | Yes | No |
| `react` / `react-dom` | `19.3.1` | `https://registry.npmjs.org/...` | Yes | No |
| `framer-motion` | `15.0.3` | `https://registry.npmjs.org/framer-motion/-/framer-motion-15.0.3.tgz` | Yes | No |
| `vitest` | `3.2.7` | `https://registry.npmjs.org/vitest/-/vitest-3.2.7.tgz` | Yes | Yes |
| `tinypool` | `1.1.1` | `https://registry.npmjs.org/tinypool/-/tinypool-1.1.1.tgz` | Yes | Yes |
| `@vitest/mocker` | `3.2.7` | `https://registry.npmjs.org/@vitest/mocker/-/mocker-3.2.7.tgz` | Yes | Yes |
| `vite` | `7.3.8` | `https://registry.npmjs.org/vite/-/vite-7.3.8.tgz` | Yes | Yes |
| `esbuild` | `0.28.2` | `https://registry.npmjs.org/esbuild/-/esbuild-0.28.2.tgz` | Yes | Yes |

- **SheetJS `xlsx@0.18.5` NOT used**: Confirmed installed from official SheetJS CDN tarball `0.20.3` (zero npm SheetJS prototype-pollution/ReDoS advisories).

### `npm audit --omit=dev` (Production)
- **Exit code**: `0`
- **Dependencies scanned**: `74` prod (`149` dev, `131` optional, `271` total)
- **Vulnerabilities**: **0** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`)

### `npm audit` (All Dependencies incl. devDependencies)
- **Exit code**: `1`
- **Vulnerabilities**: **3 affected packages** (`critical: 2`, `high: 0`, `moderate: 1`, `low: 0`, `info: 0`) — all **`dev: true` only**, fix available via `vitest@5.1.2` (`isSemVerMajor: true`):

| Package | Severity | Direct | Advisory ID | CWE | CVSS | Affected Range | Title |
|---------|----------|--------|-------------|-----|------|----------------|-------|
| `tinypool` | `critical` | No (`vitest`) | `GHSA-5gmw-xhrv-c9v3` (`1241260`) | CWE-1321 | *not reported (`0`)* | `<=2.1.0` | Tinypool: Prototype Pollution gadget in worker options leads to Remote Code Execution |
| `tinypool` | `critical` | No (`vitest`) | `GHSA-85c8-ppgw-ccpr` (`1241261`) | CWE-94, CWE-1321 | *not reported (`0`)* | `<2.1.2` | Tinypool: Prototype Pollution Gadget to RCE in `run()` options |
| `@vitest/mocker` | `moderate` | No (`vitest`) | `GHSA-82fw-gwwq-j7x9` (`1193684`) | CWE-22 | `5.9` | `>=2.1.0 <4.1.11` | Vitest: Path Traversal / Arbitrary File Read via `@vitest/mocker` Redirect Mock |
| `@vitest/mocker` | `moderate` | No (`vitest`) | `GHSA-qxg6-89mg-rqv8` (`1242767`) | CWE-94, CWE-116, CWE-306 | `4.7` | `>=2.1.0-beta.7 <4.1.12` | Vitest: Code injection via unauthenticated manual mock registration |
| `vitest` | `critical` | Yes | `GHSA-82fw-gwwq-j7x9` (`1193683`) + transitive `tinypool`, `@vitest/mocker` | CWE-22 | `5.9` | `0.0.95 - 4.1.10` | Path Traversal / Arbitrary File Read via `@vitest/mocker` Redirect Mock (aggregated w/ `tinypool`) |

---

## 4. Positive Security Controls Verified

- **Zero SQL Injection**: 100% parameterized prepared statements (`?`) across `src/server/db.ts` and `src/server/repository.ts`; card search runs in JS via NFC `.includes()` (no dynamic SQL `ORDER BY`, `WHERE`, or `LIKE` wildcard injection).
- **Atomic SQLite Hardening**: `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, `PRAGMA journal_mode = WAL` (file mode), and `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` transactions for multi-step mutations. `data/` is gitignored (confirmed via `git check-ignore -v` and empty `git ls-files data/`).
- **Zero Dangerous DOM/Code Sinks**: Static scan across all 64 files in `src/` and all 15 shadcn/ui primitives in `src/components/ui/` confirmed **zero** occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `@ts-ignore`, `@ts-expect-error`, or TypeScript `any`.
- **Safe KaTeX Rendering**: `src/components/MathText.tsx` uses DOM API `katex.render()` with `trust: false`, `throwOnError: false`, `strict: 'ignore'`, `maxSize: 10`, and cleanup (`el.textContent = ''`); XSS macros empirically confirmed neutral.
- **ReDoS-Safe Cloze & Math Tokenizers**: `src/core/cloze.ts` escapes all regex metacharacters (`escapeRegExp`), caps auto-match terms at `120` chars, and uses a flat non-backtracking explicit cloze pattern `/\{\{([^{}]+)\}\}/g`. `src/core/math.ts` uses single-pass linear scanning (`O(n)`).
- **Streaming Body Caps (Anti-Spoofed `Content-Length`)**: `readBodyBytesWithLimit()` in `src/server/http.ts` enforces `64 KB` JSON, `20 MB` backup, and `10 MB + 256 KB` multipart caps directly on the `ReadableStream` reader even when `Content-Length` is missing, non-numeric, or spoofed.
- **Error Redaction & Download Hygiene**: Zero `console.*` calls in `src/`; all catch blocks return sanitized Vietnamese messages without stack traces, SQL errors, or filesystem paths. Export and backup routes emit `Content-Disposition: attachment` (CRLF/quote/semicolon/control-stripped + RFC 5987 `filename*=UTF-8''`), `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store`.
- **Prototype Pollution Defenses**: `parseJsonSafe()` uses a reviver rejecting `__proto__`, `constructor`, and `prototype`; `Map`/`Set` are used for sheet names, normalized terms, duplicate checks, tags, and daily counts; `validateColumnMapping` enforces field allowlist.
- **Build & Sample Asset Hygiene**: `.next/static` contains `0` source maps (`.map` files). `public/` contains only `mau-tu-vung-co-khi-hang-khong.xlsx` (`39,652` bytes, 2 sheets, 15 + 10 = **25 entries**, **0 formulas**, `vba: false`; legacy sample file removed).
- **Core Security Headers**: `poweredByHeader: false`, `serverExternalPackages: ['xlsx', 'node:sqlite']`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **All Mutating Endpoints Protected**: Verified `assertSameOrigin(request)` is invoked on every `POST`, `PATCH`, and `DELETE` route handler (`decks`, `decks/[id]`, `cards`, `cards/[id]`, `cards/[id]/reset`, `study/review`, `study/undo`, `settings`, `import/preview`, `import/commit`, `backup/restore`, `reset-seed`).

---

## Kiểm toán bổ sung — 2026-12-24 (Dọn nhãn CardFormModal)

- **Phạm vi chính**: Diff chưa commit trên `src/components/CardFormModal.tsx` (9 thay đổi chuỗi `<Label>`), đối chiếu `src/core/validation.ts`, `src/components/MathText.tsx`, quét tĩnh sink nguy hiểm trên `src/`, và `npm audit --omit=dev`.
- **Phạm vi rà soát bổ sung (tách riêng)**: Commit tính năng trước đó `d0bf74a` (`feat: add single-card creation with 3 types (basic, reverse, typed)` — gồm `src/core/typed-answer.ts`, `src/core/validation.ts`, `src/components/StudySession.tsx`, `src/components/CardBrowser.tsx`, `src/components/DeckDashboard.tsx`, `src/server/db.ts`, `src/server/repository.ts`, `src/server/supabase-mappers.ts`, `src/server/supabase-repository.ts`, và `supabase/migrations/20261224172000_add_card_type.sql`).
- **Kết luận đợt bổ sung**: **`APPROVE`** (Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **2**). Không có lỗ hổng mới nào phát sinh từ đợt dọn nhãn hay commit `d0bf74a`.

### 1. Diff chưa commit: Dọn nhãn `src/components/CardFormModal.tsx`

- **Severity Counts (diff này)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **1**
- **Kiểm tra an toàn**:
  - 9 thay đổi chỉ sửa văn bản tĩnh trong `<Label>` (`Phiên âm`, `Nghĩa tiếng Việt`, `Định nghĩa tiếng Anh`, `Công thức / Phương trình`, `Câu ví dụ`, `Cụm từ đi kèm / Thuật ngữ liên quan`, `Đồng nghĩa`, `Trái nghĩa`, `Thẻ phân loại`). Không chạm state, handler, props bảo mật, `maxLength` (`2000` cho trường text, `1000` cho `tagsText`) hay logic submit.
  - **Không làm yếu validation `meaningVi`**: Bỏ dấu `*` trên `<Label htmlFor="card-meaning-vi">` chỉ là thay đổi hiển thị; kiểm tra bắt buộc vẫn giữ nguyên cả ở client (`CardFormModal.tsx:139-142`) lẫn server (`src/core/validation.ts:259-262`).
  - **XSS / DOM / KaTeX**: Quét toàn bộ `src/` xác nhận **0** kết quả cho `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `@ts-ignore`, `@ts-expect-error`. Live preview `<FormulaBlock formula={formula} />` vẫn đi qua `katex.render()` với `trust: false`, `maxSize: 10`, `maxExpand: MAX_KATEX_EXPAND`, và `hasForbiddenLatexMacro` (`src/components/MathText.tsx:26-41`).
  - **Info (`S-11`) — Tính nhất quán chỉ dấu trường bắt buộc**: Nhãn `Nghĩa tiếng Việt` không còn `*` trong khi `Bộ thẻ *`, `Loại thẻ *`, `Thuật ngữ / Cụm từ *` vẫn giữ `*` (mô tả `sr-only` trong `DialogDescription` và thông báo lỗi vẫn giữ rõ yêu cầu). Không phải rủi ro bảo mật.

### 2. Ghi chú rà soát riêng: Commit `d0bf74a` (3 loại thẻ `basic` / `reverse` / `typed`)

- **Severity Counts (`d0bf74a`)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **1**
- **Kiểm soát đã xác minh**:
  - **Allowlist `cardType` đa tầng**: `VALID_CARD_TYPES = new Set(['basic', 'reverse', 'typed'])` được kiểm tra tại `validateCardCreate`, `validateCardUpdate`, `validateAppState` (`src/core/validation.ts:41-45,248-254,321-327,731-740`), `asCardType` (`src/server/repository.ts:75-80`, `src/server/supabase-mappers.ts:65-70`), `RadioGroup` (`CardFormModal.tsx:207-212`), và `CHECK (card_type IN ('basic', 'reverse', 'typed'))` ở cả SQLite (`src/server/db.ts:24,123`) lẫn Postgres (`supabase/migrations/20261224172000_add_card_type.sql:4-5`).
  - **Chống DoS trong `src/core/typed-answer.ts`**: `normalizeTypedAnswer` tuyến tính (`/\s+/g`, không backtracking); bảng DP `Int32Array` bị chặn cứng bởi `MAX_DP_CELLS = 40_000` (~160 KB, ≤ 40.000 bước lặp), kết hợp `maxLength={MAX_CELL_LENGTH}` (`2000`) ở input `StudySession.tsx`.
  - **XSS & API**: `StudySession.tsx:786-812` render `typedResult.submitted`, `typedResult.expected` và `typedResult.diff` hoàn toàn bằng React text node. Phím tắt có chặn IME (`isComposing` / `keyCode === 229`), dialog đang mở và typing target. `POST /api/cards` và `PATCH /api/cards/[id]` vẫn giữ `assertSameOrigin` + `readJsonBody(..., MAX_JSON_BODY_BYTES)` + prepared statements `?`.
  - **Supabase Migration (`20261224172000_add_card_type.sql`)**: Cả 4 hàm RPC (`ensure_seeded_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`) đều dùng `security invoker`, `set search_path = ''`, kiểm tra `auth.uid()` (ném `42501`), ràng buộc `user_id = v_uid`, và `revoke execute ... from public, anon; grant execute ... to authenticated`.
  - **Info (`S-12`) — Tra cứu object bằng union tĩnh**: `DIFF_CLASS[part.status]` / `DIFF_SR_LABEL[part.status]` (`StudySession.tsx`) và `CARD_TYPE_ICONS[opt.value]` (`CardFormModal.tsx:31`) dùng plain object nhưng khóa bị ràng buộc kiểu union tĩnh (`TypedDiffStatus` / `CardType`) xuất phát nội bộ, không nhận khóa từ dữ liệu người dùng.

### 3. Dependency Audit (`package-lock.json` & `npm audit`)

- **`package.json` / `package-lock.json`**: Không thay đổi trong `d0bf74a` hay diff hiện tại (lần sửa gần nhất là commit `5330ecd`).
- **`npm audit --omit=dev --json`**: Exit code `0`, **0 vulnerabilities** trên **89** prod dependencies (`149` dev, `131` optional, `286` total — tăng từ 74 lên 89 gói prod sau `5330ecd`).
- **`npm audit --json` (gồm devDependencies)**: Giữ nguyên **3** gói `dev: true` như mục `S-04` (`vitest` critical direct, `tinypool` critical transitive, `@vitest/mocker` moderate transitive; bản vá major: `vitest@5.1.2`). Không ảnh hưởng runtime production.

### 4. Ghi nhận trạng thái một số mục cũ trong mã nguồn hiện tại

- Quan sát thấy trong bản HEAD hiện tại, một số kiểm soát tương ứng với các mục cũ ở phần trên đã có mặt trong mã nguồn (`hasDangerousObjectKey` đã viết lặp với `MAX_OBJECT_DEPTH = 32` và thêm `MAX_BACKUP_DECKS`/`CARDS`/`LOGS` trong `src/core/validation.ts:55-103`; `hasForbiddenLatexMacro` và `MAX_KATEX_EXPAND` trong `src/components/MathText.tsx:26-40`). Các phần báo cáo gốc phía trên được giữ nguyên để bảo toàn lịch sử kiểm toán.

---

## Kiểm toán bổ sung — 2026-12-24 (Cổng sửa lỗi & ARIA CardFormModal)

- **Ngày thực hiện**: 2026-12-24 (sau khi hoàn tất Vòng 1 sửa `R1E-01`/`R1E-02` và Vòng 2 `APPROVE` với `0` mục cần hành động)
- **Phạm vi**: Diff chưa commit `git diff -- AGENTS.md src/components/CardFormModal.tsx docs/PLAN.md` (cùng xác minh read-only trên các ranh giới bảo mật không thay đổi và `npm audit --omit=dev --json`). Không chỉnh sửa `src/`, `tests/`, `AGENTS.md`, `docs/PLAN.md`, `CHANGELOG.md` hay `changes/`.
- **Kết luận đợt bổ sung**: **`APPROVE`** (Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **0** — không phát sinh lỗ hổng mới hay hồi quy bảo mật).

### 1. Kiểm chứng an toàn `src/components/CardFormModal.tsx`

- **Trạng thái `errorField` & ARIA**:
  - `CardFormErrorField = 'deck' | 'term' | 'meaningVi'` (`:38, :77`) là union tĩnh nội bộ trong React state — không nhận dữ liệu từ URL/storage/API, không dùng để tra cứu object động, không chèn vào HTML/CSS/SQL/RegExp.
  - `aria-required="true"` được gắn tĩnh trên `#card-deck` (`:210`), `#card-term` (`:280`), `#card-meaning-vi` (`:324`); **0** thuộc tính HTML5 `required` trần (3 kết quả regex `\brequired\s*=` đều là `aria-required="true"`).
  - `aria-invalid` chỉ trả về `true` hoặc `undefined` (0 `aria-invalid="false"`).
  - `aria-describedby` chỉ trỏ tới ID tĩnh `'card-form-error'` khi đồng thời `error` có nội dung và `errorField` khớp đúng ô đó (0 ID động, 0 ID treo), và tới ID tĩnh `'card-suspended-desc'` trên `<Switch id="card-suspended">`.
  - Thông báo lỗi `<p id="card-form-error" role="alert">{error}</p>` (`:447`), `<label htmlFor="card-suspended">` (`:428`), và `<DialogDescription className="sr-only">` (`:189–191`) đều render bằng React text node an toàn (tự escape, kể cả khi `err.message` chứa ký tự HTML đặc biệt).
  - `SelectTrigger` (`src/components/ui/select.tsx:21`) và `Switch` (`src/components/ui/switch.tsx:16`) chỉ chuyển tiếp `...props` xuống primitive Radix (`button` `role="combobox"` / `role="switch"`), không tạo input ẩn trùng `id` hay thực thi script.
- **Không có bypass validation phía client**:
  - `handleSubmit` (`:131–150`) giữ nguyên cả 3 kiểm tra bắt buộc (`!deckId`, `!cleanTerm`, `!cleanMeaning`).
  - Xóa lỗi chỉ kích hoạt khi sửa đúng trường đang lỗi (`if (errorField === 'deck' | 'term' | 'meaningVi')`); lỗi API trong `catch` đặt `errorField = null` để không gắn sai `aria-invalid`.
  - Toàn bộ giới hạn `maxLength={2000}` (và `1000` cho `tagsText`) giữ nguyên.
- **Quét tĩnh XSS / DOM / unsafe sinks trên `CardFormModal.tsx`**: **0** kết quả cho `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `new RegExp`, `Object.assign`, `__proto__`, `constructor`, `prototype`, `@ts-ignore`, `@ts-expect-error`, `: any`, `as any`, `as unknown as`, `console.`.

### 2. Ranh giới bảo mật không thay đổi, `AGENTS.md`, Secrets & Dependencies

- **Tệp bảo mật trọng yếu nguyên vẹn (`git diff --name-only` = `0` thay đổi)**:
  - `src/core/validation.ts` (`validateCardCreate`, `validateCardUpdate` vẫn gọi `isPlainObject`, `hasDangerousObjectKey`, allowlist `VALID_CARD_TYPES`, `cleanText(..., MAX_CELL_LENGTH)`, bắt buộc `deckId`/`term`/`meaningVi`).
  - `src/app/api/cards/route.ts` (`POST` giữ `assertSameOrigin`, `readJsonBody(..., MAX_JSON_BODY_BYTES)`, `validateCardCreate`).
  - `src/app/api/cards/[id]/route.ts` (`PATCH`/`DELETE` giữ `assertSameOrigin`, `validateId`, `readJsonBody(..., MAX_JSON_BODY_BYTES)`, `validateCardUpdate`).
  - `src/components/MathText.tsx` & `src/core/math.ts` (`FormulaBlock` vẫn chạy `katex.render` với `trust: false`, `throwOnError: false`, `errorColor: 'var(--rating-again)'`, `maxSize: 10`, `maxExpand: MAX_KATEX_EXPAND`, và `hasForbiddenLatexMacro`).
  - `src/server/*`, `next.config.ts`, `package.json`, `package-lock.json` đều không đổi.
- **`AGENTS.md` (so khớp byte-for-byte với `HEAD`)**:
  - §5 (*Quy tắc Lưu trữ & Bảo mật*): **nguyên vẹn (`True`)**.
  - §1–§6: **nguyên vẹn (`True`)**.
  - `<!-- BEGIN:nextjs-agent-rules -->` và `<!-- BEGIN:nextjs-agent-upgrade -->`: **nguyên vẹn (`True`)**.
  - Thay đổi tại dòng `10`, §7, §8, §9 chỉ siết chặt cổng sửa lỗi tuần tự (phải sửa xong các lỗ hổng `Critical`/`High` và `Medium` cần hành động + kiểm chứng exit `0` trước khi viết changelog) — củng cố quản trị bảo mật.
- **Secrets & `git status --short`**:
  - Chỉ 5 file tracked đã sửa: `AGENTS.md`, `docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `src/components/CardFormModal.tsx` (0 file untracked).
  - Quét mẫu secret trên toàn bộ diff (`AKIA`, `AIza`, `sk-`, JWT `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`): **0** kết quả.
- **Dependency Audit (`npm audit --omit=dev --json`)**:
  - `package.json` và `package-lock.json` **không đổi**.
  - Exit code `0`: **0 vulnerabilities** trên **89** production dependencies (`149` dev, `131` optional, `286` total). Các cảnh báo dev-only ở `S-04` (`vitest`/`tinypool`/`@vitest/mocker`) không đổi và không ảnh hưởng runtime production.

### 3. Mục chủ đích giữ nguyên / hoãn (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, `docs/REVIEW_ROUND_2.md` §A3) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major nằm ngoài phạm vi đợt này (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng thành dịch vụ đa người dùng trên Internet. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, `docs/REVIEW_ROUND_2.md` §A3) |
| `S-11` / `R1D-01` | Info / P2 | Không khôi phục dấu `*` sau nhãn `Nghĩa tiếng Việt`; đã bù trừ đầy đủ trợ năng (`aria-required`, `aria-invalid`, `aria-describedby`, `role="alert"`, `DialogDescription`) và giữ nguyên validation client/server. | Yêu cầu trực tiếp của người dùng (*"bỏ cái \* phía sau này đi thừa thải"*) |
| `S-12` | Info | `CARD_TYPE_ICONS[opt.value]` (`CardFormModal.tsx:31`) tra cứu object bằng union tĩnh `CardType` nội bộ, không nhận khóa từ dữ liệu người dùng. | `docs/SECURITY_AUDIT.md` (ghi nhận an toàn, không cần sửa) |
| `R1D-02` / `R2D-02(a)` | P3 | Không thêm lại gợi ý trong ngoặc `(...)` / `$...$` / `{{...}}` trên `<Label>` để giữ form gọn thoáng; không ảnh hưởng bảo mật. | Yêu cầu trực tiếp của người dùng (*"xóa hết mấy cái trong ngoặc ()"*) |
| `R1D-03` | P3 | Giữ nguyên `CARD_FIELD_META` trong `src/core/types.ts` để bảo toàn header xuất/nhập Excel, `ImportWizard` và 2 file `.xlsx` mẫu. | Quyết định kiến trúc tại `docs/PLAN.md` |
| `R2D-03(2)` | P3 | Placeholder `card-pos` bị cắt nhẹ bên trong ô `<input>` ở `375px`; không tràn trang, không có rủi ro bảo mật. | Ngoài phạm vi đợt ARIA không đổi giao diện (`docs/PLAN.md` §4) |
| `R1E-03` | P3 | `useEffect` fallback `decks` (`CardFormModal.tsx:125–128`) không xóa `errorField === 'deck'`; không kích hoạt được qua UI (`disabled={decks.length === 0}`), không ảnh hưởng bảo mật. | YAGNI / ngoài phạm vi (`docs/REVIEW_ROUND_1.md` §3, `docs/REVIEW_ROUND_2.md` §4) |
| `R1E-04` | P3 | Giữ nguyên node `role="alert"` khi bấm Submit lặp lại cùng lỗi / không tự `.focus()` ô lỗi / không gắn `aria-required` lên `Loại thẻ *` (`cardType` luôn mặc định `'basic'`). | YAGNI / phạm vi `docs/PLAN.md` §3 & §5 |
| `R2E-01` | P3 | Tương phản track/viền `<Switch>` khi tắt trong `src/components/ui/switch.tsx:13` dưới 3:1 (lỗi có sẵn từ `HEAD`, không thuộc phạm vi bảo mật); tách đợt chỉnh primitive riêng. | Ngoài phạm vi (`docs/PLAN.md` §1 cấm sửa `src/components/ui/*`) |
| `R2E-02` | P3 | Thứ tự liệt kê tên tệp báo cáo tại `AGENTS.md:189` là vấn đề thẩm mỹ có sẵn; §7, §8 và §9 dòng `190` đều chốt đúng thứ tự cổng tuần tự. | Ngoài phạm vi (`docs/REVIEW_ROUND_2.md` §4) |

---

## Kiểm toán bổ sung — 2026-12-25 (Nâng cấp màu sắc Heatmap chuỗi học)

- **Ngày thực hiện**: 2026-12-25 (sau khi Vòng 1 `APPROVE` với `0` mục cần hành động và Vòng 2 `APPROVE` với `0` mục cần hành động).
- **Phạm vi**: Diff chưa commit `git diff -- src/app/globals.css src/components/ReviewHeatmap.tsx docs/PLAN.md` (chỉ đọc; đối chiếu luồng dữ liệu `src/core/stats.ts`, `src/core/types.ts`, `src/components/DeckDashboard.tsx`, `src/server/repository.ts`, `src/server/supabase-repository.ts`, `next.config.ts`, `.next/static`, và `npm audit --omit=dev --json`). Không chỉnh sửa `src/`, `tests/`, `AGENTS.md`, `docs/PLAN.md`, `CHANGELOG.md` hay `changes/`.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt này)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **0** *(không phát sinh lỗ hổng mới hay hồi quy bảo mật)*.

### 1. Kiểm chứng an toàn thay đổi (`globals.css` & `ReviewHeatmap.tsx`)

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **CSS Injection / URL / `@import`** (`src/app/globals.css:31–33, 83–90, 117–124`) | **PASS** | Chỉ thêm 3 alias `--color-heat-0-border` / `--color-heat-future-border` / `--color-heat-today-ring` và cập nhật/thêm mã màu hex 6 ký tự tĩnh trong `:root` và `.dark`. Quét tĩnh ghi nhận **0** `url(...)`, **0** `expression(...)`, **0** `behavior:`, **0** `javascript:`, **0** `data:`, **0** `@import` mới; không đổi selector nền hay khối `prefers-reduced-motion`. |
| **XSS / SVG Injection / DOM Sink** (`src/components/ReviewHeatmap.tsx:1–153`) | **PASS** | Quét tĩnh xác nhận **0** `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `<script`, `<foreignObject`, `href=`, `src=`, `window.open`, `window.confirm`, `localStorage`, `sessionStorage`, `document.cookie`, `new RegExp`, `Object.assign`, `__proto__`, `constructor`, `prototype`, `any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `console.`. Toàn bộ phần tử SVG chỉ gồm `<text>`, `<g>`, `<rect>`, `<title>`. |
| **An toàn tra cứu `HEAT_FILLS` / `HEAT_LEGEND_CLASSES` & `formatDateVi`** (`ReviewHeatmap.tsx:11–33, 66–71, 110–146`) | **PASS** | `HEAT_FILLS` và `HEAT_LEGEND_CLASSES` là hằng tĩnh kiểu `Record<0 \| 1 \| 2 \| 3 \| 4, string>` chỉ chứa chuỗi `'var(--heat-*)'` / class Tailwind tĩnh, không bao giờ bị ghi động (`obj[key] = ...`). `HEAT_LEGEND_CLASSES[lvl]` chỉ duyệt tuple hằng `([0, 1, 2, 3, 4] as const)`. `day.level` bắt buộc là `0 \| 1 \| 2 \| 3 \| 4` sinh tất định từ `getHeatLevel(count)` trong `buildHeatmapSeries` (`src/core/stats.ts:138–190`, gọi từ `src/server/repository.ts:397` và `src/server/supabase-repository.ts:270`), dùng `Map<string, number>()` và `getLocalDateKey` nên dữ liệu `log.dayKey` không tin cậy không thể gây Prototype Pollution hay chèn chuỗi vào SVG. `formatDateVi` chỉ dùng `.split('-')` (không regex / không ReDoS) và đưa kết quả vào `<title>{label}</title>` dạng React text node tự escape. |
| **Tương thích CSP** (`next.config.ts:5–19`, `ReviewHeatmap.tsx:66–71`) | **PASS** | **0** thẻ `<script>` inline, **0** event handler inline, **0** thuộc tính `style=` inline được thêm mới. Đợt sửa thậm chí **loại bỏ** `style={{ backgroundColor: HEAT_FILLS[lvl] }}` duy nhất trước đây trong `ReviewHeatmap.tsx`, thay bằng class Tailwind tĩnh — cải thiện độ sẵn sàng nếu siết chặt `style-src` trong tương lai. Thuộc tính trình bày SVG (`fill`, `stroke`) không chịu hạn chế của `style-src`. |
| **Secrets, Dependency & Ranh giới bảo mật không đổi** | **PASS** | `git status --short` chỉ có 5 tệp tracked thay đổi (`docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `src/app/globals.css`, `src/components/ReviewHeatmap.tsx`; 0 tệp untracked). `package.json`, `package-lock.json`, `next.config.ts`, `src/server/*`, `src/core/*`, `src/app/api/*`, `src/components/ui/*`, `tests/*` **không đổi**. Quét mẫu secret (`AKIA`, `AIza`, `sk-`, `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`, `secret`) trên diff: **0** kết quả. `.next/static`: **0** tệp source map `.map`. |
| **Dependency Audit** (`npm audit --omit=dev --json`) | **PASS** | Exit code `0`: **0 vulnerabilities** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`) trên **89** production dependencies (`149` dev, `131` optional, `286` total). `package.json` và `package-lock.json` không thay đổi nên cảnh báo dev-only ở `S-04` không đổi. |

### 2. Mục chủ đích giữ nguyên / hoãn (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi đợt màu sắc heatmap) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major nằm ngoài phạm vi đợt này (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng thành dịch vụ đa người dùng trên Internet. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi đợt màu sắc heatmap) |
| `R1F-01` | P3 | `padTop = 3` lệch `1px` so với `padBottom`/`padRight = 4` (`ReviewHeatmap.tsx:45`); không cắt biên, không ảnh hưởng bảo mật. | Phạm vi đã chốt tại `docs/PLAN.md` §4 / YAGNI |
| `R1F-02` | P3 | Vòng `isToday` dùng `rx={4}` thay vì `4.5` (`ReviewHeatmap.tsx:137–138`); thuần thẩm mỹ, không ảnh hưởng bảo mật. | Phạm vi đã chốt tại `docs/PLAN.md` §4 / YAGNI |
| `R1F-03` | P3 | Light Mode `heat-0` vs `heat-1` (`CR = 1.18:1`) bù bằng viền `heat-0-border`; Dark Mode đạt `1.95:1` / `ΔE76 = 44.7`; không ảnh hưởng bảo mật. | Thiết kế đã chốt tại `docs/PLAN.md` §3 |
| `R1F-04` | P3 | `<svg className="block max-w-full">` thiếu `h-auto` (`ReviewHeatmap.tsx:83`); an toàn với 12 tuần (`240px`) từ `320px–1440px`, không ảnh hưởng bảo mật. | Ngoài phạm vi / YAGNI (`docs/REVIEW_ROUND_2.md` §4) |
| `R1F-05` | P3 | Không thêm DOM unit test cho `ReviewHeatmap.tsx` để giữ Vitest môi trường `node` tối giản; logic dữ liệu đã được phủ bởi `STA-03` và `STA-E03`. | `AGENTS.md` §1 & `docs/PLAN.md` §1 |
| `R2F-01` | P3 | Light Mode `heat-0-border` vs `heat-1` dưới mô phỏng CVD Machado 2009 và Dark Mode `3→4` `ΔE2000 = 10.8`; thuần thiết kế/trợ năng màu, không có rủi ro bảo mật. | Bảng màu đã chốt tại `docs/PLAN.md` §3 / YAGNI |
| `R2F-02` | P3 | Viền nét đứt `isFuture` dưới mô phỏng deuter Dark Mode (`2.99:1`) và anti-aliasing `1× DPR`; chỉ báo lịch không tương tác, không có rủi ro bảo mật. | Phạm vi đã chốt tại `docs/PLAN.md` §3–§4 / YAGNI |
| `R2F-03` | P3 | 5 ghi chú nhỏ tài liệu/UX kế thừa từ `HEAD` trong `docs/PLAN.md` và `ReviewHeatmap.tsx` (hardcode `"12 tuần"`, format dấu nghìn, tooltip `<title>` chưa truy cập qua bàn phím/cảm ứng); không ảnh hưởng bảo mật. | Ngoài phạm vi đợt nâng cấp màu / YAGNI (`docs/REVIEW_ROUND_2.md` §4) |


---

## Kiểm toán bổ sung — 2026-12-25 (Xóa formula/example/notes/Cloze & quy tắc commit/changelog)

- **Ngày thực hiện**: 2026-12-25 (sau khi Vòng 1 sửa `R1G-01`/`R1G-02` và Vòng 2 `APPROVE` với `0` mục cần hành động)
- **Phạm vi**: Toàn bộ thay đổi chưa commit (`src/core/text.ts` mới; gỡ `src/core/cloze.ts`, `src/components/ClozeText.tsx`, `tests/cloze.test.ts`; `src/core/{validation,excel,math,seed,types}.ts`; `src/components/{MathText,StudySession,CardFormModal,CardBrowser,SettingsModal,ImportWizard}.tsx`; `src/server/{db,repository,supabase-mappers,supabase-repository}.ts`; `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql`; `scripts/` + 2 file `.xlsx` 9 cột trong `public/`; `AGENTS.md`, `changes/README.md`). Chỉ đọc — không sửa bất kỳ file nào ngoài việc nối thêm mục này vào `docs/SECURITY_AUDIT.md`.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt này)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **0** *(không phát sinh lỗ hổng mới hay hồi quy bảo mật)*.

### 1. Kết quả kiểm chứng bảo mật chuyên sâu

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. Prototype pollution & validation bypass** (`src/core/validation.ts:49,421–425,583–589,854–860`) | **PASS** | `validateAppState` gọi `isPlainObject(raw) \|\| hasDangerousObjectKey(raw)` (duyệt lặp stack, `WeakSet`, `MAX_OBJECT_DEPTH = 32`, `FORBIDDEN_KEYS`) tại dòng `588` **trước** khi duyệt `decks`/`cards`/`reviewLogs`/`settings` và trước khi bỏ qua 3 trường cũ (`formula`, `example`, `notes`). `validateSettingsPatch` giữ strict `VALID_MODES = new Set(['standard', 'reverse'])` (từ chối `'cloze'` → HTTP `400` tại `PATCH /api/settings`). PoC in-memory trên Node `v26.15.1` xác nhận: v1 backup sạch (`defaultStudyMode: 'cloze'`) được ép sang `'standard'` và không còn 3 trường cũ (`HAS_DROPPED: false`); `__proto__` lồng trong `notes`/`formula`/`example`, `constructor.prototype` trong `formula`, `notes` sâu 40 tầng, `__proto__` (cả literal lẫn `defineProperty` enumerable) trong `settings` kèm `'cloze'`, `parseJsonSafe` với `notes.__proto__`, và `validateSettingsPatch({ defaultStudyMode: 'cloze' })` đều bị từ chối (`true`), `GLOBAL_POLLUTED: false`. |
| **2. Excel anti-formula-injection & file `.xlsx` tái sinh** (`src/core/excel.ts:50–69,250–271,834–861`, `src/app/api/decks/[id]/export/route.ts`) | **PASS** | Giữ nguyên `FORMULA_START_RE`, `LEADING_IGNORED_PREFIX_RE`, `TRIGGER_AFTER_PREFIX_RE`, `sanitizeSpreadsheetCell`, `validateXlsxZipBounds`, `MAX_SHEETS_PER_WORKBOOK = 50`, kiểm tra `!fullref`/`!ref` trước `sheet_to_json`, `sheetRows: MAX_ROWS_PER_SHEET + 1`, và cờ `cellFormula: false, cellHTML: false, cellStyles: false, raw: false` cho cả CSV lẫn binary. PoC: **16/16** vector injection (`= + - @ \t \r \n`, khoảng trắng đầu, `\u0000`, `\u200B`, `\uFEFF`, fullwidth `＝＋－＠−`) đều bị thêm dấu `'` (`FAILED: 0`); `exportDeckToXlsxBytes` xuất đúng `9` cột, `0` ô công thức, `ws.F2 = { t: 's', v: "'=1+1" }`. Quét 2 file tái sinh (`cellFormula: true, bookVBA: true`): `public/mau-tu-vung-co-khi-hang-khong.xlsx` (`32,123` bytes, `243` ô, `0` công thức, `vba: false`, `0` hyperlink, `0` comment) và `public/mau-nhap-the-huong-dan.xlsx` (`15,687` bytes, `156` ô, `0` công thức, `vba: false`, `0` hyperlink, `0` comment). Route export giữ `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`. |
| **3. KaTeX / XSS & `src/core/text.ts`** (`src/components/MathText.tsx:24–40`, `src/core/math.ts:10–15`, `src/core/text.ts`) | **PASS** | `FormulaBlock` đã xóa; `MathText.tsx` giữ nguyên `trust: false`, `throwOnError: false`, `errorColor: 'var(--rating-again)'`, `maxSize: 10`, `maxExpand: MAX_KATEX_EXPAND` (`100`) và `hasForbiddenLatexMacro`. Quét tĩnh toàn bộ `src/`: **0** kết quả cho `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.`. `src/core/text.ts` chỉ dùng 3 regex tuyến tính phẳng (`/\s+/g`, `/[;|]/`, `/[,;|]/`), không backtracking, không DOM/sink nguy hiểm (PoC 50.000 phần tử chạy `10 ms`). Quét `FormulaBlock`/`ClozeText`/`cloze` trên `src/` và `scripts/` chỉ còn đúng 2 dòng di trú/tương thích ngược có chủ đích (`validation.ts:855,857`, `db.ts:130`). |
| **4. SQLite & Supabase Postgres migration** (`src/server/db.ts`, `repository.ts`, `supabase-mappers.ts`, `supabase-repository.ts`, `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql`) | **PASS** | **SQLite**: 100% câu lệnh dữ liệu dùng prepared statement `?`; `ALTER TABLE cards DROP COLUMN ${colName};` (`db.ts:123`) chỉ lấy giá trị từ hằng allowlist `['formula', 'example', 'notes'] as const` (không nhận đầu vào người dùng); rebuild `settings` chạy trong `runInTransaction` (`BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`) và ép giá trị ngoài `('standard', 'reverse')` về `'standard'`; giữ `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, `WAL`. Cả `mapSettingsRow` và `mapPgSettingsRow` ép `'cloze'` hoặc giá trị lạ về `'standard'`. **Postgres migration**: `alter table public.cards drop column if exists formula, example, notes;` (không còn index/FK/CHECK tham chiếu); ép `'cloze' → 'standard'` trước khi đặt `CHECK (default_study_mode in ('standard', 'reverse'))`; khối `DO $$` giới hạn chặt `c.conrelid = 'public.settings'::regclass`, `c.contype = 'c'`, `pg_get_constraintdef(c.oid) ilike '%default_study_mode%'` và escape định danh bằng `format('... %I', r.conname)`. So khớp `git diff --no-index` với `20261224172000_add_card_type.sql`: cả **4** RPC (`ensure_seeded_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`) giữ nguyên `security invoker`, `set search_path = ''`, guard `auth.uid()` (`42501`), scoping `user_id = v_uid` (gồm cả `commit_import_tx` `UPDATE`), và nguyên văn `revoke execute ... from public, anon; grant execute ... to authenticated;`. Chỉ còn `formula`/`example`/`notes` ở dòng comment `1` và `drop column if exists` dòng `6–8`. |
| **5. Dependencies, secrets, build hygiene & `AGENTS.md` §5** | **PASS** | `npm audit --omit=dev --json` exit `0`: **0 vulnerabilities** trên **89** prod dependencies (`149` dev, `131` optional, `286` total; `package.json`/`package-lock.json` không đổi, cảnh báo dev-only ở `S-04` giữ nguyên). Quét mẫu secret (`AKIA`, `AIza`, `sk-`, JWT `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`) trên `git diff` + `src/core/text.ts` + migration mới: **0** kết quả. `.next/static`: **0** tệp source map `.map`. `AGENTS.md` §5 giữ đầy đủ mọi quy tắc bảo mật (chỉ gỡ đúng gạch đầu dòng cũ về `escapeRegExp` trong `cloze.ts` đã bị xóa); cả 2 block Next.js tự sinh khớp byte-for-byte với `HEAD`. |

### 2. Mục chủ đích giữ nguyên / hoãn (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi task) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major ngoài phạm vi task (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-06` / `R2-09` | Low / P3 | `excel.ts:290` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (đã chặn kế thừa prototype và `sheets` là `Map`), không thêm kiểm tra `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi task / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng thành dịch vụ đa người dùng trên Internet. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi task) |
| `R1G-03` | P3 | Cửa sổ rolling deploy nếu `commit_import_tx` cũ (`20261224172000`) chạy `strategy: 'update'` giữa lúc Vercel `READY` và lúc áp dụng `20261225000000` (chỉ đặt 3 cột sắp xóa về `''`, không lỗi runtime). | Đánh đổi zero-downtime tại `docs/PLAN.md` §4 (`DEL-08`) & §5 |
| `R1G-04` | P3 | `AGENTS.md:26` còn liệt kê `import-store.ts` (sai lệch tài liệu có sẵn, không ảnh hưởng bảo mật). | Ngoài phạm vi task (`docs/PLAN.md` §1) |
| `R1G-06` | P3 | `migrateLegacySchema` chỉ drop allowlist `['formula', 'example', 'notes']`, không drop cột di sản `word_family` để tránh xóa ngoài ý muốn. | Phạm vi đã chốt tại `docs/PLAN.md` §2.3 / YAGNI |
| `R1G-08` | P3 | Migration `20261225000000` không bọc `begin;/commit;` (theo quy ước Supabase CLI/runner) và lọc `ilike '%default_study_mode%'` trên `public.settings`. | Quy ước migration repo |
| `R2G-01` | P3 | `autoMapColumns` khớp `Đồng nghĩa`/`Trái nghĩa` tiếng Việt sang `meaningVi` nếu đứng *trước* `Nghĩa tiếng Việt` (lỗi có sẵn từ `HEAD`, không ảnh hưởng file mẫu 9 cột/12 cột hay bảo mật). | Ngoài phạm vi task xóa trường (`docs/REVIEW_ROUND_2.md` §4) |
| `R2G-02` | P3 | Nhánh `:` fallback sang `typed` (`StudySession.tsx:635`), nhãn cứng `'Ngược'`/`'Gõ từ'`, `tablist` thiếu arrow-key (được bảo vệ kép bởi kiểu `StudyMode` và coercion DB). | Ngoài phạm vi task / YAGNI |
| `R2G-03` | P3 | 3 lệnh `ALTER TABLE cards DROP COLUMN` trong `migrateLegacySchema()` chạy ngoài `runInTransaction` (idempotent qua `PRAGMA table_info`, đã kiểm chứng SQLite `3.54.1` WAL + FK). | Độ phức tạp tối thiểu / YAGNI |

*(Nhắc nhở triển khai từ `AGENTS.md` §7: sau khi `changelog-writer` hoàn tất, **push code và chờ Vercel production `READY` trước** rồi mới áp dụng `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql` trên Supabase Postgres.)*


---

## Kiểm toán bổ sung — 2026-12-27 (Gói A: sửa lỗi tồn đọng & hoàn thiện UI)

- **Ngày thực hiện**: 2026-12-27 (sau khi hoàn tất Vòng 1 sửa `R1H-01..05` và Vòng 2 sửa `R2H-01..03`, cùng các lần kiểm chứng `typecheck`/`test`/`build` exit `0`).
- **Phạm vi**: Toàn bộ diff chưa commit `git diff -- AGENTS.md src/ tests/` (11 tệp: `AGENTS.md`, `src/app/globals.css`, `src/components/CardFormModal.tsx`, `src/components/DeckDashboard.tsx`, `src/components/ReviewHeatmap.tsx`, `src/components/StudySession.tsx`, `src/components/ui/switch.tsx`, `src/core/excel.ts`, `src/core/typed-answer.ts`, `tests/excel.test.ts`, `tests/typed-answer.test.ts`) + `npm audit --omit=dev --json` + kiểm tra tệp tải mẫu và `.next/static`. Chỉ đọc mã nguồn, chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md`.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt Gói A)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **1** (`S-13` — ghi nhận ngoài phạm vi về ký tự Bidi override/isolate) *(không phát sinh lỗ hổng hay hồi quy bảo mật nào)*.

### 1. Kết quả kiểm chứng bảo mật chuyên sâu

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. `src/core/excel.ts` (`R2G-01`)** | **PASS** | Hai lookbehind `(?<!\bdong )(?<!\btrai )` trong rule `meaningVi` (`:489`) có độ rộng cố định 5 code unit (`O(1)`), 3 nhánh `(\s+tieng\s+viet\|\s+vn\|\s+vi)?` rời nhau và không lồng lượng từ → **0 rủi ro ReDoS**. Probe Node: `'dong '.repeat(50000)+'nghia'+' tieng'.repeat(50000)` (`550,005` ký tự) chạy **`0.380ms`**; `'trai '.repeat(50000)+'nghia'+...` (`300,006` ký tự) **`0.160ms`**; `'nghia'+' '.repeat(100000)+'x'` **`0.189ms`**. **0 Prototype Pollution**: `HEADER_RULES` là mảng hằng tĩnh; `autoMapColumns` (`:563–577`) dùng `Set<CardFieldKey>()` và gán chỉ số số `mapping[i] = rule.field`. Bảo toàn đầy đủ: `FORMULA_START_RE` (`:51`), `LEADING_IGNORED_PREFIX_RE` (`:52`), `TRIGGER_AFTER_PREFIX_RE` (`:53`), `sanitizeSpreadsheetCell` (`:60–70`, gọi trên mọi trường kể cả `tags` trong `exportDeckToXlsxBytes` `:831–841`), `validateXlsxZipBounds` (`:76–198`), `MAX_SHEETS_PER_WORKBOOK = 50` (`:26, :290`), `cellFormula: false, cellHTML: false, cellStyles: false, raw: false` + `sheetRows: MAX_ROWS_PER_SHEET + 1` trên cả CSV (`:262–268`) lẫn binary (`:271–277`). |
| **2. `src/core/typed-answer.ts` (`R2C-03`, `R2H-01`)** | **PASS (Info `S-13`)** | `INVISIBLE_FORMAT_RE = /[\u00AD\u200B\u200E\u200F\uFEFF]/g` (`:30`) chạy **trước** `.normalize('NFC')` (`:34–35`), là lớp ký tự phẳng `O(n)` (probe `400,004` ký tự chạy **`2.260ms`**). `foldForCompare` (`:50–52`: `value.toLowerCase().replace(/ς/g, 'σ')`) tuyến tính `O(n)` (probe `200,000` ký tự `'ς'` chạy **`8.625ms`**), chỉ dùng khi so khớp `isExact` (`:147`) và `charsEqualIgnoreCase` (`:55`), không làm biến đổi text hiển thị. Bảo toàn giới hạn DP cứng **`MAX_DP_CELLS = 40_000`** (`:16, :80`). Không có bypass logic/injection (đầu ra là React text node). **Ghi chú Info (`S-13`)**: các ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) không nằm trong `INVISIBLE_FORMAT_RE`; probe xác nhận `'\u202Alift\u202C'`, `'\u202Eecrof\u202C'`, `'\u2066lift\u2069'` đều **không** khớp giả `'lift'`/`'force'`. Giả mạo hiển thị Bidi trong ứng dụng SRS tự học nằm ngoài phạm vi bảo mật (đã ghi nhận tại `R1H-08`). |
| **3. UI & CSS (`ReviewHeatmap`, `StudySession`, `DeckDashboard`, `CardFormModal`, `switch`, `globals.css`)** | **PASS** | Quét tĩnh trên toàn bộ 8 tệp Gói A: **0** kết quả cho `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `<script`, `<foreignObject`, `style={`, `style="`, `__proto__`, `prototype`, `constructor`, `Object.assign`, `new RegExp`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.`, `expression(`, `behavior:`, `data:text/html` (2 khớp chuỗi lành tính là `scroll-behavior: auto !important;` tại `globals.css:193` và hàm `triggerDownloadFromUrl` tại `DeckDashboard.tsx:171`). **Tương thích CSP**: 0 `<script>` inline, 0 `style=` inline mới. **`ReviewHeatmap.tsx`**: chỉ dùng `<svg>`, `<text>`, `<g>`, `<rect>`, `<title>`; `cellRefs` tra cứu bằng chỉ số số an toàn `[0..days.length-1]`; `pinAnnouncement` render bằng React text node trong `<span className="sr-only" aria-live="polite" aria-atomic="true">` (`:260–262`), chuỗi chỉ từ `formatDateVi` + `day.count.toLocaleString('vi-VN')` hoặc hằng tĩnh. **`StudySession.tsx`**: `CARD_TYPE_SHORT_LABEL` là `Map<CardType, string>` tĩnh (`:70–72`); `modeTabRefs` giới hạn theo `MODE_OPTIONS`; `skipTypedAutofocusRef` chỉ là cờ boolean ref. **`DeckDashboard.tsx`**: đúng 2 link tải cùng nguồn (`same-origin`) có `download=`: `/mau-nhap-the-huong-dan.xlsx` (`15,687` bytes, `:200–201`) và `/mau-tu-vung-co-khi-hang-khong.xlsx` (`32,123` bytes, `:214–215`), không có `target="_blank"`. **`CardFormModal.tsx:291`**: chỉ rút gọn chuỗi placeholder tĩnh `"n., abbr., law"`. **`switch.tsx:13,21`** & **`globals.css:84,123`**: chỉ thay lớp màu Tailwind tĩnh và 2 mã hex (`#86dca7`, `#5f758a`). |
| **4. `AGENTS.md`, secrets & `.next/static`** | **PASS** | `git diff -- AGENTS.md` chỉ xóa `, \`import-store.ts\`` tại dòng `26`. Mục `## 5. Quy tắc Lưu trữ & Bảo mật` (`:112`) và cả 2 block Next.js tự sinh (`BEGIN:nextjs-agent-rules` `:196–204`, `BEGIN:nextjs-agent-upgrade` `:206–212`) còn nguyên vẹn 100%. Quét mẫu secret (`AKIA`, `AIza`, `sk-`, JWT `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`, `secret`) trên `git diff -- AGENTS.md src/ tests/`: **0** kết quả. `.next/static`: **0** source map `.map`. |
| **5. Dependencies (`npm audit --omit=dev --json`)** | **PASS** | `git diff --exit-code -- package.json package-lock.json` trả exit **`0`** (không thay đổi). `npm audit --omit=dev --json` trả exit **`0`**: **0 vulnerabilities** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`) trên **89** prod dependencies (`149` dev, `131` optional, `286` total). `node_modules/xlsx` xác nhận vẫn là `0.20.3` từ `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. Cảnh báo dev-only ở `S-04` không đổi. |

### 2. Mục chủ đích giữ nguyên / hoãn (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi Gói A) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major nằm ngoài phạm vi Gói A (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-06` / `R2-09` | Low / P3 | `src/core/excel.ts:302` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (đã chặn kế thừa prototype và `sheets` là `Map`), không bổ sung kiểm tra `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi Gói A / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng thành dịch vụ đa người dùng trên Internet. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi Gói A) |
| `S-13` | Info | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; thực nghiệm xác nhận chúng không khớp giả đáp án đúng, và rủi ro giả mạo thị giác trong tự học SRS nằm ngoài phạm vi Gói A. | Ghi nhận bổ sung đợt này / `docs/PLAN.md` §2.4 (`R1H-08`) |
| `R1H-06` | P3 | `ReviewHeatmap.tsx:72` khởi tạo `useState(defaultFocusIdx)` khi mount; SSR bootstrap luôn nạp sẵn `days` đầy đủ và `safeTabStopIdx` đã clamp an toàn. | Ngoài phạm vi / YAGNI (`docs/REVIEW_ROUND_1.md` §3, `docs/REVIEW_ROUND_2.md` §5) |
| `R1H-07` | P3 | Header ghép mơ hồ (vd. `'meaning / synonym'` → `'synonyms'`), camelCase `'meaningVi'` → `null`, và bỏ dấu tiếng Việt ở `excel.ts:479–495`; đánh đổi chủ đích để sửa dứt điểm `R2G-01`, không gây rủi ro bảo mật. | Quyết định thiết kế `docs/PLAN.md` §2.1 |
| `R1H-08` | P3 | Giữ `\u200C`/`\u200D` (bảo toàn emoji ZWJ), chưa strip `\u2060`/bidi isolates, và giữ `'ß'` vs `'ss'` strict trong `src/core/typed-answer.ts:30`. | Quyết định thiết kế `docs/PLAN.md` §2.4 |
| `R1H-09` | P3 | Nhánh `caseDiffers` (`StudySession.tsx`) giữ nguyên dòng `Dạng chuẩn:`; Gói A chỉ xóa dòng `Đáp án:` lặp trong nhánh gõ sai. | Ngoài phạm vi Gói A (`docs/PLAN.md` §1) |
| `R1H-10` | P3 | Mode `tablist` (`StudySession.tsx:482`) chưa gắn `aria-controls` / `role="tabpanel"`; đã có đầy đủ roving `tabIndex`, mũi tên trái/phải/`Home`/`End`, `aria-selected`, và guard IME. | Ngoài phạm vi (`docs/PLAN.md` §2.3) |
| `R1H-11` | P3 | Lặp `Map` 3 dòng `CARD_TYPE_SHORT_LABEL` giữa `StudySession.tsx:70–72` và `CardBrowser.tsx`; không cần mở rộng API export của `src/core/types.ts`. | Đặc tả `docs/PLAN.md` §2.3 / YAGNI |
| `R1H-12` | P3 | Ternary cuối `StudySession.tsx:635`, `rx={4}` vòng `isToday`, và chưa có DOM unit test `ReviewHeatmap` (Vitest môi trường `node` giữ tối giản phụ thuộc). | `docs/PLAN.md` §2.3 & `AGENTS.md` §1 |
| `R1H-13` | P3 | Kiểm thử trực quan trình duyệt thật (`MAN-01..04`: `1× DPR`, `320/375/640/1440px`, Sáng/Tối) nằm ngoài giới hạn môi trường CLI không headless browser. | Giới hạn môi trường CLI (`docs/REVIEW_ROUND_1.md` §3, `docs/REVIEW_ROUND_2.md` §5) |
| `R2H-04` | P3 | Trên cảm ứng, chạm bỏ ghim trong `ReviewHeatmap` vẫn có thể giữ caption trực quan nếu trình duyệt mobile phát `onFocus` cho `<rect tabIndex>` (`aria-pressed` và `sr-only` vẫn báo bỏ ghim đúng; caption tự reset khi `onBlur`). | YAGNI / ngoài phạm vi (`docs/REVIEW_ROUND_2.md` §5) |
| `R2H-05` | P3 | Lệch làm tròn nhỏ trong `docs/PLAN.md` §2.5 (`deuter 3.42` vs `3.39`) và `XLS-11d` chưa kèm ca lặp `'Từ trái nghĩa'` (lookbehind `trai ` đã được kiểm chứng trực tiếp); thuần tài liệu/tùy chọn. | `docs/REVIEW_ROUND_2.md` §5 |

---

## Kiểm toán bổ sung — 2026-12-27 (Giai đoạn 2A)

- **Ngày thực hiện**: 2026-12-27 (sau khi hoàn tất Vòng 1 sửa `R1I-01..05` và Vòng 2 sửa `R2I-01..03`, cả hai đều đã kiểm chứng).
- **Phạm vi**: Toàn bộ diff chưa commit **Giai đoạn 2A** (`git diff -- src/ tests/` — 14 tệp sửa đổi + tệp mới `src/components/StudyInsights.tsx`), đối chiếu `src/server/repo.ts`, `src/core/validation.ts`, `src/components/CardFormModal.tsx`, `src/lib/supabase/proxy.ts`, `supabase/migrations/20261224000000_init_aeromech_schema.sql`, `package-lock.json`, `.next/static`, và `npm audit --omit=dev --json`. Chỉ đọc mã nguồn — chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md`.
- **Phán quyết (Verdict)**: **`APPROVE_WITH_NOTES`**
- **Thống kê phát hiện (đợt Giai đoạn 2A)**: Critical: **0** · High: **0** · Medium: **0** · Low: **1** (`S-14`) · Info: **1** (`S-15`) *(0 lỗ hổng chặn phát hành; 2 ghi chú tăng cường phòng thủ/tính nhất quán)*.

### 1. Kết quả kiểm chứng theo 5 hạng mục

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. Ranh giới API `ALL_DECKS_ID` (`queue`, `undo`, SQLite, Supabase RLS)** | **PASS (Info `S-15`)** | `src/app/api/study/queue/route.ts:15` chỉ bỏ qua `validateId` khi `deckIdParam === ALL_DECKS_ID`, còn lại kiểm tra chặt `validateId` (`FORBIDDEN_KEYS`, `MAX_ID_LENGTH = 120`). `src/app/api/study/undo/route.ts:11–28` giữ đủ `assertSameOrigin` → `readOptionalJsonBody(MAX_JSON_BODY_BYTES)` → `validateUndoRequest` (`isPlainObject` + `hasDangerousObjectKey` + `validateId`), chỉ chuẩn hóa `deckId === ALL_DECKS_ID` → bỏ `deckId` (giữ `logId` nếu có). **SQLite** (`src/server/repository.ts:400, 408–457, 756–864`): 100% prepared statements tham số hóa (`?`), không nối chuỗi SQL; `undoLastReview` chạy trong giao dịch `BEGIN IMMEDIATE`. **Supabase** (`src/server/supabase-repository.ts:114–166, 274, 286–305, 677–760`): `getStudyQueue` và `getStats` gọi `requireAuth()` (lọc `.eq('user_id', userId)`); `undoLastReview` gọi RPC `public.undo_latest_review_tx(p_log_id)` (`20261224000000_init_aeromech_schema.sql:317–390, 679–696`) với `SECURITY INVOKER`, `SET search_path = ''`, kiểm tra `auth.uid()` (`42501`), ràng buộc `user_id = v_uid` trên mọi truy vấn/cập nhật/xóa, và `REVOKE EXECUTE ... FROM public, anon; GRANT EXECUTE ... TO authenticated`. Không thể vượt xác thực, vượt RLS hoặc lộ chéo thẻ/log giữa người dùng. |
| **2. `src/core/typed-answer.ts` (`buildTypedHint`)** | **PASS** | `MASKABLE_GRAPHEME_RE = /[\p{L}\p{N}]/u` (`:221`) và `WORD_SEPARATOR_RE = /[\s\-\/]/u` (`:222`) chỉ kiểm từng grapheme đơn (`O(n)`, **0 rủi ro ReDoS**). Tái dùng `normalizeTypedAnswer` (loại bỏ ký tự vô hình trước `NFC`) và `splitGraphemes` (`Intl.Segmenter`). Probe Node `v26.15.1` (qua `esbuild` in-memory): `2000 a` **`1.18 ms`** (`rev=3/2000`), `2000 words` **`0.42 ms`**, `2000 hyphens` **`0.38 ms`**, `'a' + '\u0307'.repeat(1999)` **`0.63 ms`** (`rev=0/1`), ZWJ flood (`👨` + `\u200D👨` × 500) **`0.13 ms`** (`rev=0/0`), `'\u200B'.repeat(1999) + 'x'` **`0.03 ms`** (`rev=0/1`), `2000` dấu kết hợp không gốc **`0.05 ms`**, surrogate đơn `'\uD800x'` **`0.01 ms`** (`rev=0/1`), dấu câu thuần **`0.01 ms`** (`hintText: ''`), và `20000 a` (10× `MAX_CELL_LENGTH`) **`4.68 ms`**. Mọi `level` lỗi (`NaN`, `±Infinity`, `-100`, `0`, `1.9`, `999999`) đều kẹp về `1` (`'R_'`). Luôn đảm bảo `revealedCount < totalMaskables` khi `totalMaskables > 0` (`leak=false` ở mọi ca). |
| **3. `src/core/stats.ts` (`computeStudyInsights`)** | **PASS** | Dùng `Map<string, number>()` (`dayIndexByKey`) và `Set<string>()` (`allowedDays`), **0 Prototype Pollution**. Probe Node với `log.dayKey` gồm `'__proto__'`, `'constructor'`, `'prototype'`, `'toString'`, `'hasOwnProperty'`, `'valueOf'`: `total: 0, accuracyPct: null, POLLUTED: undefined`. Kẹp cứng `days` trong `[1, 90]` và `windowDays` trong `[1, 365]`; loại bỏ `card.srs.dueAt` không hữu hạn (`NaN`, `±Infinity`) và quá biên `endBoundary` (`1e20`). Probe `now` bất thường (`NaN`, `±Infinity`, `1e16`): không crash, `hasBadDue=false` (thực tế server luôn truyền `Date.now()`). Benchmark dữ liệu tối đa bằng giới hạn backup (`50.000` thẻ + `200.000` log): hoàn tất trong **`14.54 ms`** (**0 rủi ro CPU/DoS**). |
| **4. UI (`StudyInsights`, `StudySession`, `DeckDashboard`, `LexiconApp`)** | **PASS (Low `S-14`)** | Quét tĩnh trên 11 tệp `src/` chạm tới: **0** kết quả cho `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `new RegExp`, `Object.assign`, `__proto__`, `constructor`, `prototype`, `JSON.parse`, `<script`, `<foreignObject`, `#[0-9a-fA-F]{3,8}`, `localStorage`, `sessionStorage`, `document.cookie`, `console.`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, và mẫu secret (`AKIA`, `AIza`, `sk-`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`, `secret`). Phát hiện **2 thuộc tính `style={{ backgroundColor: seg.fill }}`** tại `StudyInsights.tsx:404, 439` (xem `S-14`). Các thuộc tính SVG động (`x`, `y`, `width`, `height`, `x1`, `x2`, `y1`, `y2`) đều tính từ bộ đếm số nguyên hữu hạn không âm và `maxDue = Math.max(1, maxVal)` / `forecast14d.length > 0` (không chia cho `0`). `aria-label` nút `Sửa thẻ` (`StudySession.tsx:918`), `Tạm ẩn thẻ` (`:931`), `Nhập chính xác từ vựng` (`:995`) không lộ đáp án; nút phát âm (`:894`) chỉ render khi `effectiveView === 'standard' || revealed`. `handleSaveEditedCard` (`:392–484`) khóa đồng thời `editInFlightRef` + `busy` và luôn giải phóng trong `finally`; `handleSuspendCurrentCard` (`:500–539`) khóa `busy` và giải phóng trong `finally` (2 link tải mẫu `DeckDashboard.tsx:216, 230` đều cùng nguồn). `StudySession` và `StudyInsights` đều có guard phím tắt `e.defaultPrevented`, IME, Ctrl/Meta/Alt. |
| **5. Dependencies & Build Hygiene** | **PASS** | `git diff -- package.json package-lock.json next.config.ts`: trống (không thay đổi). `npm audit --omit=dev --json` exit **`0`**: **0 vulnerabilities** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`) trên **89** prod dependencies (`149` dev, `131` optional, `286` total). `xlsx` xác nhận `0.20.3` từ `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. `.next/static`: **0** source map `.map`. `git ls-files data/`: trống. |

### 2. Chi tiết phát hiện mới (`S-14`, `S-15`)

#### `S-14` [Low] — 2 thuộc tính `style={{ backgroundColor: seg.fill }}` inline trong `StudyInsights.tsx`
- **Vị trí**: `src/components/StudyInsights.tsx:404, 439` (dùng mảng tĩnh `ratingSegments` `:163–168` và `distributionSegments` `:175–181`).
- **Tác động**: **Không** có rủi ro XSS hay CSS injection vì mọi giá trị `seg.fill` đều là chuỗi biến CSS cố định (`var(--rating-again)`, `var(--rating-hard)`, `var(--rating-good)`, `var(--rating-easy)`, `var(--accent)`, `var(--text-secondary)`). Tuy nhiên khi SSR, React xuất `style="background-color:var(--...)"` vào HTML — nếu sau này siết chặt CSP `style-src` (bỏ `'unsafe-inline'`), các chấm màu chú thích sẽ bị chặn (đi ngược hướng dọn inline style đã làm ở `ReviewHeatmap.tsx` tại commit `0f87ce4`).
- **Khắc phục đề xuất**: Thêm `swatchClass: string` (class Tailwind tĩnh `bg-again`, `bg-hard`, `bg-good`, `bg-easy`, `bg-accent`, `bg-muted`) vào `BarSegment` và gỡ `style={{ backgroundColor: seg.fill }}`.

#### `S-15` [Info] — `validateId()` không cấm giá trị dự trữ `ALL_DECKS_ID` (`'all'`) khi khôi phục backup JSON
- **Vị trí**: `src/core/validation.ts:165–177` (liên quan `src/app/api/study/queue/route.ts:15` và `src/app/api/study/undo/route.ts:23`).
- **Tác động**: `createDeck()` luôn sinh ID dạng `deck-${randomUUID()}` nên không thể trùng `'all'` qua luồng thường. Nếu người dùng tự chỉnh file JSON backup để đặt `deck.id = "all"` rồi khôi phục, `GET /api/study/queue?deckId=all` và `POST /api/study/undo { deckId: 'all' }` sẽ coi `'all'` là ôn/hoàn tác toàn bộ bộ thẻ thay vì bộ thẻ đó. **Không** có rủi ro bảo mật/RLS/lộ chéo người dùng (vẫn ràng buộc `user_id = auth.uid()` trên Supabase và single-user trên SQLite).
- **Khắc phục đề xuất (tùy chọn)**: Từ chối `clean === ALL_DECKS_ID` khi validate `deck.id` trong `validateAppState` (hoặc giữ nguyên vì không ảnh hưởng bảo mật).

### 3. Mục chủ đích giữ nguyên / hoãn (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi Giai đoạn 2A) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major ngoài phạm vi (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-06` / `R2-09` | Low / P3 | `src/core/excel.ts` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (đã chặn kế thừa prototype và `sheets` là `Map`), không bổ sung kiểm tra `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng thành dịch vụ đa người dùng trên Internet. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi Giai đoạn 2A) |
| `S-13` | Info | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; không khớp giả đáp án đúng và rủi ro giả mạo hiển thị khi tự học SRS nằm ngoài phạm vi. | `docs/SECURITY_AUDIT.md` (Gói A) & `docs/PLAN.md` §2.4 |
| `S-14` | Low | 2 inline `style={{ backgroundColor: seg.fill }}` chỉ dùng CSS var tĩnh (0 injection, tương thích CSP hiện tại); có thể đổi sang class Tailwind tĩnh ở đợt dọn CSP tiếp theo. | Ghi nhận bổ sung đợt Giai đoạn 2A (không chặn `changelog-writer`) |
| `S-15` | Info | `validateId()` cho phép `'all'` trong backup JSON thủ công (không có rủi ro auth/RLS/cross-user; `createDeck` luôn sinh `deck-${randomUUID()}`). | Ghi nhận bổ sung đợt Giai đoạn 2A / YAGNI |
| `R1I-06..R1I-12` | P3 | Các tinh chỉnh thiết kế/bố cục/môi trường CLI (`fillOpacity: 0.68` đạt `≥ 3:1`, vùng chạm `19.2px` trên `375px`, `WORD_SEPARATOR_RE` tối giản, `hintPreview` khi đã lật, chưa có DOM test/browser `MAN-2A`, wrapping `Ôn tất cả` khi `>= 100`). | `docs/REVIEW_ROUND_1.md` §3 & `docs/REVIEW_ROUND_2.md` §5 |
| `R2I-04..R2I-07` | P3 | `aria-live="polite"` thừa trên `role="status"` của `activeHint` & `truncate` thiếu tooltip, giữ tỷ lệ thật `1/500` không đặt `min-width`, hành vi `{ deckId, logId }` có sẵn, phóng đại nhãn trục X ở tablet dọc `768px`. | `docs/REVIEW_ROUND_2.md` §5 / YAGNI |


---

## Kiểm toán bổ sung — 2026-12-27 (Giai đoạn 2B)

- **Ngày thực hiện**: 2026-12-27 (sau khi hoàn tất Vòng 1 sửa `R1J-01..05` và Vòng 2 sửa `R2J-01..03`).
- **Phạm vi**: Toàn bộ **21 tệp thay đổi/tạo mới** của **Giai đoạn 2B** (`15` tệp `src/` sửa, `4` tệp `tests/` sửa, `2` tệp tạo mới: `src/app/api/cards/bulk/route.ts` và `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql`), cùng kiểm tra đối chiếu `src/server/http.ts`, `src/app/api/settings/route.ts`, `src/app/api/backup/restore/route.ts`, `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql`, `package.json`, `package-lock.json`, `next.config.ts`, `AGENTS.md`, `.next/static`, và `npm audit --omit=dev --json`. Chỉ đọc mã nguồn — chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md`.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt Giai đoạn 2B)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **1** (`S-16`) *(không phát sinh lỗ hổng hay hồi quy bảo mật nào; `S-14` từ Giai đoạn 2A giữ nguyên hoãn theo chỉ đạo)*.

### 1. Kết quả kiểm chứng bảo mật chuyên sâu

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. `POST /api/cards/bulk` & `validateBulkCardAction`** (`src/app/api/cards/bulk/route.ts:1–27`, `src/core/validation.ts:34–38,55–71,186–198,470–530`) | **PASS** | Đúng thứ tự guard: `assertSameOrigin(request)` (`403`) → `readJsonBody(request, MAX_JSON_BODY_BYTES)` (`413`/`400`, streaming cap `64 KB`) → `validateBulkCardAction(body.value)` (`400`) → `repo.bulkCardAction(validated.value, Date.now())` → `toErrorResponse` (chỉ trả `401`/`404`/`400`/`500` thông điệp tiếng Việt sạch, **0** rò rỉ stack/SQL/đường dẫn). `validateBulkCardAction` chặn `!isPlainObject(raw) \|\| hasDangerousObjectKey(raw)` (độ sâu `32`, `FORBIDDEN_KEYS`), allowlist `VALID_BULK_ACTIONS` (6 hành động), kiểm tra `length === 0` và `length > MAX_BULK_CARD_IDS (500)` **trước** khi dedupe bằng `Set<string>`, validate từng phần tử qua `validateId` (`1..120`, chặn `__proto__`/`constructor`/`prototype`/non-string), allowlist `VALID_CARD_TYPES` cho `setCardType`, `validateId` cho `targetDeckId`. PoC Node `v26.15.1`/ESM (`esbuild` in-memory): sparse array `[ , 'c1']` → `ok: false`, `501` ID trùng → `ok: false`, root `__proto__` enumerable → `ok: false`, class instance → `ok: false`, object sâu 40 tầng → `ok: false`, `GLOBAL_POLLUTED: undefined`, `500×120` ASCII = `61,532` bytes (`< 65,536`), `500×36` UUID = `22,032` bytes. |
| **2. `GET /api/cards`, SQLite `listCards` & `bulkCardAction`** (`src/app/api/cards/route.ts:33–50`, `src/server/db.ts:85–88,141–144,164–174`, `src/server/repository.ts:188–189,539–563,695–781,971–992,1159–1171`) | **PASS** | `GET /api/cards` kiểm tra chặt `cardType` (`'all'` hoặc `VALID_CARD_TYPES`, else `400`) và `suspended` (`'all'` \| `'true'` \| `'false'`, else `400`). `listCards` chỉ ghép các điều kiện literal cứng (`deck_id = ?`, `state = ?`, `card_type = ?`, `suspended = ?`), bind 100% tham số `?`. `bulkCardAction` chạy trong `runInTransaction(db, ...)` (`BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`), chia lô `CHUNK_SIZE = 100`, placeholder chỉ dựng từ `chunk.map(() => '?').join(', ')` (**0** nội suy giá trị không tin cậy); `moveToDeck` kiểm tra `getDeck(action.targetDeckId)` trước khi ghi và ném `RepositoryError(404, 'Không tìm thấy bộ thẻ đích.')` (rollback sạch); `resetSrs` xóa `last_reviewed_at = NULL` chặn Undo cũ; `delete` cascade `review_logs`. `db.ts` thêm 2 cột `settings` có `CHECK` cứng (`auto_play_audio IN (0, 1)`, `speech_rate IN (0.8, 1, 1.2)`) và chuỗi `ALTER TABLE` literal. |
| **3. Supabase Postgres migration & `supabase-repository.ts`** (`supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql:1–223`, `src/server/supabase-mappers.ts:168–169`, `src/server/supabase-repository.ts:507–512,684–703,824–839`) | **PASS (Info `S-16`)** | • **Cột additive**: `auto_play_audio boolean not null default false`, `speech_rate double precision not null default 1 check (speech_rate in (0.8, 1, 1.2))` (`add column if not exists`, triển khai zero-downtime trước mã 2B).<br>• **`restore_backup_tx`**: `security invoker`, `set search_path = ''`, **0** dynamic SQL, guard `auth.uid()` (`42501`), toàn bộ `DELETE`/`INSERT`/`UPSERT` khóa `user_id = v_uid`; dùng `coalesce(nullif(p_settings->>'autoPlayAudio', '')::boolean, false)` và `coalesce(nullif(p_settings->>'speechRate', '')::double precision, 1)` (giá trị `'NaN'`/`1.5` bị `CHECK` `23514` chặn, chuỗi boolean lỗi bị `22P02` rollback); khớp schema 25 cột `public.cards` (0 `formula`/`example`/`notes`).<br>• **`bulk_cards_tx`**: `security invoker`, `set search_path = ''`, **0** dynamic SQL, guard `auth.uid()` (`42501`), kiểm tra mảng 1D `1..500`, `btrim` + `distinct` + `char_length 1..120`, chặn `v_ids` rỗng (`22P02`), kiểm tra `p_card_type in ('basic', 'reverse', 'typed')`, kiểm tra quyền sở hữu `p_target_deck_id` (`where id = p_target_deck_id and user_id = v_uid`, ném `P0002` → `404`), **mọi** `UPDATE`/`DELETE` đều khóa `user_id = v_uid and id = any(v_ids)`; `skippedCount = Math.max(0, action.cardIds.length - affectedCount)` không tạo IDOR/oracle tồn tại chéo người dùng.<br>• **Quyền thực thi**: `revoke execute ... from public, anon;` và `grant execute ... to authenticated;` đúng chính xác chữ ký cả `restore_backup_tx(jsonb, jsonb, jsonb, jsonb)` lẫn `bulk_cards_tx(text, text[], text, text, bigint)`. |
| **4. Client UI & Hooks (`CardBrowser`, `SettingsModal`, `StudySession`, `useSpeech`, `useLexiconApi`)** | **PASS** | Quét tĩnh trên toàn bộ 17 tệp mã/migration Giai đoạn 2B: **0** kết quả cho `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `style={`, `style="`, inline `#hex`, `Object.assign`, `new RegExp`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.` (5 khớp duy nhất là `FORBIDDEN_KEYS` và `Object.getPrototypeOf` trong `validation.ts:34–36,87–88`). `CardBrowser` dùng `ConfirmDialog` (Radix `AlertDialog`) cho `resetSrs`/`delete` (0 `window.confirm`), khóa đồng thời bulk controls và 4 nút đơn lẻ khi `bulkBusy`. `StudySession` `autoPlayAudio` an toàn chống lộ đáp án (`standard && !revealed`; `(reverse \| typed) && revealed`), bỏ qua khi đang mở dialog, dừng ngay `speech.stop()` khi đánh giá/tạm ẩn/hoàn tác/đổi lượt, fail-silent khi trình duyệt không hỗ trợ. `useSpeech` và `SettingsModal` ép tốc độ qua `normalizeSpeechRate` (`0.8 \| 1 \| 1.2`; PoC Node: `isSpeechRate(-0) === false`, `normalizeSpeechRate(-0) === 1`, `Infinity` / `0.8000000000000001` bị từ chối). |
| **5. Dependencies, Secrets & Build Hygiene** | **PASS** | `git diff --exit-code -- package.json package-lock.json next.config.ts AGENTS.md`: exit **`0`** (không thay đổi). `npm audit --omit=dev --json`: exit **`0`**, **0 vulnerabilities** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`) trên **89** prod dependencies (`149` dev, `131` optional, `286` total). `package-lock.json` xác nhận `xlsx@0.20.3` từ `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. Quét mẫu secret trên `git diff -- src/ tests/` + 2 tệp mới: **`SECRET_MATCHES=0`**. `.next/static`: **`SOURCE_MAPS=0`**. `git ls-files data/`: **`DATA_TRACKED=0`**. |

### 2. Chi tiết phát hiện mới (`S-16`)

#### `S-16` [Info] — `public.bulk_cards_tx` nhận tham số `p_now` từ phía gọi nếu gọi trực tiếp qua PostgREST RPC
- **Vị trí**: `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql:109,149`.
- **Chi tiết & tác động**: Qua API ứng dụng (`POST /api/cards/bulk`), `p_now` luôn là `Date.now()` do server sinh (`src/app/api/cards/bulk/route.ts:22`). Nếu một người dùng đã xác thực gọi trực tiếp RPC `public.bulk_cards_tx` qua PostgREST bằng anon key + JWT hợp lệ của chính họ, họ có thể truyền `p_now` tùy ý (`bigint`) để đặt `updated_at` (hoặc `due_at` khi `resetSrs`) cho **chỉ các thẻ thuộc sở hữu của chính họ** (`where user_id = v_uid`). **Không** có rủi ro vượt quyền, lộ chéo người dùng hay chèn SQL. (Ghi chú phụ: `validateBulkCardAction` cũng chấp nhận `targetDeckId: 'all'` giống `S-15`; an toàn vì `getDeck('all')` / `exists` trả `404` trừ khi backup JSON thủ công đặt `deck.id = 'all'`.)
- **Khắc phục đề xuất (tùy chọn)**: Nếu muốn loại bỏ hoàn toàn tin cậy timestamp phía client khi gọi RPC trực tiếp, có thể bỏ tham số `p_now` và luôn dùng `floor(extract(epoch from clock_timestamp()) * 1000)::bigint` bên trong RPC (không cần thiết trong phạm vi 2B vì không có tác động liên người dùng).

### 3. Mục chủ đích giữ nguyên / hoãn (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi Giai đoạn 2B) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major nằm ngoài phạm vi (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-06` / `R2-09` | Low / P3 | `src/core/excel.ts` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (đã chặn kế thừa prototype và `sheets` là `Map`), không bổ sung kiểm tra `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng thành dịch vụ đa người dùng trên Internet. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi Giai đoạn 2B) |
| `S-13` | Info | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; không khớp giả đáp án đúng và rủi ro giả mạo hiển thị khi tự học SRS nằm ngoài phạm vi. | `docs/SECURITY_AUDIT.md` (Gói A) & `docs/PLAN.md` §2.4 |
| `S-14` | Low | 2 inline `style={{ backgroundColor: seg.fill }}` trong `StudyInsights.tsx` chỉ dùng CSS var tĩnh (0 injection); chủ đích hoãn khỏi Giai đoạn 2B. | Chỉ đạo trực tiếp của Project Owner (`docs/PLAN.md` §1, mục Giai đoạn 2B) |
| `S-15` | Info | `validateId()` cho phép giá trị dự trữ `'all'` trong backup JSON thủ công / `targetDeckId` (0 rủi ro auth/RLS/cross-user; `createDeck` luôn sinh `deck-${randomUUID()}`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A) / YAGNI |
| `S-16` | Info | `bulk_cards_tx` nhận `p_now` nếu caller xác thực gọi trực tiếp PostgREST RPC (chỉ ảnh hưởng thẻ của chính caller; API route luôn dùng server `Date.now()`). | Ghi nhận bổ sung đợt Giai đoạn 2B / YAGNI |
| `R1J-06` | P2 | `review_logs.deck_id` giữ bộ thẻ cũ sau `moveToDeck` (khớp hành vi `updateCard({ deckId })` hiện hữu; không gây rò rỉ chéo người dùng do cùng `v_uid`, nhưng xóa bộ thẻ cũ sẽ cascade log của thẻ đã chuyển). | Thiết kế schema hiện hữu (`20261224000000_init_aeromech_schema.sql:52`, `src/server/db.ts:73`) |
| `R1J-07..R1J-11` | P3 | Nhánh `!isThemeChange` bypass `queue.runBarrier` (UI luôn gửi 7 trường), pattern `SettingsModal` & tránh tự phát âm bất ngờ khi đóng modal, nút `Đặt lại SRS` đơn lẻ giữ hành vi cũ, phân tầng `ToastHost` `z-[60]`, chưa có DOM test/browser `MAN-2B` (giới hạn CLI). | `docs/REVIEW_ROUND_1.md` §3 & `docs/REVIEW_ROUND_2.md` §4 |
| `R2J-04..R2J-06` | P3 | Anti-spam `lastAutoPlayedKeyRef` khi quay lại `Theo thẻ`, nhánh test 2A→2B đã kiểm chứng `:memory:` probe, và khóa bộ lọc khi `bulkBusy`. | `docs/REVIEW_ROUND_2.md` §4 / YAGNI |

*(Nhắc nhở triển khai từ `docs/PLAN.md` §4.4: migration `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql` là **additive**, cần **áp dụng trên Supabase Postgres TRƯỚC** khi push mã nguồn Giai đoạn 2B lên production.)*


---

## Kiểm toán bổ sung — 2026-12-27 (Đổi tên dự án sang TechLex)

- **Ngày thực hiện**: 2026-12-27 (sau khi hoàn tất Vòng 1 `APPROVE` với `0` mục cần hành động và Vòng 2 `APPROVE` với `0` mục cần hành động).
- **Phạm vi**: Toàn bộ **15 tệp đổi tên** (`package.json`, `package-lock.json`, `AGENTS.md`, `changes/README.md`, `scripts/generate-template-xlsx.mjs`, `src/app/api/backup/route.ts`, `src/app/layout.tsx`, `src/components/AppHeader.tsx`, `src/components/LexiconApp.tsx`, `src/components/LoginForm.tsx`, `src/components/SettingsModal.tsx`, `src/core/excel.ts`, `tests/api-integration.test.ts`, `tests/excel.test.ts`, cùng `public/mau-nhap-the-huong-dan.xlsx` sinh lại), đối chiếu `src/server/http.ts`, `src/utils/download.ts`, `npm audit --omit=dev --json`, `.next/static` và `git status --short`. Chỉ đọc mã nguồn — chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md`.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt Đổi tên sang TechLex)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **0** *(không phát sinh lỗ hổng hay hồi quy bảo mật nào)*.

### 1. Kết quả kiểm chứng bảo mật chuyên sâu

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. `Content-Disposition` & tên tệp backup/sheet** (`src/app/api/backup/route.ts:16,22`, `src/components/SettingsModal.tsx:117–120`, `src/core/excel.ts:210–211`) | **PASS** | `GET /api/backup` xuất `techlex-backup-${getLocalDateKey(now)}.json` qua `makeContentDisposition()` kèm `Content-Type: application/json; charset=utf-8`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`. Probe Node (`esbuild` in-memory): `makeContentDisposition('techlex-backup-2026-12-27.json')` → `attachment; filename="techlex-backup-2026-12-27.json"; filename*=UTF-8''techlex-backup-2026-12-27.json`; payload CRLF/quote `'techlex-backup-\r\nX-Inject:1".json'` → `attachment; filename="techlex-backup--X-Inject-1.json"; filename*=UTF-8''techlex-backup-%20X-Inject%201.json`. `SettingsModal.tsx` gọi `triggerDownloadFromUrl('/api/backup', ...)` qua `sanitizeBrowserFilename()` (`techlex-backup-2026-12-27.json`), dùng Blob URL với `rel = 'noopener'` và `URL.revokeObjectURL`. `src/server/http.ts` và `src/utils/download.ts` không đổi so với `HEAD`. `sanitizeSheetName()` fallback đổi `'AeroMech'` → `'TechLex'` (bắt đầu bằng `'T'`, dài `7 <= 31`, 0 ký tự cấm). |
| **2. Kiểm toán ZIP/XML `public/mau-nhap-the-huong-dan.xlsx`** (`15,671` bytes, 11 entry ZIP) | **PASS** | Giải nén trực tiếp từng entry qua `zlib.inflateRawSync` và quét bằng SheetJS (`cellFormula: true, cellHTML: true, bookVBA: true, cellNF: true`): **0 công thức** (`formulaCells: 0`, `0` thẻ `<f[\s>/]`, `0` ô bắt đầu bằng `= + - @ \t \r \n`), **0 VBA/macro** (`hasVba: false`, không có `vbaProject`/`.bin`/`macrosheets`/`activeX`/`ole`/`comments`/`drawings`/`calcChain`), **0 hyperlink** (`hyperlinkCells: 0`, `0` thẻ `<hyperlink`), **0 tham chiếu ngoài** (`0` `TargetMode="External"`, `0` `externalLink`/`externalReference`, `0` DDE/OLE/webQuery/URL ngoài namespace OOXML). `<definedName>` duy nhất trong `xl/workbook.xml` là `_xlnm._FilterDatabase` nội bộ cho AutoFilter (`'Nhập thẻ tại đây'!$A$1:$I$4`). Diff từng ô so với `HEAD`: chỉ đổi đúng 2 ô **`Hướng dẫn!A1`** (`... — AEROMECH LEXICON` → `... — TECHLEX`) và **`Hướng dẫn!B9`** (`Mở AeroMech Lexicon → ...` → `Mở TechLex → ...`); `docProps/app.xml` & `core.xml` có `0` `aeromech`/`techlex`. `public/mau-tu-vung-co-khi-hang-khong.xlsx`, `scripts/generate-sample-xlsx.mjs` và `supabase/migrations/` không thay đổi. |
| **3. `package.json`, `package-lock.json` & `npm audit --omit=dev --json`** | **PASS** | `package.json`: chỉ đổi 2 key `['name', 'description']` (`aeromech-lexicon` → `techlex`; `AeroMech Lexicon` → `TechLex`). `package-lock.json`: chỉ đổi top-level `['name']` và `packages[""].name` (`287` entry; **0** thay đổi dependency, version hay integrity hash). `node_modules/xlsx` giữ nguyên `0.20.3`, `resolved: "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"`, integrity `sha512-...` đầy đủ. `npm audit --omit=dev --json` (chỉ đọc, không chạy `npm audit fix`): exit **`0`**, **0 vulnerabilities** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`) trên **89** prod dependencies (`149` dev, `131` optional, `286` total). Cảnh báo dev-only `S-04` không đổi. |
| **4. `AGENTS.md` §5 & 2 block Next.js tự sinh** | **PASS** | So khớp byte-for-byte với `HEAD`: `## 5. Quy tắc Lưu trữ & Bảo mật` khớp 100% (`len: 1490`); `<!-- BEGIN:nextjs-agent-rules -->`..`END` khớp 100% (`len: 674`); `<!-- BEGIN:nextjs-agent-upgrade -->`..`END` khớp 100% (`len: 347`); toàn bộ nội dung từ `Cả 7 subagent` đến EOF khớp 100% (`len: 25257`). Chỉ sửa dòng `2`, `5`, `7` (giữ tên thư mục gốc vật lý `AeroMech Lexicon`), `8`. |
| **5. Secrets, XSS/DOM sinks, phạm vi tệp & build hygiene** | **PASS** | Quét toàn bộ `29` dòng thêm trong diff 14 file văn bản và quét toàn bộ `src/`: **0** kết quả cho `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.`, và **0** mẫu secret (`AKIA`, `AIza`, `sk-`, JWT `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`/`secret` gán cứng). `git status --short`: đúng `15` tệp đổi tên + `3` tài liệu quy trình (`docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`), **0** tệp untracked hay sửa ngoài ý muốn. `.next/static`: **0** source map `.map`. `git ls-files data/`: trống. `public/` chỉ có đúng 2 tệp `.xlsx` mẫu. |

### 2. Mục chủ đích giữ nguyên / hoãn (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi đổi tên) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major ngoài phạm vi (`package-lock.json` không đổi dependency). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-06` / `R2-09` | Low / P3 | `src/core/excel.ts` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (đã chặn kế thừa prototype và `sheets` là `Map`), không bổ sung kiểm tra `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng thành dịch vụ đa người dùng trên Internet. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi đổi tên) |
| `S-13` | Info | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; không khớp giả đáp án đúng và rủi ro giả mạo hiển thị tự học SRS nằm ngoài phạm vi. | `docs/SECURITY_AUDIT.md` (Gói A) & `docs/PLAN.md` |
| `S-14` | Low | 2 inline `style={{ backgroundColor: seg.fill }}` trong `StudyInsights.tsx` chỉ dùng CSS var tĩnh (0 injection); tiếp tục hoãn ngoài phạm vi đổi tên. | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A / 2B) & phạm vi `docs/PLAN.md` |
| `S-15` | Info | `validateId()` cho phép giá trị dự trữ `'all'` trong backup JSON thủ công / `targetDeckId` (0 rủi ro auth/RLS/cross-user; `createDeck` luôn sinh `deck-${randomUUID()}`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A) / YAGNI |
| `S-16` | Info | `bulk_cards_tx` nhận `p_now` nếu caller xác thực gọi trực tiếp PostgREST RPC (chỉ ảnh hưởng thẻ của chính caller; API route luôn dùng server `Date.now()`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2B) / YAGNI |
| `R1K-01` | Chủ đích giữ nguyên | `AGENTS.md:7` giữ `` `AeroMech Lexicon` `` phản ánh tên thư mục vật lý hiện tại trên ổ đĩa. | `docs/PLAN.md` §2A, §4.4 |
| `R1K-02` | Chủ đích giữ nguyên | Các mục cũ trong `docs/*`, `CHANGELOG.md`, `changes/2026-*.md`, `changes/README.md:22` là hồ sơ lịch sử — không viết lại lịch sử. | `docs/PLAN.md` §2B |
| `R1K-03` | Chủ đích giữ nguyên | Tên tệp và comment dòng 1 của 3 migration SQL đã áp dụng (`supabase/migrations/20261224000000_init_aeromech_schema.sql`, `20261225000000_*`, `20261227000000_*`) — cấm sửa/đổi tên. | `docs/PLAN.md` §2B |
| `R1K-04` | Chủ đích giữ nguyên | Đường dẫn SQLite `data/lexicon.db` (`src/server/db.ts:94`) giữ nguyên tránh tạo DB rỗng mới làm mất dữ liệu cục bộ. | `docs/PLAN.md` §2B |
| `R1K-05` | Chủ đích giữ nguyên | `THEME_COOKIE_NAME = 'lexicon_theme'` (`src/core/types.ts:306`) giữ nguyên tránh mất tùy chọn giao diện Sáng/Tối. | `docs/PLAN.md` §2B |
| `R1K-06` | Chủ đích giữ nguyên | Prefix `seed-aero-*` (`src/core/seed.ts:239`) giữ nguyên để bảo toàn tính lũy đẳng re-seed và khóa ngoại. | `docs/PLAN.md` §2B |
| `R1K-07` | Chủ đích giữ nguyên | Tên/URL 2 file `.xlsx` mẫu và `scripts/generate-sample-xlsx.mjs` giữ nguyên bảo toàn liên kết tải (`mau-tu-vung-co-khi-hang-khong.xlsx` có `0` `aeromech`, `0` công thức). | `docs/PLAN.md` §2B |
| `R1K-08` | Chủ đích giữ nguyên | Định danh TypeScript / animation / fallback nội bộ (`LexiconApp`, `useLexiconApi`, `LexiconRepository`, `layoutId`, fallback `'lexicon-export'`, tiền tố thư mục tạm test `aeromech-*`) không lộ ra UI. | `docs/PLAN.md` §2B |
| `R1K-09` | Chủ đích giữ nguyên | `tests/auth-email-confirm.test.ts` giữ `https://aeromech-lexicon.vercel.app` khớp tên miền Vercel live hiện tại. | `docs/PLAN.md` §2B, §4.2 |
| `R1K-10` | Chủ đích giữ nguyên | Phụ đề chuyên ngành `Cơ khí & Hàng không SRS` / `Mechanical & Aerospace Engineering` giữ nguyên theo yêu cầu chỉ đổi tên thương hiệu. | `docs/PLAN.md` §1 |
| `R1K-11` | Hoãn / Ngoài phạm vi | Đổi tên GitHub remote, Vercel project/subdomain & Supabase Auth Site/Redirect URLs, tên dự án Supabase, và thư mục cục bộ là thao tác thủ công tùy chọn ngoài repo. | `docs/PLAN.md` §4 |
| `R1K-12` | Hoãn (giới hạn CLI) | Kiểm chứng trực quan trình duyệt thật `REN-06` trên `/` và `/login` Sáng/Tối nằm ngoài môi trường CLI không headless browser. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R2K-01` | Info (không chặn) | `tests/api-integration.test.ts:485` dùng `toContain('techlex-backup-')` khớp `REN-01` (route vẫn định dạng `YYYY-MM-DD.json` qua `getLocalDateKey`). | `docs/PLAN.md` §5 (`REN-01`) / YAGNI |
| `R2K-02` | Cosmetic (không chặn) | Cụm `<nav>` ở `AppHeader.tsx` (`1440px`) dịch trái nhẹ ~36px do nhãn `TechLex` hẹp hơn; không tràn/cắt chữ, không rủi ro bảo mật. | `docs/REVIEW_ROUND_2.md` §4 / YAGNI |
| `R2K-03` | Pre-existing (không chặn) | SheetJS CE không ghi `wrapText` cho `Hướng dẫn!B9` (đã ngắn hơn 9 ký tự so với `HEAD`); thuần hiển thị. | Giới hạn SheetJS CE / ngoài phạm vi |
| `R2K-04` | Pre-existing (không chặn) | `SettingsModal.tsx:119` và `src/app/api/backup/route.ts:16` gọi `Date.now()` riêng biệt nên sát `00:00` có thể lệch 1 ngày tên file; không ảnh hưởng dữ liệu hay khôi phục. | Hành vi sẵn có / ngoài phạm vi |


---

## Kiểm toán bổ sung — 2026-12-27 (Rút gọn title trang thành TechLex)

- **Ngày thực hiện**: 2026-12-27 (sau khi hoàn tất Vòng 1 `APPROVE` với `0` mục cần hành động và Vòng 2 `APPROVE` với `0` mục cần hành động).
- **Phạm vi**: `git diff -- src/app/layout.tsx` (đổi 1 dòng literal `metadata.title`: `'TechLex — Cơ khí & Hàng không SRS'` → `'TechLex'`), xác minh không đổi `next.config.ts`, `package.json`, `package-lock.json`, `src/proxy.ts`, `AGENTS.md`, cùng `npm audit --omit=dev --json` (chỉ đọc) và `.next/static`. Chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md` (giữ nguyên toàn bộ các phần trước).
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt này)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **0** *(không phát sinh lỗ hổng hay hồi quy bảo mật nào)*.

### 1. Kết quả kiểm chứng bảo mật

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **Diff & XSS / DOM sinks** (`src/app/layout.tsx:8`) | **PASS** | `git diff -- src/app/layout.tsx` chỉ đổi 1 dòng: `-  title: 'TechLex — Cơ khí & Hàng không SRS',` → `+  title: 'TechLex',` (literal chuỗi tĩnh, React/Next.js tự escape khi render `<title>`). Quét tĩnh `src/app/layout.tsx`: **0** kết quả cho `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `target="_blank"`, `<script`, `localStorage`, `sessionStorage`, `document.cookie`, `@ts-ignore`, `@ts-expect-error`, `: any`, `as any`, `as unknown as`, `console.`, và **0** mẫu secret (`AKIA`, `AIza`, `sk-`, `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`, `secret`). |
| **CSP / HTTP Headers / Cookie SSR** | **PASS** | `git diff --exit-code -- next.config.ts package.json package-lock.json src/proxy.ts AGENTS.md` trả exit **`0`** (không thay đổi). Trong `src/app/layout.tsx`, giữ nguyên `metadata.description` (`:9–10`), `katex.min.css` (`:3`), Google Fonts `<link>` (`:25–30`), **0** inline `<script>`, và logic SSR cookie `THEME_COOKIE_NAME` (`'lexicon_theme'`, `await cookies()`, so khớp `=== 'dark'` tại `:18–23`). |
| **Dependency Audit** (`npm audit --omit=dev --json`) | **PASS** | Chỉ đọc, exit **`0`**: **0 vulnerabilities** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`) trên **89** prod dependencies (`149` dev, `131` optional, `286` total). `package-lock.json` giữ nguyên `xlsx@0.20.3` từ `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. Cảnh báo dev-only `S-04` không đổi. |
| **Phạm vi tệp & Build Hygiene** | **PASS** | `git status -s` chỉ gồm 4 tệp tracked đã sửa (`docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `src/app/layout.tsx`; **0** tệp untracked). `.next/static`: **0** source map `.map`. `git ls-files data/`: trống. |

### 2. Mục chủ đích giữ nguyên / hoãn (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `R1L-01` | Chủ đích giữ nguyên | Giữ nguyên `metadata.description` (`src/app/layout.tsx:9–10`) theo yêu cầu người dùng chỉ rút gọn `title` thành `TechLex`. | `docs/PLAN.md` §1 |
| `R1L-02` | Chủ đích giữ nguyên | Không thêm test riêng cho literal `metadata.title` 1 dòng (YAGNI); `tsc --noEmit` và `next build` đã xác nhận hợp lệ. | `docs/PLAN.md` §4.1 |
| `R1L-03` | Hoãn (giới hạn CLI) | Kiểm chứng trực tiếp `<title>TechLex</title>` trên server sống / trình duyệt cho `/` và `/login` nằm ngoài môi trường CLI không headless browser. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R2L-01` | Info (không chặn) | Dự án chưa có `src/app/not-found.tsx` tùy chỉnh nên `/_not-found` mặc định của Next.js 16 có thể dùng title 404 mặc định; ngoài phạm vi task (YAGNI). | `docs/REVIEW_ROUND_2.md` §3 |
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major ngoài phạm vi (`package-lock.json` không đổi). | `docs/SECURITY_AUDIT.md` & `docs/PLAN.md` |
| `S-06` / `R2-09` | Low / P3 | `src/core/excel.ts` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (đã chặn kế thừa prototype và `sheets` là `Map`), không bổ sung kiểm tra `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng dịch vụ đa người dùng trên Internet. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-13` | Info | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; không khớp giả đáp án đúng và rủi ro giả mạo hiển thị tự học SRS nằm ngoài phạm vi. | `docs/SECURITY_AUDIT.md` (Gói A) |
| `S-14` | Low | 2 inline `style={{ backgroundColor: seg.fill }}` trong `StudyInsights.tsx` chỉ dùng CSS var tĩnh (0 injection); tiếp tục hoãn ngoài phạm vi task. | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A / 2B) |
| `S-15` | Info | `validateId()` cho phép giá trị dự trữ `'all'` trong backup JSON thủ công / `targetDeckId` (0 rủi ro auth/RLS/cross-user; `createDeck` luôn sinh `deck-${randomUUID()}`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A) / YAGNI |
| `S-16` | Info | `bulk_cards_tx` nhận `p_now` nếu caller xác thực gọi trực tiếp PostgREST RPC (chỉ ảnh hưởng thẻ của chính caller; API route luôn dùng server `Date.now()`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2B) / YAGNI |



---

## Kiểm toán bổ sung — 2026-12-27 (Tự động tạo 2 loại thẻ còn lại chưa có)

- **Ngày thực hiện**: 2026-12-27 (sau khi hoàn tất Vòng 1 sửa `R1M-01..03` và Vòng 2 `APPROVE` với `0` mục cần hành động).
- **Phạm vi**: `AGENTS.md` §5, toàn bộ `git diff` (16 tệp code/test sửa), 3 tệp mới (`src/core/card-variants.ts`, `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql`, `tests/card-variants.test.ts`), cùng rà soát kết nối `src/server/http.ts`, `src/core/excel.ts`, `src/components/ToastHost.tsx`, `supabase/migrations/20261224000000_init_aeromech_schema.sql`, `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql`, `.next/static` và `npm audit --omit=dev --json` (chỉ đọc). Chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md`; không sửa `src/`, `tests/`, `supabase/`, `scripts/` hay `package.json`.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt này)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **3** (`S-17`, `S-18`, `S-19` — không phát sinh lỗ hổng cần sửa hay hồi quy bảo mật).

### 1. Bảng kiểm chứng bảo mật chuyên sâu

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. SQL Injection (SQLite & PL/pgSQL)** | **PASS** | SQLite (`src/server/repository.ts:629-684, 280-335`): `runInTransaction` (`BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`) dùng 100% prepared statements tham số hóa `?` (`SELECT DISTINCT card_type FROM cards WHERE deck_id = ? AND norm_term = ?`, `getDeck`, `writeCardInsert`). PL/pgSQL (`20261227010000_add_create_card_variants_rpc.sql`): quét từ khóa `\bexecute\b` chỉ trả đúng 2 dòng quyền `:282-283` (`revoke execute` / `grant execute`), **0** dynamic SQL. |
| **2. Supabase RLS & RPC privilege hygiene** | **PASS** *(Info `S-17`..`S-19`)* | `public.create_card_with_variants_tx(jsonb, jsonb)` khai báo `security invoker`, `set search_path = ''`, mọi hàm hệ thống đều `pg_catalog.*` (`jsonb_typeof`, `btrim`, `jsonb_array_length`, `jsonb_array_elements`, `pg_advisory_xact_lock`, `hashtextextended`, `chr`, `array_agg`, `to_jsonb`, `jsonb_build_array`, `jsonb_build_object`). Kiểm tra `auth.uid()` ngay đầu (`42501`), kiểm tra quyền sở hữu `public.decks` (`P0002` → `404`), và RLS `cards_insert_own` (`20261224000000_init_aeromech_schema.sql:122-129`) chặn kép `user_id = (select auth.uid())` + sở hữu bộ thẻ. `revoke execute ... from public, anon; grant execute ... to authenticated;` khớp đúng chữ ký `(jsonb, jsonb)`. Đủ 25 cột hiện hành sau `20261225000000` (không có `formula`/`example`/`notes`). |
| **3. Chống giả mạo `p_sibling_cards` & `tags` cap qua PostgREST** | **PASS** | RPC **bỏ qua toàn bộ** nội dung/`deckId`/`user_id`/`suspended`/timestamp/SRS gắn kèm trong `p_sibling_cards`, chỉ đọc `{ id, cardType }` (`<= 2` phần tử, không trùng `v_primary_id`/`v_primary_type` hay nhau, `cardType in ('basic','reverse','typed')`), chép toàn bộ nội dung từ biến `p_primary_card` đã kiểm tra (`:254-265`) và ghi cứng trạng thái SRS khởi tạo (`'new', 2.5, 0, 0, 0, 0, v_due_at, null`). `p_primary_card.tags` bị chặn kiểu `array`, `<= 20` phần tử, từng phần tử kiểu `string` và `char_length <= 60` (`22P02`). `user_id` trong JSON luôn bị bỏ qua (chỉ dùng `v_uid`). |
| **4. CSRF/Origin, JSON Body Cap & Bounded Fan-out** | **PASS** | `POST /api/cards` (`src/app/api/cards/route.ts:75-100`) giữ nguyên thứ tự `assertSameOrigin(request)` (`403`) → `readJsonBody(request, MAX_JSON_BODY_BYTES)` (`413`/`400`, streaming cap `64 KB` trong `src/server/http.ts:94-156`) → `validateCardCreate(body.value)` (`400`, strict `typeof === 'boolean'` cho `autoCreateMissingTypes`) → repository. Giới hạn ghi cứng tối đa **3 dòng/request** (1 chính + tối đa 2 anh em) trên cả SQLite và Postgres RPC. `PATCH /api/cards/[id]` không đổi và không tự tạo thẻ anh em (`API-I09`). |
| **5. Prototype Pollution** | **PASS** | `parseJsonSafe()` (`src/core/validation.ts:127-147`) loại bỏ `__proto__`, `constructor`, `prototype` qua reviver; `validateCardCreate` gọi `isPlainObject` + `hasDangerousObjectKey` (lặp, `WeakSet`, `MAX_OBJECT_DEPTH = 32`). `src/core/card-variants.ts` dùng `Map<CardType, string>` và `Set<CardType>`. `mapPgCreateCardVariantsResult` (`src/server/supabase-mappers.ts:386-419`) kiểm tra object không `null`/không mảng, map các key cố định qua `mapPgCardRow` và lọc `skippedTypes` bằng `VALID_CARD_TYPES`. `CardFormModal.tsx` dùng `Map` cho nhãn và union tĩnh cho `CARD_TYPE_ICONS` (`S-12`). |
| **6. XSS & Toast Safety** | **PASS** | Quét tĩnh 14 tệp `src/` chạm tới + migration mới: **0** hit cho `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.`. `ToastHost.tsx:51` render `{toast.message}` dạng React text node thuần; `CardFormModal.tsx:271-278` render mô tả Switch dạng React text node thuần. |
| **7. Formula Injection** | **PASS** | `src/core/excel.ts` **không đổi** (`git diff` rỗng). Các thẻ anh em tự tạo là dòng `cards` tiêu chuẩn nên đi qua đúng `exportDeckToXlsxBytes()` (`:830-862`) và `sanitizeSpreadsheetCell()` (`:58-69`, trung hòa `= + - @ \t \r \n`, fullwidth `＝＋－＠−`, khoảng trắng đầu, `\u0000-\u001f`, `\u200b-\u200f`, `\ufeff`). |
| **8. Rò rỉ thông báo lỗi** | **PASS** | `toErrorResponse()` (`src/server/http.ts:43-51`) chỉ trả `AuthRequiredError.message` (`401`), `RepositoryError.message` hoặc chuỗi tiếng Việt mặc định (`500`). `mapSupabaseError()` (`src/server/supabase-mappers.ts:357-384`) ánh xạ `42501`, `P0002`, `PGRST116`, `23505`, `22P02`, `23514`, `23503`, `23502` sang thông báo tiếng Việt chung — **0** lộ SQL, tên constraint, stack trace hay đường dẫn máy chủ. |
| **9. Secrets, Dependencies & Source Maps** | **PASS** | Quét mẫu secret (`AKIA`, `AIza`, `sk-`, JWT `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`/`secret` gán cứng) trên 14 tệp `src/` + migration mới: **0** hit. `package.json` và `package-lock.json` không đổi (`xlsx@0.20.3` CDN chính thức giữ nguyên). `npm audit --omit=dev --json` exit **`0`**: **0 vulnerabilities** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`) trên **89** prod deps (`149` dev, `131` optional, `286` total). `.next/static`: **0** tệp `.map` (`MAP_CHECK=DONE`). |

### 2. Ghi nhận mới (`S-17`..`S-19` — Info)

- **`S-17` [Info] — `p_primary_card.normTerm` và timestamp khi gọi trực tiếp PostgREST RPC** (`supabase/migrations/20261227010000_add_create_card_variants_rpc.sql:67, 84-86, 152-164`):
  - Người dùng đã xác thực gọi thẳng PostgREST RPC (bỏ qua `/api/cards`) có thể truyền `normTerm` không khớp `normalizeForCompare(term)` (vẫn chặn rỗng và `<= 2000` ký tự) hoặc truyền `createdAt`/`updatedAt`/`srs.dueAt` là số nguyên `bigint` tùy ý (âm hoặc quá xa trong tương lai; số thập phân/tràn phạm vi bị bắt và trả `22P02`). Chỉ ảnh hưởng dữ liệu thuộc chính `auth.uid()` của caller (không có rủi ro chéo người dùng, tương đồng `S-16` và `R1M-07`).
- **`S-18` [Info] — Khóa `pg_advisory_xact_lock` dùng băm 64-bit toàn cụm** (`supabase/migrations/20261227010000_add_create_card_variants_rpc.sql:216-221`):
  - `pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text || pg_catalog.chr(31) || v_deck_id || pg_catalog.chr(31) || v_norm_term, 0))` dùng khóa tư vấn 64-bit toàn cụm Postgres với hàm băm không mật mã (`seed = 0`). Đụng độ ngẫu nhiên rất khó (`~2^-64`); va chạm có chủ đích nhắm vào nạn nhân đòi hỏi biết trước UUID `user_id` + `deck_id` và tìm preimage 64-bit. Ngoài ra PostgREST đóng gói mỗi RPC trong 1 giao dịch HTTP ngắn (không giữ khóa xuyên request), nên tác động tối đa chỉ là tuần tự hóa tức thời cấp ms — **0** lộ dữ liệu hay ghi chéo tenant.
- **`S-19` [Info] — `23505` trên khóa chính toàn cục `public.cards.id`** (`supabase/migrations/20261224000000_init_aeromech_schema.sql:19`, `20261227010000_add_create_card_variants_rpc.sql:229-265`):
  - Vì `public.cards.id` là `primary key` toàn cục, caller gọi thẳng PostgREST RPC bằng `id` trùng thẻ của người dùng khác sẽ gặp `23505` (được `mapSupabaseError` chuyển thành `409 'Dữ liệu bị trùng lặp mã định danh. Vui lòng thử lại.'`, không lộ tên constraint hay dữ liệu thẻ). Qua API `/api/cards`, ID luôn sinh bằng `card-${randomUUID()}` (122 bit entropy) nên không thể đoán hay va chạm thực tế. Đồng nhất với thiết kế hiện hữu của `createCard`.

*(Nhắc nhở triển khai từ `docs/PLAN.md` §4.3: khi chạy chế độ Supabase, áp dụng migration additive `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql` **TRƯỚC** khi deploy mã nguồn ứng dụng gọi RPC `create_card_with_variants_tx`.)*

### 3. Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng); nâng cấp major ngoài phạm vi (`package-lock.json` không đổi). | `docs/SECURITY_AUDIT.md` & `docs/PLAN.md` |
| `S-06` / `R2-09` | Low / P3 | `src/core/excel.ts` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (đã chặn kế thừa prototype và `sheets` là `Map`), không bổ sung kiểm tra `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng dịch vụ đa người dùng trên Internet. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-12` | Info | `CARD_TYPE_ICONS[opt.value]` (`CardFormModal.tsx:35`) tra cứu object bằng union tĩnh `CardType` nội bộ, không nhận khóa từ dữ liệu người dùng. | `docs/SECURITY_AUDIT.md` (ghi nhận an toàn) |
| `S-13` | Info | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; không khớp giả đáp án đúng và ngoài phạm vi. | `docs/SECURITY_AUDIT.md` (Gói A) |
| `S-14` | Low | 2 inline `style={{ backgroundColor: seg.fill }}` trong `StudyInsights.tsx` chỉ dùng CSS var tĩnh (0 injection); tiếp tục hoãn ngoài phạm vi task. | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A / 2B) |
| `S-15` | Info | `validateId()` cho phép giá trị dự trữ `'all'` trong backup JSON thủ công / `targetDeckId` (0 rủi ro auth/RLS/cross-user; `createDeck` luôn sinh `deck-${randomUUID()}`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A) / YAGNI |
| `S-16` | Info | `bulk_cards_tx` nhận `p_now` nếu caller xác thực gọi trực tiếp PostgREST RPC (chỉ ảnh hưởng thẻ của chính caller; API route luôn dùng server `Date.now()`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2B) / YAGNI |
| `S-17` | Info | Direct PostgREST RPC `create_card_with_variants_tx` tin `normTerm` và `bigint` timestamps đã kiểm tra biên (chỉ ảnh hưởng thẻ của chính caller; API route luôn tính `normalizeForCompare` và `Date.now()`). | Ghi nhận mới đợt này / `docs/PLAN.md` §4.3 |
| `S-18` | Info | `pg_advisory_xact_lock(hashtextextended(..., 0))` dùng hash 64-bit toàn cụm (rủi ro đụng độ không đáng kể, không giữ khóa xuyên request trên PostgREST, 0 lộ/ghi chéo tenant). | Ghi nhận mới đợt này / YAGNI |
| `S-19` | Info | `public.cards.id` là PK toàn cục nên direct PostgREST RPC đoán trùng ID nhận `409` chung (`23505`, không lộ dữ liệu); API route dùng `randomUUID()` 122 bit. | Thiết kế schema hiện hữu (`20261224000000`) |
| `R1M-04` | P3 / Chủ đích giữ nguyên | Lặp 3 dòng `CARD_TYPE_LABEL_MAP` và dư `className="shrink-0"` trên `Switch` (`CardFormModal.tsx:32-34, 285`); giữ diff gọn, 0 rủi ro bảo mật. | YAGNI / `docs/REVIEW_ROUND_1.md` |
| `R1M-05` | P3 / Mẫu sẵn có | `useLexiconApi.ts` gọi `await refreshBootstrap()` sau `POST /api/cards` `201` (nếu lỗi và user gửi lại với toggle ON sẽ vào Case D); đồng nhất các mutation hiện hữu. | Kiến trúc `useLexiconApi` (`docs/REVIEW_ROUND_1.md`) |
| `R1M-06` | P3 / Mẫu sẵn có | `CardFormModal.tsx` không disable inputs/`Switch` khi `busy === true`; đồng nhất dòng `card-suspended` và toàn bộ modal. | Mẫu UI hiện hữu (`docs/REVIEW_ROUND_1.md`) |
| `R1M-07` | Chủ đích thiết kế | Nhận `normTerm` chuẩn hóa JS để giữ nhất quán NFC tiếng Việt và không thêm `UNIQUE (deck_id, norm_term, card_type)` để cho phép Case D. | `docs/PLAN.md` §4.3 & §7 |
| `R1M-08` | Ngoài phạm vi | `PATCH /api/cards/[id]`, `StudySession.tsx`, `POST /api/import/commit`, `POST /api/cards/bulk`, seed/backup/restore, phương thức `createCard` cũ, và các `<Label>` đã duyệt trong `CardFormModal.tsx` giữ nguyên. | `docs/PLAN.md` §5.2 & §7 |
| `R1M-09` | Hoãn (giới hạn CLI) | Kiểm thử trình duyệt thật `MAN-VAR` (`375px`/`1440px`, Sáng/Tối) và chạy RPC `create_card_with_variants_tx` trên Postgres sống (kể cả đua advisory lock) nằm ngoài môi trường CLI. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R2M-01` | Info (không chặn) | `useLexiconApi.ts:428-443` chưa lọc từng phần tử `null`/không phải object trong `data.createdCards` từ phản hồi client (API thật luôn trả object `Card` hợp lệ). | `docs/REVIEW_ROUND_2.md` §4 |
| `R2M-02` | Info (không chặn) | RPC `:134-135` chưa chặn tag rỗng/chỉ khoảng trắng (`""`, `"   "`) qua direct PostgREST; API `/api/cards` đã loại bỏ và `parseTagsArray` lọc khi đọc (vẫn bị chặn `<= 20 × 60` ký tự). | `docs/REVIEW_ROUND_2.md` §4 |
| `R2M-03` | Info (không chặn) | Lệch biên cực hiếm Unicode giãn độ dài (`'\u0130'.repeat(1001)` có `normTerm.length = 2002`): SQLite cho qua, RPC Postgres trả `400`; không ảnh hưởng đầu vào thực tế. | `docs/REVIEW_ROUND_2.md` §4 |
| `R2M-04` | Info (không chặn) | Các assertion test tăng cường tùy chọn cho `REP-12`, `API-I09`, `SUP-02`, `VAL-08` nằm ngoài ma trận bắt buộc `docs/PLAN.md` §9. | `docs/REVIEW_ROUND_2.md` §4 / YAGNI |


---

## Kiểm toán bổ sung — 2026-12-27 (Xóa definitionEn, KaTeX & chuẩn hóa 8 cột)

- **Ngày thực hiện**: 2026-12-27 (sau khi hoàn tất Vòng 1 `APPROVE` `R1N-*` và Vòng 2 `APPROVE` `R2N-*` với `0` mục cần hành động).
- **Phạm vi**: Diff gỡ bỏ `definitionEn`, `katex`/`@types/katex`, `src/core/math.ts`, `src/components/MathText.tsx`, `tests/math.test.ts` trên `package.json`, `package-lock.json`, `src/app/{layout.tsx,globals.css}`, `src/core/{types,seed,validation,excel}.ts`, `src/server/{db,repository,supabase-mappers,supabase-repository}.ts`, `supabase/migrations/20261227020000_drop_definition_en.sql`, `src/components/{CardFormModal,StudySession,CardBrowser,ImportWizard}.tsx`, `scripts/generate-{sample,template}-xlsx.mjs`, 2 file tái sinh `public/*.xlsx`, và `AGENTS.md` (cùng xác minh không đổi `next.config.ts`, `src/server/http.ts`, `src/proxy.ts`, `src/components/ui/textarea.tsx`, `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql`, quét `.next/static`, secrets, và `npm audit --omit=dev --json`). Chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md`; giữ nguyên toàn bộ lịch sử trước đó và không sửa bất kỳ tệp mã nguồn, test, migration, script, tài sản hay `package.json` nào.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt này)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **3** (`S-20`, `S-21`, `S-22` — không phát sinh lỗ hổng cần sửa hay hồi quy bảo mật).
- **Bề mặt tấn công được loại bỏ**: **`S-05` (Low — KaTeX macro/matrix expansion) → ĐÃ KHÉP KÍN / LOẠI BỎ HOÀN TOÀN** do đã gỡ `katex`, `@types/katex`, `commander` (transitive), `src/core/math.ts` và `src/components/MathText.tsx`.

### 1. Bảng kiểm chứng bảo mật chuyên sâu

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. Gỡ dependency & supply-chain (`package.json`, `package-lock.json`, `npm audit --omit=dev --json`)** | **PASS** | `package.json` và `package-lock.json` (`0` dòng thêm mới): đã gỡ sạch `katex` (`dependencies`), `@types/katex` (`devDependencies`), và `commander` (transitive). Xác nhận `Test-Path`/Node `existsSync = false` cho `src/core/math.ts`, `src/components/MathText.tsx`, `tests/math.test.ts`. `xlsx@0.20.3` giữ nguyên `resolved: "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"` kèm integrity `sha512-...`. **`npm audit --omit=dev --json`**: exit **`0`**, **0 vulnerabilities** (`critical: 0`, `high: 0`, `moderate: 0`, `low: 0`, `info: 0`) trên **87** prod dependencies (`148` dev, `131` optional, `283` total — giảm từ `89` prod / `149` dev / `286` total). `npm audit --json` (gồm dev): exit `1`, giữ nguyên **3** gói `dev: true` của `S-04` (`@vitest/mocker`, `tinypool`, `vitest`; `critical: 2`, `moderate: 1`). |
| **2. SQL Injection (SQLite & PL/pgSQL)** | **PASS** | SQLite (`src/server/db.ts`, `src/server/repository.ts`): seed `INSERT` **23/23 `?`**, `insertCardStmt` **23/23 `?`**, `updateCardContentStmt` **14 `?`** (100% prepared statements tham số hóa, không nối chuỗi giá trị người dùng). `LEGACY_DROPPED_CARD_COLUMNS = ['formula', 'example', 'notes', 'definition_en'] as const` là allowlist cứng bất biến; vòng lặp `migrateLegacySchema` chỉ dùng giá trị hằng `colName` khi `cols.some((col) => col.name === colName)`. PL/pgSQL (`supabase/migrations/20261227020000_drop_definition_en.sql`): quét `\bexecute\b` chỉ trả đúng 2 dòng quyền `:558` (`revoke execute`) và `:566` (`grant execute`); **0** dynamic SQL, **0** `SECURITY DEFINER`, **0** `definition_en`/`definitionEn` trong thân hàm (chỉ có comment dòng `1, 2, 5` và `drop column if exists definition_en` dòng `7`). |
| **3. Supabase RLS & RPC privilege hygiene (cả 5 RPC trong `20261227020000`)** | **PASS** *(Info `S-20`, `S-21`)* | Cả **5/5** RPC (`ensure_seeded_tx(jsonb, jsonb)`, `commit_import_tx(jsonb, text, jsonb, jsonb)`, `restore_backup_tx(jsonb, jsonb, jsonb, jsonb)`, `reset_seed_tx(jsonb, jsonb)`, `create_card_with_variants_tx(jsonb, jsonb)`) đều khai báo `security invoker`, `set search_path = ''`, **`5/5`** bọc `(select auth.uid())` và ném `42501` nếu `null`, **`0`** lời gọi chưa schema-qualify cho cả 11 hàm `pg_catalog.*` (`jsonb_typeof`, `btrim`, `jsonb_array_length`, `jsonb_array_elements`, `pg_advisory_xact_lock`, `hashtextextended`, `chr`, `array_agg`, `to_jsonb`, `jsonb_build_array`, `jsonb_build_object`). Cả **6/6** lệnh `insert into public.cards` khớp đúng **24 cột = 24 biểu thức** (loại bỏ `definition_en`). Diff chuẩn hóa `restore_backup_tx` so với `20261227000000_add_speech_and_bulk_rpc.sql` cho `exact parity: true` (**4** tham chiếu `auto_play_audio` + **4** tham chiếu `speech_rate` giữ nguyên đầy đủ). Diff `create_card_with_variants_tx` so với `20261227010000_add_create_card_variants_rpc.sql` chỉ bỏ `v_definition_en`, block validate `definitionEn`, và cột `definition_en` ở 2 câu INSERT — giữ nguyên `pg_advisory_xact_lock`, cap `tags` (`> 20` phần tử / `char_length > 60`), kiểm tra quyền sở hữu `decks` (`P0002`), và sao chép nội dung anh em từ biến đã kiểm tra. `revoke execute ... from public, anon; grant execute ... to authenticated;` khớp đủ 5 chữ ký hàm. |
| **4. Kiểm toán ReDoS cho regex `meaningVi` (`src/core/excel.ts:477-478`)** | **PASS** | Hai pattern mới dùng lookbehind/lookahead cố định độ dài/rời rạc không quantifier lồng (`(?<!\bdong )(?<!\btrai )(?<!\bdinh )\bnghia(?!\s+(?:tieng\s+anh|en|eng|english)\b)(\s+tieng\s+viet|\s+vn|\s+vi)?\b` và `(?<!\b(?:english|en|eng) )\bmeaning(?!\s+(?:en|eng|english)\b)(\s+vi|\s+vn)?\b`). Đã benchmark **11** chuỗi đối kháng độ dài `30.009 – 80.007` ký tự (gồm `'nghia' + ' '.repeat(50000) + 'x'`, `'dinh ' + 'nghia '.repeat(10000)`, `'english '.repeat(10000) + 'meaning'`, `' '.repeat(50000) + 'nghia tieng anh'`): thời gian chạy tối đa **`0.398 ms`** (`0.003 – 0.398 ms`), không backtracking bậc hai. Cả `8/8` header chuẩn map đúng, `8/8` tiêu đề `definition`/`English Meaning`/`Meaning (EN)`/`Nghĩa tiếng Anh` đều trả `null`. |
| **5. Formula injection (xuất 8 cột) & kiểm toán ZIP/XML thô 2 file `public/*.xlsx`** | **PASS** *(Info `S-22`)* | Probe runtime qua `esbuild` với `CARD_FIELD_META` (đúng **8** cột): `exportDeckToXlsxBytes` trung hòa 100% các payload `=CMD\|"/C calc"!A0`, `+1+1`, `-2+3`, `@SUM(1+1)`, `\t=1+1`, `\u200b=1+1`, `＝1+1`, `\ufeff=1+1;   -10` bằng tiền tố `'` (`all prefixed apostrophe: true`); `sanitizeSpreadsheetCell` trả `true` cho đủ 7 biên `\u0000=1`, `\r=1`, `\n=1`, `＋1`, `－1`, `＠1`, `−1`. Giải nén trực tiếp từng entry ZIP bằng `zlib.inflateRawSync` cho cả 2 tệp tái sinh:<br>• `public/mau-tu-vung-co-khi-hang-khong.xlsx` (`28,885` bytes, giải nén `27,629` bytes, `11` entry, `A1:H16` + `A1:H11`, `8` `<col>`/sheet): **`0`** thẻ `<f>`, **`0`** VBA/macro/bin/OLE/ActiveX/externalLink/hyperlink/DTD/URL ngoài OOXML, **`0`** lỗi kích thước CD/LFH, **`0`** `katex`/`latex`/`definition`/`$`, `definedNames: []`, `findings: []`.<br>• `public/mau-nhap-the-huong-dan.xlsx` (`15,047` bytes, giải nén `26,075` bytes, `11` entry, `A1:D29` + `A1:H4` + `autoFilter="A1:H4"`, `8` `<col>` ở sheet dữ liệu): **`0`** thẻ `<f>`, **`0`** VBA/macro/bin/OLE/ActiveX/externalLink/hyperlink/DTD/URL ngoài OOXML, **`0`** lỗi kích thước CD/LFH, **`0`** `katex`/`latex`/`definition`. Khớp regex duy nhất ở `xl/workbook.xml` là ký tự `$` trong `<definedName name="_xlnm._FilterDatabase" localSheetId="1">&apos;Nhập thẻ tại đây&apos;!$A$1:$H$4</definedName>` (AutoFilter nội bộ hợp lệ). |
| **6. XSS, DOM sinks, CSP & `font-src ... data:`** | **PASS** | Quét tĩnh toàn bộ **83** file trong `src/` và `scripts/`: **`0`** hit trong `src/` cho `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.` (chỉ có 2 `console.log` bình thường trong `scripts/generate-*.mjs`). Tham chiếu `definitionEn`/`definition_en`/`katex`/`MathText`/`core/math` duy nhất còn lại là `LEGACY_DROPPED_CARD_COLUMNS` tại `src/server/db.ts:112`. Gỡ `katex` loại bỏ hoàn toàn bề mặt parse/render LaTeX phía client (khép `S-05`). `next.config.ts` không đổi (`UNCHANGED_EXIT=0`): giữ có chủ đích `font-src 'self' https://fonts.gstatic.com data:` theo `R1N-02` (không mở rộng bề mặt mới). `src/app/layout.tsx` giữ nguyên SSR cookie `lexicon_theme` và `0` inline `<script>`. |
| **7. Legacy JSON v1 backup restore (`validateAppState`)** | **PASS** | Probe runtime qua `esbuild` với `validateAppState(..., { strict: true })` và `parseJsonSafe`:<br>• Backup JSON v1 có `"definitionEn": "Legacy definition with $v$ and <script>alert(1)</script>"` → `ok: true`, **`'definitionEn' in card === false`** (loại bỏ sạch, không lưu vào state/DB).<br>• JSON thô nhét `"definitionEn": {"__proto__": {"polluted": true}}` → `parseJsonSafe` chặn **`ok: false`** (`'Dữ liệu JSON chứa khóa không an toàn.'`).<br>• Object JS nhét `definitionEn: { constructor: { prototype: { pwned: true } } }` → `hasDangerousObjectKey` chặn **`ok: false`**, `({}).pwned === undefined`.<br>• Object JS nhét `definitionEn` lồng sâu 40 tầng (`> MAX_OBJECT_DEPTH = 32`) → chặn **`ok: false`**. <br>• Object JS nhét own-property `'__proto__'` vào `definitionEn` → chặn **`ok: false`**, `({}).evil === undefined`.<br>• Cap kiểm tra vẫn nguyên vẹn: `21` tags bị `normalizeTags` cắt cứng về `<= 20` phần tử (`<= 60` ký tự/tag); `easeFactor: 1.0` bị từ chối `ok: false`; giới hạn `MAX_BACKUP_BYTES` (`20 MB`), `MAX_BACKUP_DECKS` (`1000`), `MAX_BACKUP_CARDS` (`50000`), `MAX_BACKUP_LOGS` (`200000`) không đổi. |
| **8. Secrets, `.next/static` source maps & git hygiene** | **PASS** | Quét mẫu secret (`AKIA`, `AIza`, `sk-`, JWT `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`/`secret` gán cứng) trên toàn bộ **83** file `src/`+`scripts/`, `20261227020000_drop_definition_en.sql`, và **838** dòng thêm trong `git diff`: **`0`** hit. `.next/static`: **`MAP_COUNT=0`** (không có source map `.map`). `git ls-files data/`: trống. `next.config.ts`, `src/server/http.ts`, `src/proxy.ts`, `src/components/ui/textarea.tsx`, `20261227010000_add_create_card_variants_rpc.sql` đều giữ nguyên (`UNCHANGED_EXIT=0`). |

### 2. Ghi nhận mới (`S-20`..`S-22` — Info)

- **`S-20` [Info] — 4 RPC nền được thay thế trong `20261227020000_drop_definition_en.sql` chưa có cap `tags` (`<= 20` / `<= 60`) ở tầng PL/pgSQL**:
  - `create_card_with_variants_tx` (`:382-397`) kiểm tra chặt `tags` là mảng `<= 20` chuỗi `<= 60` ký tự, nhưng 4 RPC kế thừa (`ensure_seeded_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`) chỉ dùng `coalesce(c->'tags', '[]'::jsonb)` (kế thừa từ `20261224000000`/`20261225000000`/`20261227000000`). Qua các API route Next.js, `normalizeTags()` luôn ép trần `20 × 60`; caller gọi thẳng PostgREST RPC chỉ tác động lên dòng thuộc chính `auth.uid()` của mình (0 rủi ro cross-tenant).
- **`S-21` [Info] — Ràng buộc thứ tự triển khai zero-downtime & rollback Supabase (`20261227020000_drop_definition_en.sql`)**:
  - Đồng nhất với `R2N-02`: nếu `20261227010000_add_create_card_variants_rpc.sql` chưa áp trên production thì áp **TRƯỚC** → đẩy và chờ deploy mã ứng dụng mới đạt `READY` → **SAU ĐÓ** mới chạy `20261227020000_drop_definition_en.sql`. Sau khi `DROP COLUMN definition_en`, rollback về code cũ sẽ lỗi `42703`.
- **`S-22` [Info] — `sanitizeSheetName('=Evil')` giữ nguyên dấu `=` đầu tên sheet (`src/core/excel.ts:204-212`)**:
  - Hành vi có sẵn (không đổi trong đợt này). Excel chỉ cấm `[:\\/?*[\]]`, không đánh giá tên sheet như công thức, và `xl/workbook.xml` escape XML an toàn. Ghi nhận mức `Info` như tùy chọn phòng thủ chiều sâu (có thể tiền tố/loại bỏ ký tự đầu `[=+\-@]` nếu muốn nhất quán thị giác với ô dữ liệu).

### 3. Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng trên 87 prod deps); nâng cấp major ngoài phạm vi. | `docs/SECURITY_AUDIT.md` & `docs/PLAN.md` |
| `S-05` | Low (ĐÃ KHÉP) | Bề mặt tấn công KaTeX macro/matrix expansion đã bị loại bỏ hoàn toàn khi gỡ `katex`, `src/core/math.ts`, `src/components/MathText.tsx`. | Đã giải quyết trong đợt này |
| `S-06` / `R2-09` | Low / P3 | `src/core/excel.ts` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (chặn kế thừa prototype; `sheets` là `Map`), không thêm `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng đa người dùng trên Internet. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-12` | Info | `CARD_TYPE_ICONS[opt.value]` (`CardFormModal.tsx:35`) tra cứu object bằng union tĩnh `CardType` nội bộ, không nhận khóa từ dữ liệu người dùng. | `docs/SECURITY_AUDIT.md` (ghi nhận an toàn) |
| `S-13` | Info | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; ngoài phạm vi. | `docs/SECURITY_AUDIT.md` (Gói A) |
| `S-14` | Low | 2 inline `style={{ backgroundColor: seg.fill }}` trong `StudyInsights.tsx` chỉ dùng CSS var tĩnh (0 injection); tiếp tục hoãn ngoài phạm vi task. | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A / 2B) |
| `S-15` | Info | `validateId()` cho phép giá trị dự trữ `'all'` trong backup JSON thủ công / `targetDeckId` (0 rủi ro auth/RLS/cross-user). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A) / YAGNI |
| `S-16` | Info | `bulk_cards_tx` nhận `p_now` nếu caller xác thực gọi trực tiếp PostgREST RPC (chỉ ảnh hưởng thẻ của chính caller; API route dùng `Date.now()`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2B) / YAGNI |
| `S-17` | Info | Direct PostgREST RPC `create_card_with_variants_tx` tin `normTerm` và `bigint` timestamps đã kiểm tra biên (chỉ ảnh hưởng thẻ của chính caller). | `docs/SECURITY_AUDIT.md` (2026-12-27) |
| `S-18` | Info | `pg_advisory_xact_lock(hashtextextended(..., 0))` dùng hash 64-bit toàn cụm (rủi ro đụng độ không đáng kể, không giữ khóa xuyên request trên PostgREST). | `docs/SECURITY_AUDIT.md` (2026-12-27) |
| `S-19` | Info | `public.cards.id` là PK toàn cục nên direct PostgREST RPC đoán trùng ID nhận `409` chung (`23505`, không lộ dữ liệu); API route dùng `randomUUID()` 122 bit. | Thiết kế schema (`20261224000000`) |
| `S-20` | Info | 4 RPC kế thừa trong `20261227020000` chưa kiểm tra trần `tags` ở tầng PL/pgSQL (chỉ API layer ép `<= 20 × 60`; direct RPC chỉ tác động chính `auth.uid()`). | Ghi nhận mới đợt này / YAGNI |
| `S-21` | Info | Ràng buộc thứ tự deploy Supabase (`20261227010000` → code `READY` → `20261227020000`) và rollback `42703` sau `DROP COLUMN`. | Ghi nhận vận hành (`R2N-02`, `AGENTS.md` §7) |
| `S-22` | Info | `sanitizeSheetName('=Evil')` giữ nguyên `=` đầu tên sheet (Excel không thực thi công thức trong tên sheet, XML đã escape). | Hành vi sẵn có / YAGNI |
| `R1N-01` / `R2N-01` | P3 / Info | Biến thể tiêu đề hiếm (`'Nghĩa Anh'`, `'Meaning in English'`, `'Nghĩa (Anh)'`, `'Nghĩa TA'`, `'Định nghĩa / Nghĩa'`) giữ nguyên hành vi cũ; không ảnh hưởng bảo mật. | Pre-existing / `docs/PLAN.md` §2B.4 |
| `R1N-02` | Chủ đích giữ nguyên | Giữ `font-src 'self' https://fonts.gstatic.com data:` trong `next.config.ts` để tối giản diff; không mở rộng bề mặt mới. | `docs/PLAN.md` §5 |
| `R1N-03` | Chủ đích giữ nguyên | Giữ `src/components/ui/textarea.tsx` vì `src/components/DeckDashboard.tsx:510,553` vẫn dùng. | `docs/PLAN.md` §5 |
| `R1N-04`..`R1N-06` | Chủ đích giữ nguyên | Giữ nguyên 11 `<Label>` đã duyệt, Switch `autoCreateMissingTypes`, `20261227010000`, block Next.js và §7–§9 `AGENTS.md`. | `docs/PLAN.md` §2E, §3B, §5 |
| `R1N-07` | Ngoài phạm vi | `.gitignore`, `.agents/`, `.gitattributes` và phần code đã duyệt trước đó của tính năng tự động tạo 2 loại thẻ còn lại. | Phạm vi task |
| `R1N-08` | Hoãn (giới hạn CLI) | Kiểm chứng trình duyệt thật `375px`/`1440px` Sáng/Tối và thực thi `20261227020000_drop_definition_en.sql` trên Postgres sống. | `AGENTS.md` §1 & giới hạn CLI |
| `R2N-03`..`R2N-06` | Info / Chủ đích | Giả định schema SQLite nội bộ `ALTER TABLE DROP COLUMN`, typo cũ `Hướng dẫn!A28`, độ phủ test phụ, và hồ sơ lịch sử `CHANGELOG.md`/`changes/*.md` cũ không viết lại. | `docs/REVIEW_ROUND_2.md` §4 |

**Phán quyết cuối cùng (Security Audit — `S-20..S-22`):** **`APPROVE`**


---

## Kiểm toán bổ sung — 2026-12-27 (Cải tiến `CardFormModal`: nhãn `Từ loại`, multi-select checkbox & đảo cặp `Tiếng Anh` / `Tiếng Việt`)

- **Ngày thực hiện**: 2026-12-27 (kiểm toán toàn bộ thay đổi `CardFormModal` & `pos` gồm cả các bản vá Round 1 `R1O-01..03` và Round 2 `R2O-01..02`).
- **Phạm vi**: `git diff -- src/components/CardFormModal.tsx src/core/types.ts src/core/validation.ts`, 2 tệp mới (`src/core/pos.ts`, `tests/pos.test.ts`), đối chiếu điểm render `card.pos` (`src/components/StudySession.tsx:930`, `src/components/CardBrowser.tsx:705`), `src/core/excel.ts:50–69, 815–842`, xác minh nguyên vẹn các tệp bảo mật trọng yếu (`package.json`, `package-lock.json`, `next.config.ts`, `src/server/`, `src/app/api/`, `src/proxy.ts`, `src/core/excel.ts`, `AGENTS.md`), quét tĩnh, probe runtime qua `esbuild` trên Node `v26.15.1`, và `npm audit --omit=dev` (chỉ đọc). Chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md`; giữ nguyên 100% lịch sử trước đó và không sửa bất kỳ tệp mã nguồn hay test nào.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (đợt này)**: Critical: **0** · High: **0** · Medium: **0** · Low: **1** (`S-23` — có sẵn ngoài diff) · Info: **2** (`S-24`, `S-25`). *(**0** lỗ hổng cần hành động phát sinh từ diff 2026-12-27.)*

### 1. Bảng kiểm chứng bảo mật chuyên sâu

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. ReDoS & đầu vào đối kháng (`src/core/pos.ts`)** | **PASS** *(Info `S-24`)* | Cả 3 regex đều phẳng, tuyến tính, không lồng lượng từ: `/\s+/g` (`:37, :56`) và `/[,;|]/` (`:55`). Vòng nối chuỗi ở `togglePosToken` (`:112–120`) thoát ngay khi `candidate.length > MAX_CELL_LENGTH` (`2000`), giới hạn tối đa `<= 1.000` vòng lặp. Benchmark Node `v26.15.1` (`esbuild` in-memory): `200.000` khoảng trắng + `'a'` (`splitPosTokens`) **`0.579 ms`**; `200.000` `\t\n ` + `'noun'` + `100.000` whitespace (`resolvePosCode`) **`0.842 ms`**; `100.000` dấu phẩy (`splitPosTokens`) **`9.932 ms`**; `100.000` token `'n.,'` (`parsePosSelection` **`27.205 ms`**, `togglePosToken` bật `'v.'` **`24.410 ms`** / tắt `'n.'` **`22.053 ms`**); `100.000` token `'abbr.,'` tắt `'n.'` **`26.824 ms`**; `100.000` dấu kết hợp Unicode (`resolvePosCode`) **`1.350 ms`**; `50.000` `'động từ,'` NFD (`togglePosToken` bật `'adj.'`) **`30.632 ms`**; `100.000` whitespace giữa `'a'`/`'b'` **`0.178 ms`**; `MAX_CELL_LENGTH` khoảng trắng + `'a'` **`0.100 ms`**; `1.000` `'a,'` **`0.253 ms`**. |
| **2. Prototype Pollution (`src/core/pos.ts`, `CardFormModal.tsx`)** | **PASS** *(Info `S-25`)* | `POS_ALIAS_TO_CODE` (`src/core/pos.ts:17–34`) là `Map<string, PosCode>`, `parsePosSelection` (`:75–84`) dùng `Set<PosCode>`. Probe với 7 khóa nguy hiểm (`__proto__`, `constructor`, `prototype`, `toString`, `valueOf`, `hasOwnProperty`, `__defineGetter__`): `resolvePosCode` trả **`null`** cho cả `7/7`; `parsePosSelection` trả mảng rỗng `[]`; `togglePosToken` chỉ xử lý như chuỗi thường (`({}).polluted`, `({})['v.']`, `({})['n.']` đều `undefined`; kể cả gọi runtime giả `togglePosToken('', '__proto__', true)` chỉ trả chuỗi `'__proto__'`). Trong `src/components/CardFormModal.tsx:32–37, 376`, `POS_INPUT_IDS[opt.code]` tra cứu object tĩnh bằng literal union `PosCode` từ hằng `POS_OPTIONS` (`src/core/pos.ts:10–15`), không bao giờ nhận khóa từ đầu vào người dùng. |
| **3. XSS / DOM Injection & Bản vá `R1O-01..02`, `R2O-02`** | **PASS** | Quét tĩnh 5 tệp (`src/core/pos.ts`, `src/components/CardFormModal.tsx`, `src/core/types.ts`, `src/core/validation.ts`, `tests/pos.test.ts`): **0** hit cho `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `new RegExp`, `style={`/`style="`, `Object.assign`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.*`, và secret-like literals. Khớp duy nhất cho `__proto__`/`constructor`/`prototype` chỉ là comment tài liệu (`pos.ts:66`), `FORBIDDEN_KEYS`/`Object.getPrototypeOf` (`validation.ts:34–36, 88`), và test (`tests/pos.test.ts:45, 55–57, 96`). Cả 5 tệp đều `BOM=false`, `NFC=true`. Mọi điểm hiển thị `pos` đều là React text node an toàn: `CardFormModal.tsx` (controlled `<Input>` + label/hint tĩnh), `StudySession.tsx:930` (`<Badge variant="secondary">{currentCard.pos}</Badge>`), `CardBrowser.tsx:705` (`<span className="italic">{card.pos}</span>`). Xác minh bản vá: `R1O-01` (`md:inline` tại `CardFormModal.tsx:413`), `R1O-02` (`sr-only` `"Từ loại đầy đủ hoặc nhập thêm (tùy chọn)"` tại `:422`), `R2O-02` (`relative` trên `<label>` tại `:383`, không `overflow-hidden`). |
| **4. Formula Injection & tương thích xuất Excel/CSV** | **PASS** | `src/core/excel.ts` không đổi (`UNCHANGED_EXIT=0`), `exportDeckToXlsxBytes` (`:815–842`) đi qua `sanitizeSpreadsheetCell()` (`:60–70`) cho cột `pos`. Xác nhận repo **không** có route/UI xuất CSV (`0` khớp `text/csv` trong `src/app/api/` và `src/components/`). Probe runtime **54** biến thể (`18` payload gồm `=CMD\|'/C calc'!A0`, `=1+1`, `+1`, `-1`, `@SUM(A1)`, `\t=1+1`, `\r=1+1`, `\n=1+1`, `\u200B=1+1`, `\uFEFF=1+1`, `\u0000=1+1`, `＝1+1`, `'  =1+1'`, `'n., =1+1'`, `'n.; +1'`, `'abbr., =1+1'`, `'n., \u200B=1+1'`, `'n., ＝1+1'` × `{raw, bật 'v.', tắt 'n.'}`) qua `validateCardCreate` → `exportDeckToXlsxBytes` → `XLSX.read(..., { cellFormula: true })`: **`formulaCellCount=0`**, **`unneutralizedCount=0`**. Đáng chú ý: `togglePosToken("=CMD\|'/C calc'!A0", 'v.', true)` tách theo `\|` thành `"=CMD, '/C calc'!A0, v."` → được trung hòa thành `"'=CMD, '/C calc'!A0, v."`; `togglePosToken('n., =1+1', 'n.', false)` lộ `'=1+1'` ở đầu ô → vẫn được trung hòa thành `"'=1+1"`; `togglePosToken('n., \u200B=1+1', 'n.', false)` → `'\u200B=1+1'` → `"'​=1+1"`. |
| **5. Giới hạn độ dài / DoS, Surrogate Pair & Server Re-validation (`R1O-03`, `R2O-01`)** | **PASS** *(Low pre-existing `S-23`)* | `CardFormModal.tsx` dùng `maxLength={MAX_CELL_LENGTH}` (`2000`, `src/core/types.ts:309`) cho `#card-term` (`:216`), `#card-ipa` (`:233`), `#card-meaning-vi` (`:252`), `#card-pos` (`:429`). Probe `R2O-01` trên `src/core/pos.ts:40–46, 112–120`: `'a'.repeat(1999) + '😀'` bật `'v.'` → `len: 1999, lastCode: '61', isLoneHigh: false`; `'n., ' + 'a'.repeat(1999) + '\uD835\uDC63'` tắt `'n.'` → `len: 1999, isLoneHigh: false`; `'n., ' + 'a'.repeat(1998) + '😀'` tắt `'n.'` → `len: 2000, endsWithEmoji: true`; `'n., ' + 'a'.repeat(1999) + ', v.'` tắt `'n.'` → `len: 1999, endsWithComma: false` (không cắt giữa token). Với ký tự giãn độ dài NFC (`1500 × U+0958`, `nfcLen=3000`): bật `'v.'` giữ nguyên `outLen=1500`; `'n., ' + 1500 × U+0958` tắt `'n.'` dừng sạch ở `outLen=2000` (`lastCode: '93c'`). Phía server, `validateCardCreate` (`validation.ts:289`) và `validateCardUpdate` (`:380`) đều gọi `isPlainObject` + `hasDangerousObjectKey` (`MAX_OBJECT_DEPTH = 32`) + `readOptionalTextField(..., 'Từ loại')` (`pos` dài `2500` bị cắt về `2000`); chỉ đổi chuỗi nhãn lỗi `'Từ loại / Phân loại'` → `'Từ loại'`. *(Ghi nhận pre-existing ở `cleanText`: xem `S-23`.)* |
| **6. CSRF/Origin, SQLi, Error Leakage, CSP/Headers & `AGENTS.md` §5** | **PASS** | `git diff --exit-code -- package.json package-lock.json next.config.ts src/server/ src/app/api/ src/proxy.ts src/core/excel.ts AGENTS.md` trả exit **`0`** (không thay đổi). Toàn bộ `assertSameOrigin`, `readJsonBody` (`64 KB`), SQLite prepared statements `?` + `WAL` + `foreign_keys = ON` + `BEGIN IMMEDIATE`, `toErrorResponse` không lộ stack/SQL, `next.config.ts` CSP/security headers, và `AGENTS.md` §5 giữ nguyên 100%. `CardFormModal.tsx:193` bắt lỗi và render React text node an toàn. `git ls-files data/`: **`DATA_COUNT=0`**. `.next/static`: **`SOURCE_MAPS=0`**. |
| **7. Dependency Audit (`npm audit --omit=dev` & `npm audit`)** | **PASS** | • **`npm audit --omit=dev`**: exit **`0`**, **`found 0 vulnerabilities`** trên **`87`** production packages (`148` dev, `131` optional, `283` total).<br>• **`npm audit`** (gồm `devDependencies`): exit **`1`** (`RAW_NPM_AUDIT_EXIT=1`), **3** gói `dev: true` (`critical: 2`, `moderate: 1`, `high: 0`, `low: 0`, `info: 0`): `vitest` (`critical`, direct), `tinypool` (`critical`, transitive), `@vitest/mocker` (`moderate`, transitive) — không đổi so với `S-04`, không ảnh hưởng production runtime. `package.json` và `package-lock.json` không sửa. |

### 2. Chi tiết phát hiện mới (`S-23`..`S-25`)

#### `S-23` [Low — Có sẵn ngoài diff] — `cleanText()` cắt `.slice(0, maxLength)` không bảo vệ UTF-16 surrogate pair
- **Vị trí**: `src/core/validation.ts:149–152` *(không bị sửa trong diff 2026-12-27)*.
- **Bằng chứng thực nghiệm**: `validateCardCreate({ deckId: 'deck-1', term: 't', meaningVi: 'm', pos: 'a'.repeat(1999) + '😀' })` trả `{ len: 2000, lastCode: 'd83d', isLoneHigh: true }` (cắt đôi emoji/ký hiệu toán học astral vắt qua ranh giới `1999..2000`, để lại lone high surrogate `\uD83D`).
- **Tác động**: **Không** gây XSS, RCE, SQLi, bypass validation hay crash trên JS/React/SQLite/SheetJS (`JSON.stringify` escape thành `\ud83d`), nhưng có thể gây ký tự thay thế `` khi hiển thị hoặc bị bộ kiểm tra UTF-8 nghiêm ngặt ở backend Postgres/JSON từ chối.
- **Khắc phục đề xuất (tách đợt hardening nhỏ riêng)**: Tách helper dùng chung `clampToMaxLength(value, maxLength)` an toàn surrogate (như `src/core/pos.ts:40–46`) và áp dụng trong `cleanText()` (`src/core/validation.ts:151`) cũng như `src/core/pos.ts`.

#### `S-24` [Info] — `splitPosTokens` tách chuỗi trước khi kẹp độ dài & biên assertion `POS-07`
- **Vị trí**: `src/core/pos.ts:52–62` và `tests/pos.test.ts:127, 132`.
- **Chi tiết & tác động**: `splitPosTokens(raw)` chạy `raw.split(/[,;|]/)` trên toàn bộ `raw` trước khi `togglePosToken` áp dụng `MAX_CELL_LENGTH`. Trên ứng dụng thật, luồng client bị chặn bởi `maxLength={MAX_CELL_LENGTH}` (`2000`) và luồng server bị chặn bởi `readJsonBody` (`64 KB`) + `cleanText` (`2000`); kể cả gọi trực tiếp `100.000` token cũng chỉ tốn `~27 ms`. Ngoài ra, `tests/pos.test.ts:127, 132` kiểm `not.toBeGreaterThanOrEqual(0xd800)` (hơi chặt hơn mức cần thiết — sẽ đánh rớt ký tự BMP hợp lệ `>= 0xe000` nếu sau này đổi dữ liệu test).
- **Khắc phục đề xuất (tùy chọn)**: Nếu muốn tối ưu chặt hơn khi gọi hàm trực tiếp, kiểm/clamp độ dài ở biên hoặc đổi assertion thành kiểm tra ngoài dải surrogate `[0xd800, 0xdfff]`.

#### `S-25` [Info] — `POS_INPUT_IDS[opt.code]` tra cứu object tĩnh bằng literal union `PosCode`
- **Vị trí**: `src/components/CardFormModal.tsx:32–37, 376`.
- **Chi tiết & tác động**: `POS_INPUT_IDS` là plain object `Record<PosCode, string>`, khóa luôn lấy từ hằng `POS_OPTIONS` (`src/core/pos.ts:10–15`), không bao giờ nhận dữ liệu bên ngoài. Tương đồng mẫu an toàn `S-12` (`CARD_TYPE_ICONS[opt.value]`). Không cần sửa.

### 3. Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi (tuân thủ `AGENTS.md` §7)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `S-03` | Medium | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-04` | Low | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` = 0 lỗ hổng trên `87` prod deps); nâng cấp major ngoài phạm vi (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & `docs/PLAN.md` |
| `S-06` / `R2-09` | Low / P3 | `src/core/excel.ts` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (chặn kế thừa prototype; `sheets` là `Map`), không thêm `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi / YAGNI |
| `S-09` | Low | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng đa người dùng trên Internet. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-12` | Info | `CARD_TYPE_ICONS[opt.value]` (`CardFormModal.tsx:43`) tra cứu object bằng union tĩnh `CardType` nội bộ, không nhận khóa từ dữ liệu người dùng. | `docs/SECURITY_AUDIT.md` (ghi nhận an toàn) |
| `S-13` | Info | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; ngoài phạm vi. | `docs/SECURITY_AUDIT.md` (Gói A) |
| `S-14` | Low | 2 inline `style={{ backgroundColor: seg.fill }}` trong `StudyInsights.tsx` chỉ dùng CSS var tĩnh (0 injection); tiếp tục hoãn ngoài phạm vi task. | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A / 2B) |
| `S-15` | Info | `validateId()` cho phép giá trị dự trữ `'all'` trong backup JSON thủ công / `targetDeckId` (0 rủi ro auth/RLS/cross-user). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A) / YAGNI |
| `S-16` | Info | `bulk_cards_tx` nhận `p_now` nếu caller xác thực gọi trực tiếp PostgREST RPC (chỉ ảnh hưởng thẻ của chính caller; API route dùng `Date.now()`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2B) / YAGNI |
| `S-17` | Info | Direct PostgREST RPC `create_card_with_variants_tx` tin `normTerm` và `bigint` timestamps đã kiểm tra biên (chỉ ảnh hưởng thẻ của chính caller). | `docs/SECURITY_AUDIT.md` (2026-12-27) |
| `S-18` | Info | `pg_advisory_xact_lock(hashtextextended(..., 0))` dùng hash 64-bit toàn cụm (rủi ro đụng độ không đáng kể, không giữ khóa xuyên request trên PostgREST). | `docs/SECURITY_AUDIT.md` (2026-12-27) |
| `S-19` | Info | `public.cards.id` là PK toàn cục nên direct PostgREST RPC đoán trùng ID nhận `409` chung (`23505`, không lộ dữ liệu); API route dùng `randomUUID()` 122 bit. | Thiết kế schema (`20261224000000`) |
| `S-20` | Info | 4 RPC kế thừa trong `20261227020000` chưa kiểm tra trần `tags` ở tầng PL/pgSQL (chỉ API layer ép `<= 20 × 60`; direct RPC chỉ tác động chính `auth.uid()`). | `docs/SECURITY_AUDIT.md` (2026-12-27) |
| `S-21` | Info | Ràng buộc thứ tự deploy Supabase (`20261227010000` → code `READY` → `20261227020000`) và rollback `42703` sau `DROP COLUMN`. | Ghi nhận vận hành (`R2N-02`, `AGENTS.md` §7) |
| `S-22` | Info | `sanitizeSheetName('=Evil')` giữ nguyên `=` đầu tên sheet (Excel không thực thi công thức trong tên sheet, XML đã escape). | Hành vi sẵn có / YAGNI |
| `S-23` | Low (có sẵn) | `cleanText()` (`src/core/validation.ts:149–152`) chưa kẹp surrogate pair khi cắt `2000` code units; có sẵn ngoài diff 2026-12-27, không gây XSS/RCE/SQLi, đề xuất tách đợt hardening riêng. | Ghi nhận mới đợt này / ngoài phạm vi diff |
| `S-24` | Info | `splitPosTokens` tách `raw` trước khi clamp (đã chặn ở UI/API; benchmark `100k` token `~27 ms`) và `POS-07` kiểm `< 0xd800` thay vì ngoài `[0xd800, 0xdfff]`. | Ghi nhận mới đợt này / YAGNI |
| `S-25` | Info | `POS_INPUT_IDS[opt.code]` (`CardFormModal.tsx:32–37, 376`) là tra cứu object tĩnh với literal union `PosCode`, không nhận dữ liệu không tin cậy. | Ghi nhận mới đợt này (tương đồng `S-12`) |
| `R1O-04` | Chủ đích giữ nguyên | Slot 2 không có `*` thị giác nhưng giữ `aria-required="true"` và `<DialogDescription className="sr-only">` để nổi bật ô mặt trước theo `cardType`. | Yêu cầu người dùng; `docs/PLAN.md` §3.2.A |
| `R1O-05` | Chủ đích giữ nguyên | Giữ thông báo chung dùng cho Excel/API tại `src/core/types.ts:345`, `src/core/validation.ts:281,355–374`, `src/components/ImportWizard.tsx:500`. | `docs/PLAN.md` §4 |
| `R1O-06` | Chủ đích giữ nguyên | Giữ `maxLength={2000}` ở 3 ô chưa chạm (`CardFormModal.tsx:446,457,468`), lặp `CARD_TYPE_LABEL_MAP` (`:39–41`), và `text-sm` ở `Loại thẻ *` (`:303`). | `R1M-04` & phạm vi tối giản |
| `R1O-07` | Chủ đích giữ nguyên | Không hiện cảnh báo inline khi `#card-pos` đầy `2000` ký tự và `togglePosToken` trả `clamped`. | `docs/PLAN.md` §2.2 |
| `R1O-08` | Chủ đích giữ nguyên | `CardFormModal.tsx:180` gửi `pos: pos.trim()`, giữ nguyên dấu phẩy cuối (vd. `'n.,'`); `parsePosSelection` bỏ qua token rỗng an toàn. | `docs/PLAN.md` §3.2.B |
| `R1O-09` | Chủ đích giữ nguyên | Không gắn `aria-hidden="true"` cho `{opt.code}` (`CardFormModal.tsx:413–415`) để trình đọc màn hình đọc tự nhiên trên `>= 768px`. | `docs/PLAN.md` §3.2.C / minimal diff |
| `R1O-10` | Hoãn (giới hạn CLI) | Kiểm thử trực quan trình duyệt thật `MAN-POS-01`/`MAN-POS-02` (`375/640/768/1440px`, scrollbar Windows `17px`, Sáng/Tối, IME, screen reader) nằm ngoài môi trường CLI. | `AGENTS.md` §1 & `docs/PLAN.md` §5 |
| `R1O-11` | Ngoài phạm vi | Các tệp working-tree có sẵn ngoài phạm vi task (`.gitignore`, `.agents/`, `.gitattributes`, `src/core/excel.ts`, `src/server/*`, `scripts/*`, `public/*.xlsx`, `supabase/*`). | `docs/PLAN.md` §1, §4 |
| `R2O-03` | Chủ đích giữ nguyên | `src/components/ui/input.tsx:9` & `select.tsx:19` chưa có `aria-invalid:border-again` (lỗi đã có `aria-invalid`, `aria-describedby`, `role="alert"`). | Primitive dùng chung ngoài phạm vi |
| `R2O-04` | Chủ đích giữ nguyên | `src/core/pos.ts:36–38, 52–62` không loại zero-width và không gập dấu câu/chữ fullwidth, nhất quán `src/core/text.ts`. | `src/core/text.ts` & `docs/PLAN.md` §2.1 |
| `R2O-05` | Chủ đích giữ nguyên | `togglePosToken('Danh từ; Tính từ', 'v.', true)` nối bằng `', '` và giữ nguyên `'n., '` khi đã có `'n.'`. | `docs/PLAN.md` §2.2 |
| `R2O-06` | Chủ đích giữ nguyên | `CardFormModal.tsx:145–167` chưa gọi `.focus()` về ô lỗi khi submit và `resetKey` chứa `initialDeckId` (pre-existing). | Ngoài phạm vi diff & YAGNI |
| `R2O-07` | Chủ đích giữ nguyên | Viền ngoài chip trang trí `border-line` / `hover:border-accent/40` đồng nhất `Loại thẻ *`; ranh giới điều khiển thật là ô vuông `border-muted` (`>= 6.42:1`). | Mẫu UI hiện hữu & WCAG 1.4.11 |
| `R2O-08` | Chủ đích giữ nguyên | `src/core/seed.ts` chứa `'abbr.'`, `'law'`, `'phenomenon'`, `'unit'` không tick sẵn 4 checkbox chuẩn. | `docs/PLAN.md` §2.1 |
| `R2O-09` | Hoãn / quy ước | `reviewer-2` không chạy lại `npm run build` để tránh xung đột `.next`; kiểm chứng qua CSS artifact build mới hơn source. | Quy ước kiểm chứng song song (`docs/REVIEW_ROUND_2.md`) |

**Phán quyết cuối cùng (Security Audit — `CardFormModal` & `pos`, 2026-12-27):** **`APPROVE`**


---

## Kiểm toán bổ sung — 2026-12-28 (Bố cục 2 hàng & Popover `Từ loại` nổi bên phải trong `CardFormModal`)

- **Ngày thực hiện**: 2026-12-28 (kiểm toán sau khi hoàn tất Round 1 `R1P-01..04` và Round 2 `R2P-01..03`).
- **Phạm vi**: Đúng 2 tệp mã nguồn thay đổi (`src/components/ui/dialog.tsx` và `src/components/CardFormModal.tsx`), kiểm tra qua `graphify` (`importers`, `callees`, `outline`, `def`), `git diff`, đọc toàn bộ 2 tệp nguồn, đối chiếu `next.config.ts`, `src/components/ToastHost.tsx`, `src/components/ui/select.tsx`, `src/components/ui/input.tsx`, bundle CSS `.next/static/chunks/2l6v2575ef8gv.css`, xác minh nguyên vẹn các tệp bảo mật nền (`UNTOUCHED_EXIT=0`), quét tĩnh mẫu nguy hiểm/encoding/secret, và chạy `npm audit --omit=dev` (chỉ đọc). Chỉ nối thêm mục này vào `docs/SECURITY_AUDIT.md`; giữ nguyên 100% lịch sử trước đó và không sửa bất kỳ tệp mã nguồn hay test nào.
- **Phán quyết (Verdict)**: **`APPROVE`**
- **Thống kê phát hiện (delta 2026-12-28)**: Critical: **0** · High: **0** · Medium: **0** · Low: **0** · Info: **2** (`S-26`, `S-27` — ghi nhận kiến trúc an toàn, không cần sửa). *(**0** lỗ hổng cần hành động phát sinh từ delta 2026-12-28 hay các bản vá `R1P-01..04`, `R2P-01..03`.)*

### 1. Bảng kiểm chứng bảo mật chuyên sâu

| Hạng mục | Kết quả | Bằng chứng thực tế |
|----------|---------|--------------------|
| **1. DOM / XSS / Injection & inline `style`** | **PASS** *(Info `S-26`)* | Quét tĩnh `src/components/ui/dialog.tsx` và `src/components/CardFormModal.tsx` (cả hai `BOM=False`, `NFC=True`, `FFFD=False`): **0** hit cho `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `document.write`, `eval(`, `new Function`, `javascript:`, `data:`, `vbscript:`, `window.open`, `window.confirm`, `target="_blank"`, `renderToString`, `localStorage`, `sessionStorage`, `document.cookie`, `child_process`, `new RegExp`, `Object.assign`, `href=`, `src=`, `useLayoutEffect`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `: any`, `as any`, `console.*`, và secret-like literals (`AKIA`, `AIza`, `sk-`, `eyJ`, `SUPABASE_SERVICE_ROLE`, `PRIVATE KEY`, `password`, `secret`). Toàn bộ nhãn, gợi ý, lỗi `#card-form-error` (`CardFormModal.tsx:696-700`) và giá trị `pos`/`opt.labelVi`/`opt.code` đều render qua React text node an toàn. Thuộc tính `style` duy nhất (`CardFormModal.tsx:431-435`) chỉ nhận `{ left: posPlacement.left, top: posPlacement.top }` khi `posPlacement.mode === 'side'` — cả hai là số hữu hạn từ DOM geometry (`clientWidth`, `clientHeight`, `getBoundingClientRect()`, `clientLeft`, `clientTop`, `offsetHeight` kèm fallback dương `POS_PANEL_FALLBACK_HEIGHT = 248`) và hằng số (`224`, `12`), React tự gắn hậu tố `px` qua CSSOM (0 đầu vào người dùng). |
| **2. Clickjacking / UI Redressing / `z-index` overlay** | **PASS** *(Info `S-27`)* | `DialogContent` (`src/components/ui/dialog.tsx:42-63`) render trong `DialogPortal` với `z-50` và `-translate-x-1/2 -translate-y-1/2` (CSS `translate` tạo **containing block** và **stacking context** riêng ở `z-50`, nằm sau `DialogOverlay` `z-50` tại `dialog.tsx:20`). Popover `#card-pos-popover` (`CardFormModal.tsx:425-441`) chỉ tồn tại trong `DialogPrimitive.Content` khi `posOpen === true` (tự unmount khi `!open` hoặc `!posOpen`, không thể rò ra ngoài modal hay tồn tại sau khi đóng). Ở chế độ `side`, `z-[60]` (`CardFormModal.tsx:439`) bị giới hạn bên trong stacking context `z-50` của dialog — nổi trên `DialogPrimitive.Close` (`z-10`) nhưng vẫn **dưới** `ToastHost` gốc (`src/components/ToastHost.tsx:16`, root `z-[60]`). `SelectContent` (`src/components/ui/select.tsx:66`, `z-50` portal) không thể mở song song vì focus/click vào `#card-deck` kích hoạt `pointerdown`/`focusin` ngoài `posFieldRef` và đóng popover. |
| **3. Event listener, DoS & Memory Leak** | **PASS** | `useEffect` (`CardFormModal.tsx:194-249`) thoát sớm khi `!open || !posOpen`. Cả 4 listener (`window.resize`, `scrollEl.scroll` với `{ passive: true }`, `document.pointerdown`, `document.focusin`) chỉ đăng ký khi popover đang mở; `scrollEl` được bắt cục bộ (`:237`) trước khi trả hàm cleanup (`:243-248`) để gỡ đúng tham chiếu node. Không có `setTimeout`/`setInterval`. `isSamePlacement()` (`:48-52`) chặn re-render trùng tọa độ; `posPlacement` không nằm trong dependency array (`[open, posOpen, error]`, `:249`) nên không có vòng lặp render. Khi `error` đổi lúc đang mở, cleanup gỡ đủ 4 listener rồi gắn lại 1 lần (0 tích lũy). Mọi `target` trong `pointerdown`/`focusin` đều kiểm tra `target instanceof Node` (`:224,231`). |
| **4. Prototype Pollution & Prop Spreading** | **PASS** *(Info `S-25`)* | Quét tĩnh: **0** hit cho `__proto__`, `constructor`, `prototype`, `Object.assign`. Trong `DialogContent` (`src/components/ui/dialog.tsx:28-39`), cả hai prop mới `unclipped` và `scrollContainerRef` đều được destructure sạch — không rò xuống DOM qua `...props`. Nhánh `!unclipped` (`dialog.tsx:64-80`) giữ nguyên 100% cho `DeckDashboard` và `SettingsModal`. Trong `CardFormModal.tsx:32-37,448`, `POS_INPUT_IDS` (`Record<PosCode, string>`) chỉ tra cứu bằng union tĩnh `PosCode` từ hằng `POS_OPTIONS` (tương tự `CARD_TYPE_ICONS[opt.value]` tại `:58,577`). `src/core/pos.ts` và `tests/pos.test.ts` không thay đổi (`POS_UNCHANGED_EXIT=0`). |
| **5. Giới hạn đầu vào & kiểm tra lại phía server** | **PASS** | `#card-term` (`:333`), `#card-meaning-vi` (`:350`), `#card-ipa` (`:369`), `#card-pos` (`:400`) giữ `maxLength={MAX_CELL_LENGTH}` (`2000`, `src/core/types.ts:309`). `#card-pos` gắn `autoComplete="off"` (`:399`). Checkbox chụp `const nextChecked = e.target.checked;` (`:467`) trước updater React 19 `setPos((prev) => togglePosToken(prev, opt.code, nextChecked))` (`:468`). `#card-colloc`/`#card-syn`/`#card-ant` giữ `maxLength={2000}` (`:638,649,660`), `#card-tags` giữ `maxLength={1000}` (`:671`). Phía server (`src/core/validation.ts`, `src/app/api/**`) không đổi — vẫn kiểm tra lại toàn bộ `term`, `meaningVi`, `pos`, `cardType`, `MAX_CELL_LENGTH`, `MAX_JSON_BODY_BYTES`. |
| **6. CSRF/Origin, SQLi, Formula Injection, CSP/Headers & `AGENTS.md` §5** | **PASS** | `git diff --name-only` xác nhận chỉ có 5 tệp tracked sửa (`docs/PLAN.md`, `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `src/components/CardFormModal.tsx`, `src/components/ui/dialog.tsx`, `0` tệp untracked). `git diff --exit-code -- package.json package-lock.json next.config.ts src/server/ src/app/ src/core/ src/hooks/ src/lib/ src/utils/ tests/ scripts/ public/ AGENTS.md` trả **`UNTOUCHED_EXIT=0`**. Mọi chốt `assertSameOrigin`, SQLite prepared statements `?` + `WAL` + `foreign_keys = ON` + `BEGIN IMMEDIATE`, `sanitizeSpreadsheetCell`, `toErrorResponse` không lộ stack/SQL, header `next.config.ts` (`CSP`, `nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, `poweredByHeader: false`), và `AGENTS.md` §5 giữ nguyên 100%. `git ls-files data/` trống; `.next/static` có **`0`** source map `.map`. Bundle CSS `.next/static/chunks/2l6v2575ef8gv.css` (`2026-12-28T00:17:11`) mới hơn `CardFormModal.tsx` (`00:17:04`) và `dialog.tsx` (`00:09:22`), xác nhận có đủ `.z-\[60\]`, `.max-h-\[calc\(100vh-1\.5rem\)\]`, `.max-h-\[calc\(90vh-2px\)\]`, `.rounded-\[calc\(1rem-1px\)\]`, `.overflow-visible`, `.overflow-y-auto`, `.motion-reduce\:transition-none`. |
| **7. Dependency Audit (`npm audit --omit=dev` & `npm audit`)** | **PASS** | • **`npm audit --omit=dev`**: exit **`0`**, **`found 0 vulnerabilities`** trên **`87`** production packages (`148` dev, `131` optional, `283` total).<br>• **`npm audit`** (gồm `devDependencies`): exit **`1`**, giữ nguyên **`3`** gói `dev: true` như `S-04` (`critical: 2`, `moderate: 1`, `high: 0`, `low: 0`, `info: 0`), không ảnh hưởng runtime production. `package.json` và `package-lock.json` không đổi. |

### 2. Xác minh bảo mật các bản vá Round 1 (`R1P-01..04`) & Round 2 (`R2P-01..03`)

| Mã ID | Vị trí | Trạng thái bảo mật & kết luận |
|-------|--------|--------------------------------|
| `R1P-01` | `src/components/CardFormModal.tsx:516-519` | **VERIFIED SAFE**: Xóa `skipNextFocusOpenRef.current = false` ngay sau `posInputRef.current?.focus()`, không kẹt trạng thái điều khiển bàn phím. |
| `R1P-02` | `src/components/CardFormModal.tsx:251-254` | **VERIFIED SAFE**: `setPosOpen(false); skipNextFocusOpenRef.current = false;` chạy ngay sau `e.preventDefault()`, không để popover nổi đè thông báo lỗi validation. |
| `R1P-03` | `src/components/CardFormModal.tsx:407` | **VERIFIED SAFE**: `aria-controls={posOpen ? 'card-pos-popover' : undefined}` loại bỏ ID treo khi popover chưa mount. |
| `R1P-04` | `src/components/CardFormModal.tsx:122-123,205` | **VERIFIED SAFE**: Dùng `document.documentElement.clientWidth/Height` và biên `<=`/`>=` khi cuộn khuất; đóng sạch popover tránh trôi nổi khỏi viewport. |
| `R2P-01` | `src/components/CardFormModal.tsx:216-221` | **VERIFIED SAFE**: `handleResize` gọi `syncPlacement(true)`, chặn popover mồ côi nổi bên phải khi kéo rộng cửa sổ từ `below` sang `side` lúc ô `#card-pos` đã khuất. |
| `R2P-02` | `src/components/CardFormModal.tsx:439` | **VERIFIED SAFE**: Thêm `max-h-[calc(100vh-1.5rem)] overflow-y-auto` ở chế độ `side`, ngăn cắt mất nút chọn/hướng dẫn trên viewport rất thấp (`< 302px`). |
| `R2P-03` | `src/components/CardFormModal.tsx:249` | **VERIFIED SAFE**: Bổ sung `error` vào dependency array (`[open, posOpen, error]`), căn chỉnh lại tọa độ khi `#card-form-error` xuất hiện/biến mất; cleanup gỡ đủ 4 listener cũ trước khi đăng ký lại. |

### 3. Phát hiện mới (đợt 2026-12-28)

- **Critical**: `0`
- **High**: `0`
- **Medium**: `0`
- **Low**: `0`
- **Info**: `2` (`S-26`, `S-27` — không cần sửa):
  - **`S-26` [Info] — Inline `style={{ left, top }}` trên `#card-pos-popover` (`src/components/CardFormModal.tsx:431-435`)**: Chỉ mount phía client khi `posOpen && posPlacement.mode === 'side'`; chỉ nhận số pixel tính từ DOM geometry và hằng số tĩnh (0 dữ liệu người dùng, không tạo bề mặt CSS injection). Khắc phục khuyến nghị (không bắt buộc): nếu sau này bổ sung test/mock geometry có thể trả `NaN`, có thể bảo vệ thêm bằng `Number.isFinite` trong `computePosPlacement()`.
  - **`S-27` [Info] — `z-[60]` của popover bên trong stacking context `z-50` (`src/components/CardFormModal.tsx:439`, `src/components/ui/dialog.tsx:46`)**: Bị cô lập trong `DialogPrimitive.Content` (`z-50`), luôn nằm dưới root-level `ToastHost` (`src/components/ToastHost.tsx:16`, root `z-[60]`) và không che khuất cảnh báo/toast toàn cục. Không cần sửa.

### 4. Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi (tuân thủ `AGENTS.md` §7)

| ID | Lý do không sửa / hoãn | Nguồn quyết định |
|----|------------------------|------------------|
| `S-03` | Giữ `'unsafe-inline'` trong `script-src` của CSP (và chưa thêm COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config; cần chuyển sang nonce qua `proxy.ts` trước khi triển khai công khai nhiều người dùng. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-04` | Cảnh báo `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` chỉ thuộc `devDependencies` (`npm audit --omit=dev` exit `0`, `0` lỗ hổng trên `87` prod deps); nâng cấp major nằm ngoài phạm vi (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & `docs/PLAN.md` |
| `S-06` / `R2-09` | `src/core/excel.ts` dùng `Object.hasOwn(workbook.Sheets, sheetName)` (`sheets` là `Map`), không thêm `FORBIDDEN_KEYS.has(sheetName)` dư thừa. | Ngoài phạm vi / YAGNI |
| `S-09` | `assertSameOrigin` cho phép request thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng đa người dùng trên Internet. | Quyết định nền (`docs/SECURITY_AUDIT.md`, ngoài phạm vi) |
| `S-12` | `CARD_TYPE_ICONS[opt.value]` (`src/components/CardFormModal.tsx:58,577`) tra cứu object tĩnh bằng literal union `CardType` nội bộ. | `docs/SECURITY_AUDIT.md` (ghi nhận an toàn) |
| `S-13` | Chưa loại bỏ ký tự Bidi embedding/override/isolate (`\u202A-\u202E`, `\u2066-\u2069`) trong `normalizeTypedAnswer`; ngoài phạm vi. | `docs/SECURITY_AUDIT.md` (Gói A) |
| `S-14` | 2 inline `style={{ backgroundColor: seg.fill }}` trong `StudyInsights.tsx` chỉ dùng CSS var tĩnh (0 injection); hoãn ngoài phạm vi task. | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A / 2B) |
| `S-15` | `validateId()` cho phép giá trị dự trữ `'all'` trong backup JSON thủ công / `targetDeckId` (0 rủi ro auth/RLS/cross-user). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2A) / YAGNI |
| `S-16` | `bulk_cards_tx` nhận `p_now` nếu caller xác thực gọi trực tiếp PostgREST RPC (chỉ ảnh hưởng thẻ của chính caller; API route dùng `Date.now()`). | `docs/SECURITY_AUDIT.md` (Giai đoạn 2B) / YAGNI |
| `S-17` | Direct PostgREST RPC `create_card_with_variants_tx` tin `normTerm` và `bigint` timestamps đã kiểm tra biên (chỉ ảnh hưởng thẻ của chính caller). | `docs/SECURITY_AUDIT.md` (2026-12-27) |
| `S-18` | `pg_advisory_xact_lock(hashtextextended(..., 0))` dùng hash 64-bit toàn cụm (rủi ro đụng độ không đáng kể, không giữ khóa xuyên request trên PostgREST). | `docs/SECURITY_AUDIT.md` (2026-12-27) |
| `S-19` | `public.cards.id` là PK toàn cục nên direct PostgREST RPC đoán trùng ID nhận `409` chung (`23505`, không lộ dữ liệu); API route dùng `randomUUID()` 122 bit. | Thiết kế schema (`20261224000000`) |
| `S-20` | 4 RPC kế thừa trong `20261227020000` chưa kiểm tra trần `tags` ở tầng PL/pgSQL (chỉ API layer ép `<= 20 × 60`; direct RPC chỉ tác động chính `auth.uid()`). | `docs/SECURITY_AUDIT.md` (2026-12-27) |
| `S-21` | Ràng buộc thứ tự deploy Supabase (`20261227010000` → code `READY` → `20261227020000`) và rollback `42703` sau `DROP COLUMN`. | Ghi nhận vận hành (`R2N-02`, `AGENTS.md` §7) |
| `S-22` | `sanitizeSheetName('=Evil')` giữ nguyên `=` đầu tên sheet (Excel không thực thi công thức trong tên sheet, XML đã escape). | Hành vi sẵn có / YAGNI |
| `S-23` | `cleanText()` (`src/core/validation.ts:149-152`) chưa kẹp surrogate pair khi cắt `2000` code units; có sẵn ngoài diff 2026-12-28, không gây XSS/RCE/SQLi. | `docs/SECURITY_AUDIT.md` (2026-12-27) / ngoài phạm vi diff |
| `S-24` | `splitPosTokens` tách `raw` trước khi clamp (đã chặn ở UI/API) và `POS-07` kiểm `< 0xd800` thay vì ngoài `[0xd800, 0xdfff]`. | `docs/SECURITY_AUDIT.md` (2026-12-27) / YAGNI |
| `S-25` | `POS_INPUT_IDS[opt.code]` (`src/components/CardFormModal.tsx:32-37,448`) tra cứu object tĩnh bằng literal union `PosCode`, không nhận dữ liệu không tin cậy. | `docs/SECURITY_AUDIT.md` (2026-12-27, tương đồng `S-12`) |
| `S-26` | Inline `style={{ left, top }}` (`src/components/CardFormModal.tsx:431-435`) chỉ nhận số pixel từ DOM geometry & hằng số, không nhận dữ liệu người dùng; tương thích CSP hiện hành. | Ghi nhận mới đợt này (Info, an toàn) |
| `S-27` | `z-[60]` (`src/components/CardFormModal.tsx:439`) bị cô lập trong stacking context `z-50` của `DialogPrimitive.Content` (`src/components/ui/dialog.tsx:46`), luôn dưới root-level `ToastHost`. | Ghi nhận mới đợt này (Info, an toàn) |
| `R1P-05` | `POS_PANEL_FALLBACK_HEIGHT = 248` (`CardFormModal.tsx:42`) thấp hơn chiều cao thực `~278px` khoảng `~30px` ở 1 frame đầu, được `useEffect` (`syncPlacement(false)`) đo lại ngay sau commit; không ảnh hưởng bảo mật. | `docs/PLAN.md` §4.1 & `docs/REVIEW_ROUND_1.md` / `REVIEW_ROUND_2.md` |
| `R1P-06` | `scrollContainerRef` bị bỏ qua khi `!unclipped` (`dialog.tsx:33,42-81`) và truyền thêm `p-*` khi `unclipped` tạo padding kép; đã ghi JSDoc, chỉ `CardFormModal` dùng `unclipped` (`className="max-w-2xl"`). | `docs/PLAN.md` §3 & tương thích ngược |
| `R1P-07` | Kéo thanh cuộn cổ điển của `scrollContainerRef` ở chế độ `below` phát `pointerdown` ngoài `posFieldRef` và đóng popover; không ảnh hưởng bảo mật. | YAGNI / `docs/PLAN.md` §4.2 |
| `R1P-08` | `DialogPrimitive.Close` cuộn theo nội dung trong `scrollContainerRef` khi `unclipped={true}`; đồng nhất nhánh `!unclipped` và tránh đè thanh cuộn Windows. | `docs/PLAN.md` §3 |
| `R1P-09` | Slot 2 ẩn `*` thị giác nhưng giữ `aria-required="true"`; `R1O-03` & `R1O-05..09` (gồm `maxLength={2000}` cứng ở 3 ô chưa chạm) nằm ngoài diff 2026-12-28. | Yêu cầu trực tiếp người dùng & `docs/PLAN.md` §1 |
| `R1P-10` | Chưa kiểm thử trình duyệt thực `CFM-POS-01..06` (`375px–1440px`, Sáng/Tối, IME, screen reader) do giới hạn môi trường CLI; đã xác minh bundle CSS `.next/static/chunks/2l6v2575ef8gv.css` mới hơn cả 2 tệp nguồn. | `AGENTS.md` §1, §7 & giới hạn CLI |
| `R1P-11` | Đóng/thay thế `R1O-01` (`truncate` tại `640px`) và `R1O-02` (nhãn `sr-only` `#card-pos`) do thiết kế mới là popover dọc `w-full sm:w-56` có `<Label>` hiển thị trực tiếp. | `docs/PLAN.md` §2 & §4.2 (2026-12-28) |
| `R2P-04` | Chế độ `below` trên màn cảm ứng rất thấp khi vuốt ngoài `posFieldRef` đóng popover; tránh tự gọi `scrollIntoView` gây nhảy màn khi `Tab`. | YAGNI / `docs/REVIEW_ROUND_2.md` §5 |
| `R2P-05` | `DialogOverlay` dùng `bg-ink/40` (`dialog.tsx:20`) và `shadow-lg` mờ trên nền tối (hành vi có sẵn dùng chung, ngoài diff 2026-12-28). | Phạm vi diff & component dùng chung |
| `R2P-06` | Chuỗi trùng `"Chọn từ loại"` giữa `aria-label` nút chevron, `role="group"`, và tiêu đề popover; đều là accessible name hợp lệ. | YAGNI / minimal diff |
| `R2P-07` | `CardFormModal.tsx` không khóa inputs/popover khi `busy === true` (`R1M-06`) và viền `border-line` trang trí ngoài diff; không tạo rủi ro bảo mật (phía server vẫn kiểm tra giao dịch). | Mẫu UI hiện hữu & `R1M-06` / `R2O-07` |

**Phán quyết cuối cùng (Security Audit — `CardFormModal` 2-row layout & right-side `Từ loại` popover, 2026-12-28):** **`APPROVE`**
