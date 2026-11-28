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
          handleApiRequest(req, res, next);
          return;
        }
        next();
      });
    },
    configurePreviewServer(server) {
      startBackendServices();
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) {
          handleApiRequest(req, res, next);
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
