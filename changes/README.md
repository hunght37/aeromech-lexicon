# Thư mục `changes/` — Nhật ký thay đổi chi tiết

Mỗi lần dự án **AeroMech Lexicon** có thay đổi (tính năng mới, sửa lỗi, cập nhật tài liệu, cấu hình, kiểm thử hoặc bảo mật), tạo **một file Markdown mới** trong thư mục này theo quy ước:

```text
changes/YYYY-MM-DD-<mo-ta-ngan-khong-dau>.md
```

## Nội dung tối thiểu của mỗi file

1. **Ngày & Phạm vi**: Ngày thực hiện, commit (nếu có), loại thay đổi (`feat`, `fix`, `docs`, `chore`, `security`, `test`).
2. **Tóm tắt thay đổi**: Mô tả ngắn gọn bằng tiếng Việt lý do và kết quả.
3. **Danh sách file liên quan**: Tạo mới / chỉnh sửa / xóa.
4. **Kiểm chứng thực tế**: Các lệnh đã chạy (`typecheck`, `test`, `build`, kiểm tra thủ công...) và kết quả thực tế.

> Lưu ý: `CHANGELOG.md` ở thư mục gốc dùng để tổng hợp theo từng phiên bản phát hành (Keep a Changelog), còn `changes/` lưu vết chi tiết từng đợt thay đổi theo thời gian.

## Danh sách các bản ghi

- [2026-12-24-v1.0.0-khoi-tao-va-kiem-toan.md](./2026-12-24-v1.0.0-khoi-tao-va-kiem-toan.md) — Khởi tạo AeroMech Lexicon v1.0.0 và hoàn tất quy trình 7 subagent + bản vá Turbopack `isRepositoryError`.
- [2026-12-24-them-excel-template-va-thu-muc-changes.md](./2026-12-24-them-excel-template-va-thu-muc-changes.md) — Thêm file Excel template hướng dẫn tự hiểu, nút tải trong UI, test `XLS-09`, dừng server, thiết lập thư mục `changes/` và đẩy lên GitHub.
- [2026-12-24-tich-hop-supabase-va-deploy-vercel.md](./2026-12-24-tich-hop-supabase-va-deploy-vercel.md) — Tích hợp Supabase Postgres + RLS + Auth, dual-mode repository, `src/proxy.ts`, cấu hình và deploy Vercel.
- [2026-12-24-ho-tro-pkce-code-auth-confirm.md](./2026-12-24-ho-tro-pkce-code-auth-confirm.md) — Hỗ trợ cả `?code=` (PKCE mặc định của Supabase) bên cạnh `?token_hash=` tại `/auth/confirm`.
- [2026-12-24-bat-buoc-xac-nhan-email-va-gui-lai.md](./2026-12-24-bat-buoc-xac-nhan-email-va-gui-lai.md) — Bắt buộc `email_confirmed_at` khi đăng nhập/đăng ký, thêm `POST /api/auth/resend` và nút gửi lại email (cooldown 60s) trong `LoginForm`.
- [2026-12-24-don-chu-thua-va-toi-uu-dark-mode.md](./2026-12-24-don-chu-thua-va-toi-uu-dark-mode.md) — Dọn chữ mô tả thừa, tối ưu Dark/Light Mode tức thì (View Transitions + `theme-queue.ts`), chuyển Vercel sang `sin1`, và hoàn tất 2 vòng review (`R1B-01..07`, `R2B-01..07`).
- [2026-12-24-them-3-loai-the-don.md](./2026-12-24-them-3-loai-the-don.md) — Thêm tính năng tạo thẻ đơn với 3 loại thẻ (`basic`, `reverse`, `typed`), chấm điểm/diff Unicode phía core, migration SQLite & Supabase, và hoàn tất 2 vòng review (`R1C-01..09`, `R2C-01..05`).
- [2026-12-24-cap-nhat-rule-quy-trinh-subagent.md](./2026-12-24-cap-nhat-rule-quy-trinh-subagent.md) — Cập nhật `AGENTS.md` với quy trình bắt buộc: `planner` trước khi code → `coder` → 2 vòng review độc lập → `security-auditor` → `changelog-writer`.
- [2026-12-24-don-nhan-card-form-modal.md](./2026-12-24-don-nhan-card-form-modal.md) — Dọn 9 nhãn `<Label>` trong `src/components/CardFormModal.tsx` (bỏ chú thích ngoặc `()`, `*` sau `Nghĩa tiếng Việt`, đổi thành `Thẻ phân loại`), hoàn tất cả 6 cổng quy trình bắt buộc.
- [2026-12-24-cong-sua-loi-2-vong-va-aria-card-form.md](./2026-12-24-cong-sua-loi-2-vong-va-aria-card-form.md) — Siết cổng sửa lỗi tuần tự trong `AGENTS.md` (sửa `R1E-01`, `R1E-02` trước `reviewer-2`), tinh chỉnh ARIA không đổi giao diện cho `src/components/CardFormModal.tsx`, và ghi nhận tường minh các mục giữ nguyên/hoãn.
- [2026-12-25-nang-cap-mau-heatmap-chuoi-hoc.md](./2026-12-25-nang-cap-mau-heatmap-chuoi-hoc.md) — Nâng cấp màu sắc Heatmap chuỗi học sang dải xanh ngọc lục bảo (Emerald) với `--heat-0..4`, `--heat-0-border`, `--heat-future-border`, `--heat-today-ring`, vòng `isToday` độc lập, legend class tĩnh, hình học SVG `240×129`, và hoàn tất đủ các cổng tuần tự (`APPROVE`, `0/0/0/0/0`).
