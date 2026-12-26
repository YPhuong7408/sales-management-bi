import { Worker } from 'node:worker_threads';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { headers, validateCustomer } from './validation.js';
const secret = randomBytes(32);
export const importError = message => Object.assign(new Error(message), { code: 'IMPORT_INVALID' });
export function decodeFile(body) {
  const { filename, content } = body ?? {};
  if (typeof filename !== 'string' || !/\.(xlsx|csv)$/i.test(filename) || typeof content !== 'string' ||
    content.length > 2800000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(content)) throw importError('Chọn file .xlsx/.csv không quá 2 MB.');
  const bytes = Buffer.from(content, 'base64');
  if (!bytes.length || bytes.length > 2 * 1024 * 1024 || bytes.toString('base64') !== content) throw importError('Nội dung file không hợp lệ hoặc quá 2 MB.');
  return { bytes, extension: filename.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx' };
}
export async function readUpload(file) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./file-worker.js', import.meta.url), {
      workerData: { ...file, delimiter: file.bytes.toString('utf8', 0, 300).split('\n')[0].includes(';') ? ';' : ',' }, resourceLimits: { maxOldGenerationSizeMb: 96 },
    });
    const timer = setTimeout(() => { worker.terminate(); reject(importError('File xử lý quá lâu. Hãy giảm dung lượng và dùng mẫu.')); }, 10000);
    worker.once('message', result => { clearTimeout(timer); worker.terminate(); result.error ? reject(importError(result.error)) : resolve(result.rows); });
    worker.once('error', () => { clearTimeout(timer); reject(importError('Không xử lý được file trong giới hạn tài nguyên.')); });
    worker.once('exit', code => { clearTimeout(timer); if (code !== 0) reject(importError('Không xử lý được file.')); });
  });
}
export function validateRows(matrix, existing = []) {
  const columns = matrix[0]?.map(v => typeof v === 'string' ? v.replace(/^\uFEFF/, '').trim() : '');
  if (!columns || columns.filter(Boolean).length !== headers.length || headers.some(h => columns.filter(c => c === h).length !== 1)) throw importError('Cần đúng 5 cột: ' + headers.join(', ') + '. Không nhập MaKhachHang/NgayTao.');
  const seenCodes = new Set(existing.map(p => p.code.toUpperCase()));
  const seenPhones = new Set(existing.filter(p => p.phone).map(p => p.phone.replace(/[\s().-]/g, '')));
  const keys = ['code','name','phone','email','address'], results = [];
  for (let index = 1; index < matrix.length; index++) {
    if (matrix[index].every(v => v === null || v === undefined || v === '')) continue;
    const raw = Object.fromEntries(headers.map((h, i) => [keys[i], matrix[index][columns.indexOf(h)] ?? '']));
    const {value,errors} = validateCustomer(raw);
    const duplicate = !errors.length && (seenCodes.has(value.code) || (value.phone && seenPhones.has(value.phone)));
    if (duplicate) errors.push('Trùng mã/số điện thoại trong file hoặc database. Không ghi đè.');
    if (!errors.length) { seenCodes.add(value.code); if (value.phone) seenPhones.add(value.phone); }
    results.push({ row: index + 1, raw, value, errors, status: duplicate ? 'duplicate' : errors.length ? 'invalid' : 'valid' });
  }
  if (!results.length) throw importError('File chưa có dòng khách hàng. Nhập dữ liệu từ hàng 2.');
  return results;
}
const actor = user => `${user.role}:${user.id ?? 'local'}`;
export function signPreview(file, user, expires = Date.now() + 15 * 60 * 1000) {
  return `${expires}.` + createHmac('sha256', secret).update(file.extension).update(file.bytes).update(`${actor(user)}:${expires}`).digest('hex');
}
export function verifyPreview(ticket, file, user) {
  if (typeof ticket !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(ticket)) return false;
  const expires = Number(ticket.split('.')[0]);
  if (Date.now() > expires || expires > Date.now() + 15 * 60 * 1000) return false;
  return timingSafeEqual(Buffer.from(ticket), Buffer.from(signPreview(file, user, expires)));
}
