import test from 'node:test';
import assert from 'node:assert/strict';
import { lotWarning, expiryWarning } from '../../frontend/src/expiry.js';
test('expiry warnings handle day boundaries and ignore depleted or unknown-date lots', () => {
  assert.equal(lotWarning({ quantity: 0, daysUntilExpiry: 3 }), '');
  assert.equal(lotWarning({ quantity: 20, daysUntilExpiry: null }), '');
  assert.equal(lotWarning({ quantity: 20, daysUntilExpiry: 8 }), '');
  assert.match(lotWarning({ quantity: 20, daysUntilExpiry: 7 }), /còn 7 ngày/);
  assert.equal(lotWarning({ quantity: 20, daysUntilExpiry: 0 }), 'Hết hạn hôm nay');
  assert.match(lotWarning({ quantity: 20, daysUntilExpiry: -1 }), /không được bán/);
  assert.equal(expiryWarning({ expiringQuantity: 0, expiredQuantity: 0 }), '');
  assert.match(expiryWarning({ expiringQuantity: 20, expiredQuantity: 2 }), /2 đã hết hạn.*20 sắp hết hạn/);
});
