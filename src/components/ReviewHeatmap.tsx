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

const HEAT_LEGEND_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-heat-0 border border-heat-0-border',
  1: 'bg-heat-1 border border-transparent',
  2: 'bg-heat-2 border border-transparent',
  3: 'bg-heat-3 border border-transparent',
  4: 'bg-heat-4 border border-transparent',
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
  const cellSize = 14;
  const gap = 4;
  const step = cellSize + gap;
  const labelOffset = 24;
  const padTop = 3;
  const padRight = 4;
  const padBottom = 4;
  const svgWidth =
    weeksCount > 0 ? labelOffset + weeksCount * step - gap + padRight : labelOffset + padRight;
  const svgHeight = padTop + 7 * step - gap + padBottom;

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
              className={`inline-block h-3 w-3 rounded-[2.5px] ${HEAT_LEGEND_CLASSES[lvl]}`}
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
                y={padTop + rowIdx * step + cellSize - 3.5}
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
            const x = labelOffset + col * step;
            const y = padTop + row * step;
            const label = day.isFuture
              ? `${formatDateVi(day.dayKey)}: chưa tới`
              : `${formatDateVi(day.dayKey)}: ${day.count} lượt ôn`;

            return (
              <g key={day.dayKey}>
                <rect
                  x={x}
                  y={y}
                  width={cellSize}
                  height={cellSize}
                  rx={3}
                  ry={3}
                  fill={day.isFuture ? 'transparent' : HEAT_FILLS[day.level]}
                  stroke={
                    day.isFuture
                      ? 'var(--heat-future-border)'
                      : day.level === 0
                        ? 'var(--heat-0-border)'
                        : 'transparent'
                  }
                  strokeWidth={day.isFuture ? 1 : day.level === 0 ? 0.75 : 0}
                  strokeDasharray={day.isFuture ? '2 2' : undefined}
                >
                  <title>{label}</title>
                </rect>
                {day.isToday && !day.isFuture ? (
                  <rect
                    x={x - 1.5}
                    y={y - 1.5}
                    width={cellSize + 3}
                    height={cellSize + 3}
                    rx={4}
                    ry={4}
                    fill="none"
                    stroke="var(--heat-today-ring)"
                    strokeWidth={1.5}
                    pointerEvents="none"
                    aria-hidden="true"
                  />
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
