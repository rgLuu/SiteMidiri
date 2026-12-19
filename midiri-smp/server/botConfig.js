import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adminAuthService } from './adminAuth.js';
import { ROOT_DIR, isBotSyncConfigured, loadEnvConfig } from './envConfig.js';
import { createSseLimiter } from './httpSecurity.js';

function resolveCacheFilePath() {
  const localDir = path.join(ROOT_DIR, '.cache');
  try {
    fs.mkdirSync(localDir, { recursive: true, mode: 0o700 });
    return path.join(localDir, 'midiri-smp-bot-config.json');
  } catch {
    return path.join(os.tmpdir(), 'midiri-smp-bot-config.json');
  }
}

const CACHE_FILE = resolveCacheFilePath();
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const BOT_ONLINE_WINDOW_MS = 180 * 1000; // 3 minutos sem heartbeat -> considera offline se sem SSE
const SSE_HEARTBEAT_MS = 25 * 1000;
const EMBED_JOB_TIMEOUT_MS = 20 * 1000;
const botSseLimiter = createSseLimiter({ maxPerIp: 5, maxGlobal: 10 });
const adminSseLimiter = createSseLimiter({ maxPerIp: 8, maxGlobal: 30 });
const SNOWFLAKE_RE = /^\d{15,22}$/;
const EMBED_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const HEX_COLOR_RE = /^#?[0-9a-fA-F]{6}$/;
const HTTP_URL_RE = /^https?:\/\/\S+$/i;
const DISCORD_WEBHOOK_URL_RE =
  /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9_.-]+(?:\/?(?:\?[^\s]*)?)$/i;

export const DEFAULT_WELCOME_DESCRIPTION = [
  '﹕﹒๑ ﹕Estamos felizes que queira fazer parte do Universo de Midiri!﹕๑﹒ ﹕',
  '',
  '⋆ ˚﹒ Aqui, no vasto mundo chamado Ellonius, você é livre para explorar essas terras, descobrir os **segredos** que elas escondem de todos e criar amizades que ficarão marcados em você pra sempre.',
  'Cabe a vocês impedir que **Eles** destruam esse mundo.',
  '',
  'യ﹒: Leia as regras: <#1256578724548051006>',
  '꒰★Faça sua inscrição: <#1508595321935237160>',
  '╭ ﹒🎐 ﹕ Crie seu personagem: <#1480548740426371193>',
  '✦  ﹐ Aprenda sobre as Raças: <#1515421407843057737>',
  '╰  **୨✨୧** Tire suas dúvidas: <#1177088608369381397>',
  '꒰★﹕  Apoie o projeto: <#1514679867826765884> ',
  'യ﹒ Idade mínima: 17 anos.',
].join('\n');

export const BOT_SETTING_SCHEMA = [
  {
    key: 'modules.welcome',
    kind: 'bool',
    category: 'modules',
    label: 'Boas-vindas Automáticas',
    description: 'Envia o embed oficial de boas-vindas quando novos membros entram no Discord.',
    defaultValue: false,
  },
  {
    key: 'modules.fun',
    kind: 'bool',
    category: 'modules',
    label: 'Diversão e Emojis',
    description: 'Comandos /molhar, /say, /e, atalho $e e menções em respostas de personagens.',
    defaultValue: true,
  },
  {
    key: 'modules.playtime',
    kind: 'bool',
    category: 'modules',
    label: 'Horas Jogadas (Playtime)',
    description: 'Sincronização de tempo jogado no Minecraft e comandos /tophoras e /hrjogsem.',
    defaultValue: true,
  },
  {
    key: 'modules.moderation',
    kind: 'bool',
    category: 'modules',
    label: 'Moderação',
    description: 'Comandos administrativos de punição (/ban, /mute, /kick, /unmute, /unban).',
    defaultValue: true,
  },
  {
    key: 'modules.music',
    kind: 'bool',
    category: 'modules',
    label: 'Música',
    description: 'Reprodução de música em call, filas e playlists (/tocar, /fila, /playlists).',
    defaultValue: false,
  },
  {
    key: 'modules.quiz',
    kind: 'bool',
    category: 'modules',
    label: 'Quiz',
    description: 'Partidas de quiz e comandos /quiziniciar, /quizdica, /quizpular e /topquiz.',
    defaultValue: true,
  },
  {
    key: 'modules.points',
    kind: 'bool',
    category: 'modules',
    label: 'Sistema de Pontos e Call',
    description: 'Contagem de pontos por mensagens, horas em call e comandos /top, /rank e /topcall.',
    defaultValue: true,
  },
  {
    key: 'modules.tickets',
    kind: 'bool',
    category: 'modules',
    label: 'Tickets',
    description: 'Painel de atendimento por tickets no Discord com criação por categoria e controle de inatividade.',
    defaultValue: true,
  },
  {
    key: 'settings.welcomeChannelId',
    kind: 'snowflake',
    category: 'channels',
    label: 'Canal de Entrada de Novos Players (Boas-vindas)',
    description: 'Canal de texto onde o embed de boas-vindas será enviado quando novos membros entrarem.',
    defaultValue: '1177273407579103262',
  },
  {
    key: 'settings.quizChannelId',
    kind: 'snowflake',
    category: 'channels',
    label: 'Canal do Quiz',
    description: 'Canal oficial permitido para partidas de quiz (vazio = qualquer canal).',
    defaultValue: '1577361237224849610',
  },
  {
    key: 'settings.moderationLogChannelId',
    kind: 'snowflake',
    category: 'channels',
    label: 'Canal de Logs / Anúncios de Moderação',
    description: 'Canal onde punições e registros administrativos da equipe são anunciados automaticamente.',
    defaultValue: '1526387753045196851',
  },
  {
    key: 'settings.louisChannelId',
    kind: 'snowflake',
    category: 'channels',
    label: 'Canal Anti-Contas Hackeadas (Louis)',
    description:
      'Canal armadilha: qualquer membro não-administrador que enviar mensagem aqui será expulso automaticamente ("Esta pessoa foi pega pelo Louis: Hacked account.") e registrado nos logs de punições.',
    defaultValue: null,
  },
  {
    key: 'settings.pointsVoicePerHour',
    kind: 'int',
    category: 'points',
    label: 'Pontos por Hora em Call',
    description: 'Quantidade de pontos concedidos a cada hora elegível em canal de voz.',
    min: 0,
    max: 2000,
    defaultValue: 75,
  },
  {
    key: 'settings.pointsMaxPerMessage',
    kind: 'int',
    category: 'points',
    label: 'Máximo de Pontos por Mensagem',
    description: 'Teto imediato de pontos que uma única mensagem longa pode gerar (sem limite por hora).',
    min: 1,
    max: 100,
    defaultValue: 19,
  },
  {
    key: 'settings.pointsBurstWindowSeconds',
    kind: 'float',
    category: 'points',
    label: 'Janela Anti-Spam Imediato (s)',
    description: 'Intervalo em segundos para reduzir pontos de mensagens enviadas em rajada rápida (0 desativa).',
    min: 0,
    max: 60,
    defaultValue: 5,
  },
  {
    key: 'settings.heavyCommandCooldownSeconds',
    kind: 'float',
    category: 'general',
    label: 'Cooldown de Comandos Pesados (s)',
    description: 'Intervalo mínimo em segundos entre comandos pesados para membros comuns (0 desativa).',
    min: 0,
    max: 120,
    defaultValue: 5,
  },
  {
    key: 'settings.quizCorrectEmoji',
    kind: 'str',
    category: 'general',
    label: 'Emoji de Acerto no Quiz',
    description: 'Emoji usado pelo bot ao reagir na resposta correta do quiz.',
    maxLength: 64,
    defaultValue: '✅',
  },
  {
    key: 'settings.welcomeMessage',
    kind: 'text',
    category: 'welcome',
    label: 'Texto de Boas-vindas',
    description: 'Conteúdo principal do embed de boas-vindas enviado aos novos membros (aceita Markdown e menções <#ID>).',
    maxLength: 3500,
    defaultValue: DEFAULT_WELCOME_DESCRIPTION,
  },
];

const SCHEMA_BY_KEY = new Map(BOT_SETTING_SCHEMA.map((item) => [item.key, item]));

function safeSecretEquals(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided), 'utf-8');
  const b = Buffer.from(String(expected), 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseTimestampMs(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

export function coerceSettingValue(key, rawValue) {
  const def = SCHEMA_BY_KEY.get(key);
  if (!def) {
    throw Object.assign(new Error(`Configuração desconhecida: "${key}".`), { statusCode: 400 });
  }

  if (def.kind === 'bool') {
    if (typeof rawValue === 'boolean') return rawValue;
    if (rawValue === 1 || rawValue === 0) return Boolean(rawValue);
    if (typeof rawValue === 'string') {
      const norm = rawValue.trim().toLowerCase();
      if (['true', '1', 'sim', 'yes', 'on'].includes(norm)) return true;
      if (['false', '0', 'nao', 'não', 'no', 'off'].includes(norm)) return false;
    }
    throw Object.assign(new Error(`Valor inválido para "${def.label}".`), { statusCode: 400 });
  }

  if (def.kind === 'int') {
    if (typeof rawValue === 'boolean' || rawValue === '' || rawValue === null || rawValue === undefined) {
      throw Object.assign(new Error(`Informe um número inteiro para "${def.label}".`), { statusCode: 400 });
    }
    const parsed = Math.round(Number(rawValue));
    if (!Number.isFinite(parsed)) {
      throw Object.assign(new Error(`Valor inteiro inválido para "${def.label}".`), { statusCode: 400 });
    }
    if (typeof def.min === 'number' && parsed < def.min) {
      throw Object.assign(new Error(`"${def.label}" deve ser no mínimo ${def.min}.`), { statusCode: 400 });
    }
    if (typeof def.max === 'number' && parsed > def.max) {
      throw Object.assign(new Error(`"${def.label}" deve ser no máximo ${def.max}.`), { statusCode: 400 });
    }
    return parsed;
  }

  if (def.kind === 'float') {
    if (typeof rawValue === 'boolean' || rawValue === '' || rawValue === null || rawValue === undefined) {
      throw Object.assign(new Error(`Informe um número para "${def.label}".`), { statusCode: 400 });
    }
    const parsed = Math.round(Number(rawValue) * 100) / 100;
    if (!Number.isFinite(parsed)) {
      throw Object.assign(new Error(`Valor numérico inválido para "${def.label}".`), { statusCode: 400 });
    }
    if (typeof def.min === 'number' && parsed < def.min) {
      throw Object.assign(new Error(`"${def.label}" deve ser no mínimo ${def.min}.`), { statusCode: 400 });
    }
    if (typeof def.max === 'number' && parsed > def.max) {
      throw Object.assign(new Error(`"${def.label}" deve ser no máximo ${def.max}.`), { statusCode: 400 });
    }
    return parsed;
  }

  if (def.kind === 'snowflake') {
    if (rawValue === null || rawValue === undefined) return null;
    const text = String(rawValue).trim();
    if (!text || text === '0') return null;
    if (!SNOWFLAKE_RE.test(text)) {
      throw Object.assign(new Error(`ID de canal Discord inválido para "${def.label}".`), {
        statusCode: 400,
      });
    }
    return text;
  }

  if (def.kind === 'str') {
    const text = String(rawValue ?? '').trim();
    if (!text) {
      throw Object.assign(new Error(`"${def.label}" não pode ficar vazio.`), { statusCode: 400 });
    }
    return text.slice(0, def.maxLength || 64);
  }

  if (def.kind === 'text') {
    const normalized = String(rawValue ?? '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim();
    if (!normalized) {
      throw Object.assign(new Error(`"${def.label}" não pode ficar vazio.`), { statusCode: 400 });
    }
    return normalized.slice(0, def.maxLength || 3500);
  }

  throw Object.assign(new Error(`Tipo não suportado para "${key}".`), { statusCode: 400 });
}

function readJsonBody(req) {
  const contentType = String(req.headers?.['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return Promise.reject(
      Object.assign(new Error('Content-Type inválido. Utilize application/json.'), {
        statusCode: 415,
      })
    );
  }

  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks = [];
    const maxMb = Math.round((MAX_BODY_BYTES / (1024 * 1024)) * 10) / 10;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(
          Object.assign(new Error(`Payload muito grande (máx ${maxMb} MB).`), {
            statusCode: 413,
          })
        );
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8').trim();
        if (!text) {
          reject(Object.assign(new Error('Corpo JSON vazio.'), { statusCode: 400 }));
          return;
        }
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error('JSON inválido no corpo da requisição.'), { statusCode: 400 }));
      }
    });

    req.on('error', (err) => {
      reject(Object.assign(err, { statusCode: 400 }));
    });
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function sanitizeChannels(rawChannels) {
  if (!Array.isArray(rawChannels)) return [];
  const out = [];
  for (const ch of rawChannels.slice(0, 500)) {
    if (!ch || typeof ch !== 'object') continue;
    const id = String(ch.id || '').trim();
    const name = String(ch.name || '').trim().slice(0, 64);
    if (!SNOWFLAKE_RE.test(id) || !name) continue;
    const category =
      typeof ch.category === 'string' && ch.category.trim()
        ? ch.category.trim().slice(0, 64)
        : null;
    out.push({ id, name, category, isForum: Boolean(ch.isForum) });
  }
  return out;
}

function sanitizeThreads(rawThreads) {
  if (!Array.isArray(rawThreads)) return [];
  const out = [];
  const seen = new Set();
  for (const th of rawThreads.slice(0, 300)) {
    if (!th || typeof th !== 'object') continue;
    const id = String(th.id || '').trim();
    const name = String(th.name || '').trim().slice(0, 64);
    if (!SNOWFLAKE_RE.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    const parentIdRaw = th.parentId ? String(th.parentId).trim() : '';
    const parentId = SNOWFLAKE_RE.test(parentIdRaw) ? parentIdRaw : null;
    const parentName =
      typeof th.parentName === 'string' && th.parentName.trim()
        ? th.parentName.trim().slice(0, 64)
        : null;
    out.push({
      id,
      name,
      parentId,
      parentName,
      isForumPost: Boolean(th.isForumPost),
    });
  }
  return out;
}

function sanitizeAvatarUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 300);
  return null;
}

function cleanText(raw, maxLen, preserveNewlines = false) {
  if (raw === null || raw === undefined) return '';
  let text = String(raw);
  if (preserveNewlines) {
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  } else {
    text = text.trim();
  }
  return text.slice(0, maxLen);
}

function cleanHttpUrl(raw, maxLen = 500) {
  const text = cleanText(raw, maxLen);
  return text && HTTP_URL_RE.test(text) ? text : '';
}

function extractThreadIdFromWebhookUrl(raw) {
  const text = cleanText(raw, 500);
  if (!text || !DISCORD_WEBHOOK_URL_RE.test(text)) return null;
  try {
    const parsed = new URL(text);
    const tid = (parsed.searchParams.get('thread_id') || '').trim();
    return SNOWFLAKE_RE.test(tid) ? tid : null;
  } catch {
    return null;
  }
}

function cleanWebhookUrl(raw) {
  const text = cleanText(raw, 500);
  if (!text || !DISCORD_WEBHOOK_URL_RE.test(text)) return '';
  return text.split('?')[0].split('#')[0].replace(/\/+$/, '');
}

export function buildDiscordWebhookRequestUrl(
  baseWebhookUrl,
  { threadId = null, wait = false, messageId = null } = {}
) {
  const cleanBase = cleanWebhookUrl(baseWebhookUrl);
  if (!cleanBase) {
    throw Object.assign(new Error('URL de Webhook inválida.'), { statusCode: 400 });
  }
  const cleanMsgId = messageId ? String(messageId).trim() : '';
  const targetUrl =
    cleanMsgId && SNOWFLAKE_RE.test(cleanMsgId)
      ? `${cleanBase}/messages/${cleanMsgId}`
      : cleanBase;
  const url = new URL(targetUrl);
  if (wait && !cleanMsgId) {
    url.searchParams.set('wait', 'true');
  }
  const cleanThread = threadId ? String(threadId).trim() : '';
  if (cleanThread && SNOWFLAKE_RE.test(cleanThread)) {
    url.searchParams.set('thread_id', cleanThread);
  }
  return url.toString();
}

const DISCORD_EMBED_MAX_TOTAL_CHARS = 6000;
const WEBHOOK_FETCH_TIMEOUT_MS = 15000;

function calculateEmbedTotalChars(embedData) {
  if (!embedData || typeof embedData !== 'object') return 0;
  let total =
    String(embedData.title || '').length +
    String(embedData.description || '').length +
    String(embedData.authorName || '').length +
    String(embedData.footerText || '').length;
  const fields = Array.isArray(embedData.fields) ? embedData.fields : [];
  for (const field of fields.slice(0, 25)) {
    if (!field || typeof field !== 'object') continue;
    total += String(field.name || '').length + String(field.value || '').length;
  }
  return total;
}

