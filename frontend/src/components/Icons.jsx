import React from 'react';

const base = (size = 18, className = '') => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
  className: `ui-icon ${className}`.trim(),
});

export function IconDashboard({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  );
}

export function IconCart({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2.5 3.5h2.8l2.2 11.2a1.5 1.5 0 0 0 1.5 1.3h8.8a1.5 1.5 0 0 0 1.45-1.15L21 7.5H6.2" />
    </svg>
  );
}

export function IconTag({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
      <circle cx="7" cy="7" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconBox({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 2.5 3.5 7v10L12 21.5l8.5-4.5V7L12 2.5Z" />
      <path d="M3.5 7 12 11.5 20.5 7" />
      <path d="M12 11.5v10" />
    </svg>
  );
}

export function IconGrid({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function IconUsers({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="3.5" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a3.5 3.5 0 0 1 0 6.75" />
    </svg>
  );
}

export function IconUserBadge({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9.5" cy="10.5" r="2.2" />
      <path d="M6.5 16.5a3.5 3.5 0 0 1 6 0" />
      <path d="M15 9.5h3" />
      <path d="M15 13h3" />
    </svg>
  );
}

export function IconStore({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M3 9.5 5 4h14l2 5.5" />
      <path d="M3 9.5a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 4 0 2.5 2.5 0 0 0 4 0 2.5 2.5 0 0 0 5 0" />
      <path d="M5 12v8h14v-8" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

export function IconWarehouse({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M3 21V9.5L12 4l9 5.5V21" />
      <path d="M7 21v-8h10v8" />
      <path d="M7 16h10" />
      <path d="M12 13v8" />
    </svg>
  );
}

export function IconTruck({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M14 18V6a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h2" />
      <path d="M14 9h4.2a1 1 0 0 1 .85.47L21.5 13v4a1 1 0 0 1-1 1h-1.5" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
      <path d="M9 18h6" />
    </svg>
  );
}

export function IconLayers({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" />
      <path d="m3 12 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </svg>
  );
}

export function IconChartBar({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M3 20h18" />
      <rect x="5" y="11" width="3.5" height="9" rx="1" />
      <rect x="10.25" y="6" width="3.5" height="14" rx="1" />
      <rect x="15.5" y="9" width="3.5" height="11" rx="1" />
    </svg>
  );
}

export function IconShield({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 3 4.5 6.2v5.3c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6.2L12 3Z" />
      <path d="m9.2 12.2 2 2 3.8-4.2" />
    </svg>
  );
}

export function IconTrendingUp({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="m3 17 6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  );
}

export function IconAlertTriangle({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      <path d="M12 9v4" />
      <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconBell({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function IconSparkles({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" />
      <path d="M19 3v3" />
      <path d="M20.5 4.5h-3" />
      <path d="M5 17v3" />
      <path d="M6.5 18.5h-3" />
    </svg>
  );
}

export function IconMessage({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M21 12a8.5 8.5 0 0 1-8.5 8.5 8.8 8.8 0 0 1-3.8-.85L3 21l1.4-5.1A8.5 8.5 0 1 1 21 12Z" />
    </svg>
  );
}

export function IconRefresh({ size = 16, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export function IconPlus({ size = 16, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export function IconClose({ size = 16, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function IconMenu({ size = 20, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

export function IconArrowRight({ size = 15, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export function IconCheckCircle({ size = 16, className }) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.2 2.3 2.3 4.7-4.8" />
    </svg>
  );
}

export function IconReceipt({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 3v18l2.5-1.5L10 21l2-1.5L14 21l2.5-1.5L19 21V3H5Z" />
      <path d="M8.5 8h7" />
      <path d="M8.5 12h7" />
      <path d="M8.5 16h4" />
    </svg>
  );
}

export function IconClock({ size = 16, className }) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function IconWallet({ size = 18, className }) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18" />
      <circle cx="16.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconChevronRight({ size = 14, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function IconDownload({ size = 16, className }) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  );
}

export const PAGE_ICONS = {
  dashboard: IconDashboard,
  sales: IconCart,
  vouchers: IconTag,
  products: IconBox,
  categories: IconGrid,
  customers: IconUsers,
  warehouses: IconWarehouse,
  purchases: IconTruck,
  inventory: IconLayers,
  employees: IconUserBadge,
  stores: IconStore,
  reports: IconChartBar,
  settings: IconShield,
};
