import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as XLSX from 'xlsx';
import { afterEach, describe, expect, it } from 'vitest';
import { parseClozeSegments } from '@/core/cloze';
import {
  autoMapColumns,
  buildImportPreview,
  exportDeckToXlsxBytes,
  extractSheetTable,
  parseSpreadsheetBytes,
  planImportCommit,
  sanitizeSpreadsheetCell,
} from '@/core/excel';
import {
  MAX_MATH_EXPR_LENGTH,
  isRenderableFormula,
  normalizeFormulaInput,
  tokenizeMathText,
} from '@/core/math';
import {
  MAX_INTERVAL_DAYS,
  addLocalDaysStartMs,
  applyReview,
  buildStudyQueue,
  createInitialSrsState,
  formatIntervalVi,
  isLeech,
  scheduleCard,
} from '@/core/srs';
import {
  buildHeatmapSeries,
  computeDailyProgress,
  computeDeckStats,
  computeStreak,
  getLocalDateKey,
} from '@/core/stats';
import type { AppState, Card, ReviewLog, SrsState, StudySettings } from '@/core/types';
import { DEFAULT_SETTINGS, MAX_CELL_LENGTH, MAX_FILE_SIZE_BYTES, SCHEMA_VERSION } from '@/core/types';
import { createLexiconRepository } from '@/server/repository';

const tempDirs: string[] = [];

function createTempDbPath(name: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'aeromech-edge-'));
  tempDirs.push(dir);
  return path.join(dir, name);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch (err) {
        // Windows keeps the file locked when REP-E05 exposes createLexiconRepository throwing
        // before returning a close() handle; rethrow anything unexpected.
        const code = (err as { code?: string }).code;
        if (code !== 'EBUSY') throw err;
      }
    }
  }
});

