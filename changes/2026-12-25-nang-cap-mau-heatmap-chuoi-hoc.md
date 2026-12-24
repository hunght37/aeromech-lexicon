# Nâng cấp màu sắc Heatmap chuỗi học sang xanh ngọc lục bảo (Emerald)

## 1. Ngày & Phạm vi
- **Ngày**: `2026-12-25`
- **Commit**: chưa commit (working tree dựa trên `2b8e322`)
- **Loại thay đổi**: `feat` / `fix` (giao diện & độ tương phản trực quan)
- **Phạm vi mã nguồn**:
  - `src/app/globals.css` (`+18/-9` dòng — chỉ chỉnh nhóm token `--color-heat-*` và `--heat-*` trong `@theme inline`, `:root`, `.dark`).
  - `src/components/ReviewHeatmap.tsx` (`+59/-31` dòng — chỉ chỉnh hình học SVG, viền ô, vòng `isToday` độc lập và class tĩnh cho chú thích `Ít ... Nhiều`).
  - Không chạm `src/core/stats.ts`, `src/components/DeckDashboard.tsx`, `src/components/ui/*`, `src/app/api/*`, `src/server/*`, `AGENTS.md`, `package.json`, `public/`, `scripts/` hay `tests/`.

## 2. Tóm tắt thay đổi
- **Lý do**: Phản hồi người dùng ở Dark Mode cho thấy các ô heatmap `"Nhịp học 12 tuần gần nhất"` mang sắc xanh-xám tối xỉn (`--heat-0` `#202b36` → `--heat-1` `#23425c` chỉ đạt `CR = 1.37:1`, `ΔE76 = 14.3`), ô `isFuture` gần như vô hình (`1.26:1` tối / `1.32:1` sáng), vòng `isToday` dùng `var(--accent)` biến mất ở bậc `4` (`CR = 1.00:1`), và dải chú thích `Ít ... Nhiều` dùng inline `style=` kèm viền `border-line/50` đục lên cả ô có màu.
- **Thay đổi trong `src/app/globals.css`**:
  - Thêm 3 alias `@theme inline`: `--color-heat-0-border`, `--color-heat-future-border`, `--color-heat-today-ring`.
  - **Light Mode (`:root`, `--bg-surface: #ffffff`, giảm đơn điệu `1.0000 > 0.7942 > 0.6632 > 0.4363 > 0.2049 > 0.0733`)**: giữ `--heat-0: #ebe6dc`, cập nhật `--heat-1: #9fe4b8`, `--heat-2: #48c77a`, `--heat-3: #1f8f4e`, `--heat-4: #14582f`; thêm `--heat-0-border: #d5cec1`, `--heat-future-border: #9c9385` (`3.03:1` vs surface), `--heat-today-ring: #1a1d21` (`16.91:1` vs surface).
  - **Dark Mode (`.dark`, `--bg-surface: #182028`, tăng đơn điệu `0.0138 < 0.0249 < 0.0959 < 0.2178 < 0.4221 < 0.6554`)**: cập nhật `--heat-0: #212d38`, `--heat-1: #14643c`, `--heat-2: #1d9355`, `--heat-3: #2dc674`, `--heat-4: #7ce9ac`; thêm `--heat-0-border: #334354`, `--heat-future-border: #586c81` (`3.04:1` vs surface), `--heat-today-ring: #f1f5f9` (`15.02:1` vs surface). Bước `0 → 1` tăng lên `CR = 1.95:1`, `ΔE76 = 44.7` (gấp `3.1×` so với `14.3`; `ΔE2000 = 29.7`; `CR` vs surface `2.29:1`).
- **Thay đổi trong `src/components/ReviewHeatmap.tsx`**:
  - Thêm map class tĩnh `HEAT_LEGEND_CLASSES: Record<0 | 1 | 2 | 3 | 4, string>` (`0`: `bg-heat-0 border border-heat-0-border`, `1..4`: `bg-heat-1..4 border border-transparent`), thay thế inline `style={{ backgroundColor: HEAT_FILLS[lvl] }}` duy nhất trước đây (đạt `0` inline `style=` và `0` mã hex trong TSX). Đổi kích thước ô legend sang `h-3 w-3 rounded-[2.5px]` (`border-box`: khung ngoài `12×12px`, bậc `0` fill `10×10px` + viền `1px`, bậc `1..4` fill `12×12px` phủ dưới viền trong suốt).
  - Nâng hình học SVG lên **`240×129`** cho `12` tuần (cũ: `201×106`): `cellSize = 14`, `gap = 4`, `step = 18`, `labelOffset = 24`, `padTop = 3`, `padRight = 4`, `padBottom = 4`, kèm guard `weeksCount > 0` (`svgWidth = 28` khi `days = []`), bo góc `rx={3}` / `ry={3}`, căn nhãn thứ `y = padTop + rowIdx * step + cellSize - 3.5`.
  - Áp dụng viền `--heat-0-border` (`strokeWidth={0.75}`) cho ô bậc `0` và `--heat-future-border` (`strokeWidth={1}`, `strokeDasharray="2 2"`) cho ô `isFuture`; ô bậc `1..4` giữ `stroke="transparent"`.
  - Tách vòng đánh dấu hôm nay trong `<g key={day.dayKey}>` thành `<rect>` ngoài độc lập (`x={x - 1.5}`, `y={y - 1.5}`, `width={cellSize + 3}`, `height={cellSize + 3}`, `rx={4}`, `ry={4}`, `fill="none"`, `stroke="var(--heat-today-ring)"`, `strokeWidth={1.5}`, `pointerEvents="none"`, `aria-hidden="true"`), chỉ render khi `day.isToday && !day.isFuture`. Tạo hào quang `--bg-surface` `0.75px` tách hẳn vòng khỏi cả 5 bậc màu (không cắt biên ở `[21.75..238.25, 0.75..127.25]`, không che tooltip `<title>`).
  - Giữ nguyên `ReviewHeatmapProps`, `formatDateVi`, `DAY_LABELS`, `role="img"`, `aria-label` và `<title>`. Đủ chỗ ở `375px` (còn `301px` khả dụng sau trừ padding + `2px` viền card, dư `61px` so với `240px`) và giữ ô vuông cân đối ở `1440px`.

