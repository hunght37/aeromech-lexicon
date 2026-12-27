# Thư mục `changes/` — Nhật ký thay đổi gọn theo từng task

Mỗi task thay đổi **TechLex** tạo đúng **1 file Markdown** theo quy ước:

```text
changes/YYYY-MM-DD-<slug-khong-dau>.md
```

- **Độ dài mục tiêu**: `~25–40` dòng. **Không** dán diff thô hay chép lại toàn bộ báo cáo review/bảo mật (chỉ tóm tắt kết quả và ghi rõ mã mục chủ đích giữ nguyên/hoãn nếu có).
- **Commit đi kèm**: `1 task = 1 atomic commit` theo Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `security:`, `test:`), tiêu đề `≤ 72` ký tự. Chỉ `push` sau khi toàn bộ cổng kiểm tra đều pass.
- **Phân vai**: `CHANGELOG.md` giữ gạch đầu dòng ngắn hướng người dùng kèm link sang file trong `changes/`; `changes/` lưu vết triển khai và kiểm chứng của từng đợt.

## Mẫu 4 mục ngắn

1. **Phạm vi / Commit**: Ngày, loại thay đổi (`feat`/`fix`/`refactor`/`docs`/`chore`/`security`/`test`), commit (nếu có).
2. **Thay đổi chính**: Gạch đầu dòng ngắn bằng tiếng Việt nêu lý do và kết quả.
3. **File chạm tới**: Liệt kê ngắn file tạo mới / chỉnh sửa / xóa.
4. **Kiểm chứng**: Lệnh đã chạy (`typecheck`, `test`, `build`, smoke test...) kèm exit code thực tế và kết luận các cổng.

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
- [2026-12-25-xoa-formula-example-notes-cloze.md](./2026-12-25-xoa-formula-example-notes-cloze.md) — Xóa `formula`/`example`/`notes`, `FormulaBlock` và `Cloze`, thêm `src/core/text.ts`, chuẩn hóa Excel 9 cột, migration SQLite/Supabase và quy tắc commit/changelog gọn (`APPROVE`, `0/0/0/0/0`).
- [2026-12-27-goi-a-sua-loi-va-toi-uu-ui.md](./2026-12-27-goi-a-sua-loi-va-toi-uu-ui.md) — Gói A: sửa auto-map Excel, chấm điểm gõ từ, A11y `<Switch>`/`StudySession`/`ReviewHeatmap`, tối ưu màu & `375px`; hoàn tất đủ cổng tuần tự (`APPROVE`, `0/0/0/0/1` Info `S-13`).
- [2026-12-27-giai-doan-2a-on-tat-ca-va-thong-ke.md](./2026-12-27-giai-doan-2a-on-tat-ca-va-thong-ke.md) — Giai đoạn 2A: `Ôn tất cả` xuyên bộ thẻ, sửa (`E`)/tạm ẩn ngay trong phiên học, gợi ý `Gõ từ` (`H`) và bảng thống kê SVG `StudyInsights`; hoàn tất đủ cổng tuần tự (`APPROVE_WITH_NOTES`, `0/0/0/1/1`, `130/130` tests).
- [2026-12-27-giai-doan-2b-thao-tac-hang-loat-va-phat-am.md](./2026-12-27-giai-doan-2b-thao-tac-hang-loat-va-phat-am.md) — Giai đoạn 2B: lọc `cardType`/`suspended`, thao tác hàng loạt 6 hành động (`POST /api/cards/bulk` + RPC `bulk_cards_tx`), cài đặt `autoPlayAudio`/`speechRate` và migration additive; hoàn tất đủ cổng tuần tự (`APPROVE`, `0/0/0/0/1` Info `S-16`, `135/135` tests).
- [2026-12-27-doi-ten-sang-techlex.md](./2026-12-27-doi-ten-sang-techlex.md) — Đổi tên thương hiệu hướng người dùng sang **TechLex** trên 15 file (giữ nguyên DB/cookie/seed/migration/URL mẫu và tương thích restore bản sao lưu cũ); hoàn tất đủ cổng tuần tự (`APPROVE`, `0/0/0/0/0`, `135/135` tests).
- [2026-12-27-rut-gon-title-techlex.md](./2026-12-27-rut-gon-title-techlex.md) — Rút gọn `metadata.title` tại `src/app/layout.tsx:8` thành **`TechLex`** (giữ nguyên `metadata.description`); hoàn tất đủ cổng tuần tự (`APPROVE`, `0/0/0/0/0`, `135/135` tests).
- [2026-12-27-tu-dong-tao-2-loai-the-con-lai.md](./2026-12-27-tu-dong-tao-2-loai-the-con-lai.md) — Tự động tạo 2 loại thẻ còn lại chưa có trong cùng bộ thẻ khi tạo thẻ mới (công tắc mặc định bật, SQLite/RPC nguyên tử kèm khóa tư vấn, toast chi tiết); hoàn tất đủ cổng tuần tự (`APPROVE`, `0/0/0/0/3` Info `S-17..19`, `142/142` tests).
- [2026-12-27-xoa-definition-en-va-katex.md](./2026-12-27-xoa-definition-en-va-katex.md) — Xóa `definitionEn`, `katex`/`@types/katex`, `MathText`, `src/core/math.ts` và chuẩn hóa Excel/schema **8 cột** (tương thích ngược backup JSON v1, migration SQLite/Supabase zero-downtime, khép `S-05`); hoàn tất đủ cổng tuần tự (`APPROVE`, `0/0/0/0/3` Info `S-20..22`, `131/131` tests).
- [2026-12-27-cap-nhat-tu-loai-va-nhan-anh-viet.md](./2026-12-27-cap-nhat-tu-loai-va-nhan-anh-viet.md) — Chuẩn hóa nhãn `Từ loại`, thêm 4 checkbox từ loại đồng bộ hai chiều qua `src/core/pos.ts`, hoán đổi nhãn/placeholder `Tiếng Anh` ↔ `Tiếng Việt` theo `cardType` trong `CardFormModal`; hoàn tất đủ cổng tuần tự (`APPROVE`, `0` lỗi diff, `139/139` tests).
- [2026-12-28-bo-cuc-2-hang-va-bang-tu-loai.md](./2026-12-28-bo-cuc-2-hang-va-bang-tu-loai.md) — Xếp `CardFormModal` thành 2 hàng (`Tiếng Anh`/`Tiếng Việt`, `Phiên âm`/`Từ loại`) và chuyển 4 ô chọn từ loại sang bảng nổi bên phải modal (`>= 1168px`, rơi xuống dưới ở màn hẹp, `Esc` đóng trước modal); hoàn tất đủ cổng tuần tự (`APPROVE`, `0` lỗi cần hành động, `139/139` tests).
- [2026-12-28-them-2-loai-the-trac-nghiem.md](./2026-12-28-them-2-loai-the-trac-nghiem.md) — Thêm 2 loại thẻ trắc nghiệm (`mcq_en_vi`, `mcq_vi_en`) độc lập SRS với `src/core/mcq.ts`, tab `Trắc nghiệm`, migration SQLite & Supabase (chưa áp DB thật); hoàn tất đủ cổng tuần tự (`APPROVE`, `0` Critical/High/Medium, `147/147` tests).
- [2026-12-28-nhap-excel-nhieu-loai-the.md](./2026-12-28-nhap-excel-nhieu-loai-the.md) — Nhập Excel/CSV chọn đồng thời 1–5 loại thẻ (`planImportCommit` theo `(normTerm, cardType)`, trần `20.000` thẻ / `16 MiB` UTF-8, `0` migration mới); hoàn tất đủ cổng tuần tự (`APPROVE`, `0` Critical/High/Medium, `156/156` tests).
