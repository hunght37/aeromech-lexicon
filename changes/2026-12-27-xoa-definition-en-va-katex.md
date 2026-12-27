# Xóa `definitionEn`, KaTeX & chuẩn hóa 8 cột

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-27` | **Loại**: `refactor`, `chore`, `db`, `test` | **Commit**: chưa commit (working tree trên `67df449`).
- Xóa trọn bộ `definitionEn`/`definition_en`, `katex`, `@types/katex` (kèm transitive `commander`), `src/core/math.ts`, `src/components/MathText.tsx`, `tests/math.test.ts` và chuẩn hóa schema thẻ còn **8 cột Excel** / **24 cột Postgres** / **23 cột SQLite**.
- Giữ nguyên `src/components/ui/textarea.tsx` (`DeckDashboard.tsx` còn dùng), 11 `<Label>` đã duyệt trong `CardFormModal.tsx`, Switch `autoCreateMissingTypes`, CSP `next.config.ts` và migration lịch sử `20261227010000`.
- **Thứ tự deploy Supabase (zero-downtime)**: nếu `20261227010000_add_create_card_variants_rpc.sql` chưa áp trên production thì áp **TRƯỚC** → push & chờ production **`READY`** → **SAU ĐÓ** mới chạy `20261227020000_drop_definition_en.sql` (sau `DROP COLUMN`, rollback code cũ sẽ lỗi `42703`).

## 2. Thay đổi chính
- **Core & tương thích ngược**: bỏ `definitionEn` khỏi `src/core/{types,seed,validation}.ts` (còn 8 trường, 16 thẻ mẫu); `validateAppState` vẫn khôi phục bình thường bản sao lưu JSON v1 cũ có `"definitionEn"` và tự bỏ qua khóa cũ.
- **Excel 8 cột & chống ánh xạ nhầm**: `src/core/excel.ts` bỏ nhóm rule `definitionEn`, bổ sung negative lookbehind/lookahead cho 2 regex `meaningVi` để các tiêu đề định nghĩa/nghĩa tiếng Anh cũ trả `null` (không đè `meaningVi`), giữ `sanitizeSpreadsheetCell` chống formula injection trên đủ 8 cột.
- **SQLite & Supabase**: thêm `'definition_en'` vào `LEGACY_DROPPED_CARD_COLUMNS` (`src/server/db.ts`, schema 23 cột, `23` `?` insert / `14` `?` update); tạo `supabase/migrations/20261227020000_drop_definition_en.sql` (`drop column if exists definition_en` + thay thế 5 RPC về **24 cột**: `ensure_seeded_tx`, `commit_import_tx`, `restore_backup_tx` giữ `auto_play_audio`/`speech_rate`, `reset_seed_tx`, `create_card_with_variants_tx`; `security invoker`, `search_path = ''`, `revoke`/`grant`).
- **Giao diện & file mẫu**: gỡ `katex.min.css`, `.katex`/`.katex-display`, ô `Định nghĩa tiếng Anh` (`CardFormModal.tsx`), 3 khối `MathText` (`StudySession.tsx`), chỉnh placeholder/copy tại `CardBrowser.tsx` & `ImportWizard.tsx`; cập nhật `scripts/generate-{sample,template}-xlsx.mjs` (`!merges`, `!autofilter: 'A1:H1'`) và tái sinh 2 file `public/*.xlsx` chuẩn 8 cột.
- **Khép lỗ hổng**: loại bỏ hoàn toàn bề mặt tấn công KaTeX macro/matrix expansion (`S-05` đã khép kín).

## 3. File chạm tới
- **Xóa (3)**: `src/core/math.ts`, `src/components/MathText.tsx`, `tests/math.test.ts`.
- **Tạo mới (1)**: `supabase/migrations/20261227020000_drop_definition_en.sql`.
- **Gói, cấu hình & quy tắc (3)**: `package.json`, `package-lock.json`, `AGENTS.md` (chỉ cập nhật mô tả nghiệp vụ & bỏ `math.ts` khỏi §7).
- **Core & server (8)**: `src/core/{types,seed,validation,excel}.ts`, `src/server/{db,repository,supabase-mappers,supabase-repository}.ts`.
- **App, UI & Excel mẫu (10)**: `src/app/{layout.tsx,globals.css}`, `src/components/{CardFormModal,StudySession,CardBrowser,ImportWizard}.tsx`, `scripts/generate-{sample,template}-xlsx.mjs`, `public/{mau-tu-vung-co-khi-hang-khong,mau-nhap-the-huong-dan}.xlsx`.
- **Tests sửa (10)**: `tests/{excel,fixes-regression,validation,repository,edge-cases,api-integration,supabase-helpers,srs,stats,card-variants}.test.ts` (`XLS-02/06/07/09/10`, `R1-06 + R1-13`, `VAL-02`, `REP-04/12`, migration legacy, `API-I09` backup JSON v1, `SUP-02` 24 cột).
- **Tài liệu & nhật ký (7)**: `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, `changes/README.md`, file này.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` → `coder` → `reviewer-1` (`APPROVE`, `0/0/0/0`) → `reviewer-2` (`APPROVE`, `0/0/0/0`) → `security-auditor` (`APPROVE`, `0/0/0/0/3` Info `S-20..22`) → `changelog-writer`.
- **Lệnh kiểm chứng (theo báo cáo `reviewer-1`/`reviewer-2`)**: `npm run typecheck` (`exit 0`), `npm test` (`exit 0`, **15/15** test files, **131/131** tests), `npm run build` (`exit 0`, Next.js `16.5.3` Turbopack).
- **Bảo mật (theo `docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev --json` (`exit 0`, `0` vulns / `87` prod deps), `S-05` đã khép kín, `0` ReDoS (`<= 0.398 ms`), `0` SQLi/XSS/secret, `0` `.map` trong `.next/static`, XML/ZIP thô 2 file `.xlsx` sạch.
- **Mục giữ nguyên / hoãn** (lý do & nguồn quyết định trong `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`): `R1N-01..08`, `R2N-01..06`, `S-20..22` (cùng nền `S-03`, `S-04`, `S-06`, `S-09`, `S-12..19`).
