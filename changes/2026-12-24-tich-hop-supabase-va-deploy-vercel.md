# Thay đổi ngày 2026-12-24 — Tích hợp Supabase Postgres, Supabase Auth & Deploy Vercel

- **Loại**: `feat`, `security`, `test`, `docs`
- **Hạ tầng**:
  - Supabase project: `aeromech-lexicon` (`ifypvicnnqgduehafjkc`, region `ap-southeast-1` Singapore)
  - Vercel project: `hunght37s-projects/aeromech-lexicon` (`prj_LbexZma6d51lGjkywfSUO9AHDyOS`, linked `hunght37/aeromech-lexicon` nhánh `master`)

## Tóm tắt
1. **Schema & RLS Supabase Postgres** (`supabase/migrations/20261224000000_init_aeromech_schema.sql`):
   - Tạo 5 bảng (`app_meta`, `decks`, `cards`, `review_logs`, `settings`) và 9 index.
   - Bật RLS trên toàn bộ 5 bảng (`TO authenticated`, `(select auth.uid()) = user_id`), thu hồi quyền của `PUBLIC`/`anon`, chỉ dùng **publishable key** (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, không dùng `service_role` hay mật khẩu DB).
   - Tạo 6 hàm RPC giao dịch `SECURITY INVOKER` (`SET search_path = ''`): `ensure_seeded_tx`, `apply_review_tx`, `undo_latest_review_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`.
   - `get_advisors` (`security`): **0 cảnh báo**.
2. **Lớp repository bất đồng bộ chạy kép (`src/server/`, `src/lib/supabase/`, `src/proxy.ts`)**:
   - Chạy **Supabase Postgres + Supabase Auth** tự động khi có `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (không động tới `node:sqlite` hay thư mục `data/` trên Vercel).
   - Giữ nguyên **SQLite `node:sqlite`** cho môi trường local/test khi chưa cấu hình Supabase.
   - `src/proxy.ts` (chuẩn Next.js `16.5.3`) làm mới phiên qua `supabase.auth.getClaims()`.
   - Remap UUID riêng cho từng người dùng khi seed (`remapSeedForUser`) và khi khôi phục backup (`remapBackupForUser`), phân trang `.range()` theo cụm 1.000 dòng.
3. **Xác thực Supabase Auth phía server** (giữ nguyên CSP `connect-src 'self'`):
   - Route Handlers: `/api/auth/login`, `/api/auth/signup`, `/api/auth/logout`, `/auth/confirm` (allow-list `EmailOtpType`, không open-redirect).
   - Giao diện `/login` (`src/components/LoginForm.tsx`) đồng bộ phong cách Editorial Scholarly Studio sáng/tối + nút **Đăng xuất** trong `AppHeader.tsx`.
   - Chặn `401` sớm ở các route mutation/upload trước khi đọc payload lớn.
4. **Cấu hình Vercel**: đã đặt `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` cho `production`, `preview`, `development`.

## Kiểm chứng local trước khi push
- `npm run typecheck`: exit `0`
- `npm test`: exit `0` — **12/12 file, 94/94 test pass** (gồm 5 test mới trong `tests/supabase-helpers.test.ts`)
- `npm run build`: exit `0` — Next.js `16.5.3` (Turbopack), nhận diện `ƒ Proxy (Middleware)`
- Quét bảo mật trên `src/`: 0 kết quả cho `service_role`, `sb_secret_`, `eyJhbGci`, `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `localStorage`, `any`, `@ts-ignore`.

## Kiểm chứng production trên Vercel
- Deployment: `dpl_8dXWfb4Hp9oujazsyBbuVPRZGix1` (`READY`, `master`, commit `5330ecd`)
- URL production: `https://aeromech-lexicon.vercel.app`
- `GET /` → `307 /login`
- `GET /login` → `200`
- `GET /api/health` → `200` (`{"ok":true,"db":"supabase","mode":"supabase","authenticated":false}`)
- `GET /api/decks` (chưa đăng nhập) → `401`
- `POST /api/auth/login` (email sai) → `400`
- `POST /api/auth/login` (evil `Origin`) → `403`
- `GET /mau-tu-vung-co-khi-hang-khong.xlsx` → `200`
- `GET /mau-nhap-the-huong-dan.xlsx` → `200`
- Đầy đủ header HSTS, CSP (`connect-src 'self'`), `nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`.