function assertEmbedWithinDiscordLimit(embedData) {
  const total = calculateEmbedTotalChars(embedData);
  if (total > DISCORD_EMBED_MAX_TOTAL_CHARS) {
    throw Object.assign(
      new Error(
        `A soma dos textos do embed (${total} caracteres) ultrapassa o limite de ${DISCORD_EMBED_MAX_TOTAL_CHARS} caracteres do Discord.`
      ),
      { statusCode: 400 }
    );
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = WEBHOOK_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function buildDiscordWebhookEmbedObject(embedData) {
  if (!embedData || typeof embedData !== 'object') return null;
  assertEmbedWithinDiscordLimit(embedData);
  const out = {};
  if (embedData.title) out.title = embedData.title;
  if (embedData.url) out.url = embedData.url;
  if (embedData.description) out.description = embedData.description;
  const colorHex = cleanHexColor(embedData.color, '#9333ea').slice(1);
  const colorInt = Number.parseInt(colorHex, 16);
  if (embedData.authorName) {
    out.author = {
      name: embedData.authorName,
      ...(embedData.authorUrl ? { url: embedData.authorUrl } : {}),
      ...(embedData.authorIconUrl ? { icon_url: embedData.authorIconUrl } : {}),
    };
  }
  if (embedData.thumbnailUrl) out.thumbnail = { url: embedData.thumbnailUrl };
  if (embedData.imageUrl) out.image = { url: embedData.imageUrl };
  if (embedData.footerText) {
    out.footer = {
      text: embedData.footerText,
      ...(embedData.footerIconUrl ? { icon_url: embedData.footerIconUrl } : {}),
    };
  }
  if (embedData.timestamp) {
    out.timestamp = new Date().toISOString();
  }
  if (Array.isArray(embedData.fields) && embedData.fields.length > 0) {
    out.fields = embedData.fields.map((f) => ({
      name: f.name || '\u200b',
      value: f.value || '\u200b',
      inline: Boolean(f.inline),
    }));
  }
  const hasContent = Boolean(
    out.title ||
      out.description ||
      out.author ||
      out.thumbnail ||
      out.image ||
      out.footer ||
      (Array.isArray(out.fields) && out.fields.length > 0)
  );
  if (!hasContent) return null;
  out.color = Number.isFinite(colorInt) ? colorInt : 0x9333ea;
  return out;
}

async function deleteMessageViaDirectWebhook(record) {
  const delivery = record?.lastDelivery;
  if (!delivery || !delivery.messageId || !delivery.webhookUrlUsed || !record?.webhookUrl) {
    return false;
  }
  const prevThreadId = delivery.threadId || record.threadId || null;
  const url = buildDiscordWebhookRequestUrl(record.webhookUrl, {
    messageId: delivery.messageId,
    threadId: prevThreadId,
  });
  try {
    const resp = await fetchWithTimeout(url, { method: 'DELETE' });
    return resp.ok;
  } catch {
    return false;
  }
}

async function publishEmbedViaDirectWebhook(record, { replacePrevious = true } = {}) {
  const embedObj = buildDiscordWebhookEmbedObject(record.embed);
  const contentText = record.content || '';
  if (!embedObj && !contentText) {
    throw Object.assign(
      new Error('Preencha pelo menos um campo do embed (título, descrição, imagem, etc.) ou o texto da mensagem.'),
      { statusCode: 400 }
    );
  }
  const url = buildDiscordWebhookRequestUrl(record.webhookUrl, {
    threadId: record.threadId || null,
    wait: true,
  });
  const payload = {
    username: record.webhookName || 'Midiri SMP',
  };
  if (record.webhookAvatarUrl) payload.avatar_url = record.webhookAvatarUrl;
  if (contentText) payload.content = contentText;
  if (embedObj) payload.embeds = [embedObj];

  let resp;
  try {
    resp = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    throw Object.assign(
      new Error(
        isAbort
          ? 'Tempo esgotado ao enviar a mensagem via webhook para o Discord.'
          : err?.message || 'Erro de rede ao enviar a mensagem via webhook.'
      ),
      { statusCode: 504 }
    );
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw Object.assign(
      new Error(`Discord recusou o envio do webhook (${resp.status})${errText ? `: ${errText.slice(0, 180)}` : '.'}`),
      { statusCode: 400 }
    );
  }
  let deletedOld = false;
  if (replacePrevious && record.lastDelivery?.messageId) {
    deletedOld = await deleteMessageViaDirectWebhook(record);
  }
  const msgData = await resp.json().catch(() => ({}));
  const sentMsgId = msgData?.id ? String(msgData.id) : null;
  const sentChannelId = msgData?.channel_id ? String(msgData.channel_id) : null;
  const nowIso = new Date().toISOString();
  const nextRecord = {
    ...record,
    lastDelivery:
      sentMsgId && SNOWFLAKE_RE.test(sentMsgId)
        ? {
            channelId: record.channelId || sentChannelId || null,
            threadId: record.threadId || null,
            messageId: sentMsgId,
            sendMode: 'webhook',
            webhookId: msgData?.webhook_id && SNOWFLAKE_RE.test(String(msgData.webhook_id)) ? String(msgData.webhook_id) : null,
            webhookUrlUsed: true,
            sentAt: nowIso,
          }
        : null,
    updatedAt: nowIso,
  };
  return { ok: true, embed: nextRecord, deletedOld };
}

function cleanHexColor(raw, fallback = '#9333ea') {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (HEX_COLOR_RE.test(trimmed)) {
      const hex = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
      return `#${hex.toLowerCase()}`;
    }
  }
  return fallback;
}

export function sanitizeEmbedRecord(raw, existingRecord = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw Object.assign(new Error('Dados do embed inválidos.'), { statusCode: 400 });
  }

  const nowIso = new Date().toISOString();
  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = EMBED_ID_RE.test(rawId)
    ? rawId
    : `emb_${crypto.randomBytes(5).toString('hex')}`;

  const name = cleanText(raw.name, 80) || 'Embed sem título';
  const rawChannel = raw.channelId === null || raw.channelId === undefined ? '' : String(raw.channelId).trim();
  const channelId = SNOWFLAKE_RE.test(rawChannel) ? rawChannel : null;
  const rawThread =
    raw.threadId !== undefined
      ? raw.threadId
      : raw.thread_id !== undefined
        ? raw.thread_id
        : '';
  const rawThreadText = rawThread === null || rawThread === undefined ? '' : String(rawThread).trim();
  if (rawThreadText && !SNOWFLAKE_RE.test(rawThreadText)) {
    throw Object.assign(
      new Error('ID do tópico (thread_id) inválido. Informe apenas números (15 a 22 dígitos).'),
      { statusCode: 400 }
    );
  }
  const rawWebhookUrlText = cleanText(raw.webhookUrl, 500);
  const threadId = (rawThreadText && SNOWFLAKE_RE.test(rawThreadText) ? rawThreadText : null)
    || extractThreadIdFromWebhookUrl(rawWebhookUrlText);
  const sendMode = String(raw.sendMode || '').trim().toLowerCase() === 'webhook' ? 'webhook' : 'bot';
  const webhookName = cleanText(raw.webhookName, 80) || 'Midiri SMP';
  const webhookAvatarUrl = cleanHttpUrl(raw.webhookAvatarUrl);
  if (rawWebhookUrlText && !DISCORD_WEBHOOK_URL_RE.test(rawWebhookUrlText)) {
    throw Object.assign(
      new Error('URL de Webhook inválida. Use uma URL oficial https://discord.com/api/webhooks/...'),
      { statusCode: 400 }
    );
  }
  const webhookUrl = cleanWebhookUrl(rawWebhookUrlText);
  const content = cleanText(raw.content, 2000, true);

  const rawEmbed = raw.embed && typeof raw.embed === 'object' ? raw.embed : {};
  const fields = [];
  if (Array.isArray(rawEmbed.fields)) {
    for (const item of rawEmbed.fields.slice(0, 25)) {
      if (!item || typeof item !== 'object') continue;
      const fName = cleanText(item.name, 256);
      const fValue = cleanText(item.value, 1024, true);
      if (!fName && !fValue) continue;
      fields.push({
        name: fName || '\u200b',
        value: fValue || '\u200b',
        inline: Boolean(item.inline),
      });
    }
  }

  const embed = {
    title: cleanText(rawEmbed.title, 256),
    url: cleanHttpUrl(rawEmbed.url),
    description: cleanText(rawEmbed.description, 4096, true),
    color: cleanHexColor(rawEmbed.color, '#9333ea'),
    authorName: cleanText(rawEmbed.authorName, 256),
    authorIconUrl: cleanHttpUrl(rawEmbed.authorIconUrl),
    authorUrl: cleanHttpUrl(rawEmbed.authorUrl),
    thumbnailUrl: cleanHttpUrl(rawEmbed.thumbnailUrl),
    imageUrl: cleanHttpUrl(rawEmbed.imageUrl),
    footerText: cleanText(rawEmbed.footerText, 2048),
    footerIconUrl: cleanHttpUrl(rawEmbed.footerIconUrl),
    timestamp: Boolean(rawEmbed.timestamp),
    fields,
  };
  assertEmbedWithinDiscordLimit(embed);

  let lastDelivery = null;
  const srcDelivery =
    raw.lastDelivery && typeof raw.lastDelivery === 'object'
      ? raw.lastDelivery
      : existingRecord?.lastDelivery || null;
  if (srcDelivery && typeof srcDelivery === 'object') {
    const msgId = String(srcDelivery.messageId || '').trim();
    const delCh = String(srcDelivery.channelId || '').trim();
    const delThread = String(srcDelivery.threadId || srcDelivery.thread_id || '').trim();
    const whId = String(srcDelivery.webhookId || '').trim();
    if (SNOWFLAKE_RE.test(msgId)) {
      lastDelivery = {
        channelId: SNOWFLAKE_RE.test(delCh) ? delCh : null,
        threadId: SNOWFLAKE_RE.test(delThread) ? delThread : null,
        messageId: msgId,
        sendMode: srcDelivery.sendMode === 'webhook' ? 'webhook' : 'bot',
        webhookId: SNOWFLAKE_RE.test(whId) ? whId : null,
        webhookUrlUsed: Boolean(srcDelivery.webhookUrlUsed),
        sentAt:
          typeof srcDelivery.sentAt === 'string' && parseTimestampMs(srcDelivery.sentAt) !== null
            ? srcDelivery.sentAt
            : nowIso,
      };
    }
  }

  const createdAt =
    existingRecord?.createdAt ||
    (typeof raw.createdAt === 'string' && parseTimestampMs(raw.createdAt) !== null
      ? raw.createdAt
      : nowIso);
  const updatedAt =
    typeof raw.updatedAt === 'string' && parseTimestampMs(raw.updatedAt) !== null
      ? raw.updatedAt
      : nowIso;
  const updatedBy = cleanText(raw.updatedBy, 80) || 'site';

  return {
    id,
    name,
    channelId,
    threadId,
    sendMode,
    webhookName,
    webhookAvatarUrl,
    webhookUrl,
    content,
    embed,
    lastDelivery,
    createdAt,
    updatedAt,
    updatedBy,
  };
}

const SAO_PAULO_TIMEZONE = 'America/Sao_Paulo';
const SCHEDULED_STATUSES = new Set([
  'pendente',
  'enviando',
  'enviada',
  'ativa',
  'encerrada',
  'erro',
]);
const ISO_TIME_HM_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;
const CUSTOM_DISCORD_EMOJI_RE = /^<a?:[a-zA-Z0-9_]{1,64}:(\d{15,22})>$/;
const KEYCAP_EMOJI_RE = /^[0-9#*]\ufe0f?\u20e3$/;
const ASCII_ONLY_RE = /^[\x00-\x7F]+$/;
const UNICODE_EMOJI_LIKE_RE = /[\u200d\u20e3\ufe0f]|\p{So}|\p{Extended_Pictographic}/u;

export function normalizeReactionEmoji(rawEmoji) {
  const cleaned = typeof rawEmoji === 'string' ? rawEmoji.trim() : '';
  if (!cleaned) {
    throw Object.assign(new Error('Informe um emoji válido para cada par de Reaction Role.'), {
      statusCode: 400,
    });
  }

  if (cleaned.startsWith('<') || cleaned.endsWith('>')) {
    const customMatch = CUSTOM_DISCORD_EMOJI_RE.exec(cleaned);
    if (!customMatch) {
      throw Object.assign(
        new Error(
          `Emoji customizado inválido (${cleaned}). Use o formato <:nome:id> ou <a:nome:id>.`
        ),
        { statusCode: 400 }
      );
    }
    return {
      emoji: cleaned,
      key: `custom:${customMatch[1]}`,
    };
  }

  if (cleaned.length > 16 || /\s/.test(cleaned)) {
    throw Object.assign(
      new Error(`Emoji inválido (${cleaned}). Informe um único emoji Unicode ou <:nome:id>.`),
      { statusCode: 400 }
    );
  }

  const isKeycap = KEYCAP_EMOJI_RE.test(cleaned);
  if (ASCII_ONLY_RE.test(cleaned) && !isKeycap) {
    throw Object.assign(
      new Error(`Texto comum (${cleaned}) não é um emoji válido. Use um emoji ou <:nome:id>.`),
      { statusCode: 400 }
    );
  }

  if (!isKeycap && !UNICODE_EMOJI_LIKE_RE.test(cleaned)) {
    throw Object.assign(
      new Error(`Emoji inválido (${cleaned}). Use um emoji padrão Unicode ou <:nome:id>.`),
      { statusCode: 400 }
    );
  }

  return {
    emoji: cleaned,
    key: `unicode:${cleaned.replace(/\ufe0f/g, '')}`,
  };
}

export function sanitizeReactionRoles(rawList, { required = false } = {}) {
  const list = Array.isArray(rawList) ? rawList : [];
  if (required && list.length === 0) {
    throw Object.assign(
      new Error('Configure pelo menos 1 par de emoji e cargo para o Reaction Role.'),
      { statusCode: 400 }
    );
  }
  if (list.length > 20) {
    throw Object.assign(
      new Error('O máximo permitido é 20 pares de emoji e cargo por mensagem.'),
      { statusCode: 400 }
    );
  }

  const seenKeys = new Set();
  const result = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const { emoji, key } = normalizeReactionEmoji(item.emoji);
    if (seenKeys.has(key)) {
      throw Object.assign(
        new Error(`O emoji ${emoji} está duplicado. Cada emoji só pode ser usado uma vez na mesma mensagem.`),
        { statusCode: 400 }
      );
    }
    const roleId =
      item.roleId === null || item.roleId === undefined ? '' : String(item.roleId).trim();
    if (!SNOWFLAKE_RE.test(roleId)) {
      throw Object.assign(
        new Error(`Selecione um cargo válido para o emoji ${emoji}.`),
        { statusCode: 400 }
      );
    }
    seenKeys.add(key);
    result.push({ emoji, roleId });
  }

  if (required && result.length === 0) {
    throw Object.assign(
      new Error('Configure pelo menos 1 par de emoji e cargo válido para o Reaction Role.'),
      { statusCode: 400 }
    );
  }
  return result;
}

function getTimeZoneOffsetMs(timeZone, utcMs) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = {};
  for (const part of formatter.formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value);
    }
  }
  const asUtcMs = Date.UTC(
    parts.year,
    (parts.month || 1) - 1,
    parts.day || 1,
    parts.hour === 24 ? 0 : parts.hour || 0,
    parts.minute || 0,
    parts.second || 0
  );
  return asUtcMs - utcMs;
}

export function parseBrasiliaDateTimeToUtcIso(dateStr, timeStr) {
  const dStr = typeof dateStr === 'string' ? dateStr.trim() : '';
  const tStr = typeof timeStr === 'string' ? timeStr.trim() : '';
  if (!ISO_DATE_RE.test(dStr)) {
    throw Object.assign(new Error('Data do agendamento inválida. Use o formato AAAA-MM-DD.'), {
      statusCode: 400,
    });
  }
  const timeMatch = ISO_TIME_HM_RE.exec(tStr);
  if (!timeMatch) {
    throw Object.assign(new Error('Horário do agendamento inválido. Use o formato HH:MM.'), {
      statusCode: 400,
    });
  }
  const [year, month, day] = dStr.split('-').map(Number);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = Number(timeMatch[3] || 0);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    throw Object.assign(new Error('Data ou horário do agendamento fora do intervalo válido.'), {
      statusCode: 400,
    });
  }
  const checkUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    checkUtc.getUTCFullYear() !== year ||
    checkUtc.getUTCMonth() !== month - 1 ||
    checkUtc.getUTCDate() !== day
  ) {
    throw Object.assign(new Error('Data do agendamento inexistente no calendário.'), {
      statusCode: 400,
    });
  }

  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const guessMs = targetWallMs - getTimeZoneOffsetMs(SAO_PAULO_TIMEZONE, targetWallMs);
  const exactUtcMs = targetWallMs - getTimeZoneOffsetMs(SAO_PAULO_TIMEZONE, guessMs);
  return new Date(exactUtcMs).toISOString();
}

export function hasEmbedContent(embedObj) {
  if (!embedObj || typeof embedObj !== 'object') return false;
  const hasFields =
    Array.isArray(embedObj.fields) &&
    embedObj.fields.some((f) => Boolean(cleanText(f?.name, 256) || cleanText(f?.value, 1024)));
  return Boolean(
    cleanText(embedObj.title, 256) ||
      cleanText(embedObj.description, 4096, true) ||
      cleanText(embedObj.authorName, 256) ||
      cleanHttpUrl(embedObj.thumbnailUrl) ||
      cleanHttpUrl(embedObj.imageUrl) ||
      cleanText(embedObj.footerText, 2048) ||
      hasFields
  );
}

