import { loadEnvConfig } from './envConfig.js';

export function getClientIp(req) {
  const forwarded = String(req.headers?.['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  const raw = forwarded || String(req.socket?.remoteAddress || 'unknown').trim();
  return raw.replace(/^::ffff:/i, '') || 'unknown';
}

export function isHttpsRequest(req) {
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedProto === 'https') return true;
  if (req.socket?.encrypted) return true;
  const config = loadEnvConfig();
  if (/^https:\/\//i.test((config.GOOGLE_REDIRECT_URI || '').trim())) {
    const reqHost = String(req.headers?.host || '').trim().toLowerCase();
    try {
      const configuredHost = new URL(config.GOOGLE_REDIRECT_URI.trim()).host.toLowerCase();
      if (reqHost && reqHost === configuredHost) {
        return true;
      }
    } catch {
      // Ignora URL malformada
    }
  }
  return false;
}

export function applySecurityHeaders(req, res) {
  if (!res || typeof res.setHeader !== 'function') return;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

export function createRateLimiter({ windowMs, maxRequests, message }) {
  const buckets = new Map();
  const cleanupEveryMs = Math.max(windowMs, 60_000);

  const prune = (now = Date.now()) => {
    for (const [ip, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(ip);
      }
    }
  };

  const timer = setInterval(() => prune(Date.now()), cleanupEveryMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return {
    check(req, res) {
      const now = Date.now();
      if (buckets.size > 5000) {
        prune(now);
      }
      const ip = getClientIp(req);
      let entry = buckets.get(ip);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        buckets.set(ip, entry);
      }
      entry.count += 1;
      if (entry.count > maxRequests) {
        const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        res.writeHead(429, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Retry-After': String(retryAfterSec),
        });
        res.end(
          JSON.stringify({
            ok: false,
            error:
              message ||
              'Muitas requisições em pouco tempo. Aguarde alguns instantes e tente novamente.',
          })
        );
        return false;
      }
      return true;
    },
  };
}

export function createSseLimiter({ maxPerIp, maxGlobal }) {
  const countsByIp = new Map();
  let totalActive = 0;

  return {
    acquire(req, res) {
      const ip = getClientIp(req);
      const currentIpCount = countsByIp.get(ip) || 0;
      if (totalActive >= maxGlobal || currentIpCount >= maxPerIp) {
        res.writeHead(429, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'Limite de conexões em tempo real atingido. Tente novamente em instantes.',
          })
        );
        return null;
      }

      totalActive += 1;
      countsByIp.set(ip, currentIpCount + 1);

      let released = false;
      return () => {
        if (released) return;
        released = true;
        totalActive = Math.max(0, totalActive - 1);
        const remaining = (countsByIp.get(ip) || 0) - 1;
        if (remaining <= 0) {
          countsByIp.delete(ip);
        } else {
          countsByIp.set(ip, remaining);
        }
      };
    },
  };
}
