---
description: "Quy tắc dự án fullstack Next.js, nghiệp vụ từ vựng Cơ khí – Hàng không, SRS, nhập/xuất Excel, lưu trữ SQLite, bảo mật, UI/UX và quy trình 7 subagent cho TechLex."
---

# AGENTS.md — Quy tắc dự án TechLex

Thư mục gốc (Workspace root): `AeroMech Lexicon` (tên thư mục hiện tại trên ổ đĩa).
Định danh ứng dụng: **TechLex** (ứng dụng web flashcard ôn tập ngắt quãng kiểu Anki, chạy **Fullstack Next.js App Router** dành cho người học tiếng Anh chuyên ngành Cơ khí & Hàng không – Vũ trụ, hỗ trợ nhập/xuất từ vựng `.xlsx`/`.xls`/`.csv` phía server và lưu trữ SQLite cục bộ).

Cả 7 subagent (`planner`, `coder`, `tester`, `reviewer-1`, `reviewer-2`, `security-auditor`, `changelog-writer`) BẮT BUỘC đọc và tuân thủ nghiêm ngặt các quy tắc dưới đây.

---

## 1. Ràng buộc Kiến trúc & Tech Stack

- **Stack**: **Next.js 16 (`16.5.3`, App Router)** + React 19 (`19.3.1`) + TypeScript (`strict: true`) + **Tailwind CSS v4 (`@tailwindcss/postcss`)** + **shadcn/ui (Radix UI + `class-variance-authority` + `clsx` + `tailwind-merge`)** + **Framer Motion** + **SheetJS (`xlsx` cài từ tarball chính thức tại `cdn.sheetjs.com`, KHÔNG dùng bản cũ `0.18.5` trên npm)** + `lucide-react` + **SQLite qua module có sẵn `node:sqlite` trên Node 22.13+** (`DatabaseSync`, không cần Docker, không cần biên dịch native hay DB ngoài) + Vitest.
  - Tuân thủ chặt quy ước Next.js 16: `params` / `searchParams` / `cookies()` / `headers()` dạng async, khai báo `serverExternalPackages: ['xlsx', 'node:sqlite']` trong `next.config.ts`, và dùng `proxy.ts` (không dùng `middleware.ts` cũ) nếu cần chặn/xử lý request.
  - **Tailwind CSS v4**: Dùng `@import "tailwindcss";`, `@custom-variant dark (&:where(.dark, .dark *));`, và `@theme inline` trong `src/app/globals.css` cùng `@tailwindcss/postcss` trong `postcss.config.mjs` (không dùng `tailwind.config.js` cũ).
  - **shadcn/ui**: Duy trì `components.json`, `src/lib/utils.ts` (`cn()`), và các component dùng Radix UI trong `src/components/ui/*`. Dùng `Dialog` / `AlertDialog` của shadcn thay cho modal tự viết hoặc `window.confirm`.
  - **Framer Motion**: Bọc toàn bộ ứng dụng bằng `<MotionConfig reducedMotion="user">` để tôn trọng cài đặt giảm chuyển động của hệ điều hành; giữ hiệu ứng gọn gàng, tinh tế.
