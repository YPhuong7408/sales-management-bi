import React, { useMemo, useState } from 'react';
import { EmptyStateCard } from './UiPrimitives.jsx';

const moneyFull = (v) =>
  Number(v || 0).toLocaleString('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });

const numFmt = (v) => Number(v || 0).toLocaleString('vi-VN');

export function formatCompactVnd(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n === 0) return '0 đ';
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ`;
  if (abs >= 1e6) return `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`;
  if (abs >= 1e3) return `${(n / 1e3).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} k`;
  return `${Math.round(n)} đ`;
}

export function Sparkline({ values = [], color = '#0b6bcb' }) {
  const nums = values.map((v) => Number(v) || 0);
  if (nums.length < 2 || nums.every((n) => n === 0)) return null;
  const max = Math.max(...nums);
  const min = Math.min(...nums);
  const range = Math.max(max - min, 1);
  const w = 72;
  const h = 24;
  const pts = nums
    .map((n, i) => `${((i / (nums.length - 1)) * w).toFixed(1)},${(h - 2 - ((n - min) / range) * (h - 4)).toFixed(1)}`)
    .join(' ');
  return (
    <svg className="sparkline-svg" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function RevenueTrendChart({ rows = [], emptyText = 'Chưa có đơn hoàn thành trong khoảng thời gian đã chọn.' }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const normalized = useMemo(
    () =>
      rows.map((r) => ({
        period: String(r.period ?? ''),
        revenue: Number(r.revenue ?? 0),
        orders: Number(r.orders ?? 0),
      })),
    [rows]
  );

  const hasValue = normalized.some((r) => r.revenue > 0);
  if (!normalized.length || !hasValue) {
    return <EmptyStateCard compact title="Chưa có dữ liệu doanh thu" description={emptyText} />;
  }

  const width = 760;
  const height = 248;
  const pad = { top: 22, right: 20, bottom: 34, left: 66 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(...normalized.map((r) => r.revenue), 1);
  const peakIdx = normalized.reduce((best, r, i) => (r.revenue > normalized[best].revenue ? i : best), 0);

  const xAt = (i) =>
    normalized.length === 1 ? pad.left + plotW / 2 : pad.left + (i * plotW) / (normalized.length - 1);
  const yAt = (v) => pad.top + plotH - (v / maxVal) * plotH;

  const linePoints = normalized.map((r, i) => `${xAt(i).toFixed(1)},${yAt(r.revenue).toFixed(1)}`).join(' ');
  const areaPath =
    normalized.length > 1
      ? `M ${xAt(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} ` +
        normalized.map((r, i) => `L ${xAt(i).toFixed(1)} ${yAt(r.revenue).toFixed(1)}`).join(' ') +
        ` L ${xAt(normalized.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';

  const tickCount = 3;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => (maxVal * i) / tickCount);
  const xLabelStep = Math.max(1, Math.ceil(normalized.length / 7));

  const active = hoverIdx != null ? normalized[hoverIdx] : null;
  const bandW = plotW / Math.max(normalized.length, 1);

  return (
    <div className="chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      {active && (
        <div className="chart-tooltip" role="status">
          <strong>Kỳ {active.period}</strong>
          <div className="chart-tooltip-val">{moneyFull(active.revenue)}</div>
          <div>
            {numFmt(active.orders)} đơn · TB{' '}
            {active.orders > 0 ? formatCompactVnd(active.revenue / active.orders) : '0 đ'}
          </div>
        </div>
      )}

      <svg
        className="chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Biểu đồ xu hướng doanh thu đơn hoàn thành theo thời gian"
      >
        <defs>
          <linearGradient id="revAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0b6bcb" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0b6bcb" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((val, idx) => {
          const y = yAt(val);
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                y1={y}
                x2={width - pad.right}
                y2={y}
                stroke={idx === 0 ? '#c6d4e3' : '#e9eff6'}
                strokeDasharray={idx === 0 ? undefined : '3 3'}
              />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#647b93">
                {formatCompactVnd(val)}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#revAreaFill)" />}

        {normalized.length > 1 ? (
          <polyline
            points={linePoints}
            fill="none"
            stroke="#0b6bcb"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <rect
            x={xAt(0) - 18}
            y={yAt(normalized[0].revenue)}
            width="36"
            height={pad.top + plotH - yAt(normalized[0].revenue)}
            rx="4"
            fill="#0b6bcb"
          />
        )}

        {hoverIdx != null && (
          <line
            x1={xAt(hoverIdx)}
            y1={pad.top}
            x2={xAt(hoverIdx)}
            y2={pad.top + plotH}
            stroke="#0a3f78"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {normalized.map((r, i) => {
          const cx = xAt(i);
          const cy = yAt(r.revenue);
          const isHover = hoverIdx === i;
          const isPeak = i === peakIdx && normalized.length > 2;
          const showDot = isHover || isPeak || normalized.length <= 16;
          return (
            <g key={r.period}>
              {showDot && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHover ? 5 : isPeak ? 4 : 2.8}
                  fill={isHover || isPeak ? '#0a3f78' : '#ffffff'}
                  stroke="#0b6bcb"
                  strokeWidth="2"
                />
              )}
              <rect
                x={Math.max(pad.left, cx - bandW / 2)}
                y={pad.top}
                width={Math.max(bandW, 12)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            </g>
          );
        })}

        {normalized.map((r, i) => {
          if (i !== 0 && i !== normalized.length - 1 && i % xLabelStep !== 0) return null;
          return (
            <text
              key={`lbl-${r.period}`}
              x={xAt(i)}
              y={height - 10}
              textAnchor={i === 0 ? 'start' : i === normalized.length - 1 ? 'end' : 'middle'}
              fontSize="11"
              fill="#647b93"
            >
              {r.period}
            </text>
          );
        })}
      </svg>

      <div className="chart-legend-inline">
        <span>
          <span className="chart-legend-dot" style={{ background: '#0b6bcb' }} />
          Doanh thu hoàn thành
        </span>
        {normalized.length > 2 && (
          <span>
            <span className="chart-legend-dot" style={{ background: '#0a3f78' }} />
            Đỉnh kỳ: <strong>{normalized[peakIdx].period}</strong> ({formatCompactVnd(normalized[peakIdx].revenue)})
          </span>
        )}
      </div>
    </div>
  );
}

const STATUS_COLORS = {
  Completed: '#157347',
  Processing: '#0b6bcb',
  Draft: '#8fa3b8',
  Cancelled: '#b4232c',
};

export function OrderStatusDonutChart({ rows = [], labels = {} }) {
  const items = rows
    .map((r) => ({
      status: r.status,
      label: labels[r.status] || r.status,
      count: Number(r.count || 0),
      color: STATUS_COLORS[r.status] || '#647b93',
    }))
    .filter((r) => r.count > 0);

  const total = items.reduce((sum, r) => sum + r.count, 0);
  if (!total) {
    return (
      <EmptyStateCard
        compact
        title="Chưa có đơn hàng"
        description="Không có đơn hàng được tạo trong khoảng thời gian đã chọn."
      />
    );
  }

  const size = 156;
  const stroke = 20;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = items.map((item) => {
    const frac = item.count / total;
    const dash = frac * circumference;
    const seg = { ...item, dash, offset, pct: (frac * 100).toFixed(1) };
    offset += dash;
    return seg;
  });

  return (
    <div className="donut-layout">
      <div className="donut-svg-wrap">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Tỷ trọng trạng thái đơn hàng">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#eef3f8" strokeWidth={stroke} />
          {segments.map((seg) => (
            <circle
              key={seg.status}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={stroke}
              strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
              strokeDashoffset={-seg.offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          ))}
        </svg>
        <div className="donut-center">
          <strong>{numFmt(total)}</strong>
          <span>tổng đơn</span>
        </div>
      </div>

      <ul className="donut-legend">
        {segments.map((seg) => (
          <li key={seg.status}>
            <span className="donut-legend-left">
              <span className="chart-legend-dot" style={{ background: seg.color, marginRight: 0 }} />
              <span>{seg.label}</span>
            </span>
            <span className="donut-legend-val">
              {numFmt(seg.count)} <span className="muted">({seg.pct}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HorizontalRankChart({
  rows = [],
  formatValue = numFmt,
  showShare = false,
  accentColor = '#0b6bcb',
  emptyText = 'Chưa có dữ liệu trong khoảng thời gian đã chọn.',
}) {
  if (!rows.length) {
    return <EmptyStateCard compact title="Chưa có dữ liệu xếp hạng" description={emptyText} />;
  }

  const max = Math.max(...rows.map((r) => Number(r.value || 0)), 1);
  const total = rows.reduce((sum, r) => sum + Number(r.value || 0), 0);

  return (
    <ol className="rank-list">
      {rows.map((row, idx) => {
        const val = Number(row.value || 0);
        const widthPct = max > 0 ? Math.max(val > 0 ? 3 : 0, (val / max) * 100) : 0;
        const sharePct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
        return (
          <li key={`${row.name}-${idx}`}>
            <div className="rank-item-head">
              <span className="rank-item-name">
                <span className={`rank-index ${idx < 3 ? 'top' : ''}`}>{idx + 1}</span>
                <span>
                  {row.name}
                  {row.sub && <span className="muted"> · {row.sub}</span>}
                </span>
              </span>
              <span className="rank-item-val">
                {formatValue(val, row)}
                {showShare && total > 0 && <span className="rank-item-pct">({sharePct}%)</span>}
              </span>
            </div>
            <div className="dash-track">
              <span style={{ width: `${widthPct}%`, background: accentColor }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function YearComparisonChart({ rows = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (!rows.length) return null;

  const width = 760;
  const height = 220;
  const pad = { top: 20, right: 16, bottom: 32, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const normalized = rows.map((r) => ({
    month: r.month,
    prior: Number(r.prior) / 100,
    current: Number(r.current) / 100,
  }));

  const maxVal = Math.max(...normalized.flatMap((r) => [r.prior, r.current]), 1);
  const groupW = plotW / normalized.length;
  const barW = Math.min(20, Math.max(8, (groupW - 14) / 2));
  const yAt = (v) => pad.top + plotH - (v / maxVal) * plotH;
  const active = hoverIdx != null ? normalized[hoverIdx] : null;

  return (
    <div className="chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      {active && (
        <div className="chart-tooltip" role="status">
          <strong>Tháng {active.month}</strong>
          <div>2025: {moneyFull(active.prior)}</div>
          <div className="chart-tooltip-val">2026: {moneyFull(active.current)}</div>
        </div>
      )}
      <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Biểu đồ so sánh doanh thu 2025 và 2026">
        {[0, 0.5, 1].map((frac, idx) => {
          const val = maxVal * frac;
          const y = yAt(val);
          return (
            <g key={idx}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke={idx === 0 ? '#c6d4e3' : '#e9eff6'} />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#647b93">
                {formatCompactVnd(val)}
              </text>
            </g>
          );
        })}
        {normalized.map((r, i) => {
          const cx = pad.left + i * groupW + groupW / 2;
          const hPrior = pad.top + plotH - yAt(r.prior);
          const hCurr = pad.top + plotH - yAt(r.current);
          return (
            <g key={r.month} onMouseEnter={() => setHoverIdx(i)}>
              <rect x={cx - barW - 2} y={yAt(r.prior)} width={barW} height={Math.max(1, hPrior)} rx="3" fill="#9fb6cd" />
              <rect x={cx + 2} y={yAt(r.current)} width={barW} height={Math.max(1, hCurr)} rx="3" fill="#0b6bcb" />
              <text x={cx} y={height - 10} textAnchor="middle" fontSize="11" fill="#647b93">
                T{r.month}
              </text>
              <rect x={pad.left + i * groupW} y={pad.top} width={groupW} height={plotH} fill="transparent" />
            </g>
          );
        })}
      </svg>
      <div className="chart-legend-inline">
        <span><span className="chart-legend-dot" style={{ background: '#9fb6cd' }} />Năm 2025</span>
        <span><span className="chart-legend-dot" style={{ background: '#0b6bcb' }} />Năm 2026</span>
      </div>
    </div>
  );
}

export function DualLineChart({ rows = [], emptyText = 'Chưa có dữ liệu theo tháng trong Data Warehouse.' }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const items = rows.map((r) => ({
    period: String(r.period ?? ''),
    revenue: Number(r.revenue ?? 0),
    profit: Number(r.profit ?? 0),
    orders: Number(r.orders ?? 0),
  }));
  if (!items.length || items.every((r) => r.revenue === 0 && r.profit === 0)) {
    return <EmptyStateCard compact title="Chưa có dữ liệu xu hướng" description={emptyText} />;
  }
  const width = 760;
  const height = 252;
  const pad = { top: 22, right: 20, bottom: 34, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const maxVal = Math.max(...items.map((r) => Math.max(r.revenue, r.profit)), 1);
  const xAt = (i) => (items.length === 1 ? pad.left + plotW / 2 : pad.left + (i * plotW) / (items.length - 1));
  const yAt = (v) => pad.top + plotH - (v / maxVal) * plotH;
  const revPts = items.map((r, i) => `${xAt(i).toFixed(1)},${yAt(r.revenue).toFixed(1)}`).join(' ');
  const profPts = items.map((r, i) => `${xAt(i).toFixed(1)},${yAt(r.profit).toFixed(1)}`).join(' ');
  const step = Math.max(1, Math.ceil(items.length / 8));
  const active = hoverIdx != null ? items[hoverIdx] : null;
  const bandW = plotW / Math.max(items.length, 1);

  return (
    <div className="chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      {active && (
        <div className="chart-tooltip" role="status">
          <strong>Tháng {active.period}</strong>
          <div className="chart-tooltip-val">Doanh thu: {moneyFull(active.revenue)}</div>
          <div>Lợi nhuận gộp: {moneyFull(active.profit)}</div>
          <div>
            Biên LN: {active.revenue > 0 ? ((active.profit / active.revenue) * 100).toFixed(1) : '0.0'}% ·{' '}
            {numFmt(active.orders)} đơn
          </div>
        </div>
      )}
      <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Xu hướng doanh thu và lợi nhuận gộp">
        {[0, 0.33, 0.66, 1].map((f, idx) => {
          const val = maxVal * f;
          const y = yAt(val);
          return (
            <g key={idx}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke={idx === 0 ? '#c6d4e3' : '#e9eff6'} strokeDasharray={idx === 0 ? undefined : '3 3'} />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#647b93">{formatCompactVnd(val)}</text>
            </g>
          );
        })}
        <polyline points={revPts} fill="none" stroke="#0b6bcb" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <polyline points={profPts} fill="none" stroke="#157347" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        {hoverIdx != null && <line x1={xAt(hoverIdx)} y1={pad.top} x2={xAt(hoverIdx)} y2={pad.top + plotH} stroke="#647b93" strokeDasharray="3 3" />}
        {items.map((r, i) => (
          <g key={r.period}>
            {(hoverIdx === i || items.length <= 14) && (
              <>
                <circle cx={xAt(i)} cy={yAt(r.revenue)} r={hoverIdx === i ? 4.5 : 2.8} fill="#0b6bcb" />
                <circle cx={xAt(i)} cy={yAt(r.profit)} r={hoverIdx === i ? 4.5 : 2.8} fill="#157347" />
              </>
            )}
            <rect x={Math.max(pad.left, xAt(i) - bandW / 2)} y={pad.top} width={Math.max(bandW, 12)} height={plotH} fill="transparent" onMouseEnter={() => setHoverIdx(i)} />
            {(i === 0 || i === items.length - 1 || i % step === 0) && (
              <text x={xAt(i)} y={height - 10} textAnchor={i === 0 ? 'start' : i === items.length - 1 ? 'end' : 'middle'} fontSize="11" fill="#647b93">
                {r.period}
              </text>
            )}
          </g>
        ))}
      </svg>
      <div className="chart-legend-inline">
        <span><span className="chart-legend-dot" style={{ background: '#0b6bcb' }} />Doanh thu thuần</span>
        <span><span className="chart-legend-dot" style={{ background: '#157347' }} />Lợi nhuận gộp</span>
      </div>
    </div>
  );
}

export function VerticalBarChart({ rows = [], valueKey = 'orders', labelKey = 'hour', labelSuffix = 'h', emptyText = 'Chưa có dữ liệu.' }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (!rows.length) return <EmptyStateCard compact title="Chưa có dữ liệu" description={emptyText} />;
  const width = 680;
  const height = 220;
  const pad = { top: 20, right: 16, bottom: 32, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const maxVal = Math.max(...rows.map((r) => Number(r[valueKey] || 0)), 1);
  const slotW = plotW / rows.length;
  const barW = Math.min(28, Math.max(10, slotW - 8));
  const yAt = (v) => pad.top + plotH - (v / maxVal) * plotH;
  const active = hoverIdx != null ? rows[hoverIdx] : null;

  return (
    <div className="chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      {active && (
        <div className="chart-tooltip" role="status">
          <strong>Khung giờ {active[labelKey]}{labelSuffix}</strong>
          <div className="chart-tooltip-val">{numFmt(active[valueKey])} đơn</div>
          {active.revenue != null && <div>Doanh thu: {moneyFull(active.revenue)}</div>}
        </div>
      )}
      <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Biểu đồ phân bổ theo khung giờ">
        {[0, 0.5, 1].map((f, idx) => {
          const val = Math.round(maxVal * f);
          const y = yAt(val);
          return (
            <g key={idx}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke={idx === 0 ? '#c6d4e3' : '#e9eff6'} />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#647b93">{numFmt(val)}</text>
            </g>
          );
        })}
        {rows.map((r, i) => {
          const val = Number(r[valueKey] || 0);
          const cx = pad.left + i * slotW + slotW / 2;
          const h = Math.max(2, pad.top + plotH - yAt(val));
          const isPeak = val >= maxVal * 0.85;
          return (
            <g key={r[labelKey]} onMouseEnter={() => setHoverIdx(i)}>
              <rect
                x={cx - barW / 2}
                y={yAt(val)}
                width={barW}
                height={h}
                rx="4"
                fill={hoverIdx === i ? '#0a3f78' : isPeak ? '#0b6bcb' : '#6ea8df'}
              />
              <text x={cx} y={height - 10} textAnchor="middle" fontSize="11" fill="#647b93">
                {r[labelKey]}{labelSuffix}
              </text>
              <rect x={pad.left + i * slotW} y={pad.top} width={slotW} height={plotH} fill="transparent" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
