import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outDir = path.resolve(__dirname, '..', 'public');
const outFile = path.join(outDir, 'mau-nhap-the-huong-dan.xlsx');

// Sheet 1: Self-explanatory Vietnamese guide for adding cards
const guideRows = [
  ['HƯỚNG DẪN THÊM THẺ TỪ VỰNG — AEROMECH LEXICON', '', '', ''],
  ['Dùng file này như một template chuẩn để tạo bộ thẻ Cơ khí – Hàng không mới mà không cần chỉnh sửa tay sau khi nhập.', '', '', ''],
  ['', '', '', ''],
  ['QUY TRÌNH 5 BƯỚC NHANH', '', '', ''],
  ['Bước', 'Thao tác', 'Lưu ý quan trọng', ''],
  ['1', 'Chuyển sang trang tính (sheet) "Nhập thẻ tại đây"', 'KHÔNG đổi tên hoặc xóa dòng tiêu đề số 1 ở sheet "Nhập thẻ tại đây".', ''],
  ['2', 'Ghi đè hoặc xóa 3 dòng ví dụ (dòng 2–4), rồi điền từ vựng của bạn từ dòng 2 trở đi', 'Mỗi dòng là 1 thẻ từ vựng. Các dòng để trống hoàn toàn sẽ tự động được bỏ qua.', ''],
  ['3', 'Lưu file ở định dạng .xlsx (khuyến nghị), .xls hoặc .csv (UTF-8)', 'Không cần định dạng màu sắc/công thức Excel — hệ thống chỉ đọc giá trị văn bản thuần.', ''],
  ['4', 'Mở AeroMech Lexicon → chọn "Nhập Excel" → chọn file vừa lưu', 'Tại ô "Trang tính", chọn đúng sheet "Nhập thẻ tại đây". Hệ thống sẽ tự ánh xạ đủ 12/12 cột.', ''],
  ['5', 'Kiểm tra bảng xem trước 10 dòng, chọn bộ thẻ đích & cách xử lý trùng lặp rồi bấm Nhập', 'Chọn "Bỏ qua trùng", "Cập nhật nội dung (giữ lịch ôn SRS)" hoặc "Thêm mới cả hai".', ''],
  ['', '', '', ''],
  ['GIẢI THÍCH CHI TIẾT 12 CỘT TRONG SHEET "Nhập thẻ tại đây"', '', '', ''],
  ['Tên cột (Tiêu đề dòng 1)', 'Bắt buộc?', 'Ý nghĩa & Cách điền', 'Ví dụ chuẩn'],
  ['Thuật ngữ', 'BẮT BUỘC', 'Thuật ngữ kỹ thuật, đại lượng vật lý, bộ phận hoặc từ viết tắt (mặt trước thẻ).', 'Mach number'],
  ['Phiên âm (IPA)', 'Tùy chọn', 'Phiên âm Anh/Mỹ, đặt trong cặp dấu /.../ cho dễ đọc.', '/mɑːk ˈnʌm.bər/'],
  ['Từ loại', 'Tùy chọn', 'Gợi ý: n., v., adj., adv., abbr., law, phenomenon, unit.', 'n.'],
  ['Nghĩa tiếng Việt', 'BẮT BUỘC', 'Nghĩa chuyên ngành tiếng Việt ngắn gọn, chính xác (mặt sau thẻ).', 'số Mach'],
  ['Định nghĩa tiếng Anh', 'Tùy chọn', 'Định nghĩa học thuật tiếng Anh. Hỗ trợ công thức KaTeX nội tuyến trong cặp $...$.', 'Ratio of flow velocity $v$ to the local speed of sound $a$.'],
  ['Công thức', 'Tùy chọn', 'Phương trình cốt lõi viết bằng LaTeX bọc $...$. Không gõ dấu = trần ở đầu ô (Excel sẽ hiểu là công thức).', '$Ma = \\frac{v}{a}$'],
  ['Ví dụ', 'Tùy chọn', 'Câu ví dụ thực tế. Bọc từ cần che bằng {{...}} cho chế độ Điền khuyết (Cloze); nếu không bọc, app tự che theo Thuật ngữ.', 'Above {{Mach number}} 1.0, shock waves form ahead of the nose cone.'],
  ['Cụm từ đi kèm', 'Tùy chọn', 'Các cụm từ kỹ thuật / thuật ngữ liên quan, ngăn cách bằng dấu chấm phẩy ; hoặc dấu |.', 'critical Mach number; Mach cone; Mach angle'],
  ['Đồng nghĩa', 'Tùy chọn', 'Thuật ngữ tương đương (ngăn cách bằng dấu ; nếu có nhiều).', 'speed ratio'],
  ['Trái nghĩa', 'Tùy chọn', 'Thuật ngữ đối lập để dễ đối chiếu (ví dụ: laminar vs turbulent).', ''],
  ['Ghi chú / Đơn vị', 'Tùy chọn', 'Đơn vị SI/Imperial, quy ước dấu, điều kiện áp dụng hoặc chương sách tham chiếu.', 'Không thứ nguyên (dimensionless). Ma < 0.8: cận âm; Ma > 1.2: siêu âm.'],
  ['Học phần / Tags', 'Tùy chọn', 'Mã học phần hoặc thẻ phân loại, ngăn cách bằng dấu phẩy , hoặc dấu chấm phẩy ;.', 'ME3041, Aerodynamics, Compressible Flow'],
  ['', '', '', ''],
  ['QUY TẮC NHANH & GIỚI HẠN KỸ THUẬT', '', '', ''],
  ['Chủ đề', 'Quy ước / Giới hạn', 'Ghi chú', ''],
  ['Bắt buộc tối thiểu', 'Chỉ cần "Thuật ngữ" và "Nghĩa tiếng Việt"', 'Các cột tùy chọn để trống sẽ tự động được ẩn trên thẻ khi học.', ''],
  ['Cảnh báo công thức Excel', 'Bọc LaTeX bằng dấu $...$ (KHÔNG bắt đầu ô bằng =, +, -, @)', 'Khi xuất file, hệ thống tự thêm dấu nháy \' chống formula injection.', ''],
  ['Dấu ngoặc Cloze', 'Dùng {{từ cần che}} — hỗ trợ cả biểu thức LaTeX bên trong', 'Ví dụ: The lift equation is {{$L = \\frac{1}{2}\\rho v^2 S C_L$}}.', ''],
  ['Giới hạn an toàn file', 'Tối đa 10 MB/file · 10.000 dòng/sheet · 100 cột/sheet', 'Mỗi ô tối đa 2.000 ký tự (vượt mức sẽ tự cắt ngắn kèm cảnh báo).', ''],
  ['Cỡ chữ & ký hiệu đặc biệt', 'Bảo toàn đầy đủ tiếng Việt UTF-8, IPA và ký hiệu Hy Lạp', 'Hỗ trợ trực tiếp ρ, μ, η, Δ, α, σ, τ, ω, ≤, ≥, ×.', ''],
  ['Xử lý thẻ trùng khi nhập lại', 'skip / update / keep', 'Chế độ "update" cập nhật nội dung mới nhưng GIỮ NGUYÊN lịch ôn tập SRS.', ''],
];

