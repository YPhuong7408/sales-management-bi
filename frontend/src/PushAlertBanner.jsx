import { formatSourceLabel } from './sourceLabel.mjs';
import {analyticsView} from './AnalyticsView.jsx';
import React, { useEffect, useState } from 'react';
import { IconArrowRight, IconBell, IconClose, IconSparkles } from './components/Icons.jsx';
import { StatusBadge } from './components/UiPrimitives.jsx';

export default function PushAlertBanner({ user, onOpenAssistant }) {
  const [data, setData] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/alerts/push?source='+(analyticsView==='live'?'auto':analyticsView), { credentials: 'same-origin', signal: controller.signal })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((result) => {
        if (result && !controller.signal.aborted) setData(result);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [user.id, user.role]);

  if (dismissed || !data || !data.notifications?.length) return null;

  return (
    <section className="push-alert-banner" role="region" aria-label="Thông báo đề xuất nhập hàng chủ động">
      <div className="panel-title-row" style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <IconBell size={17} />
          <strong>Đề xuất tồn kho &amp; mùa lễ chủ động</strong>
          <StatusBadge tone="info">{formatSourceLabel(data.sourceLabel)}</StatusBadge>
        </div>
        <div className="warehouse-actions" style={{ margin: 0 }}>
          <a href="#/inventory?smart=1" className="btn-secondary btn-sm">
            Cảnh báo 3 chế độ <IconArrowRight size={13} />
          </a>
          {onOpenAssistant && (
            <button type="button" className="btn-secondary btn-sm" onClick={onOpenAssistant}>
              <IconSparkles size={14} /> Hỏi Trợ lý
            </button>
          )}
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setDismissed(true)}
            aria-label="Ẩn thông báo đề xuất"
          >
            <IconClose size={14} />
          </button>
        </div>
      </div>
      <ul className="push-alert-list">
        {data.notifications.slice(0, 3).map((n) => (
          <li key={n.id} className={`push-item push-${n.severity}`}>
            <strong>{n.title}</strong> — {n.message}
            {n.suggestedProducts?.length > 0 && (
              <div className="muted" style={{ marginTop: 3, fontSize: 12 }}>
                Gợi ý ưu tiên: {n.suggestedProducts.join(' · ')}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
