# Quản lý bán hàng và phân tích kinh doanh với Power BI

**Đồ án tốt nghiệp ngành Hệ thống thông tin · Trường Đại học Văn Lang**  
Dương Xuân Khánh Linh và Lê Thị Yến Phương

Hệ thống hỗ trợ một kho tổng và năm cửa hàng quản lý hàng hóa từ lúc nhập kho đến khi bán cho khách. Dữ liệu giao dịch được tổng hợp trên Power BI để người quản lý so sánh hiệu quả từng chi nhánh, lựa chọn sản phẩm ưu tiên và lập kế hoạch bổ sung hàng.

## Chức năng trên Web

- **Bán hàng** – Lập đơn, áp dụng mã giảm giá và tra cứu lịch sử mua hàng.
- **Quản lý kho** – Nhập hàng, cấp hàng cho chi nhánh, kiểm kê và theo dõi hạn sử dụng theo lô.
- **Quản trị** – Quản lý sản phẩm, cửa hàng, nhân viên và phân quyền theo vai trò, nơi làm việc.

## Phân tích trên Power BI

Quy trình ETL sử dụng SSIS để chuyển dữ liệu từ SQL Server sang kho dữ liệu theo mô hình Star Schema.

| Báo cáo | Câu hỏi cần trả lời |
| --- | --- |
| Doanh thu và lợi nhuận | Chi nhánh nào đóng góp nhiều nhất vào doanh thu và lợi nhuận? |
| Sản phẩm và hành vi mua hàng | Mặt hàng nào bán chạy và khách thường mua vào giờ nào? |
| Khách hàng và nhân sự | Khách thành viên đóng góp bao nhiêu doanh thu? Hiệu quả bán hàng của từng nhân viên ra sao? |
| Cung – Xuất – Tồn | Kho nào cần bổ sung hàng hoặc xử lý sản phẩm sắp hết hạn? |

Trong **25 tháng dữ liệu mô phỏng**, hệ thống ghi nhận 109.591 đơn hoàn tất, doanh thu thuần 40,73 tỷ đồng và lợi nhuận gộp 8,21 tỷ đồng. Đây là số liệu phục vụ nghiên cứu, không phải kết quả kinh doanh thực tế của Vinamilk.

## Cài đặt và chạy

**Môi trường** · Node.js 24, npm, SQL Server 2022 và Power BI Desktop. Ứng dụng sử dụng React, Vite và Express.

1. **Cơ sở dữ liệu** – Với bản cài mới, chạy [tệp SQL khởi tạo](database/02_Create_QuanLyBanHangBI_HoanChinh.sql) và các [bản cập nhật](database/migrations/) 029–031 theo thứ tự. Cấp vai trò `salesbi_runtime` cho tài khoản SQL của ứng dụng.
2. **Kết nối** – Nếu chưa có `backend/.env`, tạo từ `backend/.env.example`. Điền thông tin kết nối và đặt `DB_NAME=QuanLyBanHangBI`.
3. **Cài thư viện** – Chạy tại thư mục gốc.

```powershell
npm --prefix backend ci
npm --prefix frontend ci
```

4. **Khởi động** – Chạy mỗi lệnh trong một cửa sổ PowerShell riêng.

```powershell
npm --prefix backend run dev
npm --prefix frontend run dev
```

Truy cập [ứng dụng Web](http://localhost:5173) hoặc [kiểm tra kết nối dữ liệu](http://localhost:4000/api/health/db).

**Power BI** – Bản cài mới chưa có dữ liệu 25 tháng. Sau khi nạp kho dữ liệu theo Phụ lục A, mở [dự án Power BI Desktop](bi/PowerBI_StarSchema/QuanLyBanHangBI.pbip) và chọn **Refresh**.