- **Chạy ngay không cần cấu hình (Zero-Config Local Fullstack)**: Chạy trực tiếp bằng `npm run dev` hoặc `npm run build && npm start` — không cần đăng nhập, không cần API key ngoài, không cần Docker. File SQLite đặt tại `data/lexicon.db` (đã thêm vào `.gitignore`, chế độ WAL, bật `foreign_keys = ON`, tự động tạo và nạp dữ liệu mẫu ở lần chạy đầu tiên). Hỗ trợ phát âm tiếng Anh qua Web Speech API (`speechSynthesis`) và xử lý êm nếu trình duyệt không hỗ trợ.
- **Tối giản phụ thuộc**: Không cài thêm state manager nặng, ORM hay thư viện biểu đồ lớn. Dùng Server/Client Components của Next.js + React hooks + module TypeScript thuần (`src/core/`) + lớp repository SQLite gọn nhẹ (`src/server/`) + Tailwind v4 + shadcn/ui + Framer Motion + SVG thuần (cho heatmap lịch sử ôn tập).
- **Phân tách trách nhiệm (Separation of Concerns)**:
  - `src/app/` — Next.js App Router: `layout.tsx`, `page.tsx` (Server Component nạp dữ liệu ban đầu), `globals.css`, và các REST Route Handlers trong `src/app/api/**`.
  - `src/core/` — Logic nghiệp vụ thuần bằng TypeScript (types, thuật toán SM-2 SRS, bộ đọc/ánh xạ cột `.xlsx`/`.csv`, xử lý trùng lặp, chống formula injection cho CSV/XLSX, helper chuẩn hóa văn bản/danh sách `text.ts`, chấm điểm gõ từ, thống kê, kiểm tra dữ liệu đầu vào runtime, dữ liệu mẫu). **Tuyệt đối không import React, DOM, `next/*` hay `node:sqlite`** trong `src/core/`.
  - `src/server/` — Lớp lưu trữ và helper HTTP chỉ chạy trên server (`db.ts`, `repository.ts`, `http.ts`). Giữ `node:sqlite` hoàn toàn ở phía server (`serverExternalPackages` trong `next.config.ts`). Thiết kế `repository.ts` gọn sạch để sau này có thể chuyển từ SQLite sang Postgres/Turso dễ dàng.
  - `src/lib/` — Helper nhỏ cho UI (`utils.ts` xuất hàm `cn()` cho shadcn/ui).
  - `src/components/ui/` — Các primitive Radix-backed của shadcn/ui (`button.tsx`, `card.tsx`, `dialog.tsx`, `alert-dialog.tsx`, `tabs.tsx`, `select.tsx`, `radio-group.tsx`, `switch.tsx`, `badge.tsx`, `input.tsx`, `textarea.tsx`, `label.tsx`, `progress.tsx`, `separator.tsx`, `table.tsx`, ...).
  - `src/components/` — Các component UI chuyên biệt (chỉ gắn `'use client'` khi cần tương tác/hooks).
  - `src/hooks/` — Các hook phía client gọn gàng (`useLexiconApi`, `useSpeech`, ...).
  - `src/utils/` — Helper dùng chung nhỏ (ví dụ: hàm tải file an toàn trên trình duyệt).
  - `tests/` — Kiểm thử unit & integration bằng Vitest bao phủ toàn bộ `src/core/`, `src/server/repository.ts` (dùng SQLite `:memory:`), cùng các bài test API và luồng nhập/xuất Excel.
  - `docs/` — `PLAN.md`, `TEST_REPORT.md`, `REVIEW_ROUND_1.md`, `REVIEW_ROUND_2.md`, `SECURITY_AUDIT.md`.
  - `changes/` — Nhật ký gọn từng đợt thay đổi theo thời gian (`changes/YYYY-MM-DD-<mo-ta-ngan>.md`, ~25–40 dòng / 4 mục ngắn, xem `changes/README.md`).
  - `CHANGELOG.md` — Nhật ký thay đổi hướng người dùng theo Keep a Changelog (bullet ngắn + link tới `changes/*.md`), do `changelog-writer` cập nhật.
- **Không dùng `any`, không comment tắt lỗi**: Tránh dùng `any`, `@ts-ignore` và ép kiểu thiếu kiểm tra (`as unknown as X`). Kiểm tra toàn bộ dữ liệu chưa tin cậy (JSON request, query params, file bảng tính tải lên, bản sao lưu JSON, dòng dữ liệu từ DB) bằng các hàm guard ở runtime.
- **Font an toàn khi offline**: Không dùng cách tải font lúc build dễ gây lỗi khi mất mạng (dùng thẻ `<link>` tới Google Fonts trong `layout.tsx` kèm font hệ thống dự phòng).

---

## 2. Quy tắc Nghiệp vụ Từ vựng Cơ khí – Hàng không

Mỗi thẻ từ hỗ trợ đầy đủ các trường học thuật kỹ thuật (chỉ `term` và `meaningVi` là bắt buộc khi tạo/nhập; các trường khác là tùy chọn và tự động ẩn trên giao diện nếu để trống):

| Trường | Key | Mục đích |
|--------|-----|----------|
| Thuật ngữ / Cụm từ | `term` | Thuật ngữ kỹ thuật, đại lượng vật lý, bộ phận hoặc từ viết tắt (mặt trước) |
| Phiên âm (IPA) | `ipa` | Phiên âm Anh/Mỹ, hiển thị bằng font hỗ trợ ký tự IPA |
| Từ loại / Phân loại | `pos` | `n.`, `v.`, `adj.`, `abbr.`, `law`, `phenomenon`, `unit`, ... |
| Nghĩa tiếng Việt | `meaningVi` | Nghĩa chuyên ngành tiếng Việt ngắn gọn, chính xác (mặt sau) |
| Cụm từ đi kèm / Thuật ngữ liên quan | `collocations` | Cụm từ kỹ thuật thường gặp (ngăn cách bằng `;` hoặc `\|`) |
| Đồng nghĩa / Trái nghĩa | `synonyms`, `antonyms` | Các cặp thuật ngữ đối chiếu (ví dụ: *laminar* và *turbulent*) |
| Học phần / Thẻ phân loại | `tags` | Ngăn cách bằng dấu phẩy hoặc chấm phẩy (ví dụ: `ME3041`, `TE5830`, `Aerodynamics`, `UAV`) |

