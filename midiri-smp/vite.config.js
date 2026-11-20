import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { kineticChatService } from './server/kineticChat.js';

function kineticChatPlugin() {
  return {
    name: 'kinetic-chat-api',
    configureServer(server) {
      kineticChatService.start();
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/chat')) {
          kineticChatService.handleRequest(req, res, next);
          return;
        }
        next();
      });
    },
    configurePreviewServer(server) {
      kineticChatService.start();
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/chat')) {
          kineticChatService.handleRequest(req, res, next);
          return;
        }
        next();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), kineticChatPlugin()],
});
