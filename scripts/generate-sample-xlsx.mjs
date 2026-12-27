import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outDir = path.resolve(__dirname, '..', 'public');
const outFile = path.join(outDir, 'mau-tu-vung-co-khi-hang-khong.xlsx');

// Sheet 1: Vietnamese headers (15 authentic Mechanical & Aerodynamics entries, 8 columns)
const sheet1Rows = [
  [
    'Thuật ngữ',
    'Phiên âm (IPA)',
    'Từ loại',
    'Nghĩa tiếng Việt',
    'Cụm từ đi kèm',
    'Đồng nghĩa',
    'Trái nghĩa',
    'Học phần / Tags',
  ],
  [
    'lift force',
    '/lɪft fɔːs/',
    'n.',
    'lực nâng khí động',
    'lift coefficient; wing loading; aerodynamic lift',
    'upward aerodynamic force',
    'downforce',
    'ME3041; Aerodynamics; UAV',
  ],
  [
    'aerodynamic drag',
    '/ˌeə.rəʊ.daɪˈnæm.ɪk dræɡ/',
    'n.',
    'lực cản khí động',
    'induced drag; parasitic drag; skin-friction drag; drag polar',
    'air resistance',
    'thrust',
    'ME3041; Aerodynamics',
  ],
  [
    'Reynolds number',
    '/ˈren.əldz ˌnʌm.bər/',
    'abbr.',
    'số Reynolds (tỷ số quán tính / nhớt)',
    'critical Reynolds number; low-Re airfoil',
    'inertial-to-viscous ratio',
    '',
    'ME3041; Fluid Mechanics',
  ],
  [
    'Mach number',
    '/mɑːk ˌnʌm.bər/',
    'abbr.',
    'số Mach',
    'critical Mach number; transonic flow; Mach cone',
    'velocity ratio',
    '',
    'ME3041; Compressible Flow',
  ],
  [
    "Bernoulli's principle",
    '/bərˈnuː.liz ˌprɪn.sə.pəl/',
    'law',
    'nguyên lý Bernoulli',
    'static pressure; dynamic pressure; stagnation pressure',
    'streamline energy equation',
    '',
    'ME3041; Fluid Mechanics',
  ],
  [
    'angle of attack',
    '/ˌæŋ.ɡəl əv əˈtæk/',
    'n.',
    'góc tới khí động (AoA)',
    'critical angle of attack; zero-lift AoA',
    'incidence angle',
    'sideslip angle',
    'ME3041; Flight Mechanics',
  ],
  [
    'laminar flow',
    '/ˈlæm.ɪ.nər fləʊ/',
    'phenomenon',
    'dòng chảy tầng',
    'laminar boundary layer; transition point',
    'streamline flow',
    'turbulent flow',
    'ME3041; Boundary Layer',
  ],
  [
    'turbulent flow',
    '/ˈtɜː.bjʊ.lənt fləʊ/',
    'phenomenon',
    'dòng chảy rối',
    'Reynolds stress; turbulent mixing; eddy viscosity',
    'eddy-rich flow',
    'laminar flow',
    'ME3041; Boundary Layer',
  ],
  [
    'aerodynamic stall',
    '/ˌeə.rəʊ.daɪˈnæm.ɪk stɔːl/',
    'phenomenon',
    'hiện tượng thất tốc khí động',
    'stall speed; deep stall; flow separation',
    'lift breakdown',
    'attached flow',
    'ME3041; Flight Mechanics',
  ],
  [
    'aspect ratio',
    '/ˈæs.pekt ˌreɪ.ʃi.əʊ/',
    'n.',
    'tỷ số sải cánh',
    'induced drag factor; wingtip vortex',
    'wing slenderness ratio',
    '',
    'ME3041; Aerodynamics',
  ],
  [
    'drag polar',
    '/dræɡ ˈpəʊ.lər/',
    'n.',
    'đường cực lực cản',
    'zero-lift drag; Oswald efficiency factor',
    'lift-drag polar curve',
    '',
    'ME3041; Performance',
  ],
  [
    'dynamic pressure',
    '/daɪˈnæm.ɪk ˈpreʃ.ər/',
    'n.',
    'áp suất động',
    'Max-Q; stagnation pressure; Pitot tube',
    'velocity pressure',
    'static pressure',
    'ME3041; Flight Mechanics',
  ],
  [
    'kinematic viscosity',
    '/ˌkɪn.ɪˈmæt.ɪk vɪˈskɒs.ə.ti/',
    'n.',
    'độ nhớt động học',
    'dynamic viscosity; viscous diffusion',
    'momentum diffusivity',
    '',
    'ME3041; Fluid Mechanics',
  ],
  [
    'continuity equation',
    '/ˌkɒn.tɪˈnjuː.ə.ti ɪˈkweɪ.ʒən/',
    'law',
    'phương trình liên tục (bảo toàn khối lượng)',
    'mass flow rate; incompressible continuity; streamtube',
    'mass conservation equation',
    '',
    'ME3041; Fluid Mechanics',
  ],
  [
    'torque',
    '/tɔːk/',
    'n.',
    'mô-men xoắn',
    'shaft torque; torsional stiffness; bending moment',
    'twisting moment; moment of force',
    '',
    'ME3041; Mechanics',
  ],
];