// Sheet 2: Clean ready-to-fill template with exact CARD_FIELD_META headers + 3 clear examples
const templateRows = [
  [
    'Thuật ngữ',
    'Phiên âm (IPA)',
    'Từ loại',
    'Nghĩa tiếng Việt',
    'Định nghĩa tiếng Anh',
    'Công thức',
    'Ví dụ',
    'Cụm từ đi kèm',
    'Đồng nghĩa',
    'Trái nghĩa',
    'Ghi chú / Đơn vị',
    'Học phần / Tags',
  ],
  [
    'Mach number',
    '/mɑːk ˈnʌm.bər/',
    'n.',
    'số Mach',
    'Dimensionless ratio of flow velocity $v$ past a boundary to the local speed of sound $a$.',
    '$Ma = \\frac{v}{a}$',
    'At cruise altitude, the jet maintains a {{Mach number}} of 0.82.',
    'critical Mach number; Mach cone; Mach angle',
    'dimensionless speed ratio',
    '',
    'Không thứ nguyên (dimensionless). $Ma < 0.8$: cận âm; $Ma > 1.2$: siêu âm. [DÒNG VÍ DỤ — có thể xóa hoặc ghi đè]',
    'ME3041, Aerodynamics, Compressible Flow',
  ],
  [
    'torque',
    '/tɔːk/',
    'n.',
    'mô-men xoắn',
    'Rotational equivalent of linear force defined as the cross product of position vector $\\vec{r}$ and force $\\vec{F}$.',
    '$\\vec{\\tau} = \\vec{r} \\times \\vec{F}$',
    'Increasing the lever arm boosts shaft {{torque}} at the same applied force.',
    'starting torque; torque wrench; peak torque',
    'moment of force; twisting moment',
    '',
    'SI: N·m · Imperial: lbf·ft. Quy ước bàn tay phải cho chiều dương. [DÒNG VÍ DỤ — có thể xóa hoặc ghi đè]',
    'ME2011, Mechanics, Statics',
  ],
  [
    'angle of attack',
    '/ˈæŋ.ɡəl əv əˈtæk/',
    'n.',
    'góc tấn',
    'Angle $\\alpha$ between the airfoil chord line and the oncoming freestream relative wind vector.',
    '$C_L = C_{L\\alpha}(\\alpha - \\alpha_0)$',
    'Exceeding the critical {{angle of attack}} triggers boundary-layer separation and stall.',
    'critical angle of attack; zero-lift angle; effective angle of attack',
    'AoA',
    '',
    'Đơn vị: deg (°) hoặc rad. Trong vùng tuyến tính, $C_{L\\alpha} \\approx 2\\pi\\text{ rad}^{-1}$ cho biên dạng mỏng. [DÒNG VÍ DỤ — có thể xóa hoặc ghi đè]',
    'ME3041, Aerodynamics, UAV',
  ],
];