- **Bảo toàn dấu tiếng Việt, ký hiệu & Unicode**: Chuẩn hóa so sánh cẩn thận bằng `NFC`, giữ nguyên dấu tiếng Việt khi hiển thị, bảo toàn ký hiệu Hy Lạp/toán học, và hỗ trợ nhập CSV UTF-8 có hoặc không có BOM.
- **Chế độ học & Active Recall**: Phải hỗ trợ 3 chế độ xem trong màn học (`Theo thẻ`, `Đảo chiều`, `Gõ từ`):
  1. **Thẻ lật tiêu chuẩn** (`term` → Nghĩa tiếng Việt & thông tin liên quan)
  2. **Thẻ đảo chiều** (Nghĩa tiếng Việt → Nhớ lại `term`)
  3. **Nhập chính xác từ (Gõ từ)** (Nhìn nghĩa tiếng Việt và gõ lại đúng `term` kèm đối chiếu khác biệt ký tự)
- **Bộ thẻ mẫu & File Excel mẫu**: Tự động nạp các bộ thẻ từ vựng Cơ khí – Hàng không cốt lõi ở lần chạy đầu tiên, VÀ cung cấp 2 file Excel tải được (chuẩn **8 cột**): `public/mau-tu-vung-co-khi-hang-khong.xlsx` (25 thuật ngữ mẫu) sinh bằng `scripts/generate-sample-xlsx.mjs` và `public/mau-nhap-the-huong-dan.xlsx` (template kèm sheet `Hướng dẫn` 8 cột + sheet `Nhập thẻ tại đây` có 3 dòng ví dụ) sinh bằng `scripts/generate-template-xlsx.mjs`.

---

## 3. Quy tắc Động cơ Lặp lại Ngắt quãng (SRS)

- Triển khai thuật toán **SM-2** lấy cảm hứng từ Anki một cách tất định trong `src/core/srs.ts`, luôn nhận tham số thời gian hiện tại tường minh `now: number` (timestamp ms).
- **Trạng thái thẻ**: `new`, `learning`, `review`, `relearning`.
- **Hành động đánh giá**:
  - `1` = **Again (Quên)** — đưa về bước học/học lại (`1m` / `10m`), tăng `lapses` nếu trước đó ở trạng thái `review`, giảm ease factor đi `0.20` (tối thiểu `1.30`).
  - `2` = **Hard (Khó)** — bước học (`6m` / `15m`); ở trạng thái `review`: `max(interval + 1, round(interval * 1.2))` ngày, giảm ease factor đi `0.15` (tối thiểu `1.30`).
  - `3` = **Good (Nhớ)** — hoàn thành bước học (`1m → 10m → 1d`), sau đó `max(interval + 1, round(interval * easeFactor))` ngày.
  - `4` = **Easy (Dễ)** — vượt bước học ngay (`4d`), hoặc `max(good + 1, round(interval * easeFactor * 1.3))` ngày, tăng ease factor thêm `0.15`.
