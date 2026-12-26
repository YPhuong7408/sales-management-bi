export const headers = ['KyHieuKhachHang', 'HoTen', 'SoDienThoai', 'ThuDienTu', 'DiaChi'];
export function validateCustomer(input) {
  const errors = [];
  const text = (key, max, required = false) => {
    const raw = input?.[key];
    if (raw !== undefined && raw !== null && typeof raw !== 'string') { errors.push(`${key}: phải là chuỗi văn bản.`); return ''; }
    const value = (raw ?? '').trim();
    if ((required && !value) || value.length > max) errors.push(`${key}: ${required ? 'bắt buộc, ' : ''}tối đa ${max} ký tự.`);
    return value;
  };
  const code = text('code', 20, true).toUpperCase();
  const name = text('name', 120, true);
  const rawPhone = text('phone', 40);
  const phone = rawPhone.replace(/[\s().-]/g, '');
  const email = text('email', 120).toLowerCase();
  const address = text('address', 255);
  if (code && !/^[A-Z0-9_-]+$/.test(code)) errors.push('Mã chỉ gồm chữ Latin, số, _ và -.');
  if (phone && !/^\+?\d{8,15}$/.test(phone)) errors.push('Số điện thoại cần 8–15 chữ số, có thể có dấu + ở đầu.');
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /[^\x21-\x7E]/.test(email))) errors.push('Email cần hợp lệ và dùng ký tự ASCII theo schema hiện tại.');
  if (Object.keys(input ?? {}).some(k => !['code','name','phone','email','address'].includes(k))) errors.push('Có trường không được hỗ trợ.');
  return { value: { code, name, phone: phone || null, email: email || null, address: address || null }, errors };
}
export const positiveInt = (value, max = 2147483647) => typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number(value) <= max;