function makeCard(overrides: Partial<Card> & { id: string }): Card {
  const now = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();
  return {
    deckId: 'deck-a',
    cardType: 'basic',
    term: `term-${overrides.id}`,
    ipa: '',
    pos: 'n.',
    meaningVi: 'nghĩa kỹ thuật',
    definitionEn: '',
    formula: '',
    example: '',
    collocations: '',
    synonyms: '',
    antonyms: '',
    notes: '',
    tags: [],
    suspended: false,
    srs: createInitialSrsState(now),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeLog(dayKey: string, prevState: ReviewLog['prevState'], idx: number): ReviewLog {
  return {
    id: `log-${idx}`,
    cardId: `card-${idx}`,
    deckId: 'deck-a',
    rating: 3,
    reviewedAt: Date.now(),
    dayKey,
    prevState,
    prevSnapshot: {
      state: prevState,
      easeFactor: 2.5,
      intervalDays: prevState === 'review' ? 4 : 0,
      reps: 1,
      lapses: 0,
      stepIndex: 0,
      dueAt: 0,
      lastReviewedAt: null,
      updatedAt: 0,
    },
    newState: 'review',
    newIntervalDays: 4,
  };
}

function makeXlsxBytes(
  sheets: Array<{ name: string; rows: unknown[][] }>,
  bookType: 'xlsx' | 'xls' = 'xlsx',
): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  }
  const out = XLSX.write(wb, { type: 'array', bookType }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

describe('edge cases: cloze.ts', () => {
  it('CLZ-E01: auto-masks engineering regex metacharacters and punctuation boundaries', () => {
    const cases: Array<{ example: string; term: string }> = [
      { example: 'Maximize (L/D) during cruise flight.', term: '(L/D)' },
      { example: 'Airfoil C_L peaks before stall.', term: 'C_L' },
      { example: 'Flow becomes turbulent when Re > 4000 inside smooth pipes.', term: 'Re > 4000' },
      { example: 'Flight software written in C++ runs deterministically.', term: 'C++' },
      { example: 'Lift, a.k.a. normal force, supports weight.', term: 'a.k.a.' },
      { example: 'Give [sb] the calibration log.', term: '[sb]' },
    ];
    for (const c of cases) {
      const res = parseClozeSegments(c.example, c.term);
      expect(res.mode, `expected auto mode for ${c.term}`).toBe('auto');
      expect(res.blankCount).toBe(1);
      expect(res.segments.some((s) => s.isBlank && s.text === c.term)).toBe(true);
    }

    // Must not match inside a larger identifier
    const subToken = parseClozeSegments('The coeff_C_L value changed.', 'C_L');
    expect(subToken.mode).toBe('none');
  });

  it('CLZ-E02: handles Greek symbols (η, ρ, μ) with Unicode word boundaries', () => {
    const res = parseClozeSegments('Efficiency η rises when viscosity μ drops and ρ stays constant.', 'η');
    expect(res.mode).toBe('auto');
    expect(res.blankCount).toBe(1);
    expect(res.segments.some((s) => s.isBlank && s.text === 'η')).toBe(true);

    const rho = parseClozeSegments('Use ρ for air density; not αβρ.', 'ρ');
    expect(rho.mode).toBe('auto');
    expect(rho.blankCount).toBe(1);

    const mu = parseClozeSegments('Dynamic viscosity μ has units Pa·s.', 'μ');
    expect(mu.mode).toBe('auto');
    expect(mu.blankCount).toBe(1);
  });

  it('CLZ-E03: matches Vietnamese NFC vs NFD symmetrically and rejects mismatched diacritics', () => {
    const exampleNfd = 'Tàu lượn duy trì lực nâng ổn định.'.normalize('NFD');
    const termNfc = 'lực nâng'.normalize('NFC');
    const res1 = parseClozeSegments(exampleNfd, termNfc);
    expect(res1.mode).toBe('auto');
    expect(res1.blankCount).toBe(1);

    const exampleNfc = 'Dòng chảy tầng giảm ma sát.'.normalize('NFC');
    const termNfd = 'dòng chảy tầng'.normalize('NFD');
    const res2 = parseClozeSegments(exampleNfc, termNfd);
    expect(res2.mode).toBe('auto');
    expect(res2.blankCount).toBe(1);

    const mismatch = parseClozeSegments('Lục lọi hồ sơ cũ.', 'lực');
    expect(mismatch.mode).toBe('none');
  });

  it('CLZ-E04: enforces exact 120-char boundary for auto-matching and handles missing examples', () => {
    const len120 = 'a'.repeat(120);
    const ok = parseClozeSegments(`Start ${len120} end.`, len120);
    expect(ok.mode).toBe('auto');
    expect(ok.blankCount).toBe(1);

    const len121 = 'a'.repeat(121);
    const skipped = parseClozeSegments(`Start ${len121} end.`, len121);
    expect(skipped.mode).toBe('none');

    expect(parseClozeSegments('', 'lift force')).toEqual({
      segments: [],
      mode: 'none',
      blankCount: 0,
    });
    expect(parseClozeSegments('   ', 'lift force')).toEqual({
      segments: [],
      mode: 'none',
      blankCount: 0,
    });
  });

  it('CLZ-E05: handles explicit {{cloze}} with punctuation, multiple blanks, and empty braces', () => {
    const simpleMath = parseClozeSegments('Use {{α = θ - γ}} for AoA.', 'AoA');
    expect(simpleMath.mode).toBe('explicit');
    expect(simpleMath.segments[1]).toEqual({ text: 'α = θ - γ', isBlank: true });

    const multi = parseClozeSegments('{{Laminar}} vs {{turbulent}} flow.', 'flow');
    expect(multi.mode).toBe('explicit');
    expect(multi.blankCount).toBe(2);

    const emptyFallback = parseClozeSegments('The {{   }} wing creates lift.', 'wing');
    expect(emptyFallback.mode).toBe('auto');
    expect(emptyFallback.blankCount).toBe(1);
  });

  it('CLZ-E06 [BUG T-02]: supports explicit {{cloze}} containing LaTeX single braces like \\frac{1}{2}', () => {
    const res = parseClozeSegments(
      'Lift equation is {{$L = \\frac{1}{2}\\rho v^2 S C_L$}} at cruise.',
      'lift',
    );
    expect(res.mode).toBe('explicit');
    expect(res.blankCount).toBe(1);
    expect(res.segments[1]).toEqual({
      text: '$L = \\frac{1}{2}\\rho v^2 S C_L$',
      isBlank: true,
    });
  });
});

describe('edge cases: math.ts', () => {
  it('MTH-E01: handles adjacent inline math $a$$b$ and display math', () => {
    expect(tokenizeMathText('$a$$b$')).toEqual([
      { type: 'inline-math', content: 'a' },
      { type: 'inline-math', content: 'b' },
    ]);
    expect(tokenizeMathText('$$a$$$$b$$')).toEqual([
      { type: 'display-math', content: 'a' },
      { type: 'display-math', content: 'b' },
    ]);
  });

  it('MTH-E02: handles escaped \\$ and preserves Vietnamese text and Greek letters', () => {
    expect(tokenizeMathText('Giá \\$120 với hiệu suất $\\eta = 0.85$ rất tốt.')).toEqual([
      { type: 'text', content: 'Giá $120 với hiệu suất ' },
      { type: 'inline-math', content: '\\eta = 0.85' },
      { type: 'text', content: ' rất tốt.' },
    ]);
  });

  it('MTH-E03 [BUG T-03]: handles escaped backslash \\\\ before inline math $x$', () => {
    // In LaTeX/prose, "\\\\" escapes the backslash itself, so "$x$" immediately after must still open inline math.
    const tokens = tokenizeMathText('\\\\$x$');
    expect(tokens).toHaveLength(2);
    expect(tokens[0]?.type).toBe('text');
    expect(tokens[1]).toEqual({ type: 'inline-math', content: 'x' });
  });

  it('MTH-E04: supports multi-line display $$...$$ and rejects unclosed delimiters', () => {
    const multi = tokenizeMathText('Eq:\n$$\nF = m a\n\\quad p = m v\n$$\nDone.');
    expect(multi).toEqual([
      { type: 'text', content: 'Eq:\n' },
      { type: 'display-math', content: 'F = m a\n\\quad p = m v' },
      { type: 'text', content: '\nDone.' },
    ]);

    expect(tokenizeMathText('Unclosed $x + y')).toEqual([
      { type: 'text', content: 'Unclosed $x + y' },
    ]);
    expect(tokenizeMathText('Mixed $$a + b$')).toEqual([
      { type: 'text', content: 'Mixed $$a + b$' },
    ]);
    expect(tokenizeMathText('Trailing $')).toEqual([{ type: 'text', content: 'Trailing $' }]);
    expect(tokenizeMathText('Trailing $$')).toEqual([{ type: 'text', content: 'Trailing $$' }]);
  });

  it('MTH-E05: keeps currency prose untouched alongside real inline math', () => {
    expect(tokenizeMathText('Cost is $100 and $200, while drag is $D = \\frac{1}{2}\\rho v^2 S C_D$.')).toEqual([
      { type: 'text', content: 'Cost is $100 and $200, while drag is ' },
      { type: 'inline-math', content: 'D = \\frac{1}{2}\\rho v^2 S C_D' },
      { type: 'text', content: '.' },
    ]);
    expect(tokenizeMathText('Price range $5.50 to $9.99')).toEqual([
      { type: 'text', content: 'Price range $5.50 to $9.99' },
    ]);
  });

  it('MTH-E06: keeps > 500 char LaTeX unrendered and leaves dangerous LaTeX commands inert', () => {
    const longLatex = 'a'.repeat(MAX_MATH_EXPR_LENGTH + 5);
    expect(isRenderableFormula(longLatex)).toBe(false);
    expect(tokenizeMathText(`$${longLatex}$`)).toEqual([
      { type: 'text', content: `$${longLatex}$` },
    ]);
    expect(normalizeFormulaInput('$$\\alpha + \\beta$$')).toBe('\\alpha + \\beta');
    expect(normalizeFormulaInput('$\\$5$')).toBe('\\$5');

    const dangerous = tokenizeMathText('$\\href{javascript:alert(1)}{x}$ $\\url{javascript:alert(1)}$');
    expect(dangerous).toEqual([
      { type: 'inline-math', content: '\\href{javascript:alert(1)}{x}' },
      { type: 'text', content: ' ' },
      { type: 'inline-math', content: '\\url{javascript:alert(1)}' },
    ]);
  });
});

describe('edge cases: srs.ts', () => {
  it('SRS-E01: enforces all learning & relearning step transitions including final-step Hard', () => {
    const t0 = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();
    const sNew = createInitialSrsState(t0);

    // new -> Again (1m)
    const afterAgain = scheduleCard(sNew, 1, t0);
    expect(afterAgain.state).toBe('learning');
    expect(afterAgain.stepIndex).toBe(0);
    expect(afterAgain.dueAt).toBe(t0 + 60_000);
    expect(afterAgain.lapses).toBe(0);

    // new -> Hard (6m)
    const afterHard = scheduleCard(sNew, 2, t0);
    expect(afterHard.state).toBe('learning');
    expect(afterHard.dueAt).toBe(t0 + 6 * 60_000);

    // new -> Good (step 1, 10m) -> Hard (final step, 15m, stays at step 1) -> Good (1d)
    const step1 = scheduleCard(sNew, 3, t0);
    const step1Hard = scheduleCard(step1, 2, step1.dueAt);
    expect(step1Hard.state).toBe('learning');
    expect(step1Hard.stepIndex).toBe(1);
    expect(step1Hard.dueAt).toBe(step1.dueAt + 15 * 60_000);

    const graduated = scheduleCard(step1Hard, 3, step1Hard.dueAt);
    expect(graduated.state).toBe('review');
    expect(graduated.intervalDays).toBe(1);

    // review -> Again (relearning, 10m, lapse + 1) -> Hard (15m) -> Again (10m) -> Easy
    const rel = scheduleCard(graduated, 1, graduated.dueAt);
    expect(rel.state).toBe('relearning');
    expect(rel.lapses).toBe(1);
    expect(rel.reps).toBe(0);
    expect(rel.dueAt).toBe(graduated.dueAt + 10 * 60_000);

    const relHard = scheduleCard(rel, 2, rel.dueAt);
    expect(relHard.state).toBe('relearning');
    expect(relHard.dueAt).toBe(rel.dueAt + 15 * 60_000);

    const relAgain = scheduleCard(relHard, 1, relHard.dueAt);
    expect(relAgain.state).toBe('relearning');
    expect(relAgain.lapses).toBe(1); // lapses only increments when coming from review

    const relEasy = scheduleCard(relAgain, 4, relAgain.dueAt);
    expect(relEasy.state).toBe('review');
    expect(relEasy.intervalDays).toBeGreaterThanOrEqual(2);
    expect(relEasy.easeFactor).toBe(2.45);
  });

  it('SRS-E02: keeps ease floor at 1.30 after 15 lapses and checks leech threshold 7 vs 8', () => {
    const t0 = new Date(2026, 5, 10, 9, 0, 0, 0).getTime();
    let srs: SrsState = {
      ...createInitialSrsState(t0),
      state: 'review',
      intervalDays: 30,
      easeFactor: 2.5,
      reps: 10,
      lapses: 0,
    };

    for (let i = 1; i <= 15; i += 1) {
      const relearn = scheduleCard(srs, 1, t0 + i * 600_000);
      expect(relearn.easeFactor).toBeGreaterThanOrEqual(1.3);
      expect(Number.isFinite(relearn.easeFactor)).toBe(true);
      expect(relearn.lapses).toBe(i);
      if (i === 7) expect(isLeech(relearn)).toBe(false);
      if (i === 8) expect(isLeech(relearn)).toBe(true);
      srs = scheduleCard(relearn, 3, t0 + i * 600_000 + 600_000);
    }

    expect(srs.easeFactor).toBe(1.3);
    expect(srs.lapses).toBe(15);
    expect(isLeech(srs)).toBe(true);
  });

  it('SRS-E03: caps intervalDays at 3650 across Hard, Good, and Easy', () => {
    const t0 = new Date(2026, 5, 10, 12, 0, 0, 0).getTime();
    const maxed: SrsState = {
      ...createInitialSrsState(t0),
      state: 'review',
      intervalDays: MAX_INTERVAL_DAYS,
      easeFactor: 3.0,
      reps: 20,
    };
    expect(scheduleCard(maxed, 2, t0).intervalDays).toBe(MAX_INTERVAL_DAYS);
    expect(scheduleCard(maxed, 3, t0).intervalDays).toBe(MAX_INTERVAL_DAYS);
    expect(scheduleCard(maxed, 4, t0).intervalDays).toBe(MAX_INTERVAL_DAYS);
  });

  it('SRS-E04: rolls over midnight cleanly across 23:55, leap day, and year boundary', () => {
    const dec31 = new Date(2026, 11, 31, 23, 55, 0, 0).getTime();
    const nextYear = new Date(addLocalDaysStartMs(dec31, 1));
    expect([nextYear.getFullYear(), nextYear.getMonth(), nextYear.getDate(), nextYear.getHours(), nextYear.getMinutes()]).toEqual([
      2027, 0, 1, 0, 0,
    ]);

    const feb28Leap = new Date(2024, 1, 28, 23, 55, 0, 0).getTime();
    const feb29 = new Date(addLocalDaysStartMs(feb28Leap, 1));
    expect([feb29.getFullYear(), feb29.getMonth(), feb29.getDate(), feb29.getHours()]).toEqual([
      2024, 1, 29, 0,
    ]);

    // Defensive DST-safe calendar jump (local wall-clock stays 00:00)
    const dstJump = new Date(addLocalDaysStartMs(new Date(2026, 2, 7, 23, 55, 0, 0).getTime(), 2));
    expect([dstJump.getFullYear(), dstJump.getMonth(), dstJump.getDate(), dstJump.getHours(), dstJump.getMinutes()]).toEqual([
      2026, 2, 9, 0, 0,
    ]);
  });

  it('SRS-E05: enforces global daily limits across 2 decks and excludes future learning unless requested', () => {
    const now = new Date(2026, 5, 10, 15, 0, 0, 0).getTime();
    const settings: StudySettings = { ...DEFAULT_SETTINGS, dailyNewLimit: 2, dailyReviewLimit: 2 };

    const aNew1 = makeCard({ id: 'a1', deckId: 'deck-a', createdAt: now - 4_000 });
    const aNew2 = makeCard({ id: 'a2', deckId: 'deck-a', createdAt: now - 3_000 });
    const bNew1 = makeCard({ id: 'b1', deckId: 'deck-b', createdAt: now - 2_000 });
    const bNew2 = makeCard({ id: 'b2', deckId: 'deck-b', createdAt: now - 1_000 });
    const bPending = makeCard({
      id: 'b-pending',
      deckId: 'deck-b',
      srs: { ...createInitialSrsState(now), state: 'learning', dueAt: now + 5 * 60_000 },
    });
    const bSuspended = makeCard({
      id: 'b-susp',
      deckId: 'deck-b',
      suspended: true,
      srs: { ...createInitialSrsState(now), state: 'review', intervalDays: 2, dueAt: now - 5_000 },
    });

    const { log } = applyReview(aNew1, 3, now, 'log-a1');
    const qDeckB = buildStudyQueue([aNew2, bNew1, bNew2, bPending, bSuspended], [log], settings, now, 'deck-b');
    expect(qDeckB.queue.map((c) => c.id)).toEqual(['b1']);
    expect(qDeckB.daily.remainingNew).toBe(1);
    expect(qDeckB.pendingLearningCards).toBe(1);
    expect(qDeckB.nextLearningDueAt).toBe(bPending.srs.dueAt);

    const qDeckBWithFuture = buildStudyQueue(
      [aNew2, bNew1, bNew2, bPending, bSuspended],
      [log],
      settings,
      now,
      'deck-b',
      { includeFutureLearning: true },
    );
    expect(qDeckBWithFuture.queue.map((c) => c.id)).toEqual(['b-pending', 'b1']);
    expect(qDeckBWithFuture.pendingLearningCards).toBe(0);
    expect(qDeckBWithFuture.nextLearningDueAt).toBeNull();
  });

  it('SRS-E06: sanitizes corrupted non-finite SRS inputs and handles overdue learning interval formatting', () => {
    const now = new Date(2026, 5, 10, 12, 0, 0, 0).getTime();
    const corrupt: SrsState = {
      state: 'review',
      easeFactor: Number.NaN,
      intervalDays: Number.POSITIVE_INFINITY,
      reps: -5,
      lapses: -2,
      stepIndex: -1,
      dueAt: now,
      lastReviewedAt: null,
    };
    const next = scheduleCard(corrupt, 3, now);
    expect(Number.isFinite(next.easeFactor)).toBe(true);
    expect(next.easeFactor).toBeGreaterThanOrEqual(1.3);
    expect(Number.isInteger(next.intervalDays)).toBe(true);
    expect(next.reps).toBe(1);
    expect(next.lapses).toBe(0);

    expect(
      formatIntervalVi({ ...createInitialSrsState(now), state: 'learning', dueAt: now - 30_000 }, now),
    ).toBe('< 1 phút');
    expect(
      formatIntervalVi({ ...createInitialSrsState(now), state: 'learning', dueAt: now + 3 * 3_600_000 }, now),
    ).toBe('3 giờ');
  });
});

describe('edge cases: excel.ts', () => {
  it('XLS-E01: picks first non-empty sheet, preserves numeric/boolean/date cells, and parses .xls', () => {
    const bytes = makeXlsxBytes([
      { name: 'Empty', rows: [['', ''], ['   ', '']] },
      {
        name: 'Data',
        rows: [
          ['Term', 'Meaning', 'Notes'],
          ['Mach 2', 'vận tốc Mach 2', 2.5],
          ['Isentropic', 'đẳng entropy', true],
          ['Test Date', 'ngày thử nghiệm', new Date(2026, 0, 15)],
        ],
      },
    ]);
    const parsed = parseSpreadsheetBytes(bytes, 'multi.xlsx');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.defaultSheet).toBe('Data');
    const dataRows = parsed.value.sheets.get('Data') ?? [];
    expect(dataRows[1]?.[2]).toBe('2.5');
    expect(dataRows[2]?.[2]?.toUpperCase()).toBe('TRUE');
    expect(dataRows[3]?.[2]?.length).toBeGreaterThan(0);

    const xlsBytes = makeXlsxBytes(
      [
        {
          name: 'Legacy',
          rows: [
            ['Term', 'Meaning'],
            ['thrust', 'lực đẩy'],
          ],
        },
      ],
      'xls',
    );
    const parsedXls = parseSpreadsheetBytes(xlsBytes, 'legacy.xls');
    expect(parsedXls.ok).toBe(true);
  });

  it('XLS-E02: rejects empty, unsupported, whitespace CSV, empty-only workbook, and corrupt bytes', () => {
    expect(parseSpreadsheetBytes(new Uint8Array(0), 'empty.xlsx').ok).toBe(false);
    expect(parseSpreadsheetBytes(new TextEncoder().encode('a,b'), 'notes.txt').ok).toBe(false);
    expect(parseSpreadsheetBytes(new TextEncoder().encode('a,b'), 'macro.xlsm').ok).toBe(false);
    expect(parseSpreadsheetBytes(new TextEncoder().encode('\uFEFF   \n  '), 'blank.csv').ok).toBe(false);
    expect(parseSpreadsheetBytes(new Uint8Array([0x50, 0x4b, 0x00, 0x01, 0xff]), 'corrupt.xlsx').ok).toBe(false);
    expect(parseSpreadsheetBytes(new Uint8Array(MAX_FILE_SIZE_BYTES + 1), 'huge.xlsx').ok).toBe(false);

    const onlyEmpty = makeXlsxBytes([{ name: 'Blank', rows: [['', '']] }]);
    expect(parseSpreadsheetBytes(onlyEmpty, 'blank.xlsx').ok).toBe(false);
  });

  it('XLS-E03: neutralizes formula injection across =, +, -, @, \\t, \\r and leading whitespace', () => {
    const payloads = [
      '=1+1',
      '+cmd|" /C calc"!A0',
      '-2+3',
      '@SUM(A1:A2)',
      '\t=1+1',
      '\r=1+1',
      '  =1+1',
      '  +1+1',
      '  -2+3',
      '  @SUM(A1)',
    ];
    for (const p of payloads) {
      expect(sanitizeSpreadsheetCell(p)).toBe(`'${p}`);
    }
    expect(sanitizeSpreadsheetCell('lift force')).toBe('lift force');
    expect(sanitizeSpreadsheetCell('$L = \\frac{1}{2}\\rho v^2 S C_L$')).toBe(
      '$L = \\frac{1}{2}\\rho v^2 S C_L$',
    );

    const now = Date.now();
    const card = makeCard({
      id: 'inj',
      term: '\t=CMD|"/C calc"!A0',
      notes: '\r+1+1',
      tags: ['=HYPERLINK("http://evil.example")'],
      createdAt: now,
      updatedAt: now,
    });
    const exported = exportDeckToXlsxBytes('Injection', [card]);
    const wb = XLSX.read(exported, { type: 'array', cellFormula: false, raw: false });
    const ws = wb.Sheets[wb.SheetNames[0]!]!;
    const rows = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: '', raw: false });
    expect(rows[1]?.[0]).toBe("'\t=CMD|\"/C calc\"!A0");
    expect(rows[1]?.[10]).toBe("'\r+1+1");
    expect(rows[1]?.[11]).toBe("'=HYPERLINK(\"http://evil.example\")");
  });

  it('XLS-E04: preserves blank incoming fields on update and handles duplicate-in-file for all 3 strategies', () => {
    const now = 1_700_000_000_000;
    const existing = makeCard({
      id: 'ex-1',
      term: 'drag polar',
      meaningVi: 'đường cực cũ',
      formula: '$C_D = C_{D,0} + k C_L^2$',
      notes: 'Giữ nguyên ghi chú cũ',
      tags: ['ME3041'],
      srs: { ...createInitialSrsState(now), state: 'review', intervalDays: 18, easeFactor: 2.7, reps: 5 },
    });

    const rows = [
      ['drag polar', 'đường cực lực cản mới', '', ''],
      ['flutter', 'rung động đàn hồi khí động', '$V_f$', 'Aero'],
      ['flutter', 'rung động khí động (bản cập nhật)', '', ''],
    ];
    const mapping = ['term', 'meaningVi', 'formula', 'tags'] as const;
    let seq = 0;

    const updatePlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: [existing],
      deckId: 'deck-a',
      strategy: 'update',
      now,
      idFactory: () => `id-${++seq}`,
    });
    expect(updatePlan.toUpdate).toHaveLength(1);
    expect(updatePlan.toUpdate[0]?.formula).toBe('$C_D = C_{D,0} + k C_L^2$');
    expect(updatePlan.toUpdate[0]?.notes).toBe('Giữ nguyên ghi chú cũ');
    expect(updatePlan.toUpdate[0]?.tags).toEqual(['ME3041']);
    expect(updatePlan.toUpdate[0]?.srs.intervalDays).toBe(18);
    expect(updatePlan.toInsert).toHaveLength(1);
    expect(updatePlan.toInsert[0]?.meaningVi).toBe('rung động khí động (bản cập nhật)');
    expect(updatePlan.toInsert[0]?.formula).toBe('$V_f$');
    expect(updatePlan.toInsert[0]?.tags).toEqual(['Aero']);

    const skipPlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: [existing],
      deckId: 'deck-a',
      strategy: 'skip',
      now,
      idFactory: () => `id-${++seq}`,
    });
    expect(skipPlan.skippedCount).toBe(2);
    expect(skipPlan.toInsert).toHaveLength(1);

    const keepPlan = planImportCommit({
      rows,
      mapping: [...mapping],
      existingCards: [existing],
      deckId: 'deck-a',
      strategy: 'keep',
      now,
      idFactory: () => `id-${++seq}`,
    });
    expect(keepPlan.toInsert).toHaveLength(3);
  });

  it('XLS-E05: handles prototype-named sheets (constructor, __proto__, prototype) safely', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Term', 'Meaning'],
      ['constructor', 'hàm tạo'],
      ['__proto__', 'thuộc tính mẫu'],
    ]);
    // Push literal prototype-key sheet names directly to verify Object.hasOwn safety
    wb.SheetNames.push('constructor');
    wb.Sheets['constructor'] = ws;
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
    const bytes = out instanceof Uint8Array ? out : new Uint8Array(out);
    const parsed = parseSpreadsheetBytes(bytes, 'proto.xlsx');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.sheets.get('constructor')).toHaveLength(3);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();

    // Case-insensitive + diacritic duplicate header disambiguation
    const table = extractSheetTable(
      [
        ['Từ vựng', 'Tu vung', 'Nghĩa'],
        ['stall', 'alias', 'thất tốc'],
      ],
      true,
    );
    expect(table.headers).toEqual(['Từ vựng', 'Tu vung (2)', 'Nghĩa']);
  });

  it('XLS-E06: checks cell truncation warning and verifies sample workbook formulas are renderable', () => {
    const longText = 'x'.repeat(MAX_CELL_LENGTH + 123);
    const bytes = makeXlsxBytes([
      {
        name: 'Long',
        rows: [
          ['Term', 'Meaning'],
          ['long-term', longText],
        ],
      },
    ]);
    const parsed = parseSpreadsheetBytes(bytes, 'long.xlsx');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.truncatedCellCount).toBe(1);
    }

    const samplePath = path.resolve(process.cwd(), 'public', 'mau-tu-vung-co-khi-hang-khong.xlsx');
    const sampleBuf = readFileSync(samplePath);
    const sample = parseSpreadsheetBytes(new Uint8Array(sampleBuf), 'mau-tu-vung-co-khi-hang-khong.xlsx');
    expect(sample.ok).toBe(true);
    if (!sample.ok) return;
    expect(sample.value.sheetNames).toHaveLength(2);
    let total = 0;
    for (const sName of sample.value.sheetNames) {
      const matrix = sample.value.sheets.get(sName) ?? [];
      const table = extractSheetTable(matrix, true);
      const mapping = autoMapColumns(table.rawHeaders);
      const formulaCol = mapping.indexOf('formula');
      expect(formulaCol).toBeGreaterThanOrEqual(0);
      for (const row of table.rows) {
        const formula = row[formulaCol] ?? '';
        expect(isRenderableFormula(formula), `formula not renderable: ${formula}`).toBe(true);
      }
      const preview = buildImportPreview(table.rows, mapping, [], true);
      total += preview.counts.valid;
    }
    expect(total).toBe(25);
  });
});