## 3. Danh sách file liên quan
- **Tạo mới**:
  - `changes/2026-12-25-nang-cap-mau-heatmap-chuoi-hoc.md`
- **Chỉnh sửa**:
  - `src/app/globals.css`
  - `src/components/ReviewHeatmap.tsx`
  - `docs/PLAN.md`
  - `docs/REVIEW_ROUND_1.md`
  - `docs/REVIEW_ROUND_2.md`
  - `docs/SECURITY_AUDIT.md`
  - `CHANGELOG.md`
  - `changes/README.md`
- **Xóa**: không có.

## 4. Kiểm chứng thực tế

### A. Kết quả chuỗi cổng tuần tự bắt buộc (`AGENTS.md`)
`planner` → `coder` (`typecheck=0`, `test=0`, `build=0`) → `reviewer-1` (`APPROVE`, `0` mục cần hành động) → `reviewer-2` độc lập (`APPROVE`, `0` mục cần hành động) → `security-auditor` (`APPROVE`, `0/0/0/0/0`) → `changelog-writer`.

| Cổng | Trạng thái / Kết luận | Bằng chứng chính |
|------|------------------------|-----------------|
| `planner` | Hoàn tất | `docs/PLAN.md` — mục *Kế Hoạch Bổ Sung — 2026-12-25 (Nâng cấp màu sắc Heatmap chuỗi học)*. |
| `coder` | Hoàn tất | Cập nhật `src/app/globals.css` và `src/components/ReviewHeatmap.tsx`; `typecheck=0`, `test=0`, `build=0`. |
| `reviewer-1` | `APPROVE` | `docs/REVIEW_ROUND_1.md` — **0** lỗi cần hành động (`P0/P1/P2/P3: 0/0/0/0`); ghi nhận `R1F-01..05`; `typecheck=0`, `test=0` (15/15, 123/123, `998ms`), `build=0` (`638ms`, TS `1299ms`). |
| `reviewer-2` (độc lập) | `APPROVE` | `docs/REVIEW_ROUND_2.md` — **0** lỗi cần hành động (`P0/P1/P2/P3: 0/0/0/0`); xác minh `R1F-01..05` (`VERIFIED DEFERRED`), thêm ghi chú P3 `R2F-01..03` và đính chính chi tiết `border-box` của legend; `typecheck=0`, `test=0` (15/15, 123/123, `1.09s`), `build=0` (`622ms`, TS `1328ms`). |
| `security-auditor` | `APPROVE` | `docs/SECURITY_AUDIT.md` — Critical/High/Medium/Low/Info: **`0/0/0/0/0`**; `npm audit --omit=dev --json`: exit **`0`**, **`0`** lỗ hổng trên **`89`** prod dependencies (`149` dev, `131` optional, `286` total); `0` CSS/SVG injection, `0` inline `style=`/`<script>`, `0` secret, `0` `.map` trong `.next/static`. |
| `changelog-writer` | Hoàn tất | Cập nhật `CHANGELOG.md` (`[Unreleased]`), tạo bản ghi này và thêm liên kết vào `changes/README.md`. |

### B. Lệnh kiểm chứng chạy trực tiếp bởi `changelog-writer` (PowerShell 5.1)
- `npm run typecheck` (`tsc --noEmit`): **exit `0`** (0 lỗi TypeScript, `strict: true`).
- `npm test` (`vitest run`): **exit `0`** — **15/15 test files, 123/123 tests passed** (`1.03s`, gồm `tests/stats.test.ts` `STA-03` và `tests/edge-cases.test.ts` `STA-E03`).
- `npm run build` (`next build`, Next.js `16.5.3` Turbopack): **exit `0`** (compile `611ms`, TypeScript `1275ms`, `25` dynamic routes không tính `/_not-found` + `ƒ Proxy (Middleware)`).
- *Lưu ý*: Kiểm tra trực quan thủ công trên trình duyệt ở `1440px` và `375px` (Dark/Light Mode, `docs/PLAN.md` §6.4) nằm ngoài phạm vi CLI review tĩnh, khuyến nghị mở kiểm tra nhanh trước khi phát hành.

