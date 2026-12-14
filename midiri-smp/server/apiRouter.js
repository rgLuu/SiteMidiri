import { adminAuthService } from './adminAuth.js';
import { botConfigService } from './botConfig.js';
import { discordChatService } from './discordChat.js';
import { applySecurityHeaders, createRateLimiter } from './httpSecurity.js';
import { serverStatusService } from './serverStatus.js';

let wired = false;

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
});

const publicApiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 120,
});

/**
 * Conecta os serviços de chat (MC2Discord) e status do servidor,
 * iniciando ambos uma única vez e compartilhando eventos pelo mesmo SSE stream.
 */
export function startBackendServices() {
  if (!wired) {
    wired = true;

    discordChatService.setServerStatusProvider(() => serverStatusService.getStatus());
    adminAuthService.setServerStatusProvider(() => serverStatusService.getStatus());
    adminAuthService.setBotStatusProvider(() => botConfigService.getBotStatus());

    discordChatService.onChannelTopic((topic) => {
      serverStatusService.applyDiscordTopic(topic);
    });

    discordChatService.onServerLifecycle((lifecycle) => {
      serverStatusService.applyDiscordLifecycle(lifecycle);
    });

    serverStatusService.onUpdate((nextStatus) => {
      discordChatService.broadcastExternal({
        type: 'server_status',
        serverStatus: nextStatus,
      });
    });
  }

  discordChatService.start();
  serverStatusService.start();
}

/**
 * Roteador HTTP para /api/health, /api/chat/*, /api/server/*, /api/auth/* e /api/admin/*
 */
export function handleApiRequest(req, res, next) {
  applySecurityHeaders(req, res);

  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch {
    res.writeHead(400, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ ok: false, error: 'URL inválida.' }));
    return true;
  }

  if (url.pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!publicApiRateLimiter.check(req, res)) return true;
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(
        JSON.stringify({
          ok: true,
          uptimeSec: Math.floor(process.uptime()),
          timestamp: new Date().toISOString(),
        })
      );
    }
    return true;
  }

  startBackendServices();

  if (url.pathname === '/api/chat' || url.pathname.startsWith('/api/chat/')) {
    if (!publicApiRateLimiter.check(req, res)) return true;
    return discordChatService.handleRequest(req, res, next);
  }

  if (url.pathname === '/api/server' || url.pathname.startsWith('/api/server/')) {
    if (!publicApiRateLimiter.check(req, res)) return true;
    return serverStatusService.handleRequest(req, res, next);
  }

  if (url.pathname === '/api/auth' || url.pathname.startsWith('/api/auth/')) {
    if (
      url.pathname === '/api/auth/google' ||
      url.pathname === '/api/auth/google/callback'
    ) {
      if (!authRateLimiter.check(req, res)) return true;
    } else if (!publicApiRateLimiter.check(req, res)) {
      return true;
    }
    return adminAuthService.handleAuthRequest(req, res, next);
  }

  if (url.pathname === '/api/admin/bot' || url.pathname.startsWith('/api/admin/bot/')) {
    return botConfigService.handleAdminRequest(req, res, next);
  }

  if (url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/')) {
    return adminAuthService.handleAdminRequest(req, res, next);
  }

  if (url.pathname === '/api/bot' || url.pathname.startsWith('/api/bot/')) {
    return botConfigService.handleBotRequest(req, res, next);
  }

  if (typeof next === 'function') {
    next();
  }
  return false;
}
