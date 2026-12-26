import { parentPort, workerData } from 'node:worker_threads';
import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
try {
  const buffer = Buffer.from(workerData.bytes), workbook = new ExcelJS.Workbook();
  let sheet;
  if (workerData.extension === 'csv') {
    sheet = await workbook.csv.read(Readable.from([buffer]), { map: value => value,
      parserOptions: { delimiter: workerData.delimiter, maxRows: 502 } });
  } else {
    await workbook.xlsx.load(buffer, { ignoreNodes: ['dataValidations', 'conditionalFormatting', 'drawing', 'picture'] });
    sheet = workbook.getWorksheet('KhachHang') ?? workbook.worksheets[0];
    if (workbook.worksheets.filter(s => s.name !== 'HuongDan' && s.actualRowCount > 1).length > 1) throw new Error('Chỉ nhập một sheet dữ liệu; dùng sheet KhachHang theo mẫu.');
  }
  if (!sheet || sheet.rowCount > 501 || sheet.columnCount > 20) throw new Error('Tối đa 500 dòng dữ liệu và 20 cột; dùng đúng mẫu khách hàng.');
  const rows = [];
  for (let i = 1; i <= sheet.rowCount; i++) rows.push(Array.from({ length: Math.max(5, sheet.columnCount) }, (_,c) => sheet.getRow(i).getCell(c+1).value));
  parentPort.postMessage({ rows });
} catch (e) { parentPort.postMessage({ error: e.message?.startsWith('Chỉ nhập') || e.message?.startsWith('Tối đa') ? e.message : 'File không hợp lệ; không đọc công thức hoặc file được bảo vệ.' }); }
