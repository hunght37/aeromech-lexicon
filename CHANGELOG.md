# Nhật ký thay đổi (Changelog) — AeroMech Lexicon

Mọi thay đổi quan trọng của dự án **AeroMech Lexicon** được ghi chép theo quy chuẩn [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/) và đánh số phiên bản theo [Semantic Versioning](https://semver.org/).

---

## [Unreleased]

Tổng hợp các thay đổi sau mốc `v1.0.0` (`1c9c92b`) theo đúng lịch sử `git log`, gồm cả các commit chưa có trong bản phát hành cũ (`575b6e4`–`4fae2c4`) và đợt dọn nhãn `src/components/CardFormModal.tsx` hiện tại (chưa commit).

### Added (Tính năng mới)

- **File Excel template hướng dẫn tự hiểu** (`575b6e4`): thêm `public/mau-nhap-the-huong-dan.xlsx` (`17.339` bytes, 2 sheet: `Hướng dẫn` và `Nhập thẻ tại đây` với 3 dòng ví dụ) sinh bằng `scripts/generate-template-xlsx.mjs` (`npm run generate:template`), gắn nút tải ở `src/components/DeckDashboard.tsx` và `src/components/ImportWizard.tsx`, bổ sung kiểm thử `XLS-09` trong `tests/excel.test.ts` và thiết lập thư mục nhật ký thay đổi `changes/`.
- **Chế độ kép Supabase Postgres + Supabase Auth & cấu hình Vercel** (`5330ecd`, kiểm chứng tại `ed7b154`):
  - Migration `supabase/migrations/20261224000000_init_aeromech_schema.sql` gồm 5 bảng (`app_meta`, `decks`, `cards`, `review_logs`, `settings`), 9 index, RLS `TO authenticated` và 6 hàm RPC giao dịch `SECURITY INVOKER` (`ensure_seeded_tx`, `apply_review_tx`, `undo_latest_review_tx`, `commit_import_tx`, `restore_backup_tx`, `reset_seed_tx`).
  - Lớp repository bất đồng bộ chạy song song Supabase Postgres (khi có `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) hoặc SQLite `node:sqlite` (local/test), kèm `src/proxy.ts` (Next.js `16.5.3`) làm mới phiên qua `getClaims()`.
  - Route Handlers `/api/auth/login`, `/api/auth/signup`, `/api/auth/logout`, `/auth/confirm`, trang `/login` (`src/components/LoginForm.tsx`), nút **Đăng xuất** trong `src/components/AppHeader.tsx`, và bộ test `tests/supabase-helpers.test.ts` (5 test).
- **Bắt buộc xác nhận email & gửi lại email xác nhận** (`826287b`): thêm `POST /api/auth/resend` (chống CSRF qua `assertSameOrigin`, giới hạn JSON, thông báo trung lập tránh dò email, xử lý `429`), nút gửi lại kèm đếm ngược `60s` trong `src/components/LoginForm.tsx` và `tests/auth-email-confirm.test.ts` (5 test).
- **Tạo thẻ đơn với 3 loại thẻ (`basic`, `reverse`, `typed`)** (`d0bf74a`):
  - Bổ sung `cardType` và metadata dùng chung `CARD_TYPE_META` trong `src/core/types.ts` (`basic` — Thẻ bình thường, `reverse` — Thẻ ngược, `typed` — Nhập chính xác từ).
  - Thêm `src/core/typed-answer.ts` chấm điểm và diff theo grapheme cluster (`Intl.Segmenter`), chuẩn hóa Unicode `NFC`, phân biệt hoa/thường (`isExact`, `caseDiffers`), giữ nghiêm dấu tiếng Việt/Hy Lạp/dấu câu, giới hạn ma trận DP `MAX_DP_CELLS = 40_000`, kèm `tests/typed-answer.test.ts` (8 test).
  - Mở rộng schema & migration tương thích ngược cho cả SQLite (`src/server/db.ts`, `src/server/repository.ts`) và Supabase Postgres (`supabase/migrations/20261224172000_add_card_type.sql`, `src/server/supabase-mappers.ts`, `src/server/supabase-repository.ts`); giữ nguyên 12 cột Excel hiện có (nhập mới mặc định `'basic'`, `update` bảo toàn `cardType`).
  - Giao diện tạo thẻ đơn & học theo thẻ: nhóm Radix `RadioGroup` trong `src/components/CardFormModal.tsx`, nút **Thêm thẻ** và `+` trên từng bộ thẻ (`src/components/DeckDashboard.tsx`, `src/components/LexiconApp.tsx`), nhãn loại thẻ trong `src/components/CardBrowser.tsx`, và chế độ học mặc định **Theo thẻ** (kèm nhập gõ từ, tự focus, ký hiệu `␣`, `maxLength={MAX_CELL_LENGTH}`, ẩn phát âm/phím `A` khi chưa lật) trong `src/components/StudySession.tsx`.
- **Giai đoạn 2A — Ôn tất cả, thao tác trong lúc học, gợi ý Gõ từ & thống kê (`2026-12-27`)** ([chi tiết](./changes/2026-12-27-giai-doan-2a-on-tat-ca-va-thong-ke.md)):
  - **Ôn tất cả bộ thẻ**: thêm nút **Ôn tất cả** ở bàn học để ôn gộp thẻ đến hạn trên mọi bộ thẻ kèm nhãn bộ thẻ gốc và hoàn tác xuyên bộ thẻ theo hạn mức ngày chung.
  - **Sửa & tạm ẩn ngay trong phiên học**: bấm nút **Sửa** (hoặc phím `E`) để chỉnh nội dung/chuyển bộ thẻ và nút **Tạm ẩn** để ẩn thẻ ngay khi đang học mà vẫn giữ nguyên tiến độ phiên và trạng thái hoàn tác.
  - **Gợi ý chế độ Gõ từ**: thêm nút **Gợi ý** (hoặc phím `H`) mở dần tối đa 3 ký tự an toàn Unicode/tiếng Việt mà không bao giờ lộ toàn bộ đáp án.
  - **Bảng phân tích ôn tập**: bổ sung biểu đồ SVG thuần hiển thị dự báo lượt ôn 14 ngày tới, tỷ lệ nhớ 30 ngày và phân bố 5 nhóm thẻ kèm số thẻ khó nhớ (hỗ trợ bàn phím và giao diện sáng/tối).
- **Giai đoạn 2B — Thao tác thẻ hàng loạt & cài đặt phát âm (`2026-12-27`)** ([chi tiết](./changes/2026-12-27-giai-doan-2b-thao-tac-hang-loat-va-phat-am.md)):
  - **Lọc nâng cao trong Kho thẻ**: thêm bộ lọc **Loại thẻ** và **Trạng thái ẩn** ngay trên thanh công cụ, kết hợp cùng bộ thẻ, trạng thái học, nhãn, thẻ khó nhớ và tìm kiếm.
  - **Thao tác hàng loạt an toàn**: chọn nhiều thẻ (tối đa `500` thẻ/lượt) để đổi loại thẻ, chuyển bộ thẻ, tạm ẩn, hiện lại, đặt lại tiến độ SRS hoặc xóa trong cùng một thao tác; yêu cầu hộp xác nhận trước khi đặt lại SRS hoặc xóa.
  - **Tự động phát âm & tốc độ đọc**: bổ sung tùy chọn **Tự động phát âm** và **Tốc độ đọc** (`0.8×`, `1.0×`, `1.2×`) trong **Cài đặt**; tự đọc mặt trước ở chế độ *Theo thẻ*, chỉ đọc sau khi lật/chấm ở *Đảo chiều* và *Gõ từ* để tránh lộ đáp án, và tự ngắt âm khi chuyển lượt. *(Lưu ý triển khai: áp dụng migration Supabase `20261227000000_add_speech_and_bulk_rpc.sql` trước khi phát hành mã 2B.)*
- **Tự động tạo 2 loại thẻ còn lại chưa có (`2026-12-27`)** ([chi tiết](./changes/2026-12-27-tu-dong-tao-2-loai-the-con-lai.md)): khi tạo thẻ mới, tùy chọn **Tự động tạo 2 loại thẻ còn lại chưa có** (mặc định bật, mô tả tự cập nhật theo loại thẻ đang chọn) tự bổ sung nguyên tử các loại thẻ còn thiếu trong cùng bộ thẻ mà không tạo trùng loại đã có (kể cả thẻ đang tạm ẩn), kèm thông báo số thẻ được thêm hoặc bỏ qua; không ảnh hưởng khi sửa thẻ, nhập Excel hay thao tác hàng loạt. *(Lưu ý triển khai Supabase: áp dụng migration `supabase/migrations/20261227010000_add_create_card_variants_rpc.sql` trước khi triển khai mã nguồn mới.)*
- **2 loại thẻ trắc nghiệm (`2026-12-28`)** ([chi tiết](./changes/2026-12-28-them-2-loai-the-trac-nghiem.md)): bổ sung **Trắc nghiệm (Anh → Việt)** (`TN A→V`) và **Trắc nghiệm (Việt → Anh)** (`TN V→A`) độc lập lịch SRS với 4 lựa chọn tự động (ưu tiên cùng bộ thẻ, chống trùng và chống lộ phát âm trước khi trả lời); nhấn `1–4` để chọn đáp án rồi tự chấm `Again`/`Hard`/`Good`/`Easy`, mở rộng công tắc tự động tạo **4 loại thẻ còn lại chưa có**, đồng thời hỗ trợ lọc/đổi loại trong **Kho thẻ** *(cần áp migration Supabase `supabase/migrations/20261228000000_add_mcq_card_types.sql` khi triển khai DB từ xa; các mục giữ nguyên/hoãn `R1Q-08..15`, `R2Q-06..11`, `S-28..32`, `S-04` được ghi trong tệp chi tiết)*.
- **Nhập Excel tạo đồng thời nhiều loại thẻ (`2026-12-28`)** ([chi tiết](./changes/2026-12-28-nhap-excel-nhieu-loai-the.md)): thêm mục **3. Loại thẻ cần tạo** trong **Nhập Excel** để chọn 1–5 loại thẻ cùng lúc (mặc định chỉ *Thẻ bình thường*, có nút *Chọn tất cả* / *Chỉ thẻ thường*, ước tính số thẻ và cảnh báo giới hạn `20.000` thẻ/lần nhập); đối chiếu trùng theo cặp *(từ, loại thẻ)* nên *Bỏ qua*/*Cập nhật* giữ nguyên tiến độ SRS của loại đã có và tự tạo thêm loại còn thiếu *(không cần migration DB mới; các mục giữ nguyên/hoãn `R1I-07..13`, `R2I-04..12`, `S-33..36`, `S-04` được ghi trong tệp chi tiết)*.

### Changed (Cải tiến & Quy trình)

- **Dọn chữ mô tả thừa & tối ưu Dark/Light Mode tức thì** (`299b42a`): gỡ phụ đề/copy quảng bá thừa tại `DeckDashboard.tsx`, `CardBrowser.tsx`, `ImportWizard.tsx`, `AppHeader.tsx`, `LoginForm.tsx`, `LexiconApp.tsx`, `src/core/seed.ts` và `src/app/layout.tsx`; chuyển `DialogDescription` về `sr-only`; áp dụng đổi theme lạc quan tức thì bằng View Transitions API (`180ms` ở `src/app/globals.css`, có fallback và tôn trọng `prefers-reduced-motion`) kèm hàng đợi tuần tự `src/core/theme-queue.ts` và `tests/theme-queue.test.ts` (12 test); chuyển vùng Vercel Functions sang `sin1`.
- **Quy tắc quy trình bắt buộc trong `AGENTS.md`** (`4fae2c4`): cập nhật Mục 7, 8, 9 chốt thứ tự bắt buộc `planner` (trước khi code) → `coder` → `reviewer-1` → `reviewer-2` độc lập → `security-auditor` → `changelog-writer` (kèm ghi chú chi tiết trong `changes/`).
- **Dọn nhãn gọn trong `src/components/CardFormModal.tsx`** *(working tree, chưa commit)*:
  - Cập nhật đúng **9** thẻ `<Label>` (`+9/-15` dòng): `card-ipa` (`Phiên âm (IPA)` → `Phiên âm`), `card-meaning-vi` (`Nghĩa tiếng Việt *` → `Nghĩa tiếng Việt`), `card-def-en` (`Định nghĩa tiếng Anh`), `card-formula` (`Công thức / Phương trình`), `card-example` (`Câu ví dụ`), `card-colloc` (`Cụm từ đi kèm / Thuật ngữ liên quan`), `card-syn` (`Đồng nghĩa`), `card-ant` (`Trái nghĩa`), và `card-tags` (`Học phần / Thẻ phân loại (...)` → `Thẻ phân loại`); gỡ 2 thẻ `<code>` thừa bên trong nhãn.
  - Giữ nguyên `card-notes` (`Ghi chú / Đơn vị / Tham chiếu`), 4 nhãn ngoài phạm vi (`Bộ thẻ *`, `Loại thẻ *`, `Thuật ngữ / Cụm từ *`, `Từ loại / Phân loại`), validation bắt buộc `meaningVi` ở client (`CardFormModal.tsx:139-141`) và server (`src/core/validation.ts:260-263`), `<DialogDescription className="sr-only">`, `CARD_FIELD_META` (`src/core/types.ts`), `src/core/excel.ts`, `ImportWizard.tsx` và 2 file `.xlsx` mẫu.
- **Siết quy tắc cổng sửa lỗi tuần tự trong `AGENTS.md`** *(working tree trên `2c414f4`, chưa commit)*:
  - Cập nhật §7, §8, §9 và dòng mở đầu `:10` (giữ nguyên §1–§6 và 2 block Next.js tự sinh) để bắt buộc khép kín từng cổng trước khi sang cổng kế tiếp: `planner` → `coder` (`typecheck`/`test`/`build` exit `0`) → `reviewer-1` → sửa hết mục cần hành động & kiểm chứng exit `0` → `reviewer-2` độc lập → sửa hết mục cần hành động & kiểm chứng exit `0` → `security-auditor` → sửa hết `Critical`/`High` & `Medium` cần hành động & kiểm chứng exit `0` → `changelog-writer` (kèm ghi chú chi tiết trong `changes/`).
  - Bổ sung quy tắc cấm âm thầm bỏ qua phát hiện: mọi mục chủ đích giữ nguyên/hoãn/ngoài phạm vi phải ghi thành mục riêng kèm đủ **mã ID**, **lý do**, và **nguồn quyết định**.
  - Khắc phục `R1E-01` và `R1E-02` sau Review Vòng 1 và kiểm chứng lại trước khi gọi `reviewer-2`: đồng nhất thứ tự `5. reviewer-2` → `6. security-auditor` kèm mệnh đề tiền điều kiện tại `AGENTS.md:10, 180–181`; sửa `docs/PLAN.md:457` từ `R2D-03` thành `R2D-03(2)` (và đồng bộ số dòng lịch sử theo `R1D-03` / `R2D-02` tại `docs/PLAN.md` §2/§5).
- **Nâng cấp màu sắc Heatmap chuỗi học sang xanh ngọc lục bảo (Emerald)** *(working tree trên `2b8e322`, chưa commit; `2026-12-25`)*:
  - `src/app/globals.css` (`+18/-9` dòng): bổ sung 3 alias `@theme inline` (`--color-heat-0-border`, `--color-heat-future-border`, `--color-heat-today-ring`), cập nhật dải `--heat-0..4` và thêm `--heat-0-border`, `--heat-future-border`, `--heat-today-ring` cho cả `:root` và `.dark` (`0` mã hex inline trong TSX):
    - Light Mode (`--bg-surface: #ffffff`, giảm đơn điệu `1.0000 → 0.0733`): `--heat-0: #ebe6dc`, `--heat-1: #9fe4b8`, `--heat-2: #48c77a`, `--heat-3: #1f8f4e`, `--heat-4: #14582f`, `--heat-0-border: #d5cec1`, `--heat-future-border: #9c9385` (`3.03:1`), `--heat-today-ring: #1a1d21` (`16.91:1` vs surface).
    - Dark Mode (`--bg-surface: #182028`, tăng đơn điệu `0.0138 → 0.6554`): `--heat-0: #212d38`, `--heat-1: #14643c`, `--heat-2: #1d9355`, `--heat-3: #2dc674`, `--heat-4: #7ce9ac`, `--heat-0-border: #334354`, `--heat-future-border: #586c81` (`3.04:1`), `--heat-today-ring: #f1f5f9` (`15.02:1` vs surface). Bước `0 → 1` tăng `CR = 1.95:1`, `ΔE76 = 44.7` (từ `14.3`, gấp `3.1×`; `ΔE2000 = 29.7`; `CR` vs surface `2.29:1`).
  - `src/components/ReviewHeatmap.tsx` (`+59/-31` dòng):
    - Thay inline `style={{ backgroundColor: HEAT_FILLS[lvl] }}` duy nhất ở chú thích `Ít ... Nhiều` bằng map class Tailwind tĩnh `HEAT_LEGEND_CLASSES` (`bg-heat-0 border border-heat-0-border`, `bg-heat-1..4 border border-transparent`), phóng ô legend `h-3 w-3 rounded-[2.5px]` (`border-box`: bậc `0` fill `10×10px` + viền `1px`, bậc `1..4` fill `12×12px` khớp khung ngoài `12×12px`).
    - Cập nhật hình học SVG **`240×129`** cho `12` tuần (cũ: `201×106`): `cellSize = 14`, `gap = 4`, `step = 18`, `labelOffset = 24`, `padTop = 3`, `padRight = 4`, `padBottom = 4`, guard `weeksCount > 0` (`28×129` khi `days = []`), `rx={3}` / `ry={3}`, căn nhãn thứ `y = padTop + rowIdx * step + cellSize - 3.5`.
    - Gắn viền `--heat-0-border` (`0.75px`) cho ô bậc `0` và `--heat-future-border` (`1px`, nét đứt `2 2`) cho ô `isFuture`; tách vòng `isToday` thành `<rect>` ngoài độc lập (`x - 1.5`, `y - 1.5`, `cellSize + 3`, `rx={4}`, `ry={4}`, `stroke="var(--heat-today-ring)"`, `strokeWidth={1.5}`, `pointerEvents="none"`, `aria-hidden="true"`) chỉ render khi `day.isToday && !day.isFuture` (tạo hào quang `--bg-surface` `0.75px`, khắc phục lỗi vòng hôm nay mất tương phản `1.00:1` trên `level 4` cũ mà không chặn tooltip `<title>`).
  - Giữ nguyên `src/core/stats.ts`, `src/components/DeckDashboard.tsx`, `src/components/ui/*`, API, DB, `package.json` và `tests/`.
- **Chuẩn hóa lược đồ & Excel 9 cột (`2026-12-25`)**: sinh lại `mau-tu-vung-co-khi-hang-khong.xlsx` và `mau-nhap-the-huong-dan.xlsx` theo 9 cột, giữ công thức KaTeX nội tuyến `$...$` trong `Định nghĩa tiếng Anh`, vẫn tương thích ngược với bản sao lưu JSON v1 và file Excel 12 cột cũ ([chi tiết](./changes/2026-12-25-xoa-formula-example-notes-cloze.md)).
- **Quy tắc commit & changelog gọn nhẹ (`2026-12-25`)**: cập nhật `AGENTS.md` và `changes/README.md` theo chuẩn Conventional Commits, ghi chú ngắn trong `changes/` và thứ tự triển khai zero-downtime cho migration DB ([chi tiết](./changes/2026-12-25-xoa-formula-example-notes-cloze.md)).
- **Tối ưu biểu đồ nhiệt, công tắc và giao diện di động (`2026-12-27`)**: làm rõ bậc màu đầu ở giao diện sáng và viền ngày chưa tới ở giao diện tối, bổ sung điều hướng bàn phím kèm chi tiết từng ngày trên biểu đồ nhiệt, tăng độ tương phản công tắc khi tắt, đồng thời xếp gọn thanh công cụ bộ thẻ và gợi ý ô *Từ loại / Phân loại* ở màn hình nhỏ ([chi tiết](./changes/2026-12-27-goi-a-sua-loi-va-toi-uu-ui.md)).
- **Đổi tên ứng dụng sang TechLex (`2026-12-27`)**: cập nhật tên thương hiệu hiển thị trên giao diện, tiêu đề trang, tệp Excel hướng dẫn mẫu và tên file sao lưu mới (`techlex-backup-YYYY-MM-DD.json`, vẫn khôi phục bình thường các bản sao lưu cũ) mà không ảnh hưởng dữ liệu cục bộ, giao diện đã lưu hay đường dẫn tải mẫu ([chi tiết](./changes/2026-12-27-doi-ten-sang-techlex.md)).
- **Rút gọn tiêu đề tab trình duyệt (`2026-12-27`)**: đổi `<title>` từ `TechLex — Cơ khí & Hàng không SRS` thành `TechLex` trên toàn ứng dụng (`/` và `/login`), giữ nguyên mô tả chuyên ngành ([chi tiết](./changes/2026-12-27-rut-gon-title-techlex.md)).
- **Cập nhật nhãn `Từ loại`, chọn nhanh từ loại & hoán đổi `Tiếng Anh` / `Tiếng Việt` (`2026-12-27`)**: rút gọn nhãn thành `Từ loại`, thêm 4 ô tích chọn (`Động từ`, `Danh từ`, `Tính từ`, `Trạng từ`) đồng bộ hai chiều với ô nhập tự do (giữ nguyên nhãn tùy chỉnh như `abbr.`, `n. phr.`), và đổi thứ tự/nhãn/placeholder `Tiếng Anh` ↔ `Tiếng Việt` theo loại thẻ mà không lệch ôn tập, phát âm hay tạo 2 thẻ cùng nhóm *(các mục giữ nguyên/hoãn `R1O-04..11`, `R2O-03..09`, `S-23..25`, `S-04` được ghi đầy đủ trong tệp chi tiết)* ([chi tiết](./changes/2026-12-27-cap-nhat-tu-loai-va-nhan-anh-viet.md)).
- **Bố cục 2 hàng & bảng chọn `Từ loại` nổi bên phải (`2026-12-28`)**: xếp gọn `Tiếng Anh` / `Tiếng Việt` ở hàng 1 và `Phiên âm` / `Từ loại` thẳng hàng ở hàng 2 trong biểu mẫu tạo/sửa thẻ (giữ nguyên hoán đổi vị trí theo loại thẻ); mở bảng chọn nhanh 4 từ loại nổi bên phải trên màn rộng (`>= 1168px`) hoặc rơi xuống dưới trên màn hẹp, hỗ trợ nhấn `Esc` đóng bảng trước khi đóng modal *(các mục giữ nguyên/hoãn `R1P-05..11`, `R2P-04..07`, `S-26`, `S-27`, `S-04` được ghi đầy đủ trong tệp chi tiết)* ([chi tiết](./changes/2026-12-28-bo-cuc-2-hang-va-bang-tu-loai.md)).

### Removed (Loại bỏ)

- Gỡ 3 trường thẻ `formula`, `example`, `notes` (cùng khối xem trước `FormulaBlock`) và chế độ học điền khuyết **Cloze**; màn học tập trung vào 3 chế độ `Theo thẻ`, `Đảo chiều`, `Gõ từ` ([chi tiết](./changes/2026-12-25-xoa-formula-example-notes-cloze.md)).
- Gỡ trường **Định nghĩa tiếng Anh** (`definitionEn`) cùng bộ hiển thị công thức **KaTeX** và chuẩn hóa 2 file Excel mẫu về **8 cột**; bản sao lưu JSON v1 và file Excel cũ có cột định nghĩa tiếng Anh vẫn được nhập/khôi phục an toàn (không ghi đè *Nghĩa tiếng Việt*). *(Lưu ý triển khai Supabase: chờ bản mới đạt `READY` trước khi chạy migration `20261227020000_drop_definition_en.sql`.)* ([chi tiết](./changes/2026-12-27-xoa-definition-en-va-katex.md)).

### Fixed (Sửa lỗi)

- **Xác thực Supabase PKCE** (`9c9d8ab`): bổ sung nhánh `exchangeCodeForSession(code)` (giới hạn `<= 512` ký tự, redirect nội bộ cố định, `no-store`) bên cạnh `verifyOtp(token_hash, type)` tại `src/app/auth/confirm/route.ts`.
- **Kiểm tra `email_confirmed_at` lớp ứng dụng** (`826287b`): `POST /api/auth/login` gọi `signOut()` và trả HTTP `403` (`code: 'email_not_confirmed'`) khi email chưa xác nhận; `POST /api/auth/signup` tự `signOut()` nếu Supabase trả phiên chưa xác nhận email.
- **Khắc phục sau 2 vòng review tối ưu giao diện & dark mode** (`299b42a`): sửa `R1B-01..R1B-07` và `R2B-01..R2B-07` (xem `docs/REVIEW_ROUND_1.md` và `docs/REVIEW_ROUND_2.md`).
- **Khắc phục sau 2 vòng review tính năng 3 loại thẻ đơn** (`d0bf74a`): xử lý `R1C-01..R1C-06`, `R1C-08`, `R2C-01` (khoảng trắng trong `sr-only`), `R2C-02` (guard IME `isComposing`/`keyCode === 229`, `[role="listbox"]`, `Enter` ô rỗng hiện `typedHint`), và `R2C-04` (`resetKey` không phụ thuộc `decks`).
- **Tinh chỉnh trợ năng ARIA không đổi giao diện cho `src/components/CardFormModal.tsx`** *(working tree trên `2c414f4`, chưa commit)*: khắc phục `R2D-01`, `R2D-03(1)` và `R2D-03(3)` (bù trừ ngữ nghĩa trợ năng cho `R1D-01` mà vẫn giữ nguyên cả 13/13 nhãn `<Label>` và không thêm dấu `*` sau `Nghĩa tiếng Việt`):
  - Thêm state `errorField` (`CardFormErrorField = 'deck' | 'term' | 'meaningVi'`) đồng bộ cùng `error` tại cả 9 điểm cập nhật (reset khi mở/đổi thẻ, 3 nhánh kiểm tra `handleSubmit`, submit hợp lệ, `catch` lỗi API đặt `errorField = null`, và 3 handler xóa lỗi khi sửa đúng ô).
  - Gắn `aria-required="true"` (không dùng HTML5 `required` trần để giữ thông báo tiếng Việt), `aria-invalid={errorField === ... || undefined}` (không phát `"false"`) và `aria-describedby="card-form-error"` có điều kiện lên `#card-deck`, `#card-term` và `#card-meaning-vi`.
  - Gắn `id="card-form-error" role="alert"` lên dòng thông báo lỗi và cập nhật `<DialogDescription className="sr-only">` thành `"Bộ thẻ, Thuật ngữ và Nghĩa tiếng Việt là bắt buộc."`.
  - Bổ sung `gap-3` và `min-w-0` cho hàng công tắc `card-suspended`, đổi tiêu đề sang `<label htmlFor="card-suspended" className="block cursor-pointer ...">`, thêm `id="card-suspended-desc"` cho dòng mô tả, và đổi `<Switch>` sang `aria-describedby="card-suspended-desc"` (bỏ `aria-label` thừa).
- **Sửa lỗi nhận diện cột Excel, chấm điểm gõ từ và luồng học (`2026-12-27`)**: tránh ánh xạ nhầm cột *Đồng nghĩa*/*Trái nghĩa* sang *Nghĩa tiếng Việt* khi nhập Excel, loại bỏ ký tự ẩn trước khi chuẩn hóa dấu tiếng Việt (giữ nguyên emoji ghép) và đồng nhất `ς`/`σ` tiếng Hy Lạp, thêm chuyển tab chế độ học bằng phím mũi tên mà không cướp focus ô nhập, đồng bộ nhãn loại thẻ và bỏ lặp đáp án khi gõ sai ([chi tiết](./changes/2026-12-27-goi-a-sua-loi-va-toi-uu-ui.md)).

### Security & Review Status (Trạng thái cổng chất lượng mới nhất)

Đợt dọn nhãn `src/components/CardFormModal.tsx` đã hoàn tất đủ 6 cổng theo `AGENTS.md`:

- **`planner`** (`docs/PLAN.md`): bổ sung mục `## Kế Hoạch Bổ Sung — 2026-12-24 (Dọn nhãn CardFormModal)`.
- **`reviewer-1`** (`docs/REVIEW_ROUND_1.md`): **`APPROVE`** — P0: **0** · P1: **0** · P2: **1** (`R1D-01`) · P3: **2** (`R1D-02`, `R1D-03`).
- **`reviewer-2`** (`docs/REVIEW_ROUND_2.md`): **`APPROVE`** — P0: **0** · P1: **0** · P2: **1** (`R2D-01`, có sẵn từ trước) · P3: **2** (`R2D-02`, `R2D-03`).
- **`security-auditor`** (`docs/SECURITY_AUDIT.md`): **`APPROVE`** —
  - Diff dọn nhãn `CardFormModal.tsx`: Critical **0** · High **0** · Medium **0** · Low **0** · Info **1** (`S-11`).
  - Rà soát riêng commit `d0bf74a`: Critical **0** · High **0** · Medium **0** · Low **0** · Info **1** (`S-12`).
  - `npm audit --omit=dev` (trích dẫn `docs/SECURITY_AUDIT.md`): exit **`0`**, **0 lỗ hổng** trên **89** prod dependencies (tăng từ 74 ở mốc `v1.0.0` sau `5330ecd`); `npm audit` đầy đủ giữ nguyên **3** gói `dev: true` (`S-04`).

Đợt cổng sửa lỗi tuần tự & ARIA `src/components/CardFormModal.tsx` *(working tree trên `2c414f4`)* đã hoàn tất đủ cổng tuần tự theo `AGENTS.md`:

- **`planner`** (`docs/PLAN.md`): bổ sung mục `## Kế Hoạch Bổ Sung — 2026-12-24 (Cổng sửa lỗi giữa 2 vòng review & ARIA CardFormModal)`.
- **`coder`**: triển khai `AGENTS.md` (§7, §8, §9) và `src/components/CardFormModal.tsx`, kiểm chứng `typecheck=0`, `test=0`, `build=0`.
- **`reviewer-1`** (`docs/REVIEW_ROUND_1.md`): **`CHANGES_REQUESTED`** — P0: **0** · P1: **0** · P2: **0** · P3: **2** (`R1E-01`, `R1E-02`).
- **Khắc phục sau Review Vòng 1 & kiểm chứng lại trước `reviewer-2`**: sửa xong `R1E-01` (`AGENTS.md:10, 180–181`) và `R1E-02` (`docs/PLAN.md:457`), xác nhận lại `typecheck=0`, `test=0`, `build=0`.
- **`reviewer-2`** (`docs/REVIEW_ROUND_2.md`): **`APPROVE`** — **0** phát hiện cần hành động (P0/P1/P2/P3: `0`); xác minh `R1E-01` và `R1E-02` **VERIFIED FIXED**; ghi nhận 8 mục giữ nguyên/hoãn (gồm 2 quan sát có sẵn `R2E-01`, `R2E-02`).
- **`security-auditor`** (`docs/SECURITY_AUDIT.md`): **`APPROVE`** — Critical **0** · High **0** · Medium **0** · Low **0** · Info **0**; `npm audit --omit=dev --json`: exit **`0`**, **0 lỗ hổng** trên **89** prod dependencies.

Đợt nâng cấp màu sắc Heatmap chuỗi học *(working tree trên `2b8e322`, `2026-12-25`)* đã hoàn tất đủ cổng tuần tự theo `AGENTS.md`:

- **`planner`** (`docs/PLAN.md`): bổ sung mục `## Kế Hoạch Bổ Sung — 2026-12-25 (Nâng cấp màu sắc Heatmap chuỗi học)`.
- **`coder`**: triển khai `src/app/globals.css` và `src/components/ReviewHeatmap.tsx`, kiểm chứng `typecheck=0`, `test=0`, `build=0`.
- **`reviewer-1`** (`docs/REVIEW_ROUND_1.md`): **`APPROVE`** — **0** phát hiện cần hành động (P0/P1/P2/P3: `0/0/0/0`); ghi nhận `5` mục giữ nguyên/hoãn (`R1F-01..05`).
- **`reviewer-2`** (`docs/REVIEW_ROUND_2.md`, độc lập): **`APPROVE`** — **0** phát hiện cần hành động (P0/P1/P2/P3: `0/0/0/0`); xác minh `R1F-01..05` (`VERIFIED DEFERRED`), bổ sung `3` ghi chú P3 (`R2F-01..03`) và đính chính chi tiết `border-box` của legend.
- **`security-auditor`** (`docs/SECURITY_AUDIT.md`): **`APPROVE`** — Critical **0** · High **0** · Medium **0** · Low **0** · Info **0** (`0/0/0/0/0`); `npm audit --omit=dev --json`: exit **`0`**, **0 lỗ hổng** trên **89** prod dependencies (`149` dev, `131` optional, `286` total); xác nhận `0` CSS/SVG injection, `0` inline `style=`/`<script>`, `0` secret, `0` `.map` trong `.next/static`.
- **`changelog-writer`**: cập nhật `CHANGELOG.md`, thêm `changes/2026-12-25-nang-cap-mau-heatmap-chuoi-hoc.md` và liên kết trong `changes/README.md`.

### Verification (Kiểm chứng thực tế — chạy trực tiếp bởi `changelog-writer`)

| Lệnh | Exit code | Kết quả thực tế |
|------|-----------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **`0`** | Không có lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **`0`** | **15/15 test files passed, 123/123 tests passed** (`1.58s`). |
| `npm run build` (`next build`) | **`0`** | Next.js `16.5.3` (Turbopack), biên dịch `957ms`, TypeScript `1743ms`, **25** dynamic routes + `ƒ Proxy (Middleware)`. |

Chi tiết 15 test files: `cloze` (5), `math` (5), `theme-queue` (12), `typed-answer` (8), `stats` (3), `srs` (6), `http` (2), `validation` (5), `supabase-helpers` (5), `auth-email-confirm` (5), `excel` (9), `repository` (8), `edge-cases` (32), `fixes-regression` (12), `api-integration` (6).

Kiểm chứng chạy trực tiếp cho đợt cổng sửa lỗi tuần tự & ARIA `CardFormModal.tsx` *(working tree trên `2c414f4`, PowerShell 5.1)*:

| Lệnh | Exit code | Kết quả thực tế |
|------|-----------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **`0`** | Không có lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **`0`** | **15/15 test files passed, 123/123 tests passed** (`1.41s`). |
| `npm run build` (`next build`) | **`0`** | Next.js `16.5.3` (Turbopack), biên dịch `948ms`, TypeScript `1736ms`, **25** dynamic routes + `ƒ Proxy (Middleware)`. |

Kiểm chứng chạy trực tiếp cho đợt nâng cấp màu sắc Heatmap chuỗi học *(working tree trên `2b8e322`, `2026-12-25`, PowerShell 5.1)*:

| Lệnh | Exit code | Kết quả thực tế |
|------|-----------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **`0`** | Không có lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **`0`** | **15/15 test files passed, 123/123 tests passed** (`1.03s`). |
| `npm run build` (`next build`) | **`0`** | Next.js `16.5.3` (Turbopack), biên dịch `611ms`, TypeScript `1275ms`, **25** dynamic routes (không tính `/_not-found`) + `ƒ Proxy (Middleware)`. |

*Trích dẫn kiểm toán bảo mật (`docs/SECURITY_AUDIT.md`): `npm audit --omit=dev --json` trả exit **`0`**, **0** lỗ hổng trên **89** prod dependencies (`149` dev, `131` optional, `286` total).*

### Notes & Deferred Items (Ghi chú & Mục hoãn)

- **`CardFormModal.tsx` (`R1D-01..03`, `R2D-01..03`, `S-11`)**:
  - `R1D-01` / `S-11` *(Info/P2 theo yêu cầu người dùng)*: nhãn `Nghĩa tiếng Việt` không còn `*` trong khi `Bộ thẻ *`, `Loại thẻ *`, `Thuật ngữ / Cụm từ *` vẫn giữ `*` (validation bắt buộc không đổi).
  - `R2D-01` *(P2 có sẵn, hoãn)*: chưa có `role="alert"` (`id="card-form-error"`) cho dòng lỗi và `aria-required`/`aria-invalid`/`aria-describedby` trên các ô bắt buộc.
  - `R1D-02`, `R1D-03`, `R2D-02` *(P3)*: placeholder chỉ minh họa `;` (mất gợi ý ký tự phụ `|` cho `collocations`, `,` cho `tags` và cú pháp `$...$`/`{{...}}` khi đã nhập); khác biệt chủ đích với `CARD_FIELD_META` để giữ hợp đồng Excel; `docs/PLAN.md` §2/§5 còn ghi số dòng trước sửa (`303–305` → `301`, ..., `380` → `374`).
  - `R2D-03` *(P3)*: hàng `Tạm ẩn` chưa có `gap-3`, placeholder ô `Từ loại / Phân loại` cắt nhẹ ở `375px`, `DialogDescription` chỉ nêu 2 trường bắt buộc chính (chưa nêu `Bộ thẻ *`).
- **Commit `d0bf74a` (`R2C-03`, `R2C-05`, `S-12`)**: biên Greek final sigma / ký tự vô hình dán từ PDF (`R2C-03`), gộp nút file mẫu trên mobile `375px` & tái sử dụng nhãn tab (`R2C-05`), và info tra cứu object bằng union tĩnh (`S-12`). Lưu ý theo `changes/2026-12-24-them-3-loai-the-don.md`: bảo đảm đã chạy `supabase/migrations/20261224172000_add_card_type.sql` trên project Supabase `aeromech-lexicon` (`ifypvicnnqgduehafjkc`) trước khi dùng tính năng 3 loại thẻ trên production.
- **Mục giữ nguyên / hoãn đợt cổng sửa lỗi tuần tự & ARIA `CardFormModal.tsx`** *(mã ID, lý do, nguồn quyết định chi tiết trong `changes/2026-12-24-cong-sua-loi-2-vong-va-aria-card-form.md`)*: `R1D-01` / `S-11` (bỏ `*` thị giác sau `Nghĩa tiếng Việt`, đã bù trừ ARIA), `R1D-02` / `R2D-02(a)` (không thêm lại gợi ý trong ngoặc trên `<Label>`), `R1D-03` (giữ `CARD_FIELD_META` bảo toàn hợp đồng Excel), `R2D-03(2)` (placeholder `card-pos` cắt nhẹ ở `375px`), `R1E-03` (`useEffect` fallback `decks` không xóa `errorField === 'deck'`, UI đang `disabled` khi rỗng), `R1E-04` (giữ `role="alert"` khi submit lặp, không auto-focus, `cardType` luôn mặc định `'basic'`), `R2E-01` (tương phản track/viền `<Switch>` khi tắt dưới `3:1` có sẵn tại `src/components/ui/switch.tsx:13`), `R2E-02` (thứ tự liệt kê tên tệp báo cáo có sẵn tại `AGENTS.md:189`), cùng các quyết định nền `S-03`, `S-04`, `S-09`, `S-12`.
- **Mục giữ nguyên / hoãn đợt nâng cấp màu sắc Heatmap chuỗi học (`2026-12-25`)** *(mã ID, lý do và nguồn quyết định chi tiết trong `changes/2026-12-25-nang-cap-mau-heatmap-chuoi-hoc.md`)*: `R1F-01` (`padTop = 3` lệch `1px`, không cắt biên), `R1F-02` (`rx={4}` lệch `0.5px` so với `4.5`), `R1F-03` (Light Mode `heat-0` vs `heat-1` `CR = 1.18:1`, bù bằng viền `heat-0-border`), `R1F-04` (`<svg>` thiếu `h-auto`, an toàn với 12 tuần `240px`), `R1F-05` (không thêm DOM test để giữ Vitest môi trường `node`), `R2F-01` (Light Mode `heat-0-border` vs `heat-1` dưới CVD Machado 2009 và Dark Mode `3→4` `ΔE2000 = 10.8`), `R2F-02` (viền nét đứt `isFuture` dưới deuter Dark `2.99:1` và anti-aliasing `1× DPR`), `R2F-03` (5 chi tiết nhỏ tài liệu/UX kế thừa trong `docs/PLAN.md` và `ReviewHeatmap.tsx`), cùng các quyết định nền `S-03`, `S-04`, `S-09`. Lưu ý thêm: kiểm tra trực quan thủ công trên trình duyệt ở `1440px` và `375px` (Dark/Light Mode, `docs/PLAN.md` §6.4) nằm ngoài phạm vi CLI review tĩnh.
- *Các giới hạn nền từ `v1.0.0` (Web Speech API, `S-03`, `S-04`, `S-05`, `S-09`, `S-10`, `R1-14`, `R1-15`, `R2-06`, `R2-08`, `R2-09`) vẫn nằm ở mục [Giới hạn hiện tại & Mục hoãn](#known-limitations--deferred-notes-giới-hạn-hiện-tại--mục-hoãn) bên dưới.*

---

## [1.0.0] - 2026-12-24

### Tổng quan phiên bản (`1.0.0`)

Phiên bản phát hành đầu tiên hoàn chỉnh của **AeroMech Lexicon** — ứng dụng web flashcard ôn tập ngắt quãng kiểu Anki chạy **Fullstack zero-config cục bộ** dành cho người học tiếng Anh chuyên ngành **Cơ khí & Hàng không – Vũ trụ**, không cần Docker, không cần API key ngoài và không cần đăng nhập.

- **Nền tảng công nghệ**: **Next.js `16.5.3` (App Router)** + **React `19.3.1`** + **TypeScript (`strict: true`)** + **Tailwind CSS v4 (`@tailwindcss/postcss`)** + **shadcn/ui** (14 primitive Radix UI trong `src/components/ui/`) + **Framer Motion `15.0.3`** + **KaTeX `0.19.1`** + **SheetJS `xlsx@0.20.3`** (cài từ tarball chính thức tại `cdn.sheetjs.com`, không dùng `0.18.5` trên npm) + **SQLite cục bộ qua `node:sqlite`** (`DatabaseSync` trên Node 22.13+, WAL mode, `foreign_keys = ON`) + `lucide-react` + **Vitest `3.2.7`**.
- **Trạng thái kho mã**: Hoàn tất chuỗi kiểm thử, kiểm toán 7 subagent qua 2 vòng review và kiểm chứng HTTP/API E2E trực tiếp (`1c9c92b`), đạt **0 lỗi `P0`/`P1`**, **0 lỗ hổng bảo mật `Critical`/`High`** và **0 lỗ hổng production** (`npm audit --omit=dev`).

---

### Added (Tính năng mới)

#### 1. Động cơ Lặp lại Ngắt quãng (SRS Engine — SM-2)
- Thuật toán **SM-2** tất định trong `src/core/srs.ts` luôn nhận thời gian tường minh `now` (timestamp ms), hỗ trợ 4 trạng thái `new`, `learning`, `review`, `relearning` và 4 mức đánh giá `Again (1)`, `Hard (2)`, `Good (3)`, `Easy (4)`.
- Các bước học cố định: `LEARNING_STEPS_MINUTES = [1, 10]`, `RELEARNING_STEPS_MINUTES = [10]`, `Hard` ở bước mới `6m` / bước học cuối & học lại `15m`, tốt nghiệp `1d`, vượt bước `Easy` `4d`.
- Bảo đảm bất biến an toàn: `easeFactor` mặc định `2.5` (sàn `MIN_EASE_FACTOR = 1.3`), `intervalDays` là số nguyên không âm tối đa `MAX_INTERVAL_DAYS = 3650` (`>= 1` ở trạng thái `review`).
- Lên lịch thẻ `review` vào mốc **00:00 giờ địa phương** (`addLocalDaysStartMs`) để tránh lệch ngày lúc `23:55` hoặc đổi giờ mùa hè (DST).
- Thứ tự ưu tiên hàng đợi: `learning`/`relearning` đến hạn → `review` quá hạn (giới hạn ngày mặc định `200`) → `new` (giới hạn ngày mặc định `20`).
- Hỗ trợ hiển thị thời gian ôn dự kiến tiếng Việt trên từng nút đánh giá, tạm dừng/mở lại thẻ và cảnh báo thẻ khó (**Leech**) khi `lapses >= 8`.
- **Hoàn tác bền vững qua SQLite (DB-persisted Undo)**: lưu đầy đủ ảnh chụp trạng thái trước lượt ôn trong bảng `review_logs`, khôi phục chính xác trạng thái SRS và bộ đếm trong ngày kể cả sau khi tải lại trang.

#### 2. KaTeX & Công thức Kỹ thuật
- Parser toán thuần túy không phụ thuộc DOM/React trong `src/core/math.ts`: tách phân đoạn `$...$` (nội tuyến) và `$$...$$` (hiển thị khối), xử lý `\$` và `\\`, chuẩn hóa đầu vào công thức (`normalizeFormulaInput`), giới hạn `MAX_MATH_EXPR_LENGTH = 500` và `MAX_KATEX_EXPAND = 100`.
- Component hiển thị an toàn `src/components/MathText.tsx` dùng trực tiếp DOM API `katex.render()` với `trust: false`, `throwOnError: false`, `strict: 'ignore'`, `maxSize: 10`, `maxExpand: 100`, `errorColor: 'var(--rating-again)'` — **không** dùng `dangerouslySetInnerHTML`, `innerHTML` hay `katex.renderToString`.
- Hỗ trợ cuộn ngang nội bộ (`overflow-x-auto`) cho công thức dài (như Navier–Stokes, Tsiolkovsky) trên màn hình `375px` và chặn các macro định nghĩa nguy hiểm (`\def`, `\gdef`, `\edef`, `\xdef`, `\newcommand`, `\renewcommand`, `\providecommand`, `\newenvironment`, `\renewenvironment`, `\futurelet`, `\let`, `\csname`, `\endcsname`, `\verb`, `\catcode`).
- Nạp CSS KaTeX toàn cục trong `src/app/layout.tsx` (`import 'katex/dist/katex.min.css'`).

#### 3. Nhập/Xuất Excel & CSV
- Bộ phân tích, ánh xạ cột và xuất bảng tính thuần TypeScript trong `src/core/excel.ts` (dùng **SheetJS `0.20.3`** từ CDN chính thức).
- Hỗ trợ `.xlsx`, `.xls` và `.csv` (giải mã UTF-8 tường minh qua `TextDecoder('utf-8')`, tự bóc BOM nếu có), tắt `cellFormula`, `cellHTML`, `cellStyles` và đặt `raw: false`.
- Rào chắn kích thước & cấu trúc ZIP: tối đa `10 MB`/file (`MAX_FILE_SIZE_BYTES`), `50` sheet (`MAX_SHEETS_PER_WORKBOOK`), `1.000` mục ZIP (`MAX_ZIP_ENTRIES`), `100 MB` giải nén (`MAX_XLSX_UNCOMPRESSED_BYTES`), `10.000` dòng/sheet (`MAX_ROWS_PER_SHEET`), `100` cột/sheet (`MAX_COLUMNS_PER_SHEET`), `2.000` ký tự/ô (`MAX_CELL_LENGTH`, cắt bớt kèm cảnh báo).
- Giao diện nhập từng bước `src/components/ImportWizard.tsx`: chọn sheet khi file có nhiều sheet, tùy chọn file không tiêu đề, tự động nhận diện cột EN/VI (bao gồm `formula`, `Definition (EN)`, `Meaning (EN)`, `Math`), chỉnh ánh xạ thủ công, xem trước 10 dòng cùng thống kê (`valid`, `invalid`, `duplicate-existing`, `duplicate-in-file`), chính sách trùng lặp (`skip`, `update` bảo toàn SRS, `keep`) và tạo bộ thẻ mới ngay lúc nhập.
- Xuất `.xlsx` qua `GET /api/decks/[id]/export` kèm trung hòa **formula injection** (`sanitizeSpreadsheetCell`), header `Content-Disposition: attachment` đã làm sạch tên file, `X-Content-Type-Options: nosniff` và `Cache-Control: no-store`.

#### 4. Quản lý Bộ thẻ, Thẻ từ & Luồng Học
- Schema thẻ kỹ thuật 12 trường trong `src/core/types.ts`: `term` và `meaningVi` bắt buộc; các trường tùy chọn `ipa`, `pos`, `definitionEn`, `formula`, `example`, `collocations`, `synonyms`, `antonyms`, `notes`, `tags` tự ẩn khi trống.
- 3 chế độ học trong `src/components/StudySession.tsx`: **Thẻ lật tiêu chuẩn** (`standard`), **Thẻ đảo chiều** (`reverse`) và **Điền vào chỗ trống** (`cloze`, dựa trên `src/core/cloze.ts` và `src/components/ClozeText.tsx` có render KaTeX nội tuyến).
- Hỗ trợ phát âm tiếng Anh qua Web Speech API (`src/hooks/useSpeech.ts`, chọn giọng `en-GB`/`en-US`, tự xử lý êm khi trình duyệt không hỗ trợ).
- Bảng điều khiển bộ thẻ `src/components/DeckDashboard.tsx` (tạo, đổi tên, xóa có xác nhận `ConfirmDialog`, xuất `.xlsx`), trình duyệt & lọc thẻ `src/components/CardBrowser.tsx` (tìm kiếm theo thuật ngữ, nghĩa, công thức, `ipa`, `pos`; lọc theo `deckId`, `state`, `leech`, `tag`), và form thêm/sửa thẻ `src/components/CardFormModal.tsx` có khung xem trước KaTeX trực tiếp.
- Thống kê học tập `src/core/stats.ts` và biểu đồ nhiệt 12 tuần (84 ô) SVG thuần `src/components/ReviewHeatmap.tsx` (không dùng thư viện chart).

#### 5. Lưu trữ SQLite & REST API
- Lớp cơ sở dữ liệu `src/server/db.ts`: tự khởi tạo `data/lexicon.db` (đã `.gitignore`), bật `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`, và hàm `migrateLegacySchema()` tự bổ sung cột `formula` cho DB cũ.
- Lớp repository `src/server/repository.ts`: 100% prepared statements có tham số (`?`), mọi thao tác ghi nhiều bước chạy trong giao dịch `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`.
- Bộ helper bảo mật HTTP `src/server/http.ts`: `assertSameOrigin()` chống CSRF trên mọi `POST`/`PATCH`/`DELETE`, `readBodyBytesWithLimit()` đọc luồng theo giới hạn byte thực (chống giả mạo `Content-Length`), `setThemeCookie()` (`HttpOnly`, `SameSite=Lax`, `Secure` theo HTTPS), `makeContentDisposition()` và ẩn toàn bộ stack trace/lỗi SQL thô.
- 18 Route Handler (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`) dưới `src/app/api/`:
  - `GET /api/health`, `GET /api/bootstrap`, `GET /api/stats`
  - `GET/POST /api/decks`, `PATCH/DELETE /api/decks/[id]`, `GET /api/decks/[id]/export`
  - `GET/POST /api/cards`, `PATCH/DELETE /api/cards/[id]`, `POST /api/cards/[id]/reset`
  - `GET /api/study/queue`, `POST /api/study/review`, `POST /api/study/undo`
  - `GET/PATCH /api/settings`
  - `POST /api/import/preview`, `POST /api/import/commit`
  - `GET /api/backup`, `POST /api/backup/restore`, `POST /api/reset-seed`
- Kiểm tra runtime đầu vào tại `src/core/validation.ts` (`parseJsonSafe` chặn `__proto__`/`constructor`/`prototype`, quét độ sâu lặp chống tràn stack).
- Cấu hình HTTP security headers trong `next.config.ts` (`poweredByHeader: false`, `serverExternalPackages: ['xlsx', 'node:sqlite']`, `CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).

#### 6. Sao lưu & Khôi phục
- Xuất bản sao lưu JSON có phiên bản (`SCHEMA_VERSION = 1`) với tên file `aeromech-lexicon-backup-YYYY-MM-DD.json` qua `src/app/api/backup/route.ts` và `src/utils/download.ts`.
- Khôi phục bản sao lưu trong giao dịch SQLite (`POST /api/backup/restore`) kèm giới hạn `MAX_BACKUP_BYTES = 20 MB`, kiểm tra chặt bất biến SRS/khóa ngoại/giới hạn bản ghi (`1.000` bộ thẻ, `50.000` thẻ, `200.000` nhật ký ôn) và đồng bộ lại cookie giao diện SSR `lexicon_theme`.
- Chức năng khôi phục dữ liệu mẫu mặc định (`POST /api/reset-seed`) và hộp thoại cài đặt `src/components/SettingsModal.tsx` (giới hạn thẻ mới/ôn tập mỗi ngày, giọng đọc, giao diện sáng/tối/hệ thống, chế độ học mặc định).

#### 7. UI/UX Editorial Scholarly Studio & Accessibility
- Hệ thống design token sáng/tối trong `src/app/globals.css` (Tailwind CSS v4: `@import "tailwindcss"`, `@custom-variant dark`, `@theme inline`).
- Đọc cookie `lexicon_theme` phía server (`await cookies()`) trong `src/app/layout.tsx` để gắn sẵn `class="dark"` lên `<html>` lúc SSR — không FOUC, không inline `<script>`, không dùng `localStorage`.
- Giao diện chính `src/components/LexiconApp.tsx` bọc toàn bộ bằng `<MotionConfig reducedMotion="user">`, cùng `src/components/AppHeader.tsx`, `src/components/ConfirmDialog.tsx` (dựa trên shadcn `AlertDialog`, không dùng `window.confirm`), `src/components/ToastHost.tsx` và `src/hooks/useLexiconApi.ts`.
- 14 primitive shadcn/ui (Radix UI) trong `src/components/ui/`: `alert-dialog.tsx`, `badge.tsx`, `button.tsx`, `card.tsx`, `dialog.tsx`, `input.tsx`, `label.tsx`, `progress.tsx`, `radio-group.tsx`, `select.tsx`, `separator.tsx`, `switch.tsx`, `table.tsx`, `textarea.tsx` (dùng helper `cn()` tại `src/lib/utils.ts`).
- Phông chữ học thuật Google Fonts qua thẻ `<link>` an toàn khi offline: `Lora`, `Be Vietnam Pro`, `Inter`, `Noto Sans`, `JetBrains Mono`.
- Phím tắt khi học (`Space`/`Enter` lật thẻ, `1`–`4` đánh giá, `Z`/`Ctrl+Z`/`Cmd+Z` hoàn tác, `A` phát âm có khóa lộ đáp án, `Esc` đóng/thoát) và chặn xung đột khi đang gõ form hoặc mở dialog.
- Chỉ dùng `lucide-react` cho icon UI (không dùng emoji làm icon cấu trúc).

#### 8. Dữ liệu mẫu & Kiểm thử tự động
- Dữ liệu seed mặc định trong `src/core/seed.ts`: 2 bộ thẻ Cơ khí – Hàng không gồm **16 thẻ** giàu công thức LaTeX, ký hiệu SI/Imperial và câu ví dụ `{{cloze}}`:
  - `Khí động học & Cơ học bay` (`ME3041`, 8 thẻ)
  - `Nhiệt động lực học & Lực đẩy` (`TE5830`, 8 thẻ)
- Script sinh file mẫu `scripts/generate-sample-xlsx.mjs` tạo `public/mau-tu-vung-co-khi-hang-khong.xlsx` (`39.652` bytes, 2 sheet: `Cơ khí & Khí động học` 15 dòng và `Propulsion & Structures` 10 dòng, tổng **25 mục từ hợp lệ**, 12 cột mỗi sheet, 0 công thức thực thi, `vba: false`).
- Bộ kiểm thử tự động **11 file / 88 test** bằng Vitest trong `tests/`: `math.test.ts` (5), `cloze.test.ts` (5), `stats.test.ts` (3), `srs.test.ts` (6), `validation.test.ts` (4), `http.test.ts` (2), `repository.test.ts` (5), `excel.test.ts` (8), `edge-cases.test.ts` (32), `fixes-regression.test.ts` (12), `api-integration.test.ts` (6).

---

### Changed (Chuyển đổi & Cập nhật kiến trúc)

Theo đúng lịch sử `git log` của kho mã:

1. **Khởi tạo đặc tả Vite SPA → Quy trình 7 subagent** (`21186d2` → `bdf2669` → `387fc01`): khởi điểm tài liệu thiết kế *Lexicon — Chuyên Anh SRS* dạng SPA client-side (Vite + React), sau đó mở rộng quy trình từ 5 lên 7 subagent (thêm `tester` và `security-auditor`).
2. **Chuyển sang Fullstack Next.js 15 + SQLite cục bộ** (`c64e7b6`): đổi kiến trúc sang Next.js 15 App Router kèm `node:sqlite` (`DatabaseSync`), loại bỏ hoàn toàn yêu cầu phụ thuộc `localStorage` cho dữ liệu học tập.
3. **Nâng cấp stack lên Next.js `16.5.3` + React `19.3.1` + Tailwind v4 + shadcn/ui + Framer Motion** (`b79ea3e` → `ef9c3eb` → `80d2f8f`): chốt `next@16.5.3`, `react@19.3.1`, `@tailwindcss/postcss`, các component Radix shadcn/ui và `<MotionConfig reducedMotion="user">`.
4. **Chuyển đổi nghiệp vụ sang AeroMech Lexicon (Cơ khí – Hàng không)** (`e1775e2` → `0e87297` → `1ad013c`): thay trường `wordFamily` bằng `formula` (LaTeX/KaTeX), nâng cấp `xlsx` từ bản npm `0.18.5` lên tarball chính thức `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, cài đặt `katex@0.19.1` & `@types/katex`, thay file mẫu cũ bằng `public/mau-tu-vung-co-khi-hang-khong.xlsx`, chuẩn hóa tài liệu `AGENTS.md` sang tiếng Việt và hoàn thiện bản dựng đầu tiên.
5. **Chu kỳ kiểm thử, kiểm toán 2 vòng & kiểm chứng E2E thực tế** (`89580d8` → `b034189` → `0db3630` → `56a56f5` → `1c9c92b`): bổ sung 38 bài test QA/API, phát hành báo cáo Kiểm thử / Review 1 / Bảo mật / Review 2, vá các phát hiện ưu tiên, xóa component thừa `src/components/ui/tabs.tsx` và khắc phục lỗi nhận diện `RepositoryError` xuyên chunk Turbopack phát hiện khi chạy E2E trực tiếp.

---

### Fixed (Sửa lỗi qua Kiểm thử, Review vòng 1, Bảo mật & Review vòng 2)

#### A. Từ Kiểm thử (`docs/TEST_REPORT.md` — `T-01..T-06`)
- **`T-01` (P1) — Đã sửa** (`b034189`): Thêm `migrateLegacySchema()` trong `src/server/db.ts` để tự `ALTER TABLE cards ADD COLUMN formula TEXT NOT NULL DEFAULT ''` khi mở DB cũ; bọc khởi tạo `db` trong `try/catch` đóng handle khi lỗi ở cả `db.ts` và `src/server/repository.ts` (tránh lỗi `EBUSY` trên Windows).
- **`T-02` (P2) — Đã sửa** (`b034189`): Thay regex `{{...}}` bằng bộ quét tuyến tính theo độ sâu dấu ngoặc `{...}` trong `src/core/cloze.ts`, hỗ trợ `{{cloze}}` chứa công thức LaTeX như `\frac{1}{2}`.
- **`T-03` (P2) — Đã sửa** (`b034189`): Xử lý cặp `\\` trước khi kiểm tra `\$` trong `src/core/math.ts` để `\\$x$` vẫn mở toán nội tuyến đúng cách.
- **`T-04` (P2) — Đã sửa** (`b034189`): Render các phân đoạn không bị che (và chỗ trống đã mở) qua `<MathText />` trong `src/components/ClozeText.tsx`.
- **`T-05` (P3) — Đã sửa** (`b034189`): Kiểm tra `Object.hasOwn(workbook.Sheets, sheetName)` trong `src/core/excel.ts`.
- **`T-06` (P3) — Đã sửa** (`b034189`): Đồng nhất kiểm tra trong `src/core/validation.ts`: từ chối `description` không phải chuỗi ở `validateDeckCreate`, từ chối `state === 'review'` với `intervalDays < 1` hoặc `> 3650` ở chế độ strict, và chấp nhận `settings: {}` trong backup bằng giá trị mặc định.

#### B. Từ Review vòng 1 (`docs/REVIEW_ROUND_1.md` — `R1-01..R1-15`)
- **`R1-01` (P1) — Đã sửa** (`b034189`): Migration cột `formula` và đóng handle lỗi (trùng `T-01`).
- **`R1-02` (P1) — Đã sửa** (`b034189`): Khóa phím tắt `A` và đồng nhất điều kiện hiển thị nút loa ở `src/components/StudySession.tsx` (`effectiveMode === 'standard' || revealed`), không còn làm lộ đáp án ở chế độ `reverse`/`cloze`.
- **`R1-03` (P2) — Đã sửa** (`b034189`): Render KaTeX nội tuyến trong `src/components/ClozeText.tsx` (trùng `T-04`).
- **`R1-04` (P2) — Đã sửa** (`b034189`): Ẩn gợi ý `meaningVi` ở chế độ Cloze sau nút bật/tắt `aria-expanded` (*Hiện gợi ý nghĩa* / *Ẩn gợi ý nghĩa*) và hiển thị đầy đủ `definitionEn` (qua `<MathText />`) sau khi lật đáp án.
- **`R1-05` (P2) — Đã sửa** (`b034189`): Đồng bộ cookie `lexicon_theme` trong `src/app/api/backup/restore/route.ts` để tránh FOUC sau khi khôi phục backup có theme khác.
- **`R1-06` (P2) — Đã sửa** (`b034189`): Sửa quy tắc `autoMapColumns` trong `src/core/excel.ts` để ánh xạ đúng `Meaning (EN)` / `Definition (EN)` sang `definitionEn` thay vì `meaningVi`.
- **`R1-07` (P2) — Đã sửa** (`b034189`): Theo dõi `resolvedTheme` theo `matchMedia('(prefers-color-scheme: dark)')` trong `src/hooks/useLexiconApi.ts` và truyền xuống `LexiconApp.tsx` / `AppHeader.tsx` để nút đổi sáng/tối hoạt động đúng khi `theme === 'system'`.
- **`R1-08` (P2) — Đã sửa** (`b034189`): Thêm `AbortController` và bộ đếm `reqIdRef` trong `src/components/CardBrowser.tsx` để loại bỏ race condition khi đổi bộ lọc nhanh.
- **`R1-09` (P2) — Đã sửa** (`b034189`): Vô hiệu hóa Undo đối với thẻ vừa `resetCardProgress` (giữ nguyên `review_logs` cho thống kê/heatmap) và kiểm tra `options.logId` là log mới nhất của thẻ trong `src/server/repository.ts`.
- **`R1-10` (P2) — Đã sửa** (`b034189`): Gỡ `aria-label` thừa trên `<span>` generic trong `src/components/MathText.tsx` để trình đọc màn hình sử dụng trực tiếp cây `.katex-mathml`.
- **`R1-11` (P2) — Đã sửa** (`b034189`): Điều chỉnh màu light-mode `--rating-hard` (`#92400e`) và `--rating-good` (`#166534`) trong `src/app/globals.css`, nâng tương phản trên `--bg-subtle` vượt chuẩn WCAG AA (`>= 6.0:1`).
- **`R1-12` (P3) — Sửa một phần** (`b034189`, `56a56f5`): Đã truyền `sheetRows: MAX_ROWS_PER_SHEET + 1` và kiểm tra `!fullref`/`!ref` trước `sheet_to_json` trong `src/core/excel.ts`, đồng thời ghi rõ thông báo giới hạn dòng *"bao gồm dòng tiêu đề nếu có"*.
- **`R1-13` (P3) — Đã sửa** (`b034189`): Thêm alias `/\bmath\b/` cho cột `formula` (`src/core/excel.ts`) và bổ sung `ipa`, `pos` vào bộ lọc tìm kiếm `listCards` (`src/server/repository.ts`).
- **`R1-14` (P3) — Hoãn (Chấp nhận)**: Các tinh chỉnh nhỏ về nội dung seed `entropy`, hiển thị snippet `formula` trong `CardBrowser` và cột xem trước `formula` trong `ImportWizard`.
- **`R1-15` (P3) — Sửa một phần** (`b034189`): Đã dùng `MAX_BACKUP_BYTES` ở `SettingsModal.tsx`, bỏ gọi lặp `listAllRawCards()` trong `getBootstrap`, trả `400` khi `deckId: '__new__'` kèm `newDeckName` rỗng ở `src/app/api/import/commit/route.ts`, và bọc `useMemo` cho `deckNamesById` ở `CardBrowser.tsx`. Còn lại một số ghi chú tài liệu/hiển thị nhỏ trong mục giới hạn.

#### C. Từ Kiểm toán Bảo mật (`docs/SECURITY_AUDIT.md` — `S-01..S-10`)
- **`S-01` (Medium) — Đã gia cố sâu qua 2 đợt** (`b034189`, `56a56f5`): Giới hạn `50` sheet, `1.000` mục ZIP, `100 MB` giải nén, `sheetRows`, kiểm tra `!fullref`/`!ref` trước `sheet_to_json`, và gia cố thêm biên EOCD/CD/disk/Local File Header trong `R2-01` (`src/core/excel.ts`).
- **`S-02` (Medium) — Đã sửa** (`b034189`): Viết lại `hasDangerousObjectKey()` theo dạng lặp kèm stack, `WeakSet` chống chu trình và giới hạn độ sâu `MAX_OBJECT_DEPTH = 32` trong `src/core/validation.ts` (payload JSON sâu 6.000 tầng trả về HTTP `400` sạch thay vì `RangeError`).
- **`S-03` (Medium) — Hoãn (Chấp nhận)**: `Content-Security-Policy` production vẫn giữ `'unsafe-inline'` trong `script-src` để tương thích cơ chế hydration mặc định của Next.js 16 (chưa thêm nonce qua `proxy.ts` và chưa thêm header `COOP`/`CORP`).
- **`S-04` (Low) — Hoãn (Chấp nhận)**: Cảnh báo bảo mật từ `npm audit` chỉ nằm ở nhóm công cụ dev (`vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`; production có **0** lỗ hổng).
- **`S-05` (Low) — Đã sửa phần chặn macro & gia cố thêm** (`b034189`, `56a56f5`): Hạ `MAX_KATEX_EXPAND = 100` và chặn `\def`, `\gdef`, `\edef`, `\xdef`, `\newcommand`, `\renewcommand`, `\providecommand`, `\newenvironment`, `\renewenvironment`, `\futurelet`, `\let`, `\csname`, `\endcsname`, `\verb`, `\catcode` trong `src/core/math.ts` (ghi chú còn lại về biểu thức ma trận không macro được nêu ở mục giới hạn).
- **`S-06` (Low) — Sửa một phần** (`b034189`): Đã dùng `Object.hasOwn(workbook.Sheets, sheetName)` trong `src/core/excel.ts` (chặn khóa prototype kế thừa; chưa kèm kiểm tra tường minh `FORBIDDEN_KEYS.has(sheetName)`, song `sheets` được lưu bằng `Map` nên không gây prototype pollution).
- **`S-07` (Low) — Đã sửa** (`b034189`, hoàn thiện `56a56f5`): Cookie `lexicon_theme` đặt `httpOnly: true`, `sameSite: 'lax'` và `secure` theo HTTPS tại `src/server/http.ts` (đã siết chỉ tin `x-forwarded-proto` khi `TRUST_PROXY=1`).
- **`S-08` (Low) — Đã sửa** (`b034189`): Mở rộng `sanitizeSpreadsheetCell()` trong `src/core/excel.ts` chặn thêm `\n`, `\u0000-\u001f`, `\u200b-\u200f`, `\ufeff` và các ký tự toán fullwidth `＝ ＋ － ＠ −`.
- **`S-09` (Low) — Hoãn (Chấp nhận)**: `assertSameOrigin()` cho phép yêu cầu CLI không có cả `Origin` lẫn `Sec-Fetch-Site` và trường hợp `same-site` thiếu `Origin` phù hợp mô hình chạy cục bộ đơn người dùng.
- **`S-10` (Info) — Sửa một phần** (`b034189`): Đã giữ đuôi `.xlsx` và gộp `..` khi cắt tên file dài (`src/server/http.ts`), thêm trần `1.000` decks / `50.000` cards / `200.000` logs cho backup (`src/core/validation.ts`), và giới hạn độ dài `sheetNameRaw <= 200` (`src/app/api/import/commit/route.ts`).

#### D. Từ Review Đối kháng vòng 2 (`docs/REVIEW_ROUND_2.md` — `R2-01..R2-09`)
Đã đối chiếu trực tiếp với diff commit `56a56f5` và mã nguồn hiện hành trong `src/`:

- **`R2-01` (P2) — Đã sửa** (`56a56f5`): Siết chặt `validateXlsxZipBounds()` trong `src/core/excel.ts` — xác minh EOCD theo `commentLen`, kiểm tra `diskNumber === 0`/`cdStartDisk === 0`/`diskEntries === entryCount`, biên `cdOffset + cdSize <= eocdOffset`, biên từng bản ghi CD, chữ ký và đối chiếu `uncompressedSize` với Local File Header (kể cả cờ data descriptor `0x08`).
- **`R2-02` (P2) — Đã sửa** (`56a56f5`): Đặt `errorColor: 'var(--rating-again)'` trong `src/components/MathText.tsx` để lỗi cú pháp KaTeX đạt tương phản chuẩn ở cả chế độ sáng và tối.
- **`R2-03` (P2) — Đã sửa** (`56a56f5`): Gỡ `opacity-60` trên dòng thẻ tạm dừng trong `src/components/CardBrowser.tsx`, thay bằng `bg-subtle/40` và chữ nghiêng `italic text-muted` cho tên thuật ngữ để giữ đủ độ tương phản WCAG AA trên mọi badge/chữ phụ.
- **`R2-04` (P2) — Đã sửa** (`56a56f5`): Thêm `flex-wrap` vào thanh tóm tắt bộ lọc (`src/components/CardBrowser.tsx`) và `min-w-0` vào `<form>`/khung xem trước KaTeX (`src/components/CardFormModal.tsx`) cũng như ô ánh xạ cột (`src/components/ImportWizard.tsx`) nhằm chống tràn ngang ở `375px`.
- **`R2-05` (P2) — Đã sửa** (`56a56f5`): Đổi `placeholder:text-muted/70` thành `placeholder:text-muted` tại `src/components/ui/input.tsx` và `src/components/ui/textarea.tsx`; đổi `--color-destructive-foreground` sang `var(--accent-contrast)` trong `src/app/globals.css`.
- **`R2-06` (P3) — Sửa một phần** (`56a56f5`):
  - *Đã sửa*: `src/core/cloze.ts` tiếp tục quét qua cặp `{{` lẻ để vẫn nhận diện `{{cloze}}` hợp lệ phía sau; `src/core/excel.ts` làm rõ thông báo giới hạn dòng tính cả tiêu đề; `src/server/repository.ts` đổi sắp xếp tìm log Undo mới nhất sang `ORDER BY r2.rowid DESC` / `ORDER BY rl.rowid DESC` (an toàn ngay cả khi đồng hồ NTP lùi ngược).
  - *Giữ theo thiết kế an toàn*: ô công thức bị chèn dấu `'` khi xuất (ví dụ `=1/2*rho*v^2` → `'=1/2*rho*v^2`) vẫn giữ nguyên dấu `'` khi nhập lại để tránh tự ý cắt dữ liệu văn bản thật.
- **`R2-07` (P3) — Đã sửa** (`56a56f5`): `isHttpsRequest()` trong `src/server/http.ts` chỉ đọc header `x-forwarded-proto` khi `process.env.TRUST_PROXY === '1'`, tránh bị giả mạo header làm rơi cookie trên HTTP cục bộ.
- **`R2-08` (P3) — Chưa áp dụng (mục hoãn nhỏ)**: Bốn tệp liên quan (`StudySession.tsx`, `useLexiconApi.ts`, `validation.ts`) không thay đổi trong `56a56f5`: nhóm tab chọn chế độ học chưa hỗ trợ phím mũi tên `ArrowLeft`/`ArrowRight`, timer tự tải lại thẻ learning chưa có `inFlightRef`, `window.setTimeout` của toast chưa hủy khi unmount, và `reviewLogs.newIntervalDays` trong backup chưa giới hạn trên `MAX_INTERVAL_DAYS`.
- **`R2-09` (P3) — Sửa một phần** (`56a56f5`): Đã xóa component không dùng `src/components/ui/tabs.tsx` (giảm từ 15 còn 14 primitive UI). Hai ghi chú đối xứng nhỏ chưa thay đổi: `tokenizeMathText('\\\\$x$')` trong `src/core/math.ts` vẫn giữ `'\\\\'` trong đoạn văn bản và `src/core/excel.ts` chưa kiểm tra kèm `FORBIDDEN_KEYS.has(sheetName)` cạnh `Object.hasOwn`.

#### E. Từ Kiểm chứng E2E trực tiếp (Live Production Next.js 16 Turbopack)
- **Lỗi `instanceof RepositoryError` xuyên chunk Turbopack (`1c9c92b`) — Đã sửa**: Trong bản build production Next.js `16.5.3` (Turbopack), `instanceof RepositoryError` không khớp khi instance `globalThis.__lexiconRepository` ném lỗi từ chunk khác, khiến các mã lỗi `400`/`404` ở 4 route (`src/app/api/cards/route.ts`, `src/app/api/cards/[id]/route.ts`, `src/app/api/import/commit/route.ts`, `src/app/api/study/queue/route.ts`) bị chuyển thành `500`. Đã xuất type guard `isRepositoryError(err)` tại `src/server/repository.ts` và cập nhật cả 4 route sử dụng guard này.

---

### Known Limitations & Deferred Notes (Giới hạn hiện tại & Mục hoãn)

- **Triển khai cục bộ đơn người dùng**: Không có xác thực người dùng, đồng bộ đám mây hay phân quyền; SQLite (`data/lexicon.db`) phù hợp chạy nội bộ (`localhost`). Khi chạy qua Node 22 có thể hiện cảnh báo vô hại `ExperimentalWarning: SQLite is an experimental feature`.
- **Phát âm (Web Speech API)**: Phụ thuộc hoàn toàn vào danh sách giọng đọc tiếng Anh được cài sẵn trên hệ điều hành/trình duyệt; ứng dụng sẽ thông báo/xử lý êm nếu không hỗ trợ.
- **Bảo mật CSP & Reverse Proxy (`S-03`, `S-09`)**: `script-src` production giữ `'unsafe-inline'` cho hydration Next.js 16 (nên bổ sung nonce qua `src/proxy.ts` và header `COOP`/`CORP` nếu triển khai công khai); `assertSameOrigin()` cho phép CLI không gửi `Origin`/`Sec-Fetch-Site`.
- **Phụ thuộc dev (`S-04`)**: `npm audit` báo 3 gói `dev: true` (`vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`). Không ảnh hưởng runtime production (`npm audit --omit=dev`: 0 lỗ hổng); có thể nâng cấp major `vitest` trong đợt bảo trì công cụ riêng.
- **KaTeX & tải phông chữ (`S-05`, `S-10`)**: Biểu thức ma trận/mảng không dùng macro vẫn có thể mở rộng DOM ở mức thấp trong ngưỡng 500 ký tự; Google Fonts dùng thẻ `<link>` ngoài kèm font hệ thống dự phòng khi offline (chưa self-host `.woff2`). Upload multipart peak khoảng ~3× dung lượng tệp (~30 MB cho tệp 10 MB).
- **Kiểm tra trực quan tự động trên Chrome DevTools**: Chưa thực hiện được kết nối Chrome DevTools tương tác do máy chưa bật remote debugging tại `chrome://inspect/#remote-debugging` (luồng SSR/HTTP/API và header đã được kiểm chứng đầy đủ bằng E2E trực tiếp).
- **Tinh chỉnh nhỏ còn lại (`R1-14`, `R1-15`, `R2-06`, `R2-08`, `R2-09`)**:
  - `entropy` trong `src/core/seed.ts` còn từ `'entropy'` ở đầu `meaningVi`; `CardBrowser` chỉ hiện badge `Công thức`; bảng xem trước `ImportWizard` chưa hiển thị cột `formula`.
  - Tên ký hiệu mô tả trong `docs/PLAN.md` §4B còn dùng tên dự kiến cũ; `planImportCommit` cập nhật bản ghi trùng cuối cùng nếu DB đã có nhiều bản trùng từ chế độ `keep`; `FormulaBlock` chưa tự chuyển chuỗi trộn `$a$ + $b$` sang `MathText`.
  - Ô có công thức nguy hiểm bị thêm `'` lúc xuất sẽ giữ nguyên `'` khi nhập lại (đánh đổi an toàn chống formula injection); dòng tiêu đề tính chung trong giới hạn `10.000` dòng/sheet.
  - Các mục nhỏ `R2-08` (điều hướng mũi tên `tablist`, `inFlightRef` cho timer học, cleanup toast timeout, trần `MAX_INTERVAL_DAYS` cho `reviewLogs.newIntervalDays`) và 2 ghi chú đối xứng của `R2-09` (`tokenizeMathText` xuất `'\\\\'`, `FORBIDDEN_KEYS.has(sheetName)` trong `excel.ts`).

---

### Verification (Kiểm chứng thực tế)

> **Lưu ý minh bạch**: Mọi kết quả được tách rõ giữa lệnh **chạy trực tiếp bởi `changelog-writer`** (tại `56a56f5`), **kết quả xác nhận sau bản vá `1c9c92b` từ Project Owner** và **kết quả trích dẫn từ báo cáo vòng trước**.

#### A. Lệnh chạy trực tiếp bởi `changelog-writer` (PowerShell 5.1, tại commit `56a56f5`)

| Lệnh | Exit code | Kết quả thực tế |
|------|-----------|-----------------|
| `npm run typecheck` (`tsc --noEmit`) | **`0`** | Không có lỗi TypeScript (`strict: true`). |
| `npm test` (`vitest run`) | **`0`** | **11/11 test files passed, 88/88 tests passed**, thời lượng **`992ms`**. |

Chi tiết 88 bài test từ đầu ra `vitest run`:
- `tests/math.test.ts`: 5 passed
- `tests/cloze.test.ts`: 5 passed
- `tests/stats.test.ts`: 3 passed
- `tests/srs.test.ts`: 6 passed
- `tests/validation.test.ts`: 4 passed
- `tests/http.test.ts`: 2 passed
- `tests/repository.test.ts`: 5 passed
- `tests/excel.test.ts`: 8 passed
- `tests/edge-cases.test.ts`: 32 passed
- `tests/fixes-regression.test.ts`: 12 passed *(tăng từ 8 lên 12 sau commit `56a56f5`)*
- `tests/api-integration.test.ts`: 6 passed

Kiểm tra nhanh tài nguyên đĩa: `public/mau-tu-vung-co-khi-hang-khong.xlsx` tồn tại (`39.652` bytes), `src/app/api/` gồm `18` Route Handler, `src/components/ui/` gồm `14` primitive (đã gỡ `tabs.tsx`).

#### B. Kết quả kiểm chứng sau commit `1c9c92b` (do Project Owner chạy & báo cáo)

| Hạng mục | Exit code / Kết quả | Chi tiết xác nhận |
|----------|---------------------|-------------------|
| `npm run typecheck` | **`0`** | Không có lỗi TypeScript. |
| `npm test` | **`0`** | **11/11 test files, 88/88 tests passed**, thời lượng **`1.27s`**. |
| `npm run build` | **`0`** | Next.js `16.5.3` (Turbopack), **20 dynamic routes**. |
| Live HTTP/API E2E (`http://127.0.0.1:3000`) | **28/28 checks PASSED** | SSR `200` + đủ 5 security headers, `/api/health`, `/api/bootstrap`, `/api/cards`, file mẫu `.xlsx` `200` & file cũ `404`, CSRF `403`, JSON sâu 6.000 tầng `400`, CRUD bộ thẻ, CRUD thẻ + tìm kiếm theo `formula`, học/đánh giá & Undo bền vững, `import/preview`, `import/commit` `sheetName` không hợp lệ → `400`, `import/commit` 15 dòng → `200`, xuất `.xlsx`, sao lưu JSON, cookie `lexicon_theme=dark; HttpOnly; SameSite=lax` + SSR `<html class="dark">`, dọn dữ liệu về lại 2 bộ thẻ / 16 thẻ / 0 lượt ôn. |
| Kiểm tra trực quan Chrome DevTools | *Không thể kết nối* | Chrome chưa bật remote debugging tại `chrome://inspect/#remote-debugging`. |

#### C. Kết quả trích dẫn từ báo cáo bảo mật đã lưu (không chạy lại ở bước changelog)

| Lệnh | Nguồn trích dẫn | Exit code | Kết quả ghi nhận |
|------|-----------------|-----------|------------------|
| `npm audit --omit=dev` | `docs/SECURITY_AUDIT.md` | **`0`** | **0 lỗ hổng** trên 74 production packages. |
| `npm audit` (tất cả) | `docs/SECURITY_AUDIT.md` | **`1`** | 3 gói `dev: true` bị ảnh hưởng (`vitest@3.2.7`, `tinypool@1.1.1`, `@vitest/mocker@3.2.7`). |

---

### Tài liệu & Quy trình 7 Subagent

Toàn bộ tài liệu quy tắc, kiến trúc và biên bản kiểm chứng nằm trong kho mã:

- [`AGENTS.md`](AGENTS.md) — Quy tắc kiến trúc fullstack, nghiệp vụ Cơ khí – Hàng không, KaTeX, SRS, bảo mật và quy trình 7 subagent.
- [`docs/PLAN.md`](docs/PLAN.md) — Thiết kế chi tiết, lược đồ dữ liệu, hợp đồng API và ma trận test.
- [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) — Báo cáo kiểm thử (`tester`, phát hiện `T-01..T-06`).
- [`docs/REVIEW_ROUND_1.md`](docs/REVIEW_ROUND_1.md) — Báo cáo review vòng 1 (`reviewer-1`, phát hiện `R1-01..R1-15`).
- [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md) — Báo cáo kiểm toán bảo mật (`security-auditor`, phát hiện `S-01..S-10`).
- [`docs/REVIEW_ROUND_2.md`](docs/REVIEW_ROUND_2.md) — Báo cáo review đối kháng vòng 2 (`reviewer-2`, xác nhận vá vòng 1 và phát hiện `R2-01..R2-09`).
- [`public/mau-tu-vung-co-khi-hang-khong.xlsx`](public/mau-tu-vung-co-khi-hang-khong.xlsx) — Workbook Excel mẫu tải về trực tiếp (2 sheet, 25 thuật ngữ Cơ khí & Hàng không kèm công thức LaTeX).