- **Các bất biến (Invariants)**:
  - `easeFactor` luôn là số hữu hạn và `>= 1.3` (mặc định `2.5`).
  - `intervalDays` luôn là số nguyên không âm hữu hạn (`>= 1` khi ở `review`, tối đa `3650`).
  - Mỗi nút đánh giá PHẢI hiển thị thời gian ôn lại dự kiến (`< 1 phút`, `10 phút`, `1 ngày`, `4 ngày`, `12 ngày`, `1.2 tháng`, `1.5 năm`).
  - **Hoàn tác (Undo: `Z` / `Ctrl+Z` / nút bấm)**: Lưu trạng thái hoàn tác phía server (`POST /api/study/undo` trong giao dịch SQLite) dựa trên bảng `review_logs` để khôi phục chính xác cả trạng thái SRS của thẻ lẫn bộ đếm lượt ôn trong ngày, kể cả sau khi tải lại trang.
  - **Giới hạn hàng ngày**: Cho phép cấu hình số *thẻ mới tối đa/ngày* (mặc định `20`, khoảng `1–500`) và *lượt ôn tối đa/ngày* (mặc định `200`, khoảng `1–2000`).
  - **Quy tắc mốc nửa đêm**: Thẻ `review` (`intervalDays >= 1`) được lên lịch vào 00:00 giờ địa phương (`addLocalDaysStartMs`) để tránh lỗi qua ngày lúc `23:55` hoặc đổi giờ mùa hè (DST).
  - **Thứ tự ưu tiên hàng đợi**: Thẻ `learning`/`relearning` đến hạn trước, tiếp theo là thẻ `review` quá hạn (có giới hạn), cuối cùng là thẻ `new` (có giới hạn).
  - **Tạm dừng & Cảnh báo thẻ khó (Leech)**: Hỗ trợ tạm dừng/mở lại thẻ và hiện nhãn cảnh báo leech khi `lapses >= 8`.

---

## 4. Quy tắc API Fullstack & Nhập/Xuất Excel

- **Hợp đồng REST API** (`src/app/api/**` — tất cả các route chạm SQLite hoặc Buffer Node phải khai báo `export const runtime = 'nodejs';`):
  - `GET /api/health` — trạng thái ứng dụng và SQLite.
  - `GET /api/bootstrap` — lấy snapshot trạng thái ban đầu/làm mới trong 1 lần gọi song song (tránh waterfall).
  - `GET /api/decks`, `POST /api/decks`, `PATCH /api/decks/[id]`, `DELETE /api/decks/[id]`
  - `GET /api/decks/[id]/export` — xuất luồng `.xlsx` đã chống formula injection với header `Content-Disposition: attachment` và `X-Content-Type-Options: nosniff`.
  - `GET /api/cards` (`?deckId=&search=&state=&leech=&tag=`), `POST /api/cards`, `PATCH /api/cards/[id]`, `DELETE /api/cards/[id]`, `POST /api/cards/[id]/reset`
  - `GET /api/study/queue` (`?deckId=`), `POST /api/study/review`, `POST /api/study/undo`
  - `GET /api/stats`
  - `GET /api/settings`, `PATCH /api/settings`
  - `POST /api/import/preview` — nhận `multipart/form-data` (`.xlsx`/`.xls`/`.csv`), phân tích phía server qua SheetJS.
  - `POST /api/import/commit` — **kiểm tra lại ở phía server** và nhập theo giao dịch vào SQLite (hỗ trợ `skip`, `update` giữ nguyên trạng thái SRS, `keep`, và tạo bộ thẻ mới ngay lúc nhập).
  - `GET /api/backup`, `POST /api/backup/restore` — xuất/khôi phục bản sao lưu JSON có phiên bản bên trong giao dịch SQLite.
  - `POST /api/reset-seed` — khôi phục các bộ thẻ mẫu bên trong giao dịch SQLite.
- **Rào chắn xử lý Excel**:
  - Định dạng hỗ trợ: `.xlsx`, `.xls`, `.csv` (không phân biệt hoa/thường).
  - Từ chối file không hỗ trợ, file rỗng hoặc file lỗi kèm thông báo tiếng Việt rõ ràng.
  - Giới hạn cứng phía server: tối đa `10 MB`/file, tối đa `10.000` dòng/sheet, tối đa `100` cột/sheet, tối đa `2.000` ký tự/ô (cắt bớt kèm cảnh báo).
  - Không thực thi công thức/macro/HTML (`cellFormula: false, cellHTML: false, cellStyles: false, raw: false`). Giải mã `.csv` tường minh bằng `TextDecoder('utf-8')` và loại bỏ BOM nếu có.
  - Hỗ trợ chọn sheet khi file có nhiều sheet (mặc định sheet đầu tiên có dữ liệu), bỏ qua dòng trống đầu bảng, tách tên tiêu đề cột trùng nhau, tùy chọn file không có hàng tiêu đề, tự nhận diện cột EN/VI kèm giao diện chỉnh ánh xạ thủ công, kiểm tra bắt buộc `term` và `meaningVi`, xem trước 10 dòng kèm thống kê (`valid`, `invalid`, `duplicate-existing`, `duplicate-in-file`).
  - Trung hòa **formula injection** cho mọi ô chuỗi khi xuất nếu bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r` (hoặc có khoảng trắng ở đầu trước `=`, `+`, `-`, `@`) bằng cách thêm dấu `'` phía trước.
  - Làm sạch tên sheet (tối đa 31 ký tự) và tên file tải về trong `Content-Disposition`.

