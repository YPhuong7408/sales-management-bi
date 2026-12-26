import React from 'react';
export default function ProductForm({ product, categories, busy, onSave, onClose }) {
  return <form className="customer-detail" key={product?.id??'new'} onSubmit={event=>{
    event.preventDefault();const f=new FormData(event.currentTarget),body={};
    for(const key of ['sku','name','brand','unit','capacity','pack','sourceReference','sourceUrl','note'])body[key]=f.get(key);
    body.categoryId=Number(f.get('categoryId'));body.price=f.get('price').trim()||null;body.active=f.get('active')==='on';body.reorderLevel=Number(f.get('reorderLevel'));
    if(product?.id)body.version=product.version;onSave(body);
  }}><h3>{product?.id?'Chỉnh sửa sản phẩm':'+ Thêm sản phẩm'}</h3>
    <p>Để trống giá hoặc đơn vị khi chưa xác định; sản phẩm đó chưa được bán. Thêm sản phẩm không tạo tồn kho.</p>
    {product?.id&&<p>Sản phẩm đã có dữ liệu liên quan không được đổi mã, đơn vị, dung tích, quy cách hoặc mã tham chiếu nguồn.</p>}
    <fieldset disabled={busy} className="account-form">
      <label>Mã sản phẩm<input name="sku" required maxLength={40} pattern={'[A-Za-z0-9][A-Za-z0-9._\\x2F\\x2D]*'} defaultValue={product?.sku??''}/></label>
      <label>Tên sản phẩm<input name="name" required maxLength={200} defaultValue={product?.name??''}/></label>
      <label>Nhóm sản phẩm<select name="categoryId" required defaultValue={product?.categoryId??''}><option value="">Chọn nhóm</option>{categories.map(row=><option key={row.id} value={row.id}>{row.mainGroup} · {row.name}</option>)}</select></label>
      <label>Thương hiệu<input name="brand" maxLength={100} defaultValue={product?.brand??''}/></label>
      <label>Đơn vị tính<input name="unit" maxLength={30} defaultValue={product?.unit??''}/></label>
      <label>Dung tích / khối lượng<input name="capacity" maxLength={100} defaultValue={product?.capacity??''}/></label>
      <label>Quy cách đóng gói (mô tả)<input name="pack" maxLength={150} defaultValue={product?.pack??''}/></label>
      <label>Giá bán (VNĐ, trống = chưa có giá)<input name="price" inputMode="decimal" pattern="[0-9]{1,16}([.][0-9]{1,2})?" placeholder="Ví dụ 12000.00" defaultValue={product?.price??''}/></label>
      <label>Ngưỡng nhập lại mặc định<input name="reorderLevel" type="number" min="0" max="2147483647" step="1" required defaultValue={product?.reorderLevel??10}/></label>
      <label>Mã tham chiếu nguồn<input name="sourceReference" maxLength={40} defaultValue={product?.sourceReference??''}/></label>
      <label>Đường dẫn tham khảo<input name="sourceUrl" type="url" maxLength={1000} defaultValue={product?.sourceUrl??''}/></label>
      <label>Mô tả / ghi chú<textarea name="note" maxLength={1000} defaultValue={product?.note??''}/></label>
      <label><input name="active" type="checkbox" defaultChecked={product?.active??true}/> Đang kinh doanh</label>
    </fieldset>
    <p className="muted">Quy cách hiện là mô tả, chưa có hệ số quy đổi thùng/lốc/lẻ hoặc ảnh sản phẩm.</p>
    <div className="warehouse-actions"><button disabled={busy}>{busy?'Đang lưu…':'Lưu sản phẩm'}</button><button type="button" disabled={busy} onClick={onClose}>Hủy</button></div>
  </form>;
}
