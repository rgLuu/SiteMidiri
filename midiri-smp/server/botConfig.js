import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adminAuthService } from './adminAuth.js';
import { isBotSyncConfigured, loadEnvConfig } from './envConfig.js';

const CACHE_FILE = path.join(os.tmpdir(), 'midiri-smp-bot-config.json');
const MAX_BODY_BYTES = 1024 * 1024;
const BOT_ONLINE_WINDOW_MS = 180 * 1000; // 3 minutos sem heartbeat -> considera offline se sem SSE
const SSE_HEARTBEAT_MS = 25 * 1000;
const SNOWFLAKE_RE = /^\d{15,22}$/;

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
    key: 'modules.points',
    kind: 'bool',
    category: 'modules',
    label: 'Sistema de Pontos e Call',
    description: 'Contagem de pontos por mensagens, horas em call e comandos /top, /rank e /topcall.',
    defaultValue: true,
  },
  {
    key: 'modules.welcome',
    kind: 'bool',
    category: 'modules',
    label: 'Boas-vindas Automáticas',
    description: 'Envia o embed oficial de boas-vindas quando novos membros entram no Discord.',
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
    key: 'modules.music',
    kind: 'bool',
    category: 'modules',
    label: 'Música',
    description: 'Reprodução de música em call, filas e playlists (/tocar, /fila, /playlists).',
    defaultValue: true,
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
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload muito grande (máx 256 KB).'), { statusCode: 413 }));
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
  for (const ch of rawChannels.slice(0, 150)) {
    if (!ch || typeof ch !== 'object') continue;
    const id = String(ch.id || '').trim();
    const name = String(ch.name || '').trim().slice(0, 64);
    if (!SNOWFLAKE_RE.test(id) || !name) continue;
    const category =
      typeof ch.category === 'string' && ch.category.trim()
        ? ch.category.trim().slice(0, 64)
        : null;
    out.push({ id, name, category });
  }
  return out;
}

function sanitizeAvatarUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 300);
  return null;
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
    this.punishments = sanitizePunishments(null);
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
      if (raw?.punishments && typeof raw.punishments === 'object') {
        this.punishments = sanitizePunishments(raw.punishments);
      }
      if (typeof raw?.lastSeenAt === 'string' && parseTimestampMs(raw.lastSeenAt) !== null) {
        this.lastSeenAt = raw.lastSeenAt;
      }
    } catch {
      // Ignora cache ausente ou corrompido
    }
  }

  saveToTempCache() {
    try {
      fs.writeFileSync(
        CACHE_FILE,
        JSON.stringify({
          fields: this.fields,
          botMeta: this.botMeta,
          channels: this.channels,
          punishments: this.punishments,
          lastSeenAt: this.lastSeenAt,
        }),
        'utf-8'
      );
    } catch {
      // Ignora erro de escrita em disco temporário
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
        error: 'BOT_SYNC_SECRET não configurado no servidor do site (.env ou Render).',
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

  getAdminSnapshot() {
    return {
      ok: true,
      schema: BOT_SETTING_SCHEMA,
      fields: this.fields,
      botStatus: this.getBotStatus(),
      channels: this.channels,
      punishments: this.punishments,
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

    const heartbeat = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
        clearInterval(heartbeat);
        clientSet.delete(res);
      }
    }, SSE_HEARTBEAT_MS);

    if (typeof heartbeat.unref === 'function') {
      heartbeat.unref();
    }

    req.on('close', () => {
      clearInterval(heartbeat);
      clientSet.delete(res);
      if (typeof onDisconnect === 'function') {
        onDisconnect();
      }
    });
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
          }

          if (body?.punishments && typeof body.punishments === 'object') {
            this.punishments = sanitizePunishments(body.punishments);
          }

          const { changedFromBot, changedFromServer } = this.mergeIncomingBotFields(body?.fields);
          this.saveToTempCache();

          this.broadcastToAdminSse({
            type: changedFromBot.length > 0 ? 'config_update' : 'bot_status',
            changedKeys: changedFromBot,
            fields: this.fields,
            botStatus: this.getBotStatus(),
            channels: this.channels,
            punishments: this.punishments,
            serverTime: nowIso,
          });

          sendJson(res, 200, {
            ok: true,
            fields: this.fields,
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

    if (url.pathname === '/api/bot/config/stream' && req.method === 'GET') {
      if (!this.verifyBotSecret(req, res)) return true;

      this.lastSeenAt = new Date().toISOString();
      this.openSseStream(
        req,
        res,
        this.botSseClients,
        {
          type: 'snapshot',
          fields: this.fields,
          serverTime: this.lastSeenAt,
        },
        () => {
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

    if (url.pathname === '/api/admin/bot/stream' && req.method === 'GET') {
      const session = adminAuthService.requireAdmin(req, res);
      if (!session) return true;

      this.openSseStream(req, res, this.adminSseClients, {
        type: 'init',
        ...this.getAdminSnapshot(),
      });
      return true;
    }

    if (typeof next === 'function') {
      next();
    }
    return false;
  }
}

export const botConfigService = new BotConfigService();
