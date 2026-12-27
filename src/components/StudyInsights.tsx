'use client';

import { useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { DueForecastDay, StudyInsightsData } from '@/core/types';

interface StudyInsightsProps {
  insights: StudyInsightsData;
}

interface BarSegment {
  key: string;
  label: string;
  value: number;
  fill: string;
}

const BAR_VIEW_WIDTH = 200;
const BAR_VIEW_HEIGHT = 12;

function formatDateVi(dayKey: string): string {
  const parts = dayKey.split('-');
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatForecastDetail(day: DueForecastDay): string {
  const dateLabel = formatDateVi(day.dayKey);
  const countLabel = `${day.dueCount.toLocaleString('vi-VN')} thẻ cần ôn`;
  if (day.isToday || day.offsetDays === 0) {
    return `Hôm nay (${dateLabel}, gồm quá hạn): ${countLabel}`;
  }
  return `+${day.offsetDays} ngày (${dateLabel}): ${countLabel}`;
}

function StackedBar({
  segments,
  total,
  ariaLabel,
}: {
  segments: readonly BarSegment[];
  total: number;
  ariaLabel: string;
}): React.JSX.Element {
  const nonZero = segments.filter((s) => s.value > 0);
  const placed: Array<BarSegment & { x: number; width: number }> = [];
  if (total > 0 && nonZero.length > 0) {
    let cursor = 0;
    for (let i = 0; i < nonZero.length; i += 1) {
      const seg = nonZero[i]!;
      const isLast = i === nonZero.length - 1;
      const width = isLast
        ? Math.max(0, BAR_VIEW_WIDTH - cursor)
        : (seg.value / total) * BAR_VIEW_WIDTH;
      placed.push({ ...seg, x: cursor, width });
      cursor += width;
    }
  }

  if (placed.length === 0) {
    return (
      <div
        role="img"
        aria-label={ariaLabel}
        className="h-3 w-full rounded-full border border-line bg-subtle"
      />
    );
  }

  return (
    <div className="h-3 w-full overflow-hidden rounded-full">
      <svg
        viewBox={`0 0 ${BAR_VIEW_WIDTH} ${BAR_VIEW_HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={ariaLabel}
        className="block h-full w-full"
      >
        {placed.map((seg) => (
          <rect
            key={seg.key}
            x={seg.x}
            y={0}
            width={seg.width}
            height={BAR_VIEW_HEIGHT}
            fill={seg.fill}
          />
        ))}
        {placed.slice(1).map((seg, i) => {
          const prev = placed[i]!;
          if (prev.width < 2 || seg.width < 2) return null;
          return (
            <line
              key={`sep-${seg.key}`}
              x1={seg.x}
              y1={0}
              x2={seg.x}
              y2={BAR_VIEW_HEIGHT}
              stroke="var(--bg-surface)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
    </div>
  );
}

const FORECAST_LABEL_OFFSETS = new Set([0, 3, 7, 10, 14]);

export function StudyInsights({ insights }: StudyInsightsProps): React.JSX.Element {
  const { forecast14d, rating30d, distribution } = insights;

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const [pinnedDayKey, setPinnedDayKey] = useState<string | null>(null);
  const [pinAnnouncement, setPinAnnouncement] = useState('');
  const [tabStopIdx, setTabStopIdx] = useState(0);
  const barRefs = useRef<Array<SVGRectElement | null>>([]);

  const safeTabStopIdx =
    forecast14d.length > 0 ? Math.min(Math.max(0, tabStopIdx), forecast14d.length - 1) : -1;

  const activeDay =
    (hoveredIdx !== null ? forecast14d[hoveredIdx] : undefined) ??
    (focusedIdx !== null ? forecast14d[focusedIdx] : undefined) ??
    (pinnedDayKey !== null ? forecast14d.find((d) => d.dayKey === pinnedDayKey) : undefined) ??
    null;

  const { maxDue, totalForecast, todayForecast } = useMemo(() => {
    let maxVal = 0;
    let totalVal = 0;
    for (const day of forecast14d) {
      if (day.dueCount > maxVal) maxVal = day.dueCount;
      totalVal += day.dueCount;
    }
    return {
      maxDue: Math.max(1, maxVal),
      totalForecast: totalVal,
      todayForecast: forecast14d[0]?.dueCount ?? 0,
    };
  }, [forecast14d]);

  const svgWidth = 360;
  const svgHeight = 136;
  const padLeft = 8;
  const padRight = 8;
  const padTop = 14;
  const padBottom = 28;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;
  const baselineY = padTop + plotHeight;
  const slotWidth = forecast14d.length > 0 ? plotWidth / forecast14d.length : plotWidth;
  const barWidth = Math.max(8, Math.min(15, slotWidth * 0.62));

  function togglePinDay(day: DueForecastDay): void {
    const isUnpinning = pinnedDayKey === day.dayKey;
    setPinnedDayKey(isUnpinning ? null : day.dayKey);
    setPinAnnouncement(isUnpinning ? 'Đã bỏ ghim ngày dự báo.' : `Đã ghim ${formatForecastDetail(day)}`);
  }

  const ratingSegments: BarSegment[] = [
    { key: 'again', label: 'Quên', value: rating30d.again, fill: 'var(--rating-again)' },
    { key: 'hard', label: 'Khó', value: rating30d.hard, fill: 'var(--rating-hard)' },
    { key: 'good', label: 'Nhớ', value: rating30d.good, fill: 'var(--rating-good)' },
    { key: 'easy', label: 'Dễ', value: rating30d.easy, fill: 'var(--rating-easy)' },
  ];

  const ratingAriaLabel =
    rating30d.total === 0
      ? `Chưa có lượt đánh giá trong ${rating30d.windowDays} ngày gần nhất.`
      : `Phân bổ đánh giá ${rating30d.windowDays} ngày: Quên ${rating30d.again.toLocaleString('vi-VN')}, Khó ${rating30d.hard.toLocaleString('vi-VN')}, Nhớ ${rating30d.good.toLocaleString('vi-VN')}, Dễ ${rating30d.easy.toLocaleString('vi-VN')}.`;

  const distributionSegments: BarSegment[] = [
    { key: 'new', label: 'Mới', value: distribution.newCount, fill: 'var(--rating-easy)' },
    { key: 'learning', label: 'Đang học', value: distribution.learningCount, fill: 'var(--rating-hard)' },
    { key: 'review', label: 'Đang ôn', value: distribution.reviewCount, fill: 'var(--accent)' },
    { key: 'mastered', label: 'Thuộc ≥21 ngày', value: distribution.masteredCount, fill: 'var(--rating-good)' },
    { key: 'suspended', label: 'Tạm ẩn', value: distribution.suspendedCount, fill: 'var(--text-secondary)' },
  ];

  const distributionAriaLabel =
    distribution.total === 0
      ? 'Chưa có thẻ từ vựng nào.'
      : `Phân bổ ${distribution.total.toLocaleString('vi-VN')} thẻ: Mới ${distribution.newCount.toLocaleString('vi-VN')}, Đang học ${distribution.learningCount.toLocaleString('vi-VN')}, Đang ôn ${distribution.reviewCount.toLocaleString('vi-VN')}, Thuộc từ 21 ngày ${distribution.masteredCount.toLocaleString('vi-VN')}, Tạm ẩn ${distribution.suspendedCount.toLocaleString('vi-VN')}.`;

  const lastOffset = forecast14d[forecast14d.length - 1]?.offsetDays;

  return (
    <section
      aria-labelledby="study-insights-heading"
      className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] dark:shadow-[var(--shadow-card-dark)]"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="study-insights-heading" className="text-sm font-semibold text-ink">
          Phân tích ôn tập
        </h2>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* 14-day due forecast */}
        <div className="min-w-0 space-y-2 lg:col-span-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink">Dự báo 14 ngày tới</h3>
            <span className="font-mono text-xs text-muted tabular-nums">
              {totalForecast.toLocaleString('vi-VN')} lượt · Hôm nay{' '}
              {todayForecast.toLocaleString('vi-VN')}
            </span>
          </div>
          <p className="text-[11px] text-muted">
            Chỉ tính thẻ đang học và ôn tập (không gồm thẻ mới).
          </p>

          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            role="group"
            aria-label={`Dự báo 14 ngày tới: tổng ${totalForecast.toLocaleString('vi-VN')} lượt ôn, hôm nay ${todayForecast.toLocaleString('vi-VN')} lượt (gồm thẻ quá hạn).`}
            className="block h-auto w-full"
          >
            <line
              x1={padLeft}
              y1={baselineY}
              x2={svgWidth - padRight}
              y2={baselineY}
              stroke="var(--border)"
              strokeWidth={1}
              aria-hidden="true"
            />

            {forecast14d.map((day, idx) => {
              const slotX = padLeft + idx * slotWidth;
              const barX = slotX + (slotWidth - barWidth) / 2;
              const barHeight =
                day.dueCount === 0
                  ? 2
                  : Math.max(4, Math.round((day.dueCount / maxDue) * plotHeight));
              const barY = baselineY - barHeight;
              const isHighlighted =
                hoveredIdx === idx || focusedIdx === idx || pinnedDayKey === day.dayKey;
              const label = formatForecastDetail(day);
              const showXLabel = FORECAST_LABEL_OFFSETS.has(day.offsetDays);
              const isLastOffset = lastOffset !== undefined && day.offsetDays === lastOffset;
              const xTextAnchor =
                day.offsetDays === 0 ? 'start' : isLastOffset ? 'end' : 'middle';
              const xTextPos =
                day.offsetDays === 0
                  ? padLeft
                  : isLastOffset
                    ? svgWidth - padRight
                    : slotX + slotWidth / 2;

              return (
                <g key={day.dayKey}>
                  {isHighlighted ? (
                    <rect
                      x={slotX + 1}
                      y={padTop - 4}
                      width={Math.max(4, slotWidth - 2)}
                      height={plotHeight + 4}
                      rx={4}
                      fill="var(--bg-subtle)"
                      pointerEvents="none"
                      aria-hidden="true"
                    />
                  ) : null}

                  <rect
                    x={barX}
                    y={barY}
                    width={barWidth}
                    height={barHeight}
                    rx={day.dueCount === 0 ? 1 : 2.5}
                    fill={day.dueCount === 0 ? 'var(--border)' : 'var(--accent)'}
                    fillOpacity={day.dueCount === 0 || day.isToday ? 1 : 0.68}
                    pointerEvents="none"
                    aria-hidden="true"
                  />

                  <rect
                    ref={(el) => {
                      barRefs.current[idx] = el;
                    }}
                    x={slotX}
                    y={padTop - 4}
                    width={slotWidth}
                    height={plotHeight + 8}
                    rx={3}
                    fill="transparent"
                    role="button"
                    aria-label={label}
                    aria-pressed={pinnedDayKey === day.dayKey}
                    tabIndex={idx === safeTabStopIdx ? 0 : -1}
                    className="cursor-pointer focus-visible:outline-offset-[1px]"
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
                      if (e.key === 'ArrowLeft') {
                        nextIdx = Math.max(0, idx - 1);
                      } else if (e.key === 'ArrowRight') {
                        nextIdx = Math.min(forecast14d.length - 1, idx + 1);
                      } else if (e.key === 'Home') {
                        nextIdx = 0;
                      } else if (e.key === 'End') {
                        nextIdx = forecast14d.length - 1;
                      }
                      if (nextIdx === null) return;
                      e.preventDefault();
                      setTabStopIdx(nextIdx);
                      barRefs.current[nextIdx]?.focus();
                    }}
                  >
                    <title>{label}</title>
                  </rect>

                  {showXLabel ? (
                    <text
                      x={xTextPos}
                      y={svgHeight - 6}
                      textAnchor={xTextAnchor}
                      fontSize={10}
                      fill="var(--text-secondary)"
                      className="font-mono"
                      aria-hidden="true"
                    >
                      {day.offsetDays === 0 ? 'Hôm nay' : `+${day.offsetDays}`}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>

          <p className="min-h-[1rem] text-[11px] text-muted tabular-nums">
            {activeDay
              ? formatForecastDetail(activeDay)
              : forecast14d.length === 0
                ? 'Chưa có dữ liệu dự báo.'
                : 'Chọn hoặc dùng phím mũi tên để xem chi tiết từng ngày.'}
          </p>
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            {pinAnnouncement}
          </span>
        </div>

        {/* 30-day rating breakdown */}
        <div className="min-w-0 space-y-3 border-t border-line/70 pt-4 lg:col-span-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
          <h3 className="text-xs font-semibold text-ink">
            Tỷ lệ nhớ {rating30d.windowDays} ngày
          </h3>
          <div>
            <p className="font-mono text-2xl font-semibold text-ink tabular-nums">
              {rating30d.accuracyPct !== null ? `${rating30d.accuracyPct}%` : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-muted tabular-nums">
              {rating30d.total > 0
                ? `${rating30d.total.toLocaleString('vi-VN')} lượt đánh giá`
                : 'Chưa có lượt đánh giá'}
            </p>
          </div>

          <StackedBar
            segments={ratingSegments}
            total={rating30d.total}
            ariaLabel={ratingAriaLabel}
          />

          <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {ratingSegments.map((seg) => (
              <li key={seg.key} className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="flex items-center gap-1.5 min-w-0 text-muted">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: seg.fill }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{seg.label}</span>
                </span>
                <span className="font-mono font-medium text-ink tabular-nums">
                  {seg.value.toLocaleString('vi-VN')}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* 5-bucket card distribution */}
        <div className="min-w-0 space-y-3 border-t border-line/70 pt-4 lg:col-span-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
          <h3 className="text-xs font-semibold text-ink">Phân bổ thẻ</h3>
          <div>
            <p className="font-mono text-2xl font-semibold text-ink tabular-nums">
              {distribution.total.toLocaleString('vi-VN')}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Tổng số thẻ hiện có</p>
          </div>

          <StackedBar
            segments={distributionSegments}
            total={distribution.total}
            ariaLabel={distributionAriaLabel}
          />

          <ul className="space-y-1.5 text-xs">
            {distributionSegments.map((seg) => (
              <li key={seg.key} className="flex items-center justify-between gap-2 min-w-0">
                <span className="flex items-center gap-1.5 min-w-0 text-muted">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: seg.fill }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{seg.label}</span>
                </span>
                <span className="font-mono font-medium text-ink tabular-nums">
                  {seg.value.toLocaleString('vi-VN')}
                </span>
              </li>
            ))}
          </ul>

          {distribution.leechCount > 0 ? (
            <p className="flex items-center gap-1.5 rounded-lg border border-again/30 bg-again-soft px-2.5 py-1.5 text-[11px] font-medium text-again tabular-nums">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Khó nhớ (≥8 lần quên): {distribution.leechCount.toLocaleString('vi-VN')} thẻ
              </span>
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
