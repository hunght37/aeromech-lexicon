# Cổng sửa lỗi tuần tự giữa 2 vòng review (`AGENTS.md`) & tinh chỉnh ARIA `CardFormModal.tsx`

## 1. Ngày & Phạm vi
- **Ngày**: `2026-12-24`
- **Commit**: chưa commit (working tree dựa trên `2c414f4`)
- **Loại thay đổi**: `docs`, `fix` (a11y không đổi giao diện)
- **Phạm vi mã nguồn & quy tắc**:
  - `AGENTS.md` (chỉ dòng `10`, §7, §8, §9; giữ nguyên 100% §1–§6 và 2 block Next.js tự sinh `BEGIN:nextjs-agent-rules` / `BEGIN:nextjs-agent-upgrade`).
  - `src/components/CardFormModal.tsx` (chỉ bổ sung ARIA, state `errorField`, `DialogDescription` và hàng công tắc `card-suspended`; giữ nguyên toàn bộ 13/13 nhãn `<Label>` và validation hiện có).
  - Không chạm `src/core/*`, `src/server/*`, `src/app/*`, `src/components/ui/*`, `src/hooks/*`, `tests/`, `public/`, `scripts/` hay `package.json`.

## 2. Tóm tắt thay đổi
- **Siết quy trình cổng sửa lỗi tuần tự trong `AGENTS.md`**:
  - Cập nhật §7, §8, §9 và danh sách mở đầu dòng `:10` để bắt buộc sửa xong & kiểm chứng lại (`npm run typecheck`, `npm test`, `npm run build` đều exit code `0`) trước khi được chuyển sang cổng kế tiếp:
    `planner` → `coder` → `reviewer-1` → **[sửa hết mục cần hành động + kiểm chứng exit `0`]** → `reviewer-2` độc lập → **[sửa hết mục cần hành động + kiểm chứng exit `0`]** → `security-auditor` → **[sửa hết `Critical`/`High` & `Medium` cần hành động + kiểm chứng exit `0`]** → `changelog-writer` (+ `changes/`).
  - Quy định rõ việc ghi nhận tường minh mọi phát hiện không sửa (cấm âm thầm bỏ qua), gồm đủ 3 thông tin: **mã ID**, **lý do không sửa / hoãn**, và **nguồn quyết định**.
  - Khắc phục `R1E-01` sau Review Vòng 1: đồng bộ thứ tự `5. reviewer-2` → `6. security-auditor` (và dòng `:10`) kèm mệnh đề tiền điều kiện *"Sau khi vòng 2 đã sửa và kiểm chứng xong"* cho `security-auditor`.
- **Cập nhật kế hoạch `docs/PLAN.md`**:
  - Thêm mục `## Kế Hoạch Bổ Sung — 2026-12-24 (Cổng sửa lỗi giữa 2 vòng review & ARIA CardFormModal)`.
  - Đồng bộ lại số dòng lịch sử trước sửa của mục *Dọn nhãn CardFormModal* (`R1D-03` / `R2D-02`).
  - Khắc phục `R1E-02` sau Review Vòng 1: chỉnh dòng `457` thành `R2D-03(2)` để phản ánh đúng chỉ riêng placeholder `card-pos` ở `375px` được giữ nguyên (trong khi `R2D-03(1)` và `R2D-03(3)` đã sửa).
- **Tinh chỉnh trợ năng ARIA không đổi giao diện trong `src/components/CardFormModal.tsx`** *(khắc phục `R2D-01`, `R2D-03(1)`, `R2D-03(3)` và bù trừ ngữ nghĩa trợ năng cho `R1D-01`)*:
  - Thêm kiểu `CardFormErrorField = 'deck' | 'term' | 'meaningVi'` và state `errorField` (`:38, :77`), đồng bộ cùng `error` tại cả 9 điểm cập nhật (`useEffect` reset `:89–90`, 3 nhánh bắt buộc trong `handleSubmit` `:135–149`, xóa lỗi khi submit hợp lệ `:151–153`, `catch` lỗi API đặt `errorField = null` `:176–179`, và 3 handler `onValueChange`/`onChange` xóa lỗi khi sửa đúng ô đang lỗi `:200–206, :271–277, :315–321`).
  - Gắn `aria-required="true"` (không dùng HTML5 `required` trần để giữ thông báo tiếng Việt), `aria-invalid={errorField === ... || undefined}` (không phát `aria-invalid="false"`) và `aria-describedby="card-form-error"` có điều kiện lên `SelectTrigger#card-deck`, `Input#card-term`, và `Input#card-meaning-vi`.
  - Thêm `id="card-form-error" role="alert"` lên dòng thông báo lỗi (`:447`) và cập nhật `<DialogDescription className="sr-only">` (`:189–191`) thành `"Bộ thẻ, Thuật ngữ và Nghĩa tiếng Việt là bắt buộc."`.
  - Cập nhật hàng công tắc `card-suspended` (`:425–443`): thêm `gap-3` ở container, `min-w-0` ở khối chữ, đổi tiêu đề sang `<label htmlFor="card-suspended" className="block cursor-pointer text-sm font-medium text-ink">`, thêm `id="card-suspended-desc"` cho mô tả và đổi `<Switch>` sang `aria-describedby="card-suspended-desc"` (xóa `aria-label` thừa).

