import {
  isDiscordConfigured,
  loadEnvConfig,
  loadNickColorOverrides,
} from './envConfig.js';
import {
  discordColorToHex,
  getDeterministicNickColor,
  parseFormattedText,
  parsePlayerIdentity,
  stripFormatting,
} from './mcColors.js';

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DISCORD_GATEWAY_FALLBACK = 'wss://gateway.discord.gg/?v=10&encoding=json';
// GUILDS (1 << 0) | GUILD_MESSAGES (1 << 9) | MESSAGE_CONTENT (1 << 15)
const GATEWAY_INTENTS = (1 << 0) | (1 << 9) | (1 << 15);
const USER_AGENT = 'MidiriSMP-WebChat (https://github.com/midiri-smp, 2.0)';

// =========================================================
// AUXILIARES DE LIMPEZA DE TEXTO DO DISCORD / MC2DISCORD
// =========================================================

function formatTimeBrazil(isoTimestamp) {
  const date = isoTimestamp ? new Date(isoTimestamp) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toLocaleTimeString('pt-BR', { hour12: false });
  }
  return date.toLocaleTimeString('pt-BR', { hour12: false });
}

function unescapeDiscordMarkdown(text) {
  if (!text) return '';
  return text.replace(/\\([\\*_~|`>#-])/g, '$1');
}

function resolveDiscordEntities(text, rawMessage, guildLookup) {
  if (!text) return '';

  // Mapeia menções presentes diretamente no payload da mensagem
  const inlineMentions = new Map();
  if (Array.isArray(rawMessage?.mentions)) {
    for (const user of rawMessage.mentions) {
      if (user?.id) {
        const name = user.member?.nick || user.global_name || user.username;
        if (name) inlineMentions.set(user.id, name);
      }
    }
  }

  let resolved = text;

  // Menções de usuário: <@123> ou <@!123>
  resolved = resolved.replace(/<@!?(\d+)>/g, (_, userId) => {
    const name = inlineMentions.get(userId) || guildLookup?.getUserName?.(userId);
    return name ? `@${name}` : '@usuário';
  });

  // Menções de cargo: <@&123>
  resolved = resolved.replace(/<@&(\d+)>/g, (_, roleId) => {
    const roleName = guildLookup?.getRoleName?.(roleId);
    return roleName ? `@${roleName}` : '@cargo';
  });

  // Menções de canal: <#123>
  resolved = resolved.replace(/<#(\d+)>/g, (_, channelId) => {
    const channelName = guildLookup?.getChannelName?.(channelId);
    return channelName ? `#${channelName}` : '#canal';
  });

  // Emojis customizados do Discord: <:nome:id> ou <a:nome:id>
  resolved = resolved.replace(/<a?:([A-Za-z0-9_]+):\d+>/g, ':$1:');

  // Remove escapes desnecessários que o MC2Discord coloca em nicks/mensagens (ex: Player\_Name)
  resolved = unescapeDiscordMarkdown(resolved);

  return resolved.trim();
}

function getDiscordAvatarUrl(author, guildId, member) {
  if (!author?.id) return null;
  if (guildId && member?.avatar) {
    return `https://cdn.discordapp.com/guilds/${guildId}/users/${author.id}/avatars/${member.avatar}.png?size=64`;
  }
  if (author.avatar) {
    const ext = author.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.${ext}?size=64`;
  }
  // Avatar padrão do Discord
  try {
    const index =
      author.discriminator && author.discriminator !== '0'
        ? Number(author.discriminator) % 5
        : Number((BigInt(author.id) >> 22n) % 6n);
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
  } catch {
    return null;
  }
}

function getMinecraftHeadUrl(mcUsername) {
  if (!mcUsername) return null;
  return `https://mc-heads.net/avatar/${encodeURIComponent(mcUsername)}/32`;
}

function extractAttachments(rawMessage) {
  if (!Array.isArray(rawMessage?.attachments) || rawMessage.attachments.length === 0) {
    return [];
  }
  return rawMessage.attachments
    .filter((att) => att?.url)
    .map((att) => ({
      url: att.proxy_url || att.url,
      filename: att.filename || 'anexo',
      isImage:
        Boolean(att.content_type?.startsWith('image/')) ||
        /\.(png|jpe?g|gif|webp)$/i.test(att.filename || ''),
    }));
}

function detectServerLifecycle(text) {
  const normalized = stripFormatting(text || '').trim().toLowerCase();
  if (!normalized) return null;

  if (
    /^(?:server|servidor)\s+(?:has\s+)?(?:started|online|iniciado|ligado|aberto)\b/.test(normalized) ||
    /\b(?:server started|servidor iniciado|servidor aberto|servidor online)\b/.test(normalized)
  ) {
    return 'online';
  }
  if (
    /^(?:server|servidor)\s+(?:has\s+)?(?:stopped|offline|parado|desligado|fechado)\b/.test(normalized) ||
    /\b(?:server stopped|servidor parado|servidor desligado|servidor offline)\b/.test(normalized)
  ) {
    return 'offline';
  }
  return null;
}

function detectJoinLeave(text) {
  const clean = stripFormatting(text || '').trim();
  if (!clean) return null;

  // Inglês padrão do MC / MC2Discord: "Player joined the game" / "Player left the game"
  const enMatch = clean.match(
    /^(.{2,48}?)\s+(joined|left)(?:\s+the\s+(?:game|server))?[!.]*$/i
  );
  if (enMatch) {
    const entrou = enMatch[2].toLowerCase() === 'joined';
    return {
      jogadorRaw: enMatch[1].trim(),
      entrou,
      texto: entrou ? 'entrou no servidor' : 'saiu do servidor',
    };
  }

  // Português: "Player entrou no servidor" / "Player saiu do jogo"
  const ptMatch = clean.match(
    /^(.{2,48}?)\s+(entrou|saiu)(?:\s+(?:no|do)\s+(?:servidor|jogo))?[!.]*$/i
  );
  if (ptMatch) {
    const entrou = ptMatch[2].toLowerCase() === 'entrou';
    return {
      jogadorRaw: ptMatch[1].trim(),
      entrou,
      texto: entrou ? 'entrou no servidor' : 'saiu do servidor',
    };
  }

  return null;
}

function isIgnoredServerNotice(text) {
  const clean = stripFormatting(text || '').trim();
  if (!clean) return false;

  // Ignora avisos de limpeza/absorção de essência de itens dropados
  if (/ess[eê]ncia.*(?:absorvid|reabsorvid)/i.test(clean)) {
    return true;
  }

  // Ignora mensagens quebradas de entrada/saída sem nome de jogador (ex: "entrou no jogo")
  if (/^(?:entrou|saiu)(?:\s+(?:no|do)\s+(?:jogo|servidor))?[!.]*$/i.test(clean)) {
    return true;
  }

  return false;
}

function isBlockedPrivateOrLocalTag(text) {
  const clean = stripFormatting(text || '').trim();
  return /^\[(?:wisp|whisp|whisper|local)\b[^\]]*\]/i.test(clean);
}

/**
 * Para mensagens vindas de dentro do jogo (chat normal de jogador),
 * permite APENAS mensagens do chat [Geral], ignorando Local (sem prefixo ou [Local])
 * e Wisp/Whisper ([Wisp], [Whisp], [Whisper]).
 * Retorna o texto limpo sem a tag "[Geral] " ou null se não for do chat Geral.
 */
function extractGeralChatText(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  if (isBlockedPrivateOrLocalTag(rawText)) return null;

  const clean = stripFormatting(rawText).trim();
  if (!/^\[geral\]\s*/i.test(clean)) {
    return null;
  }

  // Remove o prefixo "[Geral]" preservando códigos de cor que venham depois
  const stripped = rawText.replace(/^\s*(?:(?:[§&][0-9a-fk-orA-FK-OR]|[§&]#[0-9a-fA-F]{6}|<#[0-9a-fA-F]{6}>)\s*)*\[geral\]\s*/i, '').trim();
  return stripped || null;
}

function detectAdvancement(text) {
  const clean = stripFormatting(text || '').trim();
  if (!clean) return null;

  const enMatch = clean.match(
    /^(.{2,48}?)\s+(has made the advancement|has completed the challenge|has reached the goal)\s+(.+)$/i
  );
  if (enMatch) {
    return {
      jogadorRaw: enMatch[1].trim(),
      texto: `conquistou ${enMatch[3].trim()}`,
    };
  }

  const ptMatch = clean.match(
    /^(.{2,48}?)\s+(fez o progresso|completou o desafio|alcançou a meta)\s+(.+)$/i
  );
  if (ptMatch) {
    return {
      jogadorRaw: ptMatch[1].trim(),
      texto: `${ptMatch[2]} ${ptMatch[3].trim()}`,
    };
  }

  return null;
}

/**
 * Resolve a cor final do nick seguindo uma cadeia limpa de prioridades:
 * 1. Cor vinda diretamente do mod de chat no nick (§a, <#RRGGBB>, ANSI)
 * 2. Override manual em server/nickColors.json
 * 3. Cor do Embed do Discord (se o MC2Discord enviar chat em modo Embed)
 * 4. Cor do cargo no Discord (ID do usuário ou correspondência de nick no servidor)
 * 5. Paleta determinística legível baseada no nick
 */
function resolveNickColor({
  explicitNickColor,
  mcUsername,
  displayName,
  embedColor,
  discordUserId,
  memberRoles,
  guildLookup,
  overrides,
}) {
  if (explicitNickColor) return explicitNickColor;

  const keys = [mcUsername, displayName].filter(Boolean).map((k) => k.toLowerCase());
  for (const key of keys) {
    if (overrides?.players?.[key]) return overrides.players[key];
  }

  if (embedColor) return embedColor;

  if (discordUserId && guildLookup?.getColorByUserId) {
    const roleColor = guildLookup.getColorByUserId(discordUserId, memberRoles);
    if (roleColor) return roleColor;
  }

  if (guildLookup?.getColorByNick) {
    for (const key of keys) {
      const matchedColor = guildLookup.getColorByNick(key);
      if (matchedColor) return matchedColor;
    }
  }

  return getDeterministicNickColor(mcUsername || displayName);
}

function resolvePrefixColor({ explicitPrefixColor, prefix, overrides }) {
  if (explicitPrefixColor) return explicitPrefixColor;
  if (!prefix || !overrides?.prefixes) return null;
  const cleanKey = prefix.replace(/[[\]]/g, '').trim().toLowerCase();
  return overrides.prefixes[cleanKey] || null;
}

export function createCommandTracker() {
  return {
    ignoredCommandIds: new Set(),
    lastCommandTimeMs: 0,
  };
}

function recordIgnoredCommand(commandTracker, messageId, msgTimeMs) {
  if (!commandTracker) return;
  if (messageId) {
    commandTracker.ignoredCommandIds.add(messageId);
    if (commandTracker.ignoredCommandIds.size > 200) {
      const oldest = commandTracker.ignoredCommandIds.values().next().value;
      if (oldest) commandTracker.ignoredCommandIds.delete(oldest);
    }
  }
  if (Number.isFinite(msgTimeMs) && msgTimeMs >= commandTracker.lastCommandTimeMs) {
    commandTracker.lastCommandTimeMs = msgTimeMs;
  }
}

function isBotCommandReply(rawMessage, rawContent, embeds, msgTimeMs, commandTracker) {
  // 1. Resposta de slash command / interação do bot
  if (rawMessage.interaction || rawMessage.interaction_metadata) {
    return true;
  }

  // 2. Resposta direta (Reply) a uma mensagem que começou com "!"
  const refContent = (rawMessage.referenced_message?.content || '').trim();
  if (refContent.startsWith('!')) {
    return true;
  }
  const refId = rawMessage.message_reference?.message_id;
  if (refId && commandTracker?.ignoredCommandIds?.has(refId)) {
    return true;
  }

  // 3. Eco de comando começando com "!"
  if ((rawMessage.content || '').trim().startsWith('!')) {
    return true;
  }

  // 4. Retorno do bot logo após um usuário enviar um comando "!" (janela de 10s)
  if (
    commandTracker &&
    commandTracker.lastCommandTimeMs > 0 &&
    Number.isFinite(msgTimeMs)
  ) {
    const delta = msgTimeMs - commandTracker.lastCommandTimeMs;
    if (delta >= -1000 && delta <= 10000) {
      const embedText = embeds
        .map((e) => [e?.author?.name, e?.title, e?.description].filter(Boolean).join(' '))
        .join(' ')
        .trim();
      const combined = rawContent || embedText;

      // Permite passar apenas eventos inconfundíveis do servidor/jogo
      const isGameEvent =
        Boolean(detectServerLifecycle(combined)) ||
        Boolean(detectJoinLeave(combined)) ||
        Boolean(detectAdvancement(combined)) ||
        /^<[^>]{1,64}>\s+/.test((rawContent || '').trim());

      if (!isGameEvent) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Normaliza qualquer mensagem vinda da API/Gateway do Discord (MC2Discord em modo Webhook,
 * Embed, Texto Plano ou mensagem de usuário do Discord) em um objeto limpo para o frontend.
 */
export function parseDiscordMessage(rawMessage, options = {}) {
  if (!rawMessage || typeof rawMessage !== 'object') return null;

  const {
    showJoinLeave = true,
    showDiscordUsers = true,
    webhookOnly = false,
    guildId = null,
    guildLookup = null,
    overrides = { players: {}, prefixes: {} },
    onServerLifecycle = null,
    commandTracker = null,
  } = options;

  // Ignora mensagens de sistema internas do Discord (pin, boost, call, etc.)
  // Tipos 0 (DEFAULT) e 19 (REPLY) são mensagens de chat reais
  if (typeof rawMessage.type === 'number' && rawMessage.type !== 0 && rawMessage.type !== 19) {
    return null;
  }

  const author = rawMessage.author || {};
  const isWebhook = Boolean(rawMessage.webhook_id);
  const isBot = Boolean(author.bot);
  const horario = formatTimeBrazil(rawMessage.timestamp);
  const timestamp = rawMessage.timestamp || new Date().toISOString();
  const parsedTime = Date.parse(timestamp);
  const msgTimeMs = Number.isNaN(parsedTime) ? Date.now() : parsedTime;
  const discordId = rawMessage.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const attachments = extractAttachments(rawMessage);
  const embeds = Array.isArray(rawMessage.embeds) ? rawMessage.embeds : [];
  const rawContent = resolveDiscordEntities(rawMessage.content || '', rawMessage, guildLookup);
  const trimmedOriginal = (rawMessage.content || '').trim();

  // Ignora mensagens de usuários do Discord que começam com "!" (comandos de bot) ou tags privadas/locais
  if (!isWebhook && !isBot && (trimmedOriginal.startsWith('!') || isBlockedPrivateOrLocalTag(trimmedOriginal))) {
    if (trimmedOriginal.startsWith('!')) {
      recordIgnoredCommand(commandTracker, rawMessage.id, msgTimeMs);
    }
    return null;
  }

  // Ignora avisos de sistema indesejados (ex: essência de itens dropados sendo reabsorvida)
  if ((isBot || isWebhook) && isIgnoredServerNotice(rawContent)) {
    return null;
  }

  // Ignora retornos/respostas do bot aos comandos iniciados por "!"
  if (isBot && !isWebhook && isBotCommandReply(rawMessage, rawContent, embeds, msgTimeMs, commandTracker)) {
    return null;
  }

  if (webhookOnly && !isWebhook && !isBot) {
    return null;
  }

  // ---------------------------------------------------------
  // 1. MENSAGEM DE USUÁRIO HUMANO NO DISCORD (exibida como chat normal, sem avatar)
  // ---------------------------------------------------------
  if (!isWebhook && !isBot) {
    if (!showDiscordUsers) return null;
    if (!rawContent && attachments.length === 0) return null;

    const memberNick = rawMessage.member?.nick || author.global_name || author.username || 'Discord';
    const identity = parsePlayerIdentity(memberNick);
    const cor = resolveNickColor({
      explicitNickColor: identity.nickColor,
      mcUsername: identity.mcUsername,
      displayName: identity.displayName,
      discordUserId: author.id,
      memberRoles: rawMessage.member?.roles,
      guildLookup,
      overrides,
    });
    const parsedBody = parseFormattedText(rawContent);

    return {
      id: `dc-${discordId}`,
      discordId,
      tipo: 'chat',
      origem: 'discord',
      horario,
      timestamp,
      jogador: identity.displayName,
      mcUsername: identity.mcUsername,
      prefixo: identity.prefix,
      corPrefixo: resolvePrefixColor({
        explicitPrefixColor: identity.prefixColor,
        prefix: identity.prefix,
        overrides,
      }),
      cor,
      avatar: null,
      texto: parsedBody.plainText,
      segmentos: parsedBody.segments,
      anexos: attachments,
    };
  }

  // ---------------------------------------------------------
  // 2. MENSAGEM COM EMBED (MC2Discord modo Embed ou Eventos)
  // ---------------------------------------------------------
  if (embeds.length > 0 && !rawContent) {
    const embed = embeds[0];
    const embedColor = discordColorToHex(embed.color);
    const authorName = unescapeDiscordMarkdown(embed.author?.name || '');
    const title = unescapeDiscordMarkdown(embed.title || '');
    const description = resolveDiscordEntities(embed.description || '', rawMessage, guildLookup);
    const combinedText = [authorName, title, description].filter(Boolean).join(' ').trim();

    if (!combinedText && attachments.length === 0) return null;
    if (isIgnoredServerNotice(combinedText)) return null;

    // Evento de início/parada do servidor
    const lifecycle = detectServerLifecycle(combinedText);
    if (lifecycle) {
      onServerLifecycle?.(lifecycle);
      return {
        id: `dc-${discordId}`,
        discordId,
        tipo: 'sistema',
        subtipo: lifecycle === 'online' ? 'server_start' : 'server_stop',
        origem: 'minecraft',
        horario,
        timestamp,
        jogador: 'Servidor',
        cor: lifecycle === 'online' ? '#2ecc71' : '#ff6b6b',
        avatar: null,
        texto: lifecycle === 'online' ? 'iniciou e está online!' : 'foi desligado.',
        segmentos: [],
        anexos: [],
      };
    }

    // Entrada / saída de jogador em embed
    const joinLeave = detectJoinLeave(authorName || title || description);
    if (joinLeave) {
      if (!showJoinLeave) return null;
      const identity = parsePlayerIdentity(joinLeave.jogadorRaw);
      const cor = resolveNickColor({
        explicitNickColor: identity.nickColor,
        mcUsername: identity.mcUsername,
        displayName: identity.displayName,
        embedColor,
        guildLookup,
        overrides,
      });
      return {
        id: `dc-${discordId}`,
        discordId,
        tipo: 'sistema',
        subtipo: joinLeave.entrou ? 'join' : 'leave',
        origem: 'minecraft',
        horario,
        timestamp,
        jogador: identity.displayName,
        mcUsername: identity.mcUsername,
        cor,
        avatar: embed.author?.icon_url || getMinecraftHeadUrl(identity.mcUsername),
        texto: joinLeave.texto,
        segmentos: [],
        anexos: [],
      };
    }

    // Conquista / progresso em embed
    const adv = detectAdvancement(authorName || title || description);
    if (adv) {
      const identity = parsePlayerIdentity(adv.jogadorRaw);
      const cor = resolveNickColor({
        explicitNickColor: identity.nickColor,
        mcUsername: identity.mcUsername,
        displayName: identity.displayName,
        embedColor,
        guildLookup,
        overrides,
      });
      return {
        id: `dc-${discordId}`,
        discordId,
        tipo: 'conquista',
        origem: 'minecraft',
        horario,
        timestamp,
        jogador: identity.displayName,
        mcUsername: identity.mcUsername,
        cor,
        avatar: embed.author?.icon_url || getMinecraftHeadUrl(identity.mcUsername),
        texto: adv.texto,
        segmentos: [],
        anexos: [],
      };
    }

    // Chat em modo Embed (embed.author.name = jogador, embed.description = mensagem)
    if ((authorName || title) && description) {
      const geralText = extractGeralChatText(description);
      if (!geralText) return null;

      const identity = parsePlayerIdentity(authorName || title);
      const parsedBody = parseFormattedText(geralText);
      const cor = resolveNickColor({
        explicitNickColor: identity.nickColor,
        mcUsername: identity.mcUsername,
        displayName: identity.displayName,
        embedColor,
        guildLookup,
        overrides,
      });

      return {
        id: `dc-${discordId}`,
        discordId,
        tipo: 'chat',
        origem: 'minecraft',
        horario,
        timestamp,
        jogador: identity.displayName,
        mcUsername: identity.mcUsername,
        prefixo: identity.prefix,
        corPrefixo: resolvePrefixColor({
          explicitPrefixColor: identity.prefixColor,
          prefix: identity.prefix,
          overrides,
        }),
        cor,
        avatar: embed.author?.icon_url || getMinecraftHeadUrl(identity.mcUsername),
        texto: parsedBody.plainText,
        segmentos: parsedBody.segments,
        anexos: attachments,
      };
    }

    // Outro evento em embed (ex: morte de jogador)
    const parsedEvent = parseFormattedText(combinedText);
    return {
      id: `dc-${discordId}`,
      discordId,
      tipo: 'evento',
      origem: 'minecraft',
      horario,
      timestamp,
      jogador: '',
      cor: embedColor || '#f1c40f',
      avatar: embed.author?.icon_url || null,
      texto: parsedEvent.plainText,
      segmentos: parsedEvent.segments,
      anexos: attachments,
    };
  }

  // ---------------------------------------------------------
  // 3. MENSAGEM DE WEBHOOK DO MC2DISCORD (Modo mais comum!)
  // ---------------------------------------------------------
  if (isWebhook) {
    if (!rawContent && attachments.length === 0) return null;

    const rawAuthorName = unescapeDiscordMarkdown(author.username || '');
    const webhookAvatar = getDiscordAvatarUrl(author, guildId, null);

    // Alguns servidores usam webhook "Server" / "MC2Discord" para eventos de sistema
    const isServerWebhook = /^(?:server|servidor|console|mc2discord|midiri\s+smp)$/i.test(
      stripFormatting(rawAuthorName).trim()
    );

    if (isServerWebhook) {
      const lifecycle = detectServerLifecycle(rawContent);
      if (lifecycle) {
        onServerLifecycle?.(lifecycle);
        return {
          id: `dc-${discordId}`,
          discordId,
          tipo: 'sistema',
          subtipo: lifecycle === 'online' ? 'server_start' : 'server_stop',
          origem: 'minecraft',
          horario,
          timestamp,
          jogador: 'Servidor',
          cor: lifecycle === 'online' ? '#2ecc71' : '#ff6b6b',
          avatar: null,
          texto: lifecycle === 'online' ? 'iniciou e está online!' : 'foi desligado.',
          segmentos: [],
          anexos: [],
        };
      }

      const joinLeave = detectJoinLeave(rawContent);
      if (joinLeave) {
        if (!showJoinLeave) return null;
        const identity = parsePlayerIdentity(joinLeave.jogadorRaw);
        const cor = resolveNickColor({
          explicitNickColor: identity.nickColor,
          mcUsername: identity.mcUsername,
          displayName: identity.displayName,
          guildLookup,
          overrides,
        });
        return {
          id: `dc-${discordId}`,
          discordId,
          tipo: 'sistema',
          subtipo: joinLeave.entrou ? 'join' : 'leave',
          origem: 'minecraft',
          horario,
          timestamp,
          jogador: identity.displayName,
          mcUsername: identity.mcUsername,
          cor,
          avatar: getMinecraftHeadUrl(identity.mcUsername),
          texto: joinLeave.texto,
          segmentos: [],
          anexos: [],
        };
      }

      // Se o webhook do servidor enviou formato "<Nick> mensagem" ou "**Nick**: mensagem"
      const innerChat = parsePlainBotChat(rawContent);
      if (innerChat) {
        let textoFiltrado = innerChat.textoRaw;
        if (innerChat.tipo === 'chat') {
          textoFiltrado = extractGeralChatText(innerChat.textoRaw);
          if (!textoFiltrado) return null;
        }
        return buildParsedChatMessage({
          discordId,
          horario,
          timestamp,
          jogadorRaw: innerChat.jogadorRaw,
          bodyRaw: textoFiltrado,
          tipo: innerChat.tipo,
          attachments,
          guildLookup,
          overrides,
        });
      }

      const parsedServerMsg = parseFormattedText(rawContent);
      return {
        id: `dc-${discordId}`,
        discordId,
        tipo: 'servidor',
        origem: 'minecraft',
        horario,
        timestamp,
        jogador: 'Servidor',
        cor: '#ff55ff',
        avatar: null,
        texto: parsedServerMsg.plainText,
        segmentos: parsedServerMsg.segments,
        anexos: attachments,
      };
    }

    // Webhook de jogador (author.username = nick/displayName do jogador no Minecraft!)
    // Exibe apenas mensagens do chat [Geral], ignorando chat Local e [Wisp]/[Whisp]
    const geralContent = extractGeralChatText(rawContent);
    if (!geralContent && attachments.length === 0) return null;
    if (rawContent && !geralContent) return null;

    const identity = parsePlayerIdentity(rawAuthorName);
    const parsedBody = parseFormattedText(geralContent || '');
    const embedColor = embeds[0] ? discordColorToHex(embeds[0].color) : null;

    const cor = resolveNickColor({
      explicitNickColor: identity.nickColor,
      mcUsername: identity.mcUsername,
      displayName: identity.displayName,
      embedColor,
      guildLookup,
      overrides,
    });

    return {
      id: `dc-${discordId}`,
      discordId,
      tipo: 'chat',
      origem: 'minecraft',
      horario,
      timestamp,
      jogador: identity.displayName,
      mcUsername: identity.mcUsername,
      prefixo: identity.prefix,
      corPrefixo: resolvePrefixColor({
        explicitPrefixColor: identity.prefixColor,
        prefix: identity.prefix,
        overrides,
      }),
      cor,
      avatar: webhookAvatar || getMinecraftHeadUrl(identity.mcUsername),
      texto: parsedBody.plainText,
      segmentos: parsedBody.segments,
      anexos: attachments,
    };
  }

  // ---------------------------------------------------------
  // 4. MENSAGEM DE TEXTO PLANO DO BOT MC2DISCORD
  // ---------------------------------------------------------
  if (!rawContent && attachments.length === 0) return null;

  const lifecycle = detectServerLifecycle(rawContent);
  if (lifecycle) {
    onServerLifecycle?.(lifecycle);
    return {
      id: `dc-${discordId}`,
      discordId,
      tipo: 'sistema',
      subtipo: lifecycle === 'online' ? 'server_start' : 'server_stop',
      origem: 'minecraft',
      horario,
      timestamp,
      jogador: 'Servidor',
      cor: lifecycle === 'online' ? '#2ecc71' : '#ff6b6b',
      avatar: null,
      texto: lifecycle === 'online' ? 'iniciou e está online!' : 'foi desligado.',
      segmentos: [],
      anexos: [],
    };
  }

  const joinLeave = detectJoinLeave(rawContent);
  if (joinLeave) {
    if (!showJoinLeave) return null;
    const identity = parsePlayerIdentity(joinLeave.jogadorRaw);
    const cor = resolveNickColor({
      explicitNickColor: identity.nickColor,
      mcUsername: identity.mcUsername,
      displayName: identity.displayName,
      guildLookup,
      overrides,
    });
    return {
      id: `dc-${discordId}`,
      discordId,
      tipo: 'sistema',
      subtipo: joinLeave.entrou ? 'join' : 'leave',
      origem: 'minecraft',
      horario,
      timestamp,
      jogador: identity.displayName,
      mcUsername: identity.mcUsername,
      cor,
      avatar: getMinecraftHeadUrl(identity.mcUsername),
      texto: joinLeave.texto,
      segmentos: [],
      anexos: [],
    };
  }

  const adv = detectAdvancement(rawContent);
  if (adv) {
    const identity = parsePlayerIdentity(adv.jogadorRaw);
    const cor = resolveNickColor({
      explicitNickColor: identity.nickColor,
      mcUsername: identity.mcUsername,
      displayName: identity.displayName,
      guildLookup,
      overrides,
    });
    return {
      id: `dc-${discordId}`,
      discordId,
      tipo: 'conquista',
      origem: 'minecraft',
      horario,
      timestamp,
      jogador: identity.displayName,
      mcUsername: identity.mcUsername,
      cor,
      avatar: getMinecraftHeadUrl(identity.mcUsername),
      texto: adv.texto,
      segmentos: [],
      anexos: [],
    };
  }

  const plainChat = parsePlainBotChat(rawContent);
  if (plainChat) {
    let textoFiltrado = plainChat.textoRaw;
    if (plainChat.tipo === 'chat') {
      textoFiltrado = extractGeralChatText(plainChat.textoRaw);
      if (!textoFiltrado) return null;
    }
    return buildParsedChatMessage({
      discordId,
      horario,
      timestamp,
      jogadorRaw: plainChat.jogadorRaw,
      bodyRaw: textoFiltrado,
      tipo: plainChat.tipo,
      attachments,
      guildLookup,
      overrides,
    });
  }

  // Fallback limpo para outras mensagens do bot (mortes, anúncios, etc.)
  const parsedFallback = parseFormattedText(rawContent);
  return {
    id: `dc-${discordId}`,
    discordId,
    tipo: 'evento',
    origem: 'minecraft',
    horario,
    timestamp,
    jogador: '',
    cor: '#f1c40f',
    avatar: null,
    texto: parsedFallback.plainText,
    segmentos: parsedFallback.segments,
    anexos: attachments,
  };
}

function parsePlainBotChat(content) {
  const trimmed = content.trim();

  // 1) Formato Vanilla / Forge: <Jogador> Mensagem
  const angleMatch = trimmed.match(/^<([^>]{1,64})>\s+([\s\S]+)$/);
  if (angleMatch) {
    return { tipo: 'chat', jogadorRaw: angleMatch[1], textoRaw: angleMatch[2] };
  }

  // 2) Formato Markdown do MC2Discord: **Jogador**: Mensagem ou **Jogador** » Mensagem
  const boldMatch = trimmed.match(/^\*\*([^*]{1,64})\*\*\s*(?::|»|›|->|>)\s*([\s\S]+)$/);
  if (boldMatch) {
    return { tipo: 'chat', jogadorRaw: boldMatch[1], textoRaw: boldMatch[2] };
  }

  // 3) Formato /say: [Server] Mensagem ou [Servidor] Mensagem
  const serverMatch = trimmed.match(/^\[(?:Server|Servidor)\]\s*([\s\S]+)$/i);
  if (serverMatch) {
    return { tipo: 'servidor', jogadorRaw: 'Servidor', textoRaw: serverMatch[1] };
  }

  // 4) Formato /me: * Jogador fez algo
  const meMatch = trimmed.match(/^\*\s+([^\s]{2,32})\s+([\s\S]+)$/);
  if (meMatch) {
    return { tipo: 'acao', jogadorRaw: meMatch[1], textoRaw: meMatch[2] };
  }

  // 5) Formato customizado com separador: "[Tag] Jogador » Mensagem" ou "§aJogador: Mensagem"
  const customSepMatch = trimmed.match(/^([^\n:»›]{2,64}?)\s*(?:»|›|:)\s+([\s\S]+)$/);
  if (customSepMatch) {
    const candidateNick = stripFormatting(customSepMatch[1]).trim();
    // Evita confundir frases comuns ou URLs (http:) com nicks
    if (
      candidateNick &&
      !/^https?$/i.test(candidateNick) &&
      candidateNick.split(/\s+/).length <= 3
    ) {
      return { tipo: 'chat', jogadorRaw: customSepMatch[1], textoRaw: customSepMatch[2] };
    }
  }

  return null;
}

function buildParsedChatMessage({
  discordId,
  horario,
  timestamp,
  jogadorRaw,
  bodyRaw,
  tipo,
  attachments,
  guildLookup,
  overrides,
}) {
  const identity = parsePlayerIdentity(jogadorRaw);
  const parsedBody = parseFormattedText(bodyRaw);
  const isServer = tipo === 'servidor';
  const cor = isServer
    ? '#ff55ff'
    : resolveNickColor({
        explicitNickColor: identity.nickColor,
        mcUsername: identity.mcUsername,
        displayName: identity.displayName,
        guildLookup,
        overrides,
      });

  return {
    id: `dc-${discordId}`,
    discordId,
    tipo,
    origem: 'minecraft',
    horario,
    timestamp,
    jogador: isServer ? 'Servidor' : identity.displayName,
    mcUsername: isServer ? null : identity.mcUsername,
    prefixo: isServer ? null : identity.prefix,
    corPrefixo: isServer
      ? null
      : resolvePrefixColor({
          explicitPrefixColor: identity.prefixColor,
          prefix: identity.prefix,
          overrides,
        }),
    cor,
    avatar: isServer ? null : getMinecraftHeadUrl(identity.mcUsername),
    texto: parsedBody.plainText,
    segmentos: parsedBody.segments,
    anexos: attachments,
  };
}

// =========================================================
// SERVIÇO PRINCIPAL DE CHAT VIA DISCORD (MC2DISCORD)
// =========================================================

class DiscordChatService {
  constructor() {
    this.messages = [];
    this.clients = new Set();
    this.nextSimId = 1;
    this.started = false;

    this.status = {
      mode: 'simulacao', // 'ao_vivo' | 'simulacao' | 'erro'
      connected: false,
      transport: 'none', // 'gateway' | 'rest' | 'simulacao' | 'none'
      channelName: null,
      error: null,
      lastUpdate: null,
    };

    // Caches da Guilda (para cores de cargos e resolução de menções)
    this.guildId = null;
    this.channelName = null;
    this.channelTopic = null;
    this.roles = new Map(); // roleId -> { name, colorHex, position }
    this.userNames = new Map(); // userId -> displayName
    this.userRoleColors = new Map(); // userId -> colorHex
    this.nickRoleColors = new Map(); // normalizedNick -> colorHex
    this.channelNames = new Map(); // channelId -> name

    // Controle de estado do Gateway WebSocket & REST fallback
    this.ws = null;
    this.wsConfigKey = '';
    this.gatewayReady = false;
    this.heartbeatTimer = null;
    this.lastSeq = null;
    this.sessionId = null;
    this.resumeGatewayUrl = null;
    this.reconnectTimer = null;
    this.gatewayBlockedByIntent = false;

    this.pollTimer = null;
    this.lastDiscordMessageId = null;
    this.initialHistoryLoadedFor = '';
    this.rateLimitUntil = 0;

    // Rastreamento de comandos "!" do Discord para ignorar também o retorno do bot
    this.commandTracker = createCommandTracker();

    // Hooks externos (para integrar com serverStatusService e botStatsService)
    this.topicListeners = new Set();
    this.lifecycleListeners = new Set();
    this.getInitialServerStatus = null;
    this.getInitialBotStats = null;
  }

  onChannelTopic(fn) {
    this.topicListeners.add(fn);
    if (this.channelTopic) fn(this.channelTopic);
    return () => this.topicListeners.delete(fn);
  }

  onServerLifecycle(fn) {
    this.lifecycleListeners.add(fn);
    return () => this.lifecycleListeners.delete(fn);
  }

  setServerStatusProvider(providerFn) {
    this.getInitialServerStatus = providerFn;
  }

  setBotStatsProvider(providerFn) {
    this.getInitialBotStats = providerFn;
  }

  broadcastExternal(payload) {
    this.broadcast(payload);
  }

  getGuildLookup() {
    return {
      getRoleName: (id) => this.roles.get(id)?.name || null,
      getUserName: (id) => this.userNames.get(id) || null,
      getChannelName: (id) => this.channelNames.get(id) || null,
      getColorByUserId: (userId, roleIds) => {
        if (Array.isArray(roleIds) && roleIds.length > 0) {
          const computed = this.computeHighestRoleColor(roleIds);
          if (computed) {
            this.userRoleColors.set(userId, computed);
            return computed;
          }
        }
        return this.userRoleColors.get(userId) || null;
      },
      getColorByNick: (nick) => {
        if (!nick) return null;
        return this.nickRoleColors.get(nick.toLowerCase()) || null;
      },
    };
  }

  computeHighestRoleColor(roleIds) {
    if (!Array.isArray(roleIds) || roleIds.length === 0) return null;
    let bestRole = null;
    for (const roleId of roleIds) {
      const role = this.roles.get(roleId);
      if (!role || !role.colorHex) continue;
      if (!bestRole || role.position > bestRole.position) {
        bestRole = role;
      }
    }
    return bestRole?.colorHex || null;
  }

  indexMember(member, fallbackUser = null) {
    const user = member?.user || fallbackUser;
    if (!user?.id) return;

    const displayName = member?.nick || user.global_name || user.username;
    if (displayName) {
      this.userNames.set(user.id, displayName);
    }

    const roleColor = this.computeHighestRoleColor(member?.roles);
    if (roleColor) {
      this.userRoleColors.set(user.id, roleColor);
      const candidates = [member?.nick, user.global_name, user.username].filter(Boolean);
      for (const rawName of candidates) {
        this.nickRoleColors.set(rawName.toLowerCase(), roleColor);
        const identity = parsePlayerIdentity(rawName);
        if (identity.mcUsername) {
          this.nickRoleColors.set(identity.mcUsername.toLowerCase(), roleColor);
        }
        if (identity.displayName) {
          this.nickRoleColors.set(identity.displayName.toLowerCase(), roleColor);
        }
      }
    }
  }

  start() {
    if (this.started) return;
    this.started = true;

    this.addLocalMessage({
      id: `sys-welcome-${Date.now()}`,
      tipo: 'sistema',
      origem: 'sistema',
      horario: formatTimeBrazil(),
      timestamp: new Date().toISOString(),
      jogador: 'Sistema',
      cor: '#f1c40f',
      avatar: null,
      texto: 'Conectando ao chat via MC2Discord...',
      segmentos: [],
      anexos: [],
    });

    this.tick();
  }

  addLocalMessage(msg) {
    const config = loadEnvConfig();
    if (!msg) return null;

    if (this.messages.some((m) => m.id === msg.id)) {
      return null;
    }

    this.messages.push(msg);
    if (this.messages.length > config.MAX_HISTORY) {
      this.messages = this.messages.slice(-config.MAX_HISTORY);
    }

    this.broadcast({ type: 'message', message: msg });
    return msg;
  }

  updateExistingMessage(updatedMsg) {
    if (!updatedMsg?.discordId) return;
    const idx = this.messages.findIndex((m) => m.discordId === updatedMsg.discordId);
    if (idx === -1) return;
    this.messages[idx] = updatedMsg;
    this.broadcast({ type: 'message_update', message: updatedMsg });
  }

  deleteExistingMessage(discordId) {
    if (!discordId) return;
    const before = this.messages.length;
    this.messages = this.messages.filter((m) => m.discordId !== discordId);
    if (this.messages.length !== before) {
      this.broadcast({ type: 'message_delete', discordId });
    }
  }

  updateStatus(partial) {
    const next = {
      ...this.status,
      ...partial,
      lastUpdate: new Date().toISOString(),
    };

    const changed =
      this.status.mode !== next.mode ||
      this.status.connected !== next.connected ||
      this.status.transport !== next.transport ||
      this.status.channelName !== next.channelName ||
      this.status.error !== next.error;

    this.status = next;
    if (changed) {
      this.broadcast({ type: 'status', status: this.status });
    }
  }

  broadcast(payload) {
    const data = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(data);
      } catch {
        this.clients.delete(res);
      }
    }
  }

  async discordFetch(endpoint, config) {
    if (Date.now() < this.rateLimitUntil) {
      return { ok: false, status: 429, rateLimited: true };
    }

    const res = await fetch(`${DISCORD_API_BASE}${endpoint}`, {
      headers: {
        Authorization: `Bot ${config.DISCORD_BOT_TOKEN}`,
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (res.status === 429) {
      try {
        const body = await res.json();
        const retrySec = Number(body?.retry_after) || 5;
        this.rateLimitUntil = Date.now() + retrySec * 1000;
      } catch {
        this.rateLimitUntil = Date.now() + 5000;
      }
      return { ok: false, status: 429, rateLimited: true };
    }

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.message) detail = `${body.message} (HTTP ${res.status})`;
      } catch {
        // Ignora
      }
      return { ok: false, status: res.status, detail };
    }

    const data = await res.json();
    return { ok: true, status: res.status, data };
  }

  async syncGuildMetadata(config) {
    // 1. Informações do canal (descobre guild_id, nome e tópico do MC2Discord)
    const chRes = await this.discordFetch(
      `/channels/${encodeURIComponent(config.DISCORD_CHANNEL_ID)}`,
      config
    );
    if (!chRes.ok) return chRes;

    const channel = chRes.data;
    this.guildId = config.DISCORD_GUILD_ID || channel.guild_id || this.guildId;
    this.channelName = channel.name || null;
    if (channel.id && channel.name) {
      this.channelNames.set(channel.id, channel.name);
    }

    if (typeof channel.topic === 'string' && channel.topic !== this.channelTopic) {
      this.channelTopic = channel.topic;
      for (const listener of this.topicListeners) {
        listener(this.channelTopic);
      }
    }

    if (!this.guildId) return { ok: true };

    // 2. Cargos da guilda (para obter as cores exatas dos cargos no Discord!)
    const rolesRes = await this.discordFetch(
      `/guilds/${encodeURIComponent(this.guildId)}/roles`,
      config
    );
    if (rolesRes.ok && Array.isArray(rolesRes.data)) {
      this.roles.clear();
      for (const role of rolesRes.data) {
        this.roles.set(role.id, {
          name: role.name,
          colorHex: discordColorToHex(role.color),
          position: role.position ?? 0,
        });
      }
    }

    // 3. Membros da guilda (opcional - funciona automaticamente se Server Members Intent estiver ativo)
    const membersRes = await this.discordFetch(
      `/guilds/${encodeURIComponent(this.guildId)}/members?limit=1000`,
      config
    );
    if (membersRes.ok && Array.isArray(membersRes.data)) {
      for (const member of membersRes.data) {
        this.indexMember(member);
      }
    }

    return { ok: true };
  }

  async loadHistoryOrPoll(config, isInitial = false) {
    const limit = Math.min(100, Math.max(10, config.MAX_HISTORY));
    const query =
      !isInitial && this.lastDiscordMessageId
        ? `?after=${encodeURIComponent(this.lastDiscordMessageId)}&limit=50`
        : `?limit=${limit}`;

    const res = await this.discordFetch(
      `/channels/${encodeURIComponent(config.DISCORD_CHANNEL_ID)}/messages${query}`,
      config
    );

    if (!res.ok) {
      if (res.rateLimited) return false;
      let friendly = res.detail || `Erro HTTP ${res.status}`;
      if (res.status === 401) {
        friendly = 'DISCORD_BOT_TOKEN inválido. Verifique o token do bot no arquivo .env.';
      } else if (res.status === 403) {
        friendly = 'O bot não tem permissão para ler este canal (View Channel + Read Message History).';
      } else if (res.status === 404) {
        friendly = 'Canal não encontrado. Verifique o DISCORD_CHANNEL_ID no arquivo .env.';
      }
      this.updateStatus({
        mode: 'erro',
        connected: false,
        transport: 'none',
        error: friendly,
      });
      return false;
    }

    const rawMessages = Array.isArray(res.data) ? res.data : [];
    // A API do Discord retorna do mais novo para o mais antigo -> invertemos para ordem cronológica
    const chronological = [...rawMessages].reverse();
    const overrides = loadNickColorOverrides();

    if (isInitial) {
      this.commandTracker = createCommandTracker();
      const parsedHistory = [];
      for (const raw of chronological) {
        if (raw.member) this.indexMember(raw.member, raw.author);
        const parsed = parseDiscordMessage(raw, {
          showJoinLeave: config.SHOW_JOIN_LEAVE,
          showDiscordUsers: config.DISCORD_SHOW_DISCORD_USERS,
          webhookOnly: config.DISCORD_WEBHOOK_ONLY,
          guildId: this.guildId,
          guildLookup: this.getGuildLookup(),
          overrides,
          commandTracker: this.commandTracker,
        });
        if (parsed) parsedHistory.push(parsed);
        this.lastDiscordMessageId = raw.id;
      }

      this.messages = parsedHistory.slice(-config.MAX_HISTORY);
      this.broadcast({ type: 'reset', messages: this.messages });
    } else {
      for (const raw of chronological) {
        if (raw.member) this.indexMember(raw.member, raw.author);
        const parsed = parseDiscordMessage(raw, {
          showJoinLeave: config.SHOW_JOIN_LEAVE,
          showDiscordUsers: config.DISCORD_SHOW_DISCORD_USERS,
          webhookOnly: config.DISCORD_WEBHOOK_ONLY,
          guildId: this.guildId,
          guildLookup: this.getGuildLookup(),
          overrides,
          commandTracker: this.commandTracker,
          onServerLifecycle: (state) => {
            for (const fn of this.lifecycleListeners) fn(state);
          },
        });
        if (parsed) this.addLocalMessage(parsed);
        this.lastDiscordMessageId = raw.id;
      }
    }

    // Verifica se o Message Content Intent pode estar faltando (mensagens recentes cheias mas todas vazias)
    const nonWebhookNonEmptyCheck =
      isInitial &&
      chronological.length >= 3 &&
      chronological.every(
        (m) =>
          !m.content &&
          (!Array.isArray(m.embeds) || m.embeds.length === 0) &&
          (!Array.isArray(m.attachments) || m.attachments.length === 0)
      );

    if (nonWebhookNonEmptyCheck) {
      this.updateStatus({
        mode: 'erro',
        connected: false,
        transport: 'rest',
        channelName: this.channelName,
        error:
          'Ative a opção "Message Content Intent" no Discord Developer Portal (Bot -> Privileged Gateway Intents) para que o bot possa ler o texto das mensagens.',
      });
      return true;
    }

    if (!this.gatewayReady) {
      this.updateStatus({
        mode: 'ao_vivo',
        connected: true,
        transport: 'rest',
        channelName: this.channelName,
        error: this.gatewayBlockedByIntent
          ? 'Ative "Message Content Intent" no Discord Developer Portal para tempo real via WebSocket (usando leitura via REST).'
          : null,
      });
    }

    return true;
  }

  closeGateway(resetSession = true) {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'closing');
      } catch {
        // Ignora
      }
      this.ws = null;
    }
    this.gatewayReady = false;
    if (resetSession) {
      this.wsConfigKey = '';
      this.sessionId = null;
      this.lastSeq = null;
      this.resumeGatewayUrl = null;
    }
  }

  async ensureGateway(config) {
    if (typeof WebSocket === 'undefined') return;
    if (this.gatewayBlockedByIntent) return;

    const currentKey = `${config.DISCORD_BOT_TOKEN}|${config.DISCORD_CHANNEL_ID}`;
    if (this.ws && this.wsConfigKey === currentKey) return;

    this.closeGateway(true);
    this.wsConfigKey = currentKey;

    let gatewayUrl = this.resumeGatewayUrl || DISCORD_GATEWAY_FALLBACK;
    try {
      const gwRes = await this.discordFetch('/gateway/bot', config);
      if (gwRes.ok && gwRes.data?.url) {
        gatewayUrl = `${gwRes.data.url.replace(/\/+$/, '')}/?v=10&encoding=json`;
      }
    } catch {
      // Usa fallback padrão
    }

    this.connectGatewaySocket(gatewayUrl, config, currentKey);
  }

  connectGatewaySocket(gatewayUrl, config, configKey) {
    if (this.wsConfigKey !== configKey) return;

    try {
      const ws = new WebSocket(gatewayUrl);
      this.ws = ws;

      const sendPayload = (obj) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(obj));
        }
      };

      ws.addEventListener('message', (event) => {
        try {
          const payload = JSON.parse(
            typeof event.data === 'string' ? event.data : event.data.toString()
          );

          if (payload.s !== null && payload.s !== undefined) {
            this.lastSeq = payload.s;
          }

          switch (payload.op) {
            case 10: {
              // HELLO: inicia heartbeats e faz IDENTIFY (ou RESUME)
              const intervalMs = payload.d?.heartbeat_interval || 41250;
              if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

              setTimeout(() => {
                sendPayload({ op: 1, d: this.lastSeq });
              }, Math.floor(intervalMs * Math.random() * 0.5));

              this.heartbeatTimer = setInterval(() => {
                sendPayload({ op: 1, d: this.lastSeq });
              }, intervalMs);

              if (this.sessionId && this.lastSeq !== null) {
                sendPayload({
                  op: 6,
                  d: {
                    token: config.DISCORD_BOT_TOKEN,
                    session_id: this.sessionId,
                    seq: this.lastSeq,
                  },
                });
              } else {
                sendPayload({
                  op: 2,
                  d: {
                    token: config.DISCORD_BOT_TOKEN,
                    intents: GATEWAY_INTENTS,
                    properties: {
                      os: process.platform,
                      browser: 'midiri-smp-web',
                      device: 'midiri-smp-web',
                    },
                  },
                });
              }
              break;
            }
            case 1: {
              // Heartbeat request imediato
              sendPayload({ op: 1, d: this.lastSeq });
              break;
            }
            case 7: {
              // RECONNECT pedido pelo Discord
              ws.close(4000, 'reconnect');
              break;
            }
            case 9: {
              // INVALID_SESSION
              if (!payload.d) {
                this.sessionId = null;
                this.lastSeq = null;
              }
              ws.close(4000, 'invalid_session');
              break;
            }
            case 0: {
              // DISPATCH (Eventos do Discord)
              this.handleGatewayDispatch(payload.t, payload.d);
              break;
            }
            default:
              break;
          }
        } catch {
          // Ignora pacotes inválidos
        }
      });

      ws.addEventListener('close', (event) => {
        if (this.heartbeatTimer) {
          clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        if (this.ws === ws) {
          this.ws = null;
        }
        this.gatewayReady = false;

        if (this.wsConfigKey !== configKey) return;

        if (event.code === 4004) {
          this.updateStatus({
            mode: 'erro',
            connected: false,
            transport: 'none',
            error: 'DISCORD_BOT_TOKEN inválido (erro 4004). Verifique o token no arquivo .env.',
          });
          return;
        }

        if (event.code === 4014) {
          this.gatewayBlockedByIntent = true;
          this.updateStatus({
            mode: 'erro',
            connected: false,
            transport: 'none',
            error:
              'Ative "Message Content Intent" no Discord Developer Portal (Bot -> Privileged Gateway Intents) para ler o chat do MC2Discord.',
          });
          return;
        }

        // Reconexão automática com backoff suave
        const nextUrl = this.resumeGatewayUrl
          ? `${this.resumeGatewayUrl.replace(/\/+$/, '')}/?v=10&encoding=json`
          : gatewayUrl;
        this.reconnectTimer = setTimeout(() => {
          this.connectGatewaySocket(nextUrl, loadEnvConfig(), configKey);
        }, 4000);
      });

      ws.addEventListener('error', () => {
        // O evento 'close' cuidará da reconexão
      });
    } catch {
      this.ws = null;
      this.gatewayReady = false;
    }
  }

  handleGatewayDispatch(eventName, data) {
    const config = loadEnvConfig();

    if (eventName === 'READY') {
      this.gatewayReady = true;
      this.sessionId = data?.session_id || null;
      this.resumeGatewayUrl = data?.resume_gateway_url || null;
      this.updateStatus({
        mode: 'ao_vivo',
        connected: true,
        transport: 'gateway',
        channelName: this.channelName,
        error: null,
      });
      return;
    }

    if (eventName === 'RESUMED') {
      this.gatewayReady = true;
      this.updateStatus({
        mode: 'ao_vivo',
        connected: true,
        transport: 'gateway',
        channelName: this.channelName,
        error: null,
      });
      return;
    }

    if (eventName === 'GUILD_ROLE_CREATE' || eventName === 'GUILD_ROLE_UPDATE') {
      const role = data?.role;
      if (role?.id && (!this.guildId || data.guild_id === this.guildId)) {
        this.roles.set(role.id, {
          name: role.name,
          colorHex: discordColorToHex(role.color),
          position: role.position ?? 0,
        });
      }
      return;
    }

    if (eventName === 'GUILD_ROLE_DELETE') {
      if (data?.role_id) this.roles.delete(data.role_id);
      return;
    }

    if (eventName === 'CHANNEL_UPDATE' && data?.id === config.DISCORD_CHANNEL_ID) {
      if (data.name) this.channelName = data.name;
      if (typeof data.topic === 'string' && data.topic !== this.channelTopic) {
        this.channelTopic = data.topic;
        for (const listener of this.topicListeners) {
          listener(this.channelTopic);
        }
      }
      return;
    }

    if (eventName === 'MESSAGE_CREATE' && data?.channel_id === config.DISCORD_CHANNEL_ID) {
      if (data.member) this.indexMember(data.member, data.author);
      this.lastDiscordMessageId = data.id;

      const parsed = parseDiscordMessage(data, {
        showJoinLeave: config.SHOW_JOIN_LEAVE,
        showDiscordUsers: config.DISCORD_SHOW_DISCORD_USERS,
        webhookOnly: config.DISCORD_WEBHOOK_ONLY,
        guildId: this.guildId,
        guildLookup: this.getGuildLookup(),
        overrides: loadNickColorOverrides(),
        commandTracker: this.commandTracker,
        onServerLifecycle: (state) => {
          for (const fn of this.lifecycleListeners) fn(state);
        },
      });
      if (parsed) this.addLocalMessage(parsed);
      return;
    }

    if (eventName === 'MESSAGE_UPDATE' && data?.channel_id === config.DISCORD_CHANNEL_ID) {
      if (!data.author) return;
      if (data.member) this.indexMember(data.member, data.author);

      const parsed = parseDiscordMessage(data, {
        showJoinLeave: config.SHOW_JOIN_LEAVE,
        showDiscordUsers: config.DISCORD_SHOW_DISCORD_USERS,
        webhookOnly: config.DISCORD_WEBHOOK_ONLY,
        guildId: this.guildId,
        guildLookup: this.getGuildLookup(),
        overrides: loadNickColorOverrides(),
        commandTracker: this.commandTracker,
      });
      if (parsed) this.updateExistingMessage(parsed);
      return;
    }

    if (eventName === 'MESSAGE_DELETE' && data?.channel_id === config.DISCORD_CHANNEL_ID) {
      this.deleteExistingMessage(data.id);
    }
  }

  async tick() {
    const config = loadEnvConfig();

    if (!isDiscordConfigured(config)) {
      this.closeGateway(true);
      this.gatewayBlockedByIntent = false;
      this.initialHistoryLoadedFor = '';
      this.lastDiscordMessageId = null;

      this.updateStatus({
        mode: 'simulacao',
        connected: false,
        transport: 'simulacao',
        channelName: null,
        error:
          'Configure DISCORD_BOT_TOKEN e DISCORD_CHANNEL_ID no arquivo .env para ler o chat real do MC2Discord.',
      });

      this.runSimulationStep();
      this.pollTimer = setTimeout(() => this.tick(), 4500);
      return;
    }

    const configKey = `${config.DISCORD_BOT_TOKEN}|${config.DISCORD_CHANNEL_ID}`;

    // Se saiu do modo simulação ou trocou de canal/bot, recarrega metadados + histórico
    if (this.initialHistoryLoadedFor !== configKey) {
      if (this.status.mode === 'simulacao') {
        this.messages = [];
        this.broadcast({ type: 'reset', messages: [] });
      }
      this.gatewayBlockedByIntent = false;
      this.lastDiscordMessageId = null;

      const metaRes = await this.syncGuildMetadata(config);
      if (metaRes.ok) {
        const loaded = await this.loadHistoryOrPoll(config, true);
        if (loaded) {
          this.initialHistoryLoadedFor = configKey;
          await this.ensureGateway(config);
        }
      } else if (!metaRes.rateLimited) {
        let friendly = metaRes.detail || `Erro HTTP ${metaRes.status}`;
        if (metaRes.status === 401) {
          friendly = 'DISCORD_BOT_TOKEN inválido. Verifique o token do bot no .env.';
        } else if (metaRes.status === 403) {
          friendly = 'O bot não tem permissão para acessar esse canal do Discord.';
        } else if (metaRes.status === 404) {
          friendly = 'Canal do Discord não encontrado. Verifique DISCORD_CHANNEL_ID no .env.';
        }
        this.updateStatus({
          mode: 'erro',
          connected: false,
          transport: 'none',
          error: friendly,
        });
      }
    } else if (!this.gatewayReady) {
      // Gateway desconectado: tenta manter vivo e faz fallback via REST
      await this.ensureGateway(config);
      await this.loadHistoryOrPoll(config, false);
    }

    const nextInterval = this.gatewayReady
      ? Math.max(15000, config.POLL_INTERVAL_MS * 5)
      : config.POLL_INTERVAL_MS;

    this.pollTimer = setTimeout(() => this.tick(), nextInterval);
  }

  runSimulationStep() {
    const samples = [
      {
        tipo: 'chat',
        origem: 'minecraft',
        jogador: 'Lu',
        mcUsername: 'Lu',
        prefixo: '[Admin]',
        corPrefixo: '#ff5555',
        cor: '#ff79c6',
        texto: 'Testando o chat colorido com o mod novo via MC2Discord!',
      },
      {
        tipo: 'chat',
        origem: 'minecraft',
        jogador: 'Midiri',
        mcUsername: 'Midiri',
        prefixo: '[VIP]',
        corPrefixo: '#ffaa00',
        cor: '#55ffff',
        texto: 'Alguém bora fazer a farm de ferro perto do spawn?',
      },
      {
        tipo: 'chat',
        origem: 'discord',
        jogador: 'Alex',
        mcUsername: 'Alex',
        prefixo: null,
        corPrefixo: null,
        cor: '#50fa7b',
        texto: 'Já tô entrando no jogo, guarda umas tochas pra mim!',
      },
      {
        tipo: 'sistema',
        subtipo: 'join',
        origem: 'minecraft',
        jogador: 'Steve',
        mcUsername: 'Steve',
        cor: '#bd93f9',
        texto: 'entrou no servidor',
      },
      {
        tipo: 'chat',
        origem: 'minecraft',
        jogador: 'Steve',
        mcUsername: 'Steve',
        prefixo: null,
        corPrefixo: null,
        cor: '#bd93f9',
        texto: 'Achei uma caverna gigante de ametista!!',
      },
      {
        tipo: 'conquista',
        origem: 'minecraft',
        jogador: 'Lu',
        mcUsername: 'Lu',
        cor: '#ff79c6',
        texto: 'conquistou [Diamantes!]',
      },
    ];

    const sample = samples[(this.nextSimId - 1) % samples.length];
    const now = new Date();

    this.addLocalMessage({
      id: `sim-${Date.now()}-${this.nextSimId++}`,
      ...sample,
      horario: formatTimeBrazil(now.toISOString()),
      timestamp: now.toISOString(),
      avatar: sample.origem === 'discord' ? null : getMinecraftHeadUrl(sample.mcUsername),
      segmentos: [{ text: sample.texto }],
      anexos: [],
    });
  }

  handleRequest(req, res, next) {
    this.start();

    const url = new URL(req.url, 'http://localhost');

    if (url.pathname === '/api/chat/history' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(
        JSON.stringify({
          status: this.status,
          messages: this.messages,
          serverStatus: this.getInitialServerStatus ? this.getInitialServerStatus() : null,
          botStats: this.getInitialBotStats ? this.getInitialBotStats() : null,
        })
      );
      return true;
    }

    if (url.pathname === '/api/chat/stream' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });

      // Envia estado inicial imediatamente (chat + status do servidor + stats do bot)
      res.write(
        `data: ${JSON.stringify({
          type: 'init',
          status: this.status,
          messages: this.messages,
          serverStatus: this.getInitialServerStatus ? this.getInitialServerStatus() : null,
          botStats: this.getInitialBotStats ? this.getInitialBotStats() : null,
        })}\n\n`
      );

      this.clients.add(res);

      // Keepalive SSE a cada 25s para proxies/navegadores não derrubarem a conexão
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          this.clients.delete(res);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        this.clients.delete(res);
      });
      return true;
    }

    if (typeof next === 'function') {
      next();
    }
    return false;
  }
}

export const discordChatService = new DiscordChatService();
