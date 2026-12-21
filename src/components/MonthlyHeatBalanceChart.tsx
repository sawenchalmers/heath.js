import React, { useMemo, useState } from 'react';
import { MonthlyHeatBalance } from '../services/EnergyApiService';
import { formatDifference } from '../utils/optionComparison';

const POS_COMPONENTS = [
  { key: 'heating',           label: 'Heating',         color: '#7c2d12' },
  { key: 'solar',             label: 'Solar (windows)', color: '#fde047' },
  { key: 'equipment',         label: 'Equipment',       color: '#ef4444' },
  { key: 'lighting',          label: 'Lighting',        color: '#f97316' },
  { key: 'people',            label: 'People',          color: '#fbbf24' },
  { key: 'infiltration_gain', label: 'Infiltration +',  color: '#6ee7b7' },
] as const;

const NEG_COMPONENTS = [
  { key: 'cooling',           label: 'Cooling',         color: '#1d4ed8' },
  { key: 'infiltration_loss', label: 'Infiltration −',  color: '#93c5fd' },
] as const;

const ALL_COMPONENTS = [...POS_COMPONENTS, ...NEG_COMPONENTS];

/** The compared option's bars are drawn in the same colours, this much paler (#184). */
const COMPARED_BAR_OPACITY = 0.4;

// The hover card's layout in px, set explicitly so its box (which clips what overflows) is computed to fit it.
const CARD_LINE_HEIGHT = 14;
const CARD_ROW_GAP = 3;
const CARD_TITLE_GAP = 5;
const CARD_PADDING_Y = 7 + 6;
const CARD_BORDER_Y = 2;
const CARD_BOX_ROOM = 2;

/** Height above a month's bars for the two labels naming them when comparing (#184). */
const LABEL_ROOM = 24;
/** The longest option name a bar label shows in full. */
const LABEL_NAME_LENGTH = 24;

/** The hover card's height for `rowCount` rows (a header row when comparing counts as one). */
const cardHeight = (rowCount: number) =>
  CARD_BORDER_Y + CARD_PADDING_Y + CARD_LINE_HEIGHT + CARD_TITLE_GAP
  + rowCount * CARD_LINE_HEIGHT + Math.max(0, rowCount - 1) * CARD_ROW_GAP;

interface Props {
  data: MonthlyHeatBalance;
  /** Another design option's heat balance, drawn as a paler bar beside each month's bar (#184). */
  comparedData?: MonthlyHeatBalance;
  /** The compared option's name, for the bar labels and the hover card. */
  comparedName?: string;
  /** The open option's name, for the bar labels and the hover card. */
  currentName?: string;
  /** With `comparedData`: one bar per month of each part's difference, the compared option minus the open one (#184). */
  deltaMode?: boolean;
}

type Segment = { key: string; label: string; color: string; from: number; to: number; value: number };

/** One component's value in a month, 0 when the balance doesn't have it. */
const valueOf = (data: MonthlyHeatBalance, key: string, month: number): number =>
  (data as unknown as Record<string, number[]>)[key]?.[month] ?? 0;

/** Each month's gains stacked upwards and losses downwards, with the stacks' top and bottom. */
const stackMonths = (data: MonthlyHeatBalance, monthCount: number) =>
  Array.from({ length: monthCount }, (_, mi) => {
    let posTop = 0;
    const posSegs: Segment[] = [];
    for (const c of POS_COMPONENTS) {
      const v = valueOf(data, c.key, mi);
      if (v > 0.0001) {
        posSegs.push({ ...c, from: posTop, to: posTop + v, value: v });
        posTop += v;
      }
    }
    let negBot = 0;
    const negSegs: Segment[] = [];
    for (const c of NEG_COMPONENTS) {
      const v = valueOf(data, c.key, mi);
      if (v > 0.0001) {
        negSegs.push({ ...c, from: negBot, to: negBot - v, value: v });
        negBot -= v;
      }
    }
    return { posSegs, negSegs, posTop, negBot };
  });

/**
 * Each month's differences, the compared option minus the open one: each part stacks upwards when it's larger in the
 * compared option and downwards when it's smaller, gains and losses alike (e.g. more cooling stacks upwards), so the
 * bars read like the hover card and the figure cards. The bar's total is not the change in the net balance.
 */
