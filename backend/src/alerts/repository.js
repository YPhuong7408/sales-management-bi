import sql from 'mssql';
import { getPool, getDatabaseConfig, getStockHistoryPool } from '../config/db.js';
import { evaluateInventoryAlerts, buildPushNotifications, answerAssistantQuestion } from './domain.js';

const SIM_25M_DB = 'SalesBI_Simulation_25M';
let simPoolPromise;

async function getSimulationPool() {
  if (!simPoolPromise) {
    const pool = new sql.ConnectionPool({ ...getDatabaseConfig(), database: SIM_25M_DB, requestTimeout: 15000 });
    pool.on('error', () => {});
    simPoolPromise = pool.connect().catch(async err => {
      await pool.close().catch(() => {});
      simPoolPromise = undefined;
      throw err;
    });
  }
  return simPoolPromise;
}

// In-memory configurable market trend signals (transparently tagged as user/admin-curated trend signals)
let trendSeq = 2;
const marketTrends = [
  {
    id: 1,
    title: 'Bộ sưu tập Giáng sinh — Sữa socola & Trái cây',
    keywords: ['socola', 'chocolate', 'cacao', 'dâu', 'trái cây'],
    multiplier: 1.35,
    durationDays: 14,
    note: 'Tín hiệu mùa lễ Noel do quản trị viên thiết lập để tăng tồn nhóm thức uống vị socola/trái cây.',
    active: true,
  },
  {
    id: 2,
    title: 'Xu hướng Sữa chuối & Sữa chua uống',
    keywords: ['chuối', 'sữa chua', 'uống'],
    multiplier: 1.40,
    durationDays: 30,
    note: 'Tín hiệu xu hướng thị trường tham khảo (30 ngày); quản lý có thể bật/tắt hoặc thêm xu hướng mới.',
    active: true,
  },
];

const warehouseScopeSql = `(@admin=1 OR k.MaCuaHang=@store OR (k.LoaiKho='Central' AND EXISTS(SELECT 1 FROM dbo.QuyenKho q
  WHERE q.MaKho=k.MaKho AND q.MaTaiKhoan=@account AND q.HanhDong IN('Read','Transfer'))))`;

