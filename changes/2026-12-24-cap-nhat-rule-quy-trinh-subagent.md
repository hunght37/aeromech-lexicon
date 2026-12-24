# Cập nhật quy tắc quy trình subagent bắt buộc trong `AGENTS.md`

## 1. Ngày & Phạm vi
- **Ngày**: `2026-12-24`
- **Loại thay đổi**: `docs`
- **Trạng thái Git / Deploy**: Chỉ thay đổi tài liệu quy tắc cục bộ (chưa push lên `origin/master`).

## 2. Tóm tắt thay đổi
Bổ sung quy trình bắt buộc theo đúng thứ tự vào `AGENTS.md` (Mục 7, Mục 8 và Mục 9) cho mọi tính năng/thay đổi mã nguồn về sau:
1. **`planner`** viết/cập nhật kế hoạch trong `docs/PLAN.md` trước khi code.
2. **`coder`** triển khai theo kế hoạch và đạt xanh `typecheck`, `test`, `build`.
3. **2 vòng review độc lập**: `reviewer-1` (sửa nếu có lỗi) → `reviewer-2` kiểm tra độc lập lại (sửa nếu có lỗi).
4. **`security-auditor`** kiểm toán bảo mật sau khi hoàn tất 2 vòng review (cập nhật `docs/SECURITY_AUDIT.md`, sửa và kiểm chứng lại nếu có lỗ hổng `Critical`/`High`).
5. **`changelog-writer`** cập nhật `CHANGELOG.md` sau cùng (kèm ghi chú chi tiết trong `changes/`).

## 3. Danh sách file liên quan
- **Chỉnh sửa**: `AGENTS.md`, `changes/README.md`
- **Tạo mới**: `changes/2026-12-24-cap-nhat-rule-quy-trinh-subagent.md`

## 4. Kiểm chứng thực tế
- Thay đổi chỉ là tài liệu quy tắc (`*.md`), không chỉnh sửa mã nguồn `src/`, `tests/` hay cấu hình.
- Đối chiếu trực tiếp các mục 7, 8, 9 trong `AGENTS.md` và giữ nguyên hai khối tự sinh của Next.js (`nextjs-agent-rules`, `nextjs-agent-upgrade`).
