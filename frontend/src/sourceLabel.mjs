export function formatSourceLabel(text) {
  return text?.replace(/Mô phỏng (24|25) tháng/g, 'Lịch sử $1 tháng')
    .replace('từ bộ mô phỏng', 'từ lịch sử')
    .replace(' (SalesBI_Simulation_25M)', '')
    .replace('ước tính mô phỏng', 'ước tính');
}
