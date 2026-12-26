import './config/env.js';
import { createApp } from './app.js';
import { closeDatabase } from './config/db.js';
const localAdmin = process.env.NODE_ENV !== 'production' && process.env.LOCAL_ADMIN_ACCESS !== 'false';
const app = createApp({ localAdmin });
const port = Number(process.env.PORT ?? 4000);

const server = app.listen({ port, ...(localAdmin ? { host: '127.0.0.1' } : {}) }, (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE'
      ? 'Không thể khởi động backend: cổng đang được sử dụng.'
      : 'Không thể khởi động backend: kiểm tra cổng và quyền mở kết nối local.');
    process.exitCode = 1;
    return;
  }
  console.log(`Backend: http://localhost:${server.address().port}/api/health`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    const timeout = setTimeout(() => process.exit(1), 10000);
    timeout.unref();
    server.close(async () => {
      try {
        await closeDatabase();
        clearTimeout(timeout);
      } catch {
        process.exitCode = 1;
      }
    });
  });
}
