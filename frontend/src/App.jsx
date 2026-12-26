import StockHistory from './StockHistory.jsx';
import PowerBi from './PowerBi.jsx';
import React, { useEffect, useState } from 'react';
import Accounts from './Accounts.jsx';
import Vouchers from './Vouchers.jsx';
import Products from './Products.jsx';
import Customers from './Customers.jsx';
import Sales from './Sales.jsx';
import BrandLogo from './BrandLogo.jsx';
import Warehouse from './Warehouse.jsx';
import Transfers from './Transfers.jsx';
import Employees from './Employees.jsx';
import Dashboard from './Dashboard.jsx';
import SupplyWorkflow from './SupplyWorkflow.jsx';
import CentralIntake from './CentralIntake.jsx';
import Stores from './Stores.jsx';
import AssistantWidget from './AssistantWidget.jsx';
import { canViewPage, purchaseRoute } from './navigation.mjs';
import { IconChevronRight, IconMenu, PAGE_ICONS } from './components/Icons.jsx';
import { EmptyStateCard } from './components/UiPrimitives.jsx';

const ROLE_LABELS = {
  Admin: 'Quản trị viên',
  StoreManager: 'Quản lý cửa hàng',
  Staff: 'Nhân viên cửa hàng',
  WarehouseManager: 'Quản lý kho tổng',
  WarehouseStaff: 'Nhân viên kho tổng',
};

const pages = [
  { id: 'dashboard', name: 'Tổng quan', tag: 'TỔNG QUAN', description: 'Tổng quan vận hành cửa hàng, cảnh báo cần xử lý và chỉ số kinh doanh.' },
  { id: 'sales', name: 'Bán hàng', tag: 'BÁN HÀNG', description: 'Lập đơn bán, áp mã giảm giá, kiểm tra tồn khả dụng và ghi nhận doanh thu.' },
  { id: 'vouchers', name: 'Mã giảm giá', tag: 'KHUYẾN MÃI', description: 'Quản lý chương trình khuyến mãi, điều kiện áp dụng và lượt sử dụng toàn chuỗi.' },
  { id: 'customers', name: 'Khách hàng', tag: 'KHÁCH HÀNG', description: 'Quản lý hồ sơ khách hàng thành viên, nhập danh sách và tra cứu lịch sử mua hàng.' },
  { id: 'purchases', name: 'Nhập hàng & Cấp hàng', tag: 'KHO HÀNG', description: 'Nhập hàng nguồn vào kho tổng, lập yêu cầu cấp hàng và xác nhận nhận tại chi nhánh.' },
  { id: 'inventory', name: 'Tồn kho', tag: 'KHO HÀNG', description: 'Theo dõi tồn theo lô/hạn dùng, cảnh báo 3 chế độ, kiểm kê và lịch sử biến động.' },
  { id: 'warehouses', name: 'Hệ thống kho', tag: 'KHO HÀNG', description: 'Thông tin kho tổng, kho chi nhánh và phân quyền thao tác theo kho.' },
  { id: 'products', name: 'Sản phẩm', tag: 'SẢN PHẨM', description: 'Quản lý danh mục SKU, quy cách đóng gói, giá bán và trạng thái kinh doanh.' },
  { id: 'categories', name: 'Danh mục sản phẩm', tag: 'SẢN PHẨM', description: 'Phân loại sản phẩm theo nhóm chính và loại sản phẩm.' },
  { id: 'reports', name: 'Báo cáo Power BI', tag: 'PHÂN TÍCH BI', description: 'Phân tích doanh thu, sản phẩm, khách hàng, nhân viên, cấp hàng và tồn kho theo phạm vi.' },
  { id: 'employees', name: 'Nhân viên', tag: 'QUẢN TRỊ', description: 'Danh sách nhân viên theo cửa hàng được phân công.' },
  { id: 'stores', name: 'Cửa hàng', tag: 'QUẢN TRỊ', description: 'Quản lý các chi nhánh bán lẻ trong chuỗi cửa hàng.' },
  { id: 'settings', name: 'Phân quyền & Tài khoản', tag: 'QUẢN TRỊ', description: 'Cấp email đăng nhập, mật khẩu, vai trò và địa điểm làm việc cho nhân sự.' },
];

const sections = [
  { title: 'Tổng quan', ids: ['dashboard'] },
  { title: 'Bán hàng & Khuyến mãi', ids: ['sales', 'vouchers', 'customers'] },
  { title: 'Kho hàng & Cấp hàng', ids: ['purchases', 'inventory', 'warehouses'] },
  { title: 'Sản phẩm', ids: ['products', 'categories'] },
  { title: 'Phân tích & Quản trị', ids: ['reports', 'employees', 'stores', 'settings'] },
];

function userInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function App({ user, logout, busy }) {
  const getRoute = () => purchaseRoute(window.location.hash).page;
  const [pageId, setPageId] = useState(getRoute);
  const [apiOnline, setApiOnline] = useState(null);
  const [apiStatus, setApiStatus] = useState('Đang kiểm tra kết nối...');
  const [menuOpen, setMenuOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  useEffect(() => {
    const onHashChange = () => {
      setPageId(getRoute());
      setMenuOpen(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        const ok = data.status === 'ok';
        setApiOnline(ok);
        setApiStatus(ok ? 'Hệ thống SQL & API đang hoạt động' : 'Máy chủ phản hồi bất thường');
      })
      .catch(() => {
        setApiOnline(false);
        setApiStatus('Chưa kết nối được máy chủ');
      });
  }, []);

  const visible = (id) => canViewPage(user, id);
  const page = pages.find((item) => item.id === pageId && visible(item.id)) ?? pages[0];
  const activeSection = sections.find((s) => s.ids.includes(page.id));

  useEffect(() => {
    if (pageId && !visible(pageId)) {
      window.location.hash = '#/dashboard';
    }
  }, [pageId, user.role, user.location]);

  const roleLabel = ROLE_LABELS[user.role] || user.role;
  const isFrameless = page.id === 'dashboard';

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${menuOpen ? 'open' : ''}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`} aria-label="Điều hướng chính">
        <a href="#/dashboard" className="project-brand" aria-label="Về trang Tổng quan">
          <BrandLogo />
          <span>
            <strong>Quản trị Bán hàng &amp; BI</strong>
            <small>Quản lý chuỗi cửa hàng</small>
          </span>
        </a>

        <div className="sidebar-scroll">
          {sections
            .filter((group) => group.ids.some(visible))
            .map((group) => (
              <nav className="nav-section" key={group.title} aria-label={group.title}>
                <p className="nav-title">{group.title}</p>
                {group.ids.filter(visible).map((id) => {
                  const item = pages.find((p) => p.id === id);
                  const Icon = PAGE_ICONS[id];
                  const active = page.id === id;
                  return (
                    <a
                      href={`#/${id}`}
                      key={id}
                      className={`nav-link ${active ? 'active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                    >
                      {Icon && <Icon size={17} />}
                      <span>{item.name}</span>
                    </a>
                  );
                })}
              </nav>
            ))}
        </div>

      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="menu-toggle"
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Mở hoặc đóng thanh điều hướng"
              aria-expanded={menuOpen}
            >
              <IconMenu size={19} />
            </button>
            <nav className="topbar-breadcrumb" aria-label="Vị trí hiện tại">
              <span>{activeSection?.title || 'Hệ thống'}</span>
              <IconChevronRight size={13} />
              <strong>{page.name}</strong>
            </nav>
          </div>

          <div className="account-menu">
            <div className="user-chip" title={`${user.name} (${roleLabel})`}>
              <span className="user-avatar" aria-hidden="true">{userInitials(user.name)}</span>
              <span className="user-meta">
                <strong>{user.name}</strong>
                <span>{roleLabel}</span>
              </span>
            </div>
            <a href="#/forgot-password">Đổi mật khẩu</a>
            <button type="button" onClick={logout} disabled={busy}>
              {busy ? 'Đang xử lý...' : 'Đăng xuất'}
            </button>
          </div>
        </header>

        <main className="content">
          <header className="page-header">
            <div className="page-header-copy">
              <span className="eyebrow">{page.tag}</span>
              <h1>{page.name}</h1>
              <p>{page.description}</p>
            </div>
            <div className="page-header-meta">
              <span className="panel-tag">
                {page.id === 'settings' || page.id === 'vouchers' || page.id === 'stores'
                  ? 'Quyền Quản trị viên'
                  : roleLabel}
              </span>
            </div>
          </header>

          {page.id === 'purchases' && (
            <div className="notice">
              Chi nhánh lập yêu cầu cấp hàng từ Kho tổng; tồn kho tổng chỉ trừ khi chi nhánh xác nhận thực nhận thành công.
            </div>
          )}

          <div className={isFrameless ? 'panel-plain' : 'panel'}>
            {page.id === 'vouchers' && user.role === 'Admin' ? (
              <Vouchers />
            ) : page.id === 'reports' ? (
              <PowerBi key={user.role} role={user.role} />
            ) : page.id === 'dashboard' ? (
              <Dashboard user={user} onOpenAssistant={() => setAssistantOpen(true)} />
            ) : page.id === 'employees' ? (
              <Employees user={user} />
            ) : page.id === 'stores' && user.role === 'Admin' ? (
              <Stores user={user} />
            ) : page.id === 'purchases' ? (
              <StockHistory key="incoming" user={user}><PurchaseModule user={user} /></StockHistory>
            ) : ['warehouses', 'inventory'].includes(page.id) ? (
              page.id==='inventory' ? <StockHistory key="stock" inventory user={user}><Warehouse mode="inventory" user={user}/></StockHistory> :
              <Warehouse key={page.id} mode={page.id} user={user} />
            ) : page.id === 'settings' && user.role === 'Admin' ? (
              <Accounts />
            ) : page.id === 'sales' ? (
              <Sales user={user} />
            ) : page.id === 'customers' ? (
              <Customers user={user} />
            ) : ['products', 'categories'].includes(page.id) ? (
              <Products key={page.id} categoriesOnly={page.id === 'categories'} isAdmin={user.role === 'Admin'} />
            ) : (
              <EmptyStateCard
                title="Chức năng đang hoàn thiện"
                description="Màn hình này chưa có dữ liệu hoặc chưa được kích hoạt cho tài khoản hiện tại."
              />
            )}
          </div>

          {apiOnline === false && <footer className="connection">
            <span className={`status-dot ${apiOnline === false ? 'offline' : ''}`} />
            <span>{apiStatus}</span>
          </footer>}
        </main>
      </div>

      <AssistantWidget open={assistantOpen} setOpen={setAssistantOpen} />
    </div>
  );
}

function PurchaseModule({ user }) {
  const isCentral =
    ['WarehouseManager', 'WarehouseStaff'].includes(user.role) ||
    (user.location === 'Central' && user.role !== 'Admin');
  const canUseCentralIntake = user.role === 'Admin' || isCentral;
  const normalizeView = (value) => {
    if (isCentral) return value === 'receipts' ? 'receipts' : 'central';
    if (!canUseCentralIntake && value === 'central') return 'branch';
    return value;
  };
  const [view, setView] = useState(() => normalizeView(purchaseRoute(window.location.hash).view));
  const [accessError, setAccessError] = useState('');
  const [workflowReady, setWorkflowReady] = useState(null);

  useEffect(() => {
    const c = new AbortController();
    fetch('/api/supply-workflow/ready', { signal: c.signal })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.message || 'Không thể kiểm tra quy trình cấp hàng.');
        return d;
      })
      .then((d) => setWorkflowReady(d.ready))
      .catch((e) => {
        if (!c.signal.aborted) {
          setAccessError(e.message);
          setWorkflowReady(false);
        }
      });
    return () => c.abort();
  }, []);

  useEffect(() => {
    const update = () => setView(normalizeView(purchaseRoute(window.location.hash).view));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, [isCentral, canUseCentralIntake]);

  const chooseView = (value) => {
    setView(value);
    window.location.hash = `/purchases?view=${value}`;
  };

  return (
    <section className="accounts-panel">
      <p>
        Hàng được tiếp nhận tại Kho tổng trước khi cấp xuống chi nhánh. Phiếu nhập kho tổng chỉ cộng tồn sau khi quản lý
        xác nhận; phiếu cấp hàng chỉ trừ tồn kho tổng và cộng tồn chi nhánh khi chi nhánh xác nhận thực nhận.
      </p>
      {accessError && (
        <p role="alert" className="auth-error">
          {accessError}
        </p>
      )}
      <div className="segmented-tabs" role="group" aria-label="Luồng nhập hàng">
        {!isCentral && (
          <button type="button" aria-pressed={view === 'branch'} onClick={() => chooseView('branch')}>
            Yêu cầu cấp hàng
          </button>
        )}
        {canUseCentralIntake && (
          <button type="button" aria-pressed={view === 'central'} onClick={() => chooseView('central')}>
            Nhập vào kho tổng
          </button>
        )}
        {(isCentral || user.role === 'Admin' || user.location !== 'Central') && (
          <button type="button" aria-pressed={view === 'receipts'} onClick={() => chooseView('receipts')}>
            {isCentral ? 'Xử lý giao hàng' : 'Giao và nhận hàng'}
          </button>
        )}
      </div>
      {view === 'central' ? (
        <CentralIntake user={user} />
      ) : workflowReady === null ? (
        <p role="status" className="muted">Đang kiểm tra quy trình cấp hàng…</p>
      ) : workflowReady ? (
        <SupplyWorkflow key={view} user={user} receiptMode={view === 'receipts'} />
      ) : view === 'receipts' ? (
        <Transfers key="receipts" mode="transfers" user={user} />
      ) : (
        <Transfers key="requests" mode="stock-requests" user={user} />
      )}
    </section>
  );
}