export function sanitizeScheduledMessageRecord(raw, existingRecord = null, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw Object.assign(new Error('Dados da mensagem programada inválidos.'), { statusCode: 400 });
  }

  const nowMs = Number.isFinite(options?.nowMs) ? options.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = EMBED_ID_RE.test(rawId)
    ? rawId
    : `sch_${crypto.randomBytes(5).toString('hex')}`;

  if (options?.fromAdmin && existingRecord && existingRecord.status && existingRecord.status !== 'pendente') {
    throw Object.assign(
      new Error('Apenas mensagens com status pendente podem ser editadas.'),
      { statusCode: 400 }
    );
  }

  const name = cleanText(raw.name, 80);
  const rawKind = String(raw.kind || '').trim().toLowerCase();
  const isReactionRole = Boolean(raw.isReactionRole) || rawKind === 'reaction_role';
  const kind = isReactionRole ? 'reaction_role' : 'message';

  const rawSendMode = String(raw.sendMode || '').trim().toLowerCase();
  if (isReactionRole && options?.fromAdmin && rawSendMode === 'webhook') {
    throw Object.assign(
      new Error('Agendamentos de Reaction Role só podem ser enviados pelo MidiriBOT.'),
      { statusCode: 400 }
    );
  }
  const sendMode = isReactionRole ? 'bot' : rawSendMode === 'webhook' ? 'webhook' : 'bot';

  const rawChannel =
    raw.channelId === null || raw.channelId === undefined ? '' : String(raw.channelId).trim();
  const channelId = SNOWFLAKE_RE.test(rawChannel) ? rawChannel : null;

  const rawThread =
    raw.threadId !== undefined
      ? raw.threadId
      : raw.thread_id !== undefined
        ? raw.thread_id
        : '';
  const rawThreadText = rawThread === null || rawThread === undefined ? '' : String(rawThread).trim();
  if (rawThreadText && !SNOWFLAKE_RE.test(rawThreadText)) {
    throw Object.assign(
      new Error('ID do tópico (thread_id) inválido. Informe apenas números (15 a 22 dígitos).'),
      { statusCode: 400 }
    );
  }

  const rawWebhookUrlText = isReactionRole ? '' : cleanText(raw.webhookUrl, 500);
  if (rawWebhookUrlText && !DISCORD_WEBHOOK_URL_RE.test(rawWebhookUrlText)) {
    throw Object.assign(
      new Error('URL de Webhook inválida. Use uma URL oficial https://discord.com/api/webhooks/...'),
      { statusCode: 400 }
    );
  }
  const webhookUrl = isReactionRole ? '' : cleanWebhookUrl(rawWebhookUrlText);
  const threadId =
    (rawThreadText && SNOWFLAKE_RE.test(rawThreadText) ? rawThreadText : null) ||
    (isReactionRole ? null : extractThreadIdFromWebhookUrl(rawWebhookUrlText));

  const rawWhId = typeof raw.webhookId === 'string' ? raw.webhookId.trim() : '';
  const webhookId = !isReactionRole && EMBED_ID_RE.test(rawWhId) ? rawWhId : null;
  const webhookName = isReactionRole ? 'Midiri SMP' : cleanText(raw.webhookName, 80) || 'Midiri SMP';
  const webhookAvatarUrl = isReactionRole ? '' : cleanHttpUrl(raw.webhookAvatarUrl);
  const content = cleanText(raw.content, 2000, true);

  const rawEmbed = raw.embed && typeof raw.embed === 'object' ? raw.embed : {};
  const fields = [];
  if (Array.isArray(rawEmbed.fields)) {
    for (const item of rawEmbed.fields.slice(0, 25)) {
      if (!item || typeof item !== 'object') continue;
      const fName = cleanText(item.name, 256);
      const fValue = cleanText(item.value, 1024, true);
      if (!fName && !fValue) continue;
      fields.push({
        name: fName || '\u200b',
        value: fValue || '\u200b',
        inline: Boolean(item.inline),
      });
    }
  }

  const embed = {
    title: cleanText(rawEmbed.title, 256),
    url: cleanHttpUrl(rawEmbed.url),
    description: cleanText(rawEmbed.description, 4096, true),
    color: cleanHexColor(rawEmbed.color, '#9333ea'),
    authorName: cleanText(rawEmbed.authorName, 256),
    authorIconUrl: cleanHttpUrl(rawEmbed.authorIconUrl),
    authorUrl: cleanHttpUrl(rawEmbed.authorUrl),
    thumbnailUrl: cleanHttpUrl(rawEmbed.thumbnailUrl),
    imageUrl: cleanHttpUrl(rawEmbed.imageUrl),
    footerText: cleanText(rawEmbed.footerText, 2048),
    footerIconUrl: cleanHttpUrl(rawEmbed.footerIconUrl),
    timestamp: Boolean(rawEmbed.timestamp),
    fields,
  };
  assertEmbedWithinDiscordLimit(embed);

  if (!content && !hasEmbedContent(embed)) {
    throw Object.assign(
      new Error('Preencha o texto da mensagem ou ao menos um campo da embed antes de agendar.'),
      { statusCode: 400 }
    );
  }

  if (sendMode === 'bot') {
    if (!channelId && !threadId) {
      throw Object.assign(
        new Error('Selecione o canal ou informe o ID do tópico de destino para envio pelo bot.'),
        { statusCode: 400 }
      );
    }
  } else if (!webhookUrl && !channelId && !threadId) {
    throw Object.assign(
      new Error('Selecione um webhook salvo, informe uma URL de webhook ou escolha um canal/tópico.'),
      { statusCode: 400 }
    );
  }

  let scheduledForIso = null;
  if (
    typeof raw.scheduledDate === 'string' &&
    raw.scheduledDate.trim() &&
    typeof raw.scheduledTime === 'string' &&
    raw.scheduledTime.trim()
  ) {
    scheduledForIso = parseBrasiliaDateTimeToUtcIso(raw.scheduledDate, raw.scheduledTime);
  } else if (typeof raw.scheduledFor === 'string' && parseTimestampMs(raw.scheduledFor) !== null) {
    scheduledForIso = new Date(parseTimestampMs(raw.scheduledFor)).toISOString();
  }

  if (!scheduledForIso) {
    throw Object.assign(
      new Error('Informe uma data e horário válidos para o agendamento (Horário de Brasília).'),
      { statusCode: 400 }
    );
  }

  const scheduledForMs = parseTimestampMs(scheduledForIso);
  const rawStatus = typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : 'pendente';
  const status = SCHEDULED_STATUSES.has(rawStatus) ? rawStatus : 'pendente';

  if (options?.requireFuture && status === 'pendente' && (scheduledForMs === null || scheduledForMs <= nowMs)) {
    throw Object.assign(
      new Error('A data e o horário agendados não podem estar no passado (Horário de Brasília).'),
      { statusCode: 400 }
    );
  }

  let expiresAt = null;
  let reactionRoles = [];
  if (isReactionRole) {
    if (
      typeof raw.expiresDate === 'string' &&
      raw.expiresDate.trim() &&
      typeof raw.expiresTime === 'string' &&
      raw.expiresTime.trim()
    ) {
      expiresAt = parseBrasiliaDateTimeToUtcIso(raw.expiresDate, raw.expiresTime);
    } else if (typeof raw.expiresAt === 'string' && parseTimestampMs(raw.expiresAt) !== null) {
      expiresAt = new Date(parseTimestampMs(raw.expiresAt)).toISOString();
    }
    const expiresAtMs = expiresAt ? parseTimestampMs(expiresAt) : null;
    if (!expiresAt || expiresAtMs === null) {
      throw Object.assign(
        new Error('Informe a data e horário de término para o Reaction Role (Horário de Brasília).'),
        { statusCode: 400 }
      );
    }
    if (options?.requireFuture && status === 'pendente' && expiresAtMs <= nowMs) {
      throw Object.assign(
        new Error('A data e o horário de término não podem estar no passado (Horário de Brasília).'),
        { statusCode: 400 }
      );
    }
    if (expiresAtMs <= scheduledForMs) {
      throw Object.assign(
        new Error('A data e o horário de término devem ser posteriores ao horário de início.'),
        { statusCode: 400 }
      );
    }
    reactionRoles = sanitizeReactionRoles(raw.reactionRoles, { required: true });
  }

  const errorMessage = status === 'erro' ? cleanText(raw.errorMessage, 500) : '';
  const reactionWarnings = cleanText(raw.reactionWarnings, 500);
  const dispatchStartedAt =
    status === 'enviando' && typeof raw.dispatchStartedAt === 'string' && parseTimestampMs(raw.dispatchStartedAt) !== null
      ? raw.dispatchStartedAt
      : null;
  const hasPublishedState = status === 'enviada' || status === 'ativa' || status === 'encerrada';
  const sentAt =
    hasPublishedState && typeof raw.sentAt === 'string' && parseTimestampMs(raw.sentAt) !== null
      ? raw.sentAt
      : null;
  const sentMsgIdRaw = raw.sentMessageId ? String(raw.sentMessageId).trim() : '';
  const sentChIdRaw = raw.sentChannelId ? String(raw.sentChannelId).trim() : '';
  const sentMessageId = hasPublishedState && SNOWFLAKE_RE.test(sentMsgIdRaw) ? sentMsgIdRaw : null;
  const sentChannelId = hasPublishedState && SNOWFLAKE_RE.test(sentChIdRaw) ? sentChIdRaw : null;

  const pubMsgRaw = raw.publishedMessageId ? String(raw.publishedMessageId).trim() : '';
  const pubChRaw = raw.publishedChannelId ? String(raw.publishedChannelId).trim() : '';
  const pubThRaw = raw.publishedThreadId ? String(raw.publishedThreadId).trim() : '';
  const publishedMessageId = hasPublishedState
    ? (SNOWFLAKE_RE.test(pubMsgRaw) ? pubMsgRaw : sentMessageId)
    : null;
  const publishedChannelId = hasPublishedState
    ? (SNOWFLAKE_RE.test(pubChRaw) ? pubChRaw : sentChannelId || channelId)
    : null;
  const publishedThreadId = hasPublishedState
    ? (SNOWFLAKE_RE.test(pubThRaw) ? pubThRaw : threadId)
    : null;

  const closedAt =
    status === 'encerrada' && typeof raw.closedAt === 'string' && parseTimestampMs(raw.closedAt) !== null
      ? raw.closedAt
      : null;

  const createdAt =
    existingRecord?.createdAt ||
    (typeof raw.createdAt === 'string' && parseTimestampMs(raw.createdAt) !== null
      ? raw.createdAt
      : nowIso);
  const updatedAt =
    typeof raw.updatedAt === 'string' && parseTimestampMs(raw.updatedAt) !== null
      ? raw.updatedAt
      : nowIso;
  const updatedBy = cleanText(raw.updatedBy, 80) || 'site';

  return {
    id,
    name,
    kind,
    isReactionRole,
    sendMode,
    channelId,
    threadId,
    webhookId,
    webhookName,
    webhookAvatarUrl,
    webhookUrl,
    content,
    embed,
    scheduledFor: scheduledForIso,
    expiresAt,
    reactionRoles,
    timezone: SAO_PAULO_TIMEZONE,
    status,
    errorMessage,
    reactionWarnings,
    dispatchStartedAt,
    sentAt,
    sentMessageId,
    sentChannelId,
    publishedMessageId,
    publishedChannelId,
    publishedThreadId,
    closedAt,
    createdAt,
    updatedAt,
    updatedBy,
  };
}

export function sanitizeWebhookRecord(raw, existingRecord = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw Object.assign(new Error('Dados do webhook inválidos.'), { statusCode: 400 });
  }
  const nowIso = new Date().toISOString();
  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = EMBED_ID_RE.test(rawId)
    ? rawId
    : `wh_${crypto.randomBytes(5).toString('hex')}`;

  const name = cleanText(raw.name, 80);
  if (!name) {
    throw Object.assign(new Error('Informe um nome para o webhook.'), { statusCode: 400 });
  }
  const avatarUrl = cleanHttpUrl(raw.avatarUrl);
  const rawChannel = raw.channelId === null || raw.channelId === undefined ? '' : String(raw.channelId).trim();
  const channelId = SNOWFLAKE_RE.test(rawChannel) ? rawChannel : null;
  const rawThread =
    raw.threadId !== undefined
      ? raw.threadId
      : raw.thread_id !== undefined
        ? raw.thread_id
        : '';
  const rawThreadText = rawThread === null || rawThread === undefined ? '' : String(rawThread).trim();
  if (rawThreadText && !SNOWFLAKE_RE.test(rawThreadText)) {
    throw Object.assign(
      new Error('ID do tópico (thread_id) inválido. Informe apenas números (15 a 22 dígitos).'),
      { statusCode: 400 }
    );
  }
  const rawWebhookUrlText = cleanText(raw.webhookUrl, 500);
  if (rawWebhookUrlText && !DISCORD_WEBHOOK_URL_RE.test(rawWebhookUrlText)) {
    throw Object.assign(
      new Error('URL de Webhook inválida. Use uma URL oficial https://discord.com/api/webhooks/...'),
      { statusCode: 400 }
    );
  }
  const threadId = (rawThreadText && SNOWFLAKE_RE.test(rawThreadText) ? rawThreadText : null)
    || extractThreadIdFromWebhookUrl(rawWebhookUrlText);
  const webhookUrl = cleanWebhookUrl(rawWebhookUrlText);

  const createdAt =
    existingRecord?.createdAt ||
    (typeof raw.createdAt === 'string' && parseTimestampMs(raw.createdAt) !== null
      ? raw.createdAt
      : nowIso);
  const updatedAt =
    typeof raw.updatedAt === 'string' && parseTimestampMs(raw.updatedAt) !== null
      ? raw.updatedAt
      : nowIso;
  const updatedBy = cleanText(raw.updatedBy, 80) || 'site';

  return {
    id,
    name,
    avatarUrl,
    channelId,
    threadId,
    webhookUrl,
    createdAt,
    updatedAt,
    updatedBy,
  };
}

function sanitizePunishments(raw) {
  const empty = {
    updatedAt: null,
    active: [],
    history: [],
    partialBanList: false,
  };
  if (!raw || typeof raw !== 'object') return empty;

  const active = [];
  if (Array.isArray(raw.active)) {
    for (const item of raw.active.slice(0, 200)) {
      if (!item || typeof item !== 'object') continue;
      const userId = String(item.userId || '').trim();
      if (!SNOWFLAKE_RE.test(userId)) continue;
      const kind = item.kind === 'mute' ? 'mute' : 'ban';
      const name = String(item.name || item.username || `Usuário ${userId}`).trim().slice(0, 80);
      const username =
        typeof item.username === 'string' && item.username.trim()
          ? item.username.trim().slice(0, 64)
          : null;
      const permanent = Boolean(item.permanent);
      const expiresAt =
        !permanent && typeof item.expiresAt === 'string' && parseTimestampMs(item.expiresAt) !== null
          ? item.expiresAt
          : null;
      const remainingSeconds =
        !permanent && Number.isFinite(Number(item.remainingSeconds)) && Number(item.remainingSeconds) >= 0
          ? Math.floor(Number(item.remainingSeconds))
          : null;
      const reason =
        typeof item.reason === 'string' && item.reason.trim()
          ? item.reason.trim().slice(0, 300)
          : null;
      const moderatorName =
        typeof item.moderatorName === 'string' && item.moderatorName.trim()
          ? item.moderatorName.trim().slice(0, 80)
          : null;
      const appliedAt =
        typeof item.appliedAt === 'string' && parseTimestampMs(item.appliedAt) !== null
          ? item.appliedAt
          : null;

      active.push({
        userId,
        name,
        username,
        avatar: sanitizeAvatarUrl(item.avatar),
        kind,
        permanent,
        expiresAt,
        remainingSeconds,
        reason,
        moderatorName,
        appliedAt,
      });
    }
  }

  const history = [];
  if (Array.isArray(raw.history)) {
    for (const item of raw.history.slice(0, 150)) {
      if (!item || typeof item !== 'object') continue;
      const userId = String(item.userId || '').trim();
      if (!SNOWFLAKE_RE.test(userId)) continue;
      const name = String(item.name || item.username || `Usuário ${userId}`).trim().slice(0, 80);
      const username =
        typeof item.username === 'string' && item.username.trim()
          ? item.username.trim().slice(0, 64)
          : null;
      const activeKind = item.activeKind === 'ban' || item.activeKind === 'mute' ? item.activeKind : null;
      const lastAction = ['ban', 'mute', 'kick'].includes(item.lastAction) ? item.lastAction : null;
      const lastPunishmentAt =
        typeof item.lastPunishmentAt === 'string' && parseTimestampMs(item.lastPunishmentAt) !== null
          ? item.lastPunishmentAt
          : null;
      const lastReason =
        typeof item.lastReason === 'string' && item.lastReason.trim()
          ? item.lastReason.trim().slice(0, 300)
          : null;
      const lastModeratorName =
        typeof item.lastModeratorName === 'string' && item.lastModeratorName.trim()
          ? item.lastModeratorName.trim().slice(0, 80)
          : null;

      history.push({
        userId,
        name,
        username,
        avatar: sanitizeAvatarUrl(item.avatar),
        inGuild: Boolean(item.inGuild),
        activeKind,
        muteCount: Math.max(0, Math.floor(Number(item.muteCount) || 0)),
        banCount: Math.max(0, Math.floor(Number(item.banCount) || 0)),
        kickCount: Math.max(0, Math.floor(Number(item.kickCount) || 0)),
        totalCount: Math.max(0, Math.floor(Number(item.totalCount) || 0)),
        lastPunishmentAt,
        lastAction,
        lastReason,
        lastModeratorName,
      });
    }
  }

  const updatedAt =
    typeof raw.updatedAt === 'string' && parseTimestampMs(raw.updatedAt) !== null
      ? raw.updatedAt
      : new Date().toISOString();

  return {
    updatedAt,
    active,
    history,
    partialBanList: Boolean(raw.partialBanList),
  };
}

function normalizeQuizDifficulty(raw) {
  const norm = String(raw || 'media')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (norm === 'facil' || norm === 'easy') return 'facil';
  if (norm === 'dificil' || norm === 'hard') return 'dificil';
  return 'media';
}

function sanitizeQuizQuestionInput(raw) {
  if (!raw || typeof raw !== 'object') {
    throw Object.assign(new Error('Dados da pergunta inválidos.'), { statusCode: 400 });
  }
  const id = typeof raw.id === 'string'
    ? raw.id.trim().replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
    : '';
  const question = typeof raw.question === 'string' ? raw.question.trim().slice(0, 600) : '';
  if (!question) {
    throw Object.assign(new Error('O enunciado da pergunta é obrigatório.'), { statusCode: 400 });
  }

  let rawAnswers = raw.answers;
  if (typeof rawAnswers === 'string') {
    rawAnswers = rawAnswers.split(/\r?\n/);
  }
  if (!Array.isArray(rawAnswers)) {
    throw Object.assign(new Error('Informe pelo menos uma resposta aceita.'), { statusCode: 400 });
  }
  const answers = [];
  const seen = new Set();
  for (const ans of rawAnswers.slice(0, 30)) {
    const cleaned = String(ans || '').trim().slice(0, 160);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    answers.push(cleaned);
  }
  if (answers.length === 0) {
    throw Object.assign(new Error('Informe pelo menos uma resposta aceita não vazia.'), {
      statusCode: 400,
    });
  }

  let book = null;
  if (raw.book !== null && raw.book !== undefined && String(raw.book).trim() !== '') {
    const n = Number(String(raw.book).trim());
    if (!Number.isInteger(n) || n < 1 || n > 99) {
      throw Object.assign(new Error('O campo Livro deve ser um número inteiro entre 1 e 99.'), {
        statusCode: 400,
      });
    }
    book = n;
  }

  return {
    id: id || undefined,
    question,
    answers,
    difficulty: normalizeQuizDifficulty(raw.difficulty),
    category: typeof raw.category === 'string' ? raw.category.trim().slice(0, 80) : '',
    chapter: typeof raw.chapter === 'string' ? raw.chapter.trim().slice(0, 120) : '',
    book,
    caseSensitive: Boolean(raw.caseSensitive),
    answerType: typeof raw.answerType === 'string' ? raw.answerType.trim().slice(0, 60) : '',
  };
}

