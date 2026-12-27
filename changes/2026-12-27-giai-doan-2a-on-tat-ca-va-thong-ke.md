# Giai đoạn 2A — Ôn tất cả, sửa/tạm ẩn khi học, gợi ý Gõ từ & thống kê SVG

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-27` | **Loại**: `feat`, `ui`, `a11y`, `test` | **Commit**: chưa commit (working tree trên `1c8afd7`)
- Không thay đổi lược đồ DB (`src/server/db.ts`, `supabase/migrations/*`) hay dependency (`package.json`, `package-lock.json` nguyên vẹn).

## 2. Thay đổi chính
- **Ôn tất cả (`ALL_DECKS_ID = 'all'`)**: thêm nút `Ôn tất cả` trên `DeckDashboard` (chỉ 1 CTA chính theo `totalDue`) và bộ thẻ ảo `"Tất cả bộ thẻ"` trong `LexiconApp`/`StudySession` kèm badge bộ thẻ gốc; chuẩn hóa `'all' → undefined` tại `/api/study/queue` và `/api/study/undo` để học & hoàn tác xuyên deck theo hạn mức ngày toàn cục.
- **Sửa (`E`) & tạm ẩn thẻ trong `StudySession`**: mở `CardFormModal` với `allDecks` thật (không lộ đáp án qua `aria-label`, chặn `e.defaultPrevented` khi `Esc` đóng modal); giữ `sessionReviewedCount`, đồng bộ `latestUndo`, cập nhật tại chỗ hoặc tải lại hàng đợi khi chuyển bộ thẻ/tạm ẩn, khóa `editInFlightRef`/`busy`.
- **Gợi ý `Gõ từ` (`H`)**: bổ sung `buildTypedHint()` an toàn Unicode/grapheme (`Intl.Segmenter`, lọc ký tự vô hình trước `NFC`, kẹp `level` vào `[1, maxLevel]`), mở tối đa `min(total-1, ceil(total/3), 3)` ký tự để không bao giờ lộ toàn bộ đáp án.
- **Thống kê SVG thuần (`StudyInsights`)**: mở rộng `StatsSummary.insights?` ở cả SQLite và Supabase (0 query phụ), hiển thị dự báo 14 ngày tới (`15` cột, an toàn DST), tỷ lệ nhớ 30 ngày và phân bố 5 nhóm loại trừ lẫn nhau kèm `leechCount`, dùng biến CSS `var(--*)` và điều hướng bàn phím.
- **Bản vá trong cổng review**:
  - Vòng 1 (`R1I-01..05`): gỡ `aria-live="polite"` khỏi `<p>` caption `StudyInsights`; loại thẻ & tránh toast kép khi `fetchStudyQueue` lỗi sau sửa/tạm ẩn; bỏ `<clipPath rx={6}>` méo elip trong `StackedBar`; đồng bộ `vi-VN`, `lastOffset`, `fontSize={10}`; bổ sung test `API-I07`, `REP-10`, `TYPED-13`.
  - Vòng 2 (`R2I-01..03`): giảm bộ đếm `newAvailableCount`/`learningDueCount`/`reviewDueCount` khi lọc thẻ trong nhánh `catch`; khóa `busy`/`editInFlightRef` trong `handleSaveEditedCard`; tăng `svgHeight=136`/`padBottom=28` (`y=svgHeight-6`) tránh viền focus chạm nhãn `"Hôm nay"` ở `320px`.

## 3. File chạm tới
- **Core & server**: `src/core/{types,typed-answer,stats}.ts`, `src/server/{repository,supabase-repository}.ts`.
- **API & UI**: `src/app/api/study/{queue,undo}/route.ts`, `src/components/StudyInsights.tsx` *(mới)*, `src/components/{DeckDashboard,LexiconApp,StudySession}.tsx`.
- **Test**: `tests/{stats,typed-answer,repository,api-integration}.test.ts`.
- **Tài liệu**: `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, `changes/README.md`, file này.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` → `coder` → `reviewer-1` (`CHANGES_REQUESTED`: sửa `R1I-01..05` & kiểm chứng trước `reviewer-2`) → `reviewer-2` (`CHANGES_REQUESTED`: sửa `R2I-01..03` & kiểm chứng trước `security-auditor`) → `security-auditor` (`APPROVE_WITH_NOTES`, `0/0/0/1/1`: Low `S-14`, Info `S-15`) → `changelog-writer`.
- **Lệnh kiểm chứng (PowerShell 5.1)**: `npm run typecheck` (`exit 0`), `npm test` (`exit 0`, **15/15** test files, **130/130** tests, `1.05s`), `npm run build` (`exit 0`, Next.js `16.5.3` Turbopack, `25` dynamic routes không tính `/_not-found` + `ƒ Proxy`).
- **Bảo mật (trích `docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev --json` `exit 0` (`0` vulns / `89` prod deps), `0` secret, `0` `.map` trong `.next/static`.
- **Mục giữ nguyên / hoãn** (lý do & nguồn quyết định trong `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `docs/SECURITY_AUDIT.md`): `S-03`, `S-04`, `S-06`, `S-09`, `S-13`, `S-14`, `S-15`, `R1I-06..12`, `R2I-04..07`.
