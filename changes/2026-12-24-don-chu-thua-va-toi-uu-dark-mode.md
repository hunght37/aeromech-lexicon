# Thay đổi ngày 2026-12-24 — Dọn chữ mô tả thừa, tối ưu Dark/Light Mode mượt tức thì & Review 2 vòng

- **Loại**: `feat`, `fix`, `perf`, `docs`, `test`
- **Hạ tầng**: Chuyển vùng Vercel Functions từ `iad1` (US East) sang **`sin1` (Singapore)** gần Supabase `ap-southeast-1` và người dùng Việt Nam.
- **Dữ liệu Supabase**: Đã xóa 2 chuỗi `description` mặc định dài dòng trên các hàng `public.decks` có sẵn.

## Tóm tắt
1. **Quy tắc dự án (`AGENTS.md`)**: Bổ sung quy tắc bắt buộc mọi đợt thay đổi mã nguồn đều phải qua **2 vòng review với 2 subagent (`reviewer-1` + `reviewer-2`)**.
2. **Dọn chữ mô tả thừa & copy giới thiệu công nghệ**:
   - Xóa phụ đề dưới `Bàn học từ vựng` (`DeckDashboard.tsx`), `Quản lý kho thẻ` (`CardBrowser.tsx`), `Nhập từ vựng từ Excel / CSV` (`ImportWizard.tsx`), dòng tagline `Cơ khí · Hàng không · SRS` (`AppHeader.tsx`), câu quảng bá/stack trên `LoginForm.tsx` và footer `LexiconApp.tsx`.
   - Xóa `description` mặc định của 2 bộ thẻ mẫu (`src/core/seed.ts`), bỏ `SQLite cục bộ` trong `layout.tsx` metadata, chuyển `DialogDescription` của 4 modal về `sr-only` để giữ chuẩn ARIA mà không hiện chữ thừa; đổi `space-y-1.5` → `gap-1.5` trong `dialog.tsx`.
   - Đồng bộ nhãn 2 nút tải file mẫu ở `ImportWizard.tsx` khớp `DeckDashboard.tsx`.
3. **Dark/Light Mode tức thì (0ms) & mượt 180ms**:
   - Áp dụng theme lạc quan ngay khi bấm (không chờ round-trip `PATCH /api/settings` và bỏ `refreshBootstrap()` khi chỉ đổi theme).
   - Chuyển đổi sang **View Transitions API** (`document.startViewTransition` cross-fade `180ms` ở `globals.css`, có fallback nhẹ `html.theme-transitioning, html.theme-transitioning body` và tôn trọng `prefers-reduced-motion: reduce`).
   - Thêm hàng đợi tuần tự thuần **`src/core/theme-queue.ts`** để gộp (coalesce) thao tác bấm nhanh, rollback đúng về `confirmedTheme` mới nhất khi lỗi, và chống xung đột với `restoreBackup()`.
4. **Sửa đủ phát hiện sau 2 vòng review**:
   - Vòng 1 (`reviewer-1`): `R1B-01..R1B-07` (xem `docs/REVIEW_ROUND_1.md`).
   - Vòng 2 (`reviewer-2`): `R2B-01..R2B-07` (xem `docs/REVIEW_ROUND_2.md`: `activeEpoch = -1` trước resolve, hủy transition bằng `skipTransition()` + đọc `resolvedThemeRef.current`, đưa `restoreBackup` vào `runBarrier`, xóa `lastConfirmedValue` trong `setConfirmedTheme`, bọc `try/catch` cho `onConfirmed`, đồng bộ `::view-transition-group(root)` 180ms, lọc toast theo `themeToggleSeqRef`).
5. **Kiểm thử (`tests/theme-queue.test.ts`)**: Thêm 12 test (`TQ-01`..`TQ-12`).

## Kiểm chứng local
- `npm run typecheck`: exit `0`
- `npm test`: exit `0` — **14/14 file, 111/111 test pass** (`tests/theme-queue.test.ts`: 12/12)
- `npm run build`: exit `0` — Next.js `16.5.3` (Turbopack)
