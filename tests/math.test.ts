import { describe, expect, it } from 'vitest';
import {
  MAX_MATH_EXPR_LENGTH,
  isRenderableFormula,
  normalizeFormulaInput,
  tokenizeMathText,
} from '@/core/math';

describe('math tokenizer & formula normalization', () => {
  it('MATH-01: parses inline $...$ and display $$...$$ mixed with prose', () => {
    const tokens = tokenizeMathText(
      'Lift uses $L = \\frac{1}{2}\\rho v^2 S C_L$ and energy is $$P + \\frac{1}{2}\\rho v^2 = \\text{const}$$ in steady flow.',
    );
    expect(tokens).toEqual([
      { type: 'text', content: 'Lift uses ' },
      { type: 'inline-math', content: 'L = \\frac{1}{2}\\rho v^2 S C_L' },
      { type: 'text', content: ' and energy is ' },
      { type: 'display-math', content: 'P + \\frac{1}{2}\\rho v^2 = \\text{const}' },
      { type: 'text', content: ' in steady flow.' },
    ]);
  });

  it('MATH-02: respects escaped \\$ and leaves unmatched prose dollars like $100 untouched', () => {
    expect(tokenizeMathText('The sensor costs \\$150 and weighs $m$ kg.')).toEqual([
      { type: 'text', content: 'The sensor costs $150 and weighs ' },
      { type: 'inline-math', content: 'm' },
      { type: 'text', content: ' kg.' },
    ]);

    expect(tokenizeMathText('Budget is $100 for brackets.')).toEqual([
      { type: 'text', content: 'Budget is $100 for brackets.' },
    ]);

    expect(tokenizeMathText('Compare $100 and $200 estimates.')).toEqual([
      { type: 'text', content: 'Compare $100 and $200 estimates.' },
    ]);

    expect(tokenizeMathText('Spaces like $ x $ are not inline math.')).toEqual([
      { type: 'text', content: 'Spaces like $ x $ are not inline math.' },
    ]);

    expect(tokenizeMathText('Unclosed $$a + b stays literal.')).toEqual([
      { type: 'text', content: 'Unclosed $$a + b stays literal.' },
    ]);
  });

  it('MATH-03: strips matching outer $ and $$ delimiters in normalizeFormulaInput', () => {
    expect(normalizeFormulaInput('  $L = \\frac{1}{2}\\rho v^2 S C_L$  ')).toBe(
      'L = \\frac{1}{2}\\rho v^2 S C_L',
    );
    expect(normalizeFormulaInput('$$  \\Delta v = v_e \\ln(m_0/m_f)  $$')).toBe(
      '\\Delta v = v_e \\ln(m_0/m_f)',
    );
    expect(normalizeFormulaInput('Re = \\rho v L / \\mu')).toBe('Re = \\rho v L / \\mu');
    // Does not strip compound expressions containing inner unescaped $
    expect(normalizeFormulaInput('$a$ + $b$')).toBe('$a$ + $b$');
    expect(normalizeFormulaInput('   ')).toBe('');
    expect(normalizeFormulaInput('$$')).toBe('');
    expect(normalizeFormulaInput('$$$$')).toBe('');
  });

  it('MATH-04: rejects empty or oversized (> 500 char) expressions as literal text', () => {
    const oversized = 'x'.repeat(MAX_MATH_EXPR_LENGTH + 1);
    expect(tokenizeMathText('')).toEqual([]);
    expect(tokenizeMathText(`Before $${oversized}$ after`)).toEqual([
      { type: 'text', content: `Before $${oversized}$ after` },
    ]);
    expect(tokenizeMathText(`Before $$${oversized}$$ after`)).toEqual([
      { type: 'text', content: `Before $$${oversized}$$ after` },
    ]);

    expect(isRenderableFormula('')).toBe(false);
    expect(isRenderableFormula(`$${'a'.repeat(MAX_MATH_EXPR_LENGTH)}$`)).toBe(true);
    expect(isRenderableFormula(`$${oversized}$`)).toBe(false);
  });

  it('MATH-05: keeps potentially dangerous KaTeX commands as inert text strings (blocked by trust:false at render)', () => {
    const payload = '$\\href{javascript:alert(1)}{click}$';
    const tokens = tokenizeMathText(payload);
    expect(tokens).toEqual([
      { type: 'inline-math', content: '\\href{javascript:alert(1)}{click}' },
    ]);
    // Pure tokenizer never executes code or produces HTML markup.
    expect(tokens[0]?.content.includes('<script')).toBe(false);
  });
});
