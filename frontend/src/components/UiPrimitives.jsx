import React from 'react';
import { IconAlertTriangle, IconBox, IconCheckCircle } from './Icons.jsx';

export function StatusBadge({ tone = 'neutral', children, dot = false }) {
  return (
    <span className={`ui-badge ui-badge-${tone}`}>
      {dot && <span className="ui-badge-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function SkeletonKpiGrid({ count = 4 }) {
  return (
    <div className="kpi-grid" aria-busy="true" aria-label="Đang tải chỉ số tổng quan">
      {Array.from({ length: count }).map((_, i) => (
        <div className="kpi-card skeleton-card" key={i}>
          <div className="skeleton-line w-40" />
          <div className="skeleton-line h-lg w-70" />
          <div className="skeleton-line w-60" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5, cols = 5 }) {
  return (
    <div className="skeleton-table" aria-busy="true" aria-label="Đang tải bảng dữ liệu">
      {Array.from({ length: rows }).map((_, r) => (
        <div className="skeleton-row" key={r}>
          {Array.from({ length: cols }).map((__, c) => (
            <div className="skeleton-line" key={c} style={{ width: `${55 + ((r * 13 + c * 19) % 35)}%` }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyStateCard({ title, description, action, compact = false }) {
  return (
    <div className={`ui-empty ${compact ? 'ui-empty-compact' : ''}`} role="status">
      <div className="ui-empty-icon" aria-hidden="true">
        <IconBox size={compact ? 20 : 26} />
      </div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action && <div className="ui-empty-action">{action}</div>}
    </div>
  );
}

export function InlineAlert({ tone = 'error', title, children, action }) {
  const Icon = tone === 'success' ? IconCheckCircle : IconAlertTriangle;
  return (
    <div className={`ui-alert ui-alert-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="ui-alert-icon"><Icon size={17} /></span>
      <div className="ui-alert-body">
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
      {action && <div className="ui-alert-action">{action}</div>}
    </div>
  );
}
