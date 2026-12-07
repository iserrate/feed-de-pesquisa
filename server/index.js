import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './db.js';
import { createApp } from './app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT || 3456);
const DB_PATH = process.env.DB_PATH || path.join(rootDir, 'data', 'feed-pesquisa.db');
const STATIC_DIR = path.join(rootDir, 'dist');

const db = createDb(DB_PATH);
db.seedDefaults();

const app = createApp({ db, staticDir: STATIC_DIR });

const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`Feed de Pesquisa rodando em http://localhost:${PORT}`);
});

process.on('SIGINT', () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
});