---

## 5. Quy tắc Lưu trữ & Bảo mật

- **SQLite (`node:sqlite`)**:
  - Dùng prepared statements có tham số (`?`) 100% — **không nối chuỗi SQL**.
  - Bật khóa ngoại (`PRAGMA foreign_keys = ON;`), chế độ WAL (`PRAGMA journal_mode = WAL;`), `busy_timeout = 5000`.
  - Mọi thao tác ghi nhiều bước (xóa deck, review+log, undo, commit import, khôi phục backup, reset dữ liệu mẫu) PHẢI chạy trong giao dịch `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`.
- **HTTP Security Headers** trong `next.config.ts`:
  - `Content-Security-Policy` (không chặn runtime của Next.js), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
- **Bảo vệ Origin / CSRF & Giới hạn Payload**:
  - Kiểm tra `Origin` / `Sec-Fetch-Site` ở mọi API thay đổi dữ liệu (`POST`/`PATCH`/`DELETE`) để trang web khác không thể gọi sửa SQLite cục bộ.
  - Áp dụng giới hạn dung lượng request body trước khi parse JSON hoặc multipart.
  - Không bao giờ trả về stack trace gốc, lỗi SQL thô hoặc đường dẫn thư mục máy chủ trong API response.
- **Chống Prototype Pollution & XSS**:
  - Dùng `Map` / `Set` cho khóa không tin cậy (tên sheet, tên cột, từ đã chuẩn hóa, deck ID, đếm theo ngày).
  - Loại bỏ `'__proto__'`, `'constructor'`, `'prototype'` trong `JSON.parse` reviver và các hàm kiểm tra runtime.
  - Cấm dùng `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `window.confirm`. Render mọi nội dung nhập vào bằng React text node an toàn.

---

## 6. Quy tắc UI/UX, Thiết kế & Khả năng truy cập (Accessibility)

- **Phong cách thẩm mỹ — Editorial Scholarly Studio**:
  - Nghiêm túc, điềm tĩnh, tối giản kiểu thẻ chỉ mục học thuật cho dân kỹ thuật.
  - **Giao diện Sáng (mặc định)**: Nền `#F8F6F1`, Mặt thẻ `#FFFFFF`, Nền phụ `#F0ECE3`, Chữ chính `#1A1D21`, Chữ phụ `#525B66`, Viền `#E5E0D6`, Màu chính `#1E3A5F` (chữ `#FFFFFF`), Again `#B91C1C`, Hard `#B45309`, Good `#15803D`, Easy `#1D4ED8`.
  - **Giao diện Tối**: Nền `#0F1419`, Mặt thẻ `#182028`, Nền phụ `#202B36`, Chữ chính `#F1F5F9`, Chữ phụ `#94A3B8`, Viền `#27323E`, Màu chính `#7FB3D5` (chữ `#0F1419`), kèm sắc độ sáng dễ đọc cho các nút đánh giá.
  - Mọi cặp chữ/nền bình thường PHẢI đạt độ tương phản tối thiểu **≥ 4.5:1 (WCAG AA)** ở cả hai giao diện.
  - Lưu tùy chọn giao diện trong bảng `settings` của DB và đồng bộ sang cookie `lexicon_theme` để Server Component đọc và gắn sẵn `class="dark"` lên thẻ `<html>` ngay lúc SSR (không nhấp nháy trắng FOUC, không dùng inline `<script>`, giữ chặt CSP và không lệch hydration React 19).
- **Phông chữ**: `'Lora', Georgia, serif` (thuật ngữ), `'Be Vietnam Pro', system-ui, sans-serif` (UI tiếng Việt), `'Inter', 'Noto Sans', system-ui, sans-serif` (ký tự IPA), `'JetBrains Mono', ui-monospace, monospace` (phím tắt/thống kê).
- **Ngôn ngữ & Icon**: Giao diện điều hướng tiếng Việt tự nhiên; thuật ngữ bằng tiếng Anh kèm nhãn đánh giá (`Again / Quên`, `Hard / Khó`, `Good / Nhớ`, `Easy / Dễ`). Chỉ dùng `lucide-react` — không dùng emoji làm icon cấu trúc UI; gắn `aria-hidden="true"` cho icon trang trí và `aria-label` cho nút chỉ có icon.
- **Phím tắt khi học**: Chỉ hoạt động trong màn hình học, không kích hoạt khi focus nằm trong `<input>`, `<textarea>`, `<select>`, `[contenteditable]`, hoặc đang nhấn Ctrl/Meta/Alt (trừ Ctrl/Cmd+Z hoàn tác):
  - `Space` / `Enter`: Lật đáp án (bỏ qua nếu focus ở nút/link/màn tổng kết)
  - `1` / `2` / `3` / `4`: Đánh giá (sau khi đã lật đáp án)
  - `Z` / `Ctrl+Z` / `Cmd+Z`: Hoàn tác lượt đánh giá gần nhất
  - `A`: Đọc phát âm thuật ngữ
  - `Esc`: Đóng modal đang mở hoặc thoát màn hình học
