import { discordChatService } from './discordChat.js';
import { serverStatusService } from './serverStatus.js';

let wired = false;

/**
 * Conecta o serviço de chat (MC2Discord) com o serviço de status do servidor,
 * iniciando ambos uma única vez e compartilhando eventos pelo mesmo SSE stream.
 */
export function startBackendServices() {
  if (!wired) {
    wired = true;

    discordChatService.setServerStatusProvider(() => serverStatusService.getStatus());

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
 * Roteador HTTP para /api/chat/* e /api/server/*
 */
export function handleApiRequest(req, res, next) {
  startBackendServices();

  if (req.url?.startsWith('/api/chat')) {
    return discordChatService.handleRequest(req, res, next);
  }

  if (req.url?.startsWith('/api/server')) {
    return serverStatusService.handleRequest(req, res, next);
  }

  if (typeof next === 'function') {
    next();
  }
  return false;
}
