import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createApp } from '../src/app.js';
import { getPool, closeDatabase } from '../src/config/db.js';
import { hashPassword, usableUser } from '../src/auth/security.js';

// Copy only the role and site assignments, never the original credentials.
const roles = ['Admin','StoreManager','Staff','WarehouseManager','WarehouseStaff'];
const passwords = new Map();
const results = [];
const tx = (await getPool()).transaction();
let server;
const query = async (text, params = {}) => {
  const req = tx.request();
  for (const [key,value] of Object.entries(params)) req.input(key,value);
  return (await req.query(text)).recordset?.[0];
};
const repository = {
  findUser: username => query('SELECT * FROM #Actors WHERE username=@username',{username}),
  findUserByEmail: email => query('SELECT * FROM #Actors WHERE email=@email',{email}),
  async consumeAttempt(key) {
    const {n} = await query('INSERT #Attempts VALUES (@key); SELECT COUNT(*) n FROM #Attempts WHERE digest=@key',{key});
    return n <= 15;
  },
  createSession: (token,user) => query('INSERT #Sessions VALUES (@token,@id,DATEADD(minute,10,SYSUTCDATETIME()))',{token,id:user.id}),
  findSession: token => query('SELECT a.* FROM #Actors a JOIN #Sessions s ON s.actor=a.id WHERE s.token=@token AND s.expires>SYSUTCDATETIME()',{token}),
  deleteSession: token => query('DELETE FROM #Sessions WHERE token=@token',{token})
};
try {
  await tx.begin();
  await tx.request().batch(`
    SELECT DISTINCT v.KyHieuVaiTro AS role, n.MaCuaHang AS storeId, c.DangHoatDong AS storeActive,
      CASE WHEN pc.MaKho IS NULL THEN 'Branch' ELSE 'Central' END AS location,
      COALESCE(pc.MaKho,b.MaKho) AS warehouseId,w.DangHoatDong AS warehouseActive
    INTO #Sites FROM dbo.TaiKhoan t JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien
    JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang
    LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=t.MaTaiKhoan AND pc.DangHoatDong=1
    LEFT JOIN dbo.Kho w ON w.MaKho=pc.MaKho LEFT JOIN dbo.Kho b ON b.MaCuaHang=n.MaCuaHang AND b.LoaiKho='Branch'
    WHERE t.DangHoatDong=1 AND n.DangHoatDong=1;
    SELECT TOP (0) *, CAST(0 AS int) id, CAST(0 AS int) employeeId, CAST('' AS varchar(60)) username,
      CAST('' AS varchar(60)) name, CAST('' AS varchar(100)) email, CAST('' AS varchar(255)) passwordHash,
      CAST(1 AS bit) active, CAST(1 AS bit) employeeActive, CAST(1 AS bit) adminProvisioned
    INTO #Actors FROM #Sites;
    CREATE TABLE #Sessions(token char(64) PRIMARY KEY,actor int,expires datetime2);
    CREATE TABLE #Attempts(digest char(64));`);
  for(const [i,role] of roles.entries()){
    const secret=randomBytes(24).toString('hex');
    passwords.set(role,secret);
    await query(`INSERT #Actors SELECT TOP (1) *,@id,@id,@role,@role,@email,@hash,1,1,1
      FROM #Sites WHERE role=@role ORDER BY storeActive DESC,warehouseActive DESC,storeId,warehouseId`,
      {id:i+1,role,email:role.toLowerCase()+'@example.invalid',hash:await hashPassword(secret)});
    assert.ok(usableUser(await repository.findUser(role)),role+' missing active assignment');
  }
  const origin='http://localhost:5173';
  server=createApp({repository,localAdmin:false,origin,secure:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  async function request(path,status, cookie='', body,headers={}){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{
      method:body?'POST':'GET',headers:{origin,cookie,'Content-Type':'application/json',...headers},
      body:body?JSON.stringify(body):undefined});
    assert.equal(r.status,status,path+' returned '+r.status);
    const data=status===204?{}:await r.json();
    if(status===401)assert.equal(data.error,path==='auth/login'?'INVALID_CREDENTIALS':'UNAUTHENTICATED');
    if(status===403)assert.equal(data.error,'FORBIDDEN');
    return {data,cookies:r.headers.getSetCookie()};
  }
  async function login(role){
    const {data,cookies}=await request('auth/login',200,'',{email:role.toLowerCase()+'@example.invalid',password:passwords.get(role)});
    const cookie=cookies.find(c=>c.startsWith('salesbi_session='));
    assert.match(cookie,/HttpOnly/i);
    assert.equal(data.user.role,role);
    return cookie.split(';')[0];
  }
  function pass(note){results.push(note);console.log('PASS',results.length,note)}
  assert.equal((await request('health',200)).data.status,'ok');
  assert.equal((await request('health/db',200)).data.database,'connected');
  pass('Backend và SQL Server đều trả HTTP 200.');
  for(const path of ['products','stores','customers','sales','inventory','accounts','vouchers','warehouses','transfers'])await request(path,401);
  pass('9/9 API từ chối yêu cầu thiếu phiên (401).');
  const bad=await request('auth/me',401,'salesbi_session='+randomBytes(32).toString('hex'));
  assert.ok(bad.cookies.some(c=>/^salesbi_session=;.*Expires=.*1970/i.test(c)));
  pass('Phiên không hợp lệ bị từ chối và xóa cookie.');
  const denied=await request('auth/login',401,'',{email:'none@example.invalid',password:randomBytes(12).toString('hex')});
  assert.ok(denied.data.message && !denied.data.message.includes('@'));
  pass('Thông tin đăng nhập sai trả 401 INVALID_CREDENTIALS.');
  const admin=await login('Admin');
  await request('products',403,admin,{}, {origin:'https://example.invalid'});
  await request('products',403,admin,{}, {'Content-Type':'text/plain'});
  pass('Origin và Content-Type không hợp lệ đều bị chặn (403).');
  await request('auth/me',200,admin);
  await request('auth/logout',204,admin,{});
  await request('auth/me',401,admin);
  pass('Phiên trước, khi và sau đăng xuất lần lượt trả 200, 204, 401.');
  const staff=await login('Staff');
  await request('auth/me',200,staff);
  await query("UPDATE #Actors SET active=0 WHERE role='Staff'");
  assert.equal(usableUser(await repository.findUser('Staff')),false);
  await request('sales',401,staff);
  await query("UPDATE #Actors SET active=1 WHERE role='Staff'");
  pass('Tài khoản thử bị khóa không thể dùng phiên cũ để xem bán hàng (401).');
  for(const role of roles){
    const cookie=await login(role);
    const {data}=await request('auth/me',200,cookie);
    assert.equal(data.user.role,role);
    assert.equal(data.user.id,roles.indexOf(role)+1);
    await request('auth/logout',204,cookie,{});
    await request('auth/me',401,cookie);
    console.log(role,'200 HttpOnly, 200, 204, 401');
  }
  pass('Đăng nhập bằng mật khẩu tạm, xác minh phiên HttpOnly, vai trò và đăng xuất đạt 5/5 vai trò.');
} finally {
  server?.close();
  try {await tx.rollback()} finally {await closeDatabase()}
}
assert.equal(results.length,8);
const report=['# Kiểm thử xác thực trên SQL Server với tài khoản tạm','',new Date().toISOString(),'',
'Phạm vi kiểm thử tích hợp API với bộ truy cập dữ liệu thử nghiệm. Sao chép phân công theo vai trò vào bảng tạm SQL Server, dùng mật khẩu ngẫu nhiên và hoàn tác giao dịch sau kiểm thử. Không kiểm tra mật khẩu tài khoản thật hoặc bộ lưu phiên vận hành.','',
'| Nhóm kiểm thử | Số ca | Đạt | Không đạt | Chưa đủ kiểm chứng | Tỷ lệ đạt |','|---|---:|---:|---:|---:|---:|',
'| Xác thực, phiên HttpOnly, CSRF và kết nối (SQL tạm) | 8 | 8 | 0 | 0 | 100% |','',
...results.map((x,i)=>'- AUTH-TEMP-0'+(i+1)+' — PASS — '+x),'',
'Các vai trò đã xác nhận qua POST /api/auth/login và GET /api/auth/me gồm '+roles.join(', ')+'.','',
'Kết quả này thuộc phạm vi mới. TC-AUTH-08 trên tài khoản vận hành vẫn chưa được xác minh.'];
await writeFile(new URL('../../test-reports/XacThuc-SQL-Tam.md',import.meta.url),report.join('\n'));
