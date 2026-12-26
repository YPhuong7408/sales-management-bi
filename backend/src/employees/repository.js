import {createSelfAttendanceRepository} from './self-service-repository.js';
import {newToken} from '../auth/security.js';
import sql from 'mssql';
import { getPool } from '../config/db.js';
import { hrError, calculateAttendance, summarize, schedule, localNow, timestamp } from './domain.js';

const v = field => `LOWER(CONVERT(VARCHAR(16),CONVERT(VARBINARY(8),${field}),2))`;
const scope = alias => `(@admin=1 OR (@staff=1 AND ${alias}.MaNhanVien=@person) OR (@staff=0 AND ${alias}.MaCuaHang=@branch))`;
const shiftSelect = `MaCa AS id,TenCa AS name,PhutBatDau AS start,PhutKetThuc AS [end],PhutNghi AS breakMinutes,
 ChoPhepTre AS lateGrace,ChoPhepVeSom AS earlyGrace,TangCaToiThieu AS overtimeMinimum,DangHoatDong AS active,${v('PhienBan')} AS version`;
const leaveSelect = `l.MaDon AS id,l.MaNhanVien AS employeeId,n.HoTen AS name,l.MaCuaHang AS storeId,c.TenCuaHang AS storeName,
 CONVERT(VARCHAR(10),l.TuNgay,23) AS [from],CONVERT(VARCHAR(10),l.DenNgay,23) AS [to],l.HuongLuong AS paid,l.SoNgay AS days,
 l.LyDo AS reason,l.TrangThai AS status,l.LyDoXuLy AS decisionNote,${v('l.PhienBan')} AS version`;
