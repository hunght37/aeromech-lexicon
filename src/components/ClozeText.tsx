import { MathText } from '@/components/MathText';
import { parseClozeSegments } from '@/core/cloze';
import { cn } from '@/lib/utils';

interface ClozeTextProps {
  example: string;
  term: string;
  reveal: boolean;
  className?: string;
}

export function ClozeText({ example, term, reveal, className }: ClozeTextProps): React.JSX.Element | null {
  const parsed = parseClozeSegments(example, term);
  if (parsed.segments.length === 0) return null;

  return (
    <p className={cn('text-base leading-relaxed text-ink', className)}>
      {parsed.segments.map((segment, index) => {
        if (!segment.isBlank) {
          return <MathText key={index} text={segment.text} />;
        }
        if (reveal) {
          return (
            <mark
              key={index}
              className="rounded-md bg-accent-soft px-1.5 py-0.5 font-semibold text-accent not-italic"
            >
              <MathText text={segment.text} />
            </mark>
          );
        }
        const hintWidth = Math.min(Math.max(segment.text.length, 5), 18);
        return (
          <span
            key={index}
            aria-label="Chỗ trống cần điền"
            className="mx-0.5 inline-block rounded-md border-b-2 border-accent bg-accent-soft px-2 py-0.5 font-mono text-sm font-medium text-accent align-baseline"
          >
            {'_'.repeat(Math.min(hintWidth, 10))}
          </span>
        );
      })}
    </p>
  );
}
