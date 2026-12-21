import { mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createStore } from './store.js';
import { createApp } from './app.js';
mkdirSync('data', { recursive: true });
const store = createStore(process.env.DB_PATH ?? 'data/papashon.sqlite');
const app = createApp(store);
if (existsSync('dist/index.html')) {
  app.use(express.static(path.resolve('dist')));
  app.get('/{*path}', (req, res) => res.sendFile(path.resolve('dist/index.html')));
}
const timer = setInterval(() => store.expire(), 30000);
timer.unref();
const server = app.listen(Number(process.env.PORT) || 3001, '127.0.0.1', () =>
  console.log('Papashon API: http://127.0.0.1:' + server.address().port),
);
process.on('SIGINT', () => {
  clearInterval(timer);
  server.close(() => {
    store.db.close();
    process.exit(0);
  });
});
