import { adminAuthService } from './adminAuth.js';
import { botStatsService } from './botStats.js';
import { discordChatService } from './discordChat.js';
import { serverStatusService } from './serverStatus.js';

let wired = false;

/**
 * Conecta os serviços de chat (MC2Discord), status do servidor e estatísticas do bot Python,
 * iniciando todos uma única vez e compartilhando eventos pelo mesmo SSE stream.
 */
export function startBackendServices() {
  if (!wired) {
    wired = true;

    discordChatService.setServerStatusProvider(() => serverStatusService.getStatus());
    discordChatService.setBotStatsProvider(() => botStatsService.getStats());
    adminAuthService.setServerStatusProvider(() => serverStatusService.getStatus());
    adminAuthService.setBotStatsProvider(() => botStatsService.getStats());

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

    botStatsService.onUpdate((nextBotStats) => {
      discordChatService.broadcastExternal({
        type: 'bot_stats',
        botStats: nextBotStats,
      });
    });
  }

  discordChatService.start();
  serverStatusService.start();
}

/**
 * Roteador HTTP para /api/health, /api/chat/*, /api/server/* e /api/bot/*
 */
export function handleApiRequest(req, res, next) {
  const url = new URL(req.url || '/', 'http://localhost');

  if (url.pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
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

  if (req.url?.startsWith('/api/chat')) {
    return discordChatService.handleRequest(req, res, next);
  }

  if (req.url?.startsWith('/api/server')) {
    return serverStatusService.handleRequest(req, res, next);
  }

  if (req.url?.startsWith('/api/auth')) {
    return adminAuthService.handleAuthRequest(req, res, next);
  }

  if (req.url?.startsWith('/api/admin')) {
    return adminAuthService.handleAdminRequest(req, res, next);
  }

  if (req.url?.startsWith('/api/bot')) {
    return botStatsService.handleRequest(req, res, next);
  }

  if (typeof next === 'function') {
    next();
  }
  return false;
}