export function createEmployeeRepository(poolProvider = getPool, nowProvider = localNow) {
  async function pool(ready = true) {
    const p = await poolProvider();
    const status = (await p.request().query(`SELECT DB_NAME() AS name,CASE WHEN OBJECT_ID('dbo.NhatKyNhanSu','U') IS NULL THEN 0 ELSE 1 END AS ready`)).recordset[0];
    if (status.name !== 'QuanLyBanHangBI' && !/^SalesBI_HRTest_\d+$/.test(status.name)) throw hrError('HR_TARGET');
    if (ready && !status.ready) throw hrError('HR_NOT_READY');
    return p;
  }
  async function selfReady(p){return Boolean((await p.request().query("SELECT CASE WHEN OBJECT_ID('dbo.SuKienChamCong') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0].ready);}
  function bind(request, user) {
    if (!['Admin', 'Staff', 'StoreManager'].includes(user.role) || (user.role !== 'Admin' && (!user.employeeId || !user.storeId))) throw hrError('HR_FORBIDDEN');
    return request.input('admin', sql.Bit, user.role === 'Admin').input('staff', sql.Bit, user.role === 'Staff')
      .input('person', sql.Int, user.employeeId ?? null).input('branch', sql.Int, user.storeId ?? null);
  }
  const request = tx => new sql.Request(tx);
  function manager(user) { if (!['Admin', 'StoreManager'].includes(user.role)) throw hrError('HR_FORBIDDEN'); }
  function admin(user) { if (user.role !== 'Admin') throw hrError('HR_FORBIDDEN'); }
  async function atomic(work) {
    const tx = new sql.Transaction(await pool()); await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try { const result = await work(tx); await tx.commit(); return result; }
    catch (error) { await tx.rollback().catch(() => {}); if ([2601, 2627].includes(error.number)) throw hrError('HR_DUPLICATE'); throw error; }
  }
  async function lock(tx, employeeId) {
    await request(tx).input('resource', sql.NVarChar(255), `HR:Employee:${employeeId}`).query(`DECLARE @r INT;
      EXEC @r=sys.sp_getapplock @Resource=@resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
      IF @r<0 THROW 55401,'Employee is being updated',1;`);
  }
  async function audit(tx, user, type, id, action, data = {}) {
    await request(tx).input('type', sql.VarChar(30), type).input('id', sql.Int, id).input('action', sql.VarChar(30), action)
      .input('account', sql.Int, user.id ?? null).input('employee', sql.Int, user.employeeId ?? null)
      .input('role', sql.VarChar(30), user.role).input('local', sql.Bit, user.localAdmin === true)
      .input('data', sql.NVarChar(2000), JSON.stringify(data)).query(`INSERT dbo.NhatKyNhanSu(DoiTuong,MaDoiTuong,HanhDong,MaTaiKhoan,MaNhanVien,VaiTro,AdminCucBo,DuLieu)
      VALUES(@type,@id,@action,@account,@employee,@role,@local,@data)`);
  }
  async function person(tx, user, employeeId) {
    const row = (await bind(request(tx), user).input('employee', sql.Int, employeeId).query(`SELECT n.MaNhanVien AS id,n.MaCuaHang AS storeId
      FROM dbo.NhanVien n JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang
      WHERE n.MaNhanVien=@employee AND n.DangHoatDong=1 AND c.DangHoatDong=1 AND ${scope('n')}`)).recordset[0];
    if (!row) throw hrError('HR_NOT_FOUND'); return row;
  }
  function ranged(req, filters) {
    return req.input('from', sql.Date, filters.from).input('to', sql.Date, filters.to)
      .input('employee', sql.Int, filters.employeeId).input('store', sql.Int, filters.storeId);
  }
  async function ensureFilter(user, filters) {
    if (user.role === 'Staff' && filters.employeeId && filters.employeeId !== user.employeeId) throw hrError('HR_FORBIDDEN');
    if (user.role !== 'Admin' && filters.storeId && filters.storeId !== user.storeId) throw hrError('HR_FORBIDDEN');
    if (filters.employeeId && user.role !== 'Admin') {
      const found = (await bind((await pool()).request(), user).input('employee', sql.Int, filters.employeeId)
        .query(`SELECT 1 FROM dbo.NhanVien n WHERE n.MaNhanVien=@employee AND ${scope('n')}`)).recordset.length;
      if (!found) throw hrError('HR_FORBIDDEN');
    }
  }
  async function assignment(tx, user, id) {
    const row = (await bind(request(tx), user).input('id', sql.Int, id).query(`SELECT a.MaPhanCa AS id,a.MaNhanVien AS employeeId,a.MaCuaHang AS storeId,
      CONVERT(VARCHAR(10),a.NgayLam,23) AS day,CONVERT(VARCHAR(19),a.BatDau,126) AS startAt,CONVERT(VARCHAR(19),a.KetThuc,126) AS endAt,
      ${v('a.PhienBan')} AS version FROM dbo.PhanCaNhanVien a WHERE a.MaPhanCa=@id AND a.DangHoatDong=1 AND ${scope('a')}`)).recordset[0];
    if (!row) throw hrError('HR_NOT_FOUND'); return row;
  }
  async function openLeave(tx, assignmentId) {
    return (await request(tx).input('assignment', sql.Int, assignmentId).query(`SELECT 1 FROM dbo.ChiTietCaNghiPhep d JOIN dbo.DonNghiPhep l ON l.MaDon=d.MaDon
      WHERE d.MaPhanCa=@assignment AND l.TrangThai IN('Pending','Approved')`)).recordset.length > 0;
  }
  const api = {
    async employees(user) {
      return (await bind((await pool(false)).request(), user).query(`SELECT n.MaNhanVien AS id,n.KyHieuNhanVien AS code,n.HoTen AS name,n.MaCuaHang AS storeId,
        c.TenCuaHang AS storeName,n.SoDienThoai AS phone,n.DangHoatDong AS active,v.KyHieuVaiTro AS role
        ${user.role==='Admin' ? ",CONVERT(char(10),n.NgayVaoLam,23) hireDate,CONVERT(char(16),CONVERT(binary(8),n.PhienBanHoSo),2) version,n.HoSoMoPhong demo" : ""}
        FROM dbo.NhanVien n LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang LEFT JOIN dbo.TaiKhoan a ON a.MaNhanVien=n.MaNhanVien
        LEFT JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro WHERE ${scope('n')} ORDER BY n.HoTen`)).recordset;
    },
    async profile(user,id) {
      admin(user);
      const row=(await (await pool(false)).request().input('id',sql.Int,id).query(`
        SELECT MaNhanVien id,HoTen name,SoDienThoai phone,CCCD nationalId,
          CONVERT(char(10),NgaySinh,23) birthDate,CONVERT(char(10),NgayVaoLam,23) hireDate,
          HoSoMoPhong demo,CONVERT(char(16),CONVERT(binary(8),PhienBanHoSo),2) version
        FROM dbo.NhanVien WHERE MaNhanVien=@id`)).recordset[0];
      if(!row) throw hrError('HR_NOT_FOUND');
      return row;
    },
    async saveProfile(user,id,data) {
      admin(user);
      return atomic(async tx=>{
        const r=request(tx).input('name',sql.NVarChar(120),data.name).input('phone',sql.VarChar(20),data.phone)
          .input('birth',sql.Char(10),data.birthDate).input('hire',sql.Char(10),data.hireDate)
          .input('national',sql.VarChar(12),data.nationalId).input('demo',sql.Bit,data.demo)
          .input('id',sql.Int,id).input('version',sql.Char(16),data.version)
          .input('code',sql.VarChar(20),'NV_'+newToken().slice(0,12));
        const saved=(await r.query(`DECLARE @saved TABLE(id int);
          ${id ? `UPDATE dbo.NhanVien SET HoTen=@name,SoDienThoai=@phone,NgaySinh=@birth,NgayVaoLam=@hire,CCCD=@national,HoSoMoPhong=@demo
            OUTPUT inserted.MaNhanVien INTO @saved WHERE MaNhanVien=@id AND PhienBanHoSo=CONVERT(binary(8),@version,2)` :
            `INSERT dbo.NhanVien(KyHieuNhanVien,HoTen,SoDienThoai,NgaySinh,NgayVaoLam,CCCD,HoSoMoPhong)
             OUTPUT inserted.MaNhanVien INTO @saved VALUES(@code,@name,@phone,@birth,@hire,@national,@demo)`};
          SELECT id FROM @saved`)).recordset[0];
        if(!saved) throw hrError('HR_CONFLICT');
        return saved.id;
      });
    },
    async setEmployment(user,id,active,version) {
      admin(user);
      return atomic(async tx=>{
        const row=(await request(tx).input('id',sql.Int,id).input('version',sql.Char(16),version).query(`
          SELECT t.MaTaiKhoan accountId,v.KyHieuVaiTro role,n.DangHoatDong active
          FROM dbo.NhanVien n WITH(UPDLOCK,HOLDLOCK)
          LEFT JOIN dbo.TaiKhoan t ON n.MaNhanVien=t.MaNhanVien
          LEFT JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro
          WHERE n.MaNhanVien=@id AND n.PhienBanHoSo=CONVERT(binary(8),@version,2)`)).recordset[0];
        if(!row || row.active===active) throw hrError('HR_CONFLICT');
        if(!active && (row.role==='Admin'||user.employeeId===id)) throw hrError('HR_PROTECTED');
        if(!active && row.accountId){
          const pending=await request(tx).input('account',sql.Int,row.accountId).query(
            "SELECT TOP(1) 1 FROM dbo.QuyTrinhCapHang WHERE MaTaiKhoanKhoXuLy=@account AND TrangThai NOT IN ('Completed','Rejected','Cancelled')");
          if(pending.recordset.length) throw hrError('HR_PENDING');
          await request(tx).input('account',sql.Int,row.accountId).query(`
            UPDATE dbo.TaiKhoan SET DangHoatDong=0 WHERE MaTaiKhoan=@account;
            DELETE FROM dbo.PhienDangNhap WHERE MaTaiKhoan=@account;
            UPDATE dbo.TokenEmail SET DaSuDungLuc=SYSUTCDATETIME() WHERE MaTaiKhoan=@account AND DaSuDungLuc IS NULL;`);
        }
        await request(tx).input('id',sql.Int,id).input('active',sql.Bit,active)
          .query('UPDATE dbo.NhanVien SET DangHoatDong=@active WHERE MaNhanVien=@id');
      });
    },
    async options(user) {
      const p = await pool();
      const stores = (await bind(p.request(), user).query(`SELECT MaCuaHang AS id,TenCuaHang AS name FROM dbo.CuaHang WHERE DangHoatDong=1 AND (@admin=1 OR MaCuaHang=@branch) ORDER BY TenCuaHang`)).recordset;
      const selfServiceReady=await selfReady(p);
      const shifts = (await p.request().query(`SELECT ${shiftSelect}${selfServiceReady?',KhoangNghiJSON AS breaksJson':''} FROM dbo.CaLamViec ORDER BY MaCa`)).recordset;
      return { employees: await api.employees(user), stores, shifts, selfServiceReady };
    },
    async saveShift(user, data, id = null) {
      admin(user);
      return atomic(async tx => {
        const isV2=await selfReady(await pool());
        if(isV2&&data.breakMinutes>0&&!data.breaks)throw hrError('HR_BREAKS_REQUIRED');
        const req = request(tx).input('breaks',sql.NVarChar(2000),JSON.stringify(data.breaks??[])).input('id', sql.Int, id).input('name', sql.NVarChar(120), data.name).input('start', sql.Int, data.start).input('end', sql.Int, data.end)
          .input('break', sql.Int, data.breakMinutes).input('late', sql.Int, data.lateGrace).input('early', sql.Int, data.earlyGrace)
          .input('ot', sql.Int, data.overtimeMinimum).input('active', sql.Bit, data.active).input('account', sql.Int, user.id ?? null)
          .input('version', sql.VarBinary(8), data.version ? Buffer.from(data.version, 'hex') : null);
        const result = await req.query(id ? `UPDATE dbo.CaLamViec SET TenCa=@name,PhutBatDau=@start,PhutKetThuc=@end,PhutNghi=@break,
          ChoPhepTre=@late,ChoPhepVeSom=@early,TangCaToiThieu=@ot,DangHoatDong=@active,MaNguoiCapNhat=@account,NgayCapNhat=SYSUTCDATETIME()${isV2?',KhoangNghiJSON=@breaks':''}
          OUTPUT inserted.MaCa AS id WHERE MaCa=@id AND PhienBan=@version` : `INSERT dbo.CaLamViec(TenCa,PhutBatDau,PhutKetThuc,PhutNghi,ChoPhepTre,ChoPhepVeSom,TangCaToiThieu,DangHoatDong,MaNguoiCapNhat${isV2?',KhoangNghiJSON':''})
          OUTPUT inserted.MaCa AS id VALUES(@name,@start,@end,@break,@late,@early,@ot,@active,@account${isV2?',@breaks':''})`);
        if (!result.recordset.length) throw hrError('HR_CONFLICT');
        const saved = result.recordset[0].id; await audit(tx, user, 'Shift', saved, id ? 'Update' : 'Create', data); return saved;
      });
    },
    async assign(user, data) {
      manager(user);
      return atomic(async tx => {
        await lock(tx, data.employeeId); const employee = await person(tx, user, data.employeeId);
        const isV2=await selfReady(await pool());
        const shift = (await request(tx).input('shift', sql.Int, data.shiftId).query(`SELECT ${shiftSelect}${isV2?',KhoangNghiJSON AS breaksJson':''} FROM dbo.CaLamViec WITH(HOLDLOCK) WHERE MaCa=@shift AND DangHoatDong=1`)).recordset[0];
        if (!shift) throw hrError('HR_SHIFT');
        if(isV2){if(shift.breakMinutes>0&&!shift.breaksJson)throw hrError('HR_BREAKS_REQUIRED');shift.breaks=JSON.parse(shift.breaksJson??'[]');}
        const times = schedule(data.day, shift);
        if(isV2&&(await request(tx).input('employee',sql.Int,employee.id).input('start',sql.VarChar(19),times.startAt).input('end',sql.VarChar(19),times.endAt).query("SELECT 1 FROM dbo.YeuCauTangCa WHERE MaNhanVien=@employee AND TrangThai IN('Pending','Approved','Finalized') AND BatDau<CONVERT(DATETIME2,@end,126) AND KetThuc>CONVERT(DATETIME2,@start,126)")).recordset.length)throw hrError('HR_OVERLAP');
        const req = request(tx).input('employee', sql.Int, employee.id).input('day', sql.Date, data.day).input('start', sql.VarChar(19), times.startAt).input('end', sql.VarChar(19), times.endAt);
        if ((await req.query(`SELECT 1 FROM dbo.PhanCaNhanVien WHERE MaNhanVien=@employee AND DangHoatDong=1 AND BatDau<CONVERT(DATETIME2,@end,126) AND KetThuc>CONVERT(DATETIME2,@start,126);
          SELECT 1 FROM dbo.DonNghiPhep WHERE MaNhanVien=@employee AND TrangThai IN('Pending','Approved') AND @day BETWEEN TuNgay AND DenNgay`)).recordsets.some(rows => rows.length)) throw hrError('HR_OVERLAP');
        const id = (await request(tx).input('employee', sql.Int, employee.id).input('store', sql.Int, employee.storeId).input('day', sql.Date, data.day)
          .input('shift', sql.Int, shift.id).input('start', sql.VarChar(19), times.startAt).input('end', sql.VarChar(19), times.endAt)
          .input('rule', sql.NVarChar(sql.MAX), JSON.stringify(shift)).input('account', sql.Int, user.id ?? null)
          .query(`INSERT dbo.PhanCaNhanVien(MaNhanVien,MaCuaHang,MaCa,NgayLam,BatDau,KetThuc,CauHinhCa,MaNguoiTao${isV2?',PhienBanQuyTac':''})
          OUTPUT inserted.MaPhanCa AS id VALUES(@employee,@store,@shift,@day,CONVERT(DATETIME2,@start,126),CONVERT(DATETIME2,@end,126),@rule,@account${isV2?',2':''})`)).recordset[0].id;
        await audit(tx, user, 'Assignment', id, 'Create', { employeeId: employee.id, day: data.day, shiftId: shift.id }); return id;
      });
    },
    async cancelAssignment(user, id, version) {
      manager(user);
      return atomic(async tx => {
        const row = await assignment(tx, user, id); await lock(tx, row.employeeId);
        if(await selfReady(await pool())&&(await request(tx).input('id',sql.Int,id).query('SELECT MaPhanCa FROM dbo.SuKienChamCong WHERE MaPhanCa=@id UNION ALL SELECT MaPhanCa FROM dbo.YeuCauTangCa WHERE MaPhanCa=@id UNION ALL SELECT MaPhanCa FROM dbo.YeuCauGiaiTrinhChamCong WHERE MaPhanCa=@id')).recordset.length)throw hrError('HR_CONFLICT');
        if (row.version !== version || await openLeave(tx, id) || (await request(tx).input('id', sql.Int, id).query('SELECT 1 FROM dbo.ChamCongNhanVien WHERE MaPhanCa=@id')).recordset.length) throw hrError('HR_CONFLICT');
        const changed = await request(tx).input('id', sql.Int, id).input('version', sql.VarBinary(8), Buffer.from(version, 'hex')).query('UPDATE dbo.PhanCaNhanVien SET DangHoatDong=0 WHERE MaPhanCa=@id AND PhienBan=@version');
        if (!changed.rowsAffected[0]) throw hrError('HR_CONFLICT'); await audit(tx, user, 'Assignment', id, 'Cancel');
      });
    },
    async attendance(user, filters) {
      await ensureFilter(user, filters);
      if(await selfReady(await pool())){
        const report=await createSelfAttendanceRepository(poolProvider).list(user,filters);
        const data=report.data.map(row=>({...row,overtimeMinutes:row.confirmedOvertimeMinutes,lateMinutes:row.rawLateMinutes,earlyMinutes:row.rawEarlyMinutes,ended:row.endAt<=report.serverNow}));
        const eligible=data.filter(row=>row.ended&&!row.leaveApproved);
        return {data,summary:{...report.summary,workDays:new Set(data.filter(row=>row.complete&&!row.leaveApproved).map(row=>`${row.employeeId}|${row.day}`)).size,overtimeMinutes:report.summary.confirmedOvertimeMinutes,leaveDays:new Set(data.filter(row=>row.leaveApproved).map(row=>`${row.employeeId}|${row.day}`)).size,attendanceRate:eligible.length?Math.round(eligible.filter(row=>row.complete).length*10000/eligible.length)/100:null}};
      }
      const rows = (await ranged(bind((await pool()).request(), user), filters).query(`SELECT TOP(2001) a.MaPhanCa AS id,a.MaNhanVien AS employeeId,n.HoTen AS name,
        a.MaCuaHang AS storeId,c.TenCuaHang AS storeName,CONVERT(VARCHAR(10),a.NgayLam,23) AS day,
        CONVERT(VARCHAR(19),a.BatDau,126) AS startAt,CONVERT(VARCHAR(19),a.KetThuc,126) AS endAt,a.CauHinhCa AS [rule],
        ${v('a.PhienBan')} AS assignmentVersion,${v('t.PhienBan')} AS version,
        CONVERT(VARCHAR(19),t.GioVao,126) AS inAt,CONVERT(VARCHAR(19),t.GioRa,126) AS outAt,t.VangMat AS absent,t.GhiChu AS note,
        CONVERT(BIT,CASE WHEN EXISTS(SELECT 1 FROM dbo.ChiTietCaNghiPhep d JOIN dbo.DonNghiPhep l ON l.MaDon=d.MaDon WHERE d.MaPhanCa=a.MaPhanCa AND l.TrangThai='Approved') THEN 1 ELSE 0 END) AS leaveApproved
        FROM dbo.PhanCaNhanVien a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.CuaHang c ON c.MaCuaHang=a.MaCuaHang
        LEFT JOIN dbo.ChamCongNhanVien t ON t.MaPhanCa=a.MaPhanCa WHERE a.DangHoatDong=1 AND ${scope('a')}
        AND a.NgayLam BETWEEN @from AND @to AND (@employee IS NULL OR a.MaNhanVien=@employee) AND (@store IS NULL OR a.MaCuaHang=@store)
        ORDER BY a.NgayLam DESC,n.HoTen,a.BatDau`)).recordset;
      if (rows.length > 2000) throw hrError('HR_TOO_MANY');
      const data = rows.map(row => calculateAttendance(row, nowProvider())); return { data, summary: summarize(data) };
    },
    async saveAttendance(user, id, data) {
      manager(user);
      return atomic(async tx => {
        const row = await assignment(tx, user, id); await lock(tx, row.employeeId);
        if(await selfReady(await pool())&&(await request(tx).input('id',sql.Int,id).query('SELECT 1 FROM dbo.PhanCaNhanVien WHERE MaPhanCa=@id AND PhienBanQuyTac=2')).recordset.length)throw hrError('HR_SELF_ONLY');
        if (await openLeave(tx, id)) throw hrError('HR_LEAVE_CONFLICT');
        if ((data.absent && row.endAt > nowProvider()) || (!data.absent && (data.inAt > nowProvider() || data.outAt > nowProvider()))) throw hrError('HR_FUTURE');
        if (!data.absent && (data.inAt.slice(0, 10) < row.day || data.inAt.slice(0, 10) > row.endAt.slice(0, 10) || timestamp(data.outAt) > timestamp(row.endAt) + 86400000)) throw hrError();
        const req = request(tx).input('id', sql.Int, id).input('in', sql.VarChar(19), data.inAt).input('out', sql.VarChar(19), data.outAt)
          .input('absent', sql.Bit, data.absent).input('note', sql.NVarChar(500), data.note).input('account', sql.Int, user.id ?? null)
          .input('version', sql.VarBinary(8), data.version ? Buffer.from(data.version, 'hex') : null);
        const result = await req.query(data.version ? `UPDATE dbo.ChamCongNhanVien SET GioVao=CONVERT(DATETIME2,@in,126),GioRa=CONVERT(DATETIME2,@out,126),VangMat=@absent,GhiChu=@note,
          MaNguoiCapNhat=@account,NgayCapNhat=SYSUTCDATETIME() WHERE MaPhanCa=@id AND PhienBan=@version` : `INSERT dbo.ChamCongNhanVien(MaPhanCa,GioVao,GioRa,VangMat,GhiChu,MaNguoiTao,MaNguoiCapNhat)
          VALUES(@id,CONVERT(DATETIME2,@in,126),CONVERT(DATETIME2,@out,126),@absent,@note,@account,@account)`);
        if (!result.rowsAffected[0]) throw hrError('HR_CONFLICT'); await audit(tx, user, 'Attendance', id, data.version ? 'Update' : 'Create');
      });
    },
    async leaves(user, filters) {
      await ensureFilter(user, filters);
      const rows = (await ranged(bind((await pool()).request(), user), filters).query(`SELECT TOP(2001) ${leaveSelect} FROM dbo.DonNghiPhep l
        JOIN dbo.NhanVien n ON n.MaNhanVien=l.MaNhanVien JOIN dbo.CuaHang c ON c.MaCuaHang=l.MaCuaHang
        WHERE ${scope('l')} AND l.TuNgay<=@to AND l.DenNgay>=@from AND (@employee IS NULL OR l.MaNhanVien=@employee) AND (@store IS NULL OR l.MaCuaHang=@store) ORDER BY l.MaDon DESC`)).recordset;
      if (rows.length > 2000) throw hrError('HR_TOO_MANY'); return rows;
    },
    async requestLeave(user, data) {
      if (user.role !== 'Admin' && data.employeeId !== user.employeeId) throw hrError('HR_FORBIDDEN');
      return atomic(async tx => {
        await lock(tx, data.employeeId); const employee = await person(tx, user, data.employeeId);
        const result = await request(tx).input('employee', sql.Int, data.employeeId).input('store', sql.Int, employee.storeId).input('from', sql.Date, data.from).input('to', sql.Date, data.to)
          .query(`SELECT 1 FROM dbo.DonNghiPhep WHERE MaNhanVien=@employee AND TrangThai IN('Pending','Approved') AND TuNgay<=@to AND DenNgay>=@from;
          SELECT a.MaPhanCa AS id,CONVERT(VARCHAR(10),a.NgayLam,23) AS day,t.MaPhanCa AS attendanceId FROM dbo.PhanCaNhanVien a
          LEFT JOIN dbo.ChamCongNhanVien t ON t.MaPhanCa=a.MaPhanCa WHERE a.MaNhanVien=@employee AND a.MaCuaHang=@store AND a.DangHoatDong=1 AND a.NgayLam BETWEEN @from AND @to`);
        if (result.recordsets[0].length) throw hrError('HR_OVERLAP');
        const assignments = result.recordsets[1];
        if(await selfReady(await pool())&&(await request(tx).input('employee',sql.Int,data.employeeId).input('from',sql.Date,data.from).input('to',sql.Date,data.to).query("SELECT 1 FROM dbo.PhanCaNhanVien a WHERE a.MaNhanVien=@employee AND a.NgayLam BETWEEN @from AND @to AND (EXISTS(SELECT 1 FROM dbo.SuKienChamCong e WHERE e.MaPhanCa=a.MaPhanCa) OR EXISTS(SELECT 1 FROM dbo.LichSuDieuChinhChamCong d WHERE d.MaPhanCa=a.MaPhanCa) OR EXISTS(SELECT 1 FROM dbo.YeuCauTangCa o WHERE o.MaPhanCa=a.MaPhanCa AND o.TrangThai IN('Pending','Approved','Finalized')))")).recordset.length)throw hrError('HR_LEAVE_CONFLICT');
        if (!assignments.length || assignments.some(row => row.attendanceId)) throw hrError('HR_LEAVE_CONFLICT');
        if (data.from < nowProvider().slice(0, 10)) throw hrError('HR_PAST_LEAVE');
        if (data.paid && !(await request(tx).input('employee', sql.Int, data.employeeId).input('year', sql.Int, Number(data.from.slice(0, 4)))
          .query('SELECT 1 FROM dbo.HanMucPhepNam WHERE MaNhanVien=@employee AND Nam=@year')).recordset.length) throw hrError('HR_NO_QUOTA');
        const days = new Set(assignments.map(row => row.day)).size;
        const id = (await request(tx).input('employee', sql.Int, data.employeeId).input('store', sql.Int, employee.storeId).input('from', sql.Date, data.from).input('to', sql.Date, data.to)
          .input('paid', sql.Bit, data.paid).input('days', sql.Int, days).input('reason', sql.NVarChar(500), data.reason).input('account', sql.Int, user.id ?? null)
          .query(`INSERT dbo.DonNghiPhep(MaNhanVien,MaCuaHang,TuNgay,DenNgay,HuongLuong,SoNgay,LyDo,MaNguoiTao)
          OUTPUT inserted.MaDon AS id VALUES(@employee,@store,@from,@to,@paid,@days,@reason,@account)`)).recordset[0].id;
        for (const item of assignments) await request(tx).input('id', sql.Int, id).input('assignment', sql.Int, item.id).query('INSERT dbo.ChiTietCaNghiPhep VALUES(@id,@assignment)');
        await audit(tx, user, 'Leave', id, 'Create', { days, paid: data.paid }); return id;
      });
    },
    async decideLeave(user, id, data, action) {
      if (action !== 'cancel') manager(user);
      return atomic(async tx => {
        const row = (await bind(request(tx), user).input('id', sql.Int, id).query(`SELECT l.MaNhanVien AS employeeId,l.TrangThai AS status,
          l.SoNgay AS days,l.HuongLuong AS paid,YEAR(l.TuNgay) AS year,${v('l.PhienBan')} AS version FROM dbo.DonNghiPhep l WHERE l.MaDon=@id AND ${scope('l')}`)).recordset[0];
        if (!row) throw hrError('HR_NOT_FOUND'); await lock(tx, row.employeeId);
        // Re-read under the employee lock; serializable guarantees competing decisions cannot consume quota twice.
        const fresh = (await request(tx).input('id', sql.Int, id).query(`SELECT TrangThai AS status,${v('PhienBan')} AS version FROM dbo.DonNghiPhep WHERE MaDon=@id`)).recordset[0];
        if (fresh.status !== 'Pending' || fresh.version !== data.version) throw hrError('HR_CONFLICT');
        if (action === 'cancel' && user.role !== 'Admin' && row.employeeId !== user.employeeId) throw hrError('HR_FORBIDDEN');
        if (action !== 'cancel' && row.employeeId === user.employeeId) throw hrError('HR_SELF_APPROVAL');
        if (action === 'approve') {
          if(await selfReady(await pool())&&(await request(tx).input('id',sql.Int,id).query("SELECT 1 FROM dbo.ChiTietCaNghiPhep d WHERE d.MaDon=@id AND (EXISTS(SELECT 1 FROM dbo.SuKienChamCong e WHERE e.MaPhanCa=d.MaPhanCa) OR EXISTS(SELECT 1 FROM dbo.LichSuDieuChinhChamCong x WHERE x.MaPhanCa=d.MaPhanCa) OR EXISTS(SELECT 1 FROM dbo.YeuCauTangCa o WHERE o.MaPhanCa=d.MaPhanCa AND o.TrangThai IN('Pending','Approved','Finalized')))")).recordset.length)throw hrError('HR_LEAVE_CONFLICT');
          if ((await request(tx).input('id', sql.Int, id).query(`SELECT 1 FROM dbo.ChiTietCaNghiPhep d JOIN dbo.ChamCongNhanVien c ON c.MaPhanCa=d.MaPhanCa WHERE d.MaDon=@id`)).recordset.length) throw hrError('HR_LEAVE_CONFLICT');
          if (row.paid) {
            const balance = (await request(tx).input('employee', sql.Int, row.employeeId).input('year', sql.Int, row.year).query(`SELECT q.SoNgayDuocNghi AS allowed,
              COALESCE((SELECT SUM(SoNgay) FROM dbo.DonNghiPhep WHERE MaNhanVien=@employee AND YEAR(TuNgay)=@year AND TrangThai='Approved' AND HuongLuong=1),0) AS used
              FROM dbo.HanMucPhepNam q WITH(UPDLOCK,HOLDLOCK) WHERE q.MaNhanVien=@employee AND q.Nam=@year`)).recordset[0];
            if (!balance || balance.used + row.days > balance.allowed) throw hrError('HR_QUOTA');
          }
        }
        const status = { approve: 'Approved', reject: 'Rejected', cancel: 'Cancelled' }[action];
        const updated = await request(tx).input('id', sql.Int, id).input('status', sql.VarChar(15), status).input('version', sql.VarBinary(8), Buffer.from(data.version, 'hex'))
          .input('account', sql.Int, user.id ?? null).input('employee', sql.Int, action === 'cancel' ? null : user.employeeId ?? null).input('note', sql.NVarChar(500), data.note)
          .query(`UPDATE dbo.DonNghiPhep SET TrangThai=@status,MaNhanVienDuyet=@employee,MaNguoiDuyet=@account,LyDoXuLy=@note,NgayXuLy=SYSUTCDATETIME()
          WHERE MaDon=@id AND TrangThai='Pending' AND PhienBan=@version`);
        if (!updated.rowsAffected[0]) throw hrError('HR_CONFLICT'); await audit(tx, user, 'Leave', id, status);
      });
    },
    async balances(user, year) {
      return (await bind((await pool()).request(), user).input('year', sql.Int, year).query(`SELECT n.MaNhanVien AS employeeId,n.HoTen AS name,c.TenCuaHang AS storeName,
        @year AS year,q.SoNgayDuocNghi AS allowed,COALESCE(u.used,0) AS used,CASE WHEN q.SoNgayDuocNghi IS NULL THEN NULL ELSE q.SoNgayDuocNghi-COALESCE(u.used,0) END AS remaining
        FROM dbo.NhanVien n LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang LEFT JOIN dbo.HanMucPhepNam q ON q.MaNhanVien=n.MaNhanVien AND q.Nam=@year
        OUTER APPLY(SELECT SUM(SoNgay) AS used FROM dbo.DonNghiPhep WHERE MaNhanVien=n.MaNhanVien AND YEAR(TuNgay)=@year AND TrangThai='Approved' AND HuongLuong=1) u
        WHERE ${scope('n')} ORDER BY n.HoTen`)).recordset;
    },
    async saveBalance(user, data) {
      admin(user);
      return atomic(async tx => {
        await lock(tx, data.employeeId); await person(tx, user, data.employeeId);
        const used = (await request(tx).input('employee', sql.Int, data.employeeId).input('year', sql.Int, data.year).query(`SELECT COALESCE(SUM(SoNgay),0) AS used FROM dbo.DonNghiPhep
          WHERE MaNhanVien=@employee AND YEAR(TuNgay)=@year AND TrangThai='Approved' AND HuongLuong=1`)).recordset[0].used;
        if (data.allowed < used) throw hrError('HR_QUOTA');
        await request(tx).input('employee', sql.Int, data.employeeId).input('year', sql.Int, data.year).input('allowed', sql.Int, data.allowed).input('account', sql.Int, user.id ?? null)
          .query(`IF EXISTS(SELECT 1 FROM dbo.HanMucPhepNam WHERE MaNhanVien=@employee AND Nam=@year)
          UPDATE dbo.HanMucPhepNam SET SoNgayDuocNghi=@allowed,MaNguoiCapNhat=@account,NgayCapNhat=SYSUTCDATETIME() WHERE MaNhanVien=@employee AND Nam=@year;
          ELSE INSERT dbo.HanMucPhepNam(MaNhanVien,Nam,SoNgayDuocNghi,MaNguoiCapNhat) VALUES(@employee,@year,@allowed,@account);`);
        await audit(tx, user, 'LeaveQuota', data.employeeId, 'Set', { year: data.year, allowed: data.allowed });
      });
    },
  };
  return api;
}
export const employeeRepository = createEmployeeRepository();