- **Chuyển động & Responsive**: Tôn trọng `prefers-reduced-motion`; hiển thị tốt từ `375px` đến `1440px` không bị tràn ngang.

---

## 7. Chất lượng Code & Kiểm thử

- Các script bắt buộc trong `package.json`:
  - `dev`, `build`, `start`, `test` (`vitest run`), `typecheck` (`tsc --noEmit`), `generate:sample` (`node scripts/generate-sample-xlsx.mjs`), `generate:template` (`node scripts/generate-template-xlsx.mjs`).
- Mọi module trong `src/core/` (`srs.ts`, `excel.ts`, `text.ts`, `validation.ts`, `stats.ts`) VÀ `src/server/repository.ts` (dùng SQLite `:memory:`) PHẢI có test Vitest cho cả luồng chuẩn và các trường hợp biên.
- **Quy trình bắt buộc cho mọi tính năng / thay đổi mã nguồn (Cổng sửa lỗi tuần tự)**: Mọi đợt phát triển tính năng hoặc thay đổi mã nguồn đều BẮT BUỘC đi tuần tự qua đủ các cổng subagent sau và **chỉ được phép chuyển sang cổng kế tiếp sau khi cổng hiện tại đã sửa xong & kiểm chứng lại (`npm run typecheck`, `npm test`, `npm run build` đều exit code `0`)**:
  1. **`planner` trước khi code**: Luôn dùng `planner` viết/cập nhật kế hoạch kỹ thuật trong `docs/PLAN.md` trước khi `coder` bắt đầu sửa mã nguồn.
  2. **`coder` triển khai**: Code đúng kế hoạch đã chốt và đảm bảo `npm run typecheck`, `npm test`, `npm run build` đều trả về exit code `0`.
  3. **Cổng Review Vòng 1 (`reviewer-1`) → Sửa xong mới sang Vòng 2**: `reviewer-1` ghi `docs/REVIEW_ROUND_1.md`. **`coder` PHẢI sửa TOÀN BỘ phát hiện cần hành động (`P0`/`P1`/`P2` và `P3` trong phạm vi task)** và chạy lại `npm run typecheck`, `npm test`, `npm run build` đều exit code `0`. **CHỈ KHI ĐÓ** mới được phép gọi `reviewer-2` độc lập (cấm chạy `reviewer-2` khi còn bất kỳ lỗi cần hành động nào của `reviewer-1` chưa sửa hoặc chưa kiểm chứng lại).
  4. **Cổng Review Vòng 2 (`reviewer-2`) → Sửa xong mới sang Kiểm toán bảo mật**: `reviewer-2` kiểm tra độc lập cả bản vá vòng 1 lẫn toàn bộ thay đổi mới, ghi `docs/REVIEW_ROUND_2.md`. **`coder` PHẢI sửa TOÀN BỘ phát hiện cần hành động (`P0`/`P1`/`P2` và `P3` trong phạm vi task)** và chạy lại `npm run typecheck`, `npm test`, `npm run build` đều exit code `0`. **CHỈ KHI ĐÓ** mới được phép gọi `security-auditor`.
  5. **Cổng Kiểm toán bảo mật (`security-auditor`) → Sửa xong mới viết Changelog**: `security-auditor` kiểm toán và cập nhật `docs/SECURITY_AUDIT.md`. **`coder` PHẢI sửa toàn bộ lỗ hổng `Critical`/`High` (và mọi `Medium` cần hành động)** và kiểm chứng lại (`npm run typecheck`, `npm test`, `npm run build` đều exit code `0`; bổ sung kiểm thử hồi quy nếu liên quan bảo mật). **CHỈ KHI ĐÓ** mới được phép gọi `changelog-writer`.
  6. **Cổng `changelog-writer` sau cùng**: Sau khi tất cả các cổng trước đã khép kín, dùng `changelog-writer` cập nhật `CHANGELOG.md` (bullet ngắn hướng người dùng kèm link), tạo `changes/YYYY-MM-DD-<slug>.md` (4 mục ngắn, ~25–40 dòng) và thêm 1 dòng liên kết vào `changes/README.md`.
