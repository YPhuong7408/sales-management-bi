export function lotWarning(lot) {
  if (!(lot.quantity > 0) || !Number.isInteger(lot.daysUntilExpiry)) return '';
  if (lot.daysUntilExpiry < 0) return 'Đã hết hạn · không được bán';
  if (lot.daysUntilExpiry <= 7) return lot.daysUntilExpiry === 0
    ? 'Hết hạn hôm nay' : `Sắp hết hạn · còn ${lot.daysUntilExpiry} ngày`;
  return '';
}
export function expiryWarning(row) {
  const messages = [];
  if (row.expiredQuantity > 0) messages.push(`${row.expiredQuantity} đã hết hạn`);
  if (row.expiringQuantity > 0) messages.push(`${row.expiringQuantity} sắp hết hạn (0–7 ngày)`);
  return messages.join(' · ');
}
