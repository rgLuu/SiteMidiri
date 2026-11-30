import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnvConfig } from './envConfig.js';

const CACHE_FILE = path.join(os.tmpdir(), 'midiri-smp-bot-stats.json');
const MAX_BODY_BYTES = 256 * 1024; // 256 KB
const MAX_TOP_ITEMS = 50;

function safeSecretEquals(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided), 'utf-8');
  const b = Buffer.from(String(expected), 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeHexColor(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed.toLowerCase()}`;
  return null;
}

function sanitizeUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

/**
 * Normaliza o payload enviado pelo bot em Python (suporta camelCase e snake_case).
 */
export function normalizeBotStatsPayload(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    throw new Error('O corpo da requisição deve ser um objeto JSON válido.');
  }

  const rawList = rawPayload.topMessages ?? rawPayload.top_messages ?? rawPayload.ranking;
  if (!Array.isArray(rawList)) {
    throw new Error('Campo "topMessages" (array) é obrigatório.');
  }

  const normalizedItems = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rawName = item.name ?? item.displayName ?? item.display_name ?? item.username ?? item.nick;
    const rawCount = item.messages ?? item.count ?? item.messageCount ?? item.message_count;

    const name = typeof rawName === 'string' ? rawName.trim().slice(0, 48) : '';
    const messages = Number(rawCount);

    if (!name || !Number.isFinite(messages) || messages < 0) continue;

    normalizedItems.push({
      userId: item.userId || item.user_id ? String(item.userId ?? item.user_id).slice(0, 32) : null,
      name,
      messages: Math.floor(messages),
      color: sanitizeHexColor(item.color),
      avatar: sanitizeUrl(item.avatar ?? item.avatarUrl ?? item.avatar_url),
      position: Number.isInteger(item.position) && item.position > 0 ? item.position : null,
    });
  }

  normalizedItems.sort((a, b) => b.messages - a.messages);

  const topMessages = normalizedItems.slice(0, MAX_TOP_ITEMS).map((entry, idx) => ({
    ...entry,
    position: entry.position ?? idx + 1,
  }));

  const rawTotal = rawPayload.totalMessages ?? rawPayload.total_messages;
  const parsedTotal = Number(rawTotal);
  const totalMessages =
    Number.isFinite(parsedTotal) && parsedTotal >= 0
      ? Math.floor(parsedTotal)
      : topMessages.reduce((sum, item) => sum + item.messages, 0);

  const rawPeriod = rawPayload.periodLabel ?? rawPayload.period_label ?? rawPayload.period;
  const periodLabel =
    typeof rawPeriod === 'string' && rawPeriod.trim()
      ? rawPeriod.trim().slice(0, 40)
      : 'Geral';

  const rawUpdatedAt = rawPayload.updatedAt ?? rawPayload.updated_at;
  const parsedDate = rawUpdatedAt ? new Date(rawUpdatedAt) : new Date();
  const updatedAt = Number.isNaN(parsedDate.getTime())
    ? new Date().toISOString()
    : parsedDate.toISOString();

  return {
    synced: true,
    topMessages,
    totalMessages,
    periodLabel,
    updatedAt,
  };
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

class BotStatsService {
  constructor() {
    this.listeners = new Set();
    this.stats = {
      synced: false,
      topMessages: [],
      totalMessages: 0,
      periodLabel: 'Geral',
      updatedAt: null,
    };
    this.loadFromTempCache();
  }

  loadFromTempCache() {
    try {
      if (!fs.existsSync(CACHE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
      if (raw && Array.isArray(raw.topMessages)) {
        this.stats = normalizeBotStatsPayload(raw);
      }
    } catch {
      // Ignora cache ausente ou inválido
    }
  }

  saveToTempCache() {
    try {
      fs.writeFileSync(CACHE_FILE, JSON.stringify(this.stats), 'utf-8');
    } catch {
      // Ignora erro de escrita em disco temporário
    }
  }

  getStats() {
    return this.stats;
  }

  onUpdate(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  applyStats(rawPayload) {
    const normalized = normalizeBotStatsPayload(rawPayload);
    this.stats = normalized;
    this.saveToTempCache();

    for (const fn of this.listeners) {
      try {
        fn(this.stats);
      } catch {
        // Ignora erros de ouvintes
      }
    }
    return this.stats;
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

  handleRequest(req, res, next) {
    const url = new URL(req.url || '/', 'http://localhost');

    if (url.pathname === '/api/bot/stats' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(JSON.stringify(this.stats));
      return true;
    }

    if (url.pathname === '/api/bot/sync' && req.method === 'POST') {
      const config = loadEnvConfig();
      const envSecret = (process.env.BOT_SYNC_SECRET || '').trim();
      const fileSecret = (config.BOT_SYNC_SECRET || '').trim();
      const expectedSecret =
        fileSecret && !fileSecret.includes('SEU_SEGREDO') ? fileSecret : envSecret;

      if (!expectedSecret || expectedSecret.includes('SEU_SEGREDO')) {
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'BOT_SYNC_SECRET não configurado no servidor (.env ou Render).',
          })
        );
        return true;
      }

      const providedSecret = this.extractProvidedSecret(req);
      if (!safeSecretEquals(providedSecret, expectedSecret)) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Token de sincronização inválido.' }));
        return true;
      }

      readJsonBody(req)
        .then((body) => {
          const saved = this.applyStats(body);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              ok: true,
              received: saved.topMessages.length,
              updatedAt: saved.updatedAt,
            })
          );
        })
        .catch((err) => {
          const status = err?.statusCode || 400;
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Erro ao processar payload.' }));
        });

      return true;
    }

    if (typeof next === 'function') {
      next();
    }
    return false;
  }
}

export const botStatsService = new BotStatsService();