const stackDeltaMonths = (data: MonthlyHeatBalance, comparedData: MonthlyHeatBalance, monthCount: number) =>
  Array.from({ length: monthCount }, (_, mi) => {
    let posTop = 0, negBot = 0;
    const posSegs: Segment[] = [], negSegs: Segment[] = [];
    for (const c of ALL_COMPONENTS) {
      const change = valueOf(comparedData, c.key, mi) - valueOf(data, c.key, mi);
      if (change > 0.0001) {
        posSegs.push({ ...c, from: posTop, to: posTop + change, value: change });
        posTop += change;
      } else if (change < -0.0001) {
        negSegs.push({ ...c, from: negBot, to: negBot + change, value: change });
        negBot += change;
      }
    }
    return { posSegs, negSegs, posTop, negBot };
  });

export const MonthlyHeatBalanceChart: React.FC<Props> = ({ data, comparedData, comparedName, currentName, deltaMode = false }) => {
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const MONTHS = data.months ?? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const n = MONTHS.length;

  // SVG layout
  const W = 560, H = 280;
  // Comparing side by side (paired bars) or as differences (one Δ bar per month).
  const deltaVisible = Boolean(comparedData && deltaMode);
  const paired = Boolean(comparedData && !deltaMode);
  // Paired, the top margin leaves room for the labels that name the two bars.
  const ml = 50, mr = 16, mt = paired ? 16 + LABEL_ROOM : 16, mb = 76;
  const pw = W - ml - mr;
  const ph = H - mt - mb;

  const monthData = useMemo(
    () => deltaVisible ? stackDeltaMonths(data, comparedData!, n) : stackMonths(data, n),
    [data, comparedData, deltaVisible, n]);
  const comparedMonthData = useMemo(() => paired ? stackMonths(comparedData!, n) : null, [comparedData, paired, n]);
  const allMonths = comparedMonthData ? [...monthData, ...comparedMonthData] : monthData;

  const maxPos = Math.max(0.5, ...allMonths.map(d => d.posTop));
  const minNeg = Math.min(-0.5, ...allMonths.map(d => d.negBot));
  const span = maxPos - minNeg;
  const rawStep = span / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const tickStep = mag * ([1, 2, 5, 10].find(x => x * mag >= rawStep) ?? 10);
  const yMax = Math.ceil(maxPos / tickStep) * tickStep;
  const yMin = Math.floor(minNeg / tickStep) * tickStep;
  const yScale = (v: number) => mt + ph * (1 - (v - yMin) / (yMax - yMin));

  const colW = pw / n;
  // With a compared option, two narrower bars per month: this option's on the left, the other's on the right.
  const barW = comparedMonthData ? colW * 0.36 : colW * 0.62;
  const barGap = 1.5;
  const cx = (i: number) => ml + (i + 0.5) * colW;
  const barX = (i: number, compared: boolean) =>
    !comparedMonthData ? cx(i) - barW / 2 : compared ? cx(i) + barGap / 2 : cx(i) - barW - barGap / 2;

  const ticks: number[] = [];
  for (let t = yMin; t <= yMax + tickStep * 0.01; t = parseFloat((t + tickStep).toFixed(10)))
    ticks.push(parseFloat(t.toFixed(6)));

  const visibleComponents = ALL_COMPONENTS.filter(
    c => MONTHS.some((_, mi) => valueOf(data, c.key, mi) > 0.001 || (comparedData && valueOf(comparedData, c.key, mi) > 0.001))
  );

  // Comparing, the first month where both options have bars gets labels naming them; the rest follow the same order.
  const hasBar = (d: (typeof monthData)[number]) => d.posSegs.length > 0 || d.negSegs.length > 0;
  const labelledMonth = comparedMonthData ? monthData.findIndex((d, mi) => hasBar(d) && hasBar(comparedMonthData[mi])) : -1;
  /** An option's name for a bar label, cut short with an ellipsis when long. */
  const labelName = (name: string) => name.length > LABEL_NAME_LENGTH ? `${name.slice(0, LABEL_NAME_LENGTH - 1)}…` : name;

  // Build tooltip content + position for hovered month
  const tooltipWidth = paired ? 250 : 162;
  const tooltip = useMemo(() => {
    if (hoveredMonth === null) return null;
    const d = monthData[hoveredMonth];
    const rows = visibleComponents
      .map(c => ({
        label: c.label,
        color: c.color,
        value: valueOf(data, c.key, hoveredMonth),
        other: comparedData ? valueOf(comparedData, c.key, hoveredMonth) : undefined,
      }))
      .filter(r => r.value > 0.0001 || (r.other ?? 0) > 0.0001);
    const tooltipH = cardHeight(rows.length + (paired ? 1 : 0));
    const top = Math.max(d.posTop, comparedMonthData?.[hoveredMonth].posTop ?? 0);
    // Prefer above the tallest stack; clamp to SVG bounds
    const ty = Math.max(mt + 2,
      Math.min(yScale(top) - tooltipH - 8, H - mb - tooltipH - 2));
    let tx = cx(hoveredMonth) - tooltipWidth / 2;
    tx = Math.max(ml, Math.min(W - mr - tooltipWidth, tx));
    return { tx, ty, tooltipH, rows };
  }, [hoveredMonth, monthData, comparedMonthData, paired]); // eslint-disable-line react-hooks/exhaustive-deps

  /** One month's stacked bar, the open option's or, paler, the compared option's. */
  const renderBar = (d: (typeof monthData)[number], mi: number, compared: boolean, hovered: boolean) => {
    const opacity = compared ? COMPARED_BAR_OPACITY : hovered ? 1 : 0.85;
    const segment = (s: Segment, y1: number, y2: number) => {
      const h = Math.max(0, y2 - y1);
      return h > 0.5 ? (
        <rect key={s.key} x={barX(mi, compared)} y={y1} width={barW} height={h} fill={s.color} opacity={opacity} />
      ) : null;
    };
    return (
      <g key={compared ? 'compared' : 'current'}>
        {d.posSegs.map(s => segment(s, yScale(s.to), yScale(s.from)))}
        {d.negSegs.map(s => segment(s, yScale(s.from), yScale(s.to)))}
      </g>
    );
  };

  const cellStyle: React.CSSProperties = { color: '#e2e8f0', fontWeight: 600, whiteSpace: 'nowrap', textAlign: 'right' };

  return (
    <div className="w-full select-none">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={{ overflow: 'visible' }}>

        {/* Grid + Y-axis */}
        {ticks.map(t => {
          const y = yScale(t);
          const isZero = Math.abs(t) < 0.001;
          return (
            <g key={t}>
              <line x1={ml} x2={W - mr} y1={y} y2={y}
                stroke={isZero ? '#4b5563' : '#1e293b'}
                strokeWidth={isZero ? 1 : 0.5} />
              <text x={ml - 5} y={y + 3.5} textAnchor="end" fontSize={9} fill="#9ca3af">
                {Math.abs(t) < 0.05 ? '0' : t.toFixed(t < 10 && t > -10 ? 1 : 0)}
              </text>
            </g>
          );
        })}
        <text transform={`translate(11,${mt + ph / 2}) rotate(-90)`}
          textAnchor="middle" fontSize={9} fill="#6b7280">{deltaVisible ? 'Δ kWh/m²' : 'kWh/m²'}</text>

        {/* Bars */}
        {monthData.map((d, mi) => {
          const hovered = hoveredMonth === mi;
          return (
            <g key={mi}>
              {hovered && (
                <rect x={ml + mi * colW + 1} y={mt} width={colW - 2} height={ph}
                  fill="white" fillOpacity={0.05} rx={2} />
              )}
              {renderBar(d, mi, false, hovered)}
              {comparedMonthData && renderBar(comparedMonthData[mi], mi, true, hovered)}

              {/* Month label — single set only */}
              <text x={cx(mi)} y={yScale(yMin) + 15}
                textAnchor="middle"
                fontSize={10} fontWeight={hovered ? '600' : '400'}
                fill={hovered ? '#e5e7eb' : '#6b7280'}>
                {MONTHS[mi]}
              </text>

              {/* Invisible hover target covering full column */}
              <rect x={ml + mi * colW} y={mt} width={colW} height={ph + 18}
                fill="transparent" style={{ cursor: 'default' }}
                onMouseEnter={() => setHoveredMonth(mi)}
                onMouseLeave={() => setHoveredMonth(null)} />
            </g>
          );
        })}

        {/* Labels naming the two bars, on the first month that has both, in the space above the plot */}
        {comparedMonthData && labelledMonth >= 0 && (() => {
          const barTop = (d: (typeof monthData)[number]) => yScale(Math.max(0, d.posTop));
          const currentTop = barTop(monthData[labelledMonth]);
          const comparedTop = barTop(comparedMonthData[labelledMonth]);
          const currentX = barX(labelledMonth, false) + barW / 2;
          const comparedX = barX(labelledMonth, true) + barW / 2;
          const label = (x: number, top: number, y: number, text: string) => (
            <g>
              <line x1={x} x2={x} y1={top - 1} y2={y} stroke="#6b7280" strokeWidth={0.75} />
              <text x={x + 3} y={y} fontSize={9} fill="#9ca3af">{text}</text>
            </g>
          );
          return (
            <g pointerEvents="none">
              {label(currentX, currentTop, mt - LABEL_ROOM + 9, labelName(currentName || 'The open option'))}
              {label(comparedX, comparedTop, mt - 6, labelName(comparedName || 'Compared option'))}
            </g>
          );
        })()}

        {/* Hover tooltip */}
        {tooltip && hoveredMonth !== null && (
          <foreignObject x={tooltip.tx} y={tooltip.ty}
            width={tooltipWidth} height={tooltip.tooltipH + CARD_BOX_ROOM}
            style={{ pointerEvents: 'none' }}>
            <div style={{
              background: '#1a2234',
              border: '1px solid #2d3f57',
              borderRadius: '7px',
              padding: '7px 10px 6px',
              fontSize: '10px',
              lineHeight: `${CARD_LINE_HEIGHT}px`,
              fontFamily: 'ui-sans-serif,system-ui,sans-serif',
            }}>
              <div style={{ color: '#f1f5f9', fontWeight: 700, marginBottom: `${CARD_TITLE_GAP}px`, fontSize: '11px' }}>
                {MONTHS[hoveredMonth]} <span style={{ color: '#64748b', fontWeight: 400, fontSize: '10px' }}>{deltaVisible ? 'Δ kWh/m²' : 'kWh/m²'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: paired ? '1fr auto auto auto' : '1fr auto', columnGap: '8px', rowGap: `${CARD_ROW_GAP}px`, alignItems: 'center' }}>
                {paired && (
                  <>
                    <span />
                    <span style={{ color: '#94a3b8', textAlign: 'right', maxWidth: '60px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentName}</span>
                    <span style={{ color: '#94a3b8', textAlign: 'right', maxWidth: '60px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{comparedName}</span>
                    <span style={{ color: '#94a3b8', textAlign: 'right' }}>Δ</span>
                  </>
                )}
                {tooltip.rows.map(r => (
                  <React.Fragment key={r.label}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#94a3b8' }}>
                      <span style={{
                        display: 'inline-block', width: '8px', height: '8px',
                        borderRadius: '2px', background: r.color, flexShrink: 0,
                      }} />
                      {r.label}
                    </span>
                    <span style={cellStyle}>{deltaVisible ? formatDifference(r.other!, r.value) : r.value.toFixed(1)}</span>
                    {paired && r.other !== undefined && (
                      <>
                        <span style={cellStyle}>{r.other.toFixed(1)}</span>
                        <span style={cellStyle}>{formatDifference(r.other, r.value)}</span>
                      </>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </foreignObject>
        )}

        {/* Legend */}
        {visibleComponents.map((c, i) => {
          const cols = 4;
          const lx = ml + (i % cols) * 128;
          const ly = H - mb + 30 + Math.floor(i / cols) * 16;
          return (
            <g key={c.key}>
              <rect x={lx} y={ly - 8} width={10} height={9} fill={c.color} rx={1.5} />
              <text x={lx + 14} y={ly} fontSize={9} fill="#9ca3af">{c.label}</text>
            </g>
          );
        })}

      </svg>
    </div>
  );
};