function sanitizeQuizQuestions(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seenIds = new Set();
  for (const item of rawList.slice(0, 2000)) {
    if (!item || typeof item !== 'object') continue;
    try {
      const clean = sanitizeQuizQuestionInput(item);
      const qId = clean.id || `q_${out.length + 1}`;
      if (seenIds.has(qId)) continue;
      seenIds.add(qId);
      out.push({ ...clean, id: qId });
    } catch {
      // Ignora pergunta malformada
    }
  }
  return out;
}

const DEFAULT_OPTION_OPEN_CONTENT = '{usuario} {equipe}';
const DEFAULT_OPTION_OPEN_TITLE = 'Ticket #{numero} — {opcao}';
const DEFAULT_OPTION_OPEN_DESCRIPTION =
  'Esse é um ticket de **{opcao}**, aguarde a {equipe} para te auxiliar.';
const DEFAULT_OPTION_OPEN_FOOTER = 'Aberto por {usuario}';

const DEFAULT_TICKET_MESSAGES = {
  createdReply: '✅ Ticket **#{numero}** criado! Acesse aqui: {canal}',
  closeConfirmPrompt:
    'Tem certeza que deseja fechar o ticket **#{numero}**? O canal será renomeado para fechado e usuários normais não poderão mais enviar mensagens.',
  closedMessage:
    '🔒 Ticket fechado por {usuario}. Usuários normais não conseguem mais enviar mensagens neste canal.',
  reopenedMessage:
    '🔓 Ticket reaberto por {usuario}! Usuários normais podem voltar a enviar mensagens neste canal.',
  deletingMessage: 'O ticket será apagado em alguns segundos.',
  maxOpenError: 'Você já possui {limite} ticket(s) aberto(s). Feche um antes de abrir outro.',
  optionDisabled: 'A opção **{opcao}** está temporariamente pausada pela administração.',
  moduleDisabled: 'O módulo de Tickets está temporariamente desativado pela administração.',
  noPermissionClose: 'Você não tem permissão para fechar este ticket.',
  noPermissionManage:
    'Apenas membros da equipe ou administradores podem reabrir ou excluir este ticket.',
  noPermissionOpen: 'Você não possui o cargo necessário para abrir um ticket de **{opcao}**.',
};

const TICKET_MESSAGE_LIMITS = {
  createdReply: [500, false],
  closeConfirmPrompt: [600, true],
  closedMessage: [1000, true],
  reopenedMessage: [600, true],
  deletingMessage: [500, false],
  maxOpenError: [400, false],
  optionDisabled: [400, false],
  moduleDisabled: [400, false],
  noPermissionClose: [400, false],
  noPermissionManage: [400, false],
  noPermissionOpen: [400, false],
};

const DEFAULT_TICKET_PANEL = {
  channelId: null,
  messageId: null,
  content: '',
  title: 'Central de Atendimento — Midiri SMP',
  description:
    'Precisa de ajuda, quer fazer uma denúncia ou tirar alguma dúvida?\nSelecione abaixo a opção correspondente para abrir um ticket privado com a equipe.',
  color: '#9333ea',
  imageUrl: '',
  footerText: 'Midiri SMP • Sistema de Tickets',
  selectPlaceholder: 'Selecione o motivo do seu ticket...',
  interactionMode: 'select',
  defaultCategoryId: null,
  staffRoleIds: [],
  maxOpenPerUser: 3,
  options: [
    {
      id: 'suporte',
      label: 'Suporte Geral',
      description: 'Dúvidas gerais, problemas técnicos ou ajuda no servidor.',
      emoji: '🎫',
      categoryId: null,
      openContent: DEFAULT_OPTION_OPEN_CONTENT,
      openTitle: DEFAULT_OPTION_OPEN_TITLE,
      openDescription: DEFAULT_OPTION_OPEN_DESCRIPTION,
      openFooter: DEFAULT_OPTION_OPEN_FOOTER,
      openColor: '#9333ea',
      staffRoleIds: [],
      allowedOpenRoleIds: [],
      enabled: true,
    },
  ],
  messages: { ...DEFAULT_TICKET_MESSAGES },
  updatedAt: null,
  updatedBy: 'default',
};

function sanitizeCategories(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seen = new Set();
  for (const item of rawList.slice(0, 150)) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 64) : '';
    if (!SNOWFLAKE_RE.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}

function sanitizeRoles(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seen = new Set();
  for (const item of rawList.slice(0, 150)) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 64) : '';
    if (!SNOWFLAKE_RE.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    const color =
      typeof item.color === 'string' && HEX_COLOR_RE.test(item.color.trim())
        ? item.color.trim().startsWith('#')
          ? item.color.trim().toLowerCase()
          : `#${item.color.trim().toLowerCase()}`
        : null;
    out.push({ id, name, color });
  }
  return out;
}

function sanitizeSnowflakeArray(raw, maxItems = 15) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const val of raw.slice(0, maxItems)) {
    const s = String(val || '').trim();
    if (!SNOWFLAKE_RE.test(s) || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function sanitizeTicketMessages(raw, existing = null) {
  const base = existing && typeof existing === 'object' ? existing : {};
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const [key, defaultVal] of Object.entries(DEFAULT_TICKET_MESSAGES)) {
    const [maxLen, preserveNewlines] = TICKET_MESSAGE_LIMITS[key] || [1000, false];
    const hasSrc = key in src;
    const hasBase = key in base;
    const rawVal = hasSrc ? src[key] : hasBase ? base[key] : defaultVal;
    const cleaned =
      typeof rawVal === 'string'
        ? (preserveNewlines
            ? rawVal.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
            : rawVal.replace(/\s+/g, ' ').trim()
          ).slice(0, maxLen)
        : '';
    out[key] = cleaned || defaultVal;
  }
  return out;
}

export function sanitizeTicketPanel(raw, existing = null) {
  const base = existing && typeof existing === 'object' ? existing : DEFAULT_TICKET_PANEL;
  const src = raw && typeof raw === 'object' ? raw : {};

  const pickStr = (key, fallback, maxLen, preserveNewlines = false) => {
    const val = key in src ? src[key] : base[key];
    if (typeof val !== 'string') return fallback;
    const norm = val.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const clean = preserveNewlines ? norm.trim() : norm.replace(/\s+/g, ' ').trim();
    return clean.slice(0, maxLen);
  };

  const pickOptionalStr = (key, fallback, maxLen, preserveNewlines = false) => {
    const hasSrc = key in src;
    const hasBase = key in base;
    if (!hasSrc && !hasBase) return fallback;
    const val = hasSrc ? src[key] : base[key];
    if (typeof val !== 'string') return '';
    const norm = val.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const clean = preserveNewlines ? norm.trim() : norm.replace(/\s+/g, ' ').trim();
    return clean.slice(0, maxLen);
  };

  const pickSnowflake = (key) => {
    const val = key in src ? src[key] : base[key];
    if (!val) return null;
    const s = String(val).trim();
    return SNOWFLAKE_RE.test(s) ? s : null;
  };

  const rawColor = 'color' in src ? src.color : base.color;
  const color =
    typeof rawColor === 'string' && HEX_COLOR_RE.test(rawColor.trim())
      ? rawColor.trim().startsWith('#')
        ? rawColor.trim().toLowerCase()
        : `#${rawColor.trim().toLowerCase()}`
      : '#9333ea';

  const rawImg = 'imageUrl' in src ? src.imageUrl : base.imageUrl;
  const imageUrl =
    typeof rawImg === 'string' && HTTP_URL_RE.test(rawImg.trim()) ? rawImg.trim().slice(0, 500) : '';

  const rawMode = String('interactionMode' in src ? src.interactionMode : base.interactionMode || 'select')
    .trim()
    .toLowerCase();
  const interactionMode = rawMode === 'buttons' ? 'buttons' : 'select';

  const rawMax = Number('maxOpenPerUser' in src ? src.maxOpenPerUser : base.maxOpenPerUser ?? 3);
  const maxOpenPerUser = Number.isFinite(rawMax) ? Math.max(1, Math.min(10, Math.floor(rawMax))) : 3;

  const rawOptions = Array.isArray(src.options)
    ? src.options
    : Array.isArray(base.options)
      ? base.options
      : DEFAULT_TICKET_PANEL.options;
  const legacyMsgsForOpt =
    src.messages && typeof src.messages === 'object'
      ? src.messages
      : base.messages && typeof base.messages === 'object'
        ? base.messages
        : {};

  const options = [];
  const seenIds = new Set();
  for (let idx = 0; idx < Math.min(25, rawOptions.length); idx += 1) {
    const item = rawOptions[idx];
    if (!item || typeof item !== 'object') continue;
    const label = typeof item.label === 'string' ? item.label.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    if (!label) continue;
    let id = typeof item.id === 'string' ? item.id.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48) : '';
    if (id.length < 2) {
      id = `opt_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`;
    }
    if (seenIds.has(id)) {
      id = `${id.slice(0, 40)}_${idx + 1}`;
    }
    seenIds.add(id);
    const catId = item.categoryId && SNOWFLAKE_RE.test(String(item.categoryId).trim())
      ? String(item.categoryId).trim()
      : null;

    const hasNewSchema = ['openContent', 'openTitle', 'openDescription', 'openFooter'].some(
      (k) => k in item
    );
    let openContent;
    let openTitle;
    let openDescription;
    let openFooter;

    if (hasNewSchema) {
      openContent =
        typeof item.openContent === 'string'
          ? item.openContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 2000)
          : '';
      openTitle =
        typeof item.openTitle === 'string'
          ? item.openTitle.replace(/\s+/g, ' ').trim().slice(0, 256)
          : '';
      openDescription =
        typeof item.openDescription === 'string'
          ? item.openDescription.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 4096)
          : '';
      openFooter =
        typeof item.openFooter === 'string'
          ? item.openFooter.replace(/\s+/g, ' ').trim().slice(0, 200)
          : '';
    } else {
      const legacyWelcome =
        typeof item.welcomeMessage === 'string'
          ? item.welcomeMessage.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 1500)
          : '';
      const legacyMain =
        'openedMessage' in legacyMsgsForOpt && typeof legacyMsgsForOpt.openedMessage === 'string'
          ? legacyMsgsForOpt.openedMessage.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 2000)
          : DEFAULT_OPTION_OPEN_DESCRIPTION;
      openDescription =
        legacyMain && legacyWelcome
          ? `${legacyMain}\n\n${legacyWelcome}`.slice(0, 4096)
          : legacyMain || legacyWelcome;
      openContent =
        'openedContent' in legacyMsgsForOpt && typeof legacyMsgsForOpt.openedContent === 'string'
          ? legacyMsgsForOpt.openedContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 2000)
          : DEFAULT_OPTION_OPEN_CONTENT;
      openTitle =
        'openedTitle' in legacyMsgsForOpt && typeof legacyMsgsForOpt.openedTitle === 'string'
          ? legacyMsgsForOpt.openedTitle.replace(/\s+/g, ' ').trim().slice(0, 256)
          : DEFAULT_OPTION_OPEN_TITLE;
      openFooter =
        'openedFooter' in legacyMsgsForOpt && typeof legacyMsgsForOpt.openedFooter === 'string'
          ? legacyMsgsForOpt.openedFooter.replace(/\s+/g, ' ').trim().slice(0, 200)
          : DEFAULT_OPTION_OPEN_FOOTER;
    }

    const openColor = cleanHexColor(item.openColor, color);

    options.push({
      id,
      label,
      description:
        typeof item.description === 'string' ? item.description.replace(/\s+/g, ' ').trim().slice(0, 100) : '',
      emoji: typeof item.emoji === 'string' ? item.emoji.trim().slice(0, 64) : '',
      categoryId: catId,
      openContent,
      openTitle,
      openDescription,
      openFooter,
      openColor,
      staffRoleIds: sanitizeSnowflakeArray(item.staffRoleIds, 30),
      allowedOpenRoleIds: sanitizeSnowflakeArray(item.allowedOpenRoleIds, 30),
      enabled: item.enabled !== false,
    });
  }

  const rawUpdated = 'updatedAt' in src ? src.updatedAt : base.updatedAt;
  const updatedAt = parseTimestampMs(rawUpdated) !== null ? rawUpdated : null;

  return {
    channelId: pickSnowflake('channelId'),
    messageId: pickSnowflake('messageId'),
    content: pickOptionalStr('content', '', 2000, true),
    title: pickOptionalStr('title', DEFAULT_TICKET_PANEL.title, 256),
    description: pickOptionalStr('description', DEFAULT_TICKET_PANEL.description, 3500, true),
    color,
    imageUrl,
    footerText: pickOptionalStr('footerText', DEFAULT_TICKET_PANEL.footerText, 200),
    selectPlaceholder:
      pickStr('selectPlaceholder', DEFAULT_TICKET_PANEL.selectPlaceholder, 150) ||
      DEFAULT_TICKET_PANEL.selectPlaceholder,
    interactionMode,
    defaultCategoryId: pickSnowflake('defaultCategoryId'),
    staffRoleIds: [],
    maxOpenPerUser,
    options: options.length > 0 ? options : DEFAULT_TICKET_PANEL.options,
    messages: sanitizeTicketMessages('messages' in src ? src.messages : null, base.messages),
    updatedAt,
    updatedBy: pickStr('updatedBy', 'default', 80) || 'default',
  };
}

function sanitizeTicketItem(item) {
  if (!item || typeof item !== 'object') return null;
  const id = typeof item.id === 'string' ? item.id.trim().slice(0, 64) : '';
  const number = Math.max(1, Math.floor(Number(item.number) || 0));
  if (!id || !number) return null;

  const createdAt = parseTimestampMs(item.createdAt) !== null ? item.createdAt : null;
  const lastActivityAt = parseTimestampMs(item.lastActivityAt) !== null ? item.lastActivityAt : createdAt;
  const closedAt = parseTimestampMs(item.closedAt) !== null ? item.closedAt : null;
  const inactiveSeconds = Number.isFinite(Number(item.inactiveSeconds))
    ? Math.max(0, Math.floor(Number(item.inactiveSeconds)))
    : lastActivityAt
      ? Math.max(0, Math.floor((Date.now() - parseTimestampMs(lastActivityAt)) / 1000))
      : 0;

  return {
    id,
    number,
    channelId: item.channelId && SNOWFLAKE_RE.test(String(item.channelId)) ? String(item.channelId) : null,
    channelName: typeof item.channelName === 'string' ? item.channelName.trim().slice(0, 100) : `ticket-${number}`,
    optionId: typeof item.optionId === 'string' ? item.optionId.trim().slice(0, 48) : '',
    optionLabel: typeof item.optionLabel === 'string' ? item.optionLabel.trim().slice(0, 80) : 'Ticket',
    categoryId: item.categoryId && SNOWFLAKE_RE.test(String(item.categoryId)) ? String(item.categoryId) : null,
    categoryName: typeof item.categoryName === 'string' && item.categoryName.trim() ? item.categoryName.trim().slice(0, 64) : null,
    creatorId: item.creatorId && SNOWFLAKE_RE.test(String(item.creatorId)) ? String(item.creatorId) : null,
    creatorName: typeof item.creatorName === 'string' && item.creatorName.trim() ? item.creatorName.trim().slice(0, 80) : 'Jogador',
    creatorUsername: typeof item.creatorUsername === 'string' ? item.creatorUsername.trim().slice(0, 60) : '',
    creatorAvatar: sanitizeAvatarUrl(item.creatorAvatar),
    claimedById: item.claimedById && SNOWFLAKE_RE.test(String(item.claimedById)) ? String(item.claimedById) : null,
    claimedByName: typeof item.claimedByName === 'string' && item.claimedByName.trim() ? item.claimedByName.trim().slice(0, 80) : null,
    status: item.status === 'deleted' ? 'deleted' : item.status === 'closed' ? 'closed' : 'open',
    createdAt,
    lastActivityAt,
    lastMessageBy: typeof item.lastMessageBy === 'string' ? item.lastMessageBy.trim().slice(0, 80) : '',
    lastMessagePreview: typeof item.lastMessagePreview === 'string' ? item.lastMessagePreview.trim().slice(0, 140) : '',
    messageCount: Math.max(0, Math.floor(Number(item.messageCount) || 0)),
    inactiveSeconds,
    closedAt,
    closedBy: typeof item.closedBy === 'string' && item.closedBy.trim() ? item.closedBy.trim().slice(0, 80) : null,
    closeReason: typeof item.closeReason === 'string' && item.closeReason.trim() ? item.closeReason.trim().slice(0, 200) : null,
    deletedAt: parseTimestampMs(item.deletedAt) !== null ? item.deletedAt : null,
    deletedBy: typeof item.deletedBy === 'string' && item.deletedBy.trim() ? item.deletedBy.trim().slice(0, 80) : null,
  };
}

function sanitizeTicketsSnapshot(raw, existingPanel = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const open = Array.isArray(src.open) ? src.open.slice(0, 200).map(sanitizeTicketItem).filter(Boolean) : [];
  open.sort((a, b) => b.inactiveSeconds - a.inactiveSeconds || a.number - b.number);
  const closed = Array.isArray(src.closed)
    ? src.closed.slice(0, 100).map(sanitizeTicketItem).filter(Boolean)
    : [];
  const deleted = Array.isArray(src.deleted)
    ? src.deleted.slice(0, 100).map(sanitizeTicketItem).filter(Boolean)
    : [];
  const incomingPanel = src.panel && typeof src.panel === 'object' ? sanitizeTicketPanel(src.panel, existingPanel) : null;
  let panel = existingPanel ? sanitizeTicketPanel(existingPanel) : sanitizeTicketPanel(null);
  if (incomingPanel) {
    const incMs = parseTimestampMs(incomingPanel.updatedAt);
    const curMs = parseTimestampMs(panel.updatedAt);
    if (curMs === null || (incMs !== null && incMs >= curMs)) {
      panel = incomingPanel;
    }
  }
  return {
    updatedAt: parseTimestampMs(src.updatedAt) !== null ? src.updatedAt : new Date().toISOString(),
    panel,
    open,
    closed,
    deleted,
  };
}

