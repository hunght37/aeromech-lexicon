# Cập nhật nhãn `Từ loại`, multi-select & đảo cặp `Tiếng Anh` / `Tiếng Việt`

## 1. Phạm vi / Commit
- **Ngày**: `2026-12-27` | **Loại**: `feat`, `refactor`, `test` | **Commit**: chưa commit (working tree trên `39f5b75`).
- Chuẩn hóa nhãn `Từ loại`, bổ sung 4 checkbox từ loại đồng bộ hai chiều với ô nhập tự do, và hoán đổi thứ tự/nhãn/placeholder `Tiếng Anh` ↔ `Tiếng Việt` theo `cardType` trong `CardFormModal`.
- `0` phụ thuộc mới, `0` migration DB; giữ nguyên các tệp ngoài phạm vi (`.gitignore`, `.agents/`, `.gitattributes`).

## 2. Thay đổi chính
- **Nhãn `Từ loại`**: bỏ `/ Phân loại` thành `Từ loại` trong `CardFormModal.tsx`, `CARD_FIELD_META` (`src/core/types.ts:347`) và `src/core/validation.ts:289,380` (`exportHeader` giữ `'Từ loại'`).
- **Multi-select từ loại & helper thuần**: thêm 4 ô tích chọn (`Động từ` `v.`, `Danh từ` `n.`, `Tính từ` `adj.`, `Trạng từ` `adv.`) + ô nhập tay tùy chọn đồng bộ hai chiều qua `src/core/pos.ts` (`Map`/`Set`, chuẩn `NFC`, giữ nguyên token tùy chỉnh như `abbr.`, `n. phr.`, chặn cắt giữa token và cặp surrogate UTF-16).
- **Hoán đổi nhãn theo `cardType`**: thẻ bình thường / gõ từ hiển thị `Tiếng Anh *` + `Phiên âm` rồi `Tiếng Việt`; thẻ ngược đổi thành `Tiếng Việt *` rồi `Tiếng Anh` + `Phiên âm` (giữ nguyên `term` = tiếng Anh, `meaningVi` = tiếng Việt trong state/DB để không lệch ôn tập, phát âm và tạo 2 thẻ cùng nhóm).
- **Hoàn thiện sau review**: ẩn mã ngắn dưới `md:` (`R1O-01`), làm rõ nhãn `sr-only` `#card-pos` (`R1O-02`), bổ sung biên `tests/pos.test.ts` (`R1O-03`), bảo vệ cặp surrogate & tránh cắt giữa token ở `src/core/pos.ts` (`R2O-01`), thêm `relative` cho `<label>` chứa `peer sr-only` (`R2O-02`).

## 3. File chạm tới
- **Tạo mới (2)**: `src/core/pos.ts`, `tests/pos.test.ts`.
- **Chỉnh sửa (3)**: `src/components/CardFormModal.tsx`, `src/core/types.ts`, `src/core/validation.ts`.
- **Tài liệu & nhật ký (7)**: `docs/{PLAN,REVIEW_ROUND_1,REVIEW_ROUND_2,SECURITY_AUDIT}.md`, `CHANGELOG.md`, `changes/README.md`, file này.

## 4. Kiểm chứng
- **Cổng tuần tự**: `planner` (`docs/PLAN.md`) → `coder` → `reviewer-1` (`docs/REVIEW_ROUND_1.md`: P0/P1/P2=`0`, P3=`3` `R1O-01..03` đã sửa & kiểm chứng) → `reviewer-2` (`docs/REVIEW_ROUND_2.md`: P0/P1/P2=`0`, P3=`2` `R2O-01..02` đã sửa & kiểm chứng) → `security-auditor` (`docs/SECURITY_AUDIT.md`: `APPROVE`, `0` lỗi cần hành động trong diff) → `changelog-writer`.
- **Lệnh kiểm chứng (theo kết quả xác nhận trước cổng `changelog-writer`)**: `npm run typecheck` (`exit 0`); `npm test` (`exit 0`, **16/16** files, **139/139** tests, gồm 8 test `tests/pos.test.ts`); `npm run build` (`exit 0`); `graphify update .` (`exit 0`).
- **Bảo mật (`docs/SECURITY_AUDIT.md`)**: `npm audit --omit=dev` (`exit 0`, `0` vulnerabilities trên `87` prod deps); `0` ReDoS, Prototype Pollution, XSS hay Formula Injection mới.
- **Mục giữ nguyên / hoãn / ngoài phạm vi** (ID — lý do — nguồn quyết định):
  - `R1O-04` (ẩn `*` thị giác ở Slot 2, giữ `aria-required="true"` & `sr-only` — yêu cầu người dùng / `docs/PLAN.md` §3.2.A); `R1O-05` (giữ chuỗi Excel/API chung — `docs/PLAN.md` §4); `R1O-06` (giữ code có sẵn ngoài diff ở `CardFormModal.tsx` — `R1M-04` / tối giản); `R1O-07` (không hiện cảnh báo inline khi `pos` chạm trần `2000` — `docs/PLAN.md` §2.2); `R1O-08` (giữ `pos.trim()` cho phép dấu phẩy cuối — `docs/PLAN.md` §3.2.B); `R1O-09` (không gắn `aria-hidden` cho `{opt.code}` để đọc tự nhiên từ `md:` — `docs/PLAN.md` §3.2.C); `R1O-10` (kiểm thử trình duyệt thật `375/640/768/1440px`, scrollbar Windows `17px`, Sáng/Tối, IME, screen reader — giới hạn CLI / `AGENTS.md` §1); `R1O-11` (tệp working-tree ngoài phạm vi — `docs/PLAN.md` §1, §4).
  - `R2O-03` (`Input`/`Select` chưa có `aria-invalid:border-again` — primitive dùng chung ngoài phạm vi); `R2O-04` (không loại zero-width/gập fullwidth — nhất quán `src/core/text.ts` / `docs/PLAN.md` §2.1); `R2O-05` (nối `', '` và giữ `'n., '` idempotent — `docs/PLAN.md` §2.2); `R2O-06` (chưa `.focus()` ô lỗi & `resetKey` chứa `initialDeckId` — pre-existing / YAGNI); `R2O-07` (viền ngoài chip trang trí đồng nhất `Loại thẻ *`, ranh giới điều khiển là `border-muted` — mẫu UI / WCAG 1.4.11); `R2O-08` (`abbr.`/`law`/`phenomenon`/`unit` trong seed không tick 4 checkbox chuẩn — `docs/PLAN.md` §2.1); `R2O-09` (`reviewer-2` kiểm CSS artifact thay vì chạy lại `build` — quy ước song song / `docs/REVIEW_ROUND_2.md`).
  - `S-23` (`cleanText()` chưa kẹp surrogate pair khi cắt `2000` — Low có sẵn ngoài diff, đề xuất hardening riêng / `docs/SECURITY_AUDIT.md`); `S-24` (`splitPosTokens` tách trước clamp & `POS-07` kiểm `< 0xd800` — Info / YAGNI); `S-25` (`POS_INPUT_IDS[opt.code]` tra cứu object tĩnh với `PosCode` — Info an toàn tương tự `S-12`); `S-04` (`vitest`/`tinypool`/`@vitest/mocker` chỉ thuộc `devDependencies`, `0` prod vulns — `docs/SECURITY_AUDIT.md` & `docs/PLAN.md`).
