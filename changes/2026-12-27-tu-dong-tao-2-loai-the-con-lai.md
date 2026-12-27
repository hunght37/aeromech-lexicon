# Tự động tạo 2 loại thẻ còn lại chưa có

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-27` | **Loại**: `feat`, `api`, `ui`, `test` | **Commit**: chưa commit (working tree trên `67df449`)
- Không thêm dependency mới (`package.json`, `package-lock.json` nguyên vẹn); giữ nguyên `createCard` cũ, `PATCH /api/cards/[id]`, `StudySession.tsx`, import Excel, thao tác hàng loạt và toàn bộ `<Label>` đã duyệt trong `CardFormModal.tsx`.
- **Thứ tự deploy Supabase**: áp dụng migration additive `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql` **TRƯỚC** khi deploy mã nguồn khi chạy chế độ Supabase.

## 2. Thay đổi chính
- **Core (`src/core/card-variants.ts`, `types.ts`, `validation.ts`)**: thêm `CARD_TYPE_ORDER`, `CreateCardResult`, helper thuần `getSiblingCardTypes`/`planMissingSiblingCardTypes`/`formatCardCreateToastMessage` (dùng `Map`/`Set`, 0 React/DOM/`node:sqlite`), và kiểm tra strict boolean `autoCreateMissingTypes` trong `validateCardCreate`.
- **API & SQLite nguyên tử**: `POST /api/cards` giữ thứ tự guard (`assertSameOrigin` → `readJsonBody` → `validateCardCreate`), trả `201 { card, createdCards, skippedTypes }` (tương thích ngược top-level `card`). `createCardWithVariants` chạy trong `BEGIN IMMEDIATE` (prepared statements `?`, không lọc `suspended`, ID `card-${randomUUID()}`, bản sao `tags`, SRS mới độc lập).
- **Supabase RPC nguyên tử**: thêm `public.create_card_with_variants_tx` (`SECURITY INVOKER`, `search_path = ''`, `auth.uid()`, sở hữu deck `P0002`, khóa `pg_advisory_xact_lock`, đúng 25 cột, `revoke` `public`/`anon`, `grant` `authenticated`, sao chép nội dung anh em từ `p_primary_card`) kèm mapper kiểm tra runtime `mapPgCreateCardVariantsResult`.
- **Giao diện & thông báo**: `CardFormModal.tsx` thêm công tắc **Tự động tạo 2 loại thẻ còn lại chưa có** (mặc định bật khi tạo mới, reset khi mở lại, ẩn và không gửi cờ khi sửa, mô tả động theo loại thẻ, `htmlFor` + `aria-describedby`, `min-w-0` responsive `375px`); `DeckDashboard.tsx` & `CardBrowser.tsx` hiển thị toast tiếng Việt theo số thẻ thêm/bỏ qua.
- **Bản vá Review Vòng 1 (`R1M-01..03`)**: lọc thẻ anh em theo `c.id !== result.card.id` thay vì `slice(1)`; đổi comment migration sang `TechLex` và siết kiểm tra `tags` (`array`, `<= 20` phần tử, `string`, `<= 60` ký tự); bổ sung assertion fallback `createdCards` (`SUP-02`) và `RepositoryError(404)` (`REP-12`).

## 3. File chạm tới
- **Tạo mới (3)**: `src/core/card-variants.ts`, `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql`, `tests/card-variants.test.ts` (`VAR-01..03`).
- **Core, API & server (8)**: `src/core/{types,validation}.ts`, `src/app/api/cards/route.ts`, `src/server/{repo-types,repo,repository,supabase-mappers,supabase-repository}.ts`.
- **Hooks & UI (4)**: `src/hooks/useLexiconApi.ts`, `src/components/{CardFormModal,DeckDashboard,CardBrowser}.tsx`.
- **Tests (4)**: `tests/{validation,repository,api-integration,supabase-helpers}.test.ts` (`VAL-08`, `REP-12`, `API-I09`, `SUP-02`).
- **Tài liệu & nhật ký (7)**: `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, `changes/README.md`, file này.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` → `coder` → `reviewer-1` (`CHANGES_REQUESTED`: đã sửa `R1M-01..03` & verify lại) → `reviewer-2` (`APPROVE`, `0/0/0/0`) → `security-auditor` (`APPROVE`, `0/0/0/0/3` Info `S-17..19`) → `changelog-writer`.
- **Lệnh kiểm chứng (theo `docs/REVIEW_ROUND_2.md`)**: `npm run typecheck` (`exit 0`), `npm test` (`exit 0`, **16/16** test files, **142/142** tests, `1.38s`), `npm run build` (`exit 0`, Next.js `16.5.3` Turbopack).
- **Bảo mật (theo `docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev --json` (`exit 0`, `0` vulns / `89` prod deps), `0` SQLi/XSS/secret/prototype pollution, `0` `.map` trong `.next/static`.
- **Mục giữ nguyên / hoãn** (lý do & nguồn quyết định trong `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`): `R1M-04..09`, `R2M-01..04`, `S-17..19` (cùng nền `S-03`, `S-04`, `S-06`, `S-09`, `S-12..16`).
