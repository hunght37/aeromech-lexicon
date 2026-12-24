# Dọn nhãn các trường trong `CardFormModal.tsx`

## 1. Ngày & Phạm vi
- **Ngày**: `2026-12-24`
- **Commit**: chưa commit (working tree dựa trên `4fae2c4`)
- **Loại thay đổi**: `fix`, `docs`
- **Phạm vi mã nguồn**: duy nhất `src/components/CardFormModal.tsx` (không chạm `src/core/types.ts`, `src/core/excel.ts`, `src/core/validation.ts`, `src/components/ImportWizard.tsx`, `scripts/`, `public/*.xlsx`, `tests/`, API hay schema).

## 2. Tóm tắt thay đổi
- Thực hiện đúng yêu cầu tối giản hóa nhãn biểu mẫu thêm/sửa thẻ:
  - Xóa toàn bộ phần chú thích trong ngoặc `(...)` và 2 thẻ `<code>` thừa bên trong 8 thẻ `<Label>`.
  - Đổi `Học phần / Thẻ phân loại (ngăn bằng dấu phẩy hoặc ;)` thành `Thẻ phân loại`.
  - Bỏ dấu `*` sau `Nghĩa tiếng Việt` (`card-meaning-vi`) — chỉ thay đổi hiển thị, **giữ nguyên validation bắt buộc** ở cả client (`CardFormModal.tsx:139-141`) lẫn server (`src/core/validation.ts:260-263`).
  - Xóa `(IPA)` ở nhãn `Phiên âm` (`card-ipa`).
- Chi tiết 9 thẻ `<Label>` được chỉnh (`+9/-15` dòng):
  - `card-ipa` (`:256`): `Phiên âm (IPA)` → `Phiên âm`
  - `card-meaning-vi` (`:279`): `Nghĩa tiếng Việt *` → `Nghĩa tiếng Việt`
  - `card-def-en` (`:290`): `Định nghĩa tiếng Anh (hỗ trợ KaTeX nội tuyến $...$)` → `Định nghĩa tiếng Anh`
  - `card-formula` (`:301`): `Công thức / Phương trình (LaTeX / KaTeX)` → `Công thức / Phương trình`
  - `card-example` (`:319`): `Câu ví dụ (hỗ trợ đánh dấu {{thuật ngữ}} cho Cloze)` → `Câu ví dụ`
  - `card-colloc` (`:330`): `Cụm từ đi kèm / Thuật ngữ liên quan (ngăn bằng ; hoặc |)` → `Cụm từ đi kèm / Thuật ngữ liên quan`
  - `card-syn` (`:341`): `Đồng nghĩa (Synonyms)` → `Đồng nghĩa`
  - `card-ant` (`:352`): `Trái nghĩa (Antonyms)` → `Trái nghĩa`
  - `card-tags` (`:374`): `Học phần / Thẻ phân loại (ngăn bằng dấu phẩy hoặc ;)` → `Thẻ phân loại`
- Giữ nguyên `card-notes` (`Ghi chú / Đơn vị / Tham chiếu`), 4 nhãn ngoài phạm vi (`Bộ thẻ *`, `Loại thẻ *`, `Thuật ngữ / Cụm từ *`, `Từ loại / Phân loại`), `<DialogDescription className="sr-only">`, `CARD_FIELD_META` (`src/core/types.ts`) để bảo toàn hợp đồng xuất/nhập Excel, và toàn bộ logic state/handler/KaTeX preview.

## 3. Danh sách file liên quan
- **Tạo mới**:
  - `changes/2026-12-24-don-nhan-card-form-modal.md`
- **Chỉnh sửa**:
  - `src/components/CardFormModal.tsx`
  - `docs/PLAN.md`
  - `docs/REVIEW_ROUND_1.md`
  - `docs/REVIEW_ROUND_2.md`
  - `docs/SECURITY_AUDIT.md`
  - `CHANGELOG.md`
  - `changes/README.md`
- **Xóa**: không có.

## 4. Kiểm chứng thực tế
- **Quy trình 6 cổng bắt buộc (`AGENTS.md`)**: hoàn tất tuần tự cả 6 cổng **`planner` → `coder` → `reviewer-1` → `reviewer-2` → `security-auditor` → `changelog-writer`**:
  - `planner` (`docs/PLAN.md`): thêm kế hoạch bổ sung `## Kế Hoạch Bổ Sung — 2026-12-24 (Dọn nhãn CardFormModal)`.
  - `reviewer-1` (`docs/REVIEW_ROUND_1.md`): **`APPROVE`** — P0: **0**, P1: **0**, P2: **1** (`R1D-01`), P3: **2** (`R1D-02`, `R1D-03`).
  - `reviewer-2` (`docs/REVIEW_ROUND_2.md`): **`APPROVE`** — P0: **0**, P1: **0**, P2: **1** (`R2D-01`, lỗi a11y có sẵn), P3: **2** (`R2D-02`, `R2D-03`); toàn bộ cặp màu trong `CardFormModal.tsx` đạt WCAG AA (thấp nhất `6.10:1` Dark / `6.46:1` Light).
  - `security-auditor` (`docs/SECURITY_AUDIT.md`): **`APPROVE`** — diff nhãn: Critical **0**, High **0**, Medium **0**, Low **0**, Info **1** (`S-11`); rà soát riêng commit `d0bf74a`: Critical **0**, High **0**, Medium **0**, Low **0**, Info **1** (`S-12`). `npm audit --omit=dev` (theo `docs/SECURITY_AUDIT.md`): exit **`0`**, **0** lỗ hổng trên **89** prod dependencies; `npm audit` đầy đủ giữ nguyên **3** gói `dev: true` (`S-04`).
- **Lệnh kiểm chứng chạy trực tiếp**:
  - `npm run typecheck` (`tsc --noEmit`): **exit `0`** (0 lỗi TypeScript).
  - `npm test` (`vitest run`): **exit `0`** — **15/15 test files, 123/123 tests passed** (`1.58s`).
  - `npm run build` (`next build`, Next.js `16.5.3` Turbopack): **exit `0`** (compile `957ms`, TS `1743ms`, 25 dynamic routes + `ƒ Proxy (Middleware)`).
- **Ghi chú info / hoãn (không chặn phát hành)**:
  - `R1D-01` / `S-11`: `Nghĩa tiếng Việt` bỏ `*` theo yêu cầu trực tiếp trong khi `Bộ thẻ *`, `Loại thẻ *`, `Thuật ngữ / Cụm từ *` vẫn giữ `*` (validation không đổi).
  - `R2D-01` *(P2 có sẵn)*: bổ sung `id="card-form-error" role="alert"` và `aria-required` / `aria-invalid` / `aria-describedby` ở đợt cải thiện a11y sau.
  - `R1D-02`, `R1D-03`, `R2D-02` *(P3)*: placeholder chỉ minh họa `;`, khác biệt chủ đích với `CARD_FIELD_META`, và số dòng trước khi sửa trong `docs/PLAN.md` §2/§5 (`303–305` → `301`, ..., `380` → `374`).
  - `R2D-03` *(P3)*: thêm `gap-3` ở hàng `Tạm ẩn`, chỉnh placeholder `Từ loại / Phân loại` ở `375px` và làm rõ `DialogDescription`.
  - `S-12` *(Info, thuộc `d0bf74a`)*: tra cứu plain object (`DIFF_CLASS`, `DIFF_SR_LABEL`, `CARD_TYPE_ICONS`) bằng union tĩnh nội bộ.
