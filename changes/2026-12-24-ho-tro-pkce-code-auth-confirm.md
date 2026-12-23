# Thay đổi ngày 2026-12-24 — Hỗ trợ cả PKCE `?code=` trên `/auth/confirm`

- **Loại**: `fix`
- **Phạm vi**: `src/app/auth/confirm/route.ts`

## Nguyên nhân
- Khi tạo tài khoản trên `https://aeromech-lexicon.vercel.app`, Supabase Auth mặc định vẫn giữ `Site URL = http://localhost:3000` và chưa thêm URL Vercel vào **Redirect URLs**, khiến link xác nhận trong Gmail trỏ về `http://localhost:3000` (`ERR_CONNECTION_REFUSED`).
- Ngoài ra, template email xác nhận mặc định của Supabase gửi tham số `?code=...` (PKCE) thay vì `?token_hash=...&type=...`, nên `/auth/confirm` trước đây chỉ xử lý `verifyOtp()`.

## Tóm tắt sửa đổi
- Bổ sung nhánh `exchangeCodeForSession(code)` (giới hạn độ dài `<= 512`, redirect nội bộ cố định về `/` hoặc `/login?error=confirm_failed`, giữ nguyên header `no-store`) bên cạnh luồng `verifyOtp(token_hash, type)`.

## File chỉnh sửa
- `src/app/auth/confirm/route.ts`
- `changes/2026-12-24-ho-tro-pkce-code-auth-confirm.md`
- `changes/README.md`

## Kiểm chứng
- Đã chạy `npm run typecheck`, `npm test`, `npm run build` trước khi push lên `origin/master` để Vercel tự deploy.
