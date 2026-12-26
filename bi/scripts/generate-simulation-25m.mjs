/**
 * generate-simulation-25m.mjs
 * Sinh bộ dữ liệu lịch sử vận hành mô phỏng 25 tháng (01/12/2024 – 21/12/2026)
 * nạp trực tiếp vào [SalesBI_Simulation_25M] bằng SQL Server Bulk Insert.
 *
 * Tham số cấu hình qua biến môi trường hoặc CLI:
 *   START_DATE=2024-12-01  END_DATE=2026-12-21  SCALE_FACTOR=1.0  RANDOM_SEED=20261221
 *
 * Lưu ý học thuật: Dữ liệu mô phỏng phục vụ phân tích BI đồ án, KHÔNG phải dữ liệu
 * nội bộ thật của Vinamilk và KHÔNG ghi vào database OLTP chính [QuanLyBanHangBI].
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = 'c:/Dự án tốt nghiệp/sales-management-bi-starter/backend';
const sql = (await import(pathToFileURL(path.join(root, 'node_modules/mssql/index.js')).href)).default;
const dotenv = (await import(pathToFileURL(path.join(root, 'node_modules/dotenv/lib/main.js')).href)).default;
dotenv.config({ path: path.join(root, '.env') });

const START_DATE = process.env.START_DATE || '2024-12-01';
const END_DATE = process.env.END_DATE || '2026-12-21';
const SCALE_FACTOR = Number(process.env.SCALE_FACTOR || '1.0');
const RANDOM_SEED = Number(process.env.RANDOM_SEED || '20261221');
const TARGET_DB = 'SalesBI_Simulation_25M';

// Deterministic PRNG (Mulberry32) for 100% reproducibility
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(RANDOM_SEED);
const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
const pick = arr => arr[Math.floor(rand() * arr.length)];

// Weighted branch shares: CN01 35%, CN02 20%, CN03 20%, CN04 15%, CN05 10%
const BRANCH_WEIGHTS = { 1: 0.35, 2: 0.20, 3: 0.20, 4: 0.15, 5: 0.10 };

// Monthly seasonality factor (Peaks: Jan-Feb Tết, Jun-Jul Summer, Sep Back-to-School; Low: Mar post-Tết)
const MONTH_SEASON = {
  1: 1.28, 2: 1.20, 3: 0.78, 4: 0.94, 5: 1.00, 6: 1.18,
  7: 1.16, 8: 1.03, 9: 1.15, 10: 0.98, 11: 1.04, 12: 1.12,
};

// Day of week factor (0=Sun..6=Sat): Fri-Sun +25%..+40% over Mon-Wed
const DOW_FACTOR = { 0: 1.38, 1: 0.86, 2: 0.85, 3: 0.88, 4: 0.96, 5: 1.24, 6: 1.35 };

// Order hour distribution within 07:30 - 21:30 VN time
// Peaks: 08:00-10:30, 16:30-20:00; Trough: 12:00-14:30
const HOUR_SLOTS = [
  { startMin: 7 * 60 + 30, endMin: 8 * 60, weight: 4 },
  { startMin: 8 * 60, endMin: 10 * 60 + 30, weight: 28 },     // Morning peak
  { startMin: 10 * 60 + 30, endMin: 12 * 60, weight: 10 },
  { startMin: 12 * 60, endMin: 14 * 60 + 30, weight: 6 },     // Midday trough
  { startMin: 14 * 60 + 30, endMin: 16 * 60 + 30, weight: 12 },
  { startMin: 16 * 60 + 30, endMin: 20 * 60, weight: 33 },    // Evening peak
  { startMin: 20 * 60, endMin: 21 * 60 + 30, weight: 7 },
];
const TOTAL_HOUR_WEIGHT = HOUR_SLOTS.reduce((s, x) => s + x.weight, 0);

function pickOrderTimeMinutes() {
  let r = rand() * TOTAL_HOUR_WEIGHT;
  for (const slot of HOUR_SLOTS) {
    r -= slot.weight;
    if (r <= 0) return randInt(slot.startMin, slot.endMin - 1);
  }
  return 9 * 60;
}

const config = {
  server: process.env.DB_HOST || 'localhost',
  database: TARGET_DB,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  options: { encrypt: process.env.DB_ENCRYPT === 'true', trustServerCertificate: true },
  requestTimeout: 120000,
};

// Use Windows Integrated Security if DB_USER lacks rights on new DB, fallback to sa/admin via mssql?
// Actually mssql tedious uses SQL auth; let's grant salesbi_app db_owner on SalesBI_Simulation_25M first OR use sql auth.
// Let's connect with configured pool (we'll grant salesbi_app db_owner on SalesBI_Simulation_25M in Deploy script!).
const pool = await new sql.ConnectionPool(config).connect();

try {
  console.log(`Connected to ${TARGET_DB}. Parameters: START=${START_DATE}, END=${END_DATE}, SCALE=${SCALE_FACTOR}, SEED=${RANDOM_SEED}`);

  // 1. Load master data from SalesBI_Simulation_25M
  const products = (await pool.request().query(`
    SELECT MaSanPham AS id, MaHangHoa AS sku, TenSanPham AS name, DonViTinh AS unit,
      CONVERT(FLOAT, GiaBan) AS price
    FROM dbo.SanPham WHERE DangHoatDong = 1 AND GiaBan IS NOT NULL ORDER BY MaSanPham
  `)).recordset;

  const employees = (await pool.request().query(`
    SELECT MaNhanVien AS id, MaCuaHang AS storeId FROM dbo.NhanVien WHERE DangHoatDong = 1 AND MaCuaHang IS NOT NULL
  `)).recordset;

  const empByStore = new Map();
  for (const e of employees) {
    if (!empByStore.has(e.storeId)) empByStore.set(e.storeId, []);
    empByStore.get(e.storeId).push(e.id);
  }

  // 2. Seed ~1,200 simulated member customers for 40% RFM/Retention analysis (keeping existing 22 customers!)
  const existingMaxCust = (await pool.request().query(`SELECT COALESCE(MAX(MaKhachHang), 0) AS maxId FROM dbo.KhachHang`)).recordset[0].maxId;
  const lastNames = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương'];
  const midNames = ['Văn', 'Thị', 'Minh', 'Ngọc', 'Hoàng', 'Thanh', 'Quốc', 'Bảo', 'Gia', 'Thùy', 'Anh', 'Khánh'];
  const firstNames = ['An', 'Bình', 'Châu', 'Dũng', 'Hà', 'Hải', 'Hân', 'Huy', 'Khang', 'Linh', 'Long', 'Mai', 'Nam', 'Nhi', 'Phúc', 'Quân', 'Thảo', 'Trang', 'Tú', 'Vy'];
  const districts = ['Quận 1', 'Quận 3', 'Quận 4', 'Quận 5', 'Quận 7', 'Quận 10', 'Bình Thạnh', 'Phú Nhuận', 'Tân Bình', 'TP. Thủ Đức'];

  const custTable = new sql.Table('dbo.KhachHang');
  custTable.columns.add('MaKhachHang', sql.Int, { nullable: false });
  custTable.columns.add('KyHieuKhachHang', sql.VarChar(30), { nullable: false });
  custTable.columns.add('HoTen', sql.NVarChar(120), { nullable: false });
  custTable.columns.add('SoDienThoai', sql.VarChar(40), { nullable: true });
  custTable.columns.add('ThuDienTu', sql.VarChar(120), { nullable: true });
  custTable.columns.add('DiaChi', sql.NVarChar(255), { nullable: true });
  custTable.columns.add('NgayTao', sql.DateTime2(0), { nullable: false });

  const memberCount = 1200;
  const memberIds = [];
  for (let i = 1; i <= existingMaxCust; i++) memberIds.push(i);

  for (let i = 1; i <= memberCount; i++) {
    const cid = existingMaxCust + i;
    memberIds.push(cid);
    const name = `${pick(lastNames)} ${pick(midNames)} ${pick(firstNames)}`;
    const phone = `09${String(10000000 + cid * 7919 % 89999999).padStart(8, '0')}`;
    const createdDayOffset = randInt(0, 600);
    const createdAt = new Date(Date.parse('2024-12-01T01:00:00Z') + createdDayOffset * 86400000);
    custTable.rows.add(cid, `KH_SIM_${String(i).padStart(4, '0')}`, name, phone, `sim.kh${cid}@example.invalid`, `${pick(districts)}, TP.HCM`, createdAt);
  }
  await pool.request().bulk(custTable);
  console.log(`Seeded ${memberCount} simulated member customers (total=${memberIds.length}).`);

  // Assign deterministic CostPrice (15%-28% below UnitPrice) & weight products so AOV lands in ~180k-255k
  const enrichedProducts = products.map(p => {
    const marginPct = 0.15 + rand() * 0.13; // 15% - 28%
    const costPrice = Math.round((p.price * (1 - marginPct)) / 100) * 100;
    const isBulk = /thùng|lon|hộp 4 túi/i.test(p.unit || '') && p.price >= 240000;
    // Higher selection weight for everyday affordable SKUs (65k-250k) so AOV stays ~190k-250k
    const weight = p.price <= 160000 ? 14 : p.price <= 280000 ? 7 : p.price <= 420000 ? 2.5 : 1;
    return { ...p, costPrice, isBulk, weight };
  });
  const totalProdWeight = enrichedProducts.reduce((s, p) => s + p.weight, 0);
  function pickProduct() {
    let r = rand() * totalProdWeight;
    for (const p of enrichedProducts) {
      r -= p.weight;
      if (r <= 0) return p;
    }
    return enrichedProducts[0];
  }

  // Helper to create bulk tables
  function makeOrderTable() {
    const t = new sql.Table('dbo.DonHangBan');
    t.columns.add('MaDonHangBan', sql.Int, { nullable: false });
    t.columns.add('SoDonHang', sql.VarChar(30), { nullable: false });
    t.columns.add('MaKhachHang', sql.Int, { nullable: true });
    t.columns.add('MaCuaHang', sql.Int, { nullable: false });
    t.columns.add('MaNhanVien', sql.Int, { nullable: false });
    t.columns.add('KenhBan', sql.NVarChar(30), { nullable: false });
    t.columns.add('PhuongThucThanhToan', sql.NVarChar(30), { nullable: false });
    t.columns.add('TrangThai', sql.VarChar(15), { nullable: false });
    t.columns.add('TienHangTruocGiam', sql.Decimal(18, 2), { nullable: false });
    t.columns.add('GiamGiaToanDon', sql.Decimal(18, 2), { nullable: false });
    t.columns.add('ThueVAT', sql.Decimal(18, 2), { nullable: false });
    t.columns.add('TongTien', sql.Decimal(18, 2), { nullable: false });
    t.columns.add('NgayTao', sql.DateTime2(0), { nullable: false });
    t.columns.add('NgayHoanTat', sql.DateTime2(0), { nullable: true });
    return t;
  }

  function makeDetailTable() {
    const t = new sql.Table('dbo.ChiTietDonHangBan');
    t.columns.add('MaChiTietDonHangBan', sql.Int, { nullable: false });
    t.columns.add('MaDonHangBan', sql.Int, { nullable: false });
    t.columns.add('MaSanPham', sql.Int, { nullable: false });
    t.columns.add('SoLuong', sql.Int, { nullable: false });
    t.columns.add('DonGiaBan', sql.Decimal(18, 2), { nullable: false });
    t.columns.add('GiaVon', sql.Decimal(18, 2), { nullable: false });
    t.columns.add('TienGiamGia', sql.Decimal(18, 2), { nullable: false });
    return t;
  }

  let orderTable = makeOrderTable();
  let detailTable = makeDetailTable();
  let orderId = 0;
  let detailId = 0;

  async function flush() {
    if (orderTable.rows.length > 0) {
      await pool.request().bulk(orderTable);
      orderTable = makeOrderTable();
    }
    if (detailTable.rows.length > 0) {
      await pool.request().bulk(detailTable);
      detailTable = makeDetailTable();
    }
  }

  // Iterate each day from START_DATE to END_DATE
  const startMs = Date.parse(`${START_DATE}T00:00:00Z`);
  const endMs = Date.parse(`${END_DATE}T00:00:00Z`);
  const totalDays = Math.floor((endMs - startMs) / 86400000) + 1;

  // Base system daily orders ~116 at start, growing ~4.5%/quarter -> ~135 avg/day -> ~101,000 total orders over 751 days!
  const BASE_SYSTEM_DAILY = 112 * SCALE_FACTOR;

  let stats = { totalOrders: 0, completedOrders: 0, cancelledOrders: 0, returnedOrders: 0, completedRevenue: 0, completedCogs: 0, totalLines: 0 };

  for (let dIdx = 0; dIdx < totalDays; dIdx++) {
    const curDate = new Date(startMs + dIdx * 86400000);
    const y = curDate.getUTCFullYear();
    const m = curDate.getUTCMonth() + 1;
    const day = curDate.getUTCDate();
    const dow = curDate.getUTCDay();
    const dateStamp = `${y}${String(m).padStart(2, '0')}${String(day).padStart(2, '0')}`;

    // Quarterly compounding growth (~4.5% per quarter = 3%-8%/quarter)
    const quarterIndex = Math.floor(dIdx / 91);
    const growthFactor = Math.pow(1.045, quarterIndex);
    const seasonFactor = MONTH_SEASON[m];
    const dowFactor = DOW_FACTOR[dow];
    const dailyNoise = 0.88 + rand() * 0.24; // +/- 12% weather/promo variance

    const systemOrdersToday = Math.max(60, Math.round(BASE_SYSTEM_DAILY * growthFactor * seasonFactor * dowFactor * dailyNoise));
    let dailySeq = 0;

    for (const storeId of [1, 2, 3, 4, 5]) {
      const storeOrders = Math.max(5, Math.round(systemOrdersToday * BRANCH_WEIGHTS[storeId] * (0.94 + rand() * 0.12)));
      const storeEmps = empByStore.get(storeId);

      for (let k = 0; k < storeOrders; k++) {
        orderId++;
        dailySeq++;
        const orderCode = `ORD-${dateStamp}-${String(dailySeq).padStart(4, '0')}`;

        // Timestamp in VN (07:30-21:30) converted to UTC (-7h) for DB storage
        const minsVN = pickOrderTimeMinutes();
        const secs = randInt(0, 59);
        const createdUtc = new Date(curDate.getTime() + (minsVN - 7 * 60) * 60000 + secs * 1000);

        // Customer: 60% walk-in (NULL), 40% member (Pareto skew so repeat RFM buyers emerge naturally)
        let customerId = null;
        if (rand() < 0.40) {
          // 25% VIP core members generate 60% of member orders
          const poolIdx = rand() < 0.60 ? randInt(0, Math.floor(memberIds.length * 0.25) - 1) : randInt(0, memberIds.length - 1);
          customerId = memberIds[poolIdx];
        }

        const empId = pick(storeEmps);
        const channel = rand() < 0.75 ? 'Tại cửa hàng' : 'Giao hàng/App';
        const payR = rand();
        const payment = payR < 0.38 ? 'Tiền mặt' : payR < 0.80 ? 'Chuyển khoản QR' : 'Thẻ/Ví điện tử';
        const statusR = rand();
        const status = statusR < 0.96 ? 'Completed' : statusR < 0.99 ? 'Cancelled' : 'Returned';

        // Pick 1-3 distinct products targeting realistic AOV ~160k-280k
        const lineCount = rand() < 0.58 ? 1 : rand() < 0.88 ? 2 : 3;
        const usedProds = new Set();
        let sumLineTotal = 0;
        let subTotalGross = 0;
        let orderCogs = 0;

        for (let l = 0; l < lineCount; l++) {
          let prod = pickProduct();
          let guard = 0;
          while (usedProds.has(prod.id) && guard++ < 10) prod = pickProduct();
          if (usedProds.has(prod.id)) continue;
          usedProds.add(prod.id);

          // Quantity: 1-3 for cartons/powder cans, 1-4 for affordable singles (capped so AOV stays realistic ~160k-280k)
          const qty = prod.isBulk ? (rand() < 0.88 ? 1 : 2) : (prod.price <= 70000 ? randInt(1, 3) : (rand() < 0.82 ? 1 : 2));
          const gross = qty * prod.price;
          // Occasional line promo discount (0% - 8%)
          const lineDisc = rand() < 0.22 ? Math.round((gross * (0.02 + rand() * 0.06)) / 500) * 500 : 0;
          const lineTotal = gross - lineDisc;

          detailId++;
          detailTable.rows.add(detailId, orderId, prod.id, qty, prod.price, prod.costPrice, lineDisc);

          subTotalGross += gross;
          sumLineTotal += lineTotal;
          orderCogs += qty * prod.costPrice;
          stats.totalLines++;
        }

        // Member order-level discount (0% or 2%-5% for member customers)
        const orderDiscount = (customerId !== null && rand() < 0.30)
          ? Math.min(sumLineTotal, Math.round((sumLineTotal * (0.02 + rand() * 0.03)) / 500) * 500)
          : 0;
        const totalAmount = sumLineTotal - orderDiscount;
        const completedUtc = status === 'Completed' ? new Date(createdUtc.getTime() + randInt(30, 300) * 1000) : null;

        orderTable.rows.add(
          orderId, orderCode, customerId, storeId, empId, channel, payment, status,
          subTotalGross, orderDiscount, 0, totalAmount, createdUtc, completedUtc
        );

        stats.totalOrders++;
        if (status === 'Completed') {
          stats.completedOrders++;
          stats.completedRevenue += totalAmount;
          stats.completedCogs += orderCogs;
        } else if (status === 'Cancelled') stats.cancelledOrders++;
        else stats.returnedOrders++;

        if (orderTable.rows.length >= 5000) {
          await flush();
        }
      }
    }
  }
  await flush();

  const aov = Math.round(stats.completedRevenue / stats.completedOrders);
  const avgDailyRev = Math.round(stats.completedRevenue / totalDays);
  const grossMarginPct = (((stats.completedRevenue - stats.completedCogs) / stats.completedRevenue) * 100).toFixed(2);
  console.log('=== SIMULATION 25M GENERATION COMPLETE ===');
  console.log(JSON.stringify({
    days: totalDays,
    totalOrders: stats.totalOrders,
    completedOrders: stats.completedOrders,
    cancelledOrders: stats.cancelledOrders,
    returnedOrders: stats.returnedOrders,
    totalLines: stats.totalLines,
    completedRevenue: stats.completedRevenue,
    completedCogs: stats.completedCogs,
    grossProfit: stats.completedRevenue - stats.completedCogs,
    grossMarginPct: `${grossMarginPct}%`,
    aov,
    avgDailySystemRevenue: avgDailyRev,
  }, null, 2));
} finally {
  await pool.close();
}