- **Quy tắc Commit & Changelog**:
  - **Commit**: `1 task = 1 atomic commit` theo Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `security:`, `test:`), tiêu đề mệnh lệnh ngắn gọn (`≤ 72` ký tự), không trộn lẫn task không liên quan. Chỉ `push` sau khi toàn bộ cổng bắt buộc đều pass; với migration xóa cột DB, phải `push` và chờ deploy production `READY` trước khi chạy `DROP COLUMN`.
  - **`changes/`**: `1 task = 1 file` `changes/YYYY-MM-DD-<slug>.md` gồm đúng 4 mục ngắn (`Phạm vi / Commit`, `Thay đổi chính`, `File chạm tới`, `Kiểm chứng`, mục tiêu `~25–40` dòng — cấm dán diff thô hay chép lại bài review) + 1 dòng liên kết trong `changes/README.md`.
  - **`CHANGELOG.md`**: Chỉ ghi gạch đầu dòng ngắn hướng người dùng theo Keep a Changelog dưới `[Unreleased]` / phiên bản, dẫn link tới `changes/*.md` cho chi tiết (không nhân bản toàn bộ bảng review, mã ID hay công thức ΔE).
- **Ghi nhận tường minh các mục không sửa**: **CẤM âm thầm bỏ qua** bất kỳ phát hiện nào. Mọi mục chủ đích giữ nguyên, theo yêu cầu trực tiếp của người dùng (ví dụ: bỏ dấu `*` sau `Nghĩa tiếng Việt`), hoặc hoãn/nằm ngoài phạm vi task **PHẢI** được ghi rõ thành mục riêng trong báo cáo review/bảo mật tương ứng (và tóm tắt lại trong `changes/`) gồm đủ 3 thông tin: **mã ID**, **lý do không sửa / hoãn**, và **nguồn quyết định**.
- Đảm bảo 0 lỗi TypeScript, 0 lỗi build, 0 test fail trước khi qua bất kỳ cổng nào.

---

## 8. Quy trình & Quyền sở hữu của 7 Subagent

- **Bắt buộc truy xuất codebase qua `graphify`**: Khi `graphify-out/graph.json` tồn tại, cả 7 subagent PHẢI tra cứu symbol, dependency, test coverage và kiến trúc qua `graphify` (`def`, `callers`, `callees`, `chain`, `importers`, `tests`, `outline`, `query`, `path`, `explain`, `section`) trước khi tìm kiếm/đọc file thô (chi tiết và ngoại lệ xem [.agents/rules/graphify.md](.agents/rules/graphify.md)). Sau khi sửa mã nguồn, `coder` chạy `graphify update .` (AST-only, không tốn API) để giữ đồ thị đồng bộ; hook `post-commit` cũng tự cập nhật sau mỗi commit.

Thứ tự bắt buộc khi triển khai tính năng/thay đổi mới: **`planner` → `coder` (+ `tester` khi cần kiểm thử sâu) → `reviewer-1` → `[sửa hết mục cần hành động + typecheck/test/build]` → `reviewer-2` độc lập → `[sửa hết mục cần hành động + typecheck/test/build]` → `security-auditor` → `[sửa hết Critical/High & Medium cần hành động + typecheck/test/build]` → `changelog-writer`**.

