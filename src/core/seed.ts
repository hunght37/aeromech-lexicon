import { createInitialSrsState } from './srs';
import type { AppState, Card, Deck } from './types';
import { DEFAULT_SETTINGS, SCHEMA_VERSION } from './types';

interface SeedCardEntry {
  term: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  collocations: string;
  synonyms: string;
  antonyms: string;
  tags: string[];
}

const AERODYNAMICS_ENTRIES: readonly SeedCardEntry[] = [
  {
    term: 'lift force',
    ipa: '/lɪft fɔːs/',
    pos: 'n.',
    meaningVi: 'lực nâng khí động',
    collocations: 'aerodynamic lift; lift coefficient; lift-to-drag ratio; wing loading',
    synonyms: 'upward aerodynamic force',
    antonyms: 'downforce; weight',
    tags: ['ME3041', 'Aerodynamics', 'UAV'],
  },
  {
    term: 'Reynolds number',
    ipa: '/ˈren.əldz ˌnʌm.bər/',
    pos: 'abbr.',
    meaningVi: 'số Reynolds (tỷ số lực quán tính và lực nhớt)',
    collocations: 'critical Reynolds number; low-Re airfoil; Reynolds-number similarity',
    synonyms: 'inertial-to-viscous ratio',
    antonyms: '',
    tags: ['ME3041', 'Aerodynamics', 'Fluid Mechanics'],
  },
  {
    term: 'Mach number',
    ipa: '/mɑːk ˌnʌm.bər/',
    pos: 'abbr.',
    meaningVi: 'số Mach (tỷ số vận tốc dòng chảy và tốc độ âm thanh)',
    collocations: 'critical Mach number; transonic regime; Mach cone; Mach wave',
    synonyms: 'velocity ratio',
    antonyms: '',
    tags: ['ME3041', 'Aerodynamics', 'Compressible Flow'],
  },
  {
    term: "Bernoulli's principle",
    ipa: '/bərˈnuː.liz ˌprɪn.sə.pəl/',
    pos: 'law',
    meaningVi: 'nguyên lý Bernoulli (bảo toàn năng lượng dòng chảy)',
    collocations: 'static pressure; dynamic pressure; stagnation pressure; streamline flow',
    synonyms: 'energy conservation along a streamline',
    antonyms: '',
    tags: ['ME3041', 'Fluid Mechanics', 'Aerodynamics'],
  },
  {
    term: 'angle of attack',
    ipa: '/ˌæŋ.ɡəl əv əˈtæk/',
    pos: 'n.',
    meaningVi: 'góc tới khí động (AoA)',
    collocations: 'critical angle of attack; zero-lift AoA; effective angle of attack; pitch attitude',
    synonyms: 'incidence angle (BrE aerodynamic usage)',
    antonyms: 'sideslip angle',
    tags: ['ME3041', 'Aerodynamics', 'UAV'],
  },
  {
    term: 'laminar flow',
    ipa: '/ˈlæm.ɪ.nər fləʊ/',
    pos: 'phenomenon',
    meaningVi: 'dòng chảy tầng (chuyển động theo lớp song song)',
    collocations: 'laminar boundary layer; laminar-to-turbulent transition; viscous sublayer',
    synonyms: 'streamline flow; viscous orderly flow',
    antonyms: 'turbulent flow',
    tags: ['ME3041', 'Aerodynamics', 'Boundary Layer'],
  },
  {
    term: 'aerodynamic stall',
    ipa: '/ˌeə.rəʊ.daɪˈnæm.ɪk stɔːl/',
    pos: 'phenomenon',
    meaningVi: 'hiện tượng thất tốc khí động',
    collocations: 'stall speed; deep stall; stall recovery; flow separation; leading-edge slat',
    synonyms: 'loss-of-lift separation',
    antonyms: 'attached flow',
    tags: ['ME3041', 'Flight Mechanics', 'UAV'],
  },
  {
    term: 'aspect ratio',
    ipa: '/ˈæs.pekt ˌreɪ.ʃi.əʊ/',
    pos: 'n.',
    meaningVi: 'tỷ số sải cánh (tỷ lệ mảnh của cánh)',
    collocations: 'induced drag; Oswald efficiency factor; wingtip vortex; planform area',
    synonyms: 'wing slenderness ratio',
    antonyms: 'stubby wing planform',
    tags: ['ME3041', 'Aerodynamics', 'Structures'],
  },
];