## 3. Danh sách file liên quan
- **Tạo mới**:
  - `changes/2026-12-24-cong-sua-loi-2-vong-va-aria-card-form.md`
- **Chỉnh sửa**:
  - `AGENTS.md`
  - `src/components/CardFormModal.tsx`
  - `docs/PLAN.md`
  - `docs/REVIEW_ROUND_1.md`
  - `docs/REVIEW_ROUND_2.md`
  - `docs/SECURITY_AUDIT.md`
  - `CHANGELOG.md`
  - `changes/README.md`
- **Xóa**: không có.

## 4. Kiểm chứng thực tế

### A. Bằng chứng hoàn tất cổng sửa lỗi tuần tự (`AGENTS.md`)
`planner` → `coder` (`typecheck=0`, `test=0`, `build=0`) → `reviewer-1` (`CHANGES_REQUESTED`: `R1E-01`, `R1E-02`) → **sửa xong & kiểm chứng lại** (`typecheck=0`, `test=0`, `build=0`) → `reviewer-2` (`APPROVE`, `0` mục cần hành động) → `security-auditor` (`APPROVE`, Critical/High/Medium/Low/Info: `0/0/0/0/0`, `npm audit --omit=dev`: `0` lỗ hổng) → `changelog-writer`.

| Cổng | Trạng thái / Kết luận | Bằng chứng chính |
|------|------------------------|-----------------|
| `planner` | Hoàn tất | `docs/PLAN.md` — mục *Cổng sửa lỗi giữa 2 vòng review & ARIA CardFormModal*. |
| `coder` (đợt 1) | Hoàn tất | Cập nhật `AGENTS.md` + `src/components/CardFormModal.tsx`; `typecheck=0`, `test=0`, `build=0`. |
| `reviewer-1` | `CHANGES_REQUESTED` | `docs/REVIEW_ROUND_1.md` — P0: `0`, P1: `0`, P2: `0`, P3 cần hành động: `2` (`R1E-01`, `R1E-02`); `typecheck=0`, `test=0` (15/15, 123/123, `1.53s`), `build=0` (`931ms`, TS `1862ms`). |
| Sửa sau Vòng 1 & kiểm chứng lại | Hoàn tất trước `reviewer-2` | Sửa `R1E-01` (`AGENTS.md:10, 180–181`) và `R1E-02` (`docs/PLAN.md:457`); `typecheck=0`, `test=0`, `build=0`. |
| `reviewer-2` (độc lập) | `APPROVE` | `docs/REVIEW_ROUND_2.md` — `0` mục cần hành động (P0/P1/P2/P3: `0`); xác minh `R1E-01` & `R1E-02` `VERIFIED FIXED`; `typecheck=0`, `test=0` (15/15, 123/123, `1.57s`), `build=0` (`968ms`, TS `1728ms`). |
| `security-auditor` | `APPROVE` | `docs/SECURITY_AUDIT.md` — `0/0/0/0/0` (Critical/High/Medium/Low/Info); `npm audit --omit=dev --json`: exit `0`, **0** lỗ hổng trên **89** prod dependencies. |
| `changelog-writer` | Hoàn tất | Cập nhật `CHANGELOG.md` (`[Unreleased]`), tạo bản ghi này và thêm liên kết vào `changes/README.md`. |

### B. Lệnh kiểm chứng chạy trực tiếp bởi `changelog-writer` (PowerShell 5.1)
- `npm run typecheck` (`tsc --noEmit`): **exit `0`** (0 lỗi TypeScript, `strict: true`).
- `npm test` (`vitest run`): **exit `0`** — **15/15 test files, 123/123 tests passed** (`1.41s`).
- `npm run build` (`next build`, Next.js `16.5.3` Turbopack): **exit `0`** (compile `948ms`, TypeScript `1736ms`, 25 dynamic routes + `ƒ Proxy (Middleware)`).