// Sheet 2: English headers (10 authentic Propulsion & Structures entries, 8 columns)
const sheet2Rows = [
  [
    'Term',
    'IPA',
    'POS',
    'Meaning',
    'Related Terms',
    'Synonyms',
    'Antonyms',
    'Course',
  ],
  [
    'specific impulse',
    '/spəˈsɪf.ɪk ˈɪm.pʌls/',
    'unit',
    'xung lượng riêng',
    'effective exhaust velocity; mass flow rate',
    'propellant efficiency',
    '',
    'TE5830; Propulsion',
  ],
  [
    'rocket thrust equation',
    '/ˈrɒk.ɪt θrʌst ɪˈkweɪ.ʒən/',
    'law',
    'phương trình lực đẩy tên lửa',
    'momentum thrust; pressure thrust; nozzle expansion',
    'ideal thrust formula',
    'drag force',
    'TE5830; Propulsion',
  ],
  [
    'Tsiolkovsky rocket equation',
    '/ˌtsiː.əlˈkɒf.ski ˈrɒk.ɪt ɪˈkweɪ.ʒən/',
    'law',
    'phương trình tên lửa Tsiolkovsky',
    'mass ratio; delta-v; staging',
    'ideal rocket equation',
    '',
    'TE5830; Orbital Mechanics',
  ],
  [
    'Carnot thermal efficiency',
    '/kɑːˈnəʊ ˈθɜː.məl ɪˈfɪʃ.ən.si/',
    'law',
    'hiệu suất nhiệt Carnot',
    'thermal reservoir; reversible cycle',
    'maximum efficiency limit',
    '',
    'TE5830; Thermodynamics',
  ],
  [
    'Brayton cycle',
    '/ˈbreɪ.tən ˌsaɪ.kəl/',
    'phenomenon',
    'chu trình Brayton',
    'pressure ratio; turbine inlet temperature',
    'Joule cycle',
    'Rankine cycle',
    'TE5830; Propulsion',
  ],
  [
    'entropy',
    '/ˈen.trə.pi/',
    'n.',
    'entropy',
    'isentropic process; T-s diagram; second law',
    'irreversibility index',
    'isentropic reversibility',
    'TE5830; Thermodynamics',
  ],
  [
    'normal stress',
    '/ˈnɔː.məl stres/',
    'n.',
    'ứng suất pháp tuyến',
    'Hooke’s law; Young’s modulus; yield strength',
    'axial stress',
    'shear stress',
    'TE5830; Structures',
  ],
  [
    "Poisson's ratio",
    '/ˈpwɑː.sɒnz ˌreɪ.ʃi.əʊ/',
    'n.',
    'hệ số Poisson',
    'shear modulus; bulk modulus; elastic isotropy',
    'lateral contraction ratio',
    '',
    'TE5830; Structures',
  ],
  [
    'Euler buckling load',
    '/ˈɔɪ.lər ˈbʌk.lɪŋ ləʊd/',
    'law',
    'tải trọng tới hạn uốn dọc Euler',
    'slenderness ratio; moment of inertia; effective length',
    'critical buckling force',
    '',
    'TE5830; Structures',
  ],
  [
    'thermal conductivity',
    '/ˈθɜː.məl ˌkɒn.dʌkˈtɪv.ə.ti/',
    'n.',
    'hệ số dẫn nhiệt',
    "Fourier's law; heat flux; thermal barrier coating",
    'heat conduction coefficient',
    'thermal resistance',
    'TE5830; Heat Transfer',
  ],
];

mkdirSync(outDir, { recursive: true });
const wb = XLSX.utils.book_new();

const ws1 = XLSX.utils.aoa_to_sheet(sheet1Rows);
ws1['!cols'] = [
  { wch: 24 },
  { wch: 24 },
  { wch: 12 },
  { wch: 30 },
  { wch: 32 },
  { wch: 24 },
  { wch: 20 },
  { wch: 24 },
];

const ws2 = XLSX.utils.aoa_to_sheet(sheet2Rows);
ws2['!cols'] = [
  { wch: 26 },
  { wch: 24 },
  { wch: 12 },
  { wch: 26 },
  { wch: 30 },
  { wch: 24 },
  { wch: 20 },
  { wch: 24 },
];

XLSX.utils.book_append_sheet(wb, ws1, 'Cơ khí & Khí động học');
XLSX.utils.book_append_sheet(wb, ws2, 'Propulsion & Structures');

const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
writeFileSync(outFile, buf);

console.log(
  `Generated ${outFile} (${sheet1Rows.length - 1} + ${sheet2Rows.length - 1} = ${sheet1Rows.length + sheet2Rows.length - 2} entries)`,
);
