import { loadEnvConfig } from './envConfig.js';

const MIN_INTERVAL_MS = 60 * 1000; // Mínimo de segurança: 1 minuto
const DEFAULT_INTERVAL_MS = 14 * 60 * 1000; // 14 minutos

class KeepAliveService {
  constructor() {
    this.timer = null;
    this.started = false;
    this.lastPingAt = null;
    this.lastStatus = null;
  }

  resolveHealthUrl(rawBaseUrl) {
    if (!rawBaseUrl || typeof rawBaseUrl !== 'string') return null;
    const trimmed = rawBaseUrl.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(trimmed)) return null;
    // Evita rodar keep-alive apontando para localhost em ambiente de desenvolvimento
    if (/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(trimmed)) {
      return null;
    }
    if (trimmed.endsWith('/api/health')) return trimmed;
    return `${trimmed}/api/health`;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.scheduleNext();
  }

  stop() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.started = false;
  }

  scheduleNext() {
    const config = loadEnvConfig();
    const intervalMs = Math.max(
      MIN_INTERVAL_MS,
      Number(config.KEEP_ALIVE_INTERVAL_MS) || DEFAULT_INTERVAL_MS
    );

    this.timer = setTimeout(async () => {
      await this.pingOnce();
      if (this.started) {
        this.scheduleNext();
      }
    }, intervalMs);

    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  async pingOnce() {
    const config = loadEnvConfig();
    const url = this.resolveHealthUrl(config.KEEP_ALIVE_URL);
    if (!url) return;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { 'User-Agent': 'MidiriSMP-KeepAlive/1.0' },
        signal: controller.signal,
      });
      this.lastPingAt = new Date().toISOString();
      this.lastStatus = res.status;
    } catch {
      this.lastPingAt = new Date().toISOString();
      this.lastStatus = 'error';
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const keepAliveService = new KeepAliveService();
