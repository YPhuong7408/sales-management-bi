const guid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

// Only accept the organizational report embed endpoint. Do not forward tokens or filters.
export function embedUrl(raw) {
  if (!raw?.trim()) return null;
  const url = new URL(raw);
  const reportId = url.searchParams.get('reportId');
  if (url.origin !== 'https://app.powerbi.com' || url.pathname !== '/reportEmbed' ||
      url.username || url.password || !guid.test(reportId)) throw new Error('Invalid Power BI report');
  const target = new URL('/reportEmbed', url.origin);
  target.searchParams.set('reportId', reportId);
  target.searchParams.set('autoAuth', 'true');
  for (const key of ['groupId', 'ctid']) {
    if (!url.searchParams.has(key)) continue;
    const id = url.searchParams.get(key);
    if (!guid.test(id)) throw new Error('Invalid Power BI scope');
    target.searchParams.set(key, id);
  }
  return target.href;
}

export function powerBiConfig(req, res) {
  res.set('Cache-Control', 'private, no-store');
  // Never fall back to the system-wide report for a manager.
  let raw;
  switch (req.user?.role) {
    case 'Admin': raw = process.env.POWER_BI_EMBED_URL; break;
    case 'StoreManager':
      if (req.user.location === 'Central') return res.status(403).json({ error: 'REPORT_FORBIDDEN' });
      raw = process.env.POWER_BI_STORE_EMBED_URL;
      break;
    case 'WarehouseManager': raw = process.env.POWER_BI_WAREHOUSE_EMBED_URL; break;
    default: return res.status(403).json({ error: 'REPORT_FORBIDDEN' });
  }
  try {
    return res.json({ url: embedUrl(raw) });
  } catch {
    return res.status(503).json({ error: 'INVALID_POWER_BI_URL' });
  }
}
