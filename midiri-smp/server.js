import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest, startBackendServices } from './server/apiRouter.js';
import { keepAliveService } from './server/keepAlive.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer((req, res) => {
  // 1. Rotas da API (/api/chat/* e /api/server/*)
  if (req.url?.startsWith('/api/')) {
    const handled = handleApiRequest(req, res);
    if (handled) return;
  }

  // 2. Arquivos estáticos da pasta dist/ (após rodar npm run build)
  const urlPath = new URL(req.url || '/', 'http://localhost').pathname;
  let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);

  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Acesso negado');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (fs.existsSync(filePath)) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Execute "npm run build" antes de iniciar o servidor de produção, ou use "npm run dev".');
  }
});

server.listen(PORT, () => {
  startBackendServices();
  keepAliveService.start();
  console.log(`Servidor Midiri SMP rodando em http://localhost:${PORT}`);
});
