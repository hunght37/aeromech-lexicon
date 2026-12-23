# Thay đổi ngày 2026-12-24 — Bắt buộc xác nhận Gmail khi đăng nhập & thêm nút gửi lại email

- **Loại**: `fix`, `security`, `feat`, `test`
- **Phạm vi**: `/api/auth/login`, `/api/auth/signup`, `/api/auth/resend`, `LoginForm.tsx`

## Tóm tắt
1. **Bắt buộc xác nhận email ở lớp ứng dụng (defense-in-depth)**:
   - `src/app/api/auth/login/route.ts`: kiểm tra tường minh `data.user.email_confirmed_at`; nếu chưa xác nhận thì gọi `supabase.auth.signOut()` ngay và trả HTTP `403` kèm `code: 'email_not_confirmed'`. Cũng trả `code: 'email_not_confirmed'` khi Supabase báo lỗi `Email not confirmed`.
   - `src/app/api/auth/signup/route.ts`: nếu Supabase trả session cho tài khoản chưa có `email_confirmed_at`, tự động `signOut()` ngay và trả `needsEmailConfirmation: true`.
2. **Thêm endpoint `POST /api/auth/resend`**:
   - Bảo vệ CSRF qua `assertSameOrigin`, giới hạn dung lượng JSON, kiểm tra định dạng email, gửi lại qua `supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo } })`.
   - Không làm lộ email tồn tại/không tồn tại (trả thông báo chung ở lỗi không phải rate-limit), xử lý `429` thân thiện và gắn header `no-store`.
3. **Nút "Gửi lại email" trong `src/components/LoginForm.tsx`**:
   - Hiển thị sau khi đăng ký thành công hoặc khi đăng nhập nhận `code: 'email_not_confirmed'`, kèm đếm ngược `60s` tránh chạm rate-limit SMTP mặc định của Supabase, responsive `flex-wrap`.
4. **Kiểm thử tự động (`tests/auth-email-confirm.test.ts`)**: 5 test (`AUTH-01`..`AUTH-05`).

## Kiểm chứng
- Đã chạy `npm run typecheck`, `npm test`, `npm run build` trước khi push lên `origin/master` để Vercel tự deploy.
