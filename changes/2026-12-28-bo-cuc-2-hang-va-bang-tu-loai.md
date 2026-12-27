# Bố cục 2 hàng & bảng chọn `Từ loại` nổi bên phải trong `CardFormModal`

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-28` | **Loại**: `feat`, `refactor` | **Commit**: chưa commit (working tree trên `d85469d`).
- Sắp lại 4 trường chính thành 2 hàng gọn gàng và chuyển 4 ô tích chọn `Từ loại` sang bảng nổi `#card-pos-popover` bên phải modal trên màn rộng.
- `0` phụ thuộc mới, `0` migration DB; giữ nguyên `src/core/`, `tests/`, API, schema và các tệp ngoài phạm vi.

## 2. Thay đổi chính
- **Hàng 1 (`sm:grid-cols-2`)**: xếp `Tiếng Anh` và `Tiếng Việt` cùng hàng; giữ nguyên hoán đổi vị trí/ánh xạ (`term` = EN, `meaningVi` = VI) khi chọn `Thẻ ngược`.
- **Hàng 2 thẳng hàng (`h-9`)**: xếp `Phiên âm` và `Từ loại` cùng hàng; dời dòng gợi ý từ loại vào chân bảng nổi `Từ loại`.
- **Bảng nổi `#card-pos-popover`**: nhấn/focus ô `Từ loại` hoặc nút mũi tên bên phải để mở 4 ô tích chọn (`Động từ`, `Danh từ`, `Tính từ`, `Trạng từ`). Trên màn rộng (`>= 1168px`) bảng nổi bên phải modal (thoát `overflow-y-auto` qua prop `unclipped`/`scrollContainerRef` tương thích ngược trên `DialogContent`); trên màn hẹp (`375px–1167px`) rơi xuống dưới ô `Từ loại`. Nhấn `Esc` đóng bảng nổi trước khi đóng modal.
- **Hoàn thiện sau review**: sửa `R1P-01..04` (xóa cờ `skipNextFocusOpenRef`, đóng popover đầu `handleSubmit`, gắn `aria-controls` có điều kiện, dùng `clientWidth`/`clientHeight` và biên `<=`/`>=`) cùng `R2P-01..03` (`handleResize` gọi `syncPlacement(true)`, thêm `max-h-[calc(100vh-1.5rem)] overflow-y-auto` ở chế độ `side`, thêm `error` vào dependency array định vị).

## 3. File chạm tới
- **Chỉnh sửa mã nguồn (2)**: `src/components/ui/dialog.tsx`, `src/components/CardFormModal.tsx`.
- **Tài liệu & nhật ký (7)**: `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, `changes/README.md`, file này.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` (`docs/PLAN.md`) → `coder` → `reviewer-1` (`docs/REVIEW_ROUND_1.md`: P0/P1/P2=`0`, P3=`4` `R1P-01..04` đã sửa & kiểm chứng) → `reviewer-2` (`docs/REVIEW_ROUND_2.md`: P0/P1/P2=`0`, P3=`3` `R2P-01..03` đã sửa & kiểm chứng) → `security-auditor` (`docs/SECURITY_AUDIT.md`: `APPROVE`, Critical/High/Medium/Low=`0`, Info=`2` `S-26`/`S-27`) → `changelog-writer`.
- **Lệnh kiểm chứng (theo kết quả xác nhận trước cổng `changelog-writer`)**: `npm run typecheck` (`exit 0`); `npm test` (`exit 0`, **16/16** files, **139/139** tests); `npm run build` (`exit 0`); `graphify update .` (`exit 0`).
- **Bảo mật (`docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev` (`exit 0`, `0` vulnerabilities trên `87` prod packages); `0` XSS/DOM injection, clickjacking, rò listener hay prototype pollution mới.
- **Mục giữ nguyên / hoãn / ngoài phạm vi** (ID — lý do — nguồn quyết định):
  - `R1P-05` (`POS_PANEL_FALLBACK_HEIGHT = 248` thấp hơn ~`30px` ở 1 frame đầu, tự đo lại sau commit — `docs/PLAN.md` §4.1); `R1P-06` (`scrollContainerRef` chỉ dùng khi `unclipped`, đã ghi JSDoc bảo vệ caller cũ — `docs/PLAN.md` §3); `R1P-07` (kéo thanh cuộn cổ điển ở chế độ `below` đóng popover — YAGNI / `docs/PLAN.md` §4.2); `R1P-08` (nút `X` cuộn theo vùng cuộn đồng nhất nhánh `!unclipped` — `docs/PLAN.md` §3); `R1P-09` (Slot 2 ẩn `*` thị giác, giữ `aria-required="true"`; `R1O-03`, `R1O-05..09` ngoài diff — yêu cầu người dùng & `docs/PLAN.md` §1); `R1P-10` (chưa kiểm thử trình duyệt thực `CFM-POS-01..06` do giới hạn CLI; đã kiểm CSS bundle build — `AGENTS.md` §1, §7); `R1P-11` (đóng/thay thế `R1O-01`, `R1O-02` nhờ popover dọc & `<Label>` hiển thị — `docs/PLAN.md` §2, §4.2).
  - `R2P-04` (màn cảm ứng rất thấp vuốt ngoài `posFieldRef` đóng popover, tránh `scrollIntoView` gây nhảy khi `Tab` — YAGNI / `docs/REVIEW_ROUND_2.md` §5); `R2P-05` (`DialogOverlay` `bg-ink/40` & `shadow-lg` mờ nền tối có sẵn ngoài diff — phạm vi diff); `R2P-06` (nhãn `"Chọn từ loại"` lặp giữa nút, group, tiêu đề đều hợp lệ — YAGNI); `R2P-07` (không khóa input/popover khi `busy` theo `R1M-06` & viền trang trí `border-line` ngoài diff — mẫu UI hiện hữu / `R2O-07`).
  - `S-26` (inline `style={{ left, top }}` chỉ nhận số pixel từ DOM geometry & hằng số, an toàn CSP — `docs/SECURITY_AUDIT.md`); `S-27` (`z-[60]` cô lập trong stacking context `z-50` của dialog, dưới root `ToastHost` — `docs/SECURITY_AUDIT.md`); `S-04` (cảnh báo `vitest`/`tinypool`/`@vitest/mocker` chỉ thuộc `devDependencies`, `0` prod vulns — `docs/SECURITY_AUDIT.md` & `docs/PLAN.md`).
