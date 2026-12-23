export type MathToken =
  | { type: 'text'; content: string }
  | { type: 'inline-math'; content: string }
  | { type: 'display-math'; content: string };

export const MAX_MATH_EXPR_LENGTH = 500;
export const MAX_KATEX_EXPAND = 100;

// Block macro-definition primitives to prevent exponential/matrix expansion bombs inside KaTeX.
const FORBIDDEN_LATEX_MACRO_RE =
  /\\(?:gdef|edef|xdef|def|newcommand|renewcommand|providecommand|newenvironment|renewenvironment|futurelet|let|csname|endcsname|verb|catcode)(?![a-zA-Z])/;

export function hasForbiddenLatexMacro(expr: string): boolean {
  return FORBIDDEN_LATEX_MACRO_RE.test(expr);
}

function isAsciiDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= '0' && ch <= '9';
}

function isWhitespace(ch: string | undefined): boolean {
  return ch !== undefined && /\s/.test(ch);
}

function appendText(tokens: MathToken[], value: string): void {
  if (!value) return;
  const last = tokens[tokens.length - 1];
  if (last && last.type === 'text') {
    last.content += value;
  } else {
    tokens.push({ type: 'text', content: value });
  }
}

function findClosingDoubleDollar(input: string, start: number): number {
  let i = start;
  while (i < input.length - 1) {
    const ch = input[i];
    if (ch === '\\') {
      // Skip escaped character (e.g. \$, \\)
      i += 2;
      continue;
    }
    if (ch === '$' && input[i + 1] === '$') {
      return i;
    }
    i += 1;
  }
  return -1;
}

function findClosingSingleDollar(input: string, start: number): number {
  let i = start;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\n') {
      return -1;
    }
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '$') {
      const prev = input[i - 1];
      const next = input[i + 1];
      // Require no trailing whitespace before closing $ and no immediately following digit ($100 and $200).
      if (!isWhitespace(prev) && !isAsciiDigit(next)) {
        return i;
      }
      return -1;
    }
    i += 1;
  }
  return -1;
}

/**
 * Tokenizes plain text containing optional LaTeX inline ($...$) and display ($$...$$) delimiters.
 * - Respects escaped `\$` as a literal `$` in text.
 * - Treats unmatched single `$` (e.g. "$100 in budget") and whitespace-padded `$ ... $` as plain text.
 * - Leaves expressions longer than MAX_MATH_EXPR_LENGTH (500 chars) as plain text tokens to bound render cost.
 */
export function tokenizeMathText(input: string): MathToken[] {
  if (!input) return [];
  const tokens: MathToken[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i]!;

    // Even backslash pair escapes the backslash itself so a following $ still opens math
    if (ch === '\\' && input[i + 1] === '\\') {
      appendText(tokens, '\\\\');
      i += 2;
      continue;
    }

    // Escaped dollar outside math renders as literal '$'
    if (ch === '\\' && input[i + 1] === '$') {
      appendText(tokens, '$');
      i += 2;
      continue;
    }

    // Display math: $$...$$
    if (ch === '$' && input[i + 1] === '$') {
      const closeIdx = findClosingDoubleDollar(input, i + 2);
      if (closeIdx !== -1) {
        const rawInner = input.slice(i + 2, closeIdx);
        const expr = rawInner.trim();
        if (expr.length > 0 && expr.length <= MAX_MATH_EXPR_LENGTH) {
          tokens.push({ type: 'display-math', content: expr });
          i = closeIdx + 2;
          continue;
        }
        // Empty or oversized $$...$$ stays literal text
        appendText(tokens, input.slice(i, closeIdx + 2));
        i = closeIdx + 2;
        continue;
      }
      appendText(tokens, '$$');
      i += 2;
      continue;
    }

    // Inline math: $...$
    if (ch === '$') {
      const next = input[i + 1];
      if (next !== undefined && !isWhitespace(next)) {
        const closeIdx = findClosingSingleDollar(input, i + 1);
        if (closeIdx !== -1) {
          const expr = input.slice(i + 1, closeIdx).trim();
          if (expr.length > 0 && expr.length <= MAX_MATH_EXPR_LENGTH) {
            tokens.push({ type: 'inline-math', content: expr });
            i = closeIdx + 1;
            continue;
          }
          // Oversized inline math stays literal text
          appendText(tokens, input.slice(i, closeIdx + 1));
          i = closeIdx + 1;
          continue;
        }
      }
      appendText(tokens, '$');
      i += 1;
      continue;
    }

    appendText(tokens, ch);
    i += 1;
  }

  return tokens;
}

function hasUnescapedSingleDollar(str: string): boolean {
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === '\\') {
      i += 1;
      continue;
    }
    if (str[i] === '$') return true;
  }
  return false;
}

function hasUnescapedDoubleDollar(str: string): boolean {
  for (let i = 0; i < str.length - 1; i += 1) {
    if (str[i] === '\\') {
      i += 1;
      continue;
    }
    if (str[i] === '$' && str[i + 1] === '$') return true;
  }
  return false;
}

/**
 * Normalizes a standalone formula field by NFC-normalizing, trimming, and stripping matching
 * outer `$...$` or `$$...$$` delimiters when they wrap the entire expression.
 */
export function normalizeFormulaInput(raw: string): string {
  const trimmed = raw.normalize('NFC').trim();
  if (!trimmed || trimmed === '$' || trimmed === '$$') return '';

  if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length >= 4) {
    const inner = trimmed.slice(2, -2);
    if (!hasUnescapedDoubleDollar(inner)) {
      return inner.trim();
    }
  }

  if (
    trimmed.startsWith('$') &&
    trimmed.endsWith('$') &&
    trimmed.length >= 2 &&
    !trimmed.startsWith('$$')
  ) {
    const inner = trimmed.slice(1, -1);
    if (!hasUnescapedSingleDollar(inner)) {
      return inner.trim();
    }
  }

  return trimmed;
}

export function isRenderableFormula(raw: string): boolean {
  const expr = normalizeFormulaInput(raw);
  return (
    expr.length > 0 &&
    expr.length <= MAX_MATH_EXPR_LENGTH &&
    !hasForbiddenLatexMacro(expr)
  );
}
