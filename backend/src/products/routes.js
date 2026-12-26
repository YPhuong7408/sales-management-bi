import express from 'express';
import sql from 'mssql';
import { getPool } from '../config/db.js';
import { createProductMutations, productBody } from './mutations.js';

export const productRepository = {
  ...createProductMutations(),
  async list({ search, categoryId, page, pageSize, group = '', brand = '', priceStatus = '', active = '' }) {
    const pool = await getPool();
    const result = await pool.request()
      .input('search', sql.NVarChar(200), search)
      .input('categoryId', sql.Int, categoryId)
      .input('group', sql.NVarChar(100), group)
      .input('brand', sql.NVarChar(100), brand)
      .input('priceStatus', sql.VarChar(10), priceStatus)
      .input('active', sql.VarChar(1), active)
      .input('offset', sql.Int, (page - 1) * pageSize)
      .input('limit', sql.Int, pageSize)
      .query(`SELECT p.MaSanPham AS id, p.MaHangHoa AS sku, p.TenSanPham AS name,
        p.MaNhomSanPham AS categoryId, n.TenNhomSanPham AS category,
        p.DonViTinh AS unit, CONVERT(VARCHAR(40),p.GiaBan) AS price,
        p.NguongNhapLai AS reorderLevel, p.DangHoatDong AS active,
        n.NhomChinh AS mainGroup, p.ThuongHieu AS brand, p.DungTich AS capacity,
        p.QuyCach AS pack, p.NguonThamKhao AS sourceUrl, p.GhiChu AS note,
        p.MaThamChieuNguon AS sourceReference,
        CAST(CASE WHEN p.GiaBan IS NOT NULL AND NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NOT NULL AND p.DangHoatDong=1 THEN 1 ELSE 0 END AS BIT) AS sellable
        FROM dbo.SanPham p JOIN dbo.NhomSanPham n ON n.MaNhomSanPham=p.MaNhomSanPham
        WHERE (@categoryId IS NULL OR p.MaNhomSanPham=@categoryId)
          AND (@group=N'' OR n.NhomChinh=@group) AND (@brand=N'' OR p.ThuongHieu=@brand)
          AND (@priceStatus='' OR (@priceStatus='missing' AND p.GiaBan IS NULL) OR (@priceStatus='priced' AND p.GiaBan IS NOT NULL))
          AND (@active='' OR p.DangHoatDong=CONVERT(BIT,@active))
          AND (@search=N'' OR CHARINDEX(@search,p.TenSanPham)>0 OR CHARINDEX(@search,p.MaHangHoa)>0 OR CHARINDEX(@search,p.MaThamChieuNguon)>0)
        ORDER BY p.MaSanPham DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
        SELECT COUNT(*) AS total FROM dbo.SanPham p JOIN dbo.NhomSanPham n ON n.MaNhomSanPham=p.MaNhomSanPham
        WHERE (@categoryId IS NULL OR p.MaNhomSanPham=@categoryId)
          AND (@group=N'' OR n.NhomChinh=@group) AND (@brand=N'' OR p.ThuongHieu=@brand)
          AND (@priceStatus='' OR (@priceStatus='missing' AND p.GiaBan IS NULL) OR (@priceStatus='priced' AND p.GiaBan IS NOT NULL))
          AND (@active='' OR p.DangHoatDong=CONVERT(BIT,@active))
          AND (@search=N'' OR CHARINDEX(@search,p.TenSanPham)>0 OR CHARINDEX(@search,p.MaHangHoa)>0 OR CHARINDEX(@search,p.MaThamChieuNguon)>0);`);
    return { data: result.recordsets[0], pagination: { page, pageSize, total: result.recordsets[1][0].total } };
  },
  async categories() {
    const pool = await getPool();
    return (await pool.request().query(`SELECT n.MaNhomSanPham AS id, n.TenNhomSanPham AS name, n.NhomChinh AS mainGroup,
      COUNT(p.MaSanPham) AS productCount FROM dbo.NhomSanPham n LEFT JOIN dbo.SanPham p ON p.MaNhomSanPham=n.MaNhomSanPham
      GROUP BY n.MaNhomSanPham,n.TenNhomSanPham,n.NhomChinh ORDER BY n.NhomChinh,n.TenNhomSanPham`)).recordset;
  },
  async brands() {
    return (await (await getPool()).request().query(`SELECT DISTINCT ThuongHieu AS name FROM dbo.SanPham WHERE ThuongHieu IS NOT NULL ORDER BY ThuongHieu`)).recordset.map(r => r.name);
  },
  async saveCategory(id, { name, mainGroup }) {
    const request = (await getPool()).request().input('id', sql.Int, id)
      .input('name', sql.NVarChar(100), name).input('group', sql.NVarChar(100), mainGroup);
    try {
      const result = await request.query(id === null ? `INSERT dbo.NhomSanPham(TenNhomSanPham,NhomChinh)
        OUTPUT inserted.MaNhomSanPham AS id VALUES(@name,@group)` : `UPDATE dbo.NhomSanPham SET TenNhomSanPham=@name,NhomChinh=@group
        OUTPUT inserted.MaNhomSanPham AS id WHERE MaNhomSanPham=@id`);
      if (!result.recordset.length) throw Object.assign(new Error(), { code: 'CATEGORY_NOT_FOUND' });
      return result.recordset[0].id;
    } catch (error) {
      if ([2601, 2627].includes(error.number)) throw Object.assign(new Error(), { code: 'CATEGORY_CONFLICT' });
      throw error;
    }
  },
  async deleteCategory(id) {
    try {
      const result = await (await getPool()).request().input('id', sql.Int, id)
        .query('DELETE dbo.NhomSanPham OUTPUT deleted.MaNhomSanPham AS id WHERE MaNhomSanPham=@id');
      if (!result.recordset.length) throw Object.assign(new Error(), { code: 'CATEGORY_NOT_FOUND' });
    } catch (error) {
      // The FK is the atomic guard, including a simultaneous product insert.
      if (error.number === 547) throw Object.assign(new Error(), { code: 'CATEGORY_IN_USE' });
      throw error;
    }
  },
};

