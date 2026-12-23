# Thay đổi ngày 2026-12-24 — Thêm file Excel template hướng dẫn, dừng server & tạo thư mục `changes/`

- **Loại**: `feat`, `test`, `docs`, `chore`
- **Phạm vi**: Excel template tự hướng dẫn, giao diện tải template, kiểm thử, quy tắc ghi nhận thay đổi trong `changes/`, chuẩn bị đẩy lên GitHub.

## Tóm tắt
1. **Thêm file Excel template hướng dẫn (`public/mau-nhap-the-huong-dan.xlsx`, `17.339` bytes)** sinh bằng script `scripts/generate-template-xlsx.mjs` (`npm run generate:template`):
   - **Sheet 1 `Hướng dẫn`**: quy trình 5 bước nhập thẻ, giải thích chi tiết đủ 12 cột (chỉ rõ cột **BẮT BUỘC** / tùy chọn), quy ước `{{cloze}}`, KaTeX `$...$`, dấu ngăn cách collocations/tags, cảnh báo formula Excel và giới hạn an toàn (`10 MB`, `10.000 dòng`, `100 cột`, `2.000 ký tự/ô`).
   - **Sheet 2 `Nhập thẻ tại đây`**: đúng 12 tiêu đề cột tiếng Việt khớp `CARD_FIELD_META` (tự động nhận diện 12/12 cột khi nhập), auto-filter ở dòng 1, độ rộng cột thoáng và 3 dòng ví dụ minh họa (`Mach number`, `torque`, `angle of attack`).
2. **Gắn nút tải template trong UI**: thêm nút `Template hướng dẫn` ở `DeckDashboard.tsx` và `Template hướng dẫn thêm thẻ` ở `ImportWizard.tsx` (giữ nguyên nút tải `mau-tu-vung-co-khi-hang-khong.xlsx` 25 thuật ngữ).
3. **Bổ sung kiểm thử `XLS-09`**: xác minh `public/mau-nhap-the-huong-dan.xlsx` đọc được 2 sheet, tự ánh xạ 12/12 cột trên `Nhập thẻ tại đây`, 3/3 dòng hợp lệ, 0 dòng lỗi và tất cả công thức hợp lệ qua `isRenderableFormula()`.
4. **Dừng server nền**: đã tắt tiến trình `next start` tại `http://127.0.0.1:3000` (cổng `3000` trống).
5. **Thiết lập thư mục `changes/`**: thêm `changes/README.md`, bản ghi hồi cố `changes/2026-12-24-v1.0.0-khoi-tao-va-kiem-toan.md`, bản ghi hiện tại, và cập nhật quy tắc bắt buộc ghi log vào `changes/` trong `AGENTS.md`.

## File tạo mới / chỉnh sửa
- Tạo mới: `scripts/generate-template-xlsx.mjs`, `public/mau-nhap-the-huong-dan.xlsx`, `changes/README.md`, `changes/2026-12-24-v1.0.0-khoi-tao-va-kiem-toan.md`, `changes/2026-12-24-them-excel-template-va-thu-muc-changes.md`
- Chỉnh sửa: `package.json`, `src/components/DeckDashboard.tsx`, `src/components/ImportWizard.tsx`, `tests/excel.test.ts`, `AGENTS.md`

## Kiểm chứng thực tế
- `npm run generate:template`: exit `0` (`3 example rows, 2 sheets, 17339 bytes`)
- `npm run typecheck`: exit `0`
- `npm test`: exit `0` — **11/11 test files passed, 89/89 tests passed** (`951ms`, `tests/excel.test.ts` có `9` tests gồm `XLS-09`)
- `npm run build`: exit `0` — Next.js `16.5.3` (Turbopack), 20 route động
- Kiểm tra cổng `3000`: không còn tiến trình listen