### C. Tổng hợp tường minh các mục chủ đích giữ nguyên / hoãn
| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1D-01` | P2 | Không khôi phục dấu `*` thị giác sau `Nghĩa tiếng Việt`; đã bù trừ đầy đủ ngữ nghĩa trợ năng qua `aria-required="true"`, `aria-invalid`, `aria-describedby`, `role="alert"` và `DialogDescription`. | Yêu cầu trực tiếp của người dùng (*"bỏ cái \* phía sau này đi thừa thải"*) |
| `R1D-02` / `R2D-02(a)` | P3 | Không thêm lại gợi ý trong ngoặc `(...)` / `$...$` / `{{...}}` trên `<Label>` để giữ form gọn thoáng; không ảnh hưởng bảo mật. | Yêu cầu trực tiếp của người dùng (*"xóa hết mấy cái trong ngoặc ()"*) |
| `R1D-03` | P3 | Giữ nguyên `CARD_FIELD_META` trong `src/core/types.ts` (khác biệt có chủ đích với nhãn `CardFormModal`) để bảo toàn header xuất/nhập Excel, `ImportWizard` và 2 file `.xlsx` mẫu. | Quyết định kiến trúc đã chốt tại `docs/PLAN.md` |
| `R2D-03(2)` | P3 | Placeholder `card-pos` (`"n. / law / abbr. / unit"`) cắt nhẹ bên trong ô `<input>` ở `375px`; không tràn trang, cả 2 nhãn hiển thị đủ và không rủi ro bảo mật. | Ngoài phạm vi đợt ARIA không đổi giao diện (`docs/PLAN.md` §4) |
| `R1E-03` | P3 | `useEffect` fallback `decks` (`CardFormModal.tsx:126–129`) không xóa `errorField === 'deck'`; cả `CardBrowser.tsx:212` và `DeckDashboard.tsx:217` đều `disabled={decks.length === 0}` nên không kích hoạt được qua UI hiện tại. | YAGNI / ngoài phạm vi (`docs/REVIEW_ROUND_1.md` §3, `docs/REVIEW_ROUND_2.md` §4) |
| `R1E-04` | P3 | Giữ nguyên node `role="alert"` khi bấm Submit 2 lần liên tiếp cùng lỗi / không tự `.focus()` ô lỗi / không gắn `aria-required` lên `Loại thẻ *` (`cardType` luôn mặc định `'basic'` và không thể xóa rỗng). | YAGNI / phạm vi `docs/PLAN.md` §3 & §5 (`CFM-A11Y-02`) |
| `R2E-01` | P3 | Tương phản track/viền `<Switch>` khi tắt (`src/components/ui/switch.tsx:13`) dưới `3:1` (WCAG 1.4.11: `1.18:1`/`1.14:1` và `1.23:1`/`1.20:1`); là lỗi có sẵn từ `HEAD` ở primitive dùng chung, tách đợt chỉnh UI primitive riêng. | Ngoài phạm vi đợt ARIA (`docs/PLAN.md` §1 cấm sửa `src/components/ui/*`) |
| `R2E-02` | P3 | Thứ tự liệt kê tên tệp báo cáo tại `AGENTS.md:189` (`docs/SECURITY_AUDIT.md` trước `docs/REVIEW_ROUND_2.md`) là vấn đề thẩm mỹ có sẵn từ `HEAD`; §7, §8 và §9 dòng `190` đều chốt đúng thứ tự cổng tuần tự. | Ngoài phạm vi sửa đổi cần thiết (`docs/REVIEW_ROUND_2.md` §4) |
| `S-03` | Medium | `script-src` của CSP production giữ `'unsafe-inline'` (chưa thêm nonce qua `proxy.ts` và header COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, `docs/REVIEW_ROUND_2.md` §A3) |
| `S-04` | Low | Cảnh báo `npm audit` đầy đủ chỉ ở 3 gói `dev: true` (`vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`); `npm audit --omit=dev` đạt `0` lỗ hổng trên `89` prod dependencies (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-09` | Low | `assertSameOrigin` cho phép yêu cầu thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng công khai đa người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, `docs/REVIEW_ROUND_2.md` §A3) |
| `S-11` | Info | Nhãn `Nghĩa tiếng Việt` không còn `*` trong khi 3 nhãn khác vẫn giữ `*` (đối ứng `R1D-01`, không phải rủi ro bảo mật, validation client/server không đổi). | Yêu cầu trực tiếp của người dùng (*"bỏ cái \* phía sau này đi thừa thải"*) |
| `S-12` | Info | `CARD_TYPE_ICONS[opt.value]` (`CardFormModal.tsx:31`) và `DIFF_CLASS` / `DIFF_SR_LABEL` (`StudySession.tsx`) tra cứu plain object bằng union tĩnh nội bộ (`CardType` / `TypedDiffStatus`), không nhận khóa từ dữ liệu người dùng. | `docs/SECURITY_AUDIT.md` (ghi nhận an toàn, không cần sửa) |
