'use client';

import { useEffect, useMemo, useRef } from 'react';
import katex from 'katex';
import {
  hasForbiddenLatexMacro,
  MAX_KATEX_EXPAND,
  tokenizeMathText,
} from '@/core/math';
import { cn } from '@/lib/utils';

interface KatexNodeProps {
  expr: string;
  displayMode: boolean;
  className?: string;
}

function KatexNode({ expr, displayMode, className }: KatexNodeProps): React.JSX.Element {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (hasForbiddenLatexMacro(expr)) {
      el.textContent = expr;
      return () => {
        el.textContent = '';
      };
    }
    try {
      katex.render(expr, el, {
        displayMode,
        throwOnError: false,
        errorColor: 'var(--rating-again)',
        trust: false,
        strict: 'ignore',
        maxSize: 10,
        maxExpand: MAX_KATEX_EXPAND,
      });
    } catch {
      el.textContent = expr;
    }
    return () => {
      el.textContent = '';
    };
  }, [expr, displayMode]);

  return (
    <span
      ref={ref}
      className={cn(displayMode ? 'inline-block min-w-max' : 'inline', className)}
    />
  );
}

interface MathTextProps {
  text: string;
  className?: string;
}

export function MathText({ text, className }: MathTextProps): React.JSX.Element | null {
  const tokens = useMemo(() => tokenizeMathText(text), [text]);
  if (tokens.length === 0) return null;

  return (
    <span className={className}>
      {tokens.map((token, idx) => {
        if (token.type === 'text') {
          return <span key={idx}>{token.content}</span>;
        }
        if (token.type === 'display-math') {
          return (
            <span
              key={idx}
              className="my-2 block max-w-full overflow-x-auto text-center"
            >
              <KatexNode expr={token.content} displayMode />
            </span>
          );
        }
        return <KatexNode key={idx} expr={token.content} displayMode={false} />;
      })}
    </span>
  );
}
