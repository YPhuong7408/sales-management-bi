async function send(path, body) {
  const response = await fetch(`/api/auth/${path}`, { credentials: 'same-origin',
    ...(body !== undefined ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (response.status === 204) return null;
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); }
    catch { data = null; }
  }
  if (!response.ok) {
    const fallback = response.status >= 500
      ? 'Dịch vụ đăng nhập tạm thời không phản hồi.'
      : 'Không thể kết nối dịch vụ.';
    throw Object.assign(new Error(data?.message || fallback), { status: response.status });
  }
  if (data === null) {
    throw Object.assign(new Error('Phản hồi từ máy chủ không hợp lệ.'), { status: response.status });
  }
  return data;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function authRequest(path, body) {
  // Vite may answer with an empty 500 while the backend is starting.
  const delays = body === undefined && ['mode', 'me'].includes(path) ? [500, 1000, 2000] : [];
  for (let attempt = 0; ; attempt++) {
    try {
      return await send(path, body);
    } catch (err) {
      const network = err instanceof TypeError;
      if (!network && ![500, 502, 503, 504].includes(err.status)) throw err;
      if (attempt === delays.length) {
        if (network) err.message = 'Không kết nối được dịch vụ đăng nhập.';
        throw Object.assign(err, { connectionFailed: true });
      }
      await wait(delays[attempt]);
    }
  }
}
