require('dotenv').config();
const app = require('./app');
const db = require('./db');

const port = Number.parseInt(process.env.PORT || '3000', 10);
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Ultimate Detailing Solutions API listening on ${port}`);
});

async function shutdown(signal) {
  console.log(`${signal} received; shutting down`);
  server.close(async () => {
    await db.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
