# Rút gọn title trang thành TechLex

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-27` | **Loại**: `chore` / `docs` | **Commit**: chưa commit (working tree trên `5799abb`)
- Rút gọn `metadata.title` tại `src/app/layout.tsx:8` theo yêu cầu người dùng; giữ nguyên `metadata.description` và toàn bộ cấu hình/logic khác.
- Không thêm/nâng cấp dependency; không chạm `src/proxy.ts`, `next.config.ts`, `package.json`, `tests/`, hay `public/`.

## 2. Thay đổi chính
- Đổi `title: 'TechLex — Cơ khí & Hàng không SRS'` → `title: 'TechLex'` tại `src/app/layout.tsx:8` (`+1/-1` dòng).
- Trang `/` và `/login` không ghi đè `metadata`/`generateMetadata` nên tự kế thừa `<title>TechLex</title>` từ `RootLayout`.
- Giữ nguyên `metadata.description` (`:9–10`), `katex.min.css`, Google Fonts `<link>`, và SSR cookie `lexicon_theme` (`:18–20`, `:23`).

## 3. File chạm tới
- **Ứng dụng (1)**: `src/app/layout.tsx` (`+1/-1`).
- **Tài liệu & nhật ký (6 + mới)**: `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, `changes/README.md`, `changes/2026-12-27-rut-gon-title-techlex.md`.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` → `coder` → `reviewer-1` (`APPROVE`, `0` actionable) → `reviewer-2` (`APPROVE`, `0` actionable) → `security-auditor` (`APPROVE`, `0/0/0/0/0`) → `changelog-writer`.
- **Lệnh kiểm chứng (theo `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`)**: `npm run typecheck` (`exit 0`), `npm test` (`exit 0`, **15/15** test files, **135/135** tests), `npm run build` (`exit 0`, Next.js `16.5.3` Turbopack).
- **Bảo mật (theo `docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev --json` (`exit 0`, **`0`** vulns / **`89`** prod deps), `0` XSS/inline `<script>`/secret, `0` `.map` trong `.next/static`.
- **Mục giữ nguyên / hoãn** (chi tiết tại `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`): `R1L-01..03`, `R2L-01`, cùng nền `S-03`, `S-04`, `S-06`, `S-09`, `S-13..16`.