export function createProductsRouter({ productStore = productRepository } = {}) {
  const router = express.Router();
  router.get('/products', async (req, res, next) => {
    const { search = '', categoryId, page = '1', pageSize = '20', group = '', brand = '', priceStatus = '', active = '' } = req.query;
    const integer = (v, max) => typeof v === 'string' && /^[1-9]\d*$/.test(v) && Number(v) <= max;
    if (typeof search !== 'string' || search.length > 200 || !integer(page, 1000000) ||
      !integer(pageSize, 100) || (categoryId !== undefined && !integer(categoryId, 2147483647)) ||
      typeof group !== 'string' || group.length > 100 || typeof brand !== 'string' || brand.length > 100 ||
      !['', 'missing', 'priced'].includes(priceStatus) || !['', '0', '1'].includes(active)) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Bộ lọc hoặc phân trang không hợp lệ.' });
    }
    try {
      res.set('Cache-Control', 'no-store');
      res.json(await productStore.list({ search: search.trim(), categoryId: categoryId ? Number(categoryId) : null,
        page: Number(page), pageSize: Number(pageSize), group, brand, priceStatus, active }));
    } catch (error) { next(error); }
  });
  router.get('/categories', async (_req, res, next) => {
    try { res.set('Cache-Control', 'no-store'); res.json({ data: await productStore.categories() }); }
    catch (error) { next(error); }
  });
  router.get('/products/filters', async (_req, res, next) => {
    try { res.json({ brands: await productStore.brands() }); } catch (error) { next(error); }
  });
  const adminOnly = (req, res, next) => req.user.role === 'Admin' ? next() : res.status(403).json({ error: 'FORBIDDEN' });
  const run = work => async(req,res,next)=>{try{await work(req,res);}catch(error){next(error);}};
  const productId = req => {if(!/^[1-9]\d*$/.test(req.params.id)||Number(req.params.id)>2147483647)throw Object.assign(new Error(),{code:'PRODUCT_VALIDATION'});return Number(req.params.id);};
  const expected = body => {if(!/^[a-f0-9]{64}$/.test(body?.version??''))throw Object.assign(new Error(),{code:'PRODUCT_VALIDATION'});return body.version;};
  router.get('/products/:id',run(async(req,res)=>{res.set('Cache-Control','no-store');res.json({data:await productStore.getProduct(productId(req))});}));
  router.post('/products',adminOnly,run(async(req,res)=>{const data=productBody(req.body);if(data.version)throw Object.assign(new Error(),{code:'PRODUCT_VALIDATION'});res.status(201).json({id:await productStore.saveProduct(null,data)});}));
  router.patch('/products/:id',adminOnly,run(async(req,res)=>{const data=productBody(req.body);expected(data);res.json({id:await productStore.saveProduct(productId(req),data)});}));
  router.patch('/products/:id/status',adminOnly,run(async(req,res)=>{if(typeof req.body?.active!=='boolean'||Object.keys(req.body).some(k=>!['active','version'].includes(k)))throw Object.assign(new Error(),{code:'PRODUCT_VALIDATION'});await productStore.productStatus(productId(req),req.body.active,expected(req.body));res.json({success:true});}));
  router.delete('/products/:id',adminOnly,run(async(req,res)=>{if(Object.keys(req.body??{}).some(k=>k!=='version'))throw Object.assign(new Error(),{code:'PRODUCT_VALIDATION'});await productStore.deleteProduct(productId(req),expected(req.body));res.status(204).end();}));
  const categoryBody = (req, res, next) => {
    const body = req.body ?? {};
    if (Object.keys(body).some(k => !['name', 'mainGroup'].includes(k)) ||
      ['name', 'mainGroup'].some(k => typeof body[k] !== 'string' || !body[k].trim() || body[k].trim().length > 100)) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Nhập tên loại và nhóm chính, tối đa 100 ký tự mỗi trường.' });
    }
    next();
  };
  router.post('/categories', adminOnly, categoryBody, async (req, res, next) => {
    try { res.status(201).json({ id: await productStore.saveCategory(null, { name: req.body.name.trim(), mainGroup: req.body.mainGroup.trim() }) }); }
    catch (error) { next(error); }
  });
  router.use('/categories/:id', (req, res, next) => {
    if (!/^[1-9]\d*$/.test(req.params.id) || Number(req.params.id) > 2147483647) return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Mã loại không hợp lệ.' });
    next();
  });
  router.patch('/categories/:id', adminOnly, categoryBody, async (req, res, next) => {
    try { res.json({ id: await productStore.saveCategory(Number(req.params.id), { name: req.body.name.trim(), mainGroup: req.body.mainGroup.trim() }) }); }
    catch (error) { next(error); }
  });
  router.delete('/categories/:id', adminOnly, async (req, res, next) => {
    try { await productStore.deleteCategory(Number(req.params.id)); res.status(204).end(); } catch (error) { next(error); }
  });
  router.use((error, _req, res, next) => {
    const productError={PRODUCT_VALIDATION:[400,'Kiểm tra mã, tên, nhóm, giá bán và các trường sản phẩm.'],PRODUCT_CATEGORY:[400,'Nhóm sản phẩm không tồn tại.'],
      PRODUCT_NOT_FOUND:[404,'Không tìm thấy sản phẩm.'],PRODUCT_DUPLICATE:[409,'Mã sản phẩm hoặc mã tham chiếu nguồn đã tồn tại.'],PRODUCT_VERSION:[409,'Sản phẩm đã thay đổi. Tải lại trước khi lưu hoặc xóa.'],
      PRODUCT_IDENTITY:[409,'Sản phẩm đã có dữ liệu liên quan; không đổi mã, đơn vị, dung tích, quy cách hoặc mã tham chiếu.'],PRODUCT_IN_USE:[409,'Sản phẩm đã có dữ liệu liên quan. Hãy chọn Ngừng kinh doanh để giữ lịch sử.']}[error.code];
    if(productError)return res.status(productError[0]).json({error:error.code,message:productError[1]});
    if(error.number===229)return res.status(503).json({error:'PRODUCT_PERMISSIONS',message:'Backend chưa được cấp đủ quyền SQL cho quản lý sản phẩm. Vui lòng liên hệ Admin.'});
    if(error.number===1205)return res.status(409).json({error:'PRODUCT_CONCURRENCY',message:'Sản phẩm đang được xử lý đồng thời. Vui lòng tải lại.'});
    const mapped = { CATEGORY_CONFLICT: [409, 'Tên loại sản phẩm đã tồn tại.'], CATEGORY_IN_USE: [409, 'Loại đang có sản phẩm. Hãy chuyển sản phẩm sang loại khác trước khi xóa.'], CATEGORY_NOT_FOUND: [404, 'Không tìm thấy loại sản phẩm.'] }[error.code];
    if (!mapped) return next(error);
    res.status(mapped[0]).json({ error: error.code, message: mapped[1] });
  });
  return router;
}
