import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');
export const ENV_PATH = path.join(ROOT_DIR, '.env');
export const NICK_COLORS_PATH = path.join(__dirname, 'nickColors.json');

const BOOLEAN_KEYS = new Set([
  'SHOW_JOIN_LEAVE',
  'DISCORD_SHOW_DISCORD_USERS',
  'DISCORD_WEBHOOK_ONLY',
]);

const NUMBER_KEYS = new Set([
  'POLL_INTERVAL_MS',
  'STATUS_POLL_INTERVAL_MS',
  'MAX_HISTORY',
  'KEEP_ALIVE_INTERVAL_MS',
]);

function parseBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).trim().toLowerCase() !== 'false';
}

function parseNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

/**
 * Carrega as configurações do .env com recarregamento automático a cada chamada,
 * permitindo editar o .env sem reiniciar o servidor Node/Vite.
 */
export function loadEnvConfig() {
  const config = {
    // Discord / MC2Discord
    DISCORD_BOT_TOKEN: process.env.DISCORD_BOT_TOKEN || '',
    DISCORD_CHANNEL_ID: process.env.DISCORD_CHANNEL_ID || '',
    DISCORD_GUILD_ID: process.env.DISCORD_GUILD_ID || '',
    DISCORD_SHOW_DISCORD_USERS: parseBool(process.env.DISCORD_SHOW_DISCORD_USERS, true),
    DISCORD_WEBHOOK_ONLY: parseBool(process.env.DISCORD_WEBHOOK_ONLY, false),

    // Status do Servidor Minecraft (Online/Offline + Players)
    MC_SERVER_ADDRESS: process.env.MC_SERVER_ADDRESS || '',
    MC_SERVER_NAME: process.env.MC_SERVER_NAME || 'Midiri SMP',
    STATUS_POLL_INTERVAL_MS: parseNumber(process.env.STATUS_POLL_INTERVAL_MS, 15000),

    // Kinetic Host (Opcional: usado apenas para auto-detectar IP/porta e estado ligar/desligar)
    KINETIC_PANEL_URL: process.env.KINETIC_PANEL_URL || 'https://panel.kinetichosting.net',
    KINETIC_API_KEY: process.env.KINETIC_API_KEY || '',
    KINETIC_SERVER_ID: process.env.KINETIC_SERVER_ID || '',

    // Opções gerais do chat
    POLL_INTERVAL_MS: parseNumber(process.env.POLL_INTERVAL_MS, 3000),
    SHOW_JOIN_LEAVE: parseBool(process.env.SHOW_JOIN_LEAVE, true),
    MAX_HISTORY: parseNumber(process.env.MAX_HISTORY, 100),

    // Keep-Alive (Render define RENDER_EXTERNAL_URL automaticamente em produção)
    KEEP_ALIVE_URL: process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || '',
    KEEP_ALIVE_INTERVAL_MS: parseNumber(process.env.KEEP_ALIVE_INTERVAL_MS, 14 * 60 * 1000),

    // Sincronização de configurações com o MidiriBOT (Bearer token)
    BOT_SYNC_SECRET: process.env.BOT_SYNC_SECRET || '',

    // Autenticação Administrativa (Google OAuth2)
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || '',
    ADMIN_SESSION_SECRET: process.env.ADMIN_SESSION_SECRET || '',
    ADMIN_ALLOWED_EMAILS: process.env.ADMIN_ALLOWED_EMAILS || '',
  };

  if (fs.existsSync(ENV_PATH)) {
    try {
      const content = fs.readFileSync(ENV_PATH, 'utf-8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx === -1) continue;

        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();

        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }

        if (!(key in config)) continue;

        if (NUMBER_KEYS.has(key)) {
          config[key] = parseNumber(val, config[key]);
        } else if (BOOLEAN_KEYS.has(key)) {
          config[key] = parseBool(val, config[key]);
        } else {
          config[key] = val;
        }
      }
    } catch {
      // Ignora erro temporário de leitura enquanto o arquivo está sendo salvo
    }
  }

  config.KINETIC_PANEL_URL = config.KINETIC_PANEL_URL.replace(/\/+$/, '');
  return config;
}

/**
 * Carrega mapa opcional de cores fixas por nick (server/nickColors.json).
 * Formato esperado: { "players": { "Lu": "#ff79c6" }, "prefixes": { "Admin": "#ff5555" } }
 */
export function loadNickColorOverrides() {
  const empty = { players: {}, prefixes: {} };
  if (!fs.existsSync(NICK_COLORS_PATH)) return empty;

  try {
    const raw = JSON.parse(fs.readFileSync(NICK_COLORS_PATH, 'utf-8'));
    const players = {};
    const prefixes = {};

    const rawPlayers = raw?.players && typeof raw.players === 'object' ? raw.players : raw;
    if (rawPlayers && typeof rawPlayers === 'object') {
      for (const [key, val] of Object.entries(rawPlayers)) {
        if (key === 'players' || key === 'prefixes' || key === '_comentario') continue;
        if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
          players[key.toLowerCase()] = val.trim().toLowerCase();
        }
      }
    }

    if (raw?.prefixes && typeof raw.prefixes === 'object') {
      for (const [key, val] of Object.entries(raw.prefixes)) {
        if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
          prefixes[key.toLowerCase()] = val.trim().toLowerCase();
        }
      }
    }

    return { players, prefixes };
  } catch {
    return empty;
  }
}

export function isDiscordConfigured(config) {
  return Boolean(
    config.DISCORD_BOT_TOKEN &&
      config.DISCORD_CHANNEL_ID &&
      !config.DISCORD_BOT_TOKEN.includes('SEU_BOT_TOKEN') &&
      !config.DISCORD_CHANNEL_ID.includes('ID_DO_CANAL')
  );
}

export function isKineticConfigured(config) {
  return Boolean(
    config.KINETIC_API_KEY &&
      config.KINETIC_SERVER_ID &&
      !config.KINETIC_API_KEY.includes('SUA_API_KEY') &&
      !config.KINETIC_SERVER_ID.includes('ID_DO_SERVIDOR')
  );
}

export function parseAllowedAdminEmails(config = loadEnvConfig()) {
  const raw = typeof config?.ADMIN_ALLOWED_EMAILS === 'string' ? config.ADMIN_ALLOWED_EMAILS : '';
  if (!raw.trim()) return [];
  const seen = new Set();
  const emails = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const cleaned = part.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@') || cleaned.includes('seu_email')) continue;
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    emails.push(cleaned);
  }
  return emails;
}

export function isGoogleOAuthConfigured(config) {
  const clientId = (config.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (config.GOOGLE_CLIENT_SECRET || '').trim();
  return Boolean(
    clientId &&
      clientSecret &&
      !clientId.includes('SEU_GOOGLE_CLIENT_ID') &&
      !clientSecret.includes('SEU_GOOGLE_CLIENT_SECRET') &&
      parseAllowedAdminEmails(config).length > 0
  );
}

export function isBotSyncConfigured(config) {
  const secret = (config.BOT_SYNC_SECRET || '').trim();
  return Boolean(secret && !secret.includes('SEU_SEGREDO'));
}
