import React from 'react';

// Keep a tab's filter and data source together, including CSV and subreports.
const views = new Map([
  ['sales25', {label:'Bán hàng và kho · 25 tháng',from:'2024-12-01',to:'2026-12-21'}],
  ['history24', {label:'Kho và bán hàng · 24 tháng',from:'2024-12-01',to:'2026-11-30'}],
  ['live', {label:'Vận hành hiện tại'}],
]);
const enabled = import.meta.env.DEV && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const saved = enabled && localStorage.getItem('bi.view');
const selected = views.has(saved) ? saved : 'sales25';
export const analyticsView = enabled ? selected : 'live';
export const range = enabled && views.get(selected).from ? views.get(selected) : null;
export const analyticsPath = path => enabled
  ? path.replace(/^\/api\/(dashboard|reports)/, '$&/view/' + selected)
  : path;

export function AnalyticsView() {
  if (!enabled) return null;
  return <div className="filter-bar">
    <label>Nguồn báo cáo
      <select value={selected} onChange={event=>{
        localStorage.setItem('bi.view',event.target.value);
        location.reload();
      }}>
        {Array.from(views,([key,v])=><option key={key} value={key}>{v.label}</option>)}
      </select>
    </label>
    {selected==='sales25'&&<span className="muted">Số dư kho cuối kỳ 21/12/2026 · Chỉ tra cứu.</span>}
    {selected==='history24'&&<span className="muted">Bộ riêng đến 30/11/2026. Doanh số cũng thuộc bộ 24 tháng.</span>}
  </div>;
}
