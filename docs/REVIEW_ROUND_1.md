# Báo cáo Review Vòng 1 (`reviewer-1`) — AeroMech Lexicon

- **Ngày thực hiện**: 2026-12-23
- **Vai trò**: Round 1 Senior Code & Functional Reviewer (`reviewer-1`)
- **Phạm vi**: Toàn bộ `src/`, `scripts/`, `tests/`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `components.json`, `vitest.config.ts`, `package.json`, `package-lock.json`, `public/mau-tu-vung-co-khi-hang-khong.xlsx`, đối chiếu với `AGENTS.md` và `docs/PLAN.md`.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`**
- **Thống kê phát hiện**: **P0: 0** · **P1: 2** · **P2: 9** · **P3: 4** (Tổng: 15 mục)

---

## 1. Kết quả lệnh kiểm chứng

| Lệnh / Kiểm tra | Trạng thái | Ghi chú thực tế |
|------------------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript với `strict: true`, `noUncheckedIndexedAccess: true`, `noUnusedLocals: true`, `noUnusedParameters: true`. |
| `npm test` | *Chưa chạy bởi `reviewer-1`* | Chạy song song bởi subagent `tester` — không chạy đồng thời để tránh xung đột tài nguyên theo phân công. |
| `npm run build` | *Chưa chạy bởi `reviewer-1`* | Chạy song song bởi subagent `tester` sở hữu `.next` và `data/lexicon.db`. |
| Kiểm tra lockfile (`package-lock.json`) | **PASS** | `next@16.5.3`, `react@19.3.1`, `katex@0.19.1`, `xlsx@0.20.3` cài từ tarball chính thức `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. |
| Quét mẫu cấm & di sản cũ (`src/`, `scripts/`, `tests/`) | **PASS** | 0 kết quả code cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `renderToString`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`, `wordFamily`, `word_family`, `mau-tu-vung-chuyen-anh`. (2 khớp từ `\bany\b` đều là văn bản tiếng Anh thường.) |
| Kiểm tra ranh giới import | **PASS** | `src/core/*` không import `react`, `react-dom`, `next`, `katex`, `node:sqlite`. `src/components/*`, `src/hooks/*`, `src/utils/*` không import `@/server/*`, `node:sqlite`, `xlsx`. |
| Kiểm tra tệp cấu hình cũ | **PASS** | Không tồn tại `middleware.ts`, `src/middleware.ts`, `proxy.ts`, `tailwind.config.js`, `tailwind.config.ts`. |
| Kiểm tra `public/` | **PASS** | Chỉ có `mau-tu-vung-co-khi-hang-khong.xlsx` (39.652 bytes); file cũ đã được gỡ bỏ. |
| Kiểm tra route API (`src/app/api/**`) | **PASS** | Toàn bộ 18 route handler khai báo `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, dùng `await context.params` (route động) và gọi `assertSameOrigin()` trên mọi `POST`/`PATCH`/`DELETE`. |

---

## 2. Danh sách phát hiện theo mức độ nghiêm trọng

### P0 — Blocker (0)

*Không phát hiện lỗi P0.*

---

### P1 — Major (2)

#### `R1-01` — Thiếu migration schema SQLite cho DB cũ thiếu cột `formula`
- **Vị trí**: `src/server/db.ts` (dòng 21–47, 125–128); thiếu test tương ứng trong `tests/repository.test.ts`.
- **Đối chiếu kế hoạch**: `docs/PLAN.md` §4D và §7 (`REP-01..06`) yêu cầu rõ helper `migrateLegacySchema(db)` kiểm tra `PRAGMA table_info(cards)` và chạy `ALTER TABLE cards ADD COLUMN formula TEXT NOT NULL DEFAULT ''` nếu thiếu cột `formula`.
- **Mô tả & tác động**: `openLexiconDatabase()` chỉ chạy `CREATE TABLE IF NOT EXISTS cards (... formula ...)`. Khi mở một file `data/lexicon.db` cũ (từ bản *Lexicon — Chuyên Anh* dùng `word_family` và chưa có `formula`), lệnh `CREATE TABLE IF NOT EXISTS` bỏ qua bảng cũ. Ngay sau đó `createLexiconRepository()` chuẩn bị `insertCardStmt` / `updateCardContentStmt` có cột `formula` và ném lỗi SQLite `no such column: formula`, làm sập toàn bộ `/` và API (`500`).
- **Cách khắc phục đề xuất**:
  1. Thêm hàm `migrateLegacySchema(db)` ngay sau `db.exec(SCHEMA_SQL)` trong `src/server/db.ts`:
     ```ts
     const cols = db.prepare('PRAGMA table_info(cards)').all() as Array<{ name?: unknown }>;
     const hasFormula = cols.some((col) => col.name === 'formula');
     if (!hasFormula) {
       db.exec("ALTER TABLE cards ADD COLUMN formula TEXT NOT NULL DEFAULT ''");
     }
     ```
  2. Bổ sung bài test trong `tests/repository.test.ts` tạo một SQLite DB tạm có bảng `cards` schema cũ (có `word_family`, thiếu `formula`), sau đó mở bằng `createLexiconRepository(tmpPath)` để xác nhận migration không mất dữ liệu và thêm được cột `formula`.

#### `R1-02` — Phím tắt `A` (và nút phát âm ở chế độ Cloze) làm lộ đáp án trước khi lật thẻ
- **Vị trí**: `src/components/StudySession.tsx` (dòng 282–286 và dòng 442).
- **Tái hiện**:
  1. Mở một phiên học, chuyển sang chế độ **Đảo chiều (Reverse)** hoặc **Cloze** khi **chưa** bấm *Hiện đáp án*.
  2. Nhấn phím **`A`** → `onKeyDown` gọi `handlePronounce()` vô điều kiện và đọc to `currentCard.term`, làm lộ đáp án bằng âm thanh dù nút loa đã được ẩn ở chế độ Reverse (`effectiveMode !== 'reverse' || revealed`, dòng 442).
  3. Ngoài ra, ở chế độ **Cloze**, dòng 442 vẫn hiển thị nút phát âm ngay cả trước khi lật đáp án.
- **Cách khắc phục đề xuất**: Đồng nhất điều kiện cho cả nút loa (dòng 442) và phím tắt `A` (dòng 282):
  - Chỉ hiển thị nút phát âm và cho phép phím `A` khi `effectiveMode === 'standard' || revealed`.

---

### P2 — Minor (9)

#### `R1-03` — `ClozeText` không render công thức KaTeX nội tuyến `$...$` trong câu ví dụ
- **Vị trí**: `src/components/ClozeText.tsx` (dòng 11–44); dữ liệu bị ảnh hưởng: `src/core/seed.ts` (dòng 64: `Mach number` có `$0.3$`), `scripts/generate-sample-xlsx.mjs` (dòng 276: `rocket thrust equation` có `$A_e$`; dòng 360: `Poisson's ratio` có `$0.30$ to $0.33$`).
- **Tác động**: Các phân đoạn không phải chỗ trống (và chỗ trống khi đã mở đáp án) được xuất dưới dạng text thuần nên người học nhìn thấy nguyên chuỗi `$0.3$`, `$A_e$`, `$0.30$` thay vì ký hiệu toán KaTeX trên cả mặt trước chế độ Cloze lẫn mặt sau các chế độ khác.
- **Cách khắc phục đề xuất**: Trong `ClozeText.tsx`, dùng `<MathText text={segment.text} />` cho các `segment` không phải chỗ trống (giữ nguyên `src/core/cloze.ts` thuần, không import KaTeX). Có thể kiểm tra thêm để tránh `{{cloze}}` nằm cắt ngang cặp `$...$`.

#### `R1-04` — Chế độ Cloze ẩn hẳn `definitionEn` sau khi lật đáp án, và luôn hiện `meaningVi` gây lộ từ
- **Vị trí**: `src/components/StudySession.tsx` (dòng 504 và dòng 534–550).
- **Tác động**:
  1. Dòng 534 chỉ render `meaningVi` và `definitionEn` khi `effectiveMode === 'standard'`, khiến **chế độ Cloze không bao giờ hiện `definitionEn`** (kèm công thức KaTeX nội tuyến) ngay cả sau khi người học đã mở đáp án.
  2. Dòng 504 luôn hiện `Gợi ý: {currentCard.meaningVi}` ngay dưới ô Cloze. Với các thuật ngữ đồng gốc/tên riêng như `Reynolds number` (*số Reynolds*), `Mach number` (*số Mach*), `Bernoulli's principle` (*nguyên lý Bernoulli*), `Tsiolkovsky rocket equation`, `Carnot thermal efficiency`, `Brayton cycle`, `entropy`, gợi ý này trực tiếp tiết lộ từ cần điền.
- **Cách khắc phục đề xuất**: Hiển thị `definitionEn` (qua `<MathText />`) trong khối đáp án của cả chế độ `cloze` khi `revealed === true`; cân nhắc đưa `Gợi ý: meaningVi` sau nút bật/tắt gọn (*Hiện gợi ý*) hoặc mặc định ẩn ở chế độ Cloze.

#### `R1-05` — `POST /api/backup/restore` không cập nhật lại cookie SSR `lexicon_theme`
- **Vị trí**: `src/app/api/backup/restore/route.ts` (dòng 20–28).
- **Tác động**: `PATCH /api/settings` đồng bộ `settings.theme` sang cookie `lexicon_theme` để `layout.tsx` gắn sẵn `class="dark"` ngay lúc SSR. Tuy nhiên `POST /api/backup/restore` chỉ ghi SQLite mà không cập nhật cookie này, nên khi khôi phục một bản sao lưu có `theme` khác với hiện tại, lần tải lại trang kế tiếp sẽ bị nháy (FOUC) theo theme cũ trước khi client đồng bộ lại.
- **Cách khắc phục đề xuất**: Trên `NextResponse` trả về của `POST /api/backup/restore`, gọi `response.cookies.set(THEME_COOKIE_NAME, validated.value.state.settings.theme, { path: '/', maxAge: 31_536_000, sameSite: 'lax', httpOnly: false })` giống `src/app/api/settings/route.ts`.

#### `R1-06` — `autoMapColumns` ánh xạ nhầm `"Meaning (EN)"` sang `meaningVi` và bỏ sót `"Definition (EN)"`
- **Vị trí**: `src/core/excel.ts` (dòng 277–296).
- **Tái hiện**:
  - `normalizeHeader('Meaning (EN)')` → `'meaning en'`: không khớp quy tắc `definitionEn` (`/\benglish\s+meaning\b/`), lại khớp quy tắc `meaningVi` (`/\bmeaning(\s+vi|\s+vn)?\b/` không có neo kết thúc / negative lookahead).
  - `normalizeHeader('Definition (EN)')` → `'definition en'`: không khớp `/^definition$/` lẫn `/\bdef\s*(en|eng)\b/` → trả về `null`.
- **Cách khắc phục đề xuất**: Thêm `/\bdefinition\s*(en|eng|english)\b/` và `/\bmeaning\s*(en|eng|english)\b/` vào `definitionEn`; thêm `(?!\s+(?:en|eng|english)\b)` vào pattern `meaning` của `meaningVi`. Bổ sung case kiểm thử vào `tests/excel.test.ts`.

#### `R1-07` — Nút đổi giao diện ở `AppHeader` hiển thị sai icon và không tác dụng khi `theme === 'system'` trên OS dark mode
- **Vị trí**: `src/components/AppHeader.tsx` (dòng 46) và `src/components/LexiconApp.tsx` (dòng 59).
- **Tác động**: Khi người dùng chọn `Theo hệ thống` trong Settings và hệ điều hành đang dùng Dark mode, giao diện hiển thị tối nhưng `theme === 'dark'` trả về `false` → header vẫn hiện icon Mặt trăng (*Chuyển sang giao diện tối*), và bấm nút lại gọi `updateSettings({ theme: 'dark' })` khiến màn hình không đổi sáng.
- **Cách khắc phục đề xuất**: Theo dõi `resolvedTheme: 'light' | 'dark'` (dựa vào `matchMedia('(prefers-color-scheme: dark)')` khi `theme === 'system'`) trong `useLexiconApi`, truyền `isDark` thực tế cho `AppHeader` và đảo theo `resolvedTheme` trong `handleToggleTheme`.

#### `R1-08` — `CardBrowser` thiếu cơ chế bỏ qua response cũ (stale request race) khi đổi bộ lọc nhanh
- **Vị trí**: `src/components/CardBrowser.tsx` (dòng 90–114).
- **Tác động**: Đổi nhanh bộ thẻ / trạng thái / từ khóa tạo ra các yêu cầu `fetchCards(filters)` chồng lấp nhau mà không có `AbortController` hay sequence ID. Nếu response cũ về chậm hơn response mới, bảng sẽ hiển thị nhầm kết quả của bộ lọc cũ.
- **Cách khắc phục đề xuất**: Dùng `const reqIdRef = useRef(0)` tăng mỗi lần gọi `loadCards()` và chỉ gọi `setCards(result)` khi `reqId === reqIdRef.current` (hoặc truyền `AbortSignal` tới `fetch`).

#### `R1-09` — `resetCardProgress` vẫn để `review_logs` cũ có thể bị Undo khôi phục ngược lại; `undoLastReview` với `logId` cũ có thể ghi đè snapshot
- **Vị trí**: `src/server/repository.ts` (dòng 640–660 và dòng 734–800).
- **Tác động**:
  1. Khi người dùng bấm **Đặt lại SRS** trong `CardBrowser` (đưa thẻ về `new`), `review_logs` của thẻ đó vẫn giữ nguyên. Sau đó vào `StudySession` bấm **Hoàn tác**, Undo khôi phục lại trạng thái trước lượt ôn cuối (vô tình hủy bỏ thao tác đặt lại thủ công).
  2. Nếu client gọi thẳng `POST /api/study/undo` kèm một `logId` không phải mới nhất của thẻ đó, hàm khôi phục snapshot cũ và chỉ xóa log cũ, để lại các log mới hơn phía trên với `prevSnapshot` lệch trạng thái.
- **Cách khắc phục đề xuất**: Trong `undoLastReview`, nếu có `options.logId` thì kiểm tra log đó là log mới nhất của `card_id` (từ chối nếu không khớp). Với `resetCardProgress`, cân nhắc thêm cờ/mốc thời gian vô hiệu hóa undo (hoặc lọc bỏ khỏi `getLatestUndo` những log có `reviewed_at < card.updated_at` khi vừa reset) trong khi vẫn bảo toàn lịch sử heatmap.

#### `R1-10` — `MathText.tsx` gắn `aria-label` trên thẻ `<span>` không có `role` bao quanh MathML của KaTeX
- **Vị trí**: `src/components/MathText.tsx` (dòng 41–46).
- **Tác động**: Theo ARIA 1.2, `aria-label` trên phần tử generic (`<span>` không `role`) thường bị trình đọc màn hình bỏ qua, hoặc nếu được đọc lại có thể che khuất cây `.katex-mathml` chuẩn mà KaTeX tự sinh.
- **Cách khắc phục đề xuất**: Gỡ `aria-label={expr}` trên thẻ `<span>` generic để KaTeX `.katex-mathml` tự đảm nhiệm khả năng tiếp cận (hoặc gắn `role="math"` có kiểm chứng kèm ẩn nhánh `.katex-html` khỏi trình đọc màn hình).

#### `R1-11` — Cặp màu light-mode `--rating-hard` / `--rating-good` trên `--bg-subtle` đạt dưới ngưỡng WCAG AA 4.5:1
- **Vị trí**: `src/app/globals.css` (dòng 62, 73, 75).
- **Số liệu tính trực tiếp (WCAG relative luminance)**:
  - `#b45309` (`--rating-hard`) trên `#f0ece3` (`--bg-subtle`) = **4.26:1** (`< 4.5:1`).
  - `#15803d` (`--rating-good`) trên `#f0ece3` (`--bg-subtle`) = **4.25:1** (`< 4.5:1`).
  - Ghi nhận: tại các vị trí hiện tại (`bg-subtle/50` trên `#ffffff` ≈ `#f8f6f1` cho 4.65:1 / 4.64:1; `Badge` dùng `*-soft` cho 4.84:1 / 4.79:1) vẫn vừa đủ qua ngưỡng 4.5:1, nhưng khoảng dự phòng rất mỏng và bất kỳ text `text-hard` / `text-good` nào đặt trực tiếp trên `bg-subtle` sẽ rớt chuẩn AA.
- **Cách khắc phục đề xuất**: Làm đậm nhẹ light-mode `--rating-hard` (vd. `#9a4606`, ~5.3:1 trên `#f0ece3`) và `--rating-good` (vd. `#166534`, ~6.2:1 trên `#f0ece3`).

---

### P3 — Suggestion (4)

#### `R1-12` — Kiểm tra trước `ws['!ref']` trước khi gọi `XLSX.utils.sheet_to_json`
- **Vị trí**: `src/core/excel.ts` (dòng 150–162).
- Nếu file `.xlsx` lỡ định dạng kéo dài cả cột tới dòng `1.048.576`, `sheet_to_json` sẽ duyệt toàn bộ ma trận trước khi kiểm tra `MAX_ROWS_PER_SHEET`. Có thể giải mã `ws['!ref']` trước để từ chối sớm. Đồng thời lưu ý dòng tiêu đề đang tính gộp vào giới hạn `10.000` (tức 10.000 dòng dữ liệu + 1 dòng tiêu đề = 10.001 bị từ chối).

#### `R1-13` — Thiếu alias `math` cho cột `formula` và thiếu `ipa`/`pos` trong từ khóa tìm kiếm
- **Vị trí**: `src/core/excel.ts` (dòng 343–352, so với `docs/PLAN.md` §4E) và `src/server/repository.ts` (dòng 538–552).
- Cân nhắc thêm `/\bmath\b/` vào `HEADER_RULES` của `formula`, và đưa `card.ipa`, `card.pos` vào `haystack` tìm kiếm của `listCards`.

#### `R1-14` — Cải thiện nhỏ cho nội dung mẫu và hiển thị xem trước `formula`
- **Vị trí**: `src/core/seed.ts` (dòng 232: `entropy` có `meaningVi: 'entropy (...)'` tự lộ thuật ngữ tiếng Anh ở chế độ Reverse); `src/components/CardBrowser.tsx` (dòng 301: chỉ hiện nhãn `Công thức` thay vì snippet/tooltip); `src/components/ImportWizard.tsx` (dòng 562: bảng xem trước 10 dòng chỉ hiện `term` và `meaningVi`, chưa hiện cột `formula` đã ánh xạ).

#### `R1-15` — Dọn dẹp nhỏ, đồng bộ tài liệu và bổ sung test biên
- Đồng bộ tên hàm trong `docs/PLAN.md` §4B (`parseMathSegments`/`extractFormulaExpression`/`MAX_LATEX_LENGTH`) với code thực tế (`tokenizeMathText`/`normalizeFormulaInput`/`MAX_MATH_EXPR_LENGTH`), và tên file backup (`aeromech-lexicon-backup-YYYY-MM-DD.json`).
- `src/components/SettingsModal.tsx` (dòng 116): dùng hằng `MAX_BACKUP_BYTES` từ `@/core/types` thay cho `20 * 1024 * 1024`.
- `src/server/repository.ts` (`getBootstrap`, dòng 429): tránh gọi `listAllRawCards()` hai lần trong cùng một snapshot (truyền mảng `allCards` đã nạp vào hàm tính nội bộ).
- `src/app/api/import/commit/route.ts` (dòng 49–58): nếu client gửi trực tiếp `deckId: '__new__'` kèm `newDeckName` rỗng, trả `400` rõ ràng thay vì rơi xuống `getDeck('__new__')` (`404`).
- `src/core/excel.ts` (dòng 594–627): với `strategy === 'update'`, nếu DB đã có nhiều thẻ trùng từ (do lần nhập `keep` trước đó), `existingByNorm` chỉ cập nhật bản ghi cuối cùng.
- `src/components/CardBrowser.tsx` (dòng 84): bọc `deckNamesById` bằng `useMemo`.
- `src/components/MathText.tsx` (`FormulaBlock`): với biểu thức ghép kiểu `$a$ + $b$`, `normalizeFormulaInput` giữ nguyên dấu `$` khiến KaTeX báo lỗi cú pháp nhẹ — có thể ủy quyền sang `MathText` nếu phát hiện dấu `$` bên trong.
- Mở rộng test biên: `tests/srs.test.ts` (nhánh `Hard` ở step 1 `15m`, `relearning` rating `1/2/4`, clamp `MAX_INTERVAL_DAYS = 3650`); `tests/repository.test.ts` (undo bền vững qua 2 handle SQLite file tạm WAL + migration `R1-01`).

---

## 3. Hạng mục đạt chuẩn (Passed Cleanly)

- **Kiến trúc Next.js 16 & Tailwind v4**: App Router sạch, `serverExternalPackages: ['xlsx', 'node:sqlite']`, `cookies()` async, `@import "tailwindcss"`, `@custom-variant dark`, `@theme inline`, không `tailwind.config.js`, không `middleware.ts`.
- **shadcn/ui & Framer Motion**: 15 primitive Radix trong `src/components/ui/*` (dùng `Dialog`/`AlertDialog` qua `ConfirmDialog`, không `window.confirm`), bọc toàn ứng dụng bằng `<MotionConfig reducedMotion="user">`.
- **Theme SSR không FOUC**: Lưu DB `settings.theme` + cookie `lexicon_theme` (`SameSite=Lax`, `Path=/`, `Max-Age=31536000`), đọc bằng `await cookies()` tại `layout.tsx`, không inline `<script>`, không `localStorage`.
- **KaTeX an toàn**: `katex.render()` DOM API thuần, `trust: false`, `throwOnError: false`, `strict: 'ignore'`, `maxSize: 10`, `maxExpand: 1000`, `MAX_MATH_EXPR_LENGTH = 500`, container `overflow-x-auto` chống tràn ngang 375px, import `katex/dist/katex.min.css`.
- **SQLite & Bảo mật**: Prepared statements `?` 100%, `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, `WAL`, giao dịch `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK` cho mọi ghi nhiều bước (bao gồm `commitImport` đối chiếu live DB trong transaction và rollback deck mới khi lỗi), `assertSameOrigin` trên mọi mutation, `readBodyBytesWithLimit` chống chunked DoS, `parseJsonSafe` chặn prototype pollution, `makeContentDisposition` khử CRLF/quotes.
- **Động cơ SM-2 & Hàng đợi**: Xác định (`now` tường minh), learning `[1, 10]` phút, relearning `[10]` phút, ease floor `1.30`, clamp `intervalDays <= 3650`, mốc nửa đêm địa phương `addLocalDaysStartMs` an toàn DST/23:55, ưu tiên hàng đợi `learning > review > new`, đếm hạn mức ngày theo `prevState`, cảnh báo leech `lapses >= 8`, 3 màn hình hoàn tất phiên học phân biệt rõ ràng.
- **Excel & File mẫu**: SheetJS `0.20.3` chính thức, tắt `cellFormula`/`cellHTML`/`cellStyles`, giải mã CSV UTF-8 có/không BOM, chống formula injection (`=`, `+`, `-`, `@`, `\t`, `\r` và khoảng trắng đầu), `skip`/`update`/`keep` bảo toàn SRS & trường trống khi `update`, `public/mau-tu-vung-co-khi-hang-khong.xlsx` gồm 2 sheet / 25 thuật ngữ (15 + 10) với công thức LaTeX khớp `scripts/generate-sample-xlsx.mjs` và `tests/excel.test.ts`.


---

## Đợt Review Bổ Sung — 2026-12-24 (UI Cleanup & Instant Dark Mode)

- **Ngày thực hiện**: 2026-12-24 (commit nền `826287b` + working tree `git diff`)
- **Phạm vi**: `git diff` trên `AGENTS.md`, `src/app/globals.css`, `src/core/seed.ts`, `src/hooks/useLexiconApi.ts`, `src/components/DeckDashboard.tsx`, `src/components/CardBrowser.tsx`, `src/components/ImportWizard.tsx`, `src/components/CardFormModal.tsx`, `src/components/SettingsModal.tsx`, `src/components/LexiconApp.tsx`, `src/components/LoginForm.tsx`; rà soát bổ sung `src/components/AppHeader.tsx`, `src/components/StudySession.tsx`, `src/components/ReviewHeatmap.tsx`, `src/components/ConfirmDialog.tsx`, `src/app/layout.tsx`, `src/app/api/settings/route.ts`, `src/app/api/backup/restore/route.ts`, `src/app/api/reset-seed/route.ts`.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`**
- **Thống kê phát hiện**: **P0: 0** · **P1: 1** · **P2: 4** · **P3: 2** (Tổng: 7 mục)

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | `strict: true`, `noUncheckedIndexedAccess: true`, `noUnusedLocals: true`, `noUnusedParameters: true` — 0 lỗi, 0 import thừa (`CardDescription` đã gỡ khỏi `LoginForm.tsx`; vẫn đang dùng tại `DeckDashboard.tsx:292` và `ImportWizard.tsx:497,538`). |
| Quét mẫu cấm (`src/components/*.tsx`, `src/hooks/*.ts`) | **PASS** | 0 kết quả code cho `any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML` (1 dòng comment thường trong `StudySession.tsx:250`). |
| Accessibility của Radix Dialog | **PASS** | Toàn bộ 4 `<DialogContent>` (`CardFormModal.tsx:150`, `DeckDashboard.tsx:395,439`, `SettingsModal.tsx:154`) đều giữ `<DialogTitle>` + `<DialogDescription className="sr-only">`; `<AlertDialogContent>` (`ConfirmDialog.tsx:41`) giữ cả Title và Description hiển thị. |
| Cleanup timer & `theme-transitioning` khi unmount | **PASS** | `src/hooks/useLexiconApi.ts:152–162` gọi `window.clearTimeout` và gỡ class `theme-transitioning` khi unmount. |
| Hydration cookie `lexicon_theme` & `matchMedia` | **PASS** | `src/app/layout.tsx:18–20` (`themeCookie === 'dark'`) khớp giá trị khởi tạo `resolvedTheme` ở `useLexiconApi.ts:112–114` (không lệch hydration khi `theme === 'system'`); `useEffect` (dòng 177–188) đồng bộ OS preference và đăng ký/hủy `matchMedia('change')` đúng chuẩn. |
| Tác động `src/core/seed.ts` rỗng `description: ''` | **PASS** | `validateDeckCreate` / `validateDeckUpdate` / `validateAppState` (`src/core/validation.ts:183–214, 626`) chấp nhận chuỗi rỗng; `DeckDashboard.tsx:291` ẩn `<CardDescription>` khi rỗng. *(Lưu ý: DB đã seed trước đó vẫn giữ mô tả cũ cho đến khi sửa tay hoặc gọi `reset-seed`.)* |
| Kiểm tra `AGENTS.md` | **PASS** | Bổ sung quy tắc review bắt buộc 2 vòng (`reviewer-1` → `reviewer-2`) tại mục 7. |

### 2. Danh sách phát hiện (`R1B-*`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (1)

##### `R1B-01` — `updateSettings` gộp lạc quan toàn bộ `patch` nhưng `catch` chỉ rollback `theme`
- **Vị trí**: `src/hooks/useLexiconApi.ts:403–407, 418–426` (kích hoạt từ `src/components/SettingsModal.tsx:85–91`).
- **Tái hiện & tác động**:
  1. Người dùng mở **Cài đặt**, đổi `dailyNewLimit` (VD: `20 → 30`), `accent`, `defaultStudyMode` và `theme` (`light → dark`), rồi nhấn **Lưu cài đặt**.
  2. Vì `patch.theme !== undefined`, dòng `405` gọi `setSettings((prev) => ({ ...prev, ...patch }))`, ghi lạc quan **toàn bộ các trường** vào state React trước khi chờ API.
  3. Nếu `PATCH /api/settings` thất bại (`400`, `500`, mất mạng), nhánh `catch` (dòng `419–424`) chỉ hoàn lại `theme: rollbackTheme` (`lastConfirmedThemeRef.current`). Các trường còn lại (`dailyNewLimit`, `dailyReviewLimit`, `accent`, `defaultStudyMode`) **bị kẹt giá trị chưa lưu** trong client state (và `SettingsModal` dòng `59–67` còn đồng bộ lại từ `settings`, khiến mở lại modal hoặc bắt đầu phiên học dùng sai cấu hình cho tới khi reload).
  4. Đây là regression so với code cũ (trước đó `setSettings` chỉ chạy sau khi `res.ok`).
- **Cách khắc phục đề xuất**:
  - Đổi dòng `405` thành `setSettings((prev) => ({ ...prev, theme: nextTheme }));` để chỉ cập nhật lạc quan trường `theme`, giữ nguyên các trường cấu hình khác cho đến khi server xác nhận `res.ok` (hoặc nếu muốn optimistic toàn bộ thì chụp snapshot `prevSettings` và rollback đầy đủ khi request thất bại ở `reqId` hiện hành).

#### P2 — Minor (4)

##### `R1B-02` — Đua request `PATCH /api/settings` khi bấm đổi theme liên tiếp & `lastConfirmedThemeRef` bị cũ
- **Vị trí**: `src/hooks/useLexiconApi.ts:401, 411–436`.
- **Tái hiện & tác động**:
  1. **Lệch server DB/cookie**: Bấm nhanh `Light → Dark → Light` gửi 2 `PATCH` song song không tuần tự hóa. UI giữ đúng `'light'` nhờ guard `reqId !== themeReqIdRef.current`, nhưng nếu request #1 (`dark`) tới server *sau* request #2 (`light`), DB và cookie `lexicon_theme` lưu `'dark'` → tải lại trang bị nhảy ngược về giao diện tối.
  2. **Rollback sai mốc**: Bấm `Light → Dark` (`reqId=1`) rồi `Dark → System` (`reqId=2`). Nếu request #1 thành công trước (`reqId !== themeReqIdRef.current`), nhánh `else` dòng `434–436` **không** cập nhật `lastConfirmedThemeRef.current` (vẫn là `'light'`). Sau đó nếu request #2 thất bại, dòng `420` rollback UI về `'light'` dù server đã lưu `'dark'`.
- **Cách khắc phục đề xuất**:
  - Tuần tự hóa các request đổi theme (tối đa 1 `PATCH` đang bay + lưu `queuedTheme` mới nhất để gửi ngay khi cái trước xong) hoặc dùng `lastConfirmedReqIdRef` để chỉ cập nhật `lastConfirmedThemeRef` khi nhận response có `reqId` mới hơn. Tuần tự hóa giải quyết đồng thời cả lệch DB/cookie lẫn rollback sai mốc.

##### `R1B-03` — `restoreBackup()` không vô hiệu hóa request đổi theme đang bay
- **Vị trí**: `src/hooks/useLexiconApi.ts:167–172, 428–434, 495–518`.
- **Tái hiện & tác động**:
  1. Người dùng bấm đổi sang Dark (`reqId=1` đang bay, `themeReqIdRef = 1`, `settled = 0`).
  2. Người dùng khôi phục bản sao lưu JSON có `theme: 'light'`. Server ghi DB `'light'` và đặt cookie `lexicon_theme=light`.
  3. `applySnapshot(data.bootstrap)` bỏ qua `snap.settings.theme` vì `themeReqIdRef !== settledThemeReqIdRef`.
  4. Khi response cũ của `reqId=1` về sau (kể cả khi `PATCH` thực tế đã tới server *trước* `restoreBackup`), `reqId === themeReqIdRef.current` ghi đè `lastConfirmedThemeRef`, `settings.theme` và DOM ngược về `'dark'`, mâu thuẫn với DB & cookie vừa khôi phục.
  - *(Kiểm chứng bổ sung `resetSeed()`: cả `src/server/repository.ts:1075–1091` và `src/server/supabase-repository.ts:961–973` đều giữ nguyên `settings`, nên `resetSeed()` không làm cũ `lastConfirmedThemeRef` khi không có PATCH theme đang bay.)*
- **Cách khắc phục đề xuất**:
  - Trong `restoreBackup()`, ngay trước `applySnapshot(data.bootstrap)`, nâng `themeReqIdRef.current += 1; settledThemeReqIdRef.current = themeReqIdRef.current; lastConfirmedThemeRef.current = data.bootstrap.settings.theme;` để vô hiệu hóa mọi theme PATCH trước đó và áp dụng ngay theme của bản sao lưu lên DOM (`applyThemeWithTransition`).

##### `R1B-04` — Selector toàn cục `html.theme-transitioning *` với `!important` gây xung đột CSS transition và kích hoạt cả khi theme không đổi
- **Vị trí**: `src/app/globals.css:162–171`, `src/hooks/useLexiconApi.ts:403–406`, `src/components/SettingsModal.tsx:85–91`.
- **Tác động**:
  1. Khi `html.theme-transitioning` được gắn trong 220ms, `!important` ghi đè `transition-property`/`transition-duration`/`transition-timing-function` của toàn bộ phần tử con (ảnh hưởng tạm thời tới Tailwind `transition-transform`/`transition-all` như nút gạt `Switch`, `Progress`, hover scale logo; Framer Motion dùng JS/WAAPI nên không bị ảnh hưởng). `transition-delay` cũng chưa được đặt về `0ms`.
  2. Áp lên `*`, `*::before`, `*::after` buộc trình duyệt tính toán lại style và transition `fill`/`stroke`/`color`/`background-color` trên toàn bộ cây DOM lớn (bảng `CardBrowser` nhiều dòng, các span lồng của KaTeX, 84+ `<rect>` trong `ReviewHeatmap`).
  3. `SettingsModal.handleSave` luôn gửi trường `theme` dù người dùng không đổi giao diện → `isThemeChange` vẫn `true` và gắn `html.theme-transitioning` lên toàn trang 220ms một cách thừa thãi. *(Chi tiết nhỏ: `background-image` radial-gradient ở `globals.css:134–141` không transition được nên đổi tức thì trong khi nền đặc chuyển 180ms.)*
- **Cách khắc phục đề xuất**:
  - Chỉ tăng `themeReqIdRef` và bật `animate = true` khi `patch.theme` khác giá trị theme hiện tại (hoặc trong `SettingsModal`, chỉ gửi các trường đã thay đổi).
  - Cân nhắc bỏ `*::before`/`*::after` và `fill`/`stroke` hoặc thu hẹp phạm vi transition, đồng thời thêm `transition-delay: 0ms !important;` nếu giữ cơ chế class toàn cục.

##### `R1B-05` — Còn sót phụ đề tagline `"Cơ khí · Hàng không · SRS"` ở `AppHeader`
- **Vị trí**: `src/components/AppHeader.tsx:71–73`.
- **Mô tả**: Đợt dọn copy đã gỡ các phụ đề mô tả tương tự trong `LoginForm.tsx`, `DeckDashboard.tsx`, `CardBrowser.tsx`, `ImportWizard.tsx`, `SettingsModal.tsx` và footer `LexiconApp.tsx`, nhưng `AppHeader.tsx` chưa được chỉnh sửa và vẫn hiển thị dòng `<span className="hidden text-[11px] text-muted sm:inline whitespace-nowrap">Cơ khí · Hàng không · SRS</span>` ngay dưới tên thương hiệu.
- **Cách khắc phục đề xuất**: Gỡ dòng 71–73 trong `src/components/AppHeader.tsx` để đồng nhất với yêu cầu tối giản hóa phụ đề của người dùng. *(Các phụ đề chức năng còn lại trong `ImportWizard.tsx`, `CardFormModal.tsx`, `StudySession.tsx`, `ReviewHeatmap.tsx` đều là hướng dẫn thao tác/giới hạn hữu ích — nên giữ nguyên.)*

#### P3 — Suggestion (2)

##### `R1B-06` — Tinh chỉnh nhỏ về chuyển tiếp theme và sự nhất quán văn bản
- `src/hooks/useLexiconApi.ts:177–188, 406, 423, 433`: `useEffect([settings.theme])` chạy lại `applyThemeWithTransition(settings.theme, false)` ngay sau lần cập nhật lạc quan và sau khi API trả về (an toàn nhưng dư thừa 1 lượt `setResolvedTheme`); khi `PATCH` lỗi nhanh (<220ms), dòng `423` đảo `.dark` trong khi `theme-transitioning` vẫn còn trên `<html>` nên rollback vẫn chạy hiệu ứng mờ. Có thể giữ nguyên hoặc chủ động gỡ class nếu muốn rollback tức thì.
- `src/components/SettingsModal.tsx:158`: `<DialogDescription className="sr-only">` thiếu dấu chấm cuối câu so với các modal khác.
- `src/components/DeckDashboard.tsx:172–186` vs `src/components/ImportWizard.tsx:274–288`: nhãn nút tải file mẫu hơi khác nhau (`"Template hướng dẫn"` / `"File Excel mẫu"` vs `"Template hướng dẫn thêm thẻ"` / `"Tải file mẫu (25 thuật ngữ)"`).
- `src/app/layout.tsx:8–10`: `<meta name="description">` (không hiển thị trên UI) vẫn ghi `"SQLite cục bộ"` cả khi chạy chế độ Supabase.

##### `R1B-07` — Bổ sung unit test cho luồng optimistic theme trong `useLexiconApi`
- Hiện có 13 file test trong `tests/`, nhưng chưa có bài test nào cho logic `updateSettings` optimistic / rollback / race / `restoreBackup` của `src/hooks/useLexiconApi.ts`. Nên tách state machine nhỏ (hoặc mock `fetch` + `documentElement`) để kiểm thử các kịch bản: mixed patch fail rollback đủ trường, response đến lệch thứ tự, `restoreBackup` thắng PATCH đang bay, và `prefers-reduced-motion` không gắn `theme-transitioning`.


---

## Đợt Review Bổ Sung — 2026-12-24 (3 Loại Thẻ Đơn)

- **Ngày thực hiện**: 2026-12-24 (working tree `git diff` + 3 file mới: `src/core/typed-answer.ts`, `supabase/migrations/20261224172000_add_card_type.sql`, `tests/typed-answer.test.ts`)
- **Phạm vi**: Toàn bộ 20 file modified và 3 file untracked của tính năng **3 Loại Thẻ (`basic` / `reverse` / `typed`)** tạo lẻ & ôn tập.
- **Phán quyết (Verdict)**: **`APPROVE`** *(không có lỗi `P0`/`P1`; đề xuất xử lý các mục `P2`/`P3` ở đợt hoàn thiện kế tiếp)*
- **Thống kê phát hiện**: **P0: 0** · **P1: 0** · **P2: 5** · **P3: 4** (Tổng: 9 mục)

### 1. Kết quả kiểm chứng (chỉ đọc)

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **15/15 test files, 120/120 tests passed** (2.69s), bao gồm `typed-answer.test.ts` (6), `VAL-05`, `REP-07`, `REP-08`, và mapper tests. |
| Quét mẫu cấm & `src/core/` purity | **PASS** | 0 kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `new Function`, `window.confirm`, emoji surrogate pair; `src/core/*` không import React/DOM/`next/*`/`node:sqlite`. |
| Đối chiếu schema SQLite ↔ Supabase ↔ Mappers | **PASS** | `20261224172000_add_card_type.sql` khớp 100% với `20261224000000_init_aeromech_schema.sql`, `supabase-mappers.ts`, `supabase-repository.ts` và `db.ts`/`repository.ts` (đủ 28 cột Postgres / 27 cột SQLite, CHECK `('basic','reverse','typed')`, `SECURITY INVOKER`, `search_path = ''`, `revoke`/`grant` cả 4 RPC). |
| Bảo toàn `card_type` khi import `update` & backup cũ | **PASS** | `mergeCardContent()` (`src/core/excel.ts:739-778`) giữ nguyên `base.cardType`; `commit_import_tx` dùng `coalesce(nullif(u->>'cardType', ''), target.card_type)`; SQLite `commitImport` ghi lại `card.cardType`. `validateAppState()` mặc định `'basic'` khi v1 backup thiếu `cardType` và từ chối giá trị sai ở chế độ `strict: true`. |
| Migration SQLite cũ (`migrateLegacySchema`) | **PASS** | `src/server/db.ts:109-121` thêm an toàn cả `formula` và/hoặc `card_type` khi thiếu; đã kiểm chứng trường hợp thiếu đồng thời cả hai bằng `REP-08`. |
| Chống lộ đáp án (`reverse` / `cloze` / `typed`) | **PASS** | Nút loa (`StudySession.tsx:562`) và phím `A` (`StudySession.tsx:369`) đều chặn khi `effectiveView !== 'standard' && !revealed`. `formula`, `example`, `collocations`, `notes`, `aria-label` không lộ `term` trước khi mở đáp án. |
| Độ tương phản WCAG các cặp màu đánh giá/diff | **PASS** | Đã tính trực tiếp: Light `5.91:1 – 7.13:1`, Dark `8.30:1 – 11.72:1` (tất cả đều vượt xa ngưỡng AA 4.5:1). |
| Probe biên `src/core/typed-answer.ts` (Node ESM) | **Ghi nhận** | NFC/NFD tiếng Việt, surrogate pair (`👍`, `🚀`, `𝐀`), `Ω→Ω`, `\u00A0` khoảng trắng không ngắt và chuỗi `> 200` ký tự (`MAX_DP_CELLS = 40_000`) chạy đúng và không treo; phát hiện lỗi tách dấu tổ hợp không ghép trước (`R1C-03`) và lưu ý nhỏ `İ` (`R1C-07`). |

### 2. Danh sách phát hiện (`R1C-*`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (5)

##### `R1C-01` — `CardFormModal` reset toàn bộ dữ liệu đang nhập khi `decks` đổi tham chiếu (lỗi nền dễ lộ khi thoát `StudySession`)
- **Vị trí**: `src/components/CardFormModal.tsx:76-111` (liên quan `src/components/LexiconApp.tsx:41,52`).
- **Tái hiện & tác động**: Thoát màn hình học (`handleExitStudy` gọi nền `void api.refreshBootstrap().catch(() => {})` không await), bấm ngay `+` trên bộ thẻ hoặc **Thêm thẻ**, chọn `Nhập chính xác từ` và gõ dở `term`/`meaningVi`. Khi `refreshBootstrap()` trả về, `api.decks` có mảng mới khiến `useEffect([open, editingCard, initialDeckId, decks])` chạy lại và **xóa trắng toàn bộ form + đặt lại `cardType` về `'basic'`**.
- **Cách khắc phục đề xuất**: Loại `decks` khỏi dependency của `useEffect` reset form (hoặc chỉ reset khi `open` chuyển từ `false → true` / đổi `editingCard?.id`), và dùng một effect riêng chỉ gán fallback `decks[0]?.id` nếu `deckId` hiện tại đang rỗng.

##### `R1C-02` — Mâu thuẫn phím tắt `Esc` / `Enter` trong chế độ `Gõ từ` (`typed`)
- **Vị trí**: `src/components/StudySession.tsx:351-352, 364-368, 381-385, 941-952`.
- **Mô tả & tác động**:
  1. Ô `<Input>` tự động được focus khi vào thẻ `typed`, và dòng gợi ý ngay phía dưới ghi `Phím tắt: Enter kiểm tra · Esc thoát`. Tuy nhiên `if (isTypingTarget(e.target)) return;` chạy trước nhánh `key === 'escape'`, nên nhấn `Esc` trong ô nhập **không có tác dụng**.
  2. Nếu người dùng bấm ra nền thẻ (mất focus khỏi `<Input>`) sau khi đã gõ đáp án rồi nhấn `Enter`, nhánh dòng `381-385` gọi thẳng `setRevealed(true)` làm mất kết quả đối chiếu (`typedResult = null`) thay vì chấm điểm đáp án đã nhập.
- **Cách khắc phục đề xuất**: Cho phép `Esc` (khi không có `[role="dialog"], [role="alertdialog"]`) blur ô nhập (lần 1) hoặc thoát phiên học nếu ô trống (lần 2) — hoặc cập nhật dòng gợi ý cho chính xác; và ở nhánh `key === 'enter'` khi `effectiveView === 'typed' && !revealed && typedInput.trim().length > 0`, gọi `checkTypedAnswer(typedInput, currentCard.term)` trước khi đặt `revealed = true`.

##### `R1C-03` — `checkTypedAnswer` tách theo code point (`Array.from`) làm rời dấu tổ hợp không ghép trước
- **Vị trí**: `src/core/typed-answer.ts:138-140` và render `src/components/StudySession.tsx:752-759`.
- **Bằng chứng tái hiện (Node probe)**:
  - `checkTypedAnswer('v', 'v\u0307')` → `[{ text: 'v', status: 'match' }, { text: '\u0307', status: 'missing' }]`
  - `checkTypedAnswer('\u03C1\u0304', '\u03C1')` → `[{ text: 'ρ', status: 'match' }, { text: '\u0304', status: 'extra' }]`
  - `checkTypedAnswer('p\u0304', 'p\u0302')` → `[{ text: 'p', status: 'match' }, { text: '\u0304', status: 'wrong' }, { text: '\u0302', status: 'missing' }]`
- **Tác động**: Với ký hiệu kỹ thuật có dấu chấm đạo hàm / gạch ngang trung bình không có dạng dựng sẵn NFC (như `v̇`, `ρ̄`, `p̄`), dấu tổ hợp bị tách sang một thẻ `<span>` riêng làm vỡ hình dạng glyph và khó đọc với trình đọc màn hình.
- **Cách khắc phục đề xuất**: Tách chuỗi thành grapheme cluster bằng `Intl.Segmenter(undefined, { granularity: 'grapheme' })` (fallback sang `Array.from` nếu runtime thiếu `Intl.Segmenter`).

##### `R1C-04` — `CardFormModal`: nhãn `Label` thiếu `htmlFor` và nhãn `"Nhập chính xác từ"` sát ngưỡng bị cắt `truncate` ở breakpoint `sm:`
- **Vị trí**: `src/components/CardFormModal.tsx:189-221`.
- **Mô tả**:
  1. `<Label id="card-type-label">` sinh thẻ `<label>` không có `htmlFor` (nên dùng `<span>`/`<p>` hoặc `<fieldset>`/`<legend>` cho nhóm `RadioGroup`).
  2. Trong `sm:grid-cols-3` của `DialogContent max-w-2xl`, mỗi ô có khoảng `~128px` cho chữ ở `14px`, khiến chuỗi `"Nhập chính xác từ"` rất dễ bị cắt thành `"Nhập chính xác t..."` quanh mốc `640px`. (Trên mobile `375px`, `grid-cols-1` hiển thị gọn và không tràn ngang.)
- **Cách khắc phục đề xuất**: Dùng `<span id="card-type-label">` (hoặc `<fieldset>` + `<legend>`), giảm `truncate` thành `leading-tight` (hoặc dùng `opt.shortLabelVi` / `text-xs sm:text-[13px]` khi chật).

##### `R1C-05` — Thiếu kiểm thử bảo toàn `cardType` trong `commitImport` (`strategy: 'update'`) và các biên Unicode
- **Vị trí**: `tests/repository.test.ts` (sau `REP-08`) và `tests/typed-answer.test.ts`.
- **Mô tả**:
  - Chưa có bài test gọi `repo.commitImport()` với `strategy: 'update'` lên thẻ đang có `cardType: 'typed'` hoặc `'reverse'` để xác nhận khóa không bị ghi đè về `'basic'`.
  - `tests/typed-answer.test.ts` chưa kiểm tra các ca: dấu tổ hợp không ghép trước (`v\u0307`, `ρ\u0304`), dấu nháy cong `’` (`\u2019`), cả hai chuỗi đều chỉ có khoảng trắng (`'   '` vs `'  '`), và khác biệt mở rộng độ dài của `toLowerCase()` (`'İx'` vs `'i\u0307y'`).
- **Cách khắc phục đề xuất**: Bổ sung 1 test `REP-09` cho `commitImport` (`update` bảo toàn `cardType`) và mở rộng `typed-answer.test.ts`.

#### P3 — Suggestion (4)

##### `R1C-06` — Hiển thị dấu cách sai/dư/thiếu và giới hạn `maxLength` cho ô nhập `typed`
- **Vị trí**: `src/components/StudySession.tsx:70-74, 633-642, 752-759`.
- Khi `part.text === ' '` có `status: 'wrong' | 'extra' | 'missing'` (ví dụ `skin friction` vs `skin-friction`), dấu gạch ngang trên khoảng trắng rất mảnh khó nhận biết — có thể thêm `whitespace-pre-wrap` hoặc hiển thị ký hiệu `␣` kèm `.sr-only` `"khoảng trắng"`. Đồng thời cân nhắc gắn `maxLength={MAX_CELL_LENGTH}` (`2000`) lên `<Input>` ở dòng `633` để hạn chế cấp phát chuỗi lớn khi người dùng dán nhầm.

##### `R1C-07` — Nhất quán `toLowerCase()` giữa `isExact` và diff; cân nhắc dấu nháy cong `’` trên bàn phím di động
- **Vị trí**: `src/core/typed-answer.ts:34-36, 127-130`.
- `isExact` so sánh `.toLowerCase()` toàn chuỗi, trong khi `charsEqualIgnoreCase` so từng code point nên cặp như `'İx'` vs `'i\u0307y'` cho diff đánh sai `'İ'` và thiếu `'i\u0307'` dù chúng bằng nhau khi `.toLowerCase()`. Ngoài ra, `’` (`\u2019`) bị chấm sai với `'` (đúng hợp đồng `TYPED-04`, nhưng trên bàn phím iOS/mobile hay tự chuyển nháy thẳng thành nháy cong — có thể giữ strict hoặc ghi chú nhỏ nếu người dùng gặp phiền).

##### `R1C-08` — Đồng bộ nhãn `CARD_TYPE_META`, nhắc phím sau reveal và bảo toàn `cardType` khi xuất/nhập Excel
- **Vị trí**: `src/components/CardBrowser.tsx:323-333`, `src/components/StudySession.tsx:953-975`, `src/core/excel.ts:854`.
- `CardBrowser` nên tái sử dụng `CARD_TYPE_META` thay vì ghi cứng `'Ngược'`/`'Gõ từ'`; có thể cân nhắc thêm bộ lọc theo `cardType` ở phiên bản sau.
- Ở `StudySession.tsx:953-975`, sau khi đã lật đáp án ở thẻ `typed`, dòng gợi ý phím vẫn hiển thị `Space hiện đáp án` (chỉ cần nhắc `1–4`, `A`, `Z`, `Esc` khi `revealed === true`).
- `exportDeckToXlsxBytes` không xuất cột `cardType`, nên nếu xuất bộ thẻ có thẻ `reverse`/`typed` ra `.xlsx` rồi nhập lại vào bộ thẻ mới thì chúng sẽ trở về `'basic'` (chấp nhận được với phạm vi "tạo lẻ 3 loại thẻ", đáng cân nhắc bổ sung cột tùy chọn ở đợt sau).

##### `R1C-09` — Tinh chỉnh nhỏ về độ gọn mã và bố cục di động
- **Vị trí**: `src/components/StudySession.tsx:241-244, 418-446`, `src/components/DeckDashboard.tsx:332-369`.
- `StudySession` đang xóa `typedInput`/`typedResult`/`typedHint` ở cả `resetCardTransientState()` lẫn `useEffect([currentCardId, effectiveView])` — an toàn nhưng hơi lặp (chỉ cần giữ 1 nơi rõ ràng hoặc giữ effect khi `effectiveView` đổi do fallback `canCloze`).
- `tablist` chọn chế độ học chưa hỗ trợ mũi tên trái/phải roving tabindex (hành vi có sẵn từ trước).
- Hàng tiêu đề thẻ deck trong `DeckDashboard` nay có 4 nút icon (`+`, Xuất, Sửa, Xóa) nên ở `375px` chỉ còn `~155px` cho tên bộ thẻ (tự xuống dòng không tràn, ổn định).

### 3. Ghi chú xác minh luồng `DeckDashboard` tạo thẻ lẻ
- Khi có `0` bộ thẻ: nút **Thêm thẻ** ở toolbar bị vô hiệu hóa (`disabled={decks.length === 0}`, `DeckDashboard.tsx:214-217`), không có nút `+` nào hiện ra.
- Khi bấm `+` trên một bộ thẻ: mở `CardFormModal` chọn sẵn `deckId` của bộ đó (`DeckDashboard.tsx:100-103, 333-342`).
- Khi lưu thành công: `createCard` gọi `POST /api/cards` rồi `await refreshBootstrap()` (`useLexiconApi.ts:397-409`), cập nhật ngay thống kê deck và ribbon trên cùng.
- Khi API trả lỗi: `handleSubmit` trong `CardFormModal.tsx:148-156` giữ modal mở và hiển thị lỗi tiếng Việt rõ ràng.


---

## Đợt Review Bổ Sung — 2026-12-24 (Dọn nhãn CardFormModal)

- **Ngày thực hiện**: 2026-12-24 (working tree `git diff` chỉ gồm `src/components/CardFormModal.tsx` và `docs/PLAN.md`)
- **Phạm vi**: Độc lập kiểm tra `git diff -- src/components/CardFormModal.tsx` và mục `## Kế Hoạch Bổ Sung — 2026-12-24 (Dọn nhãn CardFormModal)` trong `docs/PLAN.md`, đối chiếu yêu cầu người dùng (*"xóa hết mấy cái trong ngoặc () và xóa cái trước để lại thẻ phân loại thôi . Cái nghĩa tiếng việt bỏ cái \* phía sau này đi thừa thải"*) và `AGENTS.md`.
- **Phán quyết (Verdict)**: **`APPROVE`** *(không có lỗi `P0`/`P1`; 1 ghi nhận `P2` về UX/a11y là hệ quả trực tiếp của yêu cầu người dùng, không chặn phát hành)*
- **Thống kê phát hiện**: **P0: 0** · **P1: 0** · **P2: 1** · **P3: 2** (Tổng: 3 mục)

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `git status --short --untracked-files=all` & `git diff --stat` | **PASS** | Chỉ thay đổi `docs/PLAN.md` (+68) và `src/components/CardFormModal.tsx` (+9/-15, diff `+24` tổng dòng đổi). Không chạm `src/core/types.ts`, `src/core/excel.ts`, `src/core/validation.ts`, `ImportWizard.tsx`, `scripts/`, `public/*.xlsx` hay `tests/`. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript. |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **15/15 test files, 123/123 tests passed** (1.43s). |
| `npm run build` (`next build`) | **PASS (exit 0)** | Build production Next.js 16.5.3 (Turbopack) thành công, 0 lỗi (compile 1023ms, TS 1788ms). |
| Đối chiếu `CardFormModal.tsx` ↔ yêu cầu & `docs/PLAN.md` | **PASS** | Đúng 9 `<Label>` cập nhật: `card-ipa` (`Phiên âm`), `card-meaning-vi` (`Nghĩa tiếng Việt`), `card-def-en` (`Định nghĩa tiếng Anh`), `card-formula` (`Công thức / Phương trình`), `card-example` (`Câu ví dụ`), `card-colloc` (`Cụm từ đi kèm / Thuật ngữ liên quan`), `card-syn` (`Đồng nghĩa`), `card-ant` (`Trái nghĩa`), `card-tags` (`Thẻ phân loại`). Giữ nguyên `card-notes` và 4 nhãn ngoài phạm vi (`Bộ thẻ *`, `Loại thẻ *`, `Thuật ngữ / Cụm từ *`, `Từ loại / Phân loại`). Không còn `(...)` nào ở nhãn hiển thị. |
| Vệ sinh TSX / React / `AGENTS.md` | **PASS** | 0 kết quả cho `any`, `@ts-ignore`/`@ts-expect-error`, `dangerouslySetInnerHTML`, `innerHTML`, `window.confirm`, `localStorage`. Thẻ `<code>` thừa trong 2 nhãn `card-def-en` và `card-example` đã được gỡ sạch. |
| Liên kết `htmlFor`/`id` & `aria-*` | **PASS** | Toàn bộ cặp liên kết giữ nguyên chính xác (`card-deck`, `card-type-label`/`aria-labelledby` + `card-type-*`, `card-term`, `card-ipa`, `card-pos`, `card-meaning-vi`, `card-def-en`, `card-formula`, `card-example`, `card-colloc`, `card-syn`, `card-ant`, `card-notes`, `card-tags`, `card-suspended` có `aria-label`). `<DialogDescription className="sr-only">` (`CardFormModal.tsx:180-182`) vẫn được giữ nguyên. |
| Bảo toàn validation & hợp đồng Excel | **PASS** | `handleSubmit` (`CardFormModal.tsx:139-141`) vẫn chặn `meaningVi` rỗng với `'Vui lòng nhập nghĩa tiếng Việt.'`; `src/core/validation.ts:260-263`, `CARD_FIELD_META` (`src/core/types.ts:289-303`) và `src/core/excel.ts:887` hoàn toàn không bị thay đổi. |
| Đối chiếu tham chiếu chéo trong `docs/PLAN.md` | **PASS** | `excel.ts:887`, `StudySession.tsx:850,873,890,904`, `CardBrowser.tsx:311` và `ImportWizard.tsx:519` khớp thực tế. |

### 2. Danh sách phát hiện (`R1D-*`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (1)

##### `R1D-01` — Bỏ `*` ở nhãn `Nghĩa tiếng Việt` tạo bất nhất dấu hiệu trường bắt buộc trên UI/a11y *(chủ đích theo yêu cầu người dùng)*
- **Vị trí**: `src/components/CardFormModal.tsx:139-141, 180-182, 188, 205, 244, 279` (liên quan `src/core/validation.ts:260-263` và `AGENTS.md` §2).
- **Mô tả thực tế**: `meaningVi` vẫn là trường **bắt buộc** khi submit ở cả client (`CardFormModal.tsx:139-141`) lẫn server (`validation.ts:260-263`), và `<DialogDescription className="sr-only">` (dòng `181`) vẫn thông báo *"Chỉ Thuật ngữ và Nghĩa tiếng Việt là bắt buộc."*. Tuy nhiên sau khi bỏ `*` ở dòng `279`, 3 trường `Bộ thẻ *` (`:188`), `Loại thẻ *` (`:205`) và `Thuật ngữ / Cụm từ *` (`:244`) vẫn có dấu `*`, còn `Nghĩa tiếng Việt` nhìn như trường tùy chọn đối với người dùng thị giác cho tới khi bấm lưu. Ngoài ra, cả `card-term` lẫn `card-meaning-vi` đều chưa gắn `aria-required="true"` hay `aria-invalid` khi báo lỗi.
- **Khuyến nghị**: Không hoàn tác vì đây là yêu cầu trực tiếp của người dùng. Có thể cân nhắc cải thiện không ảnh hưởng thị giác ở đợt sau bằng cách gắn `aria-required="true"` trên `card-term` / `card-meaning-vi` và `aria-invalid` khi submit lỗi (đồng thời xác nhận với người dùng nếu muốn thống nhất hoàn toàn quy ước `*` trên cả form).

#### P3 — Suggestion (2)

##### `R1D-02` — Mất gợi ý ký tự phân cách phụ (`|` cho `collocations`, `,` cho `tags`) và nhắc cú pháp sau khi người dùng bắt đầu nhập
- **Vị trí**: `src/components/CardFormModal.tsx:290-296, 319-325, 330-336, 374-380` (đối chiếu `splitListField` tại `src/core/cloze.ts:20-26` và `splitTagsInput` tại `src/core/cloze.ts:28-41`).
- **Mô tả**: Sau khi bỏ các đoạn hướng dẫn trong ngoặc trên `<Label>`, placeholder chỉ minh họa `;` cho `card-colloc` và `card-tags` nên người dùng không còn thấy trên giao diện rằng `|` cũng tách được cụm từ đi kèm và `,` cũng tách được thẻ phân loại; tương tự, gợi ý `$...$` (`card-def-en`) và `{{...}}` (`card-example`) biến mất ngay khi ô có nội dung.
- **Khuyến nghị**: Giữ nguyên bản hiện tại cho đúng yêu cầu tối giản hóa nhãn của người dùng; nếu thực tế sử dụng thấy dễ quên cú pháp, có thể thêm dòng chú thích mờ ngắn hoặc tooltip biểu tượng `(?)` ở đợt sau.

##### `R1D-03` — Khác biệt nhẹ có chủ đích giữa nhãn `CardFormModal` và `CARD_FIELD_META` + lưu ý số dòng sau chỉnh sửa trong `docs/PLAN.md`
- **Vị trí**: `src/components/CardFormModal.tsx:256, 279, 374` vs `src/core/types.ts:291, 293, 301` (`ImportWizard.tsx:519`); `docs/PLAN.md` §2.
- **Mô tả**: `CardFormModal` nay dùng `Phiên âm`, `Nghĩa tiếng Việt`, `Thẻ phân loại` trong khi danh sách ánh xạ cột của `ImportWizard` vẫn đọc `CARD_FIELD_META.labelVi` (`Phiên âm (IPA)`, `Nghĩa tiếng Việt *`, `Học phần / Thẻ phân loại`). Đây là đánh đổi hợp lý đã được ghi rõ tại `docs/PLAN.md` §3 nhằm bảo toàn header Excel và file mẫu. Ngoài ra, bảng §2 trong `docs/PLAN.md` ghi số dòng *trước khi sửa* (`303–305` → nay là `301`, `323–325` → `319`, `336` → `330`, `347` → `341`, `358` → `352`, `369` → `363`, `380` → `374`).
- **Khuyến nghị**: Không cần sửa code; giữ ghi chú để đối chiếu khi cập nhật `changes/` và vòng review 2.


---

## Đợt Review Bổ Sung — 2026-12-24 (Cổng sửa lỗi & ARIA CardFormModal)

- **Ngày thực hiện**: 2026-12-24 (kiểm tra độc lập working tree `git diff -- AGENTS.md src/components/CardFormModal.tsx docs/PLAN.md`)
- **Phạm vi**: `AGENTS.md` (§7, §8, §9), `src/components/CardFormModal.tsx` (ARIA & hàng `card-suspended`), `docs/PLAN.md` (cập nhật số dòng lịch sử & kế hoạch cổng sửa lỗi/ARIA). Không chỉnh sửa `src/`, `tests/`, `AGENTS.md`, `docs/PLAN.md`, `CHANGELOG.md` hay `changes/`.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(**0 P0 · 0 P1 · 0 P2 · 2 P3 cần hành động** — toàn bộ mã nguồn `src/components/CardFormModal.tsx` đạt chuẩn; chỉ còn 2 chỉnh sửa nhỏ về tính nhất quán tài liệu trong `AGENTS.md` và `docs/PLAN.md` cần hoàn tất trước khi chuyển sang `reviewer-2`)*
- **Thống kê phát hiện**: **Actionable**: P0: 0 · P1: 0 · P2: 0 · P3: 2 (`R1E-01`, `R1E-02`) | **Chủ đích giữ nguyên / hoãn**: 6 mục (bảng §3)

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status` & phạm vi diff | **PASS** | Chỉ 3 tệp modified: `AGENTS.md`, `docs/PLAN.md`, `src/components/CardFormModal.tsx` (không file untracked). |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`exit 0`)** | 0 lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **PASS (`exit 0`)** | **15/15 test files, 123/123 tests passed** (`1.53s`). |
| `npm run build` (`next build`) | **PASS (`exit 0`)** | Next.js `16.5.3` (Turbopack) biên dịch thành công (`931ms`), TypeScript `1862ms`, 25 route `ƒ (Dynamic)` + `ƒ Proxy (Middleware)`. |
| `AGENTS.md` (§1–§6 & block Next.js tự sinh) | **PASS** | Đã so sánh byte-for-byte với `HEAD`: **§1–§6 giữ nguyên 100%**, cả hai block `BEGIN:nextjs-agent-rules` và `BEGIN:nextjs-agent-upgrade` **giữ nguyên 100%**. |
| `AGENTS.md` (§7, §8, §9 — cổng sửa lỗi tuần tự) | **PASS (có 1 góp ý P3 `R1E-01`)** | §7 (`:160–167`), §8 (`:174, :177, :181–182`), và §9 (`:190–191`) đều quy định rõ và thống nhất: cấm nhảy cổng `reviewer-1` → `reviewer-2` → `security-auditor` → `changelog-writer` khi còn mục cần hành động chưa sửa hoặc chưa kiểm chứng `typecheck`/`test`/`build` exit `0`; bắt buộc ghi rõ mục không sửa kèm đủ 3 thông tin (mã ID, lý do, nguồn quyết định). |
| `CardFormModal.tsx` — bảo toàn nhãn hiển thị & vệ sinh mã | **PASS** | Cả **13/13** thẻ `<Label>` khớp byte-for-byte với `HEAD` (`Nghĩa tiếng Việt` không có `*`). Toàn bộ file chuẩn **NFC**, **0** HTML5 `required` (chỉ có 3 `aria-required="true"`), **0** `aria-invalid="false"`, **0** `any`, `@ts-ignore`/`@ts-expect-error`, `dangerouslySetInnerHTML`. |
| `CardFormModal.tsx` — máy trạng thái `errorField` & ARIA | **PASS** | `CardFormErrorField = 'deck' \| 'term' \| 'meaningVi'` (`:38, :77`). Cả 9 điểm cập nhật (`useEffect` reset `:89–90`, 3 nhánh lỗi `handleSubmit` `:135–149`, submit hợp lệ `:151–153`, API `catch` `:176–179`, 3 handler sửa đúng ô `:200–206, :271–277, :315–321`) đều ghép đôi `error` và `errorField` nhất quán — không bao giờ phát `aria-describedby` trỏ ID treo. `<DialogDescription className="sr-only">` (`:189–191`) ghi đúng 3 trường bắt buộc; `<p id="card-form-error" role="alert">` (`:447`) báo lỗi rõ ràng kể cả lỗi API (`errorField === null`). |
| `CardFormModal.tsx` — hàng công tắc `card-suspended` | **PASS** | Container (`:425`) có `gap-3`, khối chữ (`:426`) có `min-w-0` (không tràn ngang `375px`), `<label htmlFor="card-suspended">` (`:427–432`) giữ `text-sm font-medium text-ink` + `cursor-pointer`, `<p id="card-suspended-desc">` (`:433–435`), `<Switch id="card-suspended" aria-describedby="card-suspended-desc" />` (`:437–442`) đã bỏ `aria-label` thừa. |
| Kiểm tra thực tế primitive `src/components/ui/*` & `node_modules/@radix-ui/*` | **PASS** | `input.tsx:13`, `select.tsx:21`, `switch.tsx:16` truyền `...props` thẳng xuống phần tử gốc. Xác minh trực tiếp trong `node_modules/@radix-ui/react-select@2.5.1/dist/index.mjs` (`...triggerProps` spread **sau** `"aria-required": context.required` trên `<button type="button" role="combobox">`) và `node_modules/@radix-ui/react-switch@1.4.6/dist/index.mjs` (`...switchProps` spread **sau** `"aria-checked"` / `"aria-required"` trên `<button type="button" role="switch">`, không đẩy `id`/`aria-*` xuống `SwitchBubbleInput`). |
| `docs/PLAN.md` — kiểm chứng sửa số dòng (`R1D-03` / `R2D-02`) | **PASS (có 1 góp ý P3 `R1E-02`)** | Đã đối chiếu với `git show HEAD:src/components/CardFormModal.tsx`: toàn bộ **10 dòng** trong bảng §2 (`:309–318`: `256, 279, 290, 301, 319, 330, 341, 352, 363, 374`) và bước §5.1 (`:349`) khớp **chính xác 100%** với `HEAD` (sau dọn nhãn), đồng thời giữ lại số dòng lịch sử trước sửa trong ngoặc. *(Các dòng dẫn chiếu trong §3 của kế hoạch ARIA cũng khớp 100% với `HEAD` trước khi áp dụng patch ARIA; sau patch ARIA các thẻ `<Label>` dịch xuống `:288, :311, :331, :342, :360, :371, :382, :393, :404, :415` đúng như ghi chú đầu §3.)* |

### 2. Phát hiện CẦN HÀNH ĐỘNG (phải sửa & kiểm chứng lại trước khi vào `reviewer-2`)

#### P0 / P1 / P2 (0)
*Không phát hiện lỗi P0, P1 hoặc P2.*

#### P3 — Actionable (2)

##### `R1E-01` — `AGENTS.md` §8: mục `5. security-auditor` thiếu mệnh đề điều kiện cổng trước và ngược thứ tự đánh số với luồng thực thi
- **Vị trí**: `AGENTS.md:10, 180–181`.
- **Mô tả cụ thể**:
  - Dù §7 (`:160–166`), §8 dòng dẫn (`:174`), §8 mục `2. coder` (`:177`) và §9 (`:190`) đều chốt nhất quán thứ tự **`reviewer-1` → sửa & kiểm chứng → `reviewer-2` → sửa & kiểm chứng → `security-auditor` → sửa & kiểm chứng → `changelog-writer`**, trong danh sách đánh số §8 thì:
    1. Mục `5. security-auditor` (`:180`) thiếu mệnh đề tiền điều kiện **`"sau khi vòng 2 đã sửa và kiểm chứng xong"`** (trong khi mục `6. reviewer-2` `:181` có `"sau khi vòng 1 đã sửa và kiểm chứng xong"` và mục `7. changelog-writer` `:182` có `"Sau khi cả 2 vòng review và kiểm toán bảo mật đều đã khép kín"`).
    2. Số thứ tự `5. security-auditor` / `6. reviewer-2` (`:180–181`, và danh sách mở đầu dòng `:10` có sẵn từ `HEAD`) vẫn xếp `security-auditor` trước `reviewer-2`, dễ gây nhầm khi đọc lướt.
- **Cách khắc phục đề xuất**: Trong `AGENTS.md`, bổ sung `"sau khi vòng 2 đã sửa và kiểm chứng xong"` vào mô tả `security-auditor` (`:180`), đồng thời cân nhắc đổi thứ tự `5. reviewer-2` ↔ `6. security-auditor` (và cập nhật dòng `:10` cho đồng nhất). Không động vào §1–§6 và 2 block Next.js tự sinh.

##### `R1E-02` — `docs/PLAN.md:457`: ghi cụ thể mã `R2D-03(2)` ở bảng mục chủ đích không sửa
- **Vị trí**: `docs/PLAN.md:457`.
- **Mô tả cụ thể**: Hàng 4 của bảng §4 ghi `R2D-03 (placeholder card-pos ở 375px)`. Thực tế `R2D-03(1)` (hàng công tắc `card-suspended`) và `R2D-03(3)` (`DialogDescription`) **đã được sửa** trong đợt này; chỉ riêng `R2D-03(2)` được giữ nguyên. Ghi `R2D-03(2)` giúp đối chiếu truy vết rõ ràng, không gây hiểu nhầm rằng toàn bộ `R2D-03` bị bỏ qua.
- **Cách khắc phục đề xuất**: Đổi `` `R2D-03` (placeholder `card-pos` ở `375px`) `` thành `` `R2D-03(2)` (placeholder `card-pos` ở `375px`) `` tại `docs/PLAN.md:457`.

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `reviewer-2`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1D-01` (dấu `*` thị giác) | P2 | Không khôi phục dấu `*` sau `Nghĩa tiếng Việt`; đã bù trừ ngữ nghĩa trợ năng bằng `aria-required`, `aria-invalid`, `aria-describedby`, `role="alert"`, và `DialogDescription`. | Yêu cầu trực tiếp của người dùng (*"bỏ cái \* phía sau này đi thừa thải"*) |
| `R1D-02` / `R2D-02(a)` | P3 | Không thêm lại gợi ý trong ngoặc `(...)` / `$...$` / `{{...}}` trên `<Label>` để giữ form gọn. | Yêu cầu trực tiếp của người dùng (*"xóa hết mấy cái trong ngoặc ()"*) |
| `R1D-03` (chênh nhãn vs `CARD_FIELD_META`) | P3 | Giữ nguyên `CARD_FIELD_META` trong `src/core/types.ts` để bảo toàn header xuất/nhập Excel, `ImportWizard` và 2 file `.xlsx` mẫu. | Quyết định kiến trúc đã chốt tại `docs/PLAN.md` |
| `R2D-03(2)` (placeholder `card-pos` ở `375px`) | P3 | Placeholder `"n. / law / abbr. / unit"` chỉ cắt nhẹ bên trong `<input>` cột hẹp ở `375px` (không tràn trang, cả 2 nhãn vẫn đủ chữ). | Ngoài phạm vi đợt ARIA không đổi giao diện (`docs/PLAN.md` §4) |
| `R1E-03` (`useEffect` fallback `decks` tại `CardFormModal.tsx:125–128`) | P3 | `useEffect` gán `deckId` khi `decks` nạp trễ không xóa `errorField === 'deck'` (vì bỏ qua `onValueChange`). Cả `CardBrowser.tsx:212` và `DeckDashboard.tsx:217` đều `disabled={decks.length === 0}` nên nhánh này không kích hoạt được qua UI bình thường. | Ngoài phạm vi / YAGNI (ghi nhận phòng xa, không cần tăng diff code) |
| `R1E-04` (bấm Submit 2 lần liên tiếp cùng lỗi / không tự `.focus()` ô lỗi / `Loại thẻ *` không có `aria-required`) | P3 | Bấm Submit lặp lại giữ nguyên node `role="alert"` (đã chấp nhận trong `docs/PLAN.md` `CFM-A11Y-02`); `cardType` luôn có giá trị mặc định `'basic'` và bị chặn giá trị rỗng nên `DialogDescription` chỉ liệt kê đúng 3 trường kiểm tra trong `handleSubmit`. | YAGNI / phạm vi `docs/PLAN.md` §3 & §5 |



---

## Đợt Review Bổ Sung — 2026-12-25 (Nâng cấp màu sắc Heatmap chuỗi học)

- **Ngày thực hiện**: 2026-12-25 (kiểm tra độc lập working tree `git diff -- src/app/globals.css src/components/ReviewHeatmap.tsx docs/PLAN.md`)
- **Phạm vi**: Đối chiếu thay đổi với `AGENTS.md`, `docs/PLAN.md` (§1–§6 đợt 2026-12-25), và phản hồi người dùng (*"đoạn này từng ô cho steak nên thêm màu sắc vào chứ nhỉ. Tôi thấy hơi tối"*). Không chỉnh sửa `src/`, `tests/`, `AGENTS.md`, `docs/PLAN.md`, `CHANGELOG.md` hay `changes/`.
- **Phán quyết (Verdict)**: **`APPROVE`** *(**0 P0 · 0 P1 · 0 P2 · 0 P3 cần hành động** — đủ điều kiện chuyển thẳng sang cổng `reviewer-2`)*
- **Thống kê phát hiện**: **Actionable**: P0: 0 · P1: 0 · P2: 0 · P3: 0 | **Chủ đích giữ nguyên / hoãn**: 5 mục P3 (`R1F-01`–`R1F-05`, bảng §3)

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status` & phạm vi diff | **PASS** | Chỉ 3 tệp modified: `docs/PLAN.md` (+156), `src/app/globals.css` (+18/-9), `src/components/ReviewHeatmap.tsx` (+59/-31) — tổng `233 insertions(+), 40 deletions(-)`. Không thêm dependency, không chạm `src/core/`, `DeckDashboard.tsx`, API hay DB. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`exit 0`)** | 0 lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **PASS (`exit 0`)** | **15/15 test files, 123/123 tests passed** (`998ms`), gồm `tests/stats.test.ts`. |
| `npm run build` (`next build`) | **PASS (`exit 0`)** | Next.js `16.5.3` (Turbopack) biên dịch thành công (`638ms`), TypeScript `1299ms`. |
| Tailwind v4 CSS bundle (`.next/static/chunks/1s_uhc72lfy95.css`, `68.806` bytes) | **PASS** | Đã xác minh phát sinh đủ `.bg-heat-0..4`, `.border-heat-0-border`, `.border-transparent`, `.h-3`, `.w-3`, `.rounded-\[2\.5px\]`, `.gap-1\.5`, 3 alias `--color-heat-0-border` / `--color-heat-future-border` / `--color-heat-today-ring`, và cả 8 biến `--heat-*` trong cả `:root` lẫn `.dark`. *(Ghi chú: các tệp cũ dưới `.next/dev/static/chunks/` là cache dev server trước khi sửa.)* |
| Vệ sinh TSX, 0 inline hex & View Transitions | **PASS** | 0 mã `#hex` trong `src/components/ReviewHeatmap.tsx`; 0 `any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`. `html.theme-transitioning` (`globals.css:178–183`) chỉ transition `background-color, color` trên `html`/`body` nên không gây xung đột hay kẹt màu với biến `--heat-*` hoặc `::view-transition-*`. |
| Độ tương phản, độ sáng đơn điệu & `ΔE` (tính độc lập bằng Node) | **PASS** | Toàn bộ số liệu khớp chính xác `docs/PLAN.md` §3.B–C (`L` tới 4 chữ số thập phân, `CR`/`ΔE` tới 2/1 chữ số): **Dark** đơn điệu tăng `surface (0.0138) < heat-0 (0.0249) < heat-1 (0.0959) < heat-2 (0.2178) < heat-3 (0.4221) < heat-4 (0.6554)`, bước `0→1` `CR = 1.95:1`, `ΔE = 44.7` (`CR` vs surface `2.29:1`), `heat-future-border = 3.04:1`, `heat-today-ring = 15.02:1` vs surface; **Light** đơn điệu giảm `1.0000 > 0.7942 > 0.6632 > 0.4363 > 0.2049 > 0.0733`, `heat-future-border = 3.03:1`, `heat-today-ring = 16.91:1` vs surface; `text-secondary` trên surface `6.42:1` (tối) / `6.89:1` (sáng). |
| Mô phỏng mù màu (Brettel/Viénot linear sRGB) | **PASS (có ghi nhận `R1F-03`)** | **Dark** `0 vs 1`: `1.88:1` (deuter) / `2.09:1` (protan); các bậc `1→4`: `1.46–1.88:1`. **Light** `0 vs 1`: `1.23:1` (deuter) / `1.11:1` (protan), bù trừ bằng viền `heat-0-border` chỉ hiện trên bậc `0`; các bậc `1→4`: `1.40–2.13:1`. |
| Hình học SVG & kiểm tra cắt biên | **PASS** | `12` tuần → `240×129`; `days = []` → `weeksCount = 0`, `svgWidth = 28`, `svgHeight = 129` (không âm/vỡ layout). Cả 4 góc `(col=0/11, row=0/6)` **không cắt viền**: vòng `isToday` (`strokeWidth=1.5`, nửa nét `0.75px`) có biên ngoài `[21.75..238.25, 0.75..127.25]` nằm gọn trong `[0..240, 0..129]`, cách chữ thứ (`x ≈ 11px`) `~10.75px`, hào quang mặt thẻ `0.75px` ở bậc `1–4` và `0.375px` ngoài `heat-0-border` (`±0.375px`) ở bậc `0` (không chồng nét), khe tới ô kề `1.75px`. Ô `isFuture` chu vi `50.85px` (`~12.71` chu kỳ `2 2`). `DAY_LABELS` khớp `buildHeatmapSeries` (`src/core/stats.ts:154–184`, bắt đầu Thứ 2, kết thúc CN), tâm chữ `~0.25px` dưới trung điểm ô. `375px` (`375 - 32 - 40 = 303px` khả dụng) dư `63px` so với `240px`. |
| Khả năng truy cập (a11y) & legend parity | **PASS** | `<svg role="img" aria-label="...">` đọc tóm tắt rõ ràng; legend (`aria-hidden="true"`) và `<rect>` vòng `isToday` (`aria-hidden="true"`, `pointerEvents="none"`) không cản trở screen reader hay tooltip `<title>`; `day.isToday && !day.isFuture` phòng thủ sạch. Cả 5 ô legend (`h-3 w-3`, `border-box`) có cùng kích thước ngoài `12×12px` và vùng fill `10×10px`, chỉ bậc `0` mang `border-heat-0-border`. |

### 2. Phát hiện CẦN HÀNH ĐỘNG (phải sửa trước khi vào `reviewer-2`)

#### P0 / P1 / P2 / P3 (0)
*Không phát hiện lỗi cần hành động ở đợt review này.*

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `reviewer-2`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1F-01` (`padTop = 3` lệch nhẹ so với `padBottom`/`padRight = 4`, `ReviewHeatmap.tsx:45`) | P3 | Vòng `isToday` hàng đầu (`row = 0`) có khoảng trống trên `0.75px` (`0.94px` ở `125%` DPR) so với `1.75px` ở đáy và phải; về mặt toán học không cắt biên (`0.75px > 0`). Tùy chọn tăng `padTop = 4` (`svgHeight = 130`) để đối xứng được hoãn nhằm giữ khớp tuyệt đối `docs/PLAN.md` §4. | Phạm vi đã chốt tại `docs/PLAN.md` §4 / YAGNI |
| `R1F-02` (`rx={4} ry={4}` trên vòng `isToday`, `ReviewHeatmap.tsx:137–138`) | P3 | Bán kính đồng tâm lý thuyết cho ô `rx={3}` giãn `1.5px` là `4.5`, chênh lệch thực tế chỉ `0.5px` (không nhận thấy ở `14px`). | Phạm vi đã chốt tại `docs/PLAN.md` §4 / YAGNI |
| `R1F-03` (Light Mode `heat-0` vs `heat-1`: `CR = 1.18:1` thường / `1.11:1` protan / `1.23:1` deuter) | P3 | Giữ sắc xanh mint sáng đúng bảng màu đã duyệt (`ΔE = 32.5` với thị lực thường), đã có tín hiệu phi màu từ viền `heat-0-border` chỉ gắn trên bậc `0`; Dark Mode (nền ảnh người dùng phản hồi) đạt `1.95:1` thường / `1.88–2.09:1` CVD. | Thiết kế bảng màu đã chốt tại `docs/PLAN.md` §3 |
| `R1F-04` (`<svg className="block max-w-full">` chưa kèm `h-auto`, `ReviewHeatmap.tsx:83`) | P3 | Ở mọi viewport `320px–1440px` (`248px+` chiều rộng nội dung card > `240px`), SVG không bao giờ bị co; chỉ phát sinh khoảng trống dọc nếu nhét vào container `< 240px`. | Ngoài phạm vi / YAGNI |
| `R1F-05` (chưa có DOM unit test cho `ReviewHeatmap.tsx`) | P3 | Vitest hiện chạy môi trường `node` không cài `jsdom`/`@testing-library/react`; logic phân bậc `getHeatLevel` và `buildHeatmapSeries` đã được phủ bởi `STA-03` và `STA-E03` trong `tests/stats.test.ts`. | Quyết định tối giản phụ thuộc tại `docs/PLAN.md` §1 (`AGENTS.md` §1) |

*(Lưu ý kiểm chứng cuối: bước kiểm tra trực quan trên trình duyệt thực tại `1440px` và `375px` ở cả Dark/Light Mode trong `docs/PLAN.md` §6.4 nằm ngoài phạm vi kiểm tra tĩnh/CLI của `reviewer-1`; nên xác nhận trước khi phát hành và tiếp tục qua `reviewer-2` → `security-auditor` → `changelog-writer`.)*


---

## Đợt Review Bổ Sung — 2026-12-25 (Xóa formula/example/notes/Cloze & quy tắc commit/changelog)

- **Ngày thực hiện**: 2026-12-25 (review độc lập toàn bộ uncommitted changes across `src/`, `scripts/`, `public/*.xlsx`, `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql`, `tests/`, `AGENTS.md`, `changes/README.md`)
- **Phạm vi**: Đối chiếu với `AGENTS.md` và `docs/PLAN.md` (`## Kế Hoạch Bổ Sung — 2026-12-25`). Không chỉnh sửa bất kỳ file nào ngoài `docs/REVIEW_ROUND_1.md`.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(**0 P0 · 0 P1 · 0 P2 · 2 P3 cần hành động** — sửa 2 dòng dọn dẹp tài liệu/tên test trong phạm vi task và chạy lại `typecheck`/`test`/`build` trước khi chuyển sang `reviewer-2`)*
- **Thống kê phát hiện**: **Actionable**: P0: 0 · P1: 0 · P2: 0 · P3: 2 (`R1G-01`, `R1G-02`) | **Chủ đích giữ nguyên / hoãn**: 6 mục P3 (`R1G-03`–`R1G-08`, bảng §3)

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`exit 0`)** | 0 lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **PASS (`exit 0`)** | **15/15 test files, 114/114 tests passed** (`952ms`; giảm ròng 9 test do xóa `tests/cloze.test.ts`, `CLZ-E*`, `MATH-03`, `XLS-08`, `R2-06` và thêm `tests/text.test.ts` (3), `XLS-10`, `DEL-02`). |
| `npm run build` (`next build`) | **PASS (`exit 0`)** | Next.js `16.5.3` (Turbopack) compile `637ms`, TypeScript `1169ms`, hoàn tất cả 25 route động + proxy. |
| Gỡ `formula`/`FormulaBlock`/`example`/`notes`/`cloze`/`ClozeText` & giữ KaTeX nội tuyến | **PASS** | `src/core/cloze.ts`, `src/components/ClozeText.tsx`, `tests/cloze.test.ts` đã xóa (`Test-Path = False`). Quét toàn `src/`, `scripts/`, `tests/`, `supabase/` xác nhận 0 tham chiếu sót tới 3 trường/chế độ cũ (ngoài migration, coercion v1 backup và text vô hại). `src/core/math.ts` (`tokenizeMathText`, `hasForbiddenLatexMacro`, `MAX_MATH_EXPR_LENGTH`, `MAX_KATEX_EXPAND`), `src/components/MathText.tsx` (`KatexNode`, `MathText`, `trust: false`, `throwOnError: false`, `maxExpand: MAX_KATEX_EXPAND`) và chống formula injection (`sanitizeSpreadsheetCell`, `FORMULA_START_RE`, `cellFormula: false`) giữ nguyên. |
| Quét mẫu cấm trong `src/` | **PASS** | 0 kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `eval(`, `new Function`, `window.confirm`. |
| Độ thuần `src/core/text.ts` & `tests/text.test.ts` | **PASS** | `src/core/text.ts` (26 dòng) có **0 import** (không React, DOM, `next/*`, `node:sqlite`). `tests/text.test.ts` phủ `TXT-01` (NFC/NFD, `hào ≠ hảo`, collapse whitespace), `TXT-02` (`;`/`\|`, chuỗi rỗng), `TXT-03` (`,;\|`, khử trùng không phân biệt hoa/thường). |
| Căn chỉnh cột SQLite & Postgres + `migrateLegacySchema()` | **PASS** | **SQLite** `cards` = **24 cột** khớp 24:24 tại `SCHEMA_SQL`, `db.ts` seed `INSERT`, `repository.ts` `insertCardStmt`/`writeCardInsert`; `updateCardContentStmt` khớp 15:15 (`14 SET + WHERE id = ?`) ở cả `updateCard` lẫn `commitImport`. `migrateLegacySchema()` (`src/server/db.ts:111–159`) drop allowlist `['formula','example','notes']` và rebuild `settings` trong transaction khi `sql` chứa `'cloze'` (được test bởi `REP-08`, `REP-E05`). **Postgres** `public.cards` = **25 cột** (`27 − 3 + card_type`), khớp 25:25 tại cả 4 RPC trong `20261225000000_drop_formula_example_notes_cloze.sql` (`ensure_seeded_tx` L37, `commit_import_tx` L98, `restore_backup_tx` L169, `reset_seed_tx` L258) và `supabase-repository.ts` `createCard`; `restore_backup_tx` khớp `review_logs` 18:18 và `settings` 6:6; `commit_import_tx` `UPDATE` (L153) giữ `card_type` qua `coalesce(nullif(u->>'cardType', ''), target.card_type)` và ràng buộc `target.user_id = v_uid`. |
| Bảo mật SQL migration & Zero-downtime | **PASS (kèm ghi nhận `R1G-03`, `R1G-08`)** | Cả 4 RPC giữ `security invoker`, `set search_path = ''`, kiểm tra `auth.uid()` (`42501`), `revoke execute ... from public, anon` (L310) & `grant execute ... to authenticated` (L317). Block `DO $$` drop động `CHECK` trên `'public.settings'::regclass` bằng `format('... %I', r.conname)` (L27) an toàn & idempotent trước khi thêm `settings_default_study_mode_check` (L32). Chạy code mới trên schema cũ không ném lỗi (`mapPgCardRow` bỏ cột thừa, `mapPgSettingsRow` ép `'cloze' → 'standard'`, `createCard`/`updateCard` bỏ 3 cột, RPC cũ dùng `coalesce(..., '')`). |
| `validateAppState` vs `validateSettingsPatch` | **PASS** | `parseJsonSafe` chặn `FORBIDDEN_KEYS` trong reviver; `validateAppState` gọi `hasDangerousObjectKey(raw)` (`src/core/validation.ts:588`) trên toàn bộ object gốc TRƯỚC khi bỏ 3 trường cũ và TRƯỚC khi ép `settings.defaultStudyMode === 'cloze'` → `'standard'` (L857–858). `validateSettingsPatch` (L421–425) giữ strict `VALID_MODES = {'standard','reverse'}` trả `400` cho `'cloze'`. Đã phủ bởi `VAL-02` & `DEL-02` (kể cả `__proto__` lồng bên trong `notes`). |
| Script Excel & 2 file `.xlsx` 9 cột + tương thích 12 cột cũ | **PASS (kèm ghi nhận `R1G-05`)** | `public/mau-tu-vung-co-khi-hang-khong.xlsx`: 2 sheet (`15 + 10 = 25` dòng hợp lệ, `9` cột/dòng), 0 ô công thức Excel, 0 `{{cloze}}` (4 chuỗi `}}` đều là LaTeX `_{\text{...}}`). `public/mau-nhap-the-huong-dan.xlsx`: `Hướng dẫn` 30 dòng × 4 cột (17 merge khớp dòng 100%, đã bỏ toàn bộ nội dung Cloze/12 cột, ghi rõ `9/9 cột`); `Nhập thẻ tại đây` 3 dòng ví dụ × 9 cột, 0 ô công thức Excel. Upload 12 cột cũ được xác nhận qua `XLS-10` (3 cột cũ map `null`, bỏ qua sạch). |
| `AGENTS.md` & `changes/README.md` | **PASS (kèm `R1G-01`, `R1G-04`)** | Quy tắc commit (`1 task = 1 atomic commit`, Conventional Commits `≤ 72` ký tự, push & chờ `READY` trước khi `DROP COLUMN`), `changes/` (4 mục ngắn, `~25–40` dòng) và `CHANGELOG.md` (bullet ngắn hướng người dùng) rõ ràng, không mâu thuẫn. **`R2E-02` đã sửa** tại `AGENTS.md:33` và `AGENTS.md:189` (`REVIEW_ROUND_2.md` đứng trước `SECURITY_AUDIT.md`). Cả 2 block Next.js tự sinh (`BEGIN:nextjs-agent-rules`, `BEGIN:nextjs-agent-upgrade`) còn nguyên. `changes/README.md` giữ nguyên đủ **11/11** liên kết lịch sử (đối chiếu `git show HEAD:changes/README.md`) và cả 11 file đều tồn tại. |

### 2. Phát hiện CẦN HÀNH ĐỘNG (phải sửa trước khi vào `reviewer-2`)

#### P0 — Blocker (0) / P1 — Major (0) / P2 — Minor (0)
*Không phát hiện lỗi P0, P1 hoặc P2.*

#### P3 — Suggestion trong phạm vi task (2)

##### `R1G-01` — Sót từ `"ví dụ"` tại `AGENTS.md:140`
- **Vị trí**: `AGENTS.md:140`
- **Mô tả**: Dòng `- **Ngôn ngữ & Icon**: Giao diện điều hướng tiếng Việt tự nhiên; thuật ngữ, định nghĩa, ví dụ bằng tiếng Anh kèm nhãn đánh giá...` vẫn nhắc `"ví dụ"` dù trường thẻ `example` đã bị gỡ khỏi bảng §2 và ứng dụng trong đợt này.
- **Cách khắc phục đề xuất**: Đổi thành `"thuật ngữ và định nghĩa bằng tiếng Anh"` cho khớp lược đồ 9 cột.

##### `R1G-02` — Tên `describe(...)` cũ tại `tests/math.test.ts:7`
- **Vị trí**: `tests/math.test.ts:7`
- **Mô tả**: `describe('math tokenizer & formula normalization', () => {` vẫn giữ `"& formula normalization"` dù hàm `normalizeFormulaInput` và bài test liên quan đã bị xóa trong đợt này.
- **Cách khắc phục đề xuất**: Đổi thành `describe('math tokenizer', () => {`.

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `reviewer-2`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1G-03` (cửa sổ rolling deploy với `commit_import_tx` cũ, `supabase/migrations/20261224172000_add_card_type.sql:129,131`) | P3 | RPC cũ chạy `formula = coalesce(u->>'formula', '')`, `example = ...`, `notes = ...` nên nếu người dùng import `strategy: 'update'` đúng trong khoảng thời gian ngắn giữa Vercel `READY` và lúc chạy `20261225000000`, 3 cột cũ trên dòng bị update sẽ bị xóa về `''` (không gây lỗi runtime; chỉ ảnh hưởng nếu rollback Vercel sau lượt import đó). | Chấp nhận trade-off zero-downtime tại `docs/PLAN.md` §4 (`DEL-08`) & §5 |
| `R1G-04` (`AGENTS.md:26` còn liệt kê `import-store.ts` trong `src/server/`) | P3 | File `src/server/import-store.ts` không tồn tại (dự án dùng multipart stateless). Đây là sai lệch tài liệu có sẵn từ trước, ngoài phạm vi đợt xóa 2026-12-25. | Ngoài phạm vi task (`docs/PLAN.md` §1) |
| `R1G-05` (`<autoFilter ref="A1:I4"/>` trong `public/mau-nhap-the-huong-dan.xlsx` so với `'A1:I1'` ở `scripts/generate-template-xlsx.mjs:135`) | P3 | SheetJS tự động mở rộng `!autofilter` từ `A1:I1` xuống hết 3 dòng ví dụ (`A1:I4`) khi ghi `.xlsx`; hành vi chuẩn của Excel/SheetJS, không ảnh hưởng import. | Hành vi serialize mặc định của SheetJS (`0.20.3`) |
| `R1G-06` (`src/server/db.ts` không drop cột `word_family` trên DB rất cũ trước AeroMech) | P3 | `migrateLegacySchema()` chỉ drop allowlist `['formula', 'example', 'notes']` đúng phạm vi được yêu cầu, tránh xóa ngoài ý muốn trên cột di sản cũ. | Phạm vi đã chốt tại `docs/PLAN.md` §2.3 / YAGNI |
| `R1G-07` (các chuỗi giữ nguyên có chủ đích & `SCHEMA_VERSION = 1`) | P3 | Giữ nguyên chống formula injection trong `src/core/excel.ts` (`FORMULA_START_RE`, `sanitizeSpreadsheetCell`, `cellFormula: false`), mô tả/CSS KaTeX nội tuyến (`src/app/layout.tsx:10`, `src/app/globals.css:161–170`), text UI không liên quan (`src/components/DeckDashboard.tsx:460`, `ImportWizard.tsx:561`, `LoginForm.tsx:315`), từ đồng nghĩa `'ideal thrust formula'` (`scripts/generate-sample-xlsx.mjs:222`), code migration/compat (`src/server/db.ts:111,130`, `src/core/validation.ts:855,857`) và `SCHEMA_VERSION = 1`. | Quyết định đã chốt tại `docs/PLAN.md` §1 ("Ngoài phạm vi / Giữ nguyên có chủ đích") |
| `R1G-08` (`20261225000000_drop_formula_example_notes_cloze.sql` không bọc `begin;/commit;` tường minh & lọc `ilike '%default_study_mode%'`) | P3 | Khớp quy ước hai migration trước (`20261224000000`, `20261224172000`), Supabase runner tự quản lý transaction; `public.settings` chỉ có duy nhất một `CHECK` tham chiếu `default_study_mode`. | Quy ước migration repo & cấu trúc bảng thực tế |


---

## Đợt Review Bổ Sung — 2026-12-27 (Gói A: sửa lỗi tồn đọng & hoàn thiện UI)

- **Ngày thực hiện**: 2026-12-27 (review độc lập toàn bộ 11 file modified trong `git diff -- AGENTS.md src/ tests/`)
- **Phạm vi**: `AGENTS.md`, `src/app/globals.css`, `src/components/CardFormModal.tsx`, `src/components/DeckDashboard.tsx`, `src/components/ReviewHeatmap.tsx`, `src/components/StudySession.tsx`, `src/components/ui/switch.tsx`, `src/core/excel.ts`, `src/core/typed-answer.ts`, `tests/excel.test.ts`, `tests/typed-answer.test.ts` — đối chiếu với `AGENTS.md` và `docs/PLAN.md` (`## Kế Hoạch Bổ Sung — 2026-12-27 (Gói A: sửa lỗi tồn đọng & hoàn thiện UI)`). Không chỉnh sửa `src/`, `tests/`, `AGENTS.md`, `docs/PLAN.md`, `CHANGELOG.md` hay `changes/`.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(**0 P0 · 0 P1 · 3 P2 · 2 P3 cần hành động** — sửa đủ 5 mục `R1H-01`..`R1H-05` và chạy lại `typecheck`/`test`/`build` exit `0` trước khi chuyển sang `reviewer-2`)*
- **Thống kê phát hiện**: **Actionable**: P0: 0 · P1: 0 · P2: 3 (`R1H-01`, `R1H-02`, `R1H-03`) · P3: 2 (`R1H-04`, `R1H-05`) | **Chủ đích giữ nguyên / hoãn**: 8 mục (`R1H-06`..`R1H-13`, bảng §3)

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status --short` & phạm vi 11 file | **PASS** | Đúng 11 file trong `AGENTS.md src/ tests/` (+ `docs/PLAN.md`); không chạm `src/server/*`, `supabase/*`, `src/app/api/*`, `scripts/*`, `public/*.xlsx`, `CHANGELOG.md`, `changes/`. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`exit 0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`). |
| `npm test` (`vitest run`) | **PASS (`exit 0`)** | **15/15 test files, 120/120 tests passed** (`1.04s`), gồm `excel.test.ts` (13, có `XLS-11a..d`) và `typed-answer.test.ts` (10, có `TYPED-09..10`). |
| `npm run build` (`next build`) | **PASS (`exit 0`)** | Next.js `16.5.3` (Turbopack) biên dịch thành công (`648ms`), TS `1311ms`, xuất CSS bundle `.next/static/chunks/15jjykbqdrve6.css` (`68.483` bytes). |
| Tailwind v4 CSS bundle (`15jjykbqdrve6.css`) | **PASS (kèm `R1H-01`)** | Có đủ `.p-0\.5` (`46224`), `.pb-1` (`47794`, thắng `padding-bottom`), `.border-muted`, `.bg-muted`, `.data-\[state\=checked\]\:bg-surface[data-state=checked]`, `.translate-x-\[17px\]`, `.flex-1`, `.px-2\.5`, `.min-h-\[1rem\]`, `--heat-1:#86dca7` / `#14643c`, `--heat-future-border:#9c9385` / `#5f758a`. **Không** phát sinh `.overflow-visible`. |
| `src/core/excel.ts` (`R2G-01`) — probe biên & ReDoS | **PASS (ghi nhận `R1H-07`)** | Chỉ import phía server (`src/server/repository.ts:9`, `supabase-repository.ts:8` — không lọt bundle client). Hai lookbehind `(?<!\bdong )(?<!\btrai )` cố định 5 ký tự (O(1), ES2018+). Probe chuỗi đối kháng `'dong '.repeat(50000)+'nghia'+' tieng'.repeat(50000)` chạy **`1ms`**. Các ca `'nghia tieng viet'`, `'Nghĩa (VI)'`, `'dong nghia 2'`, `'trai nghia (antonyms)'`, `'Từ đồng nghĩa'`, `'Đồng nghĩa'`/`'Từ đồng nghĩa'` lặp đều ánh xạ chính xác. |
| `src/core/typed-answer.ts` (`R2C-03`) — probe Node ESM | **PASS (ghi nhận `R1H-08`)** | Node `v26.15.1` import trực tiếp chạy sạch: `.replace(INVISIBLE_FORMAT_RE, '')` chạy **trước** `.trim()` nên `'\u200B  lift \u200B' → 'lift'`, `'\u00AD\u200B\u200E\u200F\uFEFFlift\uFEFF' → 'lift'`, `'   \u200B   ' → ''`; `\u200D` (ZWJ) và `\u200C` (ZWNJ) giữ nguyên (`'👨‍🚀'` khớp chính xác và khác `'👨'`, `'👩‍🔬'` khớp chính xác); `foldForCompare` khớp nhất quán `'ΟΣ'`/`'ος'`/`'σ'`/`'ς'`/`'Σ'`/`'ς\u0301'`/`'σ\u0301'`, `'İ'` vs `'i\u0307'` (`isExact: true, caseDiffers: true`), `'İx'` vs `'i\u0307y'` (match `'İ'`). |
| `src/components/ui/switch.tsx` (`R2E-01`) — WCAG 1.4.11 | **PASS** | Tính độc lập: Light `border-muted` vs `surface` **`6.89:1`**, vs `subtle/40` (`#f9f7f4`) **`6.45:1`**, vs `subtle` **`5.85:1`**, `thumb(muted)` vs `track(subtle)` **`5.85:1`**, checked `accent` vs `thumb(surface)` **`11.50:1`** / vs `subtle/40` **`10.76:1`**. Dark `border-muted` vs `surface` **`6.42:1`**, vs `subtle/40` (`#1b242e`) **`6.12:1`**, vs `subtle` **`5.61:1`**, `thumb(muted)` vs `track(subtle)` **`5.61:1`**, checked `accent` vs `thumb(surface)` **`7.30:1`** / vs `subtle/40` **`6.96:1`**. Focus ring (`--focus-ring`): Light **`10.76:1`**, Dark **`6.96:1`** trên `subtle/40`. Cả 2 điểm dùng (`CardFormModal.tsx:384`, `ImportWizard.tsx:408`) đều nằm trên `bg-subtle/40`. Disabled `opacity-50` miễn trừ theo WCAG 1.4.11. |
| `src/app/globals.css` & `ReviewHeatmap.tsx` — màu & CVD | **PASS** | Tính độc lập (sRGB + Machado 2009): Light `--heat-1: #86dca7` (`L=0.5904`, đơn điệu giảm `1.0000 > 0.7942 > 0.5904 > 0.4363 > 0.2049 > 0.0733`), `CR` vs `surface` **`1.64:1`**, `0→1` **`1.32:1`**, `1→2` **`1.32:1`**, vs `heat-today-ring` **`10.32:1`**, CVD `0→1` **`1.24 / 1.38 / 1.33`**, `1→2` **`1.29 / 1.34 / 1.32`**. Dark `--heat-future-border: #5f758a` (`L=0.1699`), `CR` vs `surface` **`3.45:1`**, CVD **`3.54 / 3.39 / 3.46`** (đều `> 3:1`). Light `--heat-future-border: #9c9385` (`L=0.2963`), `CR` vs `surface` **`3.03:1`**, CVD **`3.08 / 3.00 / 3.04`**. Ô `isFuture` dịch `+0.5px`, `width/height=13`, `rx/ry=2.5`, biên ngoài khớp `[x, x+14] × [y, y+14]`. |
| `StudySession.tsx` (`R2-08`, `R2G-02`) | **PASS (kèm `R1H-03`)** | Tái sử dụng `CARD_TYPE_META` qua `CARD_TYPE_SHORT_LABEL` cho cả badge `'reverse'` (`:604`) và `'typed'` (`:609`). Khi gõ sai (`!typedResult.isExact`), đã xóa dòng lặp `Đáp án: {typedResult.expected}`, giữ nguyên `Bạn nhập:`, `Đối chiếu:` trong `role="status"` và khối tiêu đề `currentCard.term` + `currentCard.ipa` phía dưới. |
| `CardFormModal.tsx`, `AGENTS.md` | **PASS** | `#card-pos` placeholder rút gọn thành `"n., abbr., law"` (`14` ký tự, gọn trong `~115.5px` ở `375px`). `AGENTS.md:26` chỉ gỡ `, \`import-store.ts\`` (đã xác nhận file không tồn tại); cả hai block Next.js tự sinh (`BEGIN:nextjs-agent-rules`, `BEGIN:nextjs-agent-upgrade`) còn nguyên vẹn 100%. |

### 2. Phát hiện CẦN HÀNH ĐỘNG (phải sửa & kiểm chứng lại trước khi vào `reviewer-2`)

#### P0 / P1 (0)
*Không phát hiện lỗi P0 hoặc P1.*

#### P2 — Minor (3)

##### `R1H-01` — `ReviewHeatmap`: viền `focus-visible` của `<rect>` bị cắt tại mép trên `<svg>` (và sát 0px ở đáy/phải) vì `<svg>` mặc định `overflow: hidden`
- **Vị trí**: `src/components/ReviewHeatmap.tsx:48-57, 109-120` (tương tác với `src/app/globals.css:151-154`).
- **Bằng chứng & hình học**:
  - `globals.css:151-154` gắn `*:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }`, tức outline mở rộng **`4px`** ra ngoài biên `<rect>`.
  - `<svg>` không có class `overflow-visible` (mặc định CSS/SVG là `overflow: hidden`), nên khoảng đệm `p-0.5` trên `<div>` bọc ngoài (`:109`) **không** ngăn `<svg>` cắt outline của `<rect>`.
  - Với `padTop = 3`, `padRight = 4`, `padBottom = 4`, `svgWidth = 240`, `svgHeight = 129` (`12` tuần):
    - **Mép trên (`row = 0`, mọi cột)**: `y = 3` → mép ngoài outline `3 - 4 = -1px` (**bị cắt `1px`**; `isFuture` `y = 3.5` → `-0.5px`, vẫn bị cắt).
    - **Mép đáy (`row = 6`)**: `y = 111`, đáy `125` → mép ngoài outline `129 = svgHeight` (`0px` dự phòng, dễ cắt `0.5–1px` ở DPR lẻ).
    - **Mép phải (`col = 11`)**: `x = 222`, phải `236` → mép ngoài outline `240 = svgWidth` (`0px` dự phòng, dễ cắt `0.5–1px` ở DPR lẻ).
    - **Mép trái (`col = 0`)**: `x = 24` → mép ngoài `20px` (không cắt, cách `DAY_LABELS` khoảng `3px`).
  - Ngoài ra `pb-1 p-0.5` (`:109`) dựa vào thứ tự phát sinh CSS của Tailwind (`pb-1` ở byte `47794` > `p-0.5` ở byte `46224`), khó đọc với người bảo trì.
- **Cách khắc phục đề xuất**: Tăng `padTop = 5`, `padRight = 5`, `padBottom = 5` (tự chứa gọn `1px` dự phòng ở cả 4 cạnh bên trong `viewBox`, vẫn vừa rộng rãi trên `375px` — hoặc thêm `overflow-visible` lên `<svg>`), đồng thời đổi `overflow-x-auto pb-1 p-0.5` thành `overflow-x-auto px-0.5 pt-0.5 pb-1`.

##### `R1H-02` — `ReviewHeatmap`: `aria-live="polite"` cập nhật theo hover/focus gây đọc lặp 2 lần khi điều hướng phím mũi tên và spam hàng đợi trình đọc màn hình
- **Vị trí**: `src/components/ReviewHeatmap.tsx:171-177, 240-250`.
- **Tác động cụ thể**:
  1. Mỗi `<rect role="button" aria-label={label}>` đã tự công bố `aria-label` và `aria-pressed` khi nhận focus. Cập nhật `<p aria-live="polite" aria-atomic="true">` từ `onFocus` khiến người dùng trình đọc màn hình bị **đọc lặp 2 lần** cùng một chuỗi ngày/lượt ôn trên mỗi lần nhấn `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`/`Home`/`End`.
  2. Khi người dùng rê chuột qua lưới 84 ô (hoặc rời chuột khỏi lưới), `onPointerEnter`/`onPointerLeave` liên tục đổi nội dung `aria-live="polite"` giữa nhãn ngày và chuỗi gợi ý `'Chọn hoặc dùng phím mũi tên trên ô để xem chi tiết từng ngày.'`, gây dồn ứ hàng đợi thông báo.
  3. Bỏ ghim (`pinnedDayKey → null`) trong lúc chuột vẫn hover hoặc focus vẫn ở ô đó khiến caption không đổi do ưu tiên `hoveredIdx`/`focusedIdx` (dù `aria-pressed` của nút đã đổi).
- **Cách khắc phục đề xuất**: Gỡ `aria-live="polite"` và `aria-atomic="true"` khỏi thẻ `<p>` caption hiển thị trực quan (`:240-243`). Nếu muốn đọc trạng thái ghim cho screen reader, dùng một node `<span className="sr-only" aria-live="polite">` riêng chỉ cập nhật khi nhấn click/`Enter`/`Space` (không cập nhật từ hover/focus).

##### `R1H-03` — `StudySession`: điều hướng phím mũi tên trong `tablist` chuyển sang `'Gõ từ'` bị `useEffect` auto-focus cướp focus vào `<Input>`
- **Vị trí**: `src/components/StudySession.tsx:261-267, 489-516`.
- **Tái hiện & tác động**:
  1. Đang ở màn học (thẻ `basic` hoặc `reverse`), nhấn `Tab` vào nhóm tab chế độ học (`Theo thẻ`, `Đảo chiều`, `Gõ từ`).
  2. Nhấn `ArrowRight` từ `Đảo chiều` → `Gõ từ` (hoặc `ArrowLeft` từ `Theo thẻ` → `Gõ từ`, hoặc `End`). `onKeyDown` gọi `setOverride('typed')`, `resetCardTransientState()`, và `modeTabRefs.current[nextIdx]?.focus()`.
  3. Ngay ở `requestAnimationFrame` tiếp theo, `useEffect` (`:261-267`) thấy `effectiveView === 'typed' && !revealed` và gọi `typedInputRef.current?.focus({ preventScroll: true })`, **cướp focus ra khỏi `tablist`** và nhảy thẳng vào `<Input>`.
  4. Tương tự trên thẻ `typed`, nhấn `ArrowLeft` từ `Đảo chiều` → `Theo thẻ` cũng bị kéo focus vào `<Input>`. Người dùng không thể tiếp tục dùng mũi tên để duyệt vòng tròn giữa 3 tab.
- **Cách khắc phục đề xuất**: Dùng `const skipTypedAutofocusRef = useRef(false);` — gán `true` khi chuyển tab bằng `onKeyDown` (`ArrowLeft`/`ArrowRight`/`Home`/`End`), gán `false` khi click tab hoặc đổi `currentCardId`, và kiểm tra `if (skipTypedAutofocusRef.current) { skipTypedAutofocusRef.current = false; return; }` bên trong callback `requestAnimationFrame` ở `:263` (giữ nguyên tiện ích tự focus `<Input>` khi vào thẻ mới hoặc bấm chuột chọn tab).

#### P3 — Suggestion trong phạm vi Gói A (2)

##### `R1H-04` — `ReviewHeatmap`: trên thiết bị cảm ứng, `onPointerEnter` có thể kẹt `hoveredIdx` khiến lần chạm thứ 2 bỏ ghim không xóa caption
- **Vị trí**: `src/components/ReviewHeatmap.tsx:171-172, 178-181`.
- **Mô tả**: Nhiều trình duyệt di động phát `pointerenter` (với `pointerType: 'touch'`) và giữ trạng thái hover dính vào ô vừa chạm. Khi chạm lại để bỏ ghim (`pinnedDayKey → null`), `activeDay` vẫn ưu tiên `hoveredIdx` nên dòng caption không đổi về mặc định.
- **Cách khắc phục đề xuất**: Chỉ cập nhật `hoveredIdx` khi `e.pointerType === 'mouse'` trong cả `onPointerEnter` và `onPointerLeave` (chạm/cảm ứng đã có `pinnedDayKey` qua `onClick`).

##### `R1H-05` — `DeckDashboard`: hàng 2 của toolbar trên `375px` có biên dự phòng rất mỏng (`~0–5px`)
- **Vị trí**: `src/components/DeckDashboard.tsx:222-250` (liên quan `src/components/ui/button.tsx:7` có `gap-2`).
- **Mô tả**: Trên `375px` (`343px` khả dụng sau `px-4`), hàng 2 chứa 3 nút `whitespace-nowrap` (`Nhập Excel`, `Thêm thẻ`, `Tạo bộ thẻ`) với `px-2.5` + icon `16px` + `gap-2` trong nút (`8px`) + `gap-2` ngoài nút (`16px`). Tổng bề rộng ước tính **`~338px`** (hoặc tới `~350px` tùy độ rộng thực tế của `Be Vietnam Pro` / font hệ thống dự phòng) → rất sát ngưỡng và dễ rớt `"Tạo bộ thẻ"` xuống hàng 3 trên một số OS/trình duyệt. *(Hàng 1 ~292–312px rộng rãi; `320px` tự xuống dòng an toàn; `640px` `sm:` gộp 2 hàng gọn gàng; `1440px` 1 hàng duy nhất ~936px / 1104px.)*
- **Cách khắc phục đề xuất**: Thu gọn khoảng cách trên `< sm` bằng `gap-1.5 sm:gap-2` cho hàng 2 (và/hoặc `gap-1.5 px-2 sm:gap-2 sm:px-3` trên 3 nút hàng 2) để chừa khoảng đệm `≥ 15px` chắc chắn trên `375px`.

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `reviewer-2`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1H-06` (`ReviewHeatmap.tsx:71`: `useState(defaultFocusIdx)` chỉ chạy lúc mount) | P3 | Nếu `days` chuyển từ `[]` sang có dữ liệu mà không unmount, `tabStopIdx` giữ `0` thay vì nhảy tới ô `isToday`. Thực tế SSR bootstrap luôn truyền sẵn `days` đầy đủ khi mount; `safeTabStopIdx` đã clamp an toàn tránh lỗi runtime hoặc `tabIndex` âm. | Ngoài phạm vi / YAGNI |
| `R1H-07` (`src/core/excel.ts:479-495`: header ghép mơ hồ như `"meaning / synonym"` → `'synonyms'`, `"meaningVi"` camelCase → `null`, `"Dòng nghĩa"`/`"Trại nghĩa"` sau bỏ dấu) | P3 | `docs/PLAN.md` §2.1 chủ đích đưa `synonyms`/`antonyms` lên trước `meaningVi` để sửa dứt điểm `R2G-01` (header ghép kiểu `"meaning / synonym"` không có trong dữ liệu chuẩn và người dùng vẫn chỉnh tay được ở `ImportWizard`). Các ca `"meaningVi"` → `null` và bỏ dấu tiếng Việt là hạn chế sẵn có từ trước, không phải regression của Gói A. | Quyết định thiết kế `docs/PLAN.md` §2.1 / Ngoài phạm vi |
| `R1H-08` (`src/core/typed-answer.ts:30, 50-52`: `\u2060` word joiner, `'ß'` vs `'ss'`, bổ sung case test `'\u200B  lift \u200B'` & `'Σ'`/`'σ'`/`'ς'`) | P3 | `docs/PLAN.md` §2.4 chọn tập tối thiểu `[\u00AD\u200B\u200E\u200F\uFEFF]` (giữ `\u200D`, `\u200C`); `'ß'`/`'ss'` giữ strict theo hợp đồng diff grapheme. Logic đã xác minh đúng bằng Node ESM probe; test bổ sung chỉ là tùy chọn. | Quyết định thiết kế `docs/PLAN.md` §2.4 / YAGNI |
| `R1H-09` (`StudySession.tsx:766-770`: nhánh `caseDiffers` vẫn hiện `Dạng chuẩn: {typedResult.expected}` phía trên `currentCard.term`) | P3 | Chủ đích giữ nguyên; Gói A chỉ xóa dòng `Đáp án:` bị lặp ở nhánh **gõ sai** (`!typedResult.isExact`). | Ngoài phạm vi Gói A (`docs/PLAN.md` §1) |
| `R1H-10` (`StudySession.tsx:480-485`: mode `tablist` chưa có `aria-controls` / `role="tabpanel"`) | P3 | Đã bổ sung đầy đủ roving `tabIndex`, `ArrowLeft`/`ArrowRight`/`Home`/`End`, `aria-selected`, và guard IME. Không nằm trong đặc tả tối giản của Gói A. | Ngoài phạm vi (`docs/PLAN.md` §2.3) |
| `R1H-11` (`StudySession.tsx:70-72` và `CardBrowser.tsx:70-72` lặp lại `Map` 3 dòng `CARD_TYPE_SHORT_LABEL`) | P3 | Chỉ 3 dòng ánh xạ từ cùng nguồn chuẩn `CARD_TYPE_META`; không cần mở rộng API export của `src/core/types.ts` trong đợt này. | Đặc tả `docs/PLAN.md` §2.3 / YAGNI |
| `R1H-12` (`R2G-02` ternary cuối `StudySession.tsx:635`, `R1F-02` `rx={4}` vòng `isToday`, `R1F-05` chưa có DOM unit test) | P3 | Union `EffectiveView` đã kiểm tra chặt bằng TypeScript và coercion tại DB mapper; Vitest chạy môi trường `node` không cài `jsdom` để giữ tối giản phụ thuộc (`AGENTS.md` §1). (`R1F-01` `padTop = 3` sẽ được giải quyết tự nhiên khi sửa `R1H-01`.) | `docs/PLAN.md` §2.3 & `AGENTS.md` §1 |
| `R1H-13` (kiểm thử trực quan trình duyệt `MAN-01..04`: `1× DPR`, `320px`/`375px`/`640px`/`1440px`, Sáng & Tối) | P3 | Môi trường review CLI không chạy headless browser; cần kiểm chứng nhanh trên trình duyệt thật sau khi `coder` hoàn tất các bản vá `R1H-01`..`R1H-05`. | Giới hạn môi trường CLI của `reviewer-1` |


---

## Đợt Review Bổ Sung — 2026-12-27 (Giai đoạn 2A: Ôn tất cả, sửa/tạm ẩn khi học, gợi ý Gõ từ & thống kê SVG)

- **Ngày thực hiện**: 2026-12-27 (review độc lập toàn bộ 15 file trong `git status --short`: 14 file modified `src/`/`tests/` + 1 file mới `src/components/StudyInsights.tsx`, đối chiếu `AGENTS.md` và `docs/PLAN.md` mục `## Kế Hoạch Bổ Sung — 2026-12-27 (Giai đoạn 2A)`). Không chỉnh sửa `src/`, `tests/`, `AGENTS.md`, `docs/PLAN.md`, `CHANGELOG.md` hay `changes/`.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(**0 P0 · 0 P1 · 3 P2 · 2 P3 cần hành động** — sửa đủ `R1I-01`..`R1I-05` và chạy lại `npm run typecheck`, `npm test`, `npm run build` exit `0` trước khi chuyển sang `reviewer-2`)*
- **Thống kê phát hiện**: **Actionable**: P0: 0 · P1: 0 · P2: 3 (`R1I-01`, `R1I-02`, `R1I-03`) · P3: 2 (`R1I-04`, `R1I-05`) | **Chủ đích giữ nguyên / hoãn**: 7 mục (`R1I-06`..`R1I-12`, bảng §3)

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Bằng chứng thực tế |
|----------|------------|--------------------|
| `git status --short` & phạm vi 15 file | **PASS** | Đúng 14 file modified (`queue/route.ts`, `undo/route.ts`, `DeckDashboard.tsx`, `LexiconApp.tsx`, `StudySession.tsx`, `stats.ts`, `typed-answer.ts`, `types.ts`, `repository.ts`, `supabase-repository.ts`, `api-integration.test.ts`, `repository.test.ts`, `stats.test.ts`, `typed-answer.test.ts`) + `src/components/StudyInsights.tsx` mới (+ `docs/PLAN.md`). Không chạm `src/server/db.ts`, `supabase/migrations/*`, `package.json`, `AGENTS.md`, `CHANGELOG.md`, `changes/`. |
| `npm run typecheck` (`tsc --noEmit`) | **PASS (`exit 0`)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`). |
| `npm test` (`vitest run`) | **PASS (`exit 0`)** | **15/15 test files, 130/130 tests passed** (`1.00s`), gồm `typed-answer.test.ts` (14), `stats.test.ts` (7), `repository.test.ts` (9), `api-integration.test.ts` (7). Chạy riêng `TZ=America/New_York npx vitest run tests/stats.test.ts`: **7/7 passed** (`297ms`). |
| `npm run build` (`next build`) | **PASS (`exit 0`)** | Next.js `16.5.3` (Turbopack) compile `609ms`, TS `1062ms`, xuất CSS bundle `.next/static/chunks/2jg4w2pz3yiqp.css` (`69.505` bytes). |
| Tailwind v4 CSS bundle (`2jg4w2pz3yiqp.css`) | **PASS** | Phát sinh đủ `lg:grid-cols-12`, `lg:col-span-6`, `lg:col-span-3`, `lg:border-l`, `lg:pl-5`, `focus-visible:outline-offset-[1px]`, `tracking-[0.18em]`, `max-w-44`, `bg-again-soft`, `text-again`, `overflow-visible`. |
| Quét mẫu cấm & inline `#hex` (11 file `src/` chạm tới) | **PASS** | 0 kết quả cho `:\s*any`, `\bas any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `.innerHTML`, `.outerHTML`, `\beval\(`, `new Function`, `window.confirm`, `localStorage`, và `#[0-9a-fA-F]{3,8}`. |
| Kiểm tra `StudyInsights.tsx` — SVG, `focus-visible` clipping, hover guard & tương phản | **PASS (kèm `R1I-01`, `R1I-03`, `R1I-04`)** | SVG thuần, 0 chart lib, 0 inline `#hex`. Cả `onPointerEnter`/`onPointerLeave` (`:301-308`) đều guard `e.pointerType !== 'mouse'`. `safeTabStopIdx` kẹp an toàn khi `forecast14d` đổi độ dài/rỗng. Outline `focus-visible:outline-offset-[1px]` (`3px` CSS) nằm gọn trong `viewBox="0 0 360 132"` kể cả tại `320px` (`3px / 0.689 = 4.35 < 8` trái/phải, `< 10` trên, `< 20` dưới — không cắt mép). Tương phản tính bằng Node: chữ `ink`/`muted` trên `surface` `16.91:1`/`6.89:1` (Sáng), `15.02:1`/`6.42:1` (Tối); `again` trên `again-soft` `5.91:1` (Sáng), `8.30:1` (Tối); cột `accent @ 0.68` trên `surface`/`subtle`: `4.45:1`/`4.12:1` (Sáng), `4.13:1`/`3.76:1` (Tối) — đạt WCAG 1.4.11 (`≥ 3:1`). |
| Kiểm tra `src/core/stats.ts` (`computeStudyInsights`) | **PASS** | Không import circular từ `srs.ts`; dùng `getLocalStartOfDay` (an toàn DST/qua tháng/năm). `buildDueForecast` trả `offsetDays 0..14`, loại `new`/`suspended`/`NaN`, gộp quá hạn vào `0`, kẹp `days` an toàn. `computeRatingBreakdown` trả `accuracyPct: null` khi `total === 0`, loại log quá hạn 30 ngày & tương lai, kẹp `windowDays`. `computeCardDistribution` gồm 5 nhóm loại trừ lẫn nhau cộng đúng bằng `total` và `leechCount` khớp `computeDeckStats` (gồm cả `suspended`). Cả SQLite (`repository.ts:400`) lẫn Supabase (`supabase-repository.ts:274`) đều tính từ dữ liệu đã nạp (0 query phụ). |
| Kiểm tra `ALL_DECKS_ID` (`queue`, `undo`, SQLite, Supabase, `LexiconApp`, `DeckDashboard`) | **PASS** | `queue/route.ts` dùng `ALL_DECKS_ID`; `undo/route.ts:22-28` chuẩn hóa `deckId === ALL_DECKS_ID` → bỏ `deckId` (giữ `logId` nếu có). `validateId('all')` hợp lệ (không nằm trong `FORBIDDEN_KEYS`). SQLite `undoLastReview` (`repository.ts:757-863`) và Supabase RPC `undo_latest_review_tx(p_log_id := null)` (`20261224000000_init_aeromech_schema.sql:331-389`) đều hoàn tác toàn cục xuyên deck khi không truyền `deckId`. `LexiconApp.tsx:35-69` chỉ dựng deck ảo khi `api.decks.length > 0` và truyền `allDecks={api.decks}` (chỉ bộ thẻ thật) vào `StudySession`. `DeckDashboard.tsx:191-204, 259` đổi đúng CTA primary duy nhất và disable `Ôn tất cả` khi `totalCards === 0`. |
| Kiểm tra `StudySession.tsx` (Sửa `E`, Tạm ẩn, Gợi ý `H`) & `buildTypedHint()` | **PASS (kèm `R1I-02`)** | `aria-label="Sửa thẻ"` / `"Tạm ẩn thẻ"` không lộ `term`. `CardFormModal` nhận `allDecks` thật và `editingCard` snapshot ổn định (`prevResetKeyRef`). `sessionReviewedCount` giữ nguyên khi sửa/tạm ẩn. `latestUndo.term`/`deckId` đồng bộ khi sửa thẻ còn trong hàng đợi. `onKeyDown` guard `e.defaultPrevented`, dialog/alertdialog/listbox, IME (`isComposing \|\| keyCode === 229`), `isTypingTarget`, Ctrl/Meta/Alt. Probe Node `v26.15.1` trên `buildTypedHint()` (19 ca biên gồm `"a\u200B\u0307"`, `"e\u200B\u0301"`, `"1\u20E3 x"`, `"a\u200D"`, `"C++"`, `"Re_0"`, `"drag force coefficient"`, `""`, `"   "`): **19/19 OK**, strip ký tự vô hình trước `NFC`, grapheme-safe, luôn `revealedCount < totalMaskables` (khi `total > 0`). |

### 2. Phát hiện CẦN HÀNH ĐỘNG (phải sửa & kiểm chứng lại trước khi vào `reviewer-2`)

#### P0 / P1 (0)
*Không phát hiện lỗi P0 hoặc P1.*

#### P2 — Minor (3)

##### `R1I-01` — `StudyInsights.tsx`: caption `<p>` vẫn gắn `aria-live="polite"` gây đọc lặp 2 lần và spam hàng đợi screen reader
- **Vị trí**: `src/components/StudyInsights.tsx:370-379`.
- **Tái hiện & tác động**: Lặp lại đúng lỗi `R1H-02` đã khắc phục ở `ReviewHeatmap.tsx:249-258`. Thẻ `<p>` hiển thị caption (`:370`) có `aria-live="polite"` trong khi component đã có sẵn vùng `<span className="sr-only" aria-live="polite" aria-atomic="true">{pinAnnouncement}</span>` (`:377-379`).
  1. Khi duyệt bằng `ArrowLeft`/`ArrowRight`/`Home`/`End`, mỗi `<rect role="button" aria-label={label}>` đã tự công bố nhãn; cập nhật `activeDay` trong `<p aria-live="polite">` khiến screen reader **đọc lặp 2 lần**.
  2. Rê chuột qua 15 cột (`onPointerEnter`/`onPointerLeave`) liên tục đẩy nội dung ngày và câu mặc định vào hàng đợi live region.
- **Cách khắc phục đề xuất**: Gỡ `aria-live="polite"` khỏi thẻ `<p>` ở dòng `370`, chỉ giữ `pinAnnouncement` trên `<span className="sr-only" aria-live="polite" aria-atomic="true">` (`:377-379`).

##### `R1I-02` — `StudySession.tsx`: nhánh lưu/tạm ẩn thành công nhưng `fetchStudyQueue` lỗi gây toast kép và giữ thẻ cũ trên màn hình
- **Vị trí**: `src/components/StudySession.tsx:378-399` (`handleSaveEditedCard`) và `:445-482` (`handleSuspendCurrentCard`).
- **Tái hiện & tác động**:
  1. Trong `handleSaveEditedCard` (`removedFromQueue === true`), nếu `updateCard()` thành công nhưng `fetchStudyQueue()` ném lỗi, `catch (refreshErr)` (`:385-391`) phát toast `'error'` rồi **rơi thẳng xuống dòng `393`** phát thêm toast `'info'` thứ hai (`Đã lưu và tạm ẩn "..."` / `Đã chuyển "..." sang bộ thẻ khác.`).
  2. Ở cả `handleSaveEditedCard` lẫn `handleSuspendCurrentCard` (khi `suspendedOk === true`), nếu `fetchStudyQueue()` lỗi thì `queueState.queue[0]` vẫn giữ thẻ vừa tạm ẩn/chuyển bộ thẻ làm thẻ đang học hiện hành (dễ thao tác sai lên thẻ đã rời hàng đợi).
- **Cách khắc phục đề xuất**:
  - Trong `catch (refreshErr)` của `handleSaveEditedCard` (`removedFromQueue`): loại `updated.id` khỏi `prev.queue` (cập nhật `prev.latestUndo` thành `null` nếu `!isAllDecks && updated.deckId !== deck.id && prev.latestUndo?.cardId === updated.id`), gọi `resetCardTransientState()`, phát duy nhất 1 toast `'error'`, và `return;`.
  - Trong `catch (err)` của `handleSuspendCurrentCard` khi `suspendedOk === true`: loại `currentCard.id` khỏi `prev.queue` và gọi `resetCardTransientState()` kèm toast `'error'`.

##### `R1I-03` — `StudyInsights.tsx`: `StackedBar` dùng `preserveAspectRatio="none"` với `<clipPath rx={6}>` làm méo bo góc thành hình elip dẹt
- **Vị trí**: `src/components/StudyInsights.tsx:64-112`.
- **Tái hiện & tác động**: Do `viewBox="0 0 200 12"` bị kéo giãn theo chiều ngang bằng `preserveAspectRatio="none"` (đặc biệt ở breakpoint `768px–1023px` trước `lg:grid-cols-12`, thanh rộng `~930px × 12px`, hệ số giãn ngang `~4.65×`), bán kính `rx={6}` bên trong `<clipPath>` bị kéo méo thành góc elip `~28px × 6px` (và `~9.1px × 6px` ngay trên `375px`). Ngoài ra, vạch phân cách `strokeWidth={1.5}` (`vectorEffect="non-scaling-stroke"`) canh giữa biên đoạn có thể che lấp hoàn toàn đoạn nhỏ (vd: 1/500 thẻ).
- **Cách khắc phục đề xuất**: Bỏ `<defs>/<clipPath>` và `clipPath={...}`; bọc thanh SVG trong `<div className="h-3 w-full overflow-hidden rounded-full">` (trạng thái rỗng render `<div role="img" aria-label={ariaLabel} className="h-3 w-full rounded-full border border-line bg-subtle" />`). Cân nhắc giảm nét phân cách `<line>` từ `strokeWidth={1.5}` xuống `1` (hoặc đảm bảo `stroke` nằm nhẹ ở biên đoạn) để giữ rõ các nhóm số lượng rất nhỏ.

#### P3 — Suggestion trong phạm vi Giai đoạn 2A (2)

##### `R1I-04` — `StudyInsights.tsx`: đồng bộ định dạng số `vi-VN` trong `aria-label`, bỏ cứng mốc `14`, và tăng nhẹ `fontSize` trục X cho `375px`
- **Vị trí**: `src/components/StudyInsights.tsx:182, 195, 211, 252, 356`.
- **Mô tả & đề xuất**:
  1. Định dạng số bằng `.toLocaleString('vi-VN')` trong `ratingAriaLabel` (`:182`), `distributionAriaLabel` (`:195`) và `aria-label` của `<svg>` dự báo (`:211`) cho khớp văn bản hiển thị.
  2. Thay điều kiện cứng `day.offsetDays === 14` (`:252`) bằng `day.offsetDays === lastOffset` (`forecast14d[forecast14d.length - 1]?.offsetDays`).
  3. Tăng `fontSize={9}` lên `fontSize={10}` (`:356`) để nhãn trục X rõ hơn trên `375px` (tỉ lệ `303/360` biến `9` thành `~7.6px`, còn `10` thành `~8.4px` và vẫn dư chỗ trong `padBottom = 24`).

##### `R1I-05` — Bổ sung 3 assertion/ca biên nhỏ trong các file test Giai đoạn 2A
- **Vị trí**: `tests/api-integration.test.ts:544-545, 577, 596`, `tests/repository.test.ts` (`REP-10`), `tests/typed-answer.test.ts` (`TYPED-13`).
- **Đề xuất**:
  1. `API-I07`: kiểm tra `expect(res.status).toBe(200)` trên 2 lệnh `postReview` (`:544-545`) và 2 lệnh unsuspend `patchCard` (`:577, :596`); bổ sung kiểm tra `POST /api/study/undo` với `{ deckId: 'all', logId: ... }` để phủ nhánh `validated.value.logId !== undefined` tại `src/app/api/study/undo/route.ts:24-25`.
  2. `REP-10`: bổ sung kiểm tra hạn mức `dailyReviewLimit` toàn cục xuyên 2 deck (hiện mới test `dailyNewLimit: 2`).
  3. `TYPED-13`: thêm ca `'e\u200B\u0301'` để ghim regression strip ký tự vô hình trước `NFC`.

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `reviewer-2`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1I-06` (`StudyInsights.tsx:281`: `fillOpacity={0.68}` trên cột dự báo không phải hôm nay) | P3 | Đạt tương phản `4.45:1`/`4.12:1` (Sáng) và `4.13:1`/`3.76:1` (Tối) trên `surface`/`subtle`, vượt chuẩn đồ họa WCAG 2.1 SC 1.4.11 (`≥ 3.0:1`). | Thiết kế `docs/PLAN.md` §4.1 |
| `R1I-07` (`StudyInsights.tsx:290-300`: vùng chạm cột rộng `~19.3px` ở `375px`) | P3 | Ràng buộc vật lý để hiển thị đủ 15 cột dự báo trong `303px` không cuộn ngang (cao `~85.9px`); mọi dữ liệu đều đọc được qua phím mũi tên và phần tóm tắt. | Bố cục không cuộn ngang tại `docs/PLAN.md` §4.1 |
| `R1I-08` (`LexiconApp.tsx:165` vs `AppHeader`: `activeView` vẫn là `'study'` nếu `api.decks` rỗng đột ngột) | P3 | Không thể kích hoạt qua UI thông thường (không có thao tác xóa bộ thẻ trong `StudySession`); `studyDeck` đã trả `null` an toàn để rơi về `DeckDashboard`. | Ngoài phạm vi / YAGNI |
| `R1I-09` (`src/core/typed-answer.ts:218`: `WORD_SEPARATOR_RE = /[\s\-\/]/u` không tách `–` / `_`) | P3 | Tập ký tự phân tách tối giản theo thiết kế (chủ đích bỏ qua `'` cho `"Bernoulli's principle"`). | Đặc tả `docs/PLAN.md` §2.2 |
| `R1I-10` (`StudySession.tsx:284-287, 1216-1220`: `hintPreview` vẫn tính khi `revealed === true`; nhắc phím vẫn ghi `H gợi ý` khi hết lượt/0 ký tự) | P3 | Chi phí nhỏ không đáng kể trên thẻ đơn và không gây lỗi chức năng hay lộ đáp án. | Ngoài phạm vi / YAGNI |
| `R1I-11` (Chưa có DOM unit test & chưa kiểm tra trình duyệt thực `MAN-2A`) | P3 | Vitest chạy môi trường `node` không cài `jsdom`/`@testing-library/react` để tối giản phụ thuộc; môi trường CLI của `reviewer-1` không chạy headless browser. Cần kiểm chứng tay `375px`/`1440px` Sáng & Tối sau khi sửa `R1I-01`..`R1I-05`. | `AGENTS.md` §1 & giới hạn môi trường CLI |
| `R1I-12` (`DeckDashboard.tsx:187-205` tại `375px` khi `totalDue >= 100`) | P3 | Tiêu đề + `Ôn tất cả (16)` vừa `343px`; với 3 chữ số, `flex-wrap` tự xuống dòng an toàn không tràn ngang và không xáo trộn 2 hàng toolbar dưới. | Thiết kế `docs/PLAN.md` §4.2 |


---

## Đợt Review Bổ Sung — 2026-12-27 (Giai đoạn 2B)

- **Ngày thực hiện**: 2026-12-27
- **Phạm vi**: Độc lập kiểm tra toàn bộ **21 file thay đổi/tạo mới** của **Giai đoạn 2B** (15 file `src/` sửa, 4 file `tests/` sửa, 2 file mới: `src/app/api/cards/bulk/route.ts` và `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql`), cùng `docs/PLAN.md` (`## Kế Hoạch Bổ Sung — 2026-12-27 (Giai đoạn 2B: Thao tác thẻ hàng loạt & cài đặt phát âm)`) và các module liên kết (`src/core/theme-queue.ts`, `src/components/ui/dialog.tsx`, `src/components/ui/switch.tsx`, `src/components/ui/table.tsx`, `src/components/ConfirmDialog.tsx`, `src/components/ToastHost.tsx`, `src/server/http.ts`, `supabase/migrations/20261224000000_init_aeromech_schema.sql`, `20261225000000_drop_formula_example_notes_cloze.sql`).
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(phải sửa xong toàn bộ mục cần hành động `R1J-01`..`R1J-05` và chạy lại `typecheck`/`test`/`build` exit `0` trước khi sang `reviewer-2`)*
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 2** · **P3: 3** (Tổng: 5 mục cần hành động)
- **Mục chủ đích giữ nguyên / hoãn**: 7 mục (`S-14`, `R1J-06`..`R1J-11`) — ghi rõ ở mục 3.

### 1. Kết quả kiểm chứng (chạy mới trong Windows PowerShell 5.1)

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **15/15 test files, 135/135 tests passed** (`1.05s`), bao gồm `VAL-06`, `VAL-07`, `REP-08`, `REP-11`, `API-I08`, `SUP-01`. |
| `npm run build` (`next build`) | **PASS (exit 0)** | Next.js `16.5.3` (Turbopack), compile `652ms`, TypeScript `1099ms`, có route động `ƒ /api/cards/bulk`. |
| Quét mẫu cấm trên 21 file Giai đoạn 2B | **PASS** | 0 kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `window.confirm`, `eval(`, `new Function`, inline `#hex`. |
| Quét nội suy SQL (`src/server/*.ts`) | **PASS** | `listCards` ghép mệnh đề literal `conditions.join(' AND ')` + 100% tham số `?`; `bulkCardAction` chỉ dùng `chunk.map(() => '?').join(', ')`; `ALTER TABLE` dùng chuỗi cứng literal. |
| Kiểm tra `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql` | **PASS** | Additive columns `auto_play_audio boolean not null default false`, `speech_rate double precision not null default 1 check (speech_rate in (0.8, 1, 1.2))` (an toàn re-run & zero-downtime); `restore_backup_tx`: `cards` khớp **25:25** (0 `formula`/`example`/`notes`), `review_logs` khớp **18:18**, `settings` khớp **8:8** (có `coalesce` default tương thích ngược); `bulk_cards_tx`: đúng kiểu tham số/default, `SECURITY INVOKER`, `set search_path = ''`, 0 dynamic SQL, guard `auth.uid()` (`42501`), chặn mảng rỗng/đa chiều/`> 500`, `btrim` + dedupe + `char_length 1..120`, `moveToDeck` kiểm tra quyền sở hữu (`P0002`), đủ 6 nhánh hành động (`last_reviewed_at` giữ nguyên trừ `resetSrs`), cascade `review_logs` khi `delete`, `get diagnostics v_affected = row_count`, `revoke`/`grant` đúng chữ ký cho cả 2 hàm. |
| Kiểm tra `src/app/api/cards/bulk/route.ts` & `src/app/api/cards/route.ts` | **PASS** | `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`; thứ tự guard `assertSameOrigin (403) → readJsonBody MAX_JSON_BODY_BYTES (413/400) → validateBulkCardAction (400) → bulkCardAction → toErrorResponse`; `GET /api/cards` kiểm tra chặt `cardType` (`VALID_CARD_TYPES`) và `suspended` (`'true' \| 'false'`), trả `400` tiếng Việt khi giá trị lạ. |
| Kiểm tra `src/components/StudySession.tsx` & `src/hooks/useSpeech.ts` | **PASS** | `autoPlayAudio` an toàn chống lộ đáp án (`standard && !revealed`; `(reverse \| typed) && revealed`), bỏ qua khi `editingCard !== null` hoặc có `[role="dialog"], [role="alertdialog"]`, chỉ gán `lastAutoPlayedKeyRef` sau khi xác nhận `speech.supported === true`, reset `lastAutoPlayedKeyRef` khi nạp lại/đánh giá (`Again` thẻ duy nhất)/hoàn tác/tạm ẩn/rời hàng đợi, `speech.stop()` trong `resetCardTransientState()`, fail-silent không spam toast; `useSpeech` kẹp tốc độ qua `normalizeSpeechRate`. Kiểm chứng thêm `dialog.tsx` + `globals.css`: không có `tw-animate`/`animate-out` keyframes gây kẹt `[role="dialog"]` sau khi đóng `CardFormModal`. |
| Kiểm tra `src/hooks/useLexiconApi.ts` & `src/components/SettingsModal.tsx` | **PASS** | `SettingsModal` luôn gửi đủ 7 trường gồm `theme` qua `queue.runBarrier` (giữ nguyên bản vá `R1B-01`: chỉ lạc quan `theme`, rollback đủ khi lỗi; `shouldAnimate` chặn nháy chuyển tiếp khi `theme` không đổi). `Tốc độ đọc` (`'0.8'`, `'1'`, `'1.2'`) và `Tự động phát âm` đồng bộ/lưu đúng; `PATCH /api/settings` chỉ audio không ghi đè cookie `lexicon_theme` (đã xác nhận trong `API-I08`). |
| Đối chiếu `affectedCount` / `skippedCount` (SQLite ↔ Supabase) | **PASS** | Cả `repository.ts` (chunk `100`, `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`) và `bulk_cards_tx` (`ROW_COUNT`) đều trả số dòng thực sự khớp `WHERE id IN (...)` (kể cả khi trạng thái đích trùng trạng thái hiện tại), `skippedCount = Math.max(0, action.cardIds.length - affectedCount)`, và `moveToDeck` thiếu deck đích đều rollback trả `404 'Không tìm thấy bộ thẻ đích.'` (`mapSupabaseError` ánh xạ đúng `P0002 → 404`, `22P02 → 400`). |

### 2. Phát hiện CẦN HÀNH ĐỘNG (phải sửa & kiểm chứng lại trước `reviewer-2`)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (2)

##### `R1J-01` — `CardBrowser.tsx`: dropdown `Chọn loại thẻ hàng loạt` rộng `w-36` làm cắt cụt nhãn `"Nhập chính xác từ"`
- **Vị trí**: `src/components/CardBrowser.tsx:504-514`.
- **Mô tả & tác động**: `<SelectTrigger className="h-8 w-36 text-xs">` (`144px`) phải chứa padding ngang (`px-3`), chevron (`16px`) và nhãn từ `CARD_TYPE_META.labelVi` (`"Nhập chính xác từ"` gồm 17 ký tự, rộng hơn `~120px` khả dụng), khiến nhãn bị cắt cụt trong thanh thao tác hàng loạt khi người dùng chọn đổi sang thẻ gõ từ.
- **Cách khắc phục đề xuất**: Mở rộng `w-36` lên `w-44` (`176px` — vẫn vừa gọn một hàng trên mobile `375px`: `176px + 6px + ~72px ≈ 254px < 315px` trong khung `px-4`/`px-3.5`) **hoặc** dùng `meta.shortLabelVi` (`"Thường"`, `"Ngược"`, `"Gõ từ"`) cho dropdown nhỏ gọn này.

##### `R1J-02` — `CardBrowser.tsx`: vùng chạm checkbox chỉ `16×16px` và nhãn chọn tất cả chưa nêu giới hạn `500` thẻ
- **Vị trí**: `src/components/CardBrowser.tsx:622-632` (checkbox tiêu đề) và `:652-661` (checkbox từng dòng).
- **Mô tả & tác động**:
  1. Thẻ `<input type="checkbox">` có kích thước `h-4 w-4` (`16×16px`) đứng độc lập không có `<label>` bọc đệm xung quanh → dưới chuẩn vùng chạm tối thiểu `24×24px` (WCAG 2.2 SC 2.5.8) trên thiết bị cảm ứng `375px`.
  2. Khi danh sách lọc vượt `MAX_BULK_CARD_IDS` (`> 500`), checkbox tiêu đề vẫn giữ `aria-label="Chọn tất cả thẻ đang hiển thị"` dù hành động thực tế chỉ chọn 500 thẻ đầu tiên.
- **Cách khắc phục đề xuất**: Bọc mỗi checkbox trong `<label className="inline-flex h-8 w-8 items-center justify-center cursor-pointer -m-1.5">` (hoặc tăng vùng đệm click tương đương `≥ 24×24px` không làm lệch căn lề hàng); đổi `aria-label` checkbox tiêu đề thành điều kiện `cards.length > MAX_BULK_CARD_IDS ? \`Chọn ${MAX_BULK_CARD_IDS} thẻ đầu tiên đang hiển thị\` : 'Chọn tất cả thẻ đang hiển thị'`.

#### P3 — Suggestion trong phạm vi Giai đoạn 2B (3)

##### `R1J-03` — `StudySession.tsx`: dừng âm thanh ngay khi bấm đánh giá (`handleRate`)
- **Vị trí**: `src/components/StudySession.tsx:586-604`.
- **Mô tả & đề xuất**: Khi đang tự động phát âm trên thẻ `standard`, bấm nút đánh giá (`1–4`) chỉ gọi `speech.stop()` bên trong `resetCardTransientState()` **sau khi** `submitReview` và `fetchStudyQueue` hoàn tất (có thể kéo dài vài trăm ms ở chế độ mạng/Supabase). Gọi `speech.stop()` ngay đầu `handleRate` (sau guard) giúp phản hồi âm thanh dứt khoát hơn mà không đổi logic hàng đợi. *(Áp dụng tương tự đầu `handleSuspendCurrentCard` và `handleUndo` nếu muốn đồng nhất.)*

##### `R1J-04` — `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql`: đối xứng `nullif(..., '')` cho `autoPlayAudio` trong `restore_backup_tx`
- **Vị trí**: `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql:88-89`.
- **Mô tả & đề xuất**: Dòng `89` dùng `coalesce(nullif(p_settings->>'speechRate', '')::double precision, 1)` rất chặt, còn dòng `88` dùng `coalesce((p_settings->>'autoPlayAudio')::boolean, false)`. Dù API `validateSettingsPatch` đã chặn chuỗi rỗng, nếu có caller RPC trực tiếp truyền `{"autoPlayAudio":""}` thì Postgres sẽ ném `22P02`. Đổi dòng `88` thành `coalesce(nullif(p_settings->>'autoPlayAudio', '')::boolean, false)` để đồng nhất và bền hơn.

##### `R1J-05` — Bổ sung các assertion & ca biên nhỏ trong bộ test Giai đoạn 2B
- **Vị trí**: `tests/supabase-helpers.test.ts` (`SUP-01` / error mapper), `tests/validation.test.ts` (`VAL-06`), `tests/api-integration.test.ts` (`API-I08`).
- **Đề xuất**:
  1. `tests/supabase-helpers.test.ts`: thêm kiểm tra `mapSupabaseError` cho `{ code: 'P0002', message: 'Target deck not found' }` → `RepositoryError(404, 'Không tìm thấy bộ thẻ đích.')` và `{ code: '22P02', message: '...' }` → `RepositoryError(400, ...)`.
  2. `tests/validation.test.ts` (`VAL-06`): thêm biên đúng `length === MAX_BULK_CARD_IDS (500)` hợp lệ, phần tử ID `> 120` ký tự bị từ chối, và phần tử sai kiểu (`123`, `null`) bị từ chối.
  3. `tests/api-integration.test.ts` (`API-I08`): ngoài `affectedCount`, kiểm chứng trạng thái thẻ thực tế qua `GET /api/cards` sau `setCardType`, `suspend`, `unsuspend`, `moveToDeck`; kiểm tra `POST /api/cards/bulk` với `moveToDeck` thiếu `targetDeckId` trả `400`; và xác nhận `POST /api/study/undo` không hoàn tác lại thẻ `c1` sau `resetSrs`.

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `reviewer-2`)

| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `S-14` (Chỉnh màu swatch trong `StudyInsights`) | P3 | Chủ đích hoãn khỏi Giai đoạn 2B để tập trung vào thao tác thẻ hàng loạt và cài đặt phát âm. | Chỉ đạo trực tiếp của Project Owner (`docs/PLAN.md` §1, mục Giai đoạn 2B) |
| `R1J-06` (`review_logs.deck_id` giữ nguyên bộ thẻ cũ sau `moveToDeck` tại `repository.ts:720-725` và `bulk_cards_tx:161-165`) | P2 | Hành vi khóa ngoại có sẵn tương đương `updateCard({ deckId })`: (a) `getLatestUndo(targetDeckId)` không thấy lượt ôn cũ (nhưng global Undo và `getLatestUndo(oldDeckId)` vẫn thấy), và (b) xóa bộ thẻ cũ sẽ kích `ON DELETE CASCADE` xóa các log lịch sử gắn `oldDeckId` (bulk `moveToDeck` tăng phạm vi tác động nếu chuyển hàng loạt rồi xóa bộ cũ). Giữ nguyên trong 2B để không lệch hành vi giữa sửa lẻ và chuyển hàng loạt; nên tách task riêng nếu muốn `review_logs` đi theo thẻ hoặc đổi FK. | Thiết kế schema hiện hữu (`20261224000000_init_aeromech_schema.sql:52`, `src/server/db.ts:73`) |
| `R1J-07` (`src/hooks/useLexiconApi.ts:555-572`: nhánh `!isThemeChange` của `updateSettings` không đi qua `queue.runBarrier`) | P3 | Hiện không có luồng UI nào gọi `updateSettings` thiếu `theme` (`SettingsModal` luôn gửi đủ 7 trường qua `queue.runBarrier` tại `:586-625`, an toàn race). Caller lập trình gọi riêng `{ autoPlayAudio }` giữa lúc đổi theme đang bay có thể nháy giá trị cho đến khi `refreshBootstrap()` hoàn tất. | YAGNI / hợp đồng UI hiện hành (`SettingsModal.tsx:95-106`) |
| `R1J-08` (`SettingsModal.tsx:68-78` reset state chưa lưu khi prop `settings` đổi lúc mở modal; bật `autoPlayAudio` trong `SettingsModal` khi đang mở `StudySession` chờ lượt thẻ/lật kế mới đọc) | P3 | `SettingsModal` giữ pattern hiện hữu; hành vi không tự bật tiếng ngay khoảnh khắc đóng modal giúp tránh âm thanh bất ngờ/spam khi người dùng chỉ vừa lưu cài đặt. | Thiết kế anti-spam & pattern hiện hữu (`docs/PLAN.md` §5.5) |
| `R1J-09` (`CardBrowser.tsx:241-250`: nút `Đặt lại SRS` đơn lẻ không mở `ConfirmDialog`) | P3 | Thao tác hàng loạt `resetSrs` và `delete` đều đã dùng `ConfirmDialog` (`:800-823`, 0 `window.confirm`); nút đơn lẻ giữ nguyên hành vi cũ ngoài phạm vi 2B. | Phạm vi `docs/PLAN.md` §5.3 (chỉ bulk actions) |
| `R1J-10` (`ToastHost.tsx:15` `z-[60]` trên `AlertDialog` `z-50` khi lỗi thao tác hàng loạt) | P3 | Radix khóa `pointer-events: none` trên `body` nên nút `X` của toast không bấm được khi hộp xác nhận đang mở, nhưng toast vẫn đọc qua `aria-live` và tự tắt sau `4.8s` (hành vi phân tầng sẵn có). | Kiến trúc `ToastHost` / Radix `AlertDialog` hiện hữu |
| `R1J-11` (Chưa có DOM unit test & chưa kiểm chứng trình duyệt thực `MAN-2B`) | P3 | Vitest chạy môi trường `node` (không cài `jsdom`/`@testing-library/react` để tối giản phụ thuộc); môi trường CLI của `reviewer-1` không chạy headless browser. Cần QA thủ công `MAN-2B` trên `375px`/`1440px`, Sáng & Tối sau khi sửa `R1J-01`..`R1J-05`. | `AGENTS.md` §1 & giới hạn môi trường CLI |


---

## Đợt Review Bổ Sung — 2026-12-27 (Đổi tên dự án sang TechLex)

- **Ngày thực hiện**: 2026-12-27 (đối chiếu `HEAD` `a56a02e` với working tree `git diff`)
- **Phạm vi**: Độc lập kiểm tra toàn bộ **15 file mã nguồn/cấu hình/test/tài sản thay đổi** (14 file văn bản + `public/mau-nhap-the-huong-dan.xlsx` sinh lại) cùng `docs/PLAN.md` (`## Kế Hoạch Bổ Sung — 2026-12-27 (Đổi tên dự án sang TechLex)`), đối chiếu nghiêm ngặt với `AGENTS.md`.
- **Phán quyết (Verdict)**: **`APPROVE`** *(không có phát hiện cần hành động; có thể chuyển sang cổng `reviewer-2` độc lập theo `AGENTS.md` §7)*
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 0** (Tổng: 0 mục cần hành động)
- **Mục chủ đích giữ nguyên / hoãn**: 12 mục (`R1K-01`..`R1K-12`) — ghi rõ ở mục 3.

### 1. Kết quả kiểm chứng (chạy mới trong Windows PowerShell 5.1)

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **15/15 test files, 135/135 tests passed** (`1.06s`), bao gồm `API-I06` (`REN-01`), `XLS-06` (`REN-02`), `XLS-09` (`REN-03`), `XLS-07` (`REN-04`). |
| `npm run build` (`next build`) | **PASS (exit 0)** | Next.js `16.5.3` (Turbopack), compile `652ms`, TypeScript `1311ms`, `Generating static pages (2/2)` sạch sẽ. |
| `npm ls --depth=0` (`REN-05`) | **PASS (exit 0)** | Hiển thị `techlex@1.0.0`, toàn bộ dependency khớp `package.json`/`package-lock.json`. |
| `git diff --name-only` & phạm vi 15 file | **PASS** | Đúng **15 file** kế hoạch + `docs/PLAN.md` (tổng 16 file modified, 0 file untracked): `AGENTS.md`, `changes/README.md`, `package.json`, `package-lock.json`, `public/mau-nhap-the-huong-dan.xlsx`, `scripts/generate-template-xlsx.mjs`, `src/app/api/backup/route.ts`, `src/app/layout.tsx`, `src/components/AppHeader.tsx`, `src/components/LexiconApp.tsx`, `src/components/LoginForm.tsx`, `src/components/SettingsModal.tsx`, `src/core/excel.ts`, `tests/api-integration.test.ts`, `tests/excel.test.ts`. |
| `package-lock.json` diff chi tiết | **PASS** | Đối chiếu từng dòng với `HEAD`: **đúng 2 dòng thay đổi** — dòng `2` và dòng `8` (`"name": "aeromech-lexicon"` → `"name": "techlex"`). **0** thay đổi version, dependency hay integrity hash. |
| `AGENTS.md` (2 block Next.js + §1–§9) | **PASS** | So khớp byte-for-byte với `HEAD`: `BEGIN:nextjs-agent-rules` (`len: 674`, khớp 100%), `BEGIN:nextjs-agent-upgrade` (`len: 347`, khớp 100%), toàn bộ `§1–§9` (`len: 24055`, khớp 100%). Chỉ cập nhật dòng `2`, `5`, `7` (giữ `AeroMech Lexicon` làm tên thư mục gốc vật lý), `8`. |
| `public/mau-nhap-the-huong-dan.xlsx` (SheetJS + XML ZIP thô) | **PASS** | 2 sheet `['Hướng dẫn', 'Nhập thẻ tại đây']` (`30` và `4` dòng). Diff từng ô với `HEAD`: chỉ đổi đúng 2 ô **`Hướng dẫn!A1`** (`— AEROMECH LEXICON` → `— TECHLEX`) và **`Hướng dẫn!B9`** (`Mở AeroMech Lexicon` → `Mở TechLex`); sheet `Nhập thẻ tại đây` không đổi ô nào. `Formula count: 0` (cả SheetJS `cellFormula: true` lẫn quét thẻ `<f[\s>]` trong toàn bộ **11/11 entry ZIP XML**). `Props` không chứa `aeromech`; `aeromech` = `0` lần xuất hiện toàn workbook (`xl/worksheets/sheet1.xml` có `techlex=True`, `aeromech=False`, `formulaTag=False`). Dung lượng giảm `15687 → 15671` bytes đúng với độ dài chuỗi mới ngắn hơn. |
| `public/mau-tu-vung-co-khi-hang-khong.xlsx` & file không chạm | **PASS** | `git diff --name-only` rỗng cho `public/mau-tu-vung-co-khi-hang-khong.xlsx`, `scripts/generate-sample-xlsx.mjs`, `src/server/db.ts`, `src/core/types.ts`, `src/core/seed.ts`, `supabase/migrations/`, `tests/auth-email-confirm.test.ts`, `CHANGELOG.md`. Xác nhận `mau-tu-vung-co-khi-hang-khong.xlsx` có `0` công thức, `0` `aeromech`, `0` `techlex`; `data/lexicon.db` nguyên vẹn (`4096` bytes, `LastWriteTime 12/24/2026 4:21:23 AM`). |
| Quét hồi quy `aeromech` & `lexicon` (`REN-05`) | **PASS** | `git grep -i -n 'aeromech' -- src/ scripts/ package.json package-lock.json` trả **0 kết quả** (`exit 1`). `git grep -i -n 'aeromech'` (trừ `docs/`, `CHANGELOG.md`, `changes/`, `supabase/migrations/`) chỉ còn các mục thuộc allowlist (xem mục 3) và dòng assertion phủ định `tests/excel.test.ts:269`. `git grep -i -n 'lexicon'` chỉ còn định danh nội bộ và dòng lịch sử `changes/README.md:22`. |
| Kiểm tra kế thừa `<title>` & backup/restore | **PASS** | `src/app/login/page.tsx` không ghi đè `metadata` nên tự kế thừa `'TechLex — Cơ khí & Hàng không SRS'` từ `src/app/layout.tsx:8`. Cả `src/app/api/backup/route.ts:16` và `src/components/SettingsModal.tsx:119` đều dùng `techlex-backup-${getLocalDateKey(...)}.json`. `serializeBackup`/`validateAppState` không chứa hay kiểm tra tên ứng dụng, nên bản sao lưu `aeromech-lexicon-backup-*.json` cũ vẫn khôi phục bình thường. |
| Kiểm tra tệp không tồn tại theo kế hoạch | **PASS** | Xác nhận `README.md`, `vercel.json`, `supabase/config.toml` đều không tồn tại. |

### 2. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Suggestion trong phạm vi (0)
*Không phát hiện lỗi P3 cần hành động trong phạm vi đợt đổi tên. Toàn bộ 15 file diff bám sát `docs/PLAN.md` và không phát sinh hồi quy, thay đổi dependency hay sai lệch lịch sử.*

*(Ghi chú tiến độ quy trình: `changes/2026-12-27-doi-ten-techlex.md` và dòng cập nhật tương ứng trong `changes/README.md` / `CHANGELOG.md` sẽ được tạo ở cổng `changelog-writer` sau khi `reviewer-2` và `security-auditor` hoàn tất theo `AGENTS.md` §7.)*

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `reviewer-2`)

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `R1K-01` (`AGENTS.md:7`: ``Thư mục gốc (Workspace root): `AeroMech Lexicon` ``) | Chủ đích giữ nguyên | Phản ánh tên thư mục vật lý hiện tại trên ổ đĩa (`c:\Users\ADMIN\Documents\AeroMech Lexicon`). | `docs/PLAN.md` §2A, §4.4 |
| `R1K-02` (`docs/*` các phần cũ, `CHANGELOG.md`, `changes/2026-*.md`, `changes/README.md:22`) | Chủ đích giữ nguyên | Hồ sơ lịch sử dự án — không viết lại lịch sử các đợt trước. | `docs/PLAN.md` §2B |
| `R1K-03` (`supabase/migrations/20261224000000_init_aeromech_schema.sql`, `20261225000000_*.sql`, `20261227000000_*.sql` — tên file & dòng 1 `-- AeroMech Lexicon`) | Chủ đích giữ nguyên | Migration SQL đã áp dụng — cấm sửa hoặc đổi tên để tránh lệch lịch sử migration. | `docs/PLAN.md` §2B |
| `R1K-04` (`data/lexicon.db` & `src/server/db.ts:94`) | Chủ đích giữ nguyên | Giữ đường dẫn SQLite cục bộ tránh tự tạo DB rỗng mới và mất dữ liệu hiện có. | `docs/PLAN.md` §2B |
| `R1K-05` (`THEME_COOKIE_NAME = 'lexicon_theme'` tại `src/core/types.ts:306`) | Chủ đích giữ nguyên | Tránh làm mất tùy chọn giao diện Sáng/Tối đã lưu của người dùng. | `docs/PLAN.md` §2B |
| `R1K-06` (`seed-aero-*` tại `src/core/seed.ts:239`) | Chủ đích giữ nguyên | Tránh phá tính lũy đẳng khi re-seed và khóa ngoại của các thẻ mẫu đã nạp. | `docs/PLAN.md` §2B |
| `R1K-07` (`public/mau-tu-vung-co-khi-hang-khong.xlsx`, `scripts/generate-sample-xlsx.mjs`, URL `/mau-*.xlsx` tại `DeckDashboard.tsx:216-231` & `ImportWizard.tsx:274-284`) | Chủ đích giữ nguyên | Bảo toàn URL/bookmark tải template; file sample đã kiểm chứng có `0` `aeromech`, `0` công thức nên không tái sinh để tránh churn nhị phân. | `docs/PLAN.md` §2B |
| `R1K-08` (Định danh TypeScript / animation nội bộ: `LexiconApp`, `useLexiconApi`, `UseLexiconApiResult`, `LexiconCard`, `layoutId="lexicon-active-nav"`, `layoutId="lexicon-study-mode"`, `openLexiconDatabase`, `LexiconRepository`, `AsyncLexiconRepository`, `createLexiconRepository`, `globalForLexicon`, `__lexiconRepository`, fallback `'lexicon-export'` tại `http.ts:260,274` & `download.ts:1`, tiền tố thư mục tạm test `aeromech-api-`/`aeromech-edge-`/`aeromech-fix-`/`aeromech-migrate-`) | Chủ đích giữ nguyên | Ký hiệu kỹ thuật nội bộ / tên thư mục tạm kiểm thử, không hiển thị tới người dùng; tránh diff thừa gây rủi ro. | `docs/PLAN.md` §2B |
| `R1K-09` (`tests/auth-email-confirm.test.ts` — URL `https://aeromech-lexicon.vercel.app`) | Chủ đích giữ nguyên | Khớp tên miền Vercel live hiện tại; chỉ cập nhật nếu Project Owner đổi tên dự án / subdomain Vercel. | `docs/PLAN.md` §2B, §4.2 |
| `R1K-10` (Phụ đề chuyên ngành `Cơ khí & Hàng không SRS` / `Mechanical & Aerospace Engineering` trong `src/app/layout.tsx:8-10`, `package.json:5`, `scripts/generate-template-xlsx.mjs:14`) | Chủ đích giữ nguyên | Yêu cầu người dùng chỉ đổi tên thương hiệu sang `TechLex`, giữ nguyên phạm vi chuyên ngành Cơ khí – Hàng không. | `docs/PLAN.md` §1 |
| `R1K-11` (Hạ tầng ngoài code: GitHub remote `https://github.com/hunght37/aeromech-lexicon.git`, Vercel project/subdomain & Supabase Auth Site/Redirect URLs, tên hiển thị dự án Supabase, tên thư mục cục bộ) | Hoãn / Ngoài phạm vi code | Cần thao tác thủ công tùy chọn từ Project Owner bên ngoài repo. | `docs/PLAN.md` §4 |
| `R1K-12` (`REN-06`: kiểm chứng trực quan SSR/browser trên `/` và `/login` Sáng/Tối) | Hoãn (giới hạn môi trường CLI) | Môi trường CLI của `reviewer-1` không chạy headless browser; mã nguồn `layout.tsx`, `AppHeader.tsx`, `LoginForm.tsx`, `LexiconApp.tsx` và bản build production đã được kiểm chứng đầy đủ. | `AGENTS.md` §1 & giới hạn môi trường CLI |


---

## Đợt Review Bổ Sung — 2026-12-27 (Rút gọn title trang thành TechLex)

- **Ngày thực hiện**: 2026-12-27 (đối chiếu `git diff -- src/app/layout.tsx` và `docs/PLAN.md` §`Rút gọn title trang thành TechLex`)
- **Phán quyết (Verdict)**: **`APPROVE`** *(có thể chuyển sang `reviewer-2` độc lập theo `AGENTS.md` §7)*
- **Phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 0** (Tổng: 0)

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `git status -s` & `git diff --stat` | **PASS** | Chỉ có `M src/app/layout.tsx` (1 dòng) và `M docs/PLAN.md` (+30 dòng); 0 file untracked, 0 sửa ngoài phạm vi. |
| Diff chính xác `src/app/layout.tsx:8` | **PASS** | `-  title: 'TechLex — Cơ khí & Hàng không SRS',` → `+  title: 'TechLex',`. Giữ nguyên `metadata.description` (`:9–10`), `katex.min.css`, fonts `<link>`, và SSR cookie `lexicon_theme` (`:18–22`). |
| Kế thừa metadata `/` & `/login` | **PASS** | `src/app/layout.tsx` là layout duy nhất trong `src/app/`; cả `src/app/page.tsx` lẫn `src/app/login/page.tsx` đều không khai báo `metadata`/`generateMetadata` nên tự kế thừa `title: 'TechLex'`. |
| Quét metadata/title khác (`src/`, `tests/`, `public/`) | **PASS** | 0 kết quả cho `document.title`, `openGraph`, `twitter`, `appleWebApp`, `applicationName`, `manifest`, `template:`, hoặc `Cơ khí & Hàng không SRS`; `public/` chỉ có 2 file `.xlsx`. |
| `npm run typecheck` | **PASS (exit 0)** | `tsc --noEmit` 0 lỗi. |
| `npm test` | **PASS (exit 0)** | `15/15` test files, `135/135` tests passed (`1.34s`). |
| `npm run build` | **PASS (exit 0)** | Next.js `16.5.3` (Turbopack), compile `825ms`, TypeScript `1750ms`, static pages `2/2` (`132ms`). |

### 2. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN (không chặn `reviewer-2`)

| Mã ID | Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|------|-------------------------|------------------|
| `R1L-01` (`src/app/layout.tsx:9–10`: `metadata.description`) | Chủ đích giữ nguyên | Yêu cầu người dùng chỉ rút gọn `title` thành `TechLex`; mô tả chuyên ngành Cơ khí & Hàng không – Vũ trụ giữ nguyên. | `docs/PLAN.md` §1 |
| `R1L-02` (Không thêm test riêng cho literal `metadata.title`) | Chủ đích giữ nguyên | YAGNI cho thay đổi literal 1 dòng; `tsc --noEmit` và `next build` đã xác nhận kiểu `Metadata` hợp lệ. | `docs/PLAN.md` §4.1 |
| `R1L-03` (Kiểm chứng SSR trực tiếp `<title>TechLex</title>` trên server sống / trình duyệt cho `/` và `/login`) | Hoãn (giới hạn môi trường CLI) | Không khởi chạy server/headless browser trong bước review tĩnh; kế thừa `RootLayout` và `next build` đã xác nhận đạt. | `AGENTS.md` §1 & giới hạn môi trường CLI |


---

## Đợt Review Bổ Sung — 2026-12-27 (Tự động tạo 2 loại thẻ còn lại chưa có)

- **Ngày thực hiện**: 2026-12-27 (đối chiếu `git diff`, 3 file mới chưa track và các file kết nối với `docs/PLAN.md` §`Tự động tạo 2 loại thẻ còn lại chưa có` và `AGENTS.md`)
- **Phạm vi**:
  - **File tạo mới (3)**: `src/core/card-variants.ts`, `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql`, `tests/card-variants.test.ts`.
  - **File chỉnh sửa (16)**: `src/core/types.ts`, `src/core/validation.ts`, `src/app/api/cards/route.ts`, `src/server/repo-types.ts`, `src/server/repo.ts`, `src/server/repository.ts`, `src/server/supabase-mappers.ts`, `src/server/supabase-repository.ts`, `src/hooks/useLexiconApi.ts`, `src/components/CardFormModal.tsx`, `src/components/DeckDashboard.tsx`, `src/components/CardBrowser.tsx`, `tests/validation.test.ts`, `tests/repository.test.ts`, `tests/api-integration.test.ts`, `tests/supabase-helpers.test.ts` (cùng `docs/PLAN.md`).
  - **File kết nối đã kiểm tra (không đổi)**: `src/components/StudySession.tsx`, `src/components/LexiconApp.tsx`, `src/components/ui/switch.tsx`, `src/app/api/cards/[id]/route.ts`, `src/core/text.ts`, `src/server/db.ts`, và toàn bộ 4 migration Supabase trước đó.
- **ID prefix mới**: `R1M-*` *(tiếp nối `R1K-*` và `R1L-*` đã dùng ở các đợt trước trong tệp này)*.
- **Phán quyết (Verdict)**: **`CHANGES_REQUESTED`** *(0 P0 · 0 P1 · 0 P2 · 3 P3 nhỏ cần hành động trong phạm vi — theo `AGENTS.md` §7 phải sửa xong & chạy lại `typecheck`/`test`/`build` exit `0` trước khi vào `reviewer-2`)*
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 3** (Tổng: 3 mục cần hành động)
- **Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi**: 6 mục (`R1M-04`..`R1M-09`) — ghi rõ ở mục 4.

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **16/16 test files, 142/142 tests passed** (`1.16s`), bao gồm `VAR-01..03`, `VAL-08`, `REP-12`, `API-I09`, `SUP-02`. |
| `npm run build` (`next build`) | **PASS (exit 0)** | Next.js `16.5.3` (Turbopack), compile `661ms`, TypeScript `1128ms`, static pages `2/2` (`81ms`). |
| Quét mẫu cấm trên các file thay đổi | **PASS** | 0 kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage` (đã đọc trực tiếp cả 2 file mới `src/core/card-variants.ts` và `tests/card-variants.test.ts` do untracked không nằm trong `git grep` mặc định). |
| Ranh giới thuần `src/core/card-variants.ts` | **PASS** | Chỉ import `type { CardType, CreateCardResult }` và `{ CARD_TYPE_META, CARD_TYPE_ORDER }` từ `./types`; 0 React/DOM/`next/*`/`node:sqlite`. |
| SQLite atomicity & prepared statements | **PASS** | `createCardWithVariants` bọc trong `runInTransaction(db, ...)` (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`), câu `SELECT DISTINCT card_type FROM cards WHERE deck_id = ? AND norm_term = ?` tham số hóa `?` (khớp index `idx_cards_deck_norm`), không lọc `suspended`, ID `card-${randomUUID()}` riêng, sao chép mảng `tags` độc lập, `createInitialSrsState(now)` riêng, ném `RepositoryError(404)` nếu thiếu `deckId`. |
| Đối chiếu tĩnh PL/pgSQL `20261227010000_add_create_card_variants_rpc.sql` | **PASS (kèm lưu ý nhỏ `R1M-02`)** | `SECURITY INVOKER`, `set search_path = ''`, mọi hàm hệ thống đều `pg_catalog.*` (`jsonb_typeof`, `btrim`, `jsonb_array_length`, `jsonb_array_elements`, `pg_advisory_xact_lock`, `hashtextextended`, `chr`, `array_agg`, `to_jsonb`, `jsonb_build_array`, `jsonb_build_object`; `char_length`/`coalesce`/`nullif` là grammar builtin hợp lệ). Đúng **25 cột** hiện hành của `public.cards` (27 gốc − 3 cột đã xóa `formula`/`example`/`notes` + `card_type`), 25 giá trị khớp kiểu. `returning * into v_row` + `pg_catalog.to_jsonb(v_row)` an toàn sau `DROP COLUMN` (loại trừ cột dropped). Mã lỗi khớp chính xác `mapSupabaseError` (`42501` `'Authentication required'` → `401`, `P0002` `'Target deck not found'` → `404`, `22P02` → `400`, `23505` → `409`). Khóa `pg_advisory_xact_lock(hashtextextended(v_uid || chr(31) || v_deck_id || chr(31) || v_norm_term, 0))` chống đua tạo trùng anh em; `v_sib_type = any(v_existing_types)` an toàn cả khi `v_existing_types = '{}'::text[]`; sao chép toàn bộ nội dung anh em từ biến đã kiểm tra của `p_primary_card`; `revoke ... from public, anon; grant ... to authenticated;`; key JSON trả về (`card`, `createdCards`, `skippedTypes`) khớp `mapPgCreateCardVariantsResult`. *(Chưa chạy trên Postgres sống — xem `R1M-09`.)* |
| `POST /api/cards` & `PATCH /api/cards/[id]` | **PASS** | Giữ đúng thứ tự `assertSameOrigin` (`403`) → `readJsonBody` (`413`/`400`) → `validateCardCreate` (`400`, strict boolean cho `autoCreateMissingTypes`) → repository → `201 { card, createdCards, skippedTypes }` (tương thích ngược giữ top-level `card`). `PATCH /api/cards/[id]` không đổi và không tự tạo thẻ anh em. |
| `CardFormModal`, `DeckDashboard`, `CardBrowser`, `StudySession` | **PASS** | `CardFormModal` reset `autoCreateMissingTypes = true` khi mở lại modal tạo mới (`prevResetKeyRef`), giữ nguyên khi đổi `cardType`/`deckId` trong cùng phiên mở hoặc khi submit lỗi, ẩn Switch và không gửi cờ khi sửa thẻ, giữ nguyên 100% `<Label>` đã duyệt, gắn `htmlFor`/`aria-describedby`/`min-w-0` tốt cho `375px` & WCAG AA. `DeckDashboard` và `CardBrowser` hiển thị toast qua `formatCardCreateToastMessage`, `CardBrowser` gọi `loadCards()` sau khi tạo. `StudySession` tương thích ngược nhờ TypeScript contravariance (`handleSaveEditedCard` không đổi) và không bao giờ gọi `createCard`. |

### 2. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Suggestion trong phạm vi (3)

##### `R1M-01` — `formatCardCreateToastMessage` giả định `createdCards[0]` luôn là thẻ chính
- **Vị trí**: `src/core/card-variants.ts:35-38` (liên kết `src/server/supabase-mappers.ts:396-403`).
- **Tình huống cụ thể**: Hiện tại `formatCardCreateToastMessage` dùng `const createdSiblings = result.createdCards.slice(1);`. Nếu `mapPgCreateCardVariantsResult` nhận một phản hồi RPC bị lỗi nhẹ dạng `{ card: row1, createdCards: [null, row2], skippedTypes: [] }`, vòng lọc bỏ phần tử `null` khiến `createdCards` còn lại `[row2]`; khi đó `slice(1)` trả `[]` và âm thầm bỏ sót `row2` khỏi thông báo toast.
- **Cách khắc phục đề xuất**: Lọc anh em theo ID khác thẻ chính thay vì cắt theo vị trí:
  ```ts
  const createdSiblings = result.createdCards.filter((c) => c.id !== result.card.id);
  ```
  (Bổ sung 1 assertion trong `tests/card-variants.test.ts` hoặc `tests/supabase-helpers.test.ts` để khóa trường hợp `createdCards` thiếu phần tử đầu / không bắt đầu bằng `card`.)

##### `R1M-02` — Hoàn thiện comment thương hiệu & phòng thủ chiều sâu cho `tags` trong migration mới chưa áp dụng
- **Vị trí**: `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql:1` và `:118-123`.
- **Mô tả**:
  1. Dòng `1` là migration **mới tạo chưa áp dụng** sau đợt đổi tên sang `TechLex`, nhưng vẫn ghi `-- AeroMech Lexicon — ...` (khác với các migration cũ đã áp dụng được giữ nguyên theo `R1K-03`). Đổi thành `-- TechLex — ...`.
  2. Dòng `118-123` chỉ kiểm tra `pg_catalog.jsonb_typeof(p_primary_card->'tags') = 'array'`, chưa giới hạn số lượng phần tử (`<= 20`) hay kiểu/độ dài từng phần tử (`string`, `<= 60` ký tự) tương ứng `MAX_TAGS_PER_CARD = 20` và `MAX_TAG_LENGTH = 60` trong `src/core/types.ts:313-314` / `validateCardCreate`. Caller gọi thẳng PostgREST RPC (bỏ qua `/api/cards`) có thể ghi mảng lớn hoặc phần tử không phải chuỗi vào `public.cards.tags` (dù `mapPgCardRow` bỏ qua phần tử lạ khi đọc).
- **Cách khắc phục đề xuất**: Sửa comment dòng `1` sang `-- TechLex — ...`, và siết kiểm tra `tags` ở dòng `118-123` (mọi hàm đều schema-qualified `pg_catalog.*`, tương thích `set search_path = ''`):
  ```sql
  if p_primary_card ? 'tags' and pg_catalog.jsonb_typeof(p_primary_card->'tags') is distinct from 'null' then
    if pg_catalog.jsonb_typeof(p_primary_card->'tags') is distinct from 'array'
      or pg_catalog.jsonb_array_length(p_primary_card->'tags') > 20
      or exists (
        select 1
        from pg_catalog.jsonb_array_elements(p_primary_card->'tags') as tag(elem)
        where pg_catalog.jsonb_typeof(tag.elem) is distinct from 'string'
          or char_length(tag.elem #>> '{}') > 60
      )
    then
      raise exception 'Invalid card tags' using errcode = '22P02';
    end if;
    v_tags := p_primary_card->'tags';
  end if;
  ```

##### `R1M-03` — Bổ sung 2 assertion biên còn thiếu trong `SUP-02` và `REP-12`
- **Vị trí**: `tests/supabase-helpers.test.ts:273-339` (`SUP-02`) và `tests/repository.test.ts:654-661` (`REP-12`).
- **Mô tả**:
  1. `SUP-02` chưa kiểm tra nhánh fallback `createdCards.length > 0 ? createdCards : [card]` tại `src/server/supabase-mappers.ts:416` khi `createdCards` bị lược bỏ hoặc rỗng `[]` (và khi phần tử lỗi không phải object trong `createdCards` bị lọc bỏ).
  2. `REP-12` bước `(10)` chỉ kiểm tra regex thông báo `/Không tìm thấy bộ thẻ đích/`, chưa khẳng định ngoại lệ là `RepositoryError` với `status === 404`.
- **Cách khắc phục đề xuất**: Thêm 1 assertion fallback `createdCards` (bỏ qua phần tử lạ / mảng rỗng / thiếu key) trong `SUP-02`, và kiểm tra `err instanceof RepositoryError && err.status === 404` trong `REP-12` bước `(10)`.

### 3. Ghi nhận triển khai bắt buộc (Deployment note)

- **Supabase migration ordering**: Áp `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql` **TRƯỚC** khi đẩy/deploy mã ứng dụng gọi RPC `create_card_with_variants_tx` (migration chỉ bổ sung RPC mới nên tương thích ngược 100% với bản đang chạy).

### 4. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `R1M-04` (`CardFormModal.tsx:32-34` lặp `CARD_TYPE_LABEL_MAP` 3 dòng từ `src/core/card-variants.ts:4-6`; dòng `:285` dư `className="shrink-0"` vì `src/components/ui/switch.tsx:13` đã có sẵn) | P3 / Chủ đích giữ nguyên | Trùng lặp và class thừa không gây lỗi, giữ diff gọn; có thể tái sử dụng helper xuất ra khi chỉnh sửa `CardFormModal` sau này. | YAGNI / minimal diff |
| `R1M-05` (`useLexiconApi.ts:428-443` `createCard` tin shape `data.card`/`data.createdCards` từ `/api/cards`, và gọi `await refreshBootstrap()` sau khi `POST` đã trả `201`) | P3 / Mẫu kiến trúc sẵn có | Nếu `refreshBootstrap()` lỗi tạm thời sau `201`, modal vẫn mở báo lỗi dù thẻ đã lưu (nếu user bấm lưu lại thì rơi vào Case D — chỉ thêm 1 thẻ chính, không nhân ba thêm thẻ anh em). Đồng nhất với `createDeck`/`updateCard`/`deleteCard` trong `useLexiconApi.ts`. | Kiến trúc `useLexiconApi` hiện hữu, ngoài phạm vi task |
| `R1M-06` (`CardFormModal.tsx` không disable inputs/`Switch` khi `busy === true`) | P3 / Mẫu UI sẵn có | Đồng nhất với dòng `card-suspended` và toàn bộ ô nhập liệu khác trong `CardFormModal.tsx` (chỉ disable nút Submit khi đang lưu). | Mẫu UI hiện hữu, ngoài phạm vi task |
| `R1M-07` (`20261227010000_add_create_card_variants_rpc.sql:67` nhận `normTerm` đã chuẩn hóa từ JS và không thêm `UNIQUE (deck_id, norm_term, card_type)`) | Chủ đích thiết kế | Bảo toàn chuẩn hóa Unicode NFC tiếng Việt giống JS (tránh lệch `lower()` locale `C` trong Postgres) và cho phép Case D chủ động tạo thêm thẻ trùng loại mà không phá dữ liệu cũ/nhập khẩu. | `docs/PLAN.md` §4.3 & §7 |
| `R1M-08` (`PATCH /api/cards/[id]`, sửa thẻ trong `StudySession.tsx`, `POST /api/import/commit`, `POST /api/cards/bulk`, seed/backup/restore, phương thức `createCard` cũ, các chuỗi `<Label>` đã duyệt trong `CardFormModal.tsx`) | Ngoài phạm vi | Chủ đích không tự động nhân bản thẻ ở các luồng sửa/nhập/hàng loạt và giữ nguyên nhãn giao diện đã được người dùng duyệt. | `docs/PLAN.md` §5.2 & §7 |
| `R1M-09` (`MAN-VAR` kiểm thử trình duyệt thực `375px`/`1440px`, Sáng/Tối, bàn phím/screen reader & chạy thực tế RPC `create_card_with_variants_tx` trên Postgres sống kể cả test đồng thời advisory lock) | Hoãn (giới hạn môi trường CLI) | Không có headless browser hay instance Postgres sống trong phiên CLI của `reviewer-1`; SQL đã được đối chiếu tĩnh từng dòng với cả 4 migration trước đó và quy tắc PostgreSQL. | `AGENTS.md` §1 & giới hạn môi trường CLI |


---

## Đợt Review Bổ Sung — 2026-12-27 (Xóa definitionEn, KaTeX & chuẩn hóa 8 cột)

- **Ngày thực hiện**: 2026-12-27 (đối chiếu `git diff`, migration mới `supabase/migrations/20261227020000_drop_definition_en.sql`, 2 file `public/*.xlsx` tái sinh, và toàn bộ file kết nối với `docs/PLAN.md` dòng `2078–2259` và `AGENTS.md`)
- **Phạm vi**: Delta xóa `definitionEn`, `katex`/`@types/katex`, `MathText`, `src/core/math.ts`, `tests/math.test.ts`, và chuẩn hóa 8 cột Excel / 24 cột `public.cards` / 23 cột SQLite `cards` cùng tương tác với tính năng chưa commit `Tự động tạo 2 loại thẻ còn lại chưa có` (`create_card_with_variants_tx`, `CardFormModal.tsx`). *(Các file ngoài phạm vi như `.gitignore`, `.agents/`, `.gitattributes`, và phần đã duyệt của tính năng tạo thẻ anh em không được mở lại.)*
- **ID prefix mới**: `R1N-*` *(tiếp nối `R1K-*`, `R1L-*`, `R1M-*`)*
- **Phán quyết (Verdict)**: **`APPROVE`** *(có thể chuyển sang `reviewer-2` độc lập theo `AGENTS.md` §7)*
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 0** (Tổng: 0 mục cần hành động)
- **Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi**: 8 mục (`R1N-01`..`R1N-08`) — ghi rõ ở mục 3.

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **15/15 test files, 131/131 tests passed** (`1.13s`). `tests/math.test.ts` đã xóa đúng kế hoạch. |
| `npm run build` (`next build`) | **PASS (exit 0)** | Next.js `16.5.3` (Turbopack), compile `638ms`, TypeScript `1074ms`, static pages `2/2` (`79ms`). |
| Xóa tệp & gói phụ thuộc | **PASS** | Xác nhận `src/core/math.ts`, `src/components/MathText.tsx`, `tests/math.test.ts` đều không còn (`Test-Path` = `False`). `package.json` bỏ `with KaTeX, `, `katex`, `@types/katex`; `package-lock.json` gỡ sạch `katex`, `@types/katex`, và transitive `commander` (không còn thay đổi khác). |
| Quét tham chiếu sót & mẫu cấm | **PASS** | `Select-String` trên `src/`, `scripts/`, `tests/` cho `definitionEn\|definition_en\|katex\|MathText\|core/math` chỉ còn: `src/server/db.ts:112` (`LEGACY_DROPPED_CARD_COLUMNS`), assertion phủ định `tests/excel.test.ts:268`, và các test hồi quy legacy DB/Excel/backup. `git grep` mẫu cấm (`any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `window.confirm`) trả **0** kết quả. |
| `src/core/types.ts`, `seed.ts`, `validation.ts` | **PASS** | `CARD_FIELD_META` và `CardFieldKey` còn đúng **8** trường; `seed.ts` xóa `definitionEn` trên cả 16 thẻ mẫu và 2 nhánh tạo object; `validateCardCreate`, `validateCardUpdate`, `validateAppState` bỏ `definitionEn` và bỏ qua an toàn key cũ khi khôi phục backup JSON v1 (`VAL-02`, `API-I09`). |
| `src/core/excel.ts` (`HEADER_RULES`, ReDoS, export) | **PASS** | Đã probe trực tiếp cả 2 regex `meaningVi` (`(?<!\bdong )(?<!\btrai )(?<!\bdinh )\bnghia(?!\s+(?:tieng\s+anh|en|eng|english)\b)...` và `(?<!\b(?:english|en|eng) )\bmeaning(?!\s+(?:en|eng|english)\b)...`): **11/11** tiêu đề mục tiêu đạt đúng (`'Định nghĩa'`, `'Định nghĩa tiếng Anh'`, `'Definition'`, `'English Meaning'`, `'EN Meaning'`, `'Meaning (EN)'`, `'Nghĩa tiếng Anh'` → `null`; `'Vietnamese Meaning'`, `'Nghĩa tiếng Việt'`, `'Meaning'`, `'Nghĩa'` → `meaningVi`); `'Định nghĩa (EN)'`, `'Định nghĩa EN'`, `'Định nghĩa tiếng Việt'`, `'Định nghĩa (VI)'`, `'Meaning - EN'`, `'Meaning / EN'`, `'Meaning (en/vi)'`, `'Nghĩa EN'`, `'Nghĩa (English)'` đều trả `null`. ReDoS probe trên 5 chuỗi lặp `5.000` lần hoàn tất trong **`0.15ms`**. `exportDeckToXlsxBytes` xuất đúng `CARD_FIELD_META` (8 cột) kèm `sanitizeSpreadsheetCell` và `ws['!cols']` 8 phần tử. *(Hai biên pre-existing `'Nghĩa Anh'` và `'Meaning in English'` ghi rõ tại `R1N-01`.)* |
| SQLite (`src/server/db.ts`, `repository.ts`) | **PASS** | Schema `cards` = **23 cột**; `LEGACY_DROPPED_CARD_COLUMNS` chứa `'definition_en'`; seed `INSERT` = **23 cột / 23 `?`**; `insertCardStmt` = **23 cột / 23 `?`**; `updateCardContentStmt` = **14 `?`** (gồm `WHERE id = ?`); đã bỏ `definitionEn` ở `mapCardRow`, `writeCardInsert`, `listCards` haystack, `createCard`, `createCardWithVariants`, `updateCard`, `commitImport`. |
| Supabase (`supabase-mappers.ts`, `supabase-repository.ts`, migration mới) | **PASS** | Xóa sạch `definitionEn`/`definition_en` khỏi mapper/payload/repository. Kiểm toán từng dòng `supabase/migrations/20261227020000_drop_definition_en.sql` (`572` dòng): chỉ có comment + `alter table public.cards drop column if exists definition_en` ở dòng `1, 2, 5, 7`, **0** `definition_en`/`definitionEn` trong thân cả **5 RPC** (`ensure_seeded_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`, `create_card_with_variants_tx`). Toàn bộ **6/6** lệnh `insert into public.cards` đều khớp **24 cột = 24 biểu thức**; `commit_import_tx` `UPDATE` không còn `definition_en`; `restore_backup_tx` giữ nguyên `auto_play_audio` & `speech_rate` từ `20261227000000_add_speech_and_bulk_rpc.sql`; `create_card_with_variants_tx` giữ nguyên `SECURITY INVOKER`, `set search_path = ''`, `(select auth.uid())`, `pg_catalog.*` (nâng cấp cả `pg_catalog.jsonb_array_elements` trên 4 RPC còn lại), `pg_advisory_xact_lock`, kiểm tra lồng `if` cho `tags` (`<= 20` / `<= 60`), sao chép nội dung anh em từ biến đã kiểm tra, và `revoke ... from public, anon; grant ... to authenticated;` cho cả 5 chữ ký hàm. `20261227010000_add_create_card_variants_rpc.sql` nguyên vẹn không bị sửa ngược. |
| Giao diện (`layout.tsx`, `globals.css`, `CardFormModal`, `StudySession`, `CardBrowser`, `ImportWizard`) | **PASS** | `layout.tsx` gỡ `katex.min.css` và bỏ `KaTeX` trong `metadata.description`; `globals.css` gỡ `.katex`/`.katex-display`. `CardFormModal.tsx` gỡ import `Textarea` và khối `Định nghĩa tiếng Anh` (không còn import thừa), giữ nguyên toàn bộ **11 `<Label>`/`<label>` đã duyệt** còn lại + Switch `autoCreateMissingTypes` (`Tự động tạo 2 loại thẻ còn lại chưa có`, tổng 12 phần tử label). `StudySession.tsx` gỡ `MathText` và cả 3 khối `definitionEn` — mặt trước `reverse`/`typed` (`space-y-3`) và mặt sau `standard` (`space-y-1.5 text-center`) gọn, cân đối, không để wrapper rỗng. `CardBrowser.tsx:396` và `ImportWizard.tsx:476` cập nhật đúng copy tiếng Việt. |
| Script & `public/*.xlsx` tái sinh | **PASS** | `scripts/generate-sample-xlsx.mjs`: `ws1['!cols']` = `8`, `ws2['!cols']` = `8`, xóa cột định nghĩa trên cả 2 sheet (15 + 10 = 25 mục). `scripts/generate-template-xlsx.mjs`: `guideRows` gồm **29 dòng `r0..r28`**, `guideSheet['!merges']` khớp chính xác từng dòng (`r = 0,1,3,11,22` full-width `c0..c3`; `r = 4..9` và `r = 23..28` `c2..c3`), `templateSheet['!autofilter'] = { ref: 'A1:H1' }` (SheetJS lưu vùng dữ liệu `A1:H4` cho header + 3 dòng ví dụ). Quét cả 2 file `.xlsx` bằng SheetJS và XML ZIP thô (**9 XML entries/file**): **0** thẻ `<f ...>`, **0** `definition`, **0** `katex`, **0** `$`, tất cả các dòng dữ liệu đúng **8 cột**. |
| `AGENTS.md` | **PASS** | Chỉ cập nhật câu chữ mô tả nghiệp vụ (gồm `§7` dòng `155` bỏ `` `math.ts`, `` khỏi danh sách `src/core/`). Đối chiếu byte-for-byte với `HEAD`: `§8`, `§9`, `<!-- BEGIN:nextjs-agent-rules -->`, và `<!-- BEGIN:nextjs-agent-upgrade -->` đều khớp **100%**. |
| Bộ kiểm thử `tests/` | **PASS** | Đã rà soát diff của toàn bộ 9 tệp test chỉnh sửa (`excel`, `fixes-regression`, `validation`, `repository`, `edge-cases`, `api-integration`, `supabase-helpers`, `srs`, `stats`) và `card-variants.test.ts` — bám sát ma trận §6 của `docs/PLAN.md` (gồm `XLS-02`, `XLS-06`, `XLS-07`, `XLS-09`, `XLS-10`, `R1-06 + R1-13`, `REP-04`, `REP-12`, migration SQLite legacy drop `definition_en`, `VAL-02` + `API-I09` khôi phục backup JSON v1 có `"definitionEn"`, và `SUP-02` 24 cột). |

### 2. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Suggestion trong phạm vi (0)
*Không phát hiện lỗi P3 cần hành động trong phạm vi task. Delta bám sát kế hoạch `docs/PLAN.md` dòng `2078–2259`, không phát sinh hồi quy, và toàn bộ 3 lệnh kiểm chứng (`typecheck`, `test`, `build`) đều exit code `0`.*

*(Nhắc lại thứ tự triển khai Supabase Zero-Downtime: nếu `20261227010000_add_create_card_variants_rpc.sql` chưa áp trên production thì áp TRƯỚC → push & deploy mã ứng dụng mới chờ trạng thái `READY` → sau đó mới áp `20261227020000_drop_definition_en.sql`.)*

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Mức độ / Loại | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|---------------|-------------------------|------------------|
| `R1N-01` (`src/core/excel.ts:477-478`: `'Nghĩa Anh'` và `'Meaning in English'` vẫn khớp regex `meaningVi`) | P3 / Hoãn (pre-existing, không hồi quy) | Cả hai biến thể tiêu đề hiếm gặp này trước đây cũng không khớp rule `definitionEn` (`HEAD` chỉ bắt `dinh nghia ... anh` và `english meaning` / `meaning (en|eng|english)`), không thuộc danh sách tiêu đề kiểm chứng trong kế hoạch; có thể siết thêm ở đợt tinh chỉnh parser Excel sau nếu gặp file thực tế. | Không thuộc phạm vi hồi quy; `docs/PLAN.md` §2B.4 |
| `R1N-02` (`next.config.ts`: CSP `font-src 'self' https://fonts.gstatic.com data:`) | Chủ đích giữ nguyên | Không ảnh hưởng bảo mật, không mở rộng bề mặt mới, giữ diff tối giản. | `docs/PLAN.md` §5 |
| `R1N-03` (`src/components/ui/textarea.tsx`) | Chủ đích giữ nguyên | Vẫn đang được dùng tại `src/components/DeckDashboard.tsx:510,553` cho mô tả bộ thẻ. | `docs/PLAN.md` §5 |
| `R1N-04` (11 `<Label>`/`<label>` còn lại trong `CardFormModal.tsx`, Switch `autoCreateMissingTypes`, `StudyMode`, `sanitizeSpreadsheetCell`) | Chủ đích giữ nguyên | Các nhãn giao diện và luồng nghiệp vụ đã được người dùng duyệt từ các đợt trước. | `docs/PLAN.md` §5 |
| `R1N-05` (`supabase/migrations/20261227010000_add_create_card_variants_rpc.sql` và lịch sử cũ trong `docs/PLAN.md`) | Chủ đích giữ nguyên | Giữ lịch sử replay migration sạch (tạo migration nối tiếp `20261227020000_drop_definition_en.sql`) và bảo toàn hồ sơ kế hoạch cũ. | `docs/PLAN.md` §3B, §5 |
| `R1N-06` (Các block `BEGIN:nextjs-agent-rules` / `BEGIN:nextjs-agent-upgrade` và quy trình cổng §7–§9 trong `AGENTS.md`) | Chủ đích giữ nguyên | Quy tắc khung Next.js và quy trình kiểm soát chất lượng bắt buộc của dự án (chỉ cập nhật bỏ `` `math.ts`, `` ở dòng `155`). | `docs/PLAN.md` §2E, §5 |
| `R1N-07` (`.gitignore`, `.agents/`, `.gitattributes` và phần code đã duyệt của tính năng `Tự động tạo 2 loại thẻ còn lại chưa có`) | Ngoài phạm vi | Đã tồn tại trong working tree trước đợt xóa `definitionEn`/KaTeX; không đánh giá lại trong vòng này. | Phạm vi task từ caller |
| `R1N-08` (Kiểm chứng trực quan trên trình duyệt thực `375px`/`1440px` Sáng/Tối sau khi bỏ `definitionEn`, và thực thi trực tiếp `20261227020000_drop_definition_en.sql` trên instance Postgres sống) | Hoãn (giới hạn môi trường CLI) | Môi trường CLI của `reviewer-1` không chạy headless browser hay Postgres sống; JSX layout, 5 RPC SQL, 6 block INSERT 24 cột, `revoke`/`grant` và file `.xlsx` đã được kiểm chứng tĩnh/programmatic đầy đủ. | `AGENTS.md` §1 & giới hạn môi trường CLI |



---

## Đợt Review Bổ Sung — 2026-12-27 (Cải tiến `CardFormModal`: nhãn `Từ loại`, multi-select checkbox & đảo cặp `Tiếng Anh` / `Tiếng Việt`)

- **Ngày thực hiện**: 2026-12-27 (kiểm tra `git diff`, file mới `src/core/pos.ts`, `tests/pos.test.ts`, các dòng sửa trong `src/core/types.ts`, `src/core/validation.ts`, `src/components/CardFormModal.tsx`, đối chiếu `src/components/ui/label.tsx`, `src/components/ui/dialog.tsx`, `src/components/ImportWizard.tsx`, `src/core/excel.ts`, `src/core/card-variants.ts`, `src/app/globals.css`, `docs/PLAN.md` dòng `2261–2455`, và `AGENTS.md`)
- **Phạm vi**: Delta cải tiến `CardFormModal` & chuẩn hóa nhãn `Từ loại` (`src/core/pos.ts`, `tests/pos.test.ts`, `src/core/types.ts`, `src/core/validation.ts`, `src/components/CardFormModal.tsx`). *(Các file ngoài phạm vi như `.gitignore`, `.agents/`, `.gitattributes`, `src/core/excel.ts`, `src/server/*`, `scripts/*`, `public/*.xlsx`, `supabase/*` không được mở lại.)*
- **ID prefix mới**: `R1O-*` *(tiếp nối `R1K-*`, `R1L-*`, `R1M-*`, `R1N-*`)*
- **Phán quyết (Verdict)**: **`REQUEST_CHANGES`** *(3 phát hiện `P3` nhỏ, nằm gọn trong phạm vi task — cần sửa & kiểm chứng lại trước khi chuyển `reviewer-2` theo `AGENTS.md` §7)*
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 3** (Tổng: 3 mục cần hành động)
- **Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi**: 8 mục (`R1O-04`..`R1O-11`) — ghi rõ ở mục 3.

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **16/16 test files, 139/139 tests passed** (`1.34s`), gồm `tests/pos.test.ts` (**8/8** tests). |
| `npm run build` / artifact CSS | *Không chạy lại `next build` bởi `reviewer-1`* | Đã kiểm tra trực tiếp artifact build sẵn `.next/static/chunks/2tia_433b653l.css` (timestamp `23:49:20`, sau `CardFormModal.tsx` `23:49:07`): xác nhận Tailwind v4 xuất đầy đủ `:is(:where(.peer):focus-visible~.peer-focus-visible\:outline-2)`, `outline-offset-2`, `outline-ring` (`var(--focus-ring)`) và `--tw-outline-style: solid`. |
| Độ thuần `src/core/pos.ts` & phụ thuộc vòng | **PASS** | Chỉ import `MAX_CELL_LENGTH` từ `./types` (`src/core/types.ts` không import module nào); 0 import React, DOM, `next/*`, `node:sqlite`. Dùng `Map`/`Set`, tách chuỗi tuyến tính `/[,;|]/` (O(n), không ReDoS). |
| Trường hợp biên `src/core/pos.ts` | **PASS** | Đã rà từng dòng `POS_ALIAS_TO_CODE` (`:17-34`), `normalizePosKey` (`:36-38`), `clampToMaxCellLength` (`:40-42`), `splitPosTokens` (`:48-58`), `resolvePosCode` (`:64-66`), `parsePosSelection` (`:71-80`), `togglePosToken` (`:86-108`). Khớp exact NFC + trim + gộp whitespace + `toLowerCase()` (locale-independent); `'adv.'` → `'adv.'` (không nhầm `'v.'`); `'phenomenon'`, `'n. phr.'`, `'v.t.'`, `'n./v.'`, `'__proto__'`, `'constructor'`, `'prototype'`, `'toString'` → `null`; dấu `,`/`;`/`|` (giữ nguyên `/`); khử alias trùng khi bỏ chọn; idempotent khi no-op; giữ thứ tự token; chặn `MAX_CELL_LENGTH` (`2000`) trên mọi nhánh. |
| Bất biến dữ liệu `CardFormModal.tsx` (`term` = Anh, `meaningVi` = Việt) | **PASS** | `englishField` (`:202-224`, `key="card-term"`) luôn gắn `term`/`#card-term`; `vietnameseField` (`:240-261`, `key="card-meaning-vi"`) luôn gắn `meaningVi`/`#card-meaning-vi`; `ipaField` (`:226-238`, `key="card-ipa"`) luôn đi cạnh `englishField`. Render mảng có key ổn định (`:367-369`): `reverse` → `[vietnameseField, englishField, ipaField]`, `basic`/`typed` → `[englishField, ipaField, vietnameseField]`. Cả tạo mới lẫn sửa thẻ `reverse` có sẵn (`:103-115`) giữ đúng ngôn ngữ. |
| Thứ tự kiểm tra, `*`, `aria-invalid`, `aria-describedby` | **PASS** | `*` chỉ ở Slot 1 (`Tiếng Anh *` cho `basic`/`typed`, `Tiếng Việt *` cho `reverse`); cả 2 ô giữ `aria-required="true"` và `<DialogDescription className="sr-only">` (`:265`). `handleSubmit` (`:145-167`) kiểm tra `deckId` → Slot 1 → Slot 2 với thông báo `'Vui lòng nhập tiếng Anh.'` / `'Vui lòng nhập tiếng Việt.'`. `errorField` gắn trực tiếp vào `'term'` hoặc `'meaningVi'` nên đổi `cardType` sau lỗi vẫn bám đúng ô trống. |
| `<legend>` vs `<Label>`, `#card-pos` & `#card-pos-hint` | **PASS** *(kèm ghi chú `R1O-02`)* | `<legend className="mb-2 text-xs font-medium leading-none text-ink">Từ loại</legend>` (`:372`) khớp hoàn toàn typography của `src/components/ui/label.tsx:14` (`text-xs font-medium leading-none text-ink`). `#card-pos` (`:424-431`) liên kết đúng `aria-describedby="card-pos-hint"` với `<p id="card-pos-hint">` (`:432-434`), nội dung rõ ràng dễ hiểu. |
| `<fieldset>`, checkbox DOM, `e.target.checked` | **PASS** *(kèm ghi chú `R1O-01`)* | `POS_INPUT_IDS` (`:32-37`) đủ 4 mã, ID sạch không dấu chấm. `<input type="checkbox" className="peer sr-only">` (`:390-398`) chụp `const nextChecked = e.target.checked;` trước `setPos((prev) => ...)`, an toàn với batched updater React 19. Ô vuông kế cận (`aria-hidden="true"`, `:402`) nhận focus ring `peer-focus-visible`. |
| `autoCreateMissingTypes` khi `cardType === 'reverse'` | **PASS** | `getSiblingCardTypes('reverse')` (`src/core/card-variants.ts:12-14`) trả `['basic', 'typed']` → subtitle (`:349-352`) hiển thị chính xác `'Tự tạo thêm Thẻ bình thường và Nhập chính xác từ nếu thuật ngữ chưa có trong bộ thẻ.'`; dữ liệu `term`/`meaningVi` không bị tráo nên tạo thẻ anh em chính xác. |
| Tương thích `types.ts`, `validation.ts`, `ImportWizard`, `excel.ts`, `tests/` | **PASS** | `CARD_FIELD_META` (`src/core/types.ts:347`) đổi `labelVi: 'Từ loại'`, giữ nguyên `key: 'pos'` và `exportHeader: 'Từ loại'`. `src/core/validation.ts:289,380` đổi `'Từ loại'`. `ImportWizard.tsx:519` đọc `field.labelVi` (`'Từ loại'`), `excel.ts:813,817` đọc `field.exportHeader`/`field.key`, `validation.ts:63` đọc `field.key`. Không còn chuỗi `'Từ loại / Phân loại'` nào trong `src/`, `tests/`, `scripts/`. |
| Độ tương phản WCAG | **PASS** | Tính lại toàn bộ cặp màu trong `src/app/globals.css`: `border-muted` vs `surface` (`6.89:1` L / `6.42:1` D), `border-muted` vs `subtle/50` (`6.33:1` L), `text-ink` vs `surface` (`16.91:1` L / `15.02:1` D), `text-accent` vs `accent-soft` (`10.04:1` L / `6.24:1` D), `accent-contrast` vs `accent` (`11.50:1` L / `8.21:1` D), `text-muted` vs `accent-soft` (`6.01:1` L / `5.49:1` D) — đều đạt AA / 1.4.11. |
| TypeScript strictness, ranh giới RSC/Client, mẫu cấm | **PASS** | `CardFormModal.tsx` có `'use client'` đúng ranh giới; 0 `any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `window.confirm` trong các file tạo/sửa. |
| Đối chiếu `docs/PLAN.md` (`2261–2455`) | **PASS** | Khớp đầy đủ kế hoạch (điểm cộng: `ipaField` cũng có `key="card-ipa"` ổn định nên không phát sinh React key warning). Điểm lệch nhỏ về phép tính độ rộng `640px` ghi tại `R1O-01`. |

### 2. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Suggestion trong phạm vi (3)

##### `R1O-01` — Mã ngắn `adj.`/`adv.` hiện ở `sm:` (`640px`) trước khi `DialogContent` đạt `max-w-2xl` (`704px+`), có nguy cơ cắt chữ `truncate`
- **Vị trí**: `src/components/CardFormModal.tsx:383,412-415` (so với `src/components/ui/dialog.tsx:36` và `docs/PLAN.md:2378-2380`).
- **Mô tả**: `docs/PLAN.md` chỉ tính độ rộng khả dụng tại `375px` và `max-w-2xl` (`672px`), bỏ sót khoảng `640px–~680px`. Ở viewport `640px`:
  - `DialogContent` có `w-[calc(100vw-2rem)]` = `608px` → trừ `p-6` (`48px`) + viền (`2px`) = `558px`.
  - Lưới `sm:grid-cols-4 gap-2` (3 gap × `8px` = `24px`) → **`133.5px`/chip**.
  - Trừ `sm:px-2.5` (`20px`) + viền (`2px`) + ô vuông (`16px`) + `gap-1.5` (`6px`) + `gap-1.5` (`6px`) + mã `adj.`/`adv.` (`4 × ~6.6px ≈ 26.4px`) → chỉ còn **`~57.1px`** cho `opt.labelVi` (`Be Vietnam Pro` `14px`, `font-medium` khi checked: `'Trạng từ'` / `'Động từ'` ước tính `~55–62px`), dễ bị cắt ellipsis (`"Trạn…"`, `"Độn…"`).
  - Ở `md:` (`768px+`), `DialogContent` chắc chắn đạt đầy đủ `max-w-2xl` (`672px` → `622px` ruột → **`~73.1px`** cho `opt.labelVi`).
- **Cách khắc phục đề xuất**: Đổi `sm:inline` thành `md:inline` tại `src/components/CardFormModal.tsx:413`:
  ```tsx
  <span className="ml-auto hidden shrink-0 font-mono text-[11px] font-normal text-muted md:inline">
    {opt.code}
  </span>
  ```

##### `R1O-02` — Nhãn `sr-only` của `#card-pos` chưa phản ánh đây là ô chứa toàn bộ giá trị từ loại
- **Vị trí**: `src/components/CardFormModal.tsx:421-423`.
- **Mô tả**: `<Label htmlFor="card-pos" className="sr-only">Từ loại khác (tùy chọn)</Label>` ngụ ý ô nhập chỉ dành cho từ loại *khác*, trong khi thực tế `#card-pos` đồng bộ 2 chiều và chứa **cả** mã đã tick (`v., n., adj., adv.`) lẫn nhãn tự nhập (`abbr., law`). Trình đọc màn hình khi focus vào ô có thể đọc `"Từ loại khác (tùy chọn), edit text, v."` gây hơi khó hiểu.
- **Cách khắc phục đề xuất**: Đổi nhãn `sr-only` thành mô tả chính xác hơn (giữ nguyên `placeholder` và `#card-pos-hint`):
  ```tsx
  <Label htmlFor="card-pos" className="sr-only">
    Từ loại đầy đủ hoặc nhập thêm (tùy chọn)
  </Label>
  ```

##### `R1O-03` — Bổ sung vài assertion biên nhỏ trong `tests/pos.test.ts`
- **Vị trí**: `tests/pos.test.ts:62-112`.
- **Mô tả**: `src/core/pos.ts` không có lỗi logic, nhưng 3 biên nhỏ chưa được kiểm tra trực tiếp:
  1. `MAX_CELL_LENGTH - 3` khi `checked = true` (off-by-one `+1` vượt giới hạn khi nối `', v.'`).
  2. Ký tự điều khiển whitespace (`\t`, `\n`, `\u00A0` NBSP) trong `splitPosTokens` / `resolvePosCode`.
  3. Tính ổn định thứ tự khi **thêm** mã mới vào chuỗi đã trộn token tùy chỉnh và mã chuẩn (`togglePosToken('n., abbr., v.', 'adj.', true)` → `'n., abbr., v., adj.'`).
- **Cách khắc phục đề xuất**: Thêm 3–4 dòng assertion gọn trong `POS-04`, `POS-05` và `POS-07` của `tests/pos.test.ts`.

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Lý do không sửa / hoãn | Nguồn quyết định |
|-------|------------------------|------------------|
| `R1O-04` (Slot 2 không có dấu `*` thị giác — `Tiếng Việt` khi `basic`/`typed`, `Tiếng Anh` khi `reverse` — nhưng giữ `aria-required="true"` và validation bắt buộc) | Chủ đích UX để làm nổi bật ô mặt trước theo đúng `cardType` (vẫn bảo đảm accessibility qua `aria-required` và `<DialogDescription className="sr-only">`). | Yêu cầu trực tiếp người dùng; `docs/PLAN.md` §3.2.A (`AGENTS.md` §7) |
| `R1O-05` (`src/core/types.ts:345` giữ `'Thuật ngữ / Cụm từ *'`; `src/core/validation.ts:281,355–374` giữ `'Vui lòng nhập thuật ngữ / cụm từ.'` / `'Từ vựng không được để trống.'`; `src/components/ImportWizard.tsx:500` giữ `'Từ vựng / Cụm từ'`) | Chuỗi ánh xạ cột Excel và thông báo API/server dùng chung, không gắn `cardType`. | `docs/PLAN.md` §4 |
| `R1O-06` (`CardFormModal.tsx:446,457,468` còn `maxLength={2000}` cứng ở 3 ô chưa chạm; `:39-41` lặp `CARD_TYPE_LABEL_MAP` như `R1M-04`; `:303` giữ `text-sm` của `Loại thẻ *` trong khi `<legend>` khớp `<Label>` `text-xs`) | Code có sẵn ngoài phạm vi diff; giữ diff tối giản (YAGNI). | `R1M-04` & phạm vi task |
| `R1O-07` (`togglePosToken` trả `clamped` không hiện cảnh báo inline khi `#card-pos` đã đầy gần `MAX_CELL_LENGTH = 2000` ký tự) | Biên không xảy ra trong nhập liệu thực tế (không có từ loại dài ~2.000 ký tự); tránh cắt nát token an toàn hơn. | `docs/PLAN.md` §2.2 |
| `R1O-08` (`CardFormModal.tsx:180` gửi `pos: pos.trim()`, không tự cắt dấu phẩy cuối như `'n.,'`) | Giữ nhất quán hành vi nhập tự do hiện hữu với `validation.ts:289` (`cleanText`); `parsePosSelection` bỏ qua token rỗng an toàn khi sửa lại thẻ. | `docs/PLAN.md` §3.2.B |
| `R1O-09` (`CardFormModal.tsx:413-415` không gắn `aria-hidden="true"` cho `{opt.code}`) | Trên `>= 768px`, trình đọc màn hình đọc `"Động từ v."` vẫn tự nhiên và hữu ích cho người học song ngữ. | `docs/PLAN.md` §3.2.C / minimal diff |
| `R1O-10` (Kiểm thử UI trình duyệt thực `MAN-POS-01`, `MAN-POS-02` ở `375px`/`640px`/`1440px`, Sáng/Tối, bộ gõ IME tiếng Việt, bàn phím `Tab`/`Space`, screen reader) | Hoãn do môi trường CLI không có headless browser và dự án chủ đích không cài jsdom/Testing Library. | `AGENTS.md` §1 & `docs/PLAN.md` §5 |
| `R1O-11` (Các tệp ngoài phạm vi trong working tree: `.gitignore`, `.agents/`, `.gitattributes`, `src/core/excel.ts`, `src/server/*`, `scripts/*`, `public/*.xlsx`, `supabase/*`) | Tồn tại sẵn hoặc được loại khỏi phạm vi task. | `docs/PLAN.md` §1, §4 & phạm vi từ caller |



---

## Đợt Review Bổ Sung — 2026-12-28 (Bố cục 2 hàng & Popover `Từ loại` nổi bên phải trong `CardFormModal`)

- **Ngày thực hiện**: 2026-12-28 (kiểm tra qua `graphify`, `git diff`, đọc toàn bộ `src/components/ui/dialog.tsx` và `src/components/CardFormModal.tsx`, `src/components/ui/select.tsx`, `src/components/ui/input.tsx`, `src/components/ui/label.tsx`, `src/app/globals.css`, `DeckDashboard.tsx:480-560`, `SettingsModal.tsx:155-190`, `ToastHost.tsx:16`, CSS build `.next/static/chunks/0a0vcore15wk1.css`, và đối chiếu `docs/PLAN.md` dòng `2457–2643`)
- **Phạm vi**: Delta 2026-12-28 trên đúng 2 file mã nguồn: `src/components/ui/dialog.tsx` và `src/components/CardFormModal.tsx`. *(Không mở lại `src/core/pos.ts`, `tests/pos.test.ts`, `src/server/*`, `scripts/*`, `public/*.xlsx`, `supabase/*`.)*
- **ID prefix mới**: `R1P-*` *(tiếp nối `R1O-*`)*
- **Phán quyết (Verdict)**: **`REQUEST_CHANGES`** *(4 phát hiện `P3` nhỏ nằm gọn trong `src/components/CardFormModal.tsx` — cần sửa & kiểm chứng `typecheck`/`test`/`build` exit code `0` trước khi chuyển `reviewer-2` theo `AGENTS.md` §7)*
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 0** · **P3: 4** (Tổng: 4 mục cần hành động)
- **Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi**: 7 mục (`R1P-05`..`R1P-11`) — ghi rõ ở mục 3.

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **16/16 test files, 139/139 tests passed** (`1.08s`), gồm `tests/pos.test.ts` (**8/8** tests). |
| Artifact CSS build (`.next/static/chunks/0a0vcore15wk1.css`) & `tailwind-merge` | **PASS** *(không chạy lại `next build`)* | Timestamp CSS `00:09:40` (mới hơn `CardFormModal.tsx` và `dialog.tsx` `00:09:22`). Đã kiểm chứng trực tiếp trong bundle có đầy đủ `.z-\[60\]{z-index:60}`, `.rounded-\[calc\(1rem-1px\)\]{border-radius:calc(1rem - 1px)}`, `.max-h-\[calc\(90vh-2px\)\]{max-height:calc(90vh - 2px)}`, `.motion-reduce\:transition-none{transition-property:none}`, `overflow-visible`, `rotate-180`, `pr-9`, `w-56`, `sm:w-56`, `z-10`, `z-20`, `p-0`. Kiểm chứng `twMerge()` bằng Node xác nhận không nuốt class trên cả `DialogContent` (`unclipped`), `posPopover` (`side`/`below`) và `Input` (`pr-9`). |
| Tương thích ngược `DialogContent` (`src/components/ui/dialog.tsx`) | **PASS** | `graphify importers` xác nhận chỉ 3 caller: `CardFormModal.tsx`, `DeckDashboard.tsx`, `SettingsModal.tsx`. Hai prop `unclipped` và `scrollContainerRef` được destructure sạch (không rò DOM). Nhánh `!unclipped` (`:65-80`) giữ nguyên 100% DOM và class cho `DeckDashboard` và `SettingsModal`. Nhánh `unclipped={true}` (`:42-63`) giữ cấu trúc 2 lớp cố định (không remount `<form>` khi bật/tắt `posOpen`), `max-h-[calc(90vh-2px)]` và `rounded-[calc(1rem-1px)]` khớp chính xác `border` `1px` + `rounded-2xl` (`16px`), `DialogPrimitive.Close` nằm trong div cuộn với `z-10` (không đè thanh cuộn Windows và không va `DialogHeader` `pr-8`). |
| CSS containing block & stacking context (`position: fixed` thoát `overflow-y-auto`) | **PASS** | Đã kiểm chứng CSS build: `-translate-x-1/2 -translate-y-1/2` trên `DialogPrimitive.Content` xuất thuộc tính riêng `translate: var(--tw-translate-x) var(--tw-translate-y)`. Theo CSS Transforms Module Level 2, `translate` tạo **containing block** cho con `position: fixed`. Toàn bộ tổ tiên trung gian giữa `DialogPrimitive.Content` và `#card-pos-popover` (`scrollContainerRef`, `form`, `grid`, `posFieldRef`, `posTriggerWrapRef`) **không** đặt `transform`, `translate`, `scale`, `rotate`, `filter`, `backdrop-filter`, `perspective`, `contain` hay `will-change`. Do đó popover ở chế độ `side` thoát hoàn toàn `overflow-y-auto`, vẫn nằm trong Radix `FocusScope`/`DismissableLayer`/ngoài `aria-hidden` và phía trên `DialogOverlay` (cùng `z-50` sau `DialogOverlay` trong DOM). `ToastHost` (`z-[60]` trên `document.body`) vẫn nổi trên dialog. |
| Toán học định vị `side` / `below` & dọn dẹp listener (`CardFormModal.tsx:116-247`) | **PASS** *(kèm ghi chú `R1P-04`)* | Kiểm chứng số học ở `1440×900` (`dialogRect.left=384, right=1056, width=672, clientLeft=1`): padding-edge trái = `385`, `left = 672 - 1 + 12 = 683` → popover bắt đầu tại `1068 = 1056 + 12`, kết thúc tại `1292 ≤ 1428`. `rawTop`/`minTop`/`maxTop` kẹp đúng trong `[12, viewportHeight - 12]`; khi `panelHeight` lớn hơn viewport, `Math.max(minTop, Math.min(rawTop, Math.max(minTop, maxTop)))` ghim an toàn tại `minTop`. `openPosPopover()` tính đồng bộ trước paint; `useEffect` (`[open, posOpen]`) đo lại `offsetHeight` thật ngay sau commit. `isSamePlacement` tránh re-render thừa. `below` mode dùng `w-full` (`293px` ở `375px`) và `sm:w-56` (`224px ≤ 271px` cột phải ở `640px`), 0 tràn ngang. Toàn bộ 4 listener (`resize`, `scroll`, `pointerdown`, `focusin`) được gỡ đúng tham chiếu khi cleanup (0 leak). |
| Tương tác bàn phím, click, focus & `Select` | **PASS** *(kèm ghi chú `R1P-01`, `R1P-02`, `R1P-03`)* | Click chevron khi `posOpen` `true`/`false` không bị race `pointerdown`/`focusin` vì nút nằm trong `posFieldRef`. Click `<label>` checkbox hoặc vùng trống trong popover không đóng nhầm. Click lại `#card-pos` sau `Esc` mở lại bình thường (`onClick` xóa `skipNextFocusOpenRef`). Click/Tab sang `#card-deck` (`SelectTrigger`) đóng popover qua `pointerdown`/`focusin` trước khi `SelectContent` portal mở ra (không bao giờ mở đồng thời cả 2). `Tab`/`Shift+Tab` rời `posFieldRef` đóng popover tự nhiên. |
| Bố cục 2 hàng, bất biến dữ liệu, `autoCreateMissingTypes`, validation & A11y | **PASS** | `vietnameseField` đã bỏ `sm:col-span-2` (`:354`). Render đúng thứ tự `[englishField, vietnameseField, ipaField, posField]` / `[vietnameseField, englishField, ipaField, posField]` (`:624-626`) với `key` ổn định (`card-term`, `card-meaning-vi`, `card-ipa`, `card-pos`). Cả 4 ô đều dùng `space-y-1.5` + `<Label>` + `<Input h-9>` nên Hàng 1 & Hàng 2 thẳng hàng pixel-với-pixel. `term` luôn là Anh, `meaningVi` luôn là Việt; `autoCreateMissingTypes` dùng `getSiblingCardTypes(cardType)` nguyên vẹn; thứ tự validate (`deck` → Slot 1 → Slot 2), `errorField`, `aria-invalid`, `aria-describedby` đều khớp. `<label>` checkbox có `relative` (`:453`) giữ `peer sr-only` (`:462`) trong row, bắt `nextChecked = e.target.checked` trước functional updater (`:465-466`). |
| TypeScript strictness, SSR safety & mẫu cấm | **PASS** | Không có `any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `window.confirm`, `useLayoutEffect`. `window` và `document` chỉ truy cập trong event handler và `useEffect` (an toàn Next.js 16 SSR/React 19). |
| Đối chiếu `docs/PLAN.md` (`2457–2643`) | **PASS** | Bám sát toàn bộ thiết kế §1–§6; `git diff --stat` xác nhận chỉ sửa `src/components/ui/dialog.tsx`, `src/components/CardFormModal.tsx` và `docs/PLAN.md`. |

### 2. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (0)
*Không phát hiện lỗi P2.*

#### P3 — Suggestion trong phạm vi (4)

##### `R1P-01` — `skipNextFocusOpenRef.current` có thể kẹt `true` nếu `.focus()` không phát `focusin` đồng bộ
- **Vị trí**: `src/components/CardFormModal.tsx:514-517`.
- **Mô tả**: Khi nhấn `Escape` trong popover lúc cửa sổ trình duyệt mất focus (ví dụ focus ở DevTools, synthetic `keydown` Escape, hoặc `posInputRef.current` null), `posInputRef.current?.focus()` không bắn sự kiện `focusin` đồng bộ nên `skipNextFocusOpenRef.current` vẫn kẹt `true`. Lần tiếp theo người dùng nhấn `Tab` vào `#card-pos`, `onFocus` sẽ nuốt cờ này và không mở popover.
- **Cách khắc phục đề xuất**: Xóa cờ ngay sau lệnh `.focus()` (trong React 19 khi focus thực sự chuyển, `focusin` chạy đồng bộ trước khi `.focus()` return nên `onFocus` vẫn đọc được `true`):
  ```tsx
  if (returnFocus) {
    skipNextFocusOpenRef.current = true;
    posInputRef.current?.focus();
    skipNextFocusOpenRef.current = false;
  }
  ```

##### `R1P-02` — Nhấn `Enter` trong `#card-pos` khi thiếu `term`/`meaningVi`/`deckId` để popover mở và lệch vị trí khi hiện `#card-form-error`
- **Vị trí**: `src/components/CardFormModal.tsx:249-283`.
- **Mô tả**: `handleSubmit` chỉ gọi `setPosOpen(false); skipNextFocusOpenRef.current = false;` sau toàn bộ nhánh validate (`:282-283`). Nếu người dùng nhấn `Enter` trong `#card-pos` khi còn thiếu `term`, `meaningVi` hoặc `deckId`, hàm return sớm ở `:253-280`: `#card-form-error` làm tăng chiều cao `dialogEl` và đẩy dialog (`-translate-y-1/2`) lên trên mà không chạy lại `syncPlacement` — khiến popover ở chế độ `side` đang kẹp `minTop` bị đẩy lệch quá lề trên viewport (trên màn thấp) và phân tán chú ý khỏi thông báo lỗi.
- **Cách khắc phục đề xuất**: Chuyển `setPosOpen(false); skipNextFocusOpenRef.current = false;` lên ngay sau `e.preventDefault();` (`:250`), trước các nhánh kiểm tra validate.

##### `R1P-03` — `aria-controls="card-pos-popover"` luôn gắn trên nút chevron kể cả khi popover chưa mount
- **Vị trí**: `src/components/CardFormModal.tsx:405`.
- **Mô tả**: Khi `posOpen === false`, `#card-pos-popover` không tồn tại trong DOM nên `aria-controls="card-pos-popover"` trỏ tới ID treo (khác với `aria-describedby={posOpen ? 'card-pos-hint' : undefined}` đã được rào gọn ở `:399`).
- **Cách khắc phục đề xuất**: Đổi dòng `:405` thành:
  ```tsx
  aria-controls={posOpen ? 'card-pos-popover' : undefined}
  ```

##### `R1P-04` — Độ chính xác biên viewport khi có thanh cuộn cổ điển và biên `0px` khi cuộn ẩn `#card-pos`
- **Vị trí**: `src/components/CardFormModal.tsx:123,133,203`.
- **Mô tả**:
  1. `window.innerWidth` (`:123`) và `window.innerHeight` (`:133`) bao gồm kích thước thanh cuộn cổ điển (nếu xuất hiện trên `html`/`window`, ví dụ khi zoom), trong khi `fixed left-1/2` căn giữa theo `document.documentElement.clientWidth`/`clientHeight` — có thể làm hụt lề phải `12px`.
  2. Điều kiện `anchorRect.bottom < scrollRect.top || anchorRect.top > scrollRect.bottom` (`:203`) giữ popover mở thêm `1px` khi `#card-pos` đã khuất `0px`.
- **Cách khắc phục đề xuất**:
  ```ts
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
  // dùng viewportWidth ở dòng 123, viewportHeight ở dòng 133
  if (anchorRect.bottom <= scrollRect.top || anchorRect.top >= scrollRect.bottom) {
  ```

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Lý do không sửa / hoãn | Nguồn quyết định |
|-------|------------------------|------------------|
| `R1P-05` (`POS_PANEL_FALLBACK_HEIGHT = 248` ở `CardFormModal.tsx:42` thấp hơn ước tính thực ~`260–279px` trên frame đầu) | Chỉ ảnh hưởng 1 frame đầu gần sát mép dưới viewport (`~12–31px`) và được `useEffect` (`syncPlacement(false)`) đo lại `offsetHeight` thật ngay sau commit. | `docs/PLAN.md` §4.1 (minimal diff) |
| `R1P-06` (`src/components/ui/dialog.tsx:33,42-81` — `scrollContainerRef` bị bỏ qua khi `!unclipped`; nếu caller vừa bật `unclipped` vừa truyền `p-*` sẽ tạo padding ở cả 2 lớp) | Đã ghi rõ trong JSDoc (`when unclipped is true`); hiện chỉ `CardFormModal` bật `unclipped` (chỉ truyền `className="max-w-2xl"`) và nhánh `!unclipped` giữ nguyên 100% để bảo vệ `DeckDashboard`/`SettingsModal`. | `docs/PLAN.md` §3 & tương thích ngược |
| `R1P-07` (Kéo thanh cuộn cổ điển của `scrollContainerRef` trong chế độ `below` trên viewport `< 1168px` thấp phát `pointerdown` ngoài `posFieldRef` và đóng popover) | Cuộn bằng con lăn chuột, trackpad và thao tác chạm trong vùng popover không đóng panel; phân biệt tọa độ thanh cuộn phát sinh logic hình học giòn cho tình huống hiếm. | YAGNI / `docs/PLAN.md` §4.2 |
| `R1P-08` (`DialogPrimitive.Close` cuộn theo nội dung trong `scrollContainerRef` khi `unclipped={true}`) | Đồng nhất hành vi với nhánh `!unclipped` hiện có (`absolute right-4 top-4` trong vùng cuộn), đồng thời giữ nút `X` nằm bên trái thanh cuộn cổ điển trên Windows. | `docs/PLAN.md` §3 |
| `R1P-09` (Slot 2 không có dấu `*` thị giác dù giữ `aria-required="true"`; `R1O-03` assertion biên phụ trong `tests/pos.test.ts`; các ghi chú cũ `R1O-05..09` ngoài diff) | Ẩn `*` ở Slot 2 là chủ đích UX theo yêu cầu người dùng; `tests/pos.test.ts` và các file ngoài phạm vi không thuộc đợt sửa 2026-12-28. | Yêu cầu trực tiếp người dùng & `docs/PLAN.md` §1 (`:2468`) / `AGENTS.md` §7 |
| `R1P-10` (Chưa chạy lại `npm run build` và chưa kiểm thử trình duyệt thực `CFM-POS-01..06` ở `375px`–`1440px`, Sáng/Tối, IME, screen reader) | `reviewer-1` đã kiểm tra trực tiếp bundle CSS build sẵn `.next/static/chunks/0a0vcore15wk1.css` (`00:09:40`), nhưng môi trường CLI của `reviewer-1` không chạy headless browser hay ghi đè `.next`; `coder` bắt buộc chạy lại `npm run build` sau khi sửa trước khi sang `reviewer-2`. | `AGENTS.md` §1, §7 & giới hạn môi trường CLI |
| `R1P-11` (Đóng/thay thế `R1O-01` & `R1O-02` từ đợt Review 2026-12-27) | `R1O-01` (nguy cơ `truncate` tại `640px` với `sm:inline`) không còn áp dụng vì popover là danh sách dọc 1 cột `w-full sm:w-56`; `R1O-02` (nhãn `sr-only` của `#card-pos`) không còn áp dụng vì `#card-pos` nay có `<Label htmlFor="card-pos">Từ loại</Label>` hiển thị trực tiếp. | `docs/PLAN.md` §2 & §4.2 (thiết kế 2026-12-28) |



---

## Đợt Review Bổ Sung — 2026-12-28 (Trắc nghiệm / Multiple Choice Card Types)

- **Ngày thực hiện**: 2026-12-28 (tra cứu `graphify`, kiểm tra `git diff`, đọc toàn bộ 3 file mới, 13 file chỉnh sửa và đối chiếu `src/server/supabase-mappers.ts`, `src/components/ui/badge.tsx`, `src/core/card-variants.ts`, `src/app/api/study/queue/route.ts`, `src/app/api/cards/route.ts`, `src/hooks/useLexiconApi.ts`, `src/app/globals.css`, các migration Supabase trước đó và `docs/PLAN.md` dòng `2647–2953`)
- **Phạm vi**: Đủ **16 file** theo kế hoạch:
  - **Tạo mới (3)**: `src/core/mcq.ts`, `supabase/migrations/20261228000000_add_mcq_card_types.sql`, `tests/mcq.test.ts`.
  - **Chỉnh sửa (13)**: `src/core/types.ts`, `src/core/validation.ts`, `src/server/db.ts`, `src/server/repository.ts`, `src/server/supabase-repository.ts`, `src/components/CardFormModal.tsx`, `src/components/StudySession.tsx`, `src/components/CardBrowser.tsx`, `tests/card-variants.test.ts`, `tests/repository.test.ts`, `tests/validation.test.ts`, `tests/api-integration.test.ts`, `tests/supabase-helpers.test.ts`.
  - **Kiểm tra tương thích (không đổi)**: `src/server/supabase-mappers.ts`, `src/components/ui/badge.tsx`, `src/core/card-variants.ts`, `src/core/text.ts`, `src/app/api/study/queue/route.ts`, `src/app/api/cards/route.ts`, `src/hooks/useLexiconApi.ts`.
- **ID prefix mới**: `R1Q-*` *(tiếp nối `R1P-*`)*
- **Phán quyết (Verdict)**: **`REQUEST_CHANGES`** *(0 P0 · 0 P1 · **1 P2** · **6 P3** trong phạm vi — theo `AGENTS.md` §7 phải sửa xong và chạy lại `npm run typecheck`, `npm test`, `npm run build` đều exit code `0` trước khi chuyển sang `reviewer-2`)*
- **Thống kê phát hiện cần hành động**: **P0: 0** · **P1: 0** · **P2: 1** · **P3: 6** (Tổng: 7 mục cần hành động)
- **Mục chủ đích giữ nguyên / hoãn / ngoài phạm vi**: 8 mục (`R1Q-08`..`R1Q-15`) — ghi rõ ở mục 3.

### 1. Kết quả kiểm chứng

| Kiểm tra | Trạng thái | Ghi chú thực tế |
|----------|------------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 lỗi TypeScript (`strict: true`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm test` (`vitest run`) | **PASS (exit 0)** | **17/17 test files, 147/147 tests passed** (`1.12s`), gồm `tests/mcq.test.ts` (**7/7**), `REP-13`, `VAL-05`, `VAR-01..03`, `SUP-02`, `API-I03/I08/I09`. |
| Artifact CSS build (`.next/static/chunks/0jjjc16edoer7.css`) | **PASS** *(không chạy lại `next build` bởi `reviewer-1`)* | Timestamp `12/28/2026 00:31:51`. Xác nhận có đầy đủ: `min-h-13`, `sm:grid-cols-6`, `sm:col-span-3`, `sm:col-span-2`, `bg-good-soft`, `bg-again-soft`, `hover:bg-accent-soft/40`, `bg-subtle/40`, `bg-surface/60`, `border-good/40`, `border-again/40`. |
| Quét mẫu cấm trên toàn bộ 17 file | **PASS** | 0 kết quả cho `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `new Function`, `window.confirm`, `localStorage`, `sessionStorage`. |
| Độ thuần & thuật toán `src/core/mcq.ts` | **PASS** *(lưu ý `R1Q-04`)* | Chỉ import `normalizeForCompare` (`./text`) và `type { Card }` (`./types`); 0 React/DOM/`next/*`/`node:sqlite`. Dùng `Map`/`Set` (chống prototype pollution). Loại trừ cả `candNormTerm === targetNormTerm` lẫn `candNormMeaning === targetNormMeaning`, khử trùng nhãn hiển thị, ưu tiên cùng bộ (`otherDeckMap.delete(candNormLabel)`), Fisher–Yates không thiên lệch trên bản sao mảng, `safeRandom` kẹp `[0, 1 - Number.EPSILON]`, gán ID mờ `opt-0..opt-3` sau khi xáo trộn. |
| SQLite migration `src/server/db.ts` | **PASS** *(lưu ý `R1Q-06`)* | `PRAGMA foreign_keys = OFF` chạy **bên ngoài** `runInTransaction` (`:141`), `PRAGMA foreign_keys = ON` luôn khôi phục trong `finally` (`:201`). Đối chiếu **23/23 cột**, kiểu dữ liệu, `DEFAULT`, `CHECK`, `FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE` và **3/3 index** khớp `SCHEMA_SQL`. `CASE` xử lý `NULL` và chuỗi lạ về `'basic'`. `needsCardTypeRebuild` khớp đúng `CARD_TYPE_CHECK_SQL`. `REP-13` kiểm chứng giữ nguyên `review_logs`, `PRAGMA foreign_keys === 1`, `PRAGMA foreign_key_check === []`, từ chối `'mcq'`. |
| Supabase migration `20261228000000_add_mcq_card_types.sql` | **PASS** | `Compare-Object` từng dòng với `20261227000000_add_speech_and_bulk_rpc.sql` (`bulk_cards_tx`) và `20261227020000_drop_definition_en.sql` (`create_card_with_variants_tx`): **chỉ** đổi đúng 1 dòng trong `bulk_cards_tx` (`5` loại) và 3 dòng trong `create_card_with_variants_tx` (`5` loại, `> 4` siblings). Không tái xuất hiện `definition_en`, không chạm `auto_play_audio`/`speech_rate`, giữ nguyên `pg_advisory_xact_lock`, `SECURITY INVOKER`, `set search_path = ''`, `revoke`/`grant`. Quét mọi `CHECK (...)` trong `supabase/migrations/*.sql`: không có constraint nào khác trên `public.cards` chứa `card_type`. |
| Repository (`repository.ts`, `supabase-repository.ts`, `supabase-mappers.ts`) | **PASS** *(lưu ý `R1Q-04`)* | Cả 2 repo tái sử dụng `cards` đã nạp 1 lần → **0 truy vấn / round-trip thêm, 0 N+1**. Supabase `listAllRawCards(false)` lọc `.eq('user_id', userId)` + RLS. `supabase-mappers.ts` (`asCardType`, `mapPgCreateCardVariantsResult`) dùng `VALID_CARD_TYPES` (5 loại), lọc sạch `'mcq'` và `'__proto__'`. `GET /api/cards` (`:35`) dùng `VALID_CARD_TYPES`. |
| Audio anti-spoiler (`mcq_vi_en`) trên cả 3 đường | **PASS** | Auto-play (`StudySession.tsx:478-480`), nút loa (`:1099`), và phím `A` (`:843-848`) đều chặn trên `mcq_vi_en` khi `!revealed`, cho phép trên `mcq_en_vi` khi `!revealed` và mọi view khi `revealed`. |
| Tương tác `Space`/`Enter`, `aria-disabled`, `selectedOptionId`, `CardFormModal`, `CardBrowser`, WCAG AA | **PASS** *(lưu ý `R1Q-01`, `R1Q-02`, `R1Q-03`, `R1Q-05`, `R1Q-07`)* | `isInteractiveControl` (`:230-234`, `:860`) chặn double-trigger `Enter`/`Space` trên nút lựa chọn; `aria-disabled` + `tabIndex={-1}` + early-return trong `onClick` khi `revealed`. `CardFormModal` grid `grid-cols-1 sm:grid-cols-6` (`3+2`, ở `640px`: `180.6px`/ô hàng 1, `275px`/ô hàng 2), `isReversedPrompt` đúng cho `reverse`/`mcq_vi_en`, popover `pos` giữ nguyên. `Badge` `CardBrowser` có `aria-hidden="true"` trên icon. Tính độ tương phản WCAG AA trên cả Light/Dark: `ink/surface` (`16.91:1` L / `15.02:1` D), `ink/accent-soft@40%` (`16.03:1` L / `14.17:1` D), `muted/subtle` (`5.85:1` L / `5.61:1` D), `muted/subtle@40%` (`6.46:1` L / `6.10:1` D), `good/good-soft` (`6.81:1` L / `10.27:1` D), `again/again-soft` (`5.91:1` L / `8.30:1` D), `accent/accent-soft` (`10.04:1` L / `6.24:1` D), `hard/hard-soft` (`6.84:1` L / `9.59:1` D) — toàn bộ `≥ 5.61:1`. Thanh 4 tab `MODE_OPTIONS` ước tính `~262px ≤ 333px` ở `375px` và có `flex-wrap`. |

### 2. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (1)

##### `R1Q-01` — `StudySession.tsx`: Giữ phím `1–4` (`e.repeat`) trên thẻ trắc nghiệm sẽ vừa chọn đáp án vừa tự động chấm SRS
- **Vị trí**: `src/components/StudySession.tsx:850-876`.
- **Mô tả & tác động**: Phím `1–4` nay dùng chung cho cả **chọn đáp án MCQ** (`!revealed`, `:850-858`) và **đánh giá SRS** (`revealed`, `:873-876`). Khi người học giữ phím `1`, `2`, `3` hoặc `4` hơi lâu trên màn trắc nghiệm, sự kiện `keydown` đầu (`e.repeat === false`) sẽ gọi `handleSelectMcqOption(opt)` và bật `revealed = true`; ngay sau đó sự kiện lặp phím từ hệ điều hành (`e.repeat === true`) rơi thẳng vào nhánh `:873-876` và gọi `handleRate(Number(key) as Rating)` — âm thầm lưu lượt ôn `Again`/`Hard`/`Good`/`Easy` ngoài ý muốn (trước đây phím lật `Space`/`Enter` tách biệt phím đánh giá `1–4` nên không xảy ra).
- **Cách khắc phục đề xuất**: Chặn `e.repeat` trước nhánh chọn đáp án MCQ (`:850`), nhánh `Space`/`Enter` (`:859`) và nhánh đánh giá SRS (`:873`):
  ```ts
  if (e.repeat) return; // đặt ngay sau xử lý Esc / trước các nhánh 1-4, Space, Enter
  ```
  *(Hoặc đặt `if (e.repeat) return;` riêng bên trong các nhánh `!revealed && isMcqView(...)`, `!revealed && (key === ' ' || key === 'enter')`, và `revealed && (key === '1' || ...)` nếu vẫn muốn giữ khả năng giữ phím khác.)*

#### P3 — Suggestion trong phạm vi (6)

##### `R1Q-02` — `StudySession.tsx`: Gọi `Math.random()` trong `useMemo` làm impure render
- **Vị trí**: `src/components/StudySession.tsx:355-381`.
- **Mô tả**: `buildMcqOptions(...)` mặc định dùng `Math.random()`. Dù `StudySession` chỉ render câu hỏi phía client (không gây lệch SSR hydration) và dependencies ổn định, việc gọi `Math.random()` trong `useMemo` vi phạm tính thuần khi render của React 19 (Strict Mode double-invoke trong dev, và về mặt hợp đồng React không cam kết `useMemo` là cache ngữ nghĩa vĩnh viễn). Nếu `mcqOptions` bị tính lại sau khi người học chọn `opt-0..opt-3` (ID mờ gán sau xáo trộn), `selectedMcqOption.isCorrect` có thể bị đảo ngược.
- **Cách khắc phục đề xuất**: Chuyển việc sinh `mcqOptions` sang `useEffect` lưu trong `useState<McqOption[]>` (hoặc cache theo tuple key trong `useRef` / truyền PRNG tất định được seed từ state/ref) để pha render hoàn toàn thuần khiết; reset ngay khi đổi `currentCardId`/`effectiveView`/`mcqPool`.

##### `R1Q-03` — `CardFormModal.tsx`: Chuỗi mô tả `autoCreateMissingTypes` lặp từ `"và"` 3 lần với 4 loại thẻ anh em
- **Vị trí**: `src/components/CardFormModal.tsx:627-631`.
- **Mô tả**: `.join(' và ')` phù hợp khi chỉ có 2 thẻ anh em, nhưng với 4 thẻ anh em sẽ hiển thị: `"Tự tạo thêm Thẻ ngược và Nhập chính xác từ và Trắc nghiệm (Anh → Việt) và Trắc nghiệm (Việt → Anh) nếu thuật ngữ chưa có trong bộ thẻ."`
- **Cách khắc phục đề xuất**: Đổi `.join(' và ')` thành `.join(', ')` (nhất quán với `src/core/card-variants.ts:44`).

##### `R1Q-04` — `src/core/mcq.ts` + repositories: `MAX_MCQ_POOL_ENTRIES = 5_000` khi học Tất cả bộ thẻ có thể loại mất đáp án nhiễu cùng bộ của các bộ thẻ cũ
- **Vị trí**: `src/core/mcq.ts:42-86`, `src/server/repository.ts:856`, `src/server/supabase-repository.ts:755`.
- **Mô tả**: Cả hai repo đọc `listAllRawCards` theo thứ tự `created_at DESC, id ASC`. Khi học 1 bộ cụ thể (`deckId !== undefined`), `buildMcqPool` ưu tiên toàn bộ thẻ cùng bộ (gồm cả thẻ chưa đến hạn) trước khi chạm cap. Tuy nhiên, khi học **Tất cả bộ thẻ** (`deckId === undefined`) với thư viện `> 5.000` thẻ không tạm ẩn, `buildMcqPool(cards, undefined)` dừng ở 5.000 thẻ mới nhất — có thể cắt mất các bộ thẻ cũ hơn (kể cả thẻ cùng bộ với thẻ đang nằm trong `result.queue`), làm mất ưu tiên nhiễu cùng bộ.
- **Cách khắc phục đề xuất**: Mở rộng tham số `preferredDeckIds?: string | ReadonlySet<string>` ở `buildMcqPool` và truyền `deckId ?? new Set(result.queue.map((c) => c.deckId))` từ `repository.ts:856` và `supabase-repository.ts:755`; bổ sung 1 test case `preferredDeckIds` vượt cap trong `tests/mcq.test.ts`.

##### `R1Q-05` — `StudySession.tsx`: Fallback `catch (refreshErr)` sau khi sửa inline `term`/`meaningVi` giữ `mcqPool` cũ
- **Vị trí**: `src/components/StudySession.tsx:599-626`.
- **Mô tả**: Nếu người học sửa inline `term` hoặc `meaningVi` của thẻ `A` thành công (`PATCH` OK) nhưng `fetchStudyQueue` lỗi mạng ngay sau đó, `setQueueState` cập nhật `queue` nhưng giữ `prev.mcqPool` cũ vẫn chứa `(term, meaningVi)` trước khi sửa của thẻ `A`. Khi `mcqOptions` tính lại cho giá trị mới, cặp cũ không còn khớp `targetNormTerm`/`targetNormMeaning` nên có thể xuất hiện làm đáp án nhiễu sai ngay cạnh đáp án đúng mới!
- **Cách khắc phục đề xuất**: Trong `catch (refreshErr)`, nếu có `prevCard`, cập nhật `prev.mcqPool` cục bộ (chỉ loại bỏ bản ghi cũ trùng `(deckId, normalizeForCompare(term), normalizeForCompare(meaningVi))` nếu không có thẻ nào khác trong `prev.queue` trùng cặp đó, và thêm entry mới của `updated` nếu `!updated.suspended`).

##### `R1Q-06` — `src/server/db.ts`: Đặt `PRAGMA foreign_key_check` trước `COMMIT` thay vì sau
- **Vị trí**: `src/server/db.ts:196-199`.
- **Mô tả**: `PRAGMA foreign_key_check` hiện chạy **sau** khi `runInTransaction` đã `COMMIT`. Với DB legacy vốn bị lỗi khóa ngoại, bảng đã bị ghi đè xuống đĩa trước khi lỗi được ném (dù `finally` vẫn bật lại `PRAGMA foreign_keys = ON` và `openLexiconDatabase` đóng handle).
- **Cách khắc phục đề xuất**: Chuyển khối `const fkIssues = db.prepare('PRAGMA foreign_key_check').all(); if (fkIssues.length > 0) throw ...;` vào ngay cuối callback trong `runInTransaction(db, () => { ... })` để SQLite tự `ROLLBACK` trọn vẹn khi có lỗi.

##### `R1Q-07` — `CardBrowser.tsx`: `<SelectTrigger className="h-8 w-44 text-xs">` dễ cắt chữ với nhãn `"Trắc nghiệm (Anh → Việt)"`
- **Vị trí**: `src/components/CardBrowser.tsx:517`.
- **Mô tả**: `w-44` (`176px`) trước đây vừa cho `"Nhập chính xác từ"` (17 ký tự). Hai nhãn mới dài 24 ký tự nên phần chữ hiển thị khả dụng (`~132px` sau padding và chevron) có thể bị cắt ellipsis trên trigger thanh thao tác hàng loạt (các mục trong menu xổ xuống vẫn hiển thị đủ).
- **Cách khắc phục đề xuất**: Mở rộng `w-44` lên `w-56` (`224px` — cộng `gap-1.5` + nút `Đổi loại` ≈ `302px`, vẫn gọn 1 hàng trong khung `375px`) hoặc hiển thị `shortLabelVi` trên trigger.

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Lý do không sửa / hoãn | Nguồn quyết định |
|-------|------------------------|------------------|
| `R1Q-08` (`src/core/excel.ts`, `src/components/ImportWizard.tsx`, `scripts/generate-*-xlsx.mjs`, `public/*.xlsx` giữ 8 cột & `cardType: 'basic'` khi import mới; `src/core/seed.ts` giữ thẻ mẫu `'basic'`) | Ngoài phạm vi tính năng Trắc nghiệm; chiến lược `update` khi import vẫn bảo toàn `cardType` hiện có. | `docs/PLAN.md` §1 (`:2669-2671`) |
| `R1Q-09` (`StudyMode`, `SettingsModal.tsx` và cột DB `default_study_mode` không thêm `'mcq'`) | Chủ đích giữ gọn schema DB và cấu hình mặc định hiện hữu. | `docs/PLAN.md` §1 (`:2672`) |
| `R1Q-10` (`src/core/srs.ts` giữ nguyên `buildStudyQueue()`; `src/app/api/study/queue/route.ts` & `src/hooks/useLexiconApi.ts` giữ nguyên chữ ký; chuỗi `'mcq'` trơn tiếp tục bị từ chối ở validation/API/DB/mappers) | Giữ sạch động cơ SRS khỏi logic đáp án nhiễu, tương thích ngược API và giữ nguyên toàn bộ negative test `'mcq'`. | `docs/PLAN.md` §1 (`:2673-2675`) |
| `R1Q-11` (`supabase/migrations/20261228000000_add_mcq_card_types.sql:14` dùng `like '%card_type%'` trên `public.cards` và chưa thực thi trực tiếp trên Postgres sống) | Đã quét toàn bộ migration xác nhận `public.cards` không có `CHECK` nào khác chứa `card_type` và khối `do $$` chạy lại an toàn (idempotent); môi trường CLI của `reviewer-1` không có instance Postgres sống. | Quét `supabase/migrations/*.sql` & giới hạn môi trường CLI |
| `R1Q-12` (`src/server/db.ts:136-138` nhận diện bảng cần rebuild bằng `cardsMeta.sql.includes("'mcq_en_vi'")` / `"'mcq_vi_en'"`) | Nhất quán với mẫu `settingsMeta.sql.toLowerCase().includes('cloze')` sẵn có tại dòng `208`; mọi bảng tạo/nâng cấp đều dùng chung `CARD_TYPE_CHECK_SQL`. | `docs/PLAN.md` §3.4 & pattern `src/server/db.ts:208` |
| `R1Q-13` (Kiểm chứng `UI-MANUAL` trên trình duyệt thực `375px`/`1440px`, Sáng/Tối, IME, screen reader & chạy lại `npm run build` từ `coder`) | Dự án không cài jsdom/Testing Library theo `AGENTS.md` §1; `reviewer-1` đã kiểm chứng CSS bundle build sẵn `0jjjc16edoer7.css`, tỷ lệ tương phản WCAG AA, `tsc --noEmit` (`exit 0`) và `vitest run` (`147/147`). `coder` bắt buộc chạy lại `typecheck`/`test`/`build` exit code `0` sau khi sửa trước khi sang `reviewer-2`. | `AGENTS.md` §1, §7 & giới hạn môi trường CLI |
| `R1Q-14` (`StudySession.tsx:1197`: khi `mcqOptions.length === 1` nút duy nhất chiếm nửa trái `sm:grid-cols-2`; `mcq_en_vi` không tự phát lại âm thanh khi lộ đáp án) | Chỉ mang tính thẩm mỹ nhẹ; không phát lại trên `mcq_en_vi` sau khi lộ đáp án tránh lặp âm thanh gây khó chịu. | `docs/PLAN.md` §4.2 & YAGNI |
| `R1Q-15` (Các mục `R1P-01`..`R1P-04` trong `CardFormModal.tsx` từ đợt 2026-12-28 trước đó) | Thuộc phần popover `Từ loại` ngoài phạm vi diff của đợt Trắc nghiệm; không trộn sửa vào task này. | Phạm vi task từ caller |


---

## Đợt 2026-12-28 — Multi-Card-Type Excel Import (`reviewer-1`)

- **Ngày kiểm tra**: 2026-12-28
- **Phạm vi**: 13 file thay đổi theo kế hoạch [`docs/PLAN.md`](file:///c:/Users/ADMIN/Documents/AeroMech%20Lexicon/docs/PLAN.md#L2957-L3146):
  - Core: `src/core/types.ts`, `src/core/validation.ts`, `src/core/excel.ts`
  - Server / API: `src/server/repo-types.ts`, `src/server/repository.ts`, `src/server/supabase-repository.ts`, `src/app/api/import/commit/route.ts`
  - Client: `src/hooks/useLexiconApi.ts`, `src/components/ImportWizard.tsx`
  - Tests: `tests/excel.test.ts`, `tests/validation.test.ts`, `tests/repository.test.ts`, `tests/api-integration.test.ts`
- **Kiểm chứng CLI đã chạy**:
  - `graphify` (`def`, `callers`, `tests`, `outline`, `importers`) trên `planImportCommit`, `validateImportCardTypes`, `MAX_IMPORT_GENERATED_CARDS`, `commitImport`, `src/core/excel.ts`, `src/components/ImportWizard.tsx`
  - `npm run typecheck` → exit `0`
  - `npm test` → `17 passed (17)`, `154 passed (154)`, exit `0`
  - Quét tĩnh diff & 9 file `src/`: `0` lần xuất hiện `any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, `dangerouslySetInnerHTML`, `innerHTML`, `window.confirm`.
- **Kết luận (Verdict)**: **`REQUEST_CHANGES`**

### 1. Tóm tắt đánh giá theo hạng mục

| Hạng mục | Trạng thái | Nhận xét ngắn |
|---|---|---|
| `src/core/excel.ts` (`planImportCommit`) | **PASS có lưu ý (`R1I-01`, `R1I-04`)** | Nested `Map<string, Map<CardType, Card>>` miễn nhiễm prototype pollution & va chạm `\u0000` (`'a\u0000basic'`). First-match cho `existingCards` (`:769-771`) khớp `ORDER BY created_at ASC, id ASC` (`repository.ts:389-393`, `supabase-repository.ts:207-215`). `toInsertIndexById` cập nhật tại chỗ (`:827-829, :854-856`) giữ nguyên `card.id`, `srs`, `createdAt` và không làm lệch chỉ mục. Timestamp `now + i * selectedTypes.length + typeIdx` (`:835`) tăng dần nghiêm ngặt (giữ nguyên `now + i` khi `selectedTypes.length === 1`). Đủ 3 chiến lược `skip`/`update`/`keep`, `cardTypes` vắng mặt → `['basic']`, `[]` → rỗng. |
| `src/core/validation.ts` (`validateImportCardTypes`) | **PASS** | Chặn `Array.isArray`, độ dài `0` và `> 5` **trước khi khử trùng**, từ chối `'mcq'`, `'__proto__'`, `'constructor'`, `'prototype'`, khoảng trắng thừa, non-string, trùng lặp; trả về theo thứ tự chuẩn `CARD_TYPE_ORDER`. Không dùng ép kiểu (`CARD_TYPE_ORDER.find(...)`). |
| `src/server/repository.ts` & `src/server/supabase-repository.ts` | **PASS có lưu ý (`R1I-01`, `R1I-02`, `R1I-06`)** | SQLite rollback trọn vẹn `newDeckName` qua `runInTransaction` (`src/server/db.ts:100-112`, xác nhận bởi `REP-14`). Supabase gọi `requireAuth()` (`:906`) trước validate/parse/RPC. Payload `commit_import_tx` (`p_new_deck`, `p_target_deck_id`, `p_to_insert`, `p_to_update`) khớp migration `20261227020000_drop_definition_en.sql:70-137` và `cards_card_type_check` 5 loại tại `20261228000000_add_mcq_card_types.sql:21-23`. |
| `src/app/api/import/commit/route.ts` & `src/hooks/useLexiconApi.ts` | **PASS** | Chặn đủ nhánh `cardTypes`: `null` → `['basic']`; `File`, `""`, khoảng trắng, `> 500` ký tự, JSON lỗi, mảng rỗng/trùng/`'mcq'`/`'__proto__'`/`> 5` → `400`. `assertSameOrigin` & kiểm tra auth Supabase chạy trước `readMultipartFormWithLimit`. Hook chỉ append `cardTypes` khi `!== undefined`. |
| `src/components/ImportWizard.tsx` | **PASS có lưu ý (`R1I-03`, `R1I-05`)** | Đánh số Card tuần tự `1.`–`5.` (`:422, :489, :551, :662, :700`). `handleResetFile` reset về `['basic']` (`:285`). Checkbox & 2 nút nhanh (`type="button"`) đều `disabled={committing}`. Khi 0 loại chọn: `role="alert"` + `aria-invalid` + disable nút submit + guard trong `handleCommit`. Mô tả rõ sự khác nhau giữa đếm trùng theo từ (Card 5 `:703-704`) và theo cặp `(từ, loại thẻ)` khi nhập. Checkbox khớp pattern `peer sr-only` + `peer-focus-visible:outline-ring` của `CardFormModal.tsx:464-498`. |
| Core purity / RSC / Client boundary / `AGENTS.md` | **PASS** | `src/core/` không import React, DOM, `next/*`, hay `node:sqlite`. `commit/route.ts` có `runtime = 'nodejs'` & `dynamic = 'force-dynamic'`. Dùng design token chuẩn (`bg-accent-soft`, `text-accent`, `text-again`, `text-hard`, `text-muted`). |

### 2. Phát hiện CẦN HÀNH ĐỘNG (Actionable Findings)

#### P0 — Blocker (0)
*Không phát hiện lỗi P0.*

#### P1 — Major (0)
*Không phát hiện lỗi P1.*

#### P2 — Minor (2)

##### `R1I-01` — `planImportCommit` + repositories: `skip`/`update` cấp phát toàn bộ `50.000` `Card` object trước khi chặn `MAX_IMPORT_GENERATED_CARDS` (và ghi `toInsertIndexById` thừa)
- **Vị trí**:
  - `src/core/excel.ts:737-862` (cụ thể `:777, :803-859`)
  - `src/server/repository.ts:1141-1170`
  - `src/server/supabase-repository.ts:965-994`
- **Mô tả & tác động**: Kiểm tra pre-flight ở cả hai repository chỉ chạy khi `strategy === 'keep'`. Với tệp `10.000` từ mới × `5` loại thẻ dưới chiến lược mặc định **`skip`** (hoặc `update`), `planImportCommit` vẫn tạo đủ **`50.000` `Card` object**, gọi `idFactory()` (`randomUUID()`) **`50.000` lần**, và chèn `50.000` mục vào `toInsertIndexById` và `insertedByNormAndType` rồi mới bị từ chối `400` ở hậu kiểm. Ngoài ra, `toInsertIndexById` (`:777, :856`) hiện luôn được ghi cho **mọi** thẻ chèn mới kể cả khi `strategy === 'skip'` hoặc `'keep'` (không bao giờ đọc Map này).
- **Cách khắc phục đề xuất**:
  1. Trong `planImportCommit`, thêm tham số tùy chọn `maxGeneratedCards?: number` và biến đếm `updatedCount = 0` (chỉ tăng khi `updatedByNormAndType` chưa có cặp `(norm, cardType)` đó). Ngay trước khi tạo `newCard` hoặc thêm entry mới vào `updatedByNormAndType`, nếu `maxGeneratedCards !== undefined && toInsert.length + updatedCount >= maxGeneratedCards` thì dừng sớm (ví dụ trả thêm cờ `limitExceeded: boolean` hoặc throw một error type thuần / ném `RangeError` bắt ở repo) — **vẫn bảo toàn** hành vi cho re-import `skip` khi số thẻ thực sự tạo/cập nhật `<= 20.000`.
  2. Chỉ gọi `toInsertIndexById.set(newCard.id, insertIdx)` khi `strategy === 'update'`.
  3. Bổ sung 1 test `planImportCommit` (và/hoặc repo) xác nhận `skip`/`update` dừng sớm ngay khi chạm `maxGeneratedCards` mà không gọi `idFactory()` tới `50.000` lần.

##### `R1I-02` — `supabase-repository.ts`: Đo `MAX_IMPORT_RPC_BYTES` cấp phát toàn bộ chuỗi JSON + bản sao `Uint8Array` trước khi chặn `16 MiB`
- **Vị trí**: `src/server/supabase-repository.ts:996-1007`.
- **Mô tả & tác động**: Đoạn mã sau nhân đôi toàn bộ mảng thẻ (`map(toRpcCardPayload)` / `map(toRpcUpdateCardPayload)`), gọi `JSON.stringify(rpcPayload)` thành một chuỗi khổng lồ duy nhất, rồi gọi `new TextEncoder().encode(...)` cấp phát thêm một `Uint8Array` tương đương toàn bộ payload chỉ để đọc `.byteLength`. Với `20.000` thẻ chứa nhiều trường Unicode tiếng Việt dài tối đa `2.000` ký tự (`~24–48 KB`/thẻ JSON), tổng chuỗi có thể vượt giới hạn chuỗi V8 (`RangeError: Invalid string length`, ~`512 MB`) hoặc gây đột biến RAM/OOM trước khi kịp ném `RepositoryError(400, ...)`.
- **Cách khắc phục đề xuất**: Xây dựng `p_to_insert` / `p_to_update` và cộng dồn `Buffer.byteLength(JSON.stringify(entry), 'utf8') + 1` theo từng thẻ (chạy trong `runtime = 'nodejs'`, không cấp phát `Uint8Array` toàn cục), bắt đầu từ kích thước phần khung `{ p_new_deck, p_target_deck_id, p_to_insert: [], p_to_update: [] }`. Ngay khi tổng vượt `MAX_IMPORT_RPC_BYTES`, ném `RepositoryError(400, ...)` lập tức.

#### P3 — Suggestion trong phạm vi (4)

##### `R1I-03` — `ImportWizard.tsx`: `estimatedSummary` hiển thị `0 thẻ` gây hiểu nhầm khi thiếu ánh xạ cột bắt buộc & cảnh báo `> 20.000` chưa gắn `role="status"`
- **Vị trí**: `src/components/ImportWizard.tsx:297-311, 639-653`.
- **Mô tả**: Khi `!preview.preview.hasRequiredMapping` (người dùng bỏ ánh xạ `term` hoặc `meaningVi`), `previewCounts` có `valid = 0, duplicateExisting = 0, duplicateInFile = 0`, khiến `estimatedSummary` hiện `"Dự kiến tạo 0 thẻ (0 từ mới × 1 loại)."` (hoặc `"0 dòng hợp lệ × 1 loại"` với `keep`). Ngoài ra, dòng cảnh báo màu `text-hard` khi `estimatedMax > MAX_IMPORT_GENERATED_CARDS` (`:648-652`) chưa có `role="status"` và chưa được gắn vào `aria-describedby` của checkbox.
- **Cách khắc phục đề xuất**: Trả về chuỗi hướng dẫn ngắn (hoặc ẩn `estimatedSummary`) khi `!preview.preview.hasRequiredMapping`, ví dụ `"Ánh xạ đủ Từ vựng và Nghĩa tiếng Việt để ước tính số thẻ."`; gắn `role="status"` (hoặc nối ID vào `aria-describedby`) cho dòng cảnh báo `> 20.000`.

##### `R1I-04` — `src/core/excel.ts`: `mergeCardContent(staged, incoming, now)` có thể đặt `updatedAt < createdAt` khi gộp dòng trùng trong file
- **Vị trí**: `src/core/excel.ts:826, 835`.
- **Mô tả**: Thẻ `staged` được tạo với `createdAt = now + i * selectedTypes.length + typeIdx`. Khi dòng sau trùng `(norm, cardType)` với `strategy === 'update'`, gọi `mergeCardContent(staged, incoming, now)` đặt `updatedAt = now`, nhỏ hơn `createdAt` nếu `i > 0` hoặc `typeIdx > 0` (ví dụ thẻ `reverse` ở ngay dòng `0` có `createdAt = now + 1`, `updatedAt = now`).
- **Cách khắc phục đề xuất**: Truyền `Math.max(now, staged.createdAt)` vào `mergeCardContent` tại `:826`.

##### `R1I-05` — `ImportWizard.tsx`: Toast thành công chưa đồng nhất đơn vị với banner `lastResult`
- **Vị trí**: `src/components/ImportWizard.tsx:269-272` so với `:766-769`.
- **Mô tả**: Banner hiển thị đúng đơn vị (`thẻ mới`, `thẻ cập nhật`, `lượt thẻ bỏ qua`, `dòng lỗi`), trong khi toast viết rút gọn (`thẻ mới`, `cập nhật`, `bỏ qua`).
- **Cách khắc phục đề xuất**: Chuẩn hóa toast thành `` `Nhập thành công: +${result.insertedCount} thẻ mới, ${result.updatedCount} thẻ cập nhật, ${result.skippedCount} lượt thẻ bỏ qua.` ``.

##### `R1I-06` — `repository.ts` & `supabase-repository.ts`: Lặp kiểm tra `effectiveCardTypes` / chuỗi cứng `'20.000'` và thiếu test nhánh `MAX_IMPORT_RPC_BYTES`
- **Vị trí**: `src/server/repository.ts:1085-1092, 1141-1170`, `src/server/supabase-repository.ts:908-915, 965-994, 1002-1007`.
- **Mô tả**: Hai repository lặp lại cùng đoạn validate `cardTypes`, pre-flight `keep` và thông báo cứng `'20.000'` (nên định dạng từ `MAX_IMPORT_GENERATED_CARDS.toLocaleString('vi-VN')`). Đồng thời nhánh chặn `MAX_IMPORT_RPC_BYTES` ở `supabase-repository.ts` chưa có kiểm thử unit trực tiếp (vì helper đo byte đang viết inline).
- **Cách khắc phục đề xuất**: Tách helper nhỏ dùng chung (ví dụ chuẩn hóa/validate `cardTypes` + hằng/hàm tạo thông báo `MAX_IMPORT_GENERATED_CARDS`) và tách helper đo/build RPC payload kiểm `MAX_IMPORT_RPC_BYTES` (cùng bản vá `R1I-02`) kèm 1 test unit trong `tests/supabase-helpers.test.ts` hoặc `tests/repository.test.ts`.

### 3. Mục ghi nhận CHỦ ĐÍCH GIỮ NGUYÊN / HOÃN / NGOÀI PHẠM VI

| Mã ID | Lý do không sửa / hoãn | Nguồn quyết định |
|---|---|---|
| `R1I-07` (`src/app/api/import/preview/route.ts` & `buildImportPreview` giữ đếm trùng theo từ; khi 1 từ đã có trong DB lặp lại nhiều dòng trong file, `estimatedMax` tính tất cả vào `duplicateExisting` nên có thể cao hơn thực tế) | Tránh upload lại tệp `10 MB` mỗi lần toggle checkbox và tránh race condition; `estimatedMax` vẫn là cận trên an toàn và copy đã ghi rõ `"tùy loại thẻ đã có..."` / `"tối đa..."`. | `docs/PLAN.md` §2.3 (`:3043-3044`) & §3 (`:3088-3093`) |
| `R1I-08` (Không tạo migration Supabase mới) | `commit_import_tx` (`20261227020000_drop_definition_en.sql:68-137`) đã chấp nhận mọi `cardType`, và `cards_card_type_check` (`20261228000000_add_mcq_card_types.sql:21-23`) đã mở rộng đủ 5 loại. | `docs/PLAN.md` §1 (`:2966`) |
| `R1I-09` (Giữ 1 RPC transaction nguyên tử với trần `20.000` thẻ / `16 MiB`, chưa làm batching/background job) | Chủ đích giới hạn phạm vi task hiện tại; nhập `> 20.000` thẻ trên Supabase tách task riêng nếu có nhu cầu. | `docs/PLAN.md` §2.3 (`:3068`) |
| `R1I-10` (Hành vi sẵn có trong `ImportWizard.tsx`: `requestPreview` chưa có `AbortController`/sequence guard khi đổi deck nhanh; `RadioGroup`/`Select` chưa `disabled={committing}`; `lastResult` không tự xóa khi đổi `strategy`/`cardTypes`; chưa kiểm `UI-MANUAL` trên trình duyệt thực `375px`/`1440px`) | Các hành vi có sẵn trước task này và dự án không cài jsdom/Testing Library theo `AGENTS.md` §1; `reviewer-1` đã kiểm chứng code, class token WCAG AA, `tsc --noEmit` (`exit 0`) và `vitest run` (`154/154`). | `AGENTS.md` §1 & phạm vi diff task |
| `R1I-11` (`src/app/api/import/commit/route.ts:66` dùng `upload.formData.get('cardTypes')` lấy giá trị đầu tiên nếu gửi trùng key) | Nhất quán với quy ước sẵn có cho `sheetName`, `mapping`, `strategy`, `deckId` trong cùng route. | Pattern hiện hữu `src/app/api/import/commit/route.ts` |
| `R1I-12` (Đổi ngữ nghĩa `REP-09`: bỏ qua `cardTypes` vẫn dùng `(normTerm, cardType)` với mặc định `['basic']` thay vì khớp theo từ đơn lẻ) | Một ngữ nghĩa thống nhất giữa UI và API, tránh lệch hành vi giữa omitted và explicit `['basic']`. | `docs/PLAN.md` §2.2 (`:3029-3036`) |
| `R1I-13` (`npm run build` chưa chạy lại trong lượt `reviewer-1`) | Lượt review chỉ đọc; `coder` bắt buộc chạy đủ `npm run typecheck`, `npm test`, `npm run build` (tất cả exit `0`) sau khi sửa xong toàn bộ `R1I-01`..`R1I-06` rồi mới được phép chuyển sang `reviewer-2`. | `AGENTS.md` §7 |
