# Gói A — Sửa lỗi tồn đọng & hoàn thiện UI

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-27` | **Loại**: `fix`, `ui`, `a11y`, `docs` | **Commit**: chưa commit (working tree trên `b59cbff`)
- Không thay đổi DB/SQLite/Supabase migration, API hay dependency (`package.json`, `package-lock.json` nguyên vẹn).

## 2. Thay đổi chính
- **Excel (`R2G-01`)**: đưa rule `synonyms`/`antonyms` lên trước `meaningVi` và thêm lookbehind `O(1)` tránh ánh xạ nhầm cột đồng/trái nghĩa (kể cả cột lặp) sang `meaningVi`; thêm test `XLS-11a..d`.
- **Công tắc (`R2E-01`)**: đổi viền/nút tắt `<Switch>` sang `border-muted`/`bg-muted` (khi bật dùng `bg-surface`), đạt tương phản WCAG 1.4.11 (`5.61–6.89:1` khi tắt, `6.96–11.50:1` khi bật).
- **Màn học (`R2C-05`, `R2-08`, `R2G-02`)**: thêm roving `tabIndex` và phím mũi tên/`Home`/`End` (có guard IME) cho mode `tablist`; tái sử dụng `CARD_TYPE_META`; bỏ dòng `Đáp án:` lặp khi gõ sai (`caseDiffers` giữ nguyên).
- **Chấm điểm gõ từ (`R2C-03`)**: lọc `[\u00AD\u200B\u200E\u200F\uFEFF]` (giữ `\u200C`/`\u200D` bảo toàn emoji ZWJ) và đồng nhất Greek final sigma `ς → σ` qua `foldForCompare()`; thêm test `TYPED-09..10`.
- **Heatmap (`R2F-01..03`)**: tinh chỉnh Light `--heat-1: #86dca7` và Dark `--heat-future-border: #5f758a`, căn nửa pixel ô `isFuture` `1× DPR`, nhãn tuần động + định dạng `vi-VN`, đổi SVG sang `role="group"` với ô `role="button"`, điều hướng mũi tên, ghim ngày và caption chi tiết.
- **Tài liệu & `375px` (`R1G-04`, `R2C-05`, `R2D-03(2)`)**: gỡ `, \`import-store.ts\`` khỏi `AGENTS.md:26`; xếp toolbar `DeckDashboard` 2 hàng gọn trên `< sm`; rút placeholder `#card-pos` còn `"n., abbr., law"`.
- **Bản vá trong cổng review**: Vòng 1 (`R1H-01..05`: `padTop/Right/Bottom`, tách `sr-only` `aria-live`, `skipTypedAutofocusRef`, lọc `pointerType === 'mouse'`, thu gọn `gap` hàng 2 `DeckDashboard`); Vòng 2 (`R2H-01..03`: lọc ký tự ẩn **trước** `NFC`, `focus-visible:outline-offset-[3px]` + pad `6`, siết phạm vi `skipTypedAutofocusRef`).

## 3. File chạm tới
- **Mã nguồn (`src/`)**: `src/app/globals.css`, `src/core/{excel,typed-answer}.ts`, `src/components/ui/switch.tsx`, `src/components/{CardFormModal,DeckDashboard,ReviewHeatmap,StudySession}.tsx`.
- **Test**: `tests/{excel,typed-answer}.test.ts`.
- **Tài liệu**: `AGENTS.md`, `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, `changes/README.md`, file này.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` → `coder` → `reviewer-1` (`CHANGES_REQUESTED`, sửa `R1H-01..05` & kiểm chứng trước `reviewer-2`) → `reviewer-2` (`CHANGES_REQUESTED`, sửa `R2H-01..03` & kiểm chứng trước `security-auditor`) → `security-auditor` (`APPROVE`, `0/0/0/0/1` Info `S-13`) → `changelog-writer`.
- **Lệnh kiểm chứng (PowerShell 5.1)**: `npm run typecheck` (`exit 0`), `npm test` (`exit 0`, **15/15** test files, **120/120** tests, `1.00s`), `npm run build` (`exit 0`, Next.js `16.5.3` Turbopack, `25` dynamic routes + `ƒ Proxy`).
- **Bảo mật (trích `docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev --json` `exit 0` (`0` lỗ hổng / `89` prod deps), `0` secret, `0` `.map` trong `.next/static`.
- **Mục giữ nguyên / hoãn** (lý do & nguồn quyết định trong `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`): `R1H-06..13`, `R2H-04`, `R2H-05`, `S-03`, `S-04`, `S-06`, `S-09`, `S-13`.
