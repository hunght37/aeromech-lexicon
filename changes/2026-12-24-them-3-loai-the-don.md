# Thêm tính năng tạo thẻ đơn với 3 loại thẻ (`basic`, `reverse`, `typed`)

## 1. Ngày & Phạm vi
- **Ngày**: `2026-12-24`
- **Loại thay đổi**: `feat`, `fix`, `test`, `docs`
- **Trạng thái Git / Deploy**: Đã commit cục bộ trên nhánh `master` — **tạm hoãn push lên `origin/master` (Vercel auto-deploy)** cho đến khi migration Supabase `supabase/migrations/20261224172000_add_card_type.sql` được chạy trên project `aeromech-lexicon` (`ifypvicnnqgduehafjkc`).

## 2. Tóm tắt thay đổi
- Bổ sung trường `cardType` (`'basic'` = **Thẻ bình thường**, `'reverse'` = **Thẻ ngược**, `'typed'` = **Nhập chính xác từ**) với metadata dùng chung `CARD_TYPE_META` trong `src/core/types.ts`.
- Thêm thuật toán chấm điểm và đối chiếu ký tự thuần TypeScript trong `src/core/typed-answer.ts`: chuẩn hóa Unicode `NFC`, gộp khoảng trắng thừa, phân biệt chữ hoa/thường (`isExact` + `caseDiffers`), giữ nghiêm dấu tiếng Việt / Hy Lạp / dấu câu, giới hạn ma trận DP (`MAX_DP_CELLS = 40_000`) tránh treo UI, và tách grapheme cluster bằng `Intl.Segmenter` để không làm vỡ dấu tổ hợp (`v̇`, `ρ̄`, `p̄`).
- Mở rộng lớp dữ liệu & migration tương thích ngược:
  - SQLite (`src/server/db.ts`, `src/server/repository.ts`): thêm cột `card_type` và nâng cấp tự động `migrateLegacySchema()`; `commitImport` với `strategy: 'update'` bảo toàn `card_type` hiện có.
  - Supabase Postgres (`supabase/migrations/20261224172000_add_card_type.sql`, `src/server/supabase-mappers.ts`, `src/server/supabase-repository.ts`): thêm cột `card_type` kèm `CHECK` constraint và cập nhật 4 RPC `SECURITY INVOKER` (`ensure_seeded_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`).
  - `src/core/validation.ts` & `src/core/excel.ts`: giữ nguyên 12 cột Excel hiện có (thẻ nhập mới mặc định `'basic'`, `update` giữ nguyên `cardType`), bản sao lưu JSON v1 thiếu `cardType` mặc định `'basic'`.
- Giao diện người dùng:
  - `src/components/CardFormModal.tsx`: thêm nhóm chọn 3 loại thẻ bằng Radix `RadioGroup` (`aria-labelledby` trỏ tới `<span>`, nhãn xuống dòng gọn không bị cắt ở `sm:`).
  - `src/components/DeckDashboard.tsx` & `src/components/LexiconApp.tsx`: thêm nút **Thêm thẻ** ở toolbar và nút `+` trên từng bộ thẻ để tạo thẻ đơn ngay.
  - `src/components/CardBrowser.tsx`: hiển thị nhãn loại thẻ tái sử dụng `CARD_TYPE_META`.
  - `src/components/StudySession.tsx`: mặc định tab **Theo thẻ** (học theo đúng `cardType` của từng thẻ), vẫn cho phép chuyển **Đảo chiều** / **Cloze** / **Gõ từ**; ẩn nút phát âm, phím `A` và các trường lộ đáp án khi chưa lật ở chế độ active recall; tự focus ô nhập `typed`, hiển thị kết quả diff đạt WCAG AA kèm ký hiệu `␣` cho khoảng trắng sai/dư/thiếu và `maxLength={MAX_CELL_LENGTH}`.

## 3. Kết quả 2 vòng review & các bản vá đã áp dụng
- **Vòng 1 (`reviewer-1`, `docs/REVIEW_ROUND_1.md` — `APPROVE`: P0 0, P1 0, P2 5, P3 4)**:
  - Đã xử lý `R1C-01..R1C-06` và `R1C-08`: bỏ `decks` khỏi dep reset của `CardFormModal`, dùng `<span id="card-type-label">` & bỏ `truncate`, đưa `Escape` lên trên `isTypingTarget` và gọi `submitTypedAnswer()` khi nhấn `Enter`, chuyển diff sang `Intl.Segmenter`, thêm `maxLength`, ký hiệu `␣`, tái sử dụng `CARD_TYPE_META` ở `CardBrowser`, ẩn gợi ý `Space` sau reveal, và bổ sung test `REP-09`, `TYPED-07`, `TYPED-08`.
