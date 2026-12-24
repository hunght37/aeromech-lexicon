import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outDir = path.resolve(__dirname, '..', 'public');
const outFile = path.join(outDir, 'mau-nhap-the-huong-dan.xlsx');

// Sheet 1: Self-explanatory Vietnamese guide for adding cards (9 columns)
const guideRows = [
  ['HƯỚNG DẪN THÊM THẺ TỪ VỰNG — AEROMECH LEXICON', '', '', ''],
  ['Dùng file này như một template chuẩn để tạo bộ thẻ Cơ khí – Hàng không mới mà không cần chỉnh sửa tay sau khi nhập.', '', '', ''],
  ['', '', '', ''],
  ['QUY TRÌNH 5 BƯỚC NHANH', '', '', ''],
  ['Bước', 'Thao tác', 'Lưu ý quan trọng', ''],
  ['1', 'Chuyển sang trang tính (sheet) "Nhập thẻ tại đây"', 'KHÔNG đổi tên hoặc xóa dòng tiêu đề số 1 ở sheet "Nhập thẻ tại đây".', ''],
  ['2', 'Ghi đè hoặc xóa 3 dòng ví dụ (dòng 2–4), rồi điền từ vựng của bạn từ dòng 2 trở đi', 'Mỗi dòng là 1 thẻ từ vựng. Các dòng để trống hoàn toàn sẽ tự động được bỏ qua.', ''],
  ['3', 'Lưu file ở định dạng .xlsx (khuyến nghị), .xls hoặc .csv (UTF-8)', 'Không cần định dạng màu sắc/công thức Excel — hệ thống chỉ đọc giá trị văn bản thuần.', ''],
  ['4', 'Mở AeroMech Lexicon → chọn "Nhập Excel" → chọn file vừa lưu', 'Tại ô "Trang tính", chọn đúng sheet "Nhập thẻ tại đây". Hệ thống sẽ tự ánh xạ đủ 9/9 cột.', ''],
  ['5', 'Kiểm tra bảng xem trước 10 dòng, chọn bộ thẻ đích & cách xử lý trùng lặp rồi bấm Nhập', 'Chọn "Bỏ qua trùng", "Cập nhật nội dung (giữ lịch ôn SRS)" hoặc "Thêm mới cả hai".', ''],
  ['', '', '', ''],
  ['GIẢI THÍCH CHI TIẾT 9 CỘT TRONG SHEET "Nhập thẻ tại đây"', '', '', ''],
  ['Tên cột (Tiêu đề dòng 1)', 'Bắt buộc?', 'Ý nghĩa & Cách điền', 'Ví dụ chuẩn'],
  ['Thuật ngữ', 'BẮT BUỘC', 'Thuật ngữ kỹ thuật, đại lượng vật lý, bộ phận hoặc từ viết tắt (mặt trước thẻ).', 'Mach number'],
  ['Phiên âm (IPA)', 'Tùy chọn', 'Phiên âm Anh/Mỹ, đặt trong cặp dấu /.../ cho dễ đọc.', '/mɑːk ˈnʌm.bər/'],
  ['Từ loại', 'Tùy chọn', 'Gợi ý: n., v., adj., adv., abbr., law, phenomenon, unit.', 'n.'],
  ['Nghĩa tiếng Việt', 'BẮT BUỘC', 'Nghĩa chuyên ngành tiếng Việt ngắn gọn, chính xác (mặt sau thẻ).', 'số Mach'],
  ['Định nghĩa tiếng Anh', 'Tùy chọn', 'Định nghĩa học thuật tiếng Anh. Hỗ trợ công thức KaTeX nội tuyến trong cặp $...$.', 'Ratio of flow velocity $v$ to the local speed of sound $a$.'],
  ['Cụm từ đi kèm', 'Tùy chọn', 'Các cụm từ kỹ thuật / thuật ngữ liên quan, ngăn cách bằng dấu chấm phẩy ; hoặc dấu |.', 'critical Mach number; Mach cone; Mach angle'],
  ['Đồng nghĩa', 'Tùy chọn', 'Thuật ngữ tương đương (ngăn cách bằng dấu ; nếu có nhiều).', 'speed ratio'],
  ['Trái nghĩa', 'Tùy chọn', 'Thuật ngữ đối lập để dễ đối chiếu (ví dụ: laminar vs turbulent).', ''],
  ['Học phần / Tags', 'Tùy chọn', 'Mã học phần hoặc thẻ phân loại, ngăn cách bằng dấu phẩy , hoặc dấu chấm phẩy ;.', 'ME3041, Aerodynamics, Compressible Flow'],
  ['', '', '', ''],
  ['QUY TẮC NHANH & GIỚI HẠN KỸ THUẬT', '', '', ''],
  ['Chủ đề', 'Quy ước / Giới hạn', 'Ghi chú', ''],
  ['Bắt buộc tối thiểu', 'Chỉ cần "Thuật ngữ" và "Nghĩa tiếng Việt"', 'Các cột tùy chọn để trống sẽ tự động được ẩn trên thẻ khi học.', ''],
  ['Cảnh báo công thức Excel', 'Trong "Định nghĩa tiếng Anh", bọc LaTeX bằng $...$ (KHÔNG bắt đầu ô bằng =, +, -, @)', 'Khi xuất file, hệ thống tự thêm dấu nháy \' chống formula injection.', ''],
  ['Giới hạn an toàn file', 'Tối đa 10 MB/file · 10.000 dòng/sheet · 100 cột/sheet', 'Mỗi ô tối đa 2.000 ký tự (vượt mức sẽ tự cắt ngắn kèm cảnh báo).', ''],
  ['Cỡ chữ & ký hiệu đặc biệt', 'Bảo toàn đầy đủ tiếng Việt UTF-8, IPA và ký hiệu Hy Lạp', 'Hỗ trợ trực tiếp ρ, μ, η, Δ, α, σ, τ, ω, ≤, ≥, ×.', ''],
  ['Xử lý thẻ trùng khi nhập lại', 'skip / update / keep', 'Chế độ "update" cập nhật nội dung mới nhưng GIỮ NGUYÊN lịch ôn tập SRS.', ''],
];

