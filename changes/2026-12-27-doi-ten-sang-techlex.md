# Đổi tên dự án sang TechLex

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-27` | **Loại**: `chore`, `refactor`, `docs`, `test` | **Commit**: chưa commit (working tree trên `a56a02e`)
- Đổi toàn bộ định danh thương hiệu hướng người dùng từ `AeroMech Lexicon` sang **`TechLex`** (giữ nguyên phụ đề chuyên ngành Cơ khí – Hàng không).
- Không thêm hay nâng cấp dependency (`package-lock.json` chỉ đổi đúng 2 dòng `name`), không phá dữ liệu/cookie/URL cũ.

## 2. Thay đổi chính
- **Giao diện, Metadata & Quy tắc**: cập nhật `<title>` (`TechLex — Cơ khí & Hàng không SRS`, `/login` kế thừa tự động), header (`AppHeader`), trang đăng nhập (`LoginForm`), footer (`LexiconApp`), cùng `AGENTS.md` (giữ `AeroMech Lexicon` ở dòng tên thư mục vật lý) và `changes/README.md`.
- **Gói & Tài sản Excel**: đổi `name` sang `"techlex"` trong `package.json` (kèm `description`) và `package-lock.json`; cập nhật `scripts/generate-template-xlsx.mjs` và sinh lại `public/mau-nhap-the-huong-dan.xlsx` (`15.687 → 15.671` bytes, chỉ đổi `Hướng dẫn!A1` và `Hướng dẫn!B9`, `0` công thức).
- **Sao lưu & tên sheet dự phòng**: đổi tên file tải về sang `techlex-backup-YYYY-MM-DD.json` (`GET /api/backup`, `SettingsModal`) — **tương thích ngược 100%** khi khôi phục bản `aeromech-lexicon-backup-*.json` cũ (vì `validateAppState` không kiểm tra brand/filename); đổi fallback `sanitizeSheetName` sang `'TechLex'`.
- **Kiểm thử hồi quy**: cập nhật `API-I06` (`REN-01`) kiểm tra `techlex-backup-`; bổ sung `REN-02` (`XLS-06`: fallback `'TechLex'`) và `REN-03` (`XLS-09`: sheet `Hướng dẫn` chứa `TechLex`, `0` `aeromech`).
- **Giữ nguyên tránh phá vỡ**: `data/lexicon.db`, cookie `lexicon_theme`, `seed-aero-*`, định danh TS/animation nội bộ, URL `/mau-*.xlsx`, `public/mau-tu-vung-co-khi-hang-khong.xlsx`, tài liệu/changelog lịch sử, 3 migration SQL đã áp dụng, và tên/URL remote GitHub/Vercel/Supabase.

## 3. File chạm tới
- **Cấu hình & quy tắc (4)**: `package.json`, `package-lock.json`, `AGENTS.md`, `changes/README.md`.
- **Ứng dụng & core (7)**: `src/app/layout.tsx`, `src/app/api/backup/route.ts`, `src/components/{AppHeader,LexiconApp,LoginForm,SettingsModal}.tsx`, `src/core/excel.ts`.
- **Template & test (4)**: `scripts/generate-template-xlsx.mjs`, `public/mau-nhap-the-huong-dan.xlsx`, `tests/{api-integration,excel}.test.ts`.
- **Tài liệu (4 + mới)**: `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, file này.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` → `coder` (`genTemplate=0`, `typecheck=0`, `test=0`, `build=0`) → `reviewer-1` (`APPROVE`, `0` actionable) → `reviewer-2` (`APPROVE`, `0` actionable) → `security-auditor` (`APPROVE`, `0/0/0/0/0`) → `changelog-writer`.
- **Lệnh kiểm chứng (theo `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`)**: `npm run typecheck` (`exit 0`), `npm test` (`exit 0`, **15/15** test files, **135/135** tests), `npm run build` (`exit 0`, Next.js `16.5.3` Turbopack), `npm ls --depth=0` (`exit 0`, `techlex@1.0.0`).
- **Bảo mật (theo `docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev --json` `exit 0` (`0` vulns / `89` prod deps), `0` công thức/macro/link ngoài trong `mau-nhap-the-huong-dan.xlsx`, `0` secret, `0` `.map` trong `.next/static`.
- **Mục giữ nguyên / hoãn** (lý do & nguồn quyết định trong `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`): `R1K-01..12`, `R2K-01..04`, cùng nền `S-03`, `S-04`, `S-06`, `S-09`, `S-13..16`.