1. **`planner`** — Thiết kế kiến trúc, lược đồ DB, hợp đồng API, cây thư mục, kiểm soát bảo mật và ma trận test trong `docs/PLAN.md` **trước khi code**. **Không sửa code `src/`.**
2. **`coder`** — Xây dựng toàn bộ ứng dụng fullstack Next.js + backend SQLite + Route Handlers + giao diện + bộ test + file `.xlsx` mẫu; sửa dứt điểm mọi phát hiện cần hành động sau từng cổng (`tester`, `reviewer-1` trước khi vào `reviewer-2`, `reviewer-2` trước khi vào `security-auditor`, `security-auditor` trước khi vào `changelog-writer`) và chạy lại `typecheck`/`test`/`build` exit code `0` sau mỗi đợt sửa.
3. **`tester`** — Rà soát test hiện có, bổ sung test biên/SQLite/API/E2E (chỉ trong `tests/`), kiểm tra `public/mau-tu-vung-co-khi-hang-khong.xlsx`, chạy `typecheck`, `test`, `build` và viết `docs/TEST_REPORT.md`. **Không sửa `src/`.**
4. **`reviewer-1`** — Review vòng 1 (Next.js App Router, ranh giới RSC/Client, giao dịch SQLite, thuật toán SRS, nhập/xuất Excel, chuẩn TypeScript, mức độ tuân thủ AGENTS.md). Ghi `docs/REVIEW_ROUND_1.md` (`P0`/`P1`/`P2`/`P3`), đồng thời ghi rõ các mục chủ đích giữ nguyên/hoãn/ngoài phạm vi kèm mã ID, lý do và nguồn quyết định. **Không sửa `src/`.**
5. **`reviewer-2`** — Kiểm tra đối kháng vòng 2 sau khi vòng 1 đã sửa và kiểm chứng xong: xác nhận toàn bộ bản vá trước đó và săn lỗi sâu (dấu tiếng Việt/IPA, xung đột phím tắt, độ tương phản WCAG, ARIA, focus, reduced motion, responsive 375px, mốc nửa đêm/DST, Undo sau khi reload, code thừa). Ghi `docs/REVIEW_ROUND_2.md`, kèm ghi nhận tường minh mọi mục chủ đích giữ nguyên/hoãn/ngoài phạm vi (mã ID, lý do, nguồn quyết định). **Không sửa `src/`.**
6. **`security-auditor`** — Sau khi vòng 2 đã sửa và kiểm chứng xong, kiểm toán SQL injection, CSRF/Origin, XSS, formula injection, prototype pollution, giới hạn DoS multipart/JSON, ReDoS, HTTP security headers/CSP, rò rỉ thông báo lỗi và `npm audit`. Ghi `docs/SECURITY_AUDIT.md` (`Critical`/`High`/`Medium`/`Low`), kèm ghi nhận tường minh mọi mục chủ đích giữ nguyên/hoãn (mã ID, lý do, nguồn quyết định). **Không sửa `src/`.**
7. **`changelog-writer`** — Sau khi cả 2 vòng review và kiểm toán bảo mật đều đã khép kín, cập nhật `CHANGELOG.md` bằng bullet ngắn hướng người dùng kèm link, thêm `changes/YYYY-MM-DD-<slug>.md` (~25–40 dòng, đúng 4 mục) và thêm 1 dòng vào `changes/README.md`. **Không sửa `src/`.**

---

## 9. Tiêu chí Hoàn thành (Definition of Done)

- Đáp ứng toàn bộ quy tắc trong `AGENTS.md`.
- Đầy đủ `docs/PLAN.md`, `docs/TEST_REPORT.md`, `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`, và `CHANGELOG.md` (kèm ghi chú gọn trong `changes/`) phản ánh đúng thực tế repo.
- Đã hoàn tất đúng thứ tự cổng sửa lỗi tuần tự bắt buộc (`planner` trước khi code → `coder` → `reviewer-1` → sửa & kiểm chứng → `reviewer-2` độc lập → sửa & kiểm chứng → `security-auditor` → sửa & kiểm chứng → `changelog-writer`), không nhảy cổng khi còn lỗi cần hành động chưa sửa hoặc chưa chạy lại kiểm chứng exit code `0`.
- Mọi phát hiện cần hành động (`P0`/`P1`/`P2` và `P3` trong phạm vi) từ cả `reviewer-1` và `reviewer-2`, cùng mọi lỗ hổng `Critical`/`High` (và `Medium` cần hành động) từ `security-auditor` đã được khắc phục và kiểm chứng; mọi mục chủ đích giữ nguyên/hoãn/từ chối đã được ghi nhận tường minh kèm mã ID, lý do và nguồn quyết định.
- `npm run typecheck`, `npm test`, và `npm run build` đều trả về exit code `0`.
- `public/mau-tu-vung-co-khi-hang-khong.xlsx` tồn tại và nhập được bình thường qua chức năng import.
- Ứng dụng fullstack Next.js chạy kiểm chứng end-to-end thành công (SSR load, CRUD deck, học/đánh giá/hoàn tác lưu SQLite bền vững sau khi reload, tìm kiếm/sửa/thêm/xóa thẻ, nhập `.xlsx` có xem trước và ánh xạ cột, xuất `.xlsx`/JSON, bật/tắt dark mode).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