// Sheet 2: Clean ready-to-fill template with exact 9 CARD_FIELD_META headers + 3 clear examples
const templateRows = [
  [
    'Thuật ngữ',
    'Phiên âm (IPA)',
    'Từ loại',
    'Nghĩa tiếng Việt',
    'Định nghĩa tiếng Anh',
    'Cụm từ đi kèm',
    'Đồng nghĩa',
    'Trái nghĩa',
    'Học phần / Tags',
  ],
  [
    'Mach number',
    '/mɑːk ˈnʌm.bər/',
    'n.',
    'số Mach',
    'Dimensionless ratio of flow velocity $v$ past a boundary to the local speed of sound $a = \\sqrt{\\gamma R T}$.',
    'critical Mach number; Mach cone; Mach angle',
    'dimensionless speed ratio',
    '',
    'ME3041, Aerodynamics, Compressible Flow',
  ],
  [
    'torque',
    '/tɔːk/',
    'n.',
    'mô-men xoắn',
    'Rotational equivalent of linear force defined as $\\vec{\\tau} = \\vec{r} \\times \\vec{F}$ with shaft power $P = \\tau\\omega$.',
    'starting torque; torque wrench; peak torque',
    'moment of force; twisting moment',
    '',
    'ME2011, Mechanics, Statics',
  ],
  [
    'angle of attack',
    '/ˈæŋ.ɡəl əv əˈtæk/',
    'n.',
    'góc tấn',
    'Angle $\\alpha$ between the airfoil chord line and the oncoming freestream relative wind vector.',
    'critical angle of attack; zero-lift angle; effective angle of attack',
    'AoA',
    '',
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
  { s: { r: 23, c: 0 }, e: { r: 23, c: 3 } },
  // Span col C..D on quick steps & rules tables for comfortable reading
  { s: { r: 4, c: 2 }, e: { r: 4, c: 3 } },
  { s: { r: 5, c: 2 }, e: { r: 5, c: 3 } },
  { s: { r: 6, c: 2 }, e: { r: 6, c: 3 } },
  { s: { r: 7, c: 2 }, e: { r: 7, c: 3 } },
  { s: { r: 8, c: 2 }, e: { r: 8, c: 3 } },
  { s: { r: 9, c: 2 }, e: { r: 9, c: 3 } },
  { s: { r: 24, c: 2 }, e: { r: 24, c: 3 } },
  { s: { r: 25, c: 2 }, e: { r: 25, c: 3 } },
  { s: { r: 26, c: 2 }, e: { r: 26, c: 3 } },
  { s: { r: 27, c: 2 }, e: { r: 27, c: 3 } },
  { s: { r: 28, c: 2 }, e: { r: 28, c: 3 } },
  { s: { r: 29, c: 2 }, e: { r: 29, c: 3 } },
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
  { wch: 52 }, // Định nghĩa tiếng Anh
  { wch: 34 }, // Cụm từ đi kèm
  { wch: 22 }, // Đồng nghĩa
  { wch: 18 }, // Trái nghĩa
  { wch: 28 }, // Học phần / Tags
];
templateSheet['!autofilter'] = { ref: 'A1:I1' };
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