describe('edge cases: repository.ts (SQLite persistence & migration)', () => {
  it('REP-E01: persists undo across closing/reopening DB file and handles multiple undos across decks', () => {
    const dbPath = createTempDbPath('undo-persist.db');
    const t0 = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();

    const r1 = createLexiconRepository(dbPath, t0);
    const decks = r1.listDecks(t0);
    const cardA = r1.listCardsByDeck(decks[0]!.id)[0]!;
    const cardB = r1.listCardsByDeck(decks[1]!.id)[0]!;

    // Submit two reviews at the exact same timestamp across different decks
    r1.submitReview(cardA.id, 3, t0);
    r1.submitReview(cardB.id, 4, t0);
    r1.close();

    // Reopen simulates full server reload/restart
    const r2 = createLexiconRepository(dbPath, t0 + 1_000);
    expect(r2.getLatestUndo()?.cardId).toBe(cardB.id);

    const undo1 = r2.undoLastReview({}, t0 + 1_000);
    expect(undo1?.restoredCard.id).toBe(cardB.id);
    expect(undo1?.restoredCard.srs).toEqual(cardB.srs);
    expect(undo1?.latestUndo?.cardId).toBe(cardA.id);

    const undo2 = r2.undoLastReview({}, t0 + 2_000);
    expect(undo2?.restoredCard.id).toBe(cardA.id);
    expect(undo2?.restoredCard.srs).toEqual(cardA.srs);
    expect(undo2?.stats.daily.totalStudied).toBe(0);
    expect(undo2?.latestUndo).toBeNull();
    r2.close();
  });

  it('REP-E02: does not resurrect starter decks after deleting all decks and reopening DB', () => {
    const dbPath = createTempDbPath('seeded-guard.db');
    const t0 = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();

    const r1 = createLexiconRepository(dbPath, t0);
    for (const d of r1.listDecks(t0)) {
      r1.deleteDeck(d.id);
    }
    expect(r1.listDecks(t0)).toHaveLength(0);
    r1.close();

    const r2 = createLexiconRepository(dbPath, t0 + 5_000);
    expect(r2.listDecks(t0 + 5_000)).toHaveLength(0);
    r2.close();
  });

  it('REP-E03: rolls back restoreFullState when SQLite CHECK constraint fails', () => {
    const repo = createLexiconRepository(':memory:', 1_700_000_000_000);
    const before = repo.listDecks();
    const corruptState: AppState = {
      schemaVersion: SCHEMA_VERSION,
      decks: [
        {
          id: 'd-new',
          name: 'Should Rollback',
          description: '',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      cards: [
        makeCard({
          id: 'c-bad',
          deckId: 'd-new',
          srs: {
            ...createInitialSrsState(1),
            easeFactor: 0.5, // violates SQLite CHECK (ease_factor >= 1.3)
          },
        }),
      ],
      reviewLogs: [],
      settings: { ...DEFAULT_SETTINGS },
    };

    expect(() => repo.restoreFullState(corruptState)).toThrow();
    expect(repo.listDecks().map((d) => d.id)).toEqual(before.map((d) => d.id));
    expect(repo.getDeck('d-new')).toBeNull();
    repo.close();
  });

  it('REP-E04: supports formula search, case-insensitive tag filter, leech filter, and rollback on missing sheet/deck', () => {
    const now = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();
    const repo = createLexiconRepository(':memory:', now);
    const deck = repo.listDecks(now)[0]!;

    const formulaHits = repo.listCards({ search: 'rho v^2 S C_L' });
    expect(formulaHits.some((c) => c.term === 'lift force')).toBe(true);

    const tagHits = repo.listCards({ tag: 'me3041' });
    expect(tagHits.length).toBeGreaterThan(0);

    expect(repo.listCards({ leech: true })).toHaveLength(0);

    const bytes = makeXlsxBytes([
      {
        name: 'Sheet1',
        rows: [
          ['Term', 'Meaning'],
          ['winglet', 'cánh phụ đầu cánh'],
        ],
      },
    ]);
    expect(() =>
      repo.commitImport({
        fileBytes: bytes,
        fileName: 't.xlsx',
        sheetName: 'MissingSheet',
        hasHeader: true,
        mapping: ['term', 'meaningVi'],
        strategy: 'skip',
        deckId: deck.id,
        now,
      }),
    ).toThrow();

    expect(() =>
      repo.commitImport({
        fileBytes: bytes,
        fileName: 't.xlsx',
        sheetName: 'Sheet1',
        hasHeader: true,
        mapping: ['term', 'meaningVi'],
        strategy: 'skip',
        deckId: 'no-such-deck',
        now,
      }),
    ).toThrow();

    expect(() =>
      repo.commitImport({
        fileBytes: bytes,
        fileName: 't.xlsx',
        sheetName: 'Sheet1',
        hasHeader: true,
        mapping: ['term', 'meaningVi', 'notes'],
        strategy: 'skip',
        newDeckName: 'Should Rollback Width',
        now,
      }),
    ).toThrow();
    expect(repo.listDecks(now).some((d) => d.name === 'Should Rollback Width')).toBe(false);
    repo.close();
  });

  it('REP-E05 [BUG T-01]: migrates legacy SQLite DB (word_family without formula column) without crashing', () => {
    const dbPath = createTempDbPath('legacy-word-family.db');
    const legacyDb = new DatabaseSync(dbPath);
    legacyDb.exec(`
      CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO app_meta (key, value) VALUES ('seeded', '1');
      CREATE TABLE decks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      INSERT INTO decks (id, name, description, created_at, updated_at)
      VALUES ('legacy-d1', 'Legacy Deck', 'Old schema', 1000, 1000);
      CREATE TABLE cards (
        id TEXT PRIMARY KEY,
        deck_id TEXT NOT NULL,
        term TEXT NOT NULL,
        norm_term TEXT NOT NULL,
        ipa TEXT NOT NULL DEFAULT '',
        pos TEXT NOT NULL DEFAULT '',
        meaning_vi TEXT NOT NULL,
        definition_en TEXT NOT NULL DEFAULT '',
        word_family TEXT NOT NULL DEFAULT '',
        example TEXT NOT NULL DEFAULT '',
        collocations TEXT NOT NULL DEFAULT '',
        synonyms TEXT NOT NULL DEFAULT '',
        antonyms TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        suspended INTEGER NOT NULL DEFAULT 0,
        state TEXT NOT NULL,
        ease_factor REAL NOT NULL,
        interval_days INTEGER NOT NULL,
        reps INTEGER NOT NULL,
        lapses INTEGER NOT NULL,
        step_index INTEGER NOT NULL,
        due_at INTEGER NOT NULL,
        last_reviewed_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      INSERT INTO cards (
        id, deck_id, term, norm_term, meaning_vi, word_family,
        state, ease_factor, interval_days, reps, lapses, step_index, due_at, created_at, updated_at
      ) VALUES (
        'legacy-c1', 'legacy-d1', 'ubiquitous', 'ubiquitous', 'phổ biến', 'ubiquity',
        'new', 2.5, 0, 0, 0, 0, 1000, 1000, 1000
      );
    `);
    legacyDb.close();

    const repo = createLexiconRepository(dbPath, 2000);
    try {
      const created = repo.createCard(
        {
          deckId: 'legacy-d1',
          term: 'lift force',
          meaningVi: 'lực nâng',
          formula: '$L = \\frac{1}{2}\\rho v^2 S C_L$',
        },
        2000,
      );
      expect(created.formula).toBe('$L = \\frac{1}{2}\\rho v^2 S C_L$');
      expect(repo.getCard('legacy-c1')?.formula).toBe('');
    } finally {
      repo.close();
    }
  });
});

describe('edge cases: stats.ts', () => {
  it('STA-E01: handles streak gaps, two-day-old logs, and leap-year boundary', () => {
    const mar1 = new Date(2024, 2, 1, 10, 0, 0, 0).getTime();
    const leapLogs = [
      makeLog('2024-02-28', 'new', 1),
      makeLog('2024-02-29', 'review', 2),
    ];
    expect(computeStreak(leapLogs, mar1)).toBe(2);

    const jun10 = new Date(2026, 5, 10, 10, 0, 0, 0).getTime();
    expect(computeStreak([makeLog('2026-06-08', 'new', 1)], jun10)).toBe(0);
    expect(
      computeStreak([makeLog('2026-06-08', 'new', 1), makeLog('2026-06-10', 'review', 2)], jun10),
    ).toBe(1);
  });

  it('STA-E02: ignores relearning/learning for daily caps and floors remaining counts at 0', () => {
    const now = new Date(2026, 5, 10, 14, 0, 0, 0).getTime();
    const today = getLocalDateKey(now);
    const logs = [
      makeLog(today, 'new', 1),
      makeLog(today, 'new', 2),
      makeLog(today, 'learning', 3),
      makeLog(today, 'relearning', 4),
      makeLog(today, 'review', 5),
      makeLog(today, 'review', 6),
    ];
    const progress = computeDailyProgress(
      logs,
      { ...DEFAULT_SETTINGS, dailyNewLimit: 1, dailyReviewLimit: 1 },
      now,
    );
    expect(progress.newStudied).toBe(2);
    expect(progress.reviewsStudied).toBe(2);
    expect(progress.totalStudied).toBe(6);
    expect(progress.remainingNew).toBe(0);
    expect(progress.remainingReviews).toBe(0);
  });

  it('STA-E03: verifies heatmap levels 0-4, Monday-to-Sunday alignment, and Sunday future count = 0', () => {
    // 2026-06-14 is a Sunday
    const sunday = new Date(2026, 5, 14, 12, 0, 0, 0).getTime();
    const makeDayLogs = (dayOffset: number, count: number, startId: number): ReviewLog[] => {
      const key = getLocalDateKey(
        new Date(2026, 5, 14 - dayOffset, 12, 0, 0, 0).getTime(),
      );
      return Array.from({ length: count }, (_, i) => makeLog(key, 'review', startId + i));
    };

    const logs = [
      ...makeDayLogs(0, 31, 1), // level 4
      ...makeDayLogs(1, 30, 100), // level 3
      ...makeDayLogs(2, 15, 200), // level 2
      ...makeDayLogs(3, 5, 300), // level 1
    ];
    const heat = buildHeatmapSeries(logs, sunday, 12);
    expect(heat).toHaveLength(84);
    expect(heat.filter((c) => c.isToday)).toHaveLength(1);
    expect(heat.filter((c) => c.isFuture)).toHaveLength(0);

    const firstDate = new Date(`${heat[0]!.dayKey}T12:00:00`);
    const lastDate = new Date(`${heat[83]!.dayKey}T12:00:00`);
    expect(firstDate.getDay()).toBe(1); // Monday
    expect(lastDate.getDay()).toBe(0); // Sunday

    expect(heat[83]!.level).toBe(4);
    expect(heat[82]!.level).toBe(3);
    expect(heat[81]!.level).toBe(2);
    expect(heat[80]!.level).toBe(1);
    expect(heat[79]!.level).toBe(0);

    // Check computeDeckStats excludes other decks and excludes suspended cards from dueNow
    const stats = computeDeckStats(
      [
        makeCard({ id: '1', deckId: 'deck-a', suspended: true }),
        makeCard({ id: '2', deckId: 'deck-b' }),
      ],
      'deck-a',
      sunday,
    );
    expect(stats.total).toBe(1);
    expect(stats.dueNow).toBe(0);
    expect(stats.suspended).toBe(1);
  });
});