export function createAlertsRepository(poolProvider = getPool, simProvider = getSimulationPool) {
  async function loadScopedInventoryWithVelocity(user, { source = 'auto', warehouseId = null } = {}) {
    const pool = await poolProvider();
    const historical = source === 'history24' || source === 'sales25';
    const inventoryPool = source==='sales25' ? await simProvider() : historical ? await getStockHistoryPool() : pool;
    // Resolve access against live assignments, never historical accounts.
    const allowed = historical ? (await pool.request()
      .input('admin',sql.Bit,user.role==='Admin').input('store',sql.Int,user.storeId??null)
      .input('account',sql.Int,user.id??null)
      .query(`SELECT k.KyHieuKho FROM dbo.Kho k WHERE ${warehouseScopeSql}`)).recordset : [];
    const invResult = await inventoryPool.request()
      .input('allowed',sql.NVarChar(sql.MAX),JSON.stringify(allowed.map(k=>k.KyHieuKho)))
      .input('admin', sql.Bit, user.role === 'Admin')
      .input('store', sql.Int, user.storeId ?? null)
      .input('account', sql.Int, user.id ?? null)
      .input('warehouse', sql.Int, warehouseId)
      .query(`
        SELECT k.KyHieuKho AS warehouseCode,
          t.MaKho AS warehouseId, t.MaCuaHang AS storeId, t.TenKho AS warehouseName, t.LoaiKho AS warehouseType,
          t.MaSanPham AS productId, t.MaHangHoa AS sku, t.TenSanPham AS name, n.TenNhomSanPham AS category,
          t.DonViTinh AS unit, t.TonGhiSo AS stock, t.GiuCho AS reserved, t.KhaDung AS available, t.CoTheXuat AS usable,
          t.NguongThap AS minimum, t.NguongCao AS maximum, t.DaCauHinh AS configured,
          COALESCE(e.expiringQuantity, 0) AS expiringQuantity,
          COALESCE(e.expiredQuantity, 0) AS expiredQuantity
        FROM dbo.vw_TonKhoTheoKho t
        JOIN dbo.Kho k ON k.MaKho = t.MaKho
        JOIN dbo.NhomSanPham n ON n.MaNhomSanPham = t.MaNhomSanPham
        OUTER APPLY (
          SELECT
            SUM(CASE WHEN DATEDIFF(DAY, CONVERT(DATE, DATEADD(HOUR, 7, SYSUTCDATETIME())), d.HanSuDung) BETWEEN 0 AND 7 THEN CONVERT(BIGINT, b.SoLuong) ELSE 0 END) AS expiringQuantity,
            SUM(CASE WHEN d.HanSuDung < CONVERT(DATE, DATEADD(HOUR, 7, SYSUTCDATETIME())) THEN CONVERT(BIGINT, b.SoLuong) ELSE 0 END) AS expiredQuantity
          FROM dbo.TonKhoLo b
          JOIN dbo.LoHang l ON l.MaLo = b.MaLo
          JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap = l.MaChiTietPhieuNhap
          WHERE b.MaKho = t.MaKho AND l.MaSanPham = t.MaSanPham AND b.SoLuong > 0
        ) e
        WHERE ${historical?'k.KyHieuKho IN (SELECT value FROM OPENJSON(@allowed))':warehouseScopeSql} AND (@warehouse IS NULL OR t.MaKho = @warehouse)
        ORDER BY t.MaKho, t.MaSanPham OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
      `);

    const rows = invResult.recordset.map(r => ({
      ...r,
      stock: Number(r.stock),
      reserved: Number(r.reserved),
      available: Number(r.available),
      usable: Number(r.usable),
      expiringQuantity: Number(r.expiringQuantity),
      expiredQuantity: Number(r.expiredQuantity),
    }));

    // Load 30-day & 7-day velocity from operational DB first; optionally use SalesBI_Simulation_25M if requested or auto-fallback when operational has 0 sales
    async function queryVelocity(targetPool) {
      const maxRes = await targetPool.request().query(`SELECT MAX(NgayHoanTat) AS maxDate FROM dbo.DonHangBan WHERE TrangThai = 'Completed';`);
      const maxDate = maxRes.recordset[0]?.maxDate;
      if (!maxDate) return [];
      const maxMs = new Date(maxDate).getTime();
      const cutoff30 = new Date(maxMs - 30 * 86400000);
      const cutoff7 = new Date(maxMs - 7 * 86400000);
      const vRes = await targetPool.request()
        .input('store', sql.Int, user.role === 'Admin' || ['WarehouseManager', 'WarehouseStaff'].includes(user.role) ? null : user.storeId)
        .input('cutoff30', sql.DateTime2, cutoff30)
        .input('cutoff7', sql.DateTime2, cutoff7)
        .query(`
          SELECT
            h.MaCuaHang AS storeId,
            d.MaSanPham AS productId,
            SUM(CONVERT(FLOAT, d.SoLuong)) / 30.0 AS avg30,
            SUM(CASE WHEN h.NgayHoanTat >= @cutoff7 THEN CONVERT(FLOAT, d.SoLuong) ELSE 0 END) / 7.0 AS avg7,
            SUM(CASE WHEN h.NgayHoanTat < @cutoff7 THEN CONVERT(FLOAT, d.SoLuong) ELSE 0 END) / 23.0 AS avgPrev
          FROM dbo.DonHangBan h
          JOIN dbo.ChiTietDonHangBan d ON d.MaDonHangBan = h.MaDonHangBan
          WHERE h.TrangThai = 'Completed'
            AND h.NgayHoanTat >= @cutoff30
            AND (@store IS NULL OR h.MaCuaHang = @store)
          GROUP BY h.MaCuaHang, d.MaSanPham OPTION(MAXDOP 1, MAX_GRANT_PERCENT=0.1);
        `);
      return vRes.recordset;
    }

    let velRows = [];
    let sourceLabel = 'Dữ liệu vận hành QuanLyBanHangBI';
    let usedSimulation = false;

    if (historical) {
      velRows = await queryVelocity(inventoryPool);
      sourceLabel = source==='sales25' ? 'Mô phỏng 25 tháng · tồn và sức bán đến 21/12/2026' : 'Mô phỏng 24 tháng · tồn cuối 30/11/2026, hạn dùng tính theo ngày hiện tại';
      usedSimulation = true;
    } else if (source !== 'simulation') {
      velRows = await queryVelocity(pool);
    }
    if ((source === 'simulation' || (source === 'auto' && velRows.length === 0))) {
      try {
        const sPool = await simProvider();
        const simVel = await queryVelocity(sPool);
        if (simVel.length > 0) {
          velRows = simVel;
          sourceLabel = 'Tốc độ bán từ bộ mô phỏng 25 tháng (SalesBI_Simulation_25M) + Tồn kho thực';
          usedSimulation = true;
        }
      } catch {
        // Simulation DB optional; gracefully keep operational empty velocity
      }
    }

    // Index velocity by (storeId, productId) and aggregate across all stores for Central warehouse
    const byStoreProd = new Map();
    const byProdTotal = new Map();
    for (const v of velRows) {
      byStoreProd.set(`${v.storeId}:${v.productId}`, v);
      const prev = byProdTotal.get(v.productId) ?? { avg30: 0, avg7: 0, avgPrev: 0 };
      prev.avg30 += Number(v.avg30 || 0);
      prev.avg7 += Number(v.avg7 || 0);
      prev.avgPrev += Number(v.avgPrev || 0);
      byProdTotal.set(v.productId, prev);
    }

    const enriched = rows.map(row => {
      const v = row.warehouseType === 'Central'
        ? byProdTotal.get(row.productId)
        : byStoreProd.get(`${row.storeId}:${row.productId}`);
      return {
        ...row,
        avgDailySales: v ? Number(v.avg30) : 0,
        recent7Daily: v ? Number(v.avg7) : 0,
        prevDaily: v ? Number(v.avgPrev) : 0,
      };
    });

    return { rows: enriched, sourceLabel, usedSimulation };
  }

  return {
    listTrends() { return marketTrends; },
    addTrend({ title, keywords, multiplier = 1.3, durationDays = 30, note = '' }) {
      const item = {
        id: ++trendSeq,
        title: title.trim(),
        keywords: keywords.map(k => k.trim()).filter(Boolean),
        multiplier: Number(multiplier),
        durationDays: Number(durationDays),
        note: note.trim(),
        active: true,
      };
      marketTrends.unshift(item);
      return item;
    },
    toggleTrend(id, active) {
      const found = marketTrends.find(t => t.id === id);
      if (!found) return null;
      found.active = Boolean(active);
      return found;
    },
    deleteTrend(id) {
      const idx = marketTrends.findIndex(t => t.id === id);
      if (idx === -1) return false;
      marketTrends.splice(idx, 1);
      return true;
    },
    async evaluate(user, params) {
      const { rows, sourceLabel, usedSimulation } = await loadScopedInventoryWithVelocity(user, params);
      const evaluated = evaluateInventoryAlerts({
        rows,
        mode: params.mode,
        customThreshold: params.customThreshold,
        eventCode: params.eventCode,
        leadTimeDays: params.leadTimeDays,
        safetyDays: params.safetyDays,
        trends: marketTrends,
      });
      return { ...evaluated, sourceLabel, usedSimulation, trends: marketTrends };
    },
    async push(user, { source = 'auto' } = {}) {
      const { rows, sourceLabel, usedSimulation } = await loadScopedInventoryWithVelocity(user, { source });
      const evaluated = evaluateInventoryAlerts({ rows, mode: 'auto', trends: marketTrends });
      return {
        sourceLabel,
        usedSimulation,
        notifications: buildPushNotifications({ evaluated, trends: marketTrends }),
        summary: evaluated.summary,
        upcomingEvents: evaluated.upcomingEvents.slice(0, 3),
      };
    },
    async ask(user, { question, mode = 'auto', source = 'auto' }) {
      const { rows, sourceLabel, usedSimulation } = await loadScopedInventoryWithVelocity(user, { source });
      const evaluated = evaluateInventoryAlerts({ rows, mode, trends: marketTrends });
      const baseAnswer = answerAssistantQuestion({ question, evaluated, trends: marketTrends, sourceLabel, usedSimulation });

      // Optional Gemini API synthesis ONLY if GEMINI_API_KEY is configured in backend/.env
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (apiKey && !['history24','sales25'].includes(source)) {
        try {
          const prompt = `Bạn là trợ lý quản trị tồn kho cho chuỗi cửa hàng sữa mô phỏng. Chỉ trả lời dựa trên dữ liệu thực dưới đây (không bịa số liệu):\nNguồn: ${sourceLabel}\nSự kiện sắp tới: ${JSON.stringify(evaluated.upcomingEvents.slice(0, 3))}\nXu hướng kích hoạt: ${JSON.stringify(marketTrends.filter(t => t.active))}\nTóm tắt tồn: ${JSON.stringify(evaluated.summary)}\nTop 5 SP cần chú ý: ${JSON.stringify(evaluated.items.slice(0, 5).map(p => ({ name: p.name, usable: p.usable, avgDailySales: p.avgDailySales, effectiveThreshold: p.effectiveThreshold, suggestedOrderQty: p.suggestedOrderQty, velocityClass: p.velocityClass })))}\nCâu hỏi người dùng: ${question}\nTrả lời ngắn gọn bằng tiếng Việt (tối đa 6 dòng).`;
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          });
          if (resp.ok) {
            const payload = await resp.json();
            const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) return { ...baseAnswer, engine: 'gemini-2.5-flash-grounded', usedSimulation, answer: text, sections: undefined };
          }
        } catch { /* fallback to deterministic SQL analytics engine */ }
      }
      return { ...baseAnswer, usedSimulation };
    },
  };
}

export const alertsRepository = createAlertsRepository();
