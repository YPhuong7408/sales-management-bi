export function warehouseError(code = 'WAREHOUSE_VALIDATION') {
  return Object.assign(new Error(code), { code });
}

export function integer(value, minimum = 1, maximum = 2147483647) {
  const number = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(number) || number < minimum || number > maximum) {
    throw warehouseError();
  }
  return number;
}

export function text(value, maximum, required = false) {
  if (typeof value !== 'string' || value.trim().length > maximum || (required && !value.trim())) throw warehouseError();
  return value.trim();
}

// Shared idempotency and row-version validators used by stocktake and transfer workflows.
export function token(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/.test(value)) throw warehouseError();
  return value;
}

export function version(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{16}$/.test(value)) throw warehouseError();
  return value;
}