const guideSheet = XLSX.utils.aoa_to_sheet(guideRows);
guideSheet['!cols'] = [{ wch: 28 }, { wch: 28 }, { wch: 58 }, { wch: 52 }];
guideSheet['!merges'] = [
  { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
  { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
  { s: { r: 3, c: 0 }, e: { r: 3, c: 3 } },
  { s: { r: 11, c: 0 }, e: { r: 11, c: 3 } },
  { s: { r: 26, c: 0 }, e: { r: 26, c: 3 } },
  // Span col C..D on quick steps & rules tables for comfortable reading
  { s: { r: 4, c: 2 }, e: { r: 4, c: 3 } },
  { s: { r: 5, c: 2 }, e: { r: 5, c: 3 } },
  { s: { r: 6, c: 2 }, e: { r: 6, c: 3 } },
  { s: { r: 7, c: 2 }, e: { r: 7, c: 3 } },
  { s: { r: 8, c: 2 }, e: { r: 8, c: 3 } },
  { s: { r: 9, c: 2 }, e: { r: 9, c: 3 } },
  { s: { r: 27, c: 2 }, e: { r: 27, c: 3 } },
  { s: { r: 28, c: 2 }, e: { r: 28, c: 3 } },
  { s: { r: 29, c: 2 }, e: { r: 29, c: 3 } },
  { s: { r: 30, c: 2 }, e: { r: 30, c: 3 } },
  { s: { r: 31, c: 2 }, e: { r: 31, c: 3 } },
  { s: { r: 32, c: 2 }, e: { r: 32, c: 3 } },
  { s: { r: 33, c: 2 }, e: { r: 33, c: 3 } },
];
guideSheet['!rows'] = [
  { hpt: 28 },
  { hpt: 22 },
  { hpt: 10 },
  { hpt: 24 },
  { hpt: 22 },
];

const templateSheet = XLSX.utils.aoa_to_sheet(templateRows);
templateSheet['!cols'] = [
  { wch: 22 }, // Thuật ngữ
  { wch: 20 }, // Phiên âm (IPA)
  { wch: 12 }, // Từ loại
  { wch: 24 }, // Nghĩa tiếng Việt
  { wch: 48 }, // Định nghĩa tiếng Anh
  { wch: 30 }, // Công thức
  { wch: 48 }, // Ví dụ
  { wch: 34 }, // Cụm từ đi kèm
  { wch: 22 }, // Đồng nghĩa
  { wch: 18 }, // Trái nghĩa
  { wch: 48 }, // Ghi chú / Đơn vị
  { wch: 28 }, // Học phần / Tags
];
templateSheet['!autofilter'] = { ref: 'A1:L1' };
templateSheet['!rows'] = [{ hpt: 24 }, { hpt: 44 }, { hpt: 44 }, { hpt: 44 }];

const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, guideSheet, 'Hướng dẫn');
XLSX.utils.book_append_sheet(workbook, templateSheet, 'Nhập thẻ tại đây');

mkdirSync(outDir, { recursive: true });
const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true });
writeFileSync(outFile, buffer);

console.log(
  `Generated ${path.relative(path.resolve(__dirname, '..'), outFile)} (${templateRows.length - 1} example rows, 2 sheets, ${buffer.byteLength} bytes)`,
);
