import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { handleApiRequest, startBackendServices } from './server/apiRouter.js';

function midiriApiPlugin() {
  return {
    name: 'midiri-smp-api',
    configureServer(server) {
      startBackendServices();
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) {
          const handled = handleApiRequest(req, res);
          if (!handled && !res.writableEnded) {
            res.writeHead(404, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            });
            res.end(JSON.stringify({ ok: false, error: 'Endpoint da API não encontrado.' }));
          }
          return;
        }
        next();
      });
    },
    configurePreviewServer(server) {
      startBackendServices();
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) {
          const handled = handleApiRequest(req, res);
          if (!handled && !res.writableEnded) {
            res.writeHead(404, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            });
            res.end(JSON.stringify({ ok: false, error: 'Endpoint da API não encontrado.' }));
          }
          return;
        }
        next();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), midiriApiPlugin()],
});
