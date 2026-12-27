'use client';

import { useMemo, useRef, useState } from 'react';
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

function formatDayLabel(day: HeatmapDay): string {
  return day.isFuture
    ? `${formatDateVi(day.dayKey)}: chưa tới`
    : `${formatDateVi(day.dayKey)}: ${day.count.toLocaleString('vi-VN')} lượt ôn`;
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
  const padTop = 6;
  const padRight = 6;
  const padBottom = 6;
  const svgWidth =
    weeksCount > 0 ? labelOffset + weeksCount * step - gap + padRight : labelOffset + padRight;
  const svgHeight = padTop + 7 * step - gap + padBottom;

  const totalReviews = days.reduce((sum, d) => sum + d.count, 0);
  const totalLabel = totalReviews.toLocaleString('vi-VN');
  const todayLabel = totalStudiedToday.toLocaleString('vi-VN');
  const streakLabel = streak.toLocaleString('vi-VN');

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const [pinnedDayKey, setPinnedDayKey] = useState<string | null>(null);
  const [pinAnnouncement, setPinAnnouncement] = useState('');
  const defaultFocusIdx = useMemo(() => {
    const todayIdx = days.findIndex((d) => d.isToday && !d.isFuture);
    return todayIdx >= 0 ? todayIdx : Math.max(0, days.length - 1);
  }, [days]);
  const [tabStopIdx, setTabStopIdx] = useState<number>(defaultFocusIdx);
  const safeTabStopIdx =
    days.length > 0 ? Math.min(Math.max(0, tabStopIdx), days.length - 1) : -1;
  const cellRefs = useRef<Array<SVGRectElement | null>>([]);

  const activeDay =
    (hoveredIdx !== null ? days[hoveredIdx] : undefined) ??
    (focusedIdx !== null ? days[focusedIdx] : undefined) ??
    (pinnedDayKey !== null ? days.find((d) => d.dayKey === pinnedDayKey) : undefined) ??
    null;

  function togglePinDay(day: HeatmapDay): void {
    const isUnpinning = pinnedDayKey === day.dayKey;
    setPinnedDayKey(isUnpinning ? null : day.dayKey);
    setPinAnnouncement(isUnpinning ? 'Đã bỏ ghim ngày.' : `Đã ghim ${formatDayLabel(day)}`);
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)]">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            {weeksCount > 0 ? `Nhịp học ${weeksCount} tuần gần nhất` : 'Nhịp học gần nhất'}
          </h2>
          <p className="text-xs text-muted tabular-nums">
            {weeksCount > 0
              ? `${totalLabel} lượt ôn trong ${weeksCount} tuần`
              : `${totalLabel} lượt ôn`}{' '}
            · {todayLabel} lượt hôm nay · Chuỗi{' '}
            <span className="font-mono font-medium text-ink">{streakLabel}</span> ngày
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

      <div className="overflow-x-auto px-0.5 pt-0.5 pb-1">
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="group"
          aria-label={
            weeksCount > 0
              ? `Biểu đồ nhiệt hoạt động học tập ${weeksCount} tuần: ${totalLabel} lượt ôn, chuỗi ${streakLabel} ngày liên tiếp.`
              : `Biểu đồ nhiệt hoạt động học tập: ${totalLabel} lượt ôn, chuỗi ${streakLabel} ngày liên tiếp.`
          }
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
            const label = formatDayLabel(day);

            return (
              <g key={day.dayKey}>
                <rect
                  ref={(el) => {
                    cellRefs.current[idx] = el;
                  }}
                  x={day.isFuture ? x + 0.5 : x}
                  y={day.isFuture ? y + 0.5 : y}
                  width={day.isFuture ? cellSize - 1 : cellSize}
                  height={day.isFuture ? cellSize - 1 : cellSize}
                  rx={day.isFuture ? 2.5 : 3}
                  ry={day.isFuture ? 2.5 : 3}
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
                  role="button"
                  aria-label={label}
                  aria-pressed={pinnedDayKey === day.dayKey}
                  tabIndex={idx === safeTabStopIdx ? 0 : -1}
                  className="cursor-pointer focus-visible:outline-offset-[3px]"
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    setHoveredIdx(idx);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    setHoveredIdx((prev) => (prev === idx ? null : prev));
                  }}
                  onFocus={() => {
                    setFocusedIdx(idx);
                    setTabStopIdx(idx);
                  }}
                  onBlur={() => setFocusedIdx((prev) => (prev === idx ? null : prev))}
                  onClick={() => {
                    setTabStopIdx(idx);
                    togglePinDay(day);
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.ctrlKey ||
                      e.metaKey ||
                      e.altKey ||
                      e.nativeEvent.isComposing ||
                      e.keyCode === 229
                    ) {
                      return;
                    }
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      togglePinDay(day);
                      return;
                    }
                    let nextIdx: number | null = null;
                    if (e.key === 'ArrowUp') {
                      nextIdx = Math.max(0, idx - 1);
                    } else if (e.key === 'ArrowDown') {
                      nextIdx = Math.min(days.length - 1, idx + 1);
                    } else if (e.key === 'ArrowLeft') {
                      nextIdx = Math.max(0, idx - 7);
                    } else if (e.key === 'ArrowRight') {
                      nextIdx = Math.min(days.length - 1, idx + 7);
                    } else if (e.key === 'Home') {
                      nextIdx = 0;
                    } else if (e.key === 'End') {
                      nextIdx = days.length - 1;
                    }
                    if (nextIdx === null) return;
                    e.preventDefault();
                    setTabStopIdx(nextIdx);
                    cellRefs.current[nextIdx]?.focus();
                  }}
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

      <p className="mt-2 min-h-[1rem] text-xs text-muted tabular-nums">
        {activeDay
          ? formatDayLabel(activeDay)
          : days.length === 0
            ? 'Chưa có dữ liệu ôn tập.'
            : 'Chọn hoặc dùng phím mũi tên trên ô để xem chi tiết từng ngày.'}
      </p>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {pinAnnouncement}
      </span>
    </div>
  );
}
