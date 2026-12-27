# Giai đoạn 2B — Thao tác thẻ hàng loạt & cài đặt phát âm

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-27` | **Loại**: `feat`, `api`, `ui`, `a11y`, `test` | **Commit**: chưa commit (working tree trên `ff838bd`)
- Không thêm dependency mới (`package.json`, `package-lock.json` nguyên vẹn); tương thích ngược backup JSON v1 (`autoPlayAudio: false`, `speechRate: 1`).
- **Thứ tự deploy zero-downtime**: **áp dụng migration additive `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql` TRƯỚC khi push mã nguồn 2B**.

## 2. Thay đổi chính
- **Bộ lọc `CardBrowser` & `GET /api/cards`**: bổ sung lọc `cardType` (`basic`/`reverse`/`typed`) và `suspended` (`true`/`false`), trả `400` tiếng Việt khi giá trị lạ.
- **Thao tác hàng loạt 6 hành động (`POST /api/cards/bulk`)**: hỗ trợ `setCardType`, `moveToDeck`, `suspend`, `unsuspend`, `resetSrs`, `delete` (`MAX_BULK_CARD_IDS = 500`, kiểm tra trước khi dedupe); SQLite chạy `BEGIN IMMEDIATE` theo lô `100` (`?` params), Supabase gọi RPC `bulk_cards_tx` (`SECURITY INVOKER`, `search_path = ''`, `auth.uid()`). Bảo toàn `last_reviewed_at` (trừ `resetSrs`); `moveToDeck` thiếu đích rollback trả `404`; `delete` cascade `review_logs`.
- **UI chọn nhiều & an toàn thao tác**: checkbox bọc `<label>` vùng chạm `32×32px` (WCAG 2.5.8), giới hạn `500` thẻ kèm `indeterminate`, tự xóa khi đổi bộ lọc/hoàn tất, dùng `ConfirmDialog` cho `resetSrs`/`delete` (0 `window.confirm`).
- **Cài đặt phát âm (`autoPlayAudio`, `speechRate`)**: thêm tốc độ `0.8×`/`1.0×`/`1.2×` ở `SettingsModal`/`useSpeech`, migration additive `20261227000000_add_speech_and_bulk_rpc.sql` (+ `ALTER TABLE` idempotent SQLite & `restore_backup_tx`). `StudySession` tự phát âm không lộ đáp án (`standard` mặt trước; `reverse`/`typed` sau khi lật/chấm), im lặng nếu không hỗ trợ và gọi `speech.stop()` ngay khi hành động.
- **Bản vá trong cổng review**:
  - Vòng 1 (`R1J-01..05`): mở rộng select `w-44` tránh cắt nhãn; bọc checkbox `32×32px` + `aria-label` cap `500`; gọi `speech.stop()` đầu `handleRate`/`handleSuspendCurrentCard`/`handleUndo`; đối xứng `nullif(..., '')` cho `autoPlayAudio` trong `restore_backup_tx`; bổ sung test `mapSupabaseError`, biên `500`/ID `121`, `GET /api/cards` & chặn Undo sau `resetSrs`.
  - Vòng 2 (`R2J-01..03`): thêm `loading`/`selectableCards` vào deps cập nhật `indeterminate`; đồng bộ `cursor-not-allowed` trên `<label>` checkbox bị khóa; gắn `disabled={bulkBusy}` cho 4 nút thao tác đơn lẻ từng dòng.

## 3. File chạm tới
- **Tạo mới (2)**: `src/app/api/cards/bulk/route.ts`, `supabase/migrations/20261227000000_add_speech_and_bulk_rpc.sql`.
- **Core, server & API**: `src/core/{types,validation}.ts`, `src/server/{db,repo-types,repo,repository,supabase-mappers,supabase-repository}.ts`, `src/app/api/cards/route.ts`.
- **Hooks & UI**: `src/hooks/{useSpeech,useLexiconApi}.ts`, `src/components/{CardBrowser,SettingsModal,StudySession,LexiconApp}.tsx`.
- **Test (4)**: `tests/{validation,repository,supabase-helpers,api-integration}.test.ts` (`VAL-06`, `VAL-07`, `REP-08`, `REP-11`, `API-I08`, `SUP-01`).
- **Tài liệu**: `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, `changes/README.md`, file này.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` → `coder` → `reviewer-1` (`CHANGES_REQUESTED`: sửa `R1J-01..05` & verify trước `reviewer-2`) → `reviewer-2` (`CHANGES_REQUESTED`: sửa `R2J-01..03` & verify trước `security-auditor`) → `security-auditor` (`APPROVE`, `0/0/0/0/1`: Info `S-16`) → `changelog-writer`.
- **Lệnh kiểm chứng (PowerShell 5.1)**: `npm run typecheck` (`exit 0`), `npm test` (`exit 0`, **15/15** test files, **135/135** tests, `1.04s`), `npm run build` (`exit 0`, Next.js `16.5.3` Turbopack, `672ms`, TS `1160ms`, `26` dynamic routes không tính `/_not-found` + `ƒ Proxy`).
- **Bảo mật (trích `docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev --json` `exit 0` (`0` vulns / `89` prod deps), `0` secret, `0` `.map` trong `.next/static`.
- **Mục giữ nguyên / hoãn** (lý do & nguồn quyết định trong `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`): `S-03`, `S-04`, `S-06`, `S-09`, `S-13`, `S-14`, `S-15`, `S-16`, `R1J-06..11`, `R2J-04..06`.