const THERMO_PROPULSION_ENTRIES: readonly SeedCardEntry[] = [
  {
    term: 'specific impulse',
    ipa: '/spəˈsɪf.ɪk ˈɪm.pʌls/',
    pos: 'unit',
    meaningVi: 'xung lượng riêng (hiệu suất nhiên liệu đẩy)',
    collocations: 'vacuum specific impulse; effective exhaust velocity; mass flow rate',
    synonyms: 'propellant efficiency metric',
    antonyms: '',
    tags: ['TE5830', 'Propulsion', 'Spacecraft'],
  },
  {
    term: 'rocket thrust equation',
    ipa: '/ˈrɒk.ɪt θrʌst ɪˈkweɪ.ʒən/',
    pos: 'law',
    meaningVi: 'phương trình lực đẩy tên lửa',
    collocations: 'momentum thrust; pressure thrust; nozzle expansion ratio; over-expanded nozzle',
    synonyms: 'axial reaction force equation',
    antonyms: 'aerodynamic drag force',
    tags: ['TE5830', 'Propulsion', 'Nozzles'],
  },
  {
    term: 'Tsiolkovsky rocket equation',
    ipa: '/ˌtsiː.əlˈkɒf.ski ˈrɒk.ɪt ɪˈkweɪ.ʒən/',
    pos: 'law',
    meaningVi: 'phương trình tên lửa Tsiolkovsky (tính Delta-v)',
    collocations: 'mass ratio; delta-v budget; propellant mass fraction; staging optimization',
    synonyms: 'ideal rocket equation',
    antonyms: '',
    tags: ['TE5830', 'Propulsion', 'Orbital Mechanics'],
  },
  {
    term: 'Carnot thermal efficiency',
    ipa: '/kɑːˈnəʊ ˈθɜː.məl ɪˈfɪʃ.ən.si/',
    pos: 'law',
    meaningVi: 'hiệu suất nhiệt Carnot (giới hạn lý tưởng)',
    collocations: 'thermal reservoir; reversible cycle; second law limit; heat rejection',
    synonyms: 'maximum theoretical efficiency',
    antonyms: 'irreversible loss',
    tags: ['TE5830', 'Thermodynamics', 'Power Cycles'],
  },
  {
    term: 'entropy',
    ipa: '/ˈen.trə.pi/',
    pos: 'n.',
    meaningVi: 'entropy (hàm trạng thái đo mức độ bất thuận nghịch)',
    collocations: 'entropy generation; isentropic process; specific entropy; T-s diagram',
    synonyms: 'thermal irreversibility metric',
    antonyms: 'isentropic reversibility',
    tags: ['TE5830', 'Thermodynamics', 'Gas Dynamics'],
  },
  {
    term: 'Brayton cycle',
    ipa: '/ˈbreɪ.tən ˌsaɪ.kəl/',
    pos: 'phenomenon',
    meaningVi: 'chu trình Brayton (tuabin khí / động cơ phản lực)',
    collocations: 'overall pressure ratio; turbine inlet temperature; compressor map; afterburner',
    synonyms: 'Joule cycle',
    antonyms: 'Rankine cycle (vapor-based contrast)',
    tags: ['TE5830', 'Thermodynamics', 'Propulsion'],
  },
  {
    term: 'torque',
    ipa: '/tɔːk/',
    pos: 'n.',
    meaningVi: 'mô-men xoắn (ngẫu lực quay)',
    collocations: 'shaft torque; torque curve; bending moment; torsional stiffness',
    synonyms: 'moment of force; twisting moment',
    antonyms: '',
    tags: ['TE5830', 'Mechanics', 'Drivetrain'],
  },
  {
    term: 'normal stress',
    ipa: '/ˈnɔː.məl stres/',
    pos: 'n.',
    meaningVi: 'ứng suất pháp tuyến (kéo / nén)',
    collocations: 'yield strength; ultimate tensile stress; Hooke’s law; factor of safety',
    synonyms: 'axial stress; direct stress',
    antonyms: 'shear stress',
    tags: ['TE5830', 'Structures', 'Solid Mechanics'],
  },
];

export function createSeedState(now: number = Date.now()): AppState {
  const aeroDeck: Deck = {
    id: 'deck-aerodynamics-flight',
    name: 'Khí động học & Cơ học bay',
    description: '',
    createdAt: now - 20_000,
    updatedAt: now - 20_000,
  };

  const thermoDeck: Deck = {
    id: 'deck-thermo-propulsion',
    name: 'Nhiệt động lực học & Lực đẩy',
    description: '',
    createdAt: now - 10_000,
    updatedAt: now - 10_000,
  };

  const cards: Card[] = [];
  let offset = 15_000;

  for (let i = 0; i < AERODYNAMICS_ENTRIES.length; i += 1) {
    const entry = AERODYNAMICS_ENTRIES[i]!;
    const ts = now - offset + i * 100;
    cards.push({
      id: `seed-aero-${String(i + 1).padStart(2, '0')}`,
      deckId: aeroDeck.id,
      cardType: 'basic',
      term: entry.term,
      ipa: entry.ipa,
      pos: entry.pos,
      meaningVi: entry.meaningVi,
      collocations: entry.collocations,
      synonyms: entry.synonyms,
      antonyms: entry.antonyms,
      tags: [...entry.tags],
      suspended: false,
      srs: createInitialSrsState(ts),
      createdAt: ts,
      updatedAt: ts,
    });
  }

  offset = 8_000;
  for (let i = 0; i < THERMO_PROPULSION_ENTRIES.length; i += 1) {
    const entry = THERMO_PROPULSION_ENTRIES[i]!;
    const ts = now - offset + i * 100;
    cards.push({
      id: `seed-thermo-${String(i + 1).padStart(2, '0')}`,
      deckId: thermoDeck.id,
      cardType: 'basic',
      term: entry.term,
      ipa: entry.ipa,
      pos: entry.pos,
      meaningVi: entry.meaningVi,
      collocations: entry.collocations,
      synonyms: entry.synonyms,
      antonyms: entry.antonyms,
      tags: [...entry.tags],
      suspended: false,
      srs: createInitialSrsState(ts),
      createdAt: ts,
      updatedAt: ts,
    });
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    decks: [aeroDeck, thermoDeck],
    cards,
    reviewLogs: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}
