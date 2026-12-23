# Nhật ký thay đổi (Changelog) — AeroMech Lexicon

Mọi thay đổi quan trọng của dự án **AeroMech Lexicon** được ghi chép theo quy chuẩn [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/) và đánh số phiên bản theo [Semantic Versioning](https://semver.org/).

---

## [Unreleased]

*Chưa có thay đổi chưa phát hành. Các cải tiến mức `P2`/`P3` và `Medium`/`Low` được chấp nhận hoãn lại nằm ở mục [Giới hạn hiện tại & Mục hoãn](#giới-hạn-hiện-tại--mục-hoãn-known-limitations--deferred-notes).*

---

## [1.0.0] - 2026-12-24

### Tổng quan phiên bản (`1.0.0`)

Phiên bản phát hành đầu tiên hoàn chỉnh của **AeroMech Lexicon** — ứng dụng web flashcard ôn tập ngắt quãng kiểu Anki chạy **Fullstack zero-config cục bộ** dành cho người học tiếng Anh chuyên ngành **Cơ khí & Hàng không – Vũ trụ**, không cần Docker, không cần API key ngoài và không cần đăng nhập.

- **Nền tảng công nghệ**: **Next.js `16.5.3` (App Router)** + **React `19.3.1`** + **TypeScript (`strict: true`)** + **Tailwind CSS v4 (`@tailwindcss/postcss`)** + **shadcn/ui** (14 primitive Radix UI trong `src/components/ui/`) + **Framer Motion `15.0.3`** + **KaTeX `0.19.1`** + **SheetJS `xlsx@0.20.3`** (cài từ tarball chính thức tại `cdn.sheetjs.com`, không dùng `0.18.5` trên npm) + **SQLite cục bộ qua `node:sqlite`** (`DatabaseSync` trên Node 22.13+, WAL mode, `foreign_keys = ON`) + `lucide-react` + **Vitest `3.2.7`**.
- **Trạng thái kho mã**: Hoàn tất chuỗi kiểm thử, kiểm toán 7 subagent qua 2 vòng review và kiểm chứng HTTP/API E2E trực tiếp (`1c9c92b`), đạt **0 lỗi `P0`/`P1`**, **0 lỗ hổng bảo mật `Critical`/`High`** và **0 lỗ hổng production** (`npm audit --omit=dev`).

---

### Added (Tính năng mới)

#### 1. Động cơ Lặp lại Ngắt quãng (SRS Engine — SM-2)
- Thuật toán **SM-2** tất định trong `src/core/srs.ts` luôn nhận thời gian tường minh `now` (timestamp ms), hỗ trợ 4 trạng thái `new`, `learning`, `review`, `relearning` và 4 mức đánh giá `Again (1)`, `Hard (2)`, `Good (3)`, `Easy (4)`.
- Các bước học cố định: `LEARNING_STEPS_MINUTES = [1, 10]`, `RELEARNING_STEPS_MINUTES = [10]`, `Hard` ở bước mới `6m` / bước học cuối & học lại `15m`, tốt nghiệp `1d`, vượt bước `Easy` `4d`.
- Bảo đảm bất biến an toàn: `easeFactor` mặc định `2.5` (sàn `MIN_EASE_FACTOR = 1.3`), `intervalDays` là số nguyên không âm tối đa `MAX_INTERVAL_DAYS = 3650` (`>= 1` ở trạng thái `review`).
- Lên lịch thẻ `review` vào mốc **00:00 giờ địa phương** (`addLocalDaysStartMs`) để tránh lệch ngày lúc `23:55` hoặc đổi giờ mùa hè (DST).
- Thứ tự ưu tiên hàng đợi: `learning`/`relearning` đến hạn → `review` quá hạn (giới hạn ngày mặc định `200`) → `new` (giới hạn ngày mặc định `20`).
- Hỗ trợ hiển thị thời gian ôn dự kiến tiếng Việt trên từng nút đánh giá, tạm dừng/mở lại thẻ và cảnh báo thẻ khó (**Leech**) khi `lapses >= 8`.
- **Hoàn tác bền vững qua SQLite (DB-persisted Undo)**: lưu đầy đủ ảnh chụp trạng thái trước lượt ôn trong bảng `review_logs`, khôi phục chính xác trạng thái SRS và bộ đếm trong ngày kể cả sau khi tải lại trang.

#### 2. KaTeX & Công thức Kỹ thuật
- Parser toán thuần túy không phụ thuộc DOM/React trong `src/core/math.ts`: tách phân đoạn `$...$` (nội tuyến) và `$$...$$` (hiển thị khối), xử lý `\$` và `\\`, chuẩn hóa đầu vào công thức (`normalizeFormulaInput`), giới hạn `MAX_MATH_EXPR_LENGTH = 500` và `MAX_KATEX_EXPAND = 100`.
- Component hiển thị an toàn `src/components/MathText.tsx` dùng trực tiếp DOM API `katex.render()` với `trust: false`, `throwOnError: false`, `strict: 'ignore'`, `maxSize: 10`, `maxExpand: 100`, `errorColor: 'var(--rating-again)'` — **không** dùng `dangerouslySetInnerHTML`, `innerHTML` hay `katex.renderToString`.
- Hỗ trợ cuộn ngang nội bộ (`overflow-x-auto`) cho công thức dài (như Navier–Stokes, Tsiolkovsky) trên màn hình `375px` và chặn các macro định nghĩa nguy hiểm (`\def`, `\gdef`, `\edef`, `\xdef`, `\newcommand`, `\renewcommand`, `\providecommand`, `\newenvironment`, `\renewenvironment`, `\futurelet`, `\let`, `\csname`, `\endcsname`, `\verb`, `\catcode`).
- Nạp CSS KaTeX toàn cục trong `src/app/layout.tsx` (`import 'katex/dist/katex.min.css'`).

#### 3. Nhập/Xuất Excel & CSV
- Bộ phân tích, ánh xạ cột và xuất bảng tính thuần TypeScript trong `src/core/excel.ts` (dùng **SheetJS `0.20.3`** từ CDN chính thức).
- Hỗ trợ `.xlsx`, `.xls` và `.csv` (giải mã UTF-8 tường minh qua `TextDecoder('utf-8')`, tự bóc BOM nếu có), tắt `cellFormula`, `cellHTML`, `cellStyles` và đặt `raw: false`.
- Rào chắn kích thước & cấu trúc ZIP: tối đa `10 MB`/file (`MAX_FILE_SIZE_BYTES`), `50` sheet (`MAX_SHEETS_PER_WORKBOOK`), `1.000` mục ZIP (`MAX_ZIP_ENTRIES`), `100 MB` giải nén (`MAX_XLSX_UNCOMPRESSED_BYTES`), `10.000` dòng/sheet (`MAX_ROWS_PER_SHEET`), `100` cột/sheet (`MAX_COLUMNS_PER_SHEET`), `2.000` ký tự/ô (`MAX_CELL_LENGTH`, cắt bớt kèm cảnh báo).
- Giao diện nhập từng bước `src/components/ImportWizard.tsx`: chọn sheet khi file có nhiều sheet, tùy chọn file không tiêu đề, tự động nhận diện cột EN/VI (bao gồm `formula`, `Definition (EN)`, `Meaning (EN)`, `Math`), chỉnh ánh xạ thủ công, xem trước 10 dòng cùng thống kê (`valid`, `invalid`, `duplicate-existing`, `duplicate-in-file`), chính sách trùng lặp (`skip`, `update` bảo toàn SRS, `keep`) và tạo bộ thẻ mới ngay lúc nhập.
- Xuất `.xlsx` qua `GET /api/decks/[id]/export` kèm trung hòa **formula injection** (`sanitizeSpreadsheetCell`), header `Content-Disposition: attachment` đã làm sạch tên file, `X-Content-Type-Options: nosniff` và `Cache-Control: no-store`.

#### 4. Quản lý Bộ thẻ, Thẻ từ & Luồng Học
- Schema thẻ kỹ thuật 12 trường trong `src/core/types.ts`: `term` và `meaningVi` bắt buộc; các trường tùy chọn `ipa`, `pos`, `definitionEn`, `formula`, `example`, `collocations`, `synonyms`, `antonyms`, `notes`, `tags` tự ẩn khi trống.
- 3 chế độ học trong `src/components/StudySession.tsx`: **Thẻ lật tiêu chuẩn** (`standard`), **Thẻ đảo chiều** (`reverse`) và **Điền vào chỗ trống** (`cloze`, dựa trên `src/core/cloze.ts` và `src/components/ClozeText.tsx` có render KaTeX nội tuyến).
- Hỗ trợ phát âm tiếng Anh qua Web Speech API (`src/hooks/useSpeech.ts`, chọn giọng `en-GB`/`en-US`, tự xử lý êm khi trình duyệt không hỗ trợ).
- Bảng điều khiển bộ thẻ `src/components/DeckDashboard.tsx` (tạo, đổi tên, xóa có xác nhận `ConfirmDialog`, xuất `.xlsx`), trình duyệt & lọc thẻ `src/components/CardBrowser.tsx` (tìm kiếm theo thuật ngữ, nghĩa, công thức, `ipa`, `pos`; lọc theo `deckId`, `state`, `leech`, `tag`), và form thêm/sửa thẻ `src/components/CardFormModal.tsx` có khung xem trước KaTeX trực tiếp.
- Thống kê học tập `src/core/stats.ts` và biểu đồ nhiệt 12 tuần (84 ô) SVG thuần `src/components/ReviewHeatmap.tsx` (không dùng thư viện chart).

#### 5. Lưu trữ SQLite & REST API
- Lớp cơ sở dữ liệu `src/server/db.ts`: tự khởi tạo `data/lexicon.db` (đã `.gitignore`), bật `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`, và hàm `migrateLegacySchema()` tự bổ sung cột `formula` cho DB cũ.
- Lớp repository `src/server/repository.ts`: 100% prepared statements có tham số (`?`), mọi thao tác ghi nhiều bước chạy trong giao dịch `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`.
- Bộ helper bảo mật HTTP `src/server/http.ts`: `assertSameOrigin()` chống CSRF trên mọi `POST`/`PATCH`/`DELETE`, `readBodyBytesWithLimit()` đọc luồng theo giới hạn byte thực (chống giả mạo `Content-Length`), `setThemeCookie()` (`HttpOnly`, `SameSite=Lax`, `Secure` theo HTTPS), `makeContentDisposition()` và ẩn toàn bộ stack trace/lỗi SQL thô.
- 18 Route Handler (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`) dưới `src/app/api/`:
  - `GET /api/health`, `GET /api/bootstrap`, `GET /api/stats`
  - `GET/POST /api/decks`, `PATCH/DELETE /api/decks/[id]`, `GET /api/decks/[id]/export`
  - `GET/POST /api/cards`, `PATCH/DELETE /api/cards/[id]`, `POST /api/cards/[id]/reset`
  - `GET /api/study/queue`, `POST /api/study/review`, `POST /api/study/undo`
  - `GET/PATCH /api/settings`
  - `POST /api/import/preview`, `POST /api/import/commit`
  - `GET /api/backup`, `POST /api/backup/restore`, `POST /api/reset-seed`
- Kiểm tra runtime đầu vào tại `src/core/validation.ts` (`parseJsonSafe` chặn `__proto__`/`constructor`/`prototype`, quét độ sâu lặp chống tràn stack).
- Cấu hình HTTP security headers trong `next.config.ts` (`poweredByHeader: false`, `serverExternalPackages: ['xlsx', 'node:sqlite']`, `CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).

#### 6. Sao lưu & Khôi phục
- Xuất bản sao lưu JSON có phiên bản (`SCHEMA_VERSION = 1`) với tên file `aeromech-lexicon-backup-YYYY-MM-DD.json` qua `src/app/api/backup/route.ts` và `src/utils/download.ts`.
- Khôi phục bản sao lưu trong giao dịch SQLite (`POST /api/backup/restore`) kèm giới hạn `MAX_BACKUP_BYTES = 20 MB`, kiểm tra chặt bất biến SRS/khóa ngoại/giới hạn bản ghi (`1.000` bộ thẻ, `50.000` thẻ, `200.000` nhật ký ôn) và đồng bộ lại cookie giao diện SSR `lexicon_theme`.
- Chức năng khôi phục dữ liệu mẫu mặc định (`POST /api/reset-seed`) và hộp thoại cài đặt `src/components/SettingsModal.tsx` (giới hạn thẻ mới/ôn tập mỗi ngày, giọng đọc, giao diện sáng/tối/hệ thống, chế độ học mặc định).

#### 7. UI/UX Editorial Scholarly Studio & Accessibility
- Hệ thống design token sáng/tối trong `src/app/globals.css` (Tailwind CSS v4: `@import "tailwindcss"`, `@custom-variant dark`, `@theme inline`).
- Đọc cookie `lexicon_theme` phía server (`await cookies()`) trong `src/app/layout.tsx` để gắn sẵn `class="dark"` lên `<html>` lúc SSR — không FOUC, không inline `<script>`, không dùng `localStorage`.
- Giao diện chính `src/components/LexiconApp.tsx` bọc toàn bộ bằng `<MotionConfig reducedMotion="user">`, cùng `src/components/AppHeader.tsx`, `src/components/ConfirmDialog.tsx` (dựa trên shadcn `AlertDialog`, không dùng `window.confirm`), `src/components/ToastHost.tsx` và `src/hooks/useLexiconApi.ts`.
- 14 primitive shadcn/ui (Radix UI) trong `src/components/ui/`: `alert-dialog.tsx`, `badge.tsx`, `button.tsx`, `card.tsx`, `dialog.tsx`, `input.tsx`, `label.tsx`, `progress.tsx`, `radio-group.tsx`, `select.tsx`, `separator.tsx`, `switch.tsx`, `table.tsx`, `textarea.tsx` (dùng helper `cn()` tại `src/lib/utils.ts`).
- Phông chữ học thuật Google Fonts qua thẻ `<link>` an toàn khi offline: `Lora`, `Be Vietnam Pro`, `Inter`, `Noto Sans`, `JetBrains Mono`.
- Phím tắt khi học (`Space`/`Enter` lật thẻ, `1`–`4` đánh giá, `Z`/`Ctrl+Z`/`Cmd+Z` hoàn tác, `A` phát âm có khóa lộ đáp án, `Esc` đóng/thoát) và chặn xung đột khi đang gõ form hoặc mở dialog.
- Chỉ dùng `lucide-react` cho icon UI (không dùng emoji làm icon cấu trúc).

#### 8. Dữ liệu mẫu & Kiểm thử tự động
- Dữ liệu seed mặc định trong `src/core/seed.ts`: 2 bộ thẻ Cơ khí – Hàng không gồm **16 thẻ** giàu công thức LaTeX, ký hiệu SI/Imperial và câu ví dụ `{{cloze}}`:
  - `Khí động học & Cơ học bay` (`ME3041`, 8 thẻ)
  - `Nhiệt động lực học & Lực đẩy` (`TE5830`, 8 thẻ)
- Script sinh file mẫu `scripts/generate-sample-xlsx.mjs` tạo `public/mau-tu-vung-co-khi-hang-khong.xlsx` (`39.652` bytes, 2 sheet: `Cơ khí & Khí động học` 15 dòng và `Propulsion & Structures` 10 dòng, tổng **25 mục từ hợp lệ**, 12 cột mỗi sheet, 0 công thức thực thi, `vba: false`).
- Bộ kiểm thử tự động **11 file / 88 test** bằng Vitest trong `tests/`: `math.test.ts` (5), `cloze.test.ts` (5), `stats.test.ts` (3), `srs.test.ts` (6), `validation.test.ts` (4), `http.test.ts` (2), `repository.test.ts` (5), `excel.test.ts` (8), `edge-cases.test.ts` (32), `fixes-regression.test.ts` (12), `api-integration.test.ts` (6).

---

### Changed (Chuyển đổi & Cập nhật kiến trúc)

Theo đúng lịch sử `git log` của kho mã:

1. **Khởi tạo đặc tả Vite SPA → Quy trình 7 subagent** (`21186d2` → `bdf2669` → `387fc01`): khởi điểm tài liệu thiết kế *Lexicon — Chuyên Anh SRS* dạng SPA client-side (Vite + React), sau đó mở rộng quy trình từ 5 lên 7 subagent (thêm `tester` và `security-auditor`).
2. **Chuyển sang Fullstack Next.js 15 + SQLite cục bộ** (`c64e7b6`): đổi kiến trúc sang Next.js 15 App Router kèm `node:sqlite` (`DatabaseSync`), loại bỏ hoàn toàn yêu cầu phụ thuộc `localStorage` cho dữ liệu học tập.
3. **Nâng cấp stack lên Next.js `16.5.3` + React `19.3.1` + Tailwind v4 + shadcn/ui + Framer Motion** (`b79ea3e` → `ef9c3eb` → `80d2f8f`): chốt `next@16.5.3`, `react@19.3.1`, `@tailwindcss/postcss`, các component Radix shadcn/ui và `<MotionConfig reducedMotion="user">`.
4. **Chuyển đổi nghiệp vụ sang AeroMech Lexicon (Cơ khí – Hàng không)** (`e1775e2` → `0e87297` → `1ad013c`): thay trường `wordFamily` bằng `formula` (LaTeX/KaTeX), nâng cấp `xlsx` từ bản npm `0.18.5` lên tarball chính thức `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, cài đặt `katex@0.19.1` & `@types/katex`, thay file mẫu cũ bằng `public/mau-tu-vung-co-khi-hang-khong.xlsx`, chuẩn hóa tài liệu `AGENTS.md` sang tiếng Việt và hoàn thiện bản dựng đầu tiên.
5. **Chu kỳ kiểm thử, kiểm toán 2 vòng & kiểm chứng E2E thực tế** (`89580d8` → `b034189` → `0db3630` → `56a56f5` → `1c9c92b`): bổ sung 38 bài test QA/API, phát hành báo cáo Kiểm thử / Review 1 / Bảo mật / Review 2, vá các phát hiện ưu tiên, xóa component thừa `src/components/ui/tabs.tsx` và khắc phục lỗi nhận diện `RepositoryError` xuyên chunk Turbopack phát hiện khi chạy E2E trực tiếp.

---

### Fixed (Sửa lỗi qua Kiểm thử, Review vòng 1, Bảo mật & Review vòng 2)

#### A. Từ Kiểm thử (`docs/TEST_REPORT.md` — `T-01..T-06`)
- **`T-01` (P1) — Đã sửa** (`b034189`): Thêm `migrateLegacySchema()` trong `src/server/db.ts` để tự `ALTER TABLE cards ADD COLUMN formula TEXT NOT NULL DEFAULT ''` khi mở DB cũ; bọc khởi tạo `db` trong `try/catch` đóng handle khi lỗi ở cả `db.ts` và `src/server/repository.ts` (tránh lỗi `EBUSY` trên Windows).
- **`T-02` (P2) — Đã sửa** (`b034189`): Thay regex `{{...}}` bằng bộ quét tuyến tính theo độ sâu dấu ngoặc `{...}` trong `src/core/cloze.ts`, hỗ trợ `{{cloze}}` chứa công thức LaTeX như `\frac{1}{2}`.
- **`T-03` (P2) — Đã sửa** (`b034189`): Xử lý cặp `\\` trước khi kiểm tra `\$` trong `src/core/math.ts` để `\\$x$` vẫn mở toán nội tuyến đúng cách.
- **`T-04` (P2) — Đã sửa** (`b034189`): Render các phân đoạn không bị che (và chỗ trống đã mở) qua `<MathText />` trong `src/components/ClozeText.tsx`.
- **`T-05` (P3) — Đã sửa** (`b034189`): Kiểm tra `Object.hasOwn(workbook.Sheets, sheetName)` trong `src/core/excel.ts`.
- **`T-06` (P3) — Đã sửa** (`b034189`): Đồng nhất kiểm tra trong `src/core/validation.ts`: từ chối `description` không phải chuỗi ở `validateDeckCreate`, từ chối `state === 'review'` với `intervalDays < 1` hoặc `> 3650` ở chế độ strict, và chấp nhận `settings: {}` trong backup bằng giá trị mặc định.

#### B. Từ Review vòng 1 (`docs/REVIEW_ROUND_1.md` — `R1-01..R1-15`)
- **`R1-01` (P1) — Đã sửa** (`b034189`): Migration cột `formula` và đóng handle lỗi (trùng `T-01`).
- **`R1-02` (P1) — Đã sửa** (`b034189`): Khóa phím tắt `A` và đồng nhất điều kiện hiển thị nút loa ở `src/components/StudySession.tsx` (`effectiveMode === 'standard' || revealed`), không còn làm lộ đáp án ở chế độ `reverse`/`cloze`.
- **`R1-03` (P2) — Đã sửa** (`b034189`): Render KaTeX nội tuyến trong `src/components/ClozeText.tsx` (trùng `T-04`).
- **`R1-04` (P2) — Đã sửa** (`b034189`): Ẩn gợi ý `meaningVi` ở chế độ Cloze sau nút bật/tắt `aria-expanded` (*Hiện gợi ý nghĩa* / *Ẩn gợi ý nghĩa*) và hiển thị đầy đủ `definitionEn` (qua `<MathText />`) sau khi lật đáp án.
- **`R1-05` (P2) — Đã sửa** (`b034189`): Đồng bộ cookie `lexicon_theme` trong `src/app/api/backup/restore/route.ts` để tránh FOUC sau khi khôi phục backup có theme khác.
- **`R1-06` (P2) — Đã sửa** (`b034189`): Sửa quy tắc `autoMapColumns` trong `src/core/excel.ts` để ánh xạ đúng `Meaning (EN)` / `Definition (EN)` sang `definitionEn` thay vì `meaningVi`.
- **`R1-07` (P2) — Đã sửa** (`b034189`): Theo dõi `resolvedTheme` theo `matchMedia('(prefers-color-scheme: dark)')` trong `src/hooks/useLexiconApi.ts` và truyền xuống `LexiconApp.tsx` / `AppHeader.tsx` để nút đổi sáng/tối hoạt động đúng khi `theme === 'system'`.
- **`R1-08` (P2) — Đã sửa** (`b034189`): Thêm `AbortController` và bộ đếm `reqIdRef` trong `src/components/CardBrowser.tsx` để loại bỏ race condition khi đổi bộ lọc nhanh.
- **`R1-09` (P2) — Đã sửa** (`b034189`): Vô hiệu hóa Undo đối với thẻ vừa `resetCardProgress` (giữ nguyên `review_logs` cho thống kê/heatmap) và kiểm tra `options.logId` là log mới nhất của thẻ trong `src/server/repository.ts`.
- **`R1-10` (P2) — Đã sửa** (`b034189`): Gỡ `aria-label` thừa trên `<span>` generic trong `src/components/MathText.tsx` để trình đọc màn hình sử dụng trực tiếp cây `.katex-mathml`.
- **`R1-11` (P2) — Đã sửa** (`b034189`): Điều chỉnh màu light-mode `--rating-hard` (`#92400e`) và `--rating-good` (`#166534`) trong `src/app/globals.css`, nâng tương phản trên `--bg-subtle` vượt chuẩn WCAG AA (`>= 6.0:1`).
- **`R1-12` (P3) — Sửa một phần** (`b034189`, `56a56f5`): Đã truyền `sheetRows: MAX_ROWS_PER_SHEET + 1` và kiểm tra `!fullref`/`!ref` trước `sheet_to_json` trong `src/core/excel.ts`, đồng thời ghi rõ thông báo giới hạn dòng *"bao gồm dòng tiêu đề nếu có"*.
- **`R1-13` (P3) — Đã sửa** (`b034189`): Thêm alias `/\bmath\b/` cho cột `formula` (`src/core/excel.ts`) và bổ sung `ipa`, `pos` vào bộ lọc tìm kiếm `listCards` (`src/server/repository.ts`).
- **`R1-14` (P3) — Hoãn (Chấp nhận)**: Các tinh chỉnh nhỏ về nội dung seed `entropy`, hiển thị snippet `formula` trong `CardBrowser` và cột xem trước `formula` trong `ImportWizard`.
- **`R1-15` (P3) — Sửa một phần** (`b034189`): Đã dùng `MAX_BACKUP_BYTES` ở `SettingsModal.tsx`, bỏ gọi lặp `listAllRawCards()` trong `getBootstrap`, trả `400` khi `deckId: '__new__'` kèm `newDeckName` rỗng ở `src/app/api/import/commit/route.ts`, và bọc `useMemo` cho `deckNamesById` ở `CardBrowser.tsx`. Còn lại một số ghi chú tài liệu/hiển thị nhỏ trong mục giới hạn.

#### C. Từ Kiểm toán Bảo mật (`docs/SECURITY_AUDIT.md` — `S-01..S-10`)
- **`S-01` (Medium) — Đã gia cố sâu qua 2 đợt** (`b034189`, `56a56f5`): Giới hạn `50` sheet, `1.000` mục ZIP, `100 MB` giải nén, `sheetRows`, kiểm tra `!fullref`/`!ref` trước `sheet_to_json`, và gia cố thêm biên EOCD/CD/disk/Local File Header trong `R2-01` (`src/core/excel.ts`).
- **`S-02` (Medium) — Đã sửa** (`b034189`): Viết lại `hasDangerousObjectKey()` theo dạng lặp kèm stack, `WeakSet` chống chu trình và giới hạn độ sâu `MAX_OBJECT_DEPTH = 32` trong `src/core/validation.ts` (payload JSON sâu 6.000 tầng trả về HTTP `400` sạch thay vì `RangeError`).
- **`S-03` (Medium) — Hoãn (Chấp nhận)**: `Content-Security-Policy` production vẫn giữ `'unsafe-inline'` trong `script-src` để tương thích cơ chế hydration mặc định của Next.js 16 (chưa thêm nonce qua `proxy.ts` và chưa thêm header `COOP`/`CORP`).
- **`S-04` (Low) — Hoãn (Chấp nhận)**: Cảnh báo bảo mật từ `npm audit` chỉ nằm ở nhóm công cụ dev (`vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`; production có **0** lỗ hổng).
- **`S-05` (Low) — Đã sửa phần chặn macro & gia cố thêm** (`b034189`, `56a56f5`): Hạ `MAX_KATEX_EXPAND = 100` và chặn `\def`, `\gdef`, `\edef`, `\xdef`, `\newcommand`, `\renewcommand`, `\providecommand`, `\newenvironment`, `\renewenvironment`, `\futurelet`, `\let`, `\csname`, `\endcsname`, `\verb`, `\catcode` trong `src/core/math.ts` (ghi chú còn lại về biểu thức ma trận không macro được nêu ở mục giới hạn).
- **`S-06` (Low) — Sửa một phần** (`b034189`): Đã dùng `Object.hasOwn(workbook.Sheets, sheetName)` trong `src/core/excel.ts` (chặn khóa prototype kế thừa; chưa kèm kiểm tra tường minh `FORBIDDEN_KEYS.has(sheetName)`, song `sheets` được lưu bằng `Map` nên không gây prototype pollution).
- **`S-07` (Low) — Đã sửa** (`b034189`, hoàn thiện `56a56f5`): Cookie `lexicon_theme` đặt `httpOnly: true`, `sameSite: 'lax'` và `secure` theo HTTPS tại `src/server/http.ts` (đã siết chỉ tin `x-forwarded-proto` khi `TRUST_PROXY=1`).
- **`S-08` (Low) — Đã sửa** (`b034189`): Mở rộng `sanitizeSpreadsheetCell()` trong `src/core/excel.ts` chặn thêm `\n`, `\u0000-\u001f`, `\u200b-\u200f`, `\ufeff` và các ký tự toán fullwidth `＝ ＋ － ＠ −`.
- **`S-09` (Low) — Hoãn (Chấp nhận)**: `assertSameOrigin()` cho phép yêu cầu CLI không có cả `Origin` lẫn `Sec-Fetch-Site` và trường hợp `same-site` thiếu `Origin` phù hợp mô hình chạy cục bộ đơn người dùng.
- **`S-10` (Info) — Sửa một phần** (`b034189`): Đã giữ đuôi `.xlsx` và gộp `..` khi cắt tên file dài (`src/server/http.ts`), thêm trần `1.000` decks / `50.000` cards / `200.000` logs cho backup (`src/core/validation.ts`), và giới hạn độ dài `sheetNameRaw <= 200` (`src/app/api/import/commit/route.ts`).

#### D. Từ Review Đối kháng vòng 2 (`docs/REVIEW_ROUND_2.md` — `R2-01..R2-09`)
Đã đối chiếu trực tiếp với diff commit `56a56f5` và mã nguồn hiện hành trong `src/`:

- **`R2-01` (P2) — Đã sửa** (`56a56f5`): Siết chặt `validateXlsxZipBounds()` trong `src/core/excel.ts` — xác minh EOCD theo `commentLen`, kiểm tra `diskNumber === 0`/`cdStartDisk === 0`/`diskEntries === entryCount`, biên `cdOffset + cdSize <= eocdOffset`, biên từng bản ghi CD, chữ ký và đối chiếu `uncompressedSize` với Local File Header (kể cả cờ data descriptor `0x08`).
- **`R2-02` (P2) — Đã sửa** (`56a56f5`): Đặt `errorColor: 'var(--rating-again)'` trong `src/components/MathText.tsx` để lỗi cú pháp KaTeX đạt tương phản chuẩn ở cả chế độ sáng và tối.
- **`R2-03` (P2) — Đã sửa** (`56a56f5`): Gỡ `opacity-60` trên dòng thẻ tạm dừng trong `src/components/CardBrowser.tsx`, thay bằng `bg-subtle/40` và chữ nghiêng `italic text-muted` cho tên thuật ngữ để giữ đủ độ tương phản WCAG AA trên mọi badge/chữ phụ.
- **`R2-04` (P2) — Đã sửa** (`56a56f5`): Thêm `flex-wrap` vào thanh tóm tắt bộ lọc (`src/components/CardBrowser.tsx`) và `min-w-0` vào `<form>`/khung xem trước KaTeX (`src/components/CardFormModal.tsx`) cũng như ô ánh xạ cột (`src/components/ImportWizard.tsx`) nhằm chống tràn ngang ở `375px`.
- **`R2-05` (P2) — Đã sửa** (`56a56f5`): Đổi `placeholder:text-muted/70` thành `placeholder:text-muted` tại `src/components/ui/input.tsx` và `src/components/ui/textarea.tsx`; đổi `--color-destructive-foreground` sang `var(--accent-contrast)` trong `src/app/globals.css`.
- **`R2-06` (P3) — Sửa một phần** (`56a56f5`):
  - *Đã sửa*: `src/core/cloze.ts` tiếp tục quét qua cặp `{{` lẻ để vẫn nhận diện `{{cloze}}` hợp lệ phía sau; `src/core/excel.ts` làm rõ thông báo giới hạn dòng tính cả tiêu đề; `src/server/repository.ts` đổi sắp xếp tìm log Undo mới nhất sang `ORDER BY r2.rowid DESC` / `ORDER BY rl.rowid DESC` (an toàn ngay cả khi đồng hồ NTP lùi ngược).
  - *Giữ theo thiết kế an toàn*: ô công thức bị chèn dấu `'` khi xuất (ví dụ `=1/2*rho*v^2` → `'=1/2*rho*v^2`) vẫn giữ nguyên dấu `'` khi nhập lại để tránh tự ý cắt dữ liệu văn bản thật.
- **`R2-07` (P3) — Đã sửa** (`56a56f5`): `isHttpsRequest()` trong `src/server/http.ts` chỉ đọc header `x-forwarded-proto` khi `process.env.TRUST_PROXY === '1'`, tránh bị giả mạo header làm rơi cookie trên HTTP cục bộ.
- **`R2-08` (P3) — Chưa áp dụng (mục hoãn nhỏ)**: Bốn tệp liên quan (`StudySession.tsx`, `useLexiconApi.ts`, `validation.ts`) không thay đổi trong `56a56f5`: nhóm tab chọn chế độ học chưa hỗ trợ phím mũi tên `ArrowLeft`/`ArrowRight`, timer tự tải lại thẻ learning chưa có `inFlightRef`, `window.setTimeout` của toast chưa hủy khi unmount, và `reviewLogs.newIntervalDays` trong backup chưa giới hạn trên `MAX_INTERVAL_DAYS`.
- **`R2-09` (P3) — Sửa một phần** (`56a56f5`): Đã xóa component không dùng `src/components/ui/tabs.tsx` (giảm từ 15 còn 14 primitive UI). Hai ghi chú đối xứng nhỏ chưa thay đổi: `tokenizeMathText('\\\\$x$')` trong `src/core/math.ts` vẫn giữ `'\\\\'` trong đoạn văn bản và `src/core/excel.ts` chưa kiểm tra kèm `FORBIDDEN_KEYS.has(sheetName)` cạnh `Object.hasOwn`.

#### E. Từ Kiểm chứng E2E trực tiếp (Live Production Next.js 16 Turbopack)
- **Lỗi `instanceof RepositoryError` xuyên chunk Turbopack (`1c9c92b`) — Đã sửa**: Trong bản build production Next.js `16.5.3` (Turbopack), `instanceof RepositoryError` không khớp khi instance `globalThis.__lexiconRepository` ném lỗi từ chunk khác, khiến các mã lỗi `400`/`404` ở 4 route (`src/app/api/cards/route.ts`, `src/app/api/cards/[id]/route.ts`, `src/app/api/import/commit/route.ts`, `src/app/api/study/queue/route.ts`) bị chuyển thành `500`. Đã xuất type guard `isRepositoryError(err)` tại `src/server/repository.ts` và cập nhật cả 4 route sử dụng guard này.

---

### Known Limitations & Deferred Notes (Giới hạn hiện tại & Mục hoãn)

- **Triển khai cục bộ đơn người dùng**: Không có xác thực người dùng, đồng bộ đám mây hay phân quyền; SQLite (`data/lexicon.db`) phù hợp chạy nội bộ (`localhost`). Khi chạy qua Node 22 có thể hiện cảnh báo vô hại `ExperimentalWarning: SQLite is an experimental feature`.
- **Phát âm (Web Speech API)**: Phụ thuộc hoàn toàn vào danh sách giọng đọc tiếng Anh được cài sẵn trên hệ điều hành/trình duyệt; ứng dụng sẽ thông báo/xử lý êm nếu không hỗ trợ.
- **Bảo mật CSP & Reverse Proxy (`S-03`, `S-09`)**: `script-src` production giữ `'unsafe-inline'` cho hydration Next.js 16 (nên bổ sung nonce qua `src/proxy.ts` và header `COOP`/`CORP` nếu triển khai công khai); `assertSameOrigin()` cho phép CLI không gửi `Origin`/`Sec-Fetch-Site`.
- **Phụ thuộc dev (`S-04`)**: `npm audit` báo 3 gói `dev: true` (`vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`). Không ảnh hưởng runtime production (`npm audit --omit=dev`: 0 lỗ hổng); có thể nâng cấp major `vitest` trong đợt bảo trì công cụ riêng.
- **KaTeX & tải phông chữ (`S-05`, `S-10`)**: Biểu thức ma trận/mảng không dùng macro vẫn có thể mở rộng DOM ở mức thấp trong ngưỡng 500 ký tự; Google Fonts dùng thẻ `<link>` ngoài kèm font hệ thống dự phòng khi offline (chưa self-host `.woff2`). Upload multipart peak khoảng ~3× dung lượng tệp (~30 MB cho tệp 10 MB).
- **Kiểm tra trực quan tự động trên Chrome DevTools**: Chưa thực hiện được kết nối Chrome DevTools tương tác do máy chưa bật remote debugging tại `chrome://inspect/#remote-debugging` (luồng SSR/HTTP/API và header đã được kiểm chứng đầy đủ bằng E2E trực tiếp).
- **Tinh chỉnh nhỏ còn lại (`R1-14`, `R1-15`, `R2-06`, `R2-08`, `R2-09`)**:
  - `entropy` trong `src/core/seed.ts` còn từ `'entropy'` ở đầu `meaningVi`; `CardBrowser` chỉ hiện badge `Công thức`; bảng xem trước `ImportWizard` chưa hiển thị cột `formula`.
  - Tên ký hiệu mô tả trong `docs/PLAN.md` §4B còn dùng tên dự kiến cũ; `planImportCommit` cập nhật bản ghi trùng cuối cùng nếu DB đã có nhiều bản trùng từ chế độ `keep`; `FormulaBlock` chưa tự chuyển chuỗi trộn `$a$ + $b$` sang `MathText`.
  - Ô có công thức nguy hiểm bị thêm `'` lúc xuất sẽ giữ nguyên `'` khi nhập lại (đánh đổi an toàn chống formula injection); dòng tiêu đề tính chung trong giới hạn `10.000` dòng/sheet.
  - Các mục nhỏ `R2-08` (điều hướng mũi tên `tablist`, `inFlightRef` cho timer học, cleanup toast timeout, trần `MAX_INTERVAL_DAYS` cho `reviewLogs.newIntervalDays`) và 2 ghi chú đối xứng của `R2-09` (`tokenizeMathText` xuất `'\\\\'`, `FORBIDDEN_KEYS.has(sheetName)` trong `excel.ts`).

---

### Verification (Kiểm chứng thực tế)

> **Lưu ý minh bạch**: Mọi kết quả được tách rõ giữa lệnh **chạy trực tiếp bởi `changelog-writer`** (tại `56a56f5`), **kết quả xác nhận sau bản vá `1c9c92b` từ Project Owner** và **kết quả trích dẫn từ báo cáo vòng trước**.

#### A. Lệnh chạy trực tiếp bởi `changelog-writer` (PowerShell 5.1, tại commit `56a56f5`)

| Lệnh | Exit code | Kết quả thực tế |
|------|-----------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **`0`** | Không có lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **`0`** | **11/11 test files passed, 88/88 tests passed**, thời lượng **`992ms`**. |

Chi tiết 88 bài test từ đầu ra `vitest run`:
- `tests/math.test.ts`: 5 passed
- `tests/cloze.test.ts`: 5 passed
- `tests/stats.test.ts`: 3 passed
- `tests/srs.test.ts`: 6 passed
- `tests/validation.test.ts`: 4 passed
- `tests/http.test.ts`: 2 passed
- `tests/repository.test.ts`: 5 passed
- `tests/excel.test.ts`: 8 passed
- `tests/edge-cases.test.ts`: 32 passed
- `tests/fixes-regression.test.ts`: 12 passed *(tăng từ 8 lên 12 sau commit `56a56f5`)*
- `tests/api-integration.test.ts`: 6 passed

Kiểm tra nhanh tài nguyên đĩa: `public/mau-tu-vung-co-khi-hang-khong.xlsx` tồn tại (`39.652` bytes), `src/app/api/` gồm `18` Route Handler, `src/components/ui/` gồm `14` primitive (đã gỡ `tabs.tsx`).

#### B. Kết quả kiểm chứng sau commit `1c9c92b` (do Project Owner chạy & báo cáo)

| Hạng mục | Exit code / Kết quả | Chi tiết xác nhận |
|----------|---------------------|-------------------|
| `npm run typecheck` | **`0`** | Không có lỗi TypeScript. |
| `npm test` | **`0`** | **11/11 test files, 88/88 tests passed**, thời lượng **`1.27s`**. |
| `npm run build` | **`0`** | Next.js `16.5.3` (Turbopack), **20 dynamic routes**. |
| Live HTTP/API E2E (`http://127.0.0.1:3000`) | **28/28 checks PASSED** | SSR `200` + đủ 5 security headers, `/api/health`, `/api/bootstrap`, `/api/cards`, file mẫu `.xlsx` `200` & file cũ `404`, CSRF `403`, JSON sâu 6.000 tầng `400`, CRUD bộ thẻ, CRUD thẻ + tìm kiếm theo `formula`, học/đánh giá & Undo bền vững, `import/preview`, `import/commit` `sheetName` không hợp lệ → `400`, `import/commit` 15 dòng → `200`, xuất `.xlsx`, sao lưu JSON, cookie `lexicon_theme=dark; HttpOnly; SameSite=lax` + SSR `<html class="dark">`, dọn dữ liệu về lại 2 bộ thẻ / 16 thẻ / 0 lượt ôn. |
| Kiểm tra trực quan Chrome DevTools | *Không thể kết nối* | Chrome chưa bật remote debugging tại `chrome://inspect/#remote-debugging`. |

#### C. Kết quả trích dẫn từ báo cáo bảo mật đã lưu (không chạy lại ở bước changelog)

| Lệnh | Nguồn trích dẫn | Exit code | Kết quả ghi nhận |
|------|-----------------|-----------|------------------|
| `npm audit --omit=dev` | `docs/SECURITY_AUDIT.md` | **`0`** | **0 lỗ hổng** trên 74 production packages. |
| `npm audit` (tất cả) | `docs/SECURITY_AUDIT.md` | **`1`** | 3 gói `dev: true` bị ảnh hưởng (`vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`). |

---

### Tài liệu & Quy trình 7 Subagent

Toàn bộ tài liệu quy tắc, kiến trúc và biên bản kiểm chứng nằm trong kho mã:

- [`AGENTS.md`](AGENTS.md) — Quy tắc kiến trúc fullstack, nghiệp vụ Cơ khí – Hàng không, KaTeX, SRS, bảo mật và quy trình 7 subagent.
- [`docs/PLAN.md`](docs/PLAN.md) — Thiết kế chi tiết, lược đồ dữ liệu, hợp đồng API và ma trận test.
- [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) — Báo cáo kiểm thử (`tester`, phát hiện `T-01..T-06`).
- [`docs/REVIEW_ROUND_1.md`](docs/REVIEW_ROUND_1.md) — Báo cáo review vòng 1 (`reviewer-1`, phát hiện `R1-01..R1-15`).
- [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md) — Báo cáo kiểm toán bảo mật (`security-auditor`, phát hiện `S-01..S-10`).
- [`docs/REVIEW_ROUND_2.md`](docs/REVIEW_ROUND_2.md) — Báo cáo review đối kháng vòng 2 (`reviewer-2`, xác nhận vá vòng 1 và phát hiện `R2-01..R2-09`).
- [`public/mau-tu-vung-co-khi-hang-khong.xlsx`](public/mau-tu-vung-co-khi-hang-khong.xlsx) — Workbook Excel mẫu tải về trực tiếp (2 sheet, 25 thuật ngữ Cơ khí & Hàng không kèm công thức LaTeX).
