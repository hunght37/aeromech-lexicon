# Xóa `formula`, `example`, `notes`, `Cloze` & chuẩn hóa quy tắc changelog

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-25` | **Loại**: `refactor`, `docs` | **Commit**: chưa commit (working tree trên `0f87ce4`)
- **Lưu ý zero-downtime**: Phải `git push` và chờ Vercel production `READY` **trước khi** chạy migration `DROP COLUMN` trên Supabase.

## 2. Thay đổi chính
- Gỡ 3 trường thẻ `formula`, `example`, `notes`, `FormulaBlock` và chế độ học `Cloze` (`src/core/cloze.ts`, `src/components/ClozeText.tsx`, `tests/cloze.test.ts`); `StudyMode` còn `'standard' | 'reverse'`, màn học giữ `Theo thẻ`, `Đảo chiều`, `Gõ từ`.
- Tách 3 helper dùng chung (`normalizeForCompare`, `splitListField`, `splitTagsInput`) sang `src/core/text.ts` và thêm `tests/text.test.ts`.
- Giữ nguyên KaTeX nội tuyến `$...$` cho `definitionEn` (`src/core/math.ts`, `src/components/MathText.tsx`) và chống Excel formula injection.
- Chuẩn hóa lược đồ & 2 file Excel mẫu/template xuống **9 cột** (`term`..`tags`); backup JSON v1 và file Excel 12 cột cũ vẫn tương thích ngược, còn `PATCH /api/settings` vẫn từ chối `'cloze'`.
- Cập nhật SQLite `migrateLegacySchema()` (drop allowlist 3 cột, rebuild `settings` nếu chứa `'cloze'`) và tạo `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql` (drop 3 cột, siết `CHECK`, cập nhật 4 RPC `security invoker`).
- Chuẩn hóa quy tắc commit/changelog gọn sạch trong `AGENTS.md` (sửa `R2E-02`) và `changes/README.md`.

## 3. File chạm tới
- **Tạo mới**: `src/core/text.ts`, `supabase/migrations/20261225000000_drop_formula_example_notes_cloze.sql`, `tests/text.test.ts`, file này.
- **Xóa**: `src/core/cloze.ts`, `src/components/ClozeText.tsx`, `tests/cloze.test.ts`.
- **Chỉnh sửa (`src/`)**: `src/core/{types,math,seed,excel,validation}.ts`, `src/server/{db,repository,supabase-mappers,supabase-repository}.ts`, `src/components/{MathText,CardFormModal,CardBrowser,SettingsModal,StudySession,ImportWizard}.tsx`.
- **Chỉnh sửa (Excel, test, docs)**: `scripts/generate-{sample,template}-xlsx.mjs`, `public/mau-{tu-vung-co-khi-hang-khong,nhap-the-huong-dan}.xlsx`, `tests/{api-integration,edge-cases,excel,fixes-regression,math,repository,srs,stats,supabase-helpers,validation}.test.ts`, `AGENTS.md`, `changes/README.md`, `CHANGELOG.md`, `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` → `coder` → `reviewer-1` (`CHANGES_REQUESTED`, đã sửa `R1G-01`/`R1G-02`) → `reviewer-2` (`APPROVE`, `0` mục cần hành động) → `security-auditor` (`APPROVE`, `0/0/0/0/0`) → `changelog-writer`.
- **Bản vá Round 1**: `R1G-01` (bỏ `"ví dụ"` tại `AGENTS.md:140`) và `R1G-02` (rút gọn `describe` tại `tests/math.test.ts:7`) đều `VERIFIED FIXED`.
- **Lệnh kiểm chứng (PowerShell 5.1)**: `npm run typecheck` (`exit 0`), `npm test` (`exit 0`, **15/15** test files, **114/114** tests, `1.01s`), `npm run build` (`exit 0`, Next.js `16.5.3` Turbopack, `25` dynamic routes + `ƒ Proxy`). Trích dẫn `docs/SECURITY_AUDIT.md`: `npm audit --omit=dev` `exit 0` (`0` lỗ hổng / `89` prod deps).
- **Mục giữ nguyên / hoãn** (lý do & nguồn quyết định trong `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`): `R1G-03..08`, `R2G-01..03`, `S-03`, `S-04`, `S-06`, `S-09`.