### C. Tổng hợp tường minh các mục chủ đích giữ nguyên / hoãn (`AGENTS.md` §7)
| Mã ID | Mức độ | Lý do giữ nguyên / hoãn | Nguồn quyết định |
|-------|--------|-------------------------|------------------|
| `R1F-01` | P3 | `padTop = 3` lệch `1px` so với `padBottom`/`padRight = 4` (`ReviewHeatmap.tsx:45`); khe trên vòng `isToday` hàng `0` vẫn là `0.75px > 0`, không cắt biên. | Phạm vi đã chốt tại `docs/PLAN.md` §4 / YAGNI |
| `R1F-02` | P3 | Vòng `isToday` dùng `rx={4}` `ry={4}` lệch `0.5px` so với bán kính đồng tâm `4.5` (`ReviewHeatmap.tsx:137–138`), không nhận thấy rõ ở cỡ `14px`. | Phạm vi đã chốt tại `docs/PLAN.md` §4 / YAGNI |
| `R1F-03` | P3 | Light Mode `heat-0` vs `heat-1` (`CR = 1.18:1`, `ΔE76 = 32.5`, `ΔE2000 = 21.9`), đã bù bằng tín hiệu phi màu từ viền `heat-0-border` chỉ gắn trên bậc `0`; Dark Mode đạt `1.95:1` / `ΔE76 = 44.7`. | Thiết kế bảng màu đã chốt tại `docs/PLAN.md` §3 |
| `R1F-04` | P3 | `<svg className="block max-w-full">` chưa kèm `h-auto` (`ReviewHeatmap.tsx:83`); an toàn với `12` tuần (`240px`) ở mọi viewport `320px–1440px`. | Ngoài phạm vi / YAGNI (`docs/REVIEW_ROUND_2.md` §4) |
| `R1F-05` | P3 | Chưa thêm DOM unit test cho `ReviewHeatmap.tsx` nhằm giữ Vitest môi trường `node` tối giản (không cài `jsdom`/`@testing-library/react`); logic dữ liệu đã phủ bởi `STA-03` và `STA-E03`. | `AGENTS.md` §1 & `docs/PLAN.md` §1 |
| `R2F-01` | P3 | Light Mode `heat-0-border` vs `heat-1` dưới mô phỏng CVD Machado 2009 (`1.02:1` deuter / `1.12:1` protan / `1.06:1` tritan) & Dark Mode `3→4` `ΔE2000 = 10.8` (cao hơn `JND ≈ 2.3`, CVD `1.47–1.52:1`). | Bảng màu đã chốt tại `docs/PLAN.md` §3 / YAGNI |
| `R2F-02` | P3 | Viền nét đứt `isFuture` dưới deuter Dark Mode (`2.99:1`) và anti-aliasing `1× DPR` (`1.70:1` tối / `1.65:1` sáng); chỉ là chỉ báo lịch không tương tác, đạt danh nghĩa WCAG 1.4.11 (`3.04:1` tối / `3.03:1` sáng). | Phạm vi đã chốt tại `docs/PLAN.md` §3–§4 / YAGNI |
| `R2F-03` | P3 | 5 chi tiết nhỏ tài liệu & UX kế thừa từ `HEAD`: `docs/PLAN.md:610–611` chưa trừ `2px` viền card (`301px`/`1062px`); `docs/PLAN.md:587` chưa ghi nhánh `weeksCount > 0`; `docs/PLAN.md:550–578` dùng `ΔE76` thay vì `ΔE2000`; `ReviewHeatmap.tsx:58,60,82` hardcode `"12 tuần"`, `count` chưa format dấu nghìn, tooltip `<title>` chưa truy cập qua bàn phím/cảm ứng; `docs/PLAN.md:606` mô tả viền legend khớp 1:1 SVG dù SVG bậc `0` dùng `0.75px` centered còn legend dùng `1px border-box`. | Ngoài phạm vi đợt nâng cấp màu / YAGNI (`docs/REVIEW_ROUND_2.md` §4) |
| `S-03` | Medium | `script-src` của CSP production giữ `'unsafe-inline'` (chưa thêm nonce qua `proxy.ts` và header COOP/CORP) do đánh đổi hydration Next.js 16 ở chế độ local zero-config. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi đợt màu sắc heatmap) |
| `S-04` | Low | Cảnh báo `npm audit` đầy đủ chỉ ở 3 gói `dev: true` (`vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`); `npm audit --omit=dev` đạt `0` lỗ hổng trên `89` prod dependencies (`package.json` không đổi). | `docs/SECURITY_AUDIT.md` & phạm vi `docs/PLAN.md` |
| `S-09` | Low | `assertSameOrigin` cho phép yêu cầu thiếu cả `Origin` lẫn `Sec-Fetch-Site` để tương thích CLI/test cục bộ; cần xác thực + CSRF token nếu mở rộng công khai đa người dùng. | Quyết định nền đã chấp nhận (`docs/SECURITY_AUDIT.md`, ngoài phạm vi đợt màu sắc heatmap) |