function sanitizeBotTextsState(raw, existingOverrides = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const catalogVersion =
    typeof src.catalogVersion === 'string' && src.catalogVersion.trim()
      ? src.catalogVersion.trim().slice(0, 64)
      : null;

  const mergedOverrides = { ...(existingOverrides || {}) };
  for (const existingKey of Object.keys(mergedOverrides)) {
    if (existingKey.startsWith('tickets.')) {
      delete mergedOverrides[existingKey];
    }
  }
  if (src.overrides && typeof src.overrides === 'object') {
    for (const [key, entry] of Object.entries(src.overrides)) {
      if (!key || key.startsWith('tickets.') || !entry || typeof entry !== 'object') continue;
      const remMs = parseTimestampMs(entry.updatedAt);
      const locMs = parseTimestampMs(mergedOverrides[key]?.updatedAt);
      if (remMs !== null && (locMs === null || remMs >= locMs)) {
        mergedOverrides[key] = {
          value: typeof entry.value === 'string' ? entry.value.slice(0, 4000) : null,
          baseDefaultHash: typeof entry.baseDefaultHash === 'string' ? entry.baseDefaultHash.slice(0, 32) : '',
          updatedAt: entry.updatedAt,
          updatedBy: typeof entry.updatedBy === 'string' ? entry.updatedBy.slice(0, 80) : 'bot',
        };
      }
    }
  }

  const items = [];
  const seen = new Set();
  if (Array.isArray(src.items)) {
    for (const item of src.items.slice(0, 500)) {
      if (!item || typeof item !== 'object') continue;
      const key = typeof item.key === 'string' ? item.key.trim().slice(0, 100) : '';
      if (!key || key.startsWith('tickets.') || item.module === 'Tickets' || seen.has(key)) continue;
      seen.add(key);

      const defaultText = typeof item.defaultText === 'string' ? item.defaultText.slice(0, 4000) : '';
      const ov = mergedOverrides[key];
      const ovMs = parseTimestampMs(ov?.updatedAt);
      const itemMs = parseTimestampMs(item.updatedAt);

      let customText =
        typeof item.customText === 'string' && item.customText.trim()
          ? item.customText.slice(0, 4000)
          : null;
      let updatedAt = itemMs !== null ? item.updatedAt : null;
      let updatedBy = typeof item.updatedBy === 'string' ? item.updatedBy.slice(0, 80) : 'bot';

      if (ov && ovMs !== null && (itemMs === null || ovMs > itemMs)) {
        customText = typeof ov.value === 'string' && ov.value.trim() ? ov.value : null;
        updatedAt = ov.updatedAt;
        updatedBy = ov.updatedBy || 'site';
      }

      const isCustomized = Boolean(customText && customText !== defaultText);
      items.push({
        key,
        module: typeof item.module === 'string' && item.module.trim() ? item.module.trim().slice(0, 80) : 'Geral',
        command: typeof item.command === 'string' ? item.command.trim().slice(0, 120) : '',
        label: typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 140) : key,
        description: typeof item.description === 'string' ? item.description.trim().slice(0, 300) : '',
        defaultText,
        customText: isCustomized ? customText : null,
        value: isCustomized ? customText : defaultText,
        isCustomized,
        defaultUpdatedSinceCustom: Boolean(item.defaultUpdatedSinceCustom && isCustomized),
        placeholders: Array.isArray(item.placeholders)
          ? item.placeholders.map((p) => String(p).trim().slice(0, 40)).filter(Boolean).slice(0, 20)
          : [],
        multiline: Boolean(item.multiline),
        maxLength: Math.max(50, Math.min(4000, Math.floor(Number(item.maxLength) || 1500))),
        updatedAt,
        updatedBy,
      });
    }
  }

  return {
    catalogVersion,
    updatedAt: new Date().toISOString(),
    items,
    overrides: mergedOverrides,
  };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatHoursPlayedJs(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const totalMinutes = Math.floor(secs / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export function sanitizePlaytimePayroll(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const entries = [];
  if (Array.isArray(src.entries)) {
    for (const item of src.entries.slice(0, 600)) {
      if (!item || typeof item !== 'object') continue;
      const minecraftUuid = cleanText(item.minecraftUuid, 64);
      const realNick = cleanText(item.realNick, 80) || minecraftUuid.slice(0, 8) || 'Jogador';
      const characterName = cleanText(item.characterName, 120) || 'Sem ficha';
      const topProfessions = Array.isArray(item.topProfessions)
        ? item.topProfessions.map((p) => cleanText(p, 80)).filter(Boolean).slice(0, 5)
        : [];
      const highestLevel = Math.max(0, Math.floor(Number(item.highestLevel) || 0));
      const weeklySeconds = Math.max(0, Math.floor(Number(item.weeklySeconds) || 0));
      const formattedHours =
        cleanText(item.formattedHours, 32) || formatHoursPlayedJs(weeklySeconds);
      entries.push({
        minecraftUuid,
        realNick,
        characterName,
        topProfessions,
        highestLevel,
        weeklySeconds,
        formattedHours,
      });
    }
  }

  const weeks = [];
  if (Array.isArray(src.weeks)) {
    for (const w of src.weeks.slice(0, 30)) {
      if (!w || typeof w !== 'object') continue;
      const ws = cleanText(w.weekStart, 16);
      const we = cleanText(w.weekEnd, 16);
      if (!ISO_DATE_RE.test(ws) || !ISO_DATE_RE.test(we)) continue;
      weeks.push({
        weekStart: ws,
        weekEnd: we,
        label: cleanText(w.label, 100) || `${ws} até ${we}`,
        activePlayers: Math.max(0, Math.floor(Number(w.activePlayers) || 0)),
        totalSeconds: Math.max(0, Math.floor(Number(w.totalSeconds) || 0)),
        isCurrentWeek: Boolean(w.isCurrentWeek),
      });
    }
  }

  const professionsSet = new Set();
  if (Array.isArray(src.professions)) {
    for (const p of src.professions.slice(0, 100)) {
      const clean = cleanText(p, 80);
      if (clean) professionsSet.add(clean);
    }
  }
  if (professionsSet.size === 0) {
    for (const e of entries) {
      for (const p of e.topProfessions) professionsSet.add(p);
    }
  }
  const professions = Array.from(professionsSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const weekStart = cleanText(src.weekStart, 16);
  const weekEnd = cleanText(src.weekEnd, 16);
  const currentWeekStart = cleanText(src.currentWeekStart, 16);

  return {
    updatedAt:
      typeof src.updatedAt === 'string' && parseTimestampMs(src.updatedAt) !== null
        ? src.updatedAt
        : null,
    weekStart: ISO_DATE_RE.test(weekStart) ? weekStart : null,
    weekEnd: ISO_DATE_RE.test(weekEnd) ? weekEnd : null,
    weekLabel: cleanText(src.weekLabel, 120) || null,
    isCurrentWeek: src.isCurrentWeek !== false,
    currentWeekStart: ISO_DATE_RE.test(currentWeekStart) ? currentWeekStart : null,
    ignoredProfessions: Array.isArray(src.ignoredProfessions)
      ? src.ignoredProfessions.map((p) => cleanText(p, 64)).filter(Boolean).slice(0, 20)
      : ['combatente', 'magicista'],
    professions,
    weeks,
    entries,
    syncWarning: cleanText(src.syncWarning, 240) || null,
  };
}

export function sanitizePointsAdminSnapshot(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const entries = [];
  let totalChatPoints = 0;
  let totalCallPoints = 0;
  let totalPoints = 0;

  if (Array.isArray(src.entries)) {
    for (const item of src.entries.slice(0, 5000)) {
      if (!item || typeof item !== 'object') continue;
      const userId = String(item.userId || '').trim();
      if (!SNOWFLAKE_RE.test(userId)) continue;
      const chatPoints = Math.max(0, Math.floor(Number(item.chatPoints) || 0));
      const callPoints = Math.max(0, Math.floor(Number(item.callPoints) || 0));
      const itemTotal = chatPoints + callPoints;
      const voiceSeconds = Math.max(0, Math.floor(Number(item.voiceSeconds) || 0));
      const messagesCounted = Math.max(0, Math.floor(Number(item.messagesCounted) || 0));
      const positionNum = Number(item.position);
      const position = Number.isInteger(positionNum) && positionNum > 0 ? positionNum : null;

      totalChatPoints += chatPoints;
      totalCallPoints += callPoints;
      totalPoints += itemTotal;

      entries.push({
        userId,
        displayName: cleanText(item.displayName, 100) || `Usuário ${userId}`,
        username: cleanText(item.username, 80) || '',
        chatPoints,
        callPoints,
        totalPoints: itemTotal,
        voiceSeconds,
        voiceFormatted: cleanText(item.voiceFormatted, 40) || '0s',
        messagesCounted,
        position,
      });
    }
  }

  const guildIdRaw = src.guildId ? String(src.guildId).trim() : '';
  return {
    guildId: SNOWFLAKE_RE.test(guildIdRaw) ? guildIdRaw : null,
    updatedAt:
      typeof src.updatedAt === 'string' && parseTimestampMs(src.updatedAt) !== null
        ? src.updatedAt
        : null,
    totalUsers: entries.length,
    totalChatPoints,
    totalCallPoints,
    totalPoints,
    entries,
  };
}

class BotConfigService {
  constructor() {
    this.fields = this.createDefaultFields();
    this.botMeta = {
      botTag: null,
      guildCount: 0,
      guildName: null,
      guildId: null,
    };
    this.channels = [];
    this.threads = [];
    this.categories = [];
    this.roles = [];
    this.punishments = sanitizePunishments(null);
    this.embedsMap = new Map();
    this.deletedEmbeds = {};
    this.webhooksMap = new Map();
    this.deletedWebhooks = {};
    this.scheduledMessagesMap = new Map();
    this.deletedScheduledMessages = {};
    this.quizQuestions = [];
    this.tickets = sanitizeTicketsSnapshot(null);
    this.botTexts = sanitizeBotTextsState(null);
    this.playtimePayroll = sanitizePlaytimePayroll(null);
    this.pointsAdmin = sanitizePointsAdminSnapshot(null);
    this.pendingEmbedJobs = new Map();
    this.lastSeenAt = null;
    this.botSseClients = new Set();
    this.adminSseClients = new Set();
    this.loadFromTempCache();
  }

  createDefaultFields() {
    const out = {};
    for (const def of BOT_SETTING_SCHEMA) {
      out[def.key] = {
        value: def.defaultValue,
        updatedAt: null,
        updatedBy: 'default',
      };
    }
    return out;
  }

  loadFromTempCache() {
    try {
      if (!fs.existsSync(CACHE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
      if (raw && typeof raw.fields === 'object') {
        for (const [key, entry] of Object.entries(raw.fields)) {
          if (!SCHEMA_BY_KEY.has(key) || !entry || typeof entry !== 'object') continue;
          try {
            const value = coerceSettingValue(key, entry.value);
            const updatedAt = parseTimestampMs(entry.updatedAt) !== null ? entry.updatedAt : null;
            const updatedBy =
              typeof entry.updatedBy === 'string' && entry.updatedBy.trim()
                ? entry.updatedBy.trim().slice(0, 80)
                : 'cache';
            this.fields[key] = { value, updatedAt, updatedBy };
          } catch {
            // Ignora valor inválido no cache
          }
        }
      }
      if (raw && typeof raw.botMeta === 'object' && raw.botMeta) {
        this.botMeta = {
          botTag: typeof raw.botMeta.botTag === 'string' ? raw.botMeta.botTag : null,
          guildCount: Number(raw.botMeta.guildCount || 0),
          guildName: typeof raw.botMeta.guildName === 'string' ? raw.botMeta.guildName : null,
          guildId: typeof raw.botMeta.guildId === 'string' ? raw.botMeta.guildId : null,
        };
      }
      if (Array.isArray(raw?.channels)) {
        this.channels = sanitizeChannels(raw.channels);
      }
      if (Array.isArray(raw?.threads)) {
        this.threads = sanitizeThreads(raw.threads);
      }
      if (Array.isArray(raw?.categories)) {
        this.categories = sanitizeCategories(raw.categories);
      }
      if (Array.isArray(raw?.roles)) {
        this.roles = sanitizeRoles(raw.roles);
      }
      if (raw?.punishments && typeof raw.punishments === 'object') {
        this.punishments = sanitizePunishments(raw.punishments);
      }
      if (raw?.embeds && typeof raw.embeds === 'object') {
        this.mergeEmbedsState(raw.embeds);
      }
      if (raw?.webhooks && typeof raw.webhooks === 'object') {
        this.mergeWebhooksState(raw.webhooks);
      }
      if (raw?.scheduledMessages && typeof raw.scheduledMessages === 'object') {
        this.mergeScheduledMessagesState(raw.scheduledMessages);
      }
      if (Array.isArray(raw?.quizQuestions)) {
        this.quizQuestions = sanitizeQuizQuestions(raw.quizQuestions);
      }
      if (raw?.tickets && typeof raw.tickets === 'object') {
        this.tickets = sanitizeTicketsSnapshot(raw.tickets, this.tickets?.panel);
      }
      if (raw?.botTexts && typeof raw.botTexts === 'object') {
        this.botTexts = sanitizeBotTextsState(raw.botTexts, this.botTexts?.overrides);
      }
      if (raw?.playtimePayroll && typeof raw.playtimePayroll === 'object') {
        this.playtimePayroll = sanitizePlaytimePayroll(raw.playtimePayroll);
      }
      if (raw?.pointsAdmin && typeof raw.pointsAdmin === 'object') {
        this.pointsAdmin = sanitizePointsAdminSnapshot(raw.pointsAdmin);
      }
      if (typeof raw?.lastSeenAt === 'string' && parseTimestampMs(raw.lastSeenAt) !== null) {
        this.lastSeenAt = raw.lastSeenAt;
      }
    } catch {
      // Ignora cache ausente ou corrompido
    }
  }

  saveToTempCache() {
    const tmpFile = `${CACHE_FILE}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true, mode: 0o700 });
      fs.writeFileSync(
        tmpFile,
        JSON.stringify({
          fields: this.fields,
          botMeta: this.botMeta,
          channels: this.channels,
          threads: this.threads,
          categories: this.categories,
          roles: this.roles,
          punishments: this.punishments,
          embeds: this.exportEmbedsSyncState(),
          webhooks: this.exportWebhooksSyncState(),
          scheduledMessages: this.exportScheduledMessagesSyncState(),
          quizQuestions: this.quizQuestions,
          tickets: this.tickets,
          botTexts: this.botTexts,
          playtimePayroll: this.playtimePayroll,
          pointsAdmin: this.pointsAdmin,
          lastSeenAt: this.lastSeenAt,
        }),
        { encoding: 'utf-8', mode: 0o600 }
      );
      fs.renameSync(tmpFile, CACHE_FILE);
    } catch {
      try {
        if (fs.existsSync(tmpFile)) {
          fs.unlinkSync(tmpFile);
        }
      } catch {
        // Ignora erro na limpeza do arquivo temporário
      }
    }
  }

  extractProvidedSecret(req) {
    const authHeader = req.headers.authorization || '';
    if (/^Bearer\s+/i.test(authHeader)) {
      return authHeader.replace(/^Bearer\s+/i, '').trim();
    }
    const altHeader = req.headers['x-bot-secret'];
    if (typeof altHeader === 'string' && altHeader.trim()) {
      return altHeader.trim();
    }
    return '';
  }

  verifyBotSecret(req, res) {
    const config = loadEnvConfig();
    if (!isBotSyncConfigured(config)) {
      sendJson(res, 503, {
        ok: false,
        error: 'Sincronização com o bot indisponível no momento.',
      });
      return false;
    }
    const provided = this.extractProvidedSecret(req);
    if (!safeSecretEquals(provided, config.BOT_SYNC_SECRET.trim())) {
      sendJson(res, 401, {
        ok: false,
        error: 'Token de sincronização do bot inválido.',
      });
      return false;
    }
    return true;
  }

  getBotStatus() {
    const config = loadEnvConfig();
    const sseConnected = this.botSseClients.size > 0;
    const lastSeenMs = parseTimestampMs(this.lastSeenAt);
    const recentlySynced = lastSeenMs !== null && Date.now() - lastSeenMs <= BOT_ONLINE_WINDOW_MS;

    return {
      integrationReady: true,
      secretConfigured: isBotSyncConfigured(config),
      connected: sseConnected || recentlySynced,
      sseConnected,
      lastSeenAt: this.lastSeenAt,
      botTag: this.botMeta.botTag,
      guildCount: this.botMeta.guildCount,
      guildName: this.botMeta.guildName,
    };
  }

  listEmbeds() {
    return Array.from(this.embedsMap.values()).sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    );
  }

  exportEmbedsSyncState() {
    return {
      items: this.listEmbeds(),
      deleted: { ...this.deletedEmbeds },
    };
  }

  mergeEmbedsState(remoteState) {
    if (!remoteState || typeof remoteState !== 'object') return false;
    let touched = false;

    if (remoteState.deleted && typeof remoteState.deleted === 'object') {
      for (const [eidRaw, delTs] of Object.entries(remoteState.deleted)) {
        const eid = String(eidRaw).trim();
        const delMs = parseTimestampMs(delTs);
        if (!EMBED_ID_RE.test(eid) || delMs === null) continue;
        const localItem = this.embedsMap.get(eid);
        const localItemMs = localItem ? parseTimestampMs(localItem.updatedAt) : null;
        const localDelMs = parseTimestampMs(this.deletedEmbeds[eid]);
        if (localItem && (localItemMs === null || delMs >= localItemMs)) {
          this.embedsMap.delete(eid);
          this.deletedEmbeds[eid] = new Date(delMs).toISOString();
          touched = true;
        } else if (!localItem && (localDelMs === null || delMs > localDelMs)) {
          this.deletedEmbeds[eid] = new Date(delMs).toISOString();
          touched = true;
        }
      }
    }

    if (Array.isArray(remoteState.items)) {
      for (const rawItem of remoteState.items) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        let norm;
        try {
          norm = sanitizeEmbedRecord(rawItem, this.embedsMap.get(rawItem.id) || null);
        } catch {
          continue;
        }
        const remMs = parseTimestampMs(norm.updatedAt);
        if (remMs === null) continue;
        const localDelMs = parseTimestampMs(this.deletedEmbeds[norm.id]);
        if (localDelMs !== null && localDelMs >= remMs) continue;

        const localItem = this.embedsMap.get(norm.id);
        const localMs = localItem ? parseTimestampMs(localItem.updatedAt) : null;
        if (!localItem || localMs === null || remMs > localMs) {
          this.embedsMap.set(norm.id, norm);
          delete this.deletedEmbeds[norm.id];
          touched = true;
        }
      }
    }

    return touched;
  }

  upsertEmbedFromAdmin(rawEmbed, adminEmail) {
    const existing = rawEmbed?.id ? this.embedsMap.get(String(rawEmbed.id).trim()) || null : null;
    const nowIso = new Date().toISOString();
    const record = sanitizeEmbedRecord(
      {
        ...rawEmbed,
        updatedAt: nowIso,
        updatedBy: `site:${adminEmail}`,
      },
      existing
    );
    this.embedsMap.set(record.id, record);
    delete this.deletedEmbeds[record.id];
    this.saveToTempCache();

    const syncPayload = {
      type: 'embeds_update',
      embeds: this.exportEmbedsSyncState(),
      serverTime: nowIso,
    };
    this.broadcastToBotSse(syncPayload);
    this.broadcastToAdminSse({
      type: 'embeds_update',
      embeds: this.listEmbeds(),
      botStatus: this.getBotStatus(),
      serverTime: nowIso,
    });
    return record;
  }

  deleteEmbedLocally(embedId) {
    const eid = String(embedId || '').trim();
    if (!EMBED_ID_RE.test(eid)) {
      throw Object.assign(new Error('ID de embed inválido.'), { statusCode: 400 });
    }
    const nowIso = new Date().toISOString();
    this.embedsMap.delete(eid);
    this.deletedEmbeds[eid] = nowIso;
    this.saveToTempCache();

    this.broadcastToBotSse({
      type: 'embeds_update',
      embeds: this.exportEmbedsSyncState(),
      serverTime: nowIso,
    });
    this.broadcastToAdminSse({
      type: 'embeds_update',
      embeds: this.listEmbeds(),
      botStatus: this.getBotStatus(),
      serverTime: nowIso,
    });
  }

  listWebhooks() {
    return Array.from(this.webhooksMap.values()).sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR')
    );
  }

  exportWebhooksSyncState() {
    return {
      items: this.listWebhooks(),
      deleted: { ...this.deletedWebhooks },
    };
  }

  mergeWebhooksState(remoteState) {
    if (!remoteState || typeof remoteState !== 'object') return false;
    let touched = false;

    if (remoteState.deleted && typeof remoteState.deleted === 'object') {
      for (const [widRaw, delTs] of Object.entries(remoteState.deleted)) {
        const wid = String(widRaw).trim();
        const delMs = parseTimestampMs(delTs);
        if (!EMBED_ID_RE.test(wid) || delMs === null) continue;
        const localItem = this.webhooksMap.get(wid);
        const localItemMs = localItem ? parseTimestampMs(localItem.updatedAt) : null;
        const localDelMs = parseTimestampMs(this.deletedWebhooks[wid]);
        if (localItem && (localItemMs === null || delMs >= localItemMs)) {
          this.webhooksMap.delete(wid);
          this.deletedWebhooks[wid] = new Date(delMs).toISOString();
          touched = true;
        } else if (!localItem && (localDelMs === null || delMs > localDelMs)) {
          this.deletedWebhooks[wid] = new Date(delMs).toISOString();
          touched = true;
        }
      }
    }

    if (Array.isArray(remoteState.items)) {
      for (const rawItem of remoteState.items) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        let norm;
        try {
          norm = sanitizeWebhookRecord(rawItem, this.webhooksMap.get(rawItem.id) || null);
        } catch {
          continue;
        }
        const remMs = parseTimestampMs(norm.updatedAt);
        if (remMs === null) continue;
        const localDelMs = parseTimestampMs(this.deletedWebhooks[norm.id]);
        if (localDelMs !== null && localDelMs >= remMs) continue;

        const localItem = this.webhooksMap.get(norm.id);
        const localMs = localItem ? parseTimestampMs(localItem.updatedAt) : null;
        if (!localItem || localMs === null || remMs > localMs) {
          this.webhooksMap.set(norm.id, norm);
          delete this.deletedWebhooks[norm.id];
          touched = true;
        }
      }
    }

    return touched;
  }

  listScheduledMessages() {
    const all = Array.from(this.scheduledMessagesMap.values());
    const active = all
      .filter((item) => item.status === 'ativa')
      .sort((a, b) =>
        String(a.expiresAt || a.scheduledFor || '').localeCompare(
          String(b.expiresAt || b.scheduledFor || '')
        )
      );
    const pending = all
      .filter((item) => item.status === 'pendente')
      .sort((a, b) => String(a.scheduledFor || '').localeCompare(String(b.scheduledFor || '')));
    const history = all
      .filter((item) => item.status !== 'pendente' && item.status !== 'ativa')
      .sort((a, b) =>
        String(b.closedAt || b.sentAt || b.updatedAt || b.scheduledFor || '').localeCompare(
          String(a.closedAt || a.sentAt || a.updatedAt || a.scheduledFor || '')
        )
      );
    return [...active, ...pending, ...history];
  }

  exportScheduledMessagesSyncState() {
    return {
      items: this.listScheduledMessages(),
      deleted: { ...this.deletedScheduledMessages },
    };
  }

  mergeScheduledMessagesState(remoteState) {
    if (!remoteState || typeof remoteState !== 'object') return false;
    let touched = false;

    if (remoteState.deleted && typeof remoteState.deleted === 'object') {
      for (const [rawId, delTs] of Object.entries(remoteState.deleted)) {
        const sid = String(rawId || '').trim();
        const delMs = parseTimestampMs(delTs);
        if (!EMBED_ID_RE.test(sid) || delMs === null) continue;
        const localItem = this.scheduledMessagesMap.get(sid);
        const localMs = localItem ? parseTimestampMs(localItem.updatedAt) : null;
        const localDelMs = parseTimestampMs(this.deletedScheduledMessages[sid]);
        if (localItem && (localMs === null || delMs >= localMs)) {
          this.scheduledMessagesMap.delete(sid);
          this.deletedScheduledMessages[sid] = new Date(delMs).toISOString();
          touched = true;
        } else if (!localItem && (localDelMs === null || delMs > localDelMs)) {
          this.deletedScheduledMessages[sid] = new Date(delMs).toISOString();
          touched = true;
        }
      }
    }

    if (Array.isArray(remoteState.items)) {
      for (const rawItem of remoteState.items) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        let norm;
        try {
          norm = sanitizeScheduledMessageRecord(
            rawItem,
            this.scheduledMessagesMap.get(rawItem.id) || null
          );
        } catch {
          continue;
        }
        const remMs = parseTimestampMs(norm.updatedAt);
        if (remMs === null) continue;
        const localDelMs = parseTimestampMs(this.deletedScheduledMessages[norm.id]);
        if (localDelMs !== null && localDelMs >= remMs) continue;

        const localItem = this.scheduledMessagesMap.get(norm.id);
        if (localItem) {
          const protectedFromPending =
            localItem.status === 'enviando' ||
            localItem.status === 'enviada' ||
            localItem.status === 'ativa' ||
            localItem.status === 'encerrada';
          if (protectedFromPending && norm.status === 'pendente') {
            continue;
          }
          if (
            localItem.status === 'encerrada' &&
            (norm.status === 'ativa' || norm.status === 'enviando')
          ) {
            continue;
          }
        }
        const localMs = localItem ? parseTimestampMs(localItem.updatedAt) : null;
        if (!localItem || localMs === null || remMs > localMs) {
          this.scheduledMessagesMap.set(norm.id, norm);
          delete this.deletedScheduledMessages[norm.id];
          touched = true;
        }
      }
    }

    return touched;
  }

  upsertScheduledMessageFromAdmin(rawScheduled, adminEmail) {
    const rawId = typeof rawScheduled?.id === 'string' ? rawScheduled.id.trim() : '';
    const existing = rawId ? this.scheduledMessagesMap.get(rawId) || null : null;
    const nowIso = new Date().toISOString();
    const record = sanitizeScheduledMessageRecord(
      {
        ...rawScheduled,
        status: 'pendente',
        updatedAt: nowIso,
        updatedBy: `site:${adminEmail}`,
      },
      existing,
      { requireFuture: true, fromAdmin: true }
    );
    this.scheduledMessagesMap.set(record.id, record);
    delete this.deletedScheduledMessages[record.id];
    this.saveToTempCache();

    this.broadcastToBotSse({
      type: 'scheduled_messages_update',
      scheduledMessages: this.exportScheduledMessagesSyncState(),
      serverTime: nowIso,
    });
    this.broadcastToAdminSse({
      type: 'scheduled_messages_update',
      scheduledMessages: this.listScheduledMessages(),
      botStatus: this.getBotStatus(),
      serverTime: nowIso,
    });
    return record;
  }

  deleteScheduledMessageFromAdmin(scheduledId) {
    const sid = String(scheduledId || '').trim();
    if (!EMBED_ID_RE.test(sid)) {
      throw Object.assign(new Error('ID de agendamento inválido.'), { statusCode: 400 });
    }
    const nowIso = new Date().toISOString();
    const existed = this.scheduledMessagesMap.delete(sid);
    this.deletedScheduledMessages[sid] = nowIso;
    this.saveToTempCache();

    this.broadcastToBotSse({
      type: 'scheduled_messages_update',
      scheduledMessages: this.exportScheduledMessagesSyncState(),
      serverTime: nowIso,
    });
    this.broadcastToAdminSse({
      type: 'scheduled_messages_update',
      scheduledMessages: this.listScheduledMessages(),
      botStatus: this.getBotStatus(),
      serverTime: nowIso,
    });
    return existed;
  }

  upsertWebhookFromAdmin(rawWebhook, adminEmail) {
    const existing = rawWebhook?.id ? this.webhooksMap.get(String(rawWebhook.id).trim()) || null : null;
    const nowIso = new Date().toISOString();
    const record = sanitizeWebhookRecord(
      {
        ...rawWebhook,
        updatedAt: nowIso,
        updatedBy: `site:${adminEmail}`,
      },
      existing
    );
    this.webhooksMap.set(record.id, record);
    delete this.deletedWebhooks[record.id];
    this.saveToTempCache();

    this.broadcastToBotSse({
      type: 'webhooks_update',
      webhooks: this.exportWebhooksSyncState(),
      serverTime: nowIso,
    });
    this.broadcastToAdminSse({
      type: 'webhooks_update',
      webhooks: this.listWebhooks(),
      botStatus: this.getBotStatus(),
      serverTime: nowIso,
    });
    return record;
  }

  upsertWebhooksBatchFromAdmin(rawWebhooks, adminEmail) {
    if (!Array.isArray(rawWebhooks) || rawWebhooks.length === 0) {
      throw Object.assign(new Error('Informe pelo menos 1 webhook para salvar em lote.'), {
        statusCode: 400,
      });
    }
    if (rawWebhooks.length > 50) {
      throw Object.assign(new Error('Você pode salvar no máximo 50 webhooks por lote.'), {
        statusCode: 400,
      });
    }

    const nowIso = new Date().toISOString();
    const validated = [];
    for (let idx = 0; idx < rawWebhooks.length; idx += 1) {
      const item = rawWebhooks[idx];
      try {
        const existing = item?.id ? this.webhooksMap.get(String(item.id).trim()) || null : null;
        const record = sanitizeWebhookRecord(
          {
            ...item,
            updatedAt: nowIso,
            updatedBy: `site:${adminEmail}`,
          },
          existing
        );
        validated.push(record);
      } catch (err) {
        const msg = err?.message || 'Dados inválidos.';
        throw Object.assign(new Error(`Webhook #${idx + 1}: ${msg}`), { statusCode: 400 });
      }
    }

    for (const record of validated) {
      this.webhooksMap.set(record.id, record);
      delete this.deletedWebhooks[record.id];
    }
    this.saveToTempCache();

    this.broadcastToBotSse({
      type: 'webhooks_update',
      webhooks: this.exportWebhooksSyncState(),
      serverTime: nowIso,
    });
    this.broadcastToAdminSse({
      type: 'webhooks_update',
      webhooks: this.listWebhooks(),
      botStatus: this.getBotStatus(),
      serverTime: nowIso,
    });
    return validated;
  }

  deleteWebhookLocally(webhookId) {
    const wid = String(webhookId || '').trim();
    if (!EMBED_ID_RE.test(wid)) {
      throw Object.assign(new Error('ID de webhook inválido.'), { statusCode: 400 });
    }
    const nowIso = new Date().toISOString();
    this.webhooksMap.delete(wid);
    this.deletedWebhooks[wid] = nowIso;
    this.saveToTempCache();

    this.broadcastToBotSse({
      type: 'webhooks_update',
      webhooks: this.exportWebhooksSyncState(),
      serverTime: nowIso,
    });
    this.broadcastToAdminSse({
      type: 'webhooks_update',
      webhooks: this.listWebhooks(),
      botStatus: this.getBotStatus(),
      serverTime: nowIso,
    });
  }

  dispatchBotJob(eventType, actionPayload, timeoutMs = EMBED_JOB_TIMEOUT_MS) {
    if (this.botSseClients.size === 0) {
      return Promise.reject(
        Object.assign(
          new Error(
            'O MidiriBOT não está conectado em tempo real agora. Aguarde o status "Conectado em tempo real" e tente novamente.'
          ),
          { statusCode: 503 }
        )
      );
    }

    const effectiveTimeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
      ? Number(timeoutMs)
      : EMBED_JOB_TIMEOUT_MS;

    const jobId = `job_${crypto.randomBytes(8).toString('hex')}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingEmbedJobs.delete(jobId);
        reject(
          Object.assign(
            new Error('Tempo limite esgotado aguardando confirmação do MidiriBOT.'),
            { statusCode: 504 }
          )
        );
      }, effectiveTimeout);

      if (typeof timer.unref === 'function') {
        timer.unref();
      }

      this.pendingEmbedJobs.set(jobId, { resolve, reject, timer });
      this.broadcastToBotSse({
        type: eventType,
        jobId,
        ...actionPayload,
      });
    });
  }

  dispatchEmbedActionToBot(actionPayload) {
    return this.dispatchBotJob('embed_action', actionPayload);
  }

  getAdminSnapshot() {
    return {
      ok: true,
      schema: BOT_SETTING_SCHEMA,
      fields: this.fields,
      botStatus: this.getBotStatus(),
      channels: this.channels,
      threads: this.threads,
      categories: this.categories,
      roles: this.roles,
      punishments: this.punishments,
      embeds: this.listEmbeds(),
      webhooks: this.listWebhooks(),
      scheduledMessages: this.listScheduledMessages(),
      quizQuestions: this.quizQuestions,
      tickets: this.tickets,
      botTexts: this.botTexts,
      playtimePayroll: this.playtimePayroll,
      pointsAdmin: this.pointsAdmin,
      serverTime: new Date().toISOString(),
    };
  }

  broadcastToBotSse(payload) {
    const frame = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of Array.from(this.botSseClients)) {
      try {
        res.write(frame);
      } catch {
        this.botSseClients.delete(res);
      }
    }
  }

  broadcastToAdminSse(payload) {
    const frame = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of Array.from(this.adminSseClients)) {
      try {
        res.write(frame);
      } catch {
        this.adminSseClients.delete(res);
      }
    }
  }

  mergeIncomingBotFields(incomingFields) {
    if (!incomingFields || typeof incomingFields !== 'object') {
      return { changedFromBot: [], changedFromServer: [] };
    }

    const changedFromBot = [];
    const changedFromServer = [];
    let touched = false;

    for (const def of BOT_SETTING_SCHEMA) {
      const key = def.key;
      const incoming = incomingFields[key];
      const local = this.fields[key];
      if (!incoming || typeof incoming !== 'object') continue;

      let incomingVal;
      try {
        incomingVal = coerceSettingValue(key, incoming.value);
      } catch {
        continue;
      }

      const incomingMs = parseTimestampMs(incoming.updatedAt);
      const localMs = parseTimestampMs(local?.updatedAt);

      if (incomingMs !== null && (localMs === null || incomingMs > localMs)) {
        const valueChanged = local.value !== incomingVal;
        const incomingBy =
          typeof incoming.updatedBy === 'string' && incoming.updatedBy.trim()
            ? incoming.updatedBy.trim().slice(0, 80)
            : 'bot';
        this.fields[key] = {
          value: incomingVal,
          updatedAt: new Date(incomingMs).toISOString(),
          updatedBy: incomingBy,
        };
        touched = true;
        if (valueChanged) changedFromBot.push(key);
      } else if (incomingMs === null && localMs === null) {
        // Ambos ainda estão no padrão: adota o valor real do .env do bot sem marcar override explícito
        if (local.value !== incomingVal) {
          this.fields[key] = {
            value: incomingVal,
            updatedAt: null,
            updatedBy: 'bot-default',
          };
          touched = true;
          changedFromBot.push(key);
        }
      } else if (localMs !== null && (incomingMs === null || localMs > incomingMs)) {
        changedFromServer.push(key);
      }
    }

    if (touched) {
      this.saveToTempCache();
    }
    return { changedFromBot, changedFromServer };
  }

  applyAdminUpdates(rawUpdates, adminEmail) {
    if (!rawUpdates || typeof rawUpdates !== 'object' || Array.isArray(rawUpdates)) {
      throw Object.assign(new Error('Campo "updates" (objeto) é obrigatório.'), { statusCode: 400 });
    }

    const entries = Object.entries(rawUpdates);
    if (entries.length === 0) {
      throw Object.assign(new Error('Nenhuma configuração informada para atualizar.'), {
        statusCode: 400,
      });
    }

    const validated = {};
    for (const [key, rawValue] of entries) {
      validated[key] = coerceSettingValue(key, rawValue);
    }

    const nowIso = new Date().toISOString();
    const updatedBy = `site:${adminEmail}`;
    const changedKeys = [];

    for (const [key, value] of Object.entries(validated)) {
      const prev = this.fields[key];
      if (!prev || prev.value !== value || !prev.updatedAt) {
        changedKeys.push(key);
      }
      this.fields[key] = {
        value,
        updatedAt: nowIso,
        updatedBy,
      };
    }

    this.saveToTempCache();

    const eventPayload = {
      type: 'config_update',
      changedKeys,
      fields: this.fields,
      botStatus: this.getBotStatus(),
      channels: this.channels,
      punishments: this.punishments,
      serverTime: nowIso,
    };
    this.broadcastToBotSse(eventPayload);
    this.broadcastToAdminSse(eventPayload);

    return changedKeys;
  }

  openSseStream(req, res, clientSet, initialPayload, onDisconnect) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    clientSet.add(res);
    res.write(`data: ${JSON.stringify(initialPayload)}\n\n`);

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      clearInterval(heartbeat);
      clientSet.delete(res);
      if (typeof onDisconnect === 'function') {
        onDisconnect();
      }
    };

    const heartbeat = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
        cleanup();
      }
    }, SSE_HEARTBEAT_MS);

    if (typeof heartbeat.unref === 'function') {
      heartbeat.unref();
    }

    req.on('close', cleanup);
    res.on('close', cleanup);
  }

  handleBotRequest(req, res, next) {
    const url = new URL(req.url || '/', 'http://localhost');

    if (url.pathname === '/api/bot/config/sync' && req.method === 'POST') {
      if (!this.verifyBotSecret(req, res)) return true;

      readJsonBody(req)
        .then((body) => {
          const nowIso = new Date().toISOString();
          this.lastSeenAt = nowIso;

          if (body?.botMeta && typeof body.botMeta === 'object') {
            this.botMeta = {
              botTag:
                typeof body.botMeta.botTag === 'string'
                  ? body.botMeta.botTag.trim().slice(0, 80)
                  : this.botMeta.botTag,
              guildCount: Number.isFinite(Number(body.botMeta.guildCount))
                ? Math.max(0, Math.floor(Number(body.botMeta.guildCount)))
                : this.botMeta.guildCount,
              guildName:
                typeof body.botMeta.guildName === 'string' && body.botMeta.guildName.trim()
                  ? body.botMeta.guildName.trim().slice(0, 100)
                  : this.botMeta.guildName,
              guildId:
                typeof body.botMeta.guildId === 'string' && SNOWFLAKE_RE.test(body.botMeta.guildId)
                  ? body.botMeta.guildId
                  : this.botMeta.guildId,
            };
            if (Array.isArray(body.botMeta.channels)) {
              this.channels = sanitizeChannels(body.botMeta.channels);
            }
            if (Array.isArray(body.botMeta.threads)) {
              this.threads = sanitizeThreads(body.botMeta.threads);
            }
            if (Array.isArray(body.botMeta.categories)) {
              this.categories = sanitizeCategories(body.botMeta.categories);
            }
            if (Array.isArray(body.botMeta.roles)) {
              this.roles = sanitizeRoles(body.botMeta.roles);
            }
          }

          if (body?.punishments && typeof body.punishments === 'object') {
            this.punishments = sanitizePunishments(body.punishments);
          }

          if (body?.embeds && typeof body.embeds === 'object') {
            this.mergeEmbedsState(body.embeds);
          }

          if (body?.webhooks && typeof body.webhooks === 'object') {
            this.mergeWebhooksState(body.webhooks);
          }

          if (body?.scheduledMessages && typeof body.scheduledMessages === 'object') {
            this.mergeScheduledMessagesState(body.scheduledMessages);
          }

          if (Array.isArray(body?.quizQuestions)) {
            this.quizQuestions = sanitizeQuizQuestions(body.quizQuestions);
          }

          if (body?.tickets && typeof body.tickets === 'object') {
            this.tickets = sanitizeTicketsSnapshot(body.tickets, this.tickets?.panel);
          }

          if (body?.botTexts && typeof body.botTexts === 'object') {
            this.botTexts = sanitizeBotTextsState(body.botTexts, this.botTexts?.overrides);
          }

          if (body?.playtimePayroll && typeof body.playtimePayroll === 'object') {
            this.playtimePayroll = sanitizePlaytimePayroll(body.playtimePayroll);
          }
          if (body?.pointsAdmin && typeof body.pointsAdmin === 'object') {
            this.pointsAdmin = sanitizePointsAdminSnapshot(body.pointsAdmin);
          }

          const { changedFromBot, changedFromServer } = this.mergeIncomingBotFields(body?.fields);
          this.saveToTempCache();

          this.broadcastToAdminSse({
            type: changedFromBot.length > 0 ? 'config_update' : 'bot_status',
            changedKeys: changedFromBot,
            fields: this.fields,
            botStatus: this.getBotStatus(),
            channels: this.channels,
            threads: this.threads,
            categories: this.categories,
            roles: this.roles,
            punishments: this.punishments,
            embeds: this.listEmbeds(),
            webhooks: this.listWebhooks(),
            scheduledMessages: this.listScheduledMessages(),
            quizQuestions: this.quizQuestions,
            tickets: this.tickets,
            botTexts: this.botTexts,
            playtimePayroll: this.playtimePayroll,
            pointsAdmin: this.pointsAdmin,
            serverTime: nowIso,
          });

          sendJson(res, 200, {
            ok: true,
            fields: this.fields,
            embeds: this.exportEmbedsSyncState(),
            webhooks: this.exportWebhooksSyncState(),
            scheduledMessages: this.exportScheduledMessagesSyncState(),
            ticketPanel: this.tickets?.panel || null,
            botTextOverrides: this.botTexts?.overrides || {},
            changedFromBot,
            changedFromServer,
            serverTime: nowIso,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao processar sincronização do bot.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/bot/embeds/result' && req.method === 'POST') {
      if (!this.verifyBotSecret(req, res)) return true;

      readJsonBody(req)
        .then((body) => {
          const nowIso = new Date().toISOString();
          this.lastSeenAt = nowIso;

          if (body?.embeds && typeof body.embeds === 'object') {
            this.mergeEmbedsState(body.embeds);
          }
          if (body?.ok && body?.embed && typeof body.embed === 'object') {
            try {
              const saved = sanitizeEmbedRecord(body.embed, this.embedsMap.get(body.embed.id) || null);
              this.embedsMap.set(saved.id, saved);
              delete this.deletedEmbeds[saved.id];
            } catch {
              // Ignora embed malformado
            }
          }
          if (body?.ok && body?.action === 'delete' && body?.embedId) {
            const eid = String(body.embedId).trim();
            if (EMBED_ID_RE.test(eid)) {
              this.embedsMap.delete(eid);
              this.deletedEmbeds[eid] = nowIso;
            }
          }
          if (Array.isArray(body?.quizQuestions)) {
            this.quizQuestions = sanitizeQuizQuestions(body.quizQuestions);
          }
          if (body?.tickets && typeof body.tickets === 'object') {
            this.tickets = sanitizeTicketsSnapshot(body.tickets, null);
          }
          if (body?.botTexts && typeof body.botTexts === 'object') {
            this.botTexts = sanitizeBotTextsState(body.botTexts, this.botTexts?.overrides);
          }
          let broadcastPlaytimeCurrent = false;
          if (body?.playtimePayroll && typeof body.playtimePayroll === 'object') {
            const snap = sanitizePlaytimePayroll(body.playtimePayroll);
            if (snap.isCurrentWeek || !this.playtimePayroll?.weekStart) {
              this.playtimePayroll = snap;
              broadcastPlaytimeCurrent = true;
            }
          }
          let broadcastPointsAdmin = false;
          if (body?.pointsAdmin && typeof body.pointsAdmin === 'object') {
            this.pointsAdmin = sanitizePointsAdminSnapshot(body.pointsAdmin);
            broadcastPointsAdmin = true;
          }
          this.saveToTempCache();

          this.broadcastToAdminSse({
            type: broadcastPlaytimeCurrent
              ? 'playtime_update'
              : body?.botTexts
                ? 'bot_texts_update'
                : body?.tickets
                  ? 'tickets_update'
                  : Array.isArray(body?.quizQuestions)
                    ? 'quiz_update'
                    : 'embeds_update',
            embeds: this.listEmbeds(),
            quizQuestions: this.quizQuestions,
            tickets: this.tickets,
            botTexts: this.botTexts,
            ...(broadcastPlaytimeCurrent ? { playtimePayroll: this.playtimePayroll } : {}),
            ...(broadcastPointsAdmin ? { pointsAdmin: this.pointsAdmin } : {}),
            botStatus: this.getBotStatus(),
            serverTime: nowIso,
          });

          const jobId = typeof body?.jobId === 'string' ? body.jobId.trim() : '';
          const pending = jobId ? this.pendingEmbedJobs.get(jobId) : null;
          if (pending) {
            clearTimeout(pending.timer);
            this.pendingEmbedJobs.delete(jobId);
            pending.resolve(body);
          }

          sendJson(res, 200, { ok: true });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao processar retorno de embed.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/bot/config/stream' && req.method === 'GET') {
      if (!this.verifyBotSecret(req, res)) return true;
      const releaseSse = botSseLimiter.acquire(req, res);
      if (!releaseSse) return true;

      this.lastSeenAt = new Date().toISOString();
      this.openSseStream(
        req,
        res,
        this.botSseClients,
        {
          type: 'snapshot',
          fields: this.fields,
          embeds: this.exportEmbedsSyncState(),
          webhooks: this.exportWebhooksSyncState(),
          scheduledMessages: this.exportScheduledMessagesSyncState(),
          ticketPanel: this.tickets?.panel || null,
          botTextOverrides: this.botTexts?.overrides || {},
          serverTime: this.lastSeenAt,
        },
        () => {
          releaseSse();
          this.broadcastToAdminSse({
            type: 'bot_status',
            fields: this.fields,
            botStatus: this.getBotStatus(),
            channels: this.channels,
            punishments: this.punishments,
            serverTime: new Date().toISOString(),
          });
        }
      );

      this.broadcastToAdminSse({
        type: 'bot_status',
        fields: this.fields,
        botStatus: this.getBotStatus(),
        channels: this.channels,
        punishments: this.punishments,
        serverTime: this.lastSeenAt,
      });
      return true;
    }

    if (typeof next === 'function') {
      next();
    }
    return false;
  }

  handleAdminRequest(req, res, next) {
    const url = new URL(req.url || '/', 'http://localhost');

    if (url.pathname === '/api/admin/bot/config' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      sendJson(res, 200, this.getAdminSnapshot());
      return true;
    }

    if (url.pathname === '/api/admin/bot/config' && (req.method === 'PATCH' || req.method === 'POST')) {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then((body) => {
          const updates = body?.updates && typeof body.updates === 'object' ? body.updates : body;
          const changedKeys = this.applyAdminUpdates(updates, session.email);
          sendJson(res, 200, {
            ...this.getAdminSnapshot(),
            changedKeys,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao atualizar configurações do bot.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/embeds' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      sendJson(res, 200, { ok: true, embeds: this.listEmbeds() });
      return true;
    }

    if (url.pathname === '/api/admin/bot/embeds' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then((body) => {
          const record = this.upsertEmbedFromAdmin(body?.embed || body, session.email);
          sendJson(res, 200, {
            ok: true,
            embed: record,
            embeds: this.listEmbeds(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao salvar embed.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/embeds/publish' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const savedDraft = this.upsertEmbedFromAdmin(body?.embed || body, session.email);
          const replacePrevious = body?.replacePrevious !== false;

          if (
            this.botSseClients.size === 0 &&
            savedDraft.sendMode === 'webhook' &&
            savedDraft.webhookUrl
          ) {
            const directResult = await publishEmbedViaDirectWebhook(savedDraft, {
              replacePrevious,
            });
            const updatedRecord = sanitizeEmbedRecord(
              {
                ...directResult.embed,
                updatedBy: `site:${session.email}`,
              },
              savedDraft
            );
            this.embedsMap.set(updatedRecord.id, updatedRecord);
            delete this.deletedEmbeds[updatedRecord.id];
            this.saveToTempCache();
            const nowIso = updatedRecord.updatedAt || new Date().toISOString();
            this.broadcastToBotSse({
              type: 'embeds_update',
              embeds: this.exportEmbedsSyncState(),
              serverTime: nowIso,
            });
            this.broadcastToAdminSse({
              type: 'embeds_update',
              embeds: this.listEmbeds(),
              botStatus: this.getBotStatus(),
              serverTime: nowIso,
            });
            sendJson(res, 200, {
              ok: true,
              embed: updatedRecord,
              deletedOld: Boolean(directResult.deletedOld),
              embeds: this.listEmbeds(),
            });
            return;
          }

          const botResult = await this.dispatchEmbedActionToBot({
            action: 'publish',
            embed: savedDraft,
            replacePrevious,
            updatedBy: `site:${session.email}`,
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu enviar o embed no Discord.',
              embed: savedDraft,
              embeds: this.listEmbeds(),
            });
            return;
          }

          const finalRecord =
            this.embedsMap.get(savedDraft.id) || botResult.embed || savedDraft;
          sendJson(res, 200, {
            ok: true,
            embed: finalRecord,
            deletedOld: Boolean(botResult.deletedOld),
            embeds: this.listEmbeds(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao enviar embed pelo bot.',
            embeds: this.listEmbeds(),
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/embeds/delete' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const embedId = String(body?.id || '').trim();
          const deleteDiscordMessage = Boolean(body?.deleteDiscordMessage);
          if (!EMBED_ID_RE.test(embedId)) {
            throw Object.assign(new Error('ID de embed inválido.'), { statusCode: 400 });
          }

          const existing = this.embedsMap.get(embedId);
          let deletedDiscordMessage = false;
          if (deleteDiscordMessage && existing?.lastDelivery?.messageId) {
            if (this.botSseClients.size > 0) {
              const botResult = await this.dispatchEmbedActionToBot({
                action: 'delete',
                embedId,
                deleteDiscordMessage: true,
              });
              deletedDiscordMessage = Boolean(botResult?.deletedDiscordMessage);
            } else if (existing.lastDelivery.webhookUrlUsed && existing.webhookUrl) {
              deletedDiscordMessage = await deleteMessageViaDirectWebhook(existing);
            }
          }

          this.deleteEmbedLocally(embedId);
          sendJson(res, 200, {
            ok: true,
            embedId,
            deletedDiscordMessage,
            embeds: this.listEmbeds(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao remover embed.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/scheduled-messages' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      sendJson(res, 200, {
        ok: true,
        scheduledMessages: this.listScheduledMessages(),
      });
      return true;
    }

    if (url.pathname === '/api/admin/bot/scheduled-messages' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then((body) => {
          const payload = body?.scheduledMessage || body;
          const record = this.upsertScheduledMessageFromAdmin(payload, session.email);
          sendJson(res, 200, {
            ok: true,
            scheduledMessage: record,
            scheduledMessages: this.listScheduledMessages(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao agendar mensagem.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/scheduled-messages/delete' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then((body) => {
          const sid = String(body?.id || body?.scheduledMessageId || '').trim();
          const removed = this.deleteScheduledMessageFromAdmin(sid);
          sendJson(res, 200, {
            ok: true,
            removed,
            scheduledMessageId: sid,
            scheduledMessages: this.listScheduledMessages(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao cancelar agendamento.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/scheduled-messages/close' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const sid = String(body?.id || body?.scheduledMessageId || '').trim();
          if (!EMBED_ID_RE.test(sid)) {
            throw Object.assign(new Error('ID de agendamento inválido.'), { statusCode: 400 });
          }

          const existing = this.scheduledMessagesMap.get(sid);
          if (!existing || existing.status !== 'ativa') {
            throw Object.assign(
              new Error('Apenas mensagens de Reaction Role com status ativo podem ser encerradas agora.'),
              { statusCode: 400 }
            );
          }

          const botResult = await this.dispatchBotJob('scheduled_action', {
            action: 'close_reaction_role',
            scheduledMessageId: sid,
            closedBy: `site:${session.email}`,
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu encerrar o Reaction Role.',
            });
            return;
          }

          const nowIso = new Date().toISOString();
          if (botResult.scheduledMessages && typeof botResult.scheduledMessages === 'object') {
            this.mergeScheduledMessagesState(botResult.scheduledMessages);
          } else if (botResult.scheduledMessage && typeof botResult.scheduledMessage === 'object') {
            const normClosed = sanitizeScheduledMessageRecord(
              botResult.scheduledMessage,
              existing
            );
            this.scheduledMessagesMap.set(normClosed.id, normClosed);
          }
          this.saveToTempCache();
          this.broadcastToAdminSse({
            type: 'scheduled_messages_update',
            scheduledMessages: this.listScheduledMessages(),
            botStatus: this.getBotStatus(),
            serverTime: nowIso,
          });

          sendJson(res, 200, {
            ok: true,
            scheduledMessage: botResult.scheduledMessage || this.scheduledMessagesMap.get(sid) || null,
            scheduledMessages: this.listScheduledMessages(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao encerrar Reaction Role.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/webhooks' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      sendJson(res, 200, { ok: true, webhooks: this.listWebhooks() });
      return true;
    }

    if (url.pathname === '/api/admin/bot/webhooks' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then((body) => {
          const record = this.upsertWebhookFromAdmin(body?.webhook || body, session.email);
          sendJson(res, 200, {
            ok: true,
            webhook: record,
            webhooks: this.listWebhooks(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao salvar webhook.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/webhooks/batch' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then((body) => {
          const items = Array.isArray(body?.webhooks) ? body.webhooks : body;
          const savedWebhooks = this.upsertWebhooksBatchFromAdmin(items, session.email);
          sendJson(res, 200, {
            ok: true,
            savedCount: savedWebhooks.length,
            savedWebhooks,
            webhooks: this.listWebhooks(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao salvar webhooks em lote.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/webhooks/delete' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then((body) => {
          const id = String(body?.id || '').trim();
          this.deleteWebhookLocally(id);
          sendJson(res, 200, {
            ok: true,
            id,
            webhooks: this.listWebhooks(),
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao remover webhook.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/welcome/test' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const rawChannel = body?.channelId ? String(body.channelId).trim() : '';
          const fallbackChannel = this.fields['settings.welcomeChannelId']?.value || '';
          const targetChannel = SNOWFLAKE_RE.test(rawChannel)
            ? rawChannel
            : SNOWFLAKE_RE.test(String(fallbackChannel))
              ? String(fallbackChannel)
              : null;

          if (!targetChannel) {
            throw Object.assign(
              new Error('Selecione um canal de boas-vindas válido para enviar o teste.'),
              { statusCode: 400 }
            );
          }

          const description =
            typeof body?.description === 'string' && body.description.trim()
              ? body.description.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 3500)
              : this.fields['settings.welcomeMessage']?.value || DEFAULT_WELCOME_DESCRIPTION;

          const botResult = await this.dispatchBotJob('welcome_test', {
            channelId: targetChannel,
            description,
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu enviar o teste de boas-vindas.',
            });
            return;
          }

          sendJson(res, 200, {
            ok: true,
            channelId: botResult.channelId || targetChannel,
            channelName: botResult.channelName || null,
            messageId: botResult.messageId || null,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao enviar mensagem de teste de boas-vindas.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/quiz/questions' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      sendJson(res, 200, { ok: true, quizQuestions: this.quizQuestions });
      return true;
    }

    if (url.pathname === '/api/admin/bot/quiz/questions' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const rawQ = body?.question && typeof body.question === 'object' ? body.question : body;
          const sanitized = sanitizeQuizQuestionInput(rawQ);
          const originalId =
            typeof body?.originalId === 'string' && body.originalId.trim()
              ? body.originalId.trim().slice(0, 48)
              : null;

          const botResult = await this.dispatchBotJob('quiz_action', {
            action: 'upsert',
            originalId,
            question: sanitized,
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu salvar a pergunta do quiz.',
            });
            return;
          }

          if (Array.isArray(botResult.quizQuestions)) {
            this.quizQuestions = sanitizeQuizQuestions(botResult.quizQuestions);
            this.saveToTempCache();
          }

          sendJson(res, 200, {
            ok: true,
            question: botResult.question || sanitized,
            quizQuestions: this.quizQuestions,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao salvar pergunta do quiz.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/quiz/questions/delete' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const questionId = String(body?.id || body?.questionId || '').trim().slice(0, 48);
          if (!questionId) {
            throw Object.assign(new Error('ID da pergunta é obrigatório.'), { statusCode: 400 });
          }

          const botResult = await this.dispatchBotJob('quiz_action', {
            action: 'delete',
            questionId,
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu remover a pergunta do quiz.',
            });
            return;
          }

          if (Array.isArray(botResult.quizQuestions)) {
            this.quizQuestions = sanitizeQuizQuestions(botResult.quizQuestions);
            this.saveToTempCache();
          }

          sendJson(res, 200, {
            ok: true,
            deletedId: botResult.deletedId || questionId,
            quizQuestions: this.quizQuestions,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao remover pergunta do quiz.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/tickets' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      sendJson(res, 200, {
        ok: true,
        tickets: this.tickets,
        categories: this.categories,
        roles: this.roles,
      });
      return true;
    }

    if (url.pathname === '/api/admin/bot/tickets/panel' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const nowIso = new Date().toISOString();
          const rawPanel = body?.panel && typeof body.panel === 'object' ? body.panel : body;
          const sanitizedPanel = sanitizeTicketPanel(
            {
              ...rawPanel,
              updatedAt: nowIso,
              updatedBy: `site:${session.email}`,
            },
            this.tickets?.panel
          );
          if (!sanitizedPanel.options || sanitizedPanel.options.length === 0) {
            throw Object.assign(new Error('Adicione pelo menos uma opção de ticket.'), {
              statusCode: 400,
            });
          }

          this.tickets = {
            ...this.tickets,
            panel: sanitizedPanel,
            updatedAt: nowIso,
          };
          this.saveToTempCache();

          this.broadcastToBotSse({
            type: 'tickets_update',
            ticketPanel: sanitizedPanel,
            serverTime: nowIso,
          });
          this.broadcastToAdminSse({
            type: 'tickets_update',
            tickets: this.tickets,
            botStatus: this.getBotStatus(),
            serverTime: nowIso,
          });

          if (this.botSseClients.size > 0) {
            try {
              const botResult = await this.dispatchBotJob('ticket_action', {
                action: 'save_panel',
                panel: sanitizedPanel,
                updatedBy: `site:${session.email}`,
              });
              if (botResult?.ok && botResult?.tickets) {
                this.tickets = sanitizeTicketsSnapshot(botResult.tickets, null);
                this.saveToTempCache();
              }
            } catch {
              // Já sincronizado via SSE e cache local
            }
          }

          sendJson(res, 200, {
            ok: true,
            panel: this.tickets.panel,
            tickets: this.tickets,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao salvar configuração de tickets.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/tickets/publish' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const nowIso = new Date().toISOString();
          const rawPanel = body?.panel && typeof body.panel === 'object' ? body.panel : this.tickets?.panel;
          const sanitizedPanel = sanitizeTicketPanel(
            {
              ...rawPanel,
              updatedAt: nowIso,
              updatedBy: `site:${session.email}`,
            },
            this.tickets?.panel
          );
          if (!sanitizedPanel.channelId) {
            throw Object.assign(
              new Error('Selecione o canal do Discord onde a mensagem de tickets será publicada.'),
              { statusCode: 400 }
            );
          }

          const botResult = await this.dispatchBotJob('ticket_action', {
            action: 'publish_panel',
            panel: sanitizedPanel,
            updatedBy: `site:${session.email}`,
            forceNew: Boolean(body?.forceNew),
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu publicar o painel de tickets.',
            });
            return;
          }

          if (botResult.tickets) {
            this.tickets = sanitizeTicketsSnapshot(botResult.tickets, null);
            this.saveToTempCache();
          }

          sendJson(res, 200, {
            ok: true,
            channelId: botResult.channelId || sanitizedPanel.channelId,
            channelName: botResult.channelName || null,
            messageId: botResult.messageId || null,
            tickets: this.tickets,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao publicar painel de tickets no Discord.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/tickets/close' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const ticketId = String(body?.ticketId || body?.id || '').trim().slice(0, 64);
          const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 200) : '';
          if (!ticketId) {
            throw Object.assign(new Error('ID do ticket é obrigatório.'), { statusCode: 400 });
          }

          const botResult = await this.dispatchBotJob('ticket_action', {
            action: 'close_ticket',
            ticketId,
            closedBy: session.name || session.email || 'Administrador',
            reason: reason || 'Fechado pelo painel administrativo',
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu fechar o ticket.',
            });
            return;
          }

          if (botResult.tickets) {
            this.tickets = sanitizeTicketsSnapshot(botResult.tickets, null);
            this.saveToTempCache();
          }

          sendJson(res, 200, {
            ok: true,
            ticket: botResult.ticket || null,
            channelName: botResult.channelName || null,
            tickets: this.tickets,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao fechar ticket.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/tickets/reopen' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const ticketId = String(body?.ticketId || body?.id || '').trim().slice(0, 64);
          if (!ticketId) {
            throw Object.assign(new Error('ID do ticket é obrigatório.'), { statusCode: 400 });
          }

          const botResult = await this.dispatchBotJob('ticket_action', {
            action: 'reopen_ticket',
            ticketId,
            reopenedBy: session.name || session.email || 'Administrador',
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu reabrir o ticket.',
            });
            return;
          }

          if (botResult.tickets) {
            this.tickets = sanitizeTicketsSnapshot(botResult.tickets, null);
            this.saveToTempCache();
          }

          sendJson(res, 200, {
            ok: true,
            ticket: botResult.ticket || null,
            channelName: botResult.channelName || null,
            tickets: this.tickets,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao reabrir ticket.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/tickets/delete' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const ticketId = String(body?.ticketId || body?.id || '').trim().slice(0, 64);
          const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 200) : '';
          if (!ticketId) {
            throw Object.assign(new Error('ID do ticket é obrigatório.'), { statusCode: 400 });
          }

          const botResult = await this.dispatchBotJob('ticket_action', {
            action: 'delete_ticket',
            ticketId,
            deletedBy: session.name || session.email || 'Administrador',
            reason: reason || 'Excluído pelo painel administrativo',
          });

          if (!botResult?.ok) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu excluir o canal do ticket.',
            });
            return;
          }

          if (botResult.tickets) {
            this.tickets = sanitizeTicketsSnapshot(botResult.tickets, null);
            this.saveToTempCache();
          }

          sendJson(res, 200, {
            ok: true,
            ticket: botResult.ticket || null,
            channelDeleted: Boolean(botResult.channelDeleted),
            tickets: this.tickets,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao excluir ticket.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/texts' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      sendJson(res, 200, { ok: true, botTexts: this.botTexts });
      return true;
    }

    if (url.pathname === '/api/admin/bot/texts' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const key = String(body?.key || '').trim().slice(0, 100);
          const value = typeof body?.value === 'string' ? body.value : null;
          if (!key) {
            throw Object.assign(new Error('Chave do texto é obrigatória.'), { statusCode: 400 });
          }
          const updatedBy = `site:${session.email}`;

          if (this.botSseClients.size > 0) {
            const botResult = await this.dispatchBotJob('text_action', {
              action: 'set',
              key,
              value,
              updatedBy,
            });
            if (!botResult?.ok) {
              sendJson(res, 400, {
                ok: false,
                error: botResult?.error || 'O MidiriBOT não conseguiu atualizar este texto.',
              });
              return;
            }
            if (botResult.botTexts) {
              this.botTexts = sanitizeBotTextsState(botResult.botTexts, {});
              this.saveToTempCache();
            }
            sendJson(res, 200, {
              ok: true,
              item: botResult.item || null,
              botTexts: this.botTexts,
            });
            return;
          }

          // Fallback offline: salva override LWW para sincronizar assim que o bot reconectar
          const nowIso = new Date().toISOString();
          const cleaned = value && value.trim() ? value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 4000) : null;
          const nextOverrides = {
            ...(this.botTexts?.overrides || {}),
            [key]: {
              value: cleaned,
              baseDefaultHash: '',
              updatedAt: nowIso,
              updatedBy,
            },
          };
          this.botTexts = sanitizeBotTextsState(
            { ...(this.botTexts || {}), overrides: nextOverrides },
            nextOverrides
          );
          this.saveToTempCache();
          this.broadcastToAdminSse({
            type: 'bot_texts_update',
            botTexts: this.botTexts,
            botStatus: this.getBotStatus(),
            serverTime: nowIso,
          });
          sendJson(res, 200, { ok: true, botTexts: this.botTexts });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao salvar texto do bot.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/texts/reset' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const key = String(body?.key || '').trim().slice(0, 100);
          if (!key) {
            throw Object.assign(new Error('Chave do texto é obrigatória.'), { statusCode: 400 });
          }
          const updatedBy = `site:${session.email}`;

          if (this.botSseClients.size > 0) {
            const botResult = await this.dispatchBotJob('text_action', {
              action: 'reset',
              key,
              updatedBy,
            });
            if (!botResult?.ok) {
              sendJson(res, 400, {
                ok: false,
                error: botResult?.error || 'O MidiriBOT não conseguiu restaurar este texto.',
              });
              return;
            }
            if (botResult.botTexts) {
              this.botTexts = sanitizeBotTextsState(botResult.botTexts, {});
              this.saveToTempCache();
            }
            sendJson(res, 200, {
              ok: true,
              item: botResult.item || null,
              botTexts: this.botTexts,
            });
            return;
          }

          const nowIso = new Date().toISOString();
          const nextOverrides = {
            ...(this.botTexts?.overrides || {}),
            [key]: {
              value: null,
              baseDefaultHash: '',
              updatedAt: nowIso,
              updatedBy,
            },
          };
          this.botTexts = sanitizeBotTextsState(
            { ...(this.botTexts || {}), overrides: nextOverrides },
            nextOverrides
          );
          this.saveToTempCache();
          this.broadcastToAdminSse({
            type: 'bot_texts_update',
            botTexts: this.botTexts,
            botStatus: this.getBotStatus(),
            serverTime: nowIso,
          });
          sendJson(res, 200, { ok: true, botTexts: this.botTexts });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao restaurar texto do bot.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/playtime/professions' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      const rawWs = (url.searchParams.get('weekStart') || '').trim();
      if (rawWs && !ISO_DATE_RE.test(rawWs)) {
        sendJson(res, 400, { ok: false, error: 'Parâmetro weekStart inválido (use AAAA-MM-DD).' });
        return true;
      }
      const weekStart = rawWs || null;
      const forceRefresh = url.searchParams.get('refresh') === '1';

      if (
        !forceRefresh &&
        (!weekStart || weekStart === this.playtimePayroll?.weekStart) &&
        ((this.playtimePayroll?.entries?.length || 0) > 0 || this.botSseClients.size === 0)
      ) {
        sendJson(res, 200, {
          ok: true,
          playtimePayroll: this.playtimePayroll,
          fromCache: true,
        });
        return true;
      }

      this.dispatchBotJob(
        'playtime_action',
        {
          action: 'refresh_professions_payroll',
          weekStart,
          forceSync: forceRefresh,
        },
        45000
      )
        .then((botResult) => {
          if (!botResult?.ok || !botResult.playtimePayroll) {
            sendJson(res, 400, {
              ok: false,
              error:
                botResult?.error ||
                'O MidiriBOT não conseguiu carregar o ranking de horas por profissão.',
            });
            return;
          }
          const snap = sanitizePlaytimePayroll(botResult.playtimePayroll);
          if (snap.isCurrentWeek || !this.playtimePayroll?.weekStart) {
            this.playtimePayroll = snap;
            this.saveToTempCache();
          }
          sendJson(res, 200, {
            ok: true,
            playtimePayroll: snap,
            fromCache: false,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao consultar top horas por profissão.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/playtime/professions/refresh' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .catch((err) => {
          if (err?.message === 'Corpo JSON vazio.') return {};
          throw err;
        })
        .then(async (body) => {
          const rawWs = typeof body?.weekStart === 'string' ? body.weekStart.trim() : '';
          if (rawWs && !ISO_DATE_RE.test(rawWs)) {
            throw Object.assign(new Error('Parâmetro weekStart inválido (use AAAA-MM-DD).'), {
              statusCode: 400,
            });
          }
          const botResult = await this.dispatchBotJob(
            'playtime_action',
            {
              action: 'refresh_professions_payroll',
              weekStart: rawWs || null,
              forceSync: body?.forceSync !== false,
            },
            45000
          );
          if (!botResult?.ok || !botResult.playtimePayroll) {
            sendJson(res, 400, {
              ok: false,
              error:
                botResult?.error ||
                'O MidiriBOT não conseguiu atualizar as horas jogadas pelo SFTP.',
            });
            return;
          }
          const snap = sanitizePlaytimePayroll(botResult.playtimePayroll);
          if (snap.isCurrentWeek || !this.playtimePayroll?.weekStart) {
            this.playtimePayroll = snap;
            this.saveToTempCache();
          }
          sendJson(res, 200, {
            ok: true,
            playtimePayroll: snap,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao atualizar top horas por profissão.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/points' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      const forceRefresh = url.searchParams.get('refresh') === '1';

      if (
        !forceRefresh &&
        ((this.pointsAdmin?.entries?.length || 0) > 0 || this.botSseClients.size === 0)
      ) {
        sendJson(res, 200, {
          ok: true,
          pointsAdmin: this.pointsAdmin,
          fromCache: true,
        });
        return true;
      }

      this.dispatchBotJob('points_action', { action: 'refresh_points' }, 20000)
        .then((botResult) => {
          if (!botResult?.ok || !botResult.pointsAdmin) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'Não foi possível consultar os pontos no MidiriBOT.',
            });
            return;
          }
          const snap = sanitizePointsAdminSnapshot(botResult.pointsAdmin);
          this.pointsAdmin = snap;
          this.saveToTempCache();
          this.broadcastToAdminSse({
            type: 'points_update',
            pointsAdmin: snap,
            botStatus: this.getBotStatus(),
            serverTime: new Date().toISOString(),
          });
          sendJson(res, 200, {
            ok: true,
            pointsAdmin: snap,
            fromCache: false,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao carregar pontos de chat.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/points/refresh' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      this.dispatchBotJob('points_action', { action: 'refresh_points' }, 20000)
        .then((botResult) => {
          if (!botResult?.ok || !botResult.pointsAdmin) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'Não foi possível atualizar os pontos no MidiriBOT.',
            });
            return;
          }
          const snap = sanitizePointsAdminSnapshot(botResult.pointsAdmin);
          this.pointsAdmin = snap;
          this.saveToTempCache();
          this.broadcastToAdminSse({
            type: 'points_update',
            pointsAdmin: snap,
            botStatus: this.getBotStatus(),
            serverTime: new Date().toISOString(),
          });
          sendJson(res, 200, {
            ok: true,
            pointsAdmin: snap,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao atualizar pontos de chat.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/points/chat' && req.method === 'POST') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      readJsonBody(req)
        .then(async (body) => {
          const userId = String(body?.userId || '').trim();
          if (!SNOWFLAKE_RE.test(userId)) {
            throw Object.assign(new Error('ID de usuário inválido.'), { statusCode: 400 });
          }

          const rawChatPoints = body?.chatPoints;
          if (
            typeof rawChatPoints !== 'number' ||
            !Number.isFinite(rawChatPoints) ||
            !Number.isInteger(rawChatPoints)
          ) {
            throw Object.assign(
              new Error('Informe um número inteiro válido para os pontos de chat.'),
              { statusCode: 400 }
            );
          }
          if (rawChatPoints < 0 || rawChatPoints > 1000000000) {
            throw Object.assign(
              new Error('Os pontos de chat devem estar entre 0 e 1.000.000.000.'),
              { statusCode: 400 }
            );
          }

          const botResult = await this.dispatchBotJob(
            'points_action',
            {
              action: 'set_chat_points',
              userId,
              chatPoints: rawChatPoints,
              updatedBy: `site:${session.email}`,
            },
            20000
          );

          if (!botResult?.ok || !botResult.pointsAdmin) {
            sendJson(res, 400, {
              ok: false,
              error: botResult?.error || 'O MidiriBOT não conseguiu salvar os pontos de chat.',
            });
            return;
          }

          const snap = sanitizePointsAdminSnapshot(botResult.pointsAdmin);
          this.pointsAdmin = snap;
          this.saveToTempCache();
          this.broadcastToAdminSse({
            type: 'points_update',
            pointsAdmin: snap,
            botStatus: this.getBotStatus(),
            serverTime: new Date().toISOString(),
          });

          sendJson(res, 200, {
            ok: true,
            entry: botResult.entry || null,
            pointsAdmin: snap,
          });
        })
        .catch((err) => {
          sendJson(res, err?.statusCode || 400, {
            ok: false,
            error: err?.message || 'Erro ao salvar pontos de chat.',
          });
        });
      return true;
    }

    if (url.pathname === '/api/admin/bot/stream' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;
      const releaseSse = adminSseLimiter.acquire(req, res);
      if (!releaseSse) return true;

      this.openSseStream(
        req,
        res,
        this.adminSseClients,
        {
          type: 'init',
          ...this.getAdminSnapshot(),
        },
        releaseSse
      );
      return true;
    }

    if (typeof next === 'function') {
      next();
    }
    return false;
  }
}

export const botConfigService = new BotConfigService();
