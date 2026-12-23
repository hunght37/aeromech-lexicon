'use client';

import type { HeatmapDay } from '@/core/types';

interface ReviewHeatmapProps {
  days: readonly HeatmapDay[];
  streak: number;
  totalStudiedToday: number;
}

const HEAT_FILLS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'var(--heat-0)',
  1: 'var(--heat-1)',
  2: 'var(--heat-2)',
  3: 'var(--heat-3)',
  4: 'var(--heat-4)',
};

const DAY_LABELS = ['T2', '', 'T4', '', 'T6', '', 'CN'];

function formatDateVi(dayKey: string): string {
  const parts = dayKey.split('-');
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function ReviewHeatmap({
  days,
  streak,
  totalStudiedToday,
}: ReviewHeatmapProps): React.JSX.Element {
  const weeksCount = Math.ceil(days.length / 7);
  const cellSize = 12;
  const gap = 3;
  const labelOffset = 22;
  const svgWidth = labelOffset + weeksCount * (cellSize + gap) - gap + 2;
  const svgHeight = 7 * (cellSize + gap) - gap + 4;

  const total12Weeks = days.reduce((sum, d) => sum + d.count, 0);

  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)]">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">Nhịp học 12 tuần gần nhất</h2>
          <p className="text-xs text-muted tabular-nums">
            {total12Weeks} lượt ôn trong 12 tuần · {totalStudiedToday} lượt hôm nay · Chuỗi{' '}
            <span className="font-mono font-medium text-ink">{streak}</span> ngày
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-muted" aria-hidden="true">
          <span>Ít</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className="inline-block h-2.5 w-2.5 rounded-[2px] border border-line/50"
              style={{ backgroundColor: HEAT_FILLS[lvl] }}
            />
          ))}
          <span>Nhiều</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label={`Biểu đồ nhiệt hoạt động học tập 12 tuần: ${total12Weeks} lượt ôn, chuỗi ${streak} ngày liên tiếp.`}
          className="block max-w-full"
        >
          {DAY_LABELS.map((label, rowIdx) =>
            label ? (
              <text
                key={rowIdx}
                x={0}
                y={rowIdx * (cellSize + gap) + cellSize - 2}
                fontSize={9}
                fill="var(--text-secondary)"
                className="font-mono"
              >
                {label}
              </text>
            ) : null,
          )}

          {days.map((day, idx) => {
            const col = Math.floor(idx / 7);
            const row = idx % 7;
            const x = labelOffset + col * (cellSize + gap);
            const y = 2 + row * (cellSize + gap);
            const label = day.isFuture
              ? `${formatDateVi(day.dayKey)}: chưa tới`
              : `${formatDateVi(day.dayKey)}: ${day.count} lượt ôn`;

            return (
              <rect
                key={day.dayKey}
                x={x}
                y={y}
                width={cellSize}
                height={cellSize}
                rx={2.5}
                ry={2.5}
                fill={day.isFuture ? 'transparent' : HEAT_FILLS[day.level]}
                stroke={
                  day.isToday
                    ? 'var(--accent)'
                    : day.isFuture
                      ? 'var(--border)'
                      : 'transparent'
                }
                strokeWidth={day.isToday ? 1.5 : 0.75}
                strokeDasharray={day.isFuture ? '2 2' : undefined}
              >
                <title>{label}</title>
              </rect>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
