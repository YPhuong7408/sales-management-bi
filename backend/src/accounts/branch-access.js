// Use inside the account provisioning transaction. Scope follows current personnel assignment.
export const automaticBranchAccessSql = `
  INSERT dbo.QuyenKho(MaKho,MaTaiKhoan,HanhDong)
  SELECT k.MaKho,a.MaTaiKhoan,'Receive'
  FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien
  JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
  JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang AND c.DangHoatDong=1
  JOIN dbo.Kho k ON k.MaCuaHang=n.MaCuaHang AND k.LoaiKho='Branch' AND k.DangHoatDong=1
  WHERE (@account IS NULL OR a.MaTaiKhoan=@account)
    AND a.DangHoatDong=1 AND n.DangHoatDong=1 AND v.KyHieuVaiTro IN('Staff','StoreManager')
    AND NOT EXISTS(SELECT 1 FROM dbo.QuyenKho q WITH(UPDLOCK,HOLDLOCK)
      WHERE q.MaKho=k.MaKho AND q.MaTaiKhoan=a.MaTaiKhoan AND q.HanhDong='Receive');
  SELECT @@ROWCOUNT AS added;`;