- **Vòng 2 (`reviewer-2`, `docs/REVIEW_ROUND_2.md` — `CHANGES_REQUESTED`: P0 0, P1 0, P2 2, P3 3)**:
  - **`R2C-01` [P2] — Đã sửa**: đổi `<span className="sr-only">khoảng trắng</span>` thành `<span className="sr-only">{' khoảng trắng '}</span>` trong `src/components/StudySession.tsx` để trình đọc màn hình không đọc dính chữ.
  - **`R2C-02` [P2] — Đã sửa**: bổ sung `[role="listbox"]` và guard `if (e.isComposing || e.keyCode === 229) return;` trước xử lý `Escape`/phím tắt (bảo vệ bộ gõ tiếng Việt Telex/IME) và gọi `submitTypedAnswer()` khi nhấn `Enter` ngoài `<Input>` ở chế độ `typed` (để hiển thị `typedHint` nếu ô trống); bỏ phụ thuộc thừa `typedInput` khỏi effect `keydown`.
  - **`R2C-04` [P3] — Đã sửa**: đổi `resetKey` trong `src/components/CardFormModal.tsx` thành `editingCard ? editingCard.id : \`new::${initialDeckId}\`` để thay đổi danh sách `decks` không xóa form khi đang sửa thẻ.
  - **Tạm hoãn (`P3`, không chặn phát hành)**: `R2C-03` (biên Greek final sigma `'ΟΣ x'` vs `'ος y'` và ký tự vô hình `\u200B`/`\u00AD` dán từ PDF), `R2C-05` (gộp 2 nút file mẫu trên mobile `375px`, tái sử dụng `CARD_TYPE_META` cho nhãn tab trong `StudySession`, ẩn dòng lặp `term` khi gõ sai).

## 4. Danh sách file liên quan
- **Tạo mới**:
  - `src/core/typed-answer.ts`
  - `supabase/migrations/20261224172000_add_card_type.sql`
  - `tests/typed-answer.test.ts`
  - `changes/2026-12-24-them-3-loai-the-don.md`
- **Chỉnh sửa**:
  - `src/core/types.ts`, `src/core/seed.ts`, `src/core/excel.ts`, `src/core/validation.ts`
  - `src/server/db.ts`, `src/server/repository.ts`, `src/server/supabase-mappers.ts`, `src/server/supabase-repository.ts`
  - `src/components/CardFormModal.tsx`, `src/components/DeckDashboard.tsx`, `src/components/LexiconApp.tsx`, `src/components/CardBrowser.tsx`, `src/components/StudySession.tsx`
  - `tests/edge-cases.test.ts`, `tests/excel.test.ts`, `tests/repository.test.ts`, `tests/srs.test.ts`, `tests/stats.test.ts`, `tests/supabase-helpers.test.ts`, `tests/validation.test.ts`
  - `docs/REVIEW_ROUND_1.md`, `docs/REVIEW_ROUND_2.md`, `changes/README.md`

## 5. Kiểm chứng thực tế
Chạy sau khi hoàn tất toàn bộ bản vá vòng 2 (`R2C-01`, `R2C-02`, `R2C-04`):
- `npm run typecheck` (`tsc --noEmit`): **exit 0** (0 lỗi TypeScript)
- `npm test` (`vitest run`): **exit 0** — **15/15 test files, 123/123 tests passed** (`1.80s`)
- `npm run build` (`next build`, Next.js `16.5.3` Turbopack): **exit 0** (biên dịch & tạo trang hoàn tất)

## 6. Việc cần thực hiện trước khi push / deploy
- **Supabase MCP chưa đúng org sau khi khởi động lại server**: kết nối hiện tại chỉ thấy project `Test1` (`rrunjucnvybmfenaztzi`), không có quyền chạy migration trên `aeromech-lexicon` (`ifypvicnnqgduehafjkc`).
- Cần chạy nội dung file `supabase/migrations/20261224172000_add_card_type.sql` trên SQL Editor của `ifypvicnnqgduehafjkc` (hoặc kết nối lại plugin Supabase vào đúng org `devvkylejack`), sau đó mới `git push origin master` để Vercel deploy bản mới.
