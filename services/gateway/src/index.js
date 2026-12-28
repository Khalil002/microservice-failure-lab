import { createGateway } from './app.js';

const { PORT = '8000' } = process.env;

function fromEnv(key) {
  const url = process.env[`${key.toUpperCase()}_MS_URL`];
  if (!url) throw new Error(`${key.toUpperCase()}_MS_URL is required`);
  return { name: `${key}-ms`, url, breakable: true };
}

const app = createGateway({
  services: {
    create: fromEnv('create'),
    read: fromEnv('read'),
    update: fromEnv('update'),
    delete: fromEnv('delete'),
    log: fromEnv('log'),
  },
});

const server = app.listen(Number(PORT), () => console.log(`gateway listening on ${PORT}`));
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 3000).unref();
});
