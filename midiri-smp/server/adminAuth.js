import crypto from 'node:crypto';
import {
  isGoogleOAuthConfigured,
  loadEnvConfig,
  parseAllowedAdminEmails,
} from './envConfig.js';

/**
 * Os e-mails autorizados a acessar o painel administrativo são carregados
 * exclusivamente da variável de ambiente ADMIN_ALLOWED_EMAILS (.env / Render).
 * Se a variável estiver vazia ou ausente, nenhum usuário recebe acesso (fail-closed).
 */

const SESSION_COOKIE_NAME = 'midiri_admin_session';
const OAUTH_STATE_COOKIE_NAME = 'midiri_oauth_state';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 dias
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutos

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const GOOGLE_FETCH_TIMEOUT_MS = 10_000;
const STRICT_HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;
const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function safeStringEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function normalizeEmail(rawEmail) {
  if (typeof rawEmail !== 'string') return '';
  return rawEmail.trim().toLowerCase();
}

export function isAuthorizedAdminIdentity(email, emailVerified, config = loadEnvConfig()) {
  if (emailVerified !== true) return false;
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  const allowedEmails = parseAllowedAdminEmails(config);
  if (allowedEmails.length === 0) return false;
  let matched = false;
  for (const allowed of allowedEmails) {
    if (safeStringEquals(normalized, allowed)) {
      matched = true;
    }
  }
  return matched;
}

function getSigningKey(config) {
  const configuredSecret = (config.ADMIN_SESSION_SECRET || '').trim();
  if (configuredSecret && !configuredSecret.includes('SEU_SEGREDO')) {
    return crypto
      .createHash('sha256')
      .update(`midiri-admin-session-v1:${configuredSecret}`, 'utf-8')
      .digest();
  }

  const googleSecret = (config.GOOGLE_CLIENT_SECRET || '').trim();
  if (googleSecret && !googleSecret.includes('SEU_GOOGLE_CLIENT_SECRET')) {
    return crypto
      .createHash('sha256')
      .update(`midiri-admin-google-fallback-v1:${googleSecret}`, 'utf-8')
      .digest();
  }

  return EPHEMERAL_FALLBACK_KEY;
}

function signToken(payload, signingKey) {
  const body = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', signingKey).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token, signingKey) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [body, providedSig] = parts;
  if (!body || !providedSig) return null;

  const expectedSig = crypto.createHmac('sha256', signingKey).update(body).digest('base64url');
  if (!safeStringEquals(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const cookies = {};
  const header = req.headers?.cookie;
  if (typeof header !== 'string' || !header) return cookies;

  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function isSecureRequest(req) {
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedProto === 'https') return true;
  if (req.socket?.encrypted) return true;
  return false;
}

function serializeCookie(name, value, { maxAge, secure = false, httpOnly = true, sameSite = 'Lax', path = '/' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (typeof maxAge === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  }
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function clearCookie(name, secure) {
  return serializeCookie(name, '', { maxAge: 0, secure, httpOnly: true, sameSite: 'Lax', path: '/' });
}

function parseOriginSafe(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function getSafeRequestHost(req) {
  const host = String(req.headers?.host || '').trim();
  if (host && STRICT_HOST_RE.test(host)) {
    return host;
  }
  const fallbackPort = Number(process.env.PORT) || 3000;
  return `localhost:${fallbackPort}`;
}

function resolveRequestOrigin(req, config = loadEnvConfig()) {
  const redirectOrigin = parseOriginSafe(config?.GOOGLE_REDIRECT_URI);
  if (redirectOrigin) return redirectOrigin;

  const keepAliveOrigin = parseOriginSafe(config?.KEEP_ALIVE_URL);
  if (keepAliveOrigin) return keepAliveOrigin;

  const proto = isSecureRequest(req) ? 'https' : 'http';
  return `${proto}://${getSafeRequestHost(req)}`;
}

function resolveRedirectUri(req, config) {
  const configured = (config.GOOGLE_REDIRECT_URI || '').trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  return `${resolveRequestOrigin(req, config)}/api/auth/google/callback`;
}

function buildAllowedOrigins(req, config = loadEnvConfig()) {
  const allowed = new Set();
  const redirectOrigin = parseOriginSafe(config?.GOOGLE_REDIRECT_URI);
  if (redirectOrigin) allowed.add(redirectOrigin);

  const keepAliveOrigin = parseOriginSafe(config?.KEEP_ALIVE_URL);
  if (keepAliveOrigin) allowed.add(keepAliveOrigin);

  const reqHost = String(req.headers?.host || '').trim();
  if (reqHost && STRICT_HOST_RE.test(reqHost)) {
    allowed.add(`http://${reqHost}`);
    allowed.add(`https://${reqHost}`);
  }
  return allowed;
}

function decodeAndValidateGoogleIdToken(idToken, { expectedClientId, expectedNonce }) {
  if (typeof idToken !== 'string' || !expectedClientId || !expectedNonce) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[1]) return null;

  let claims;
  try {
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'));
  } catch {
    return null;
  }
  if (!claims || typeof claims !== 'object') return null;

  const iss = String(claims.iss || '');
  if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') {
    return null;
  }

  const audValid = Array.isArray(claims.aud)
    ? claims.aud.includes(expectedClientId) && claims.azp === expectedClientId
    : safeStringEquals(String(claims.aud || ''), expectedClientId);
  if (!audValid) return null;

  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now() - 30_000) {
    return null;
  }

  if (typeof claims.nonce !== 'string' || !safeStringEquals(claims.nonce, expectedNonce)) {
    return null;
  }

  if (claims.email_verified !== true || !normalizeEmail(claims.email)) {
    return null;
  }

  return claims;
}

function createPkcePair() {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

function sanitizeAvatarUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function sendRedirect(res, location, cookies = []) {
  const headers = {
    Location: location,
    'Cache-Control': 'no-store',
  };
  if (cookies.length > 0) {
    headers['Set-Cookie'] = cookies;
  }
  res.writeHead(302, headers);
  res.end();
}

class AdminAuthService {
  constructor() {
    this.serverStatusProvider = null;
    this.botStatusProvider = null;
    this.revokedTokens = new Map();
  }

  pruneRevokedTokens(now = Date.now()) {
    for (const [tokenId, expMs] of this.revokedTokens.entries()) {
      if (typeof expMs !== 'number' || expMs <= now) {
        this.revokedTokens.delete(tokenId);
      }
    }
  }

  isTokenRevoked(tokenId) {
    if (!tokenId) return false;
    this.pruneRevokedTokens();
    const expMs = this.revokedTokens.get(tokenId);
    return typeof expMs === 'number' && expMs > Date.now();
  }

  revokeSessionToken(req) {
    const config = loadEnvConfig();
    const cookies = parseCookies(req);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (!rawToken) return;

    const payload = verifyToken(rawToken, getSigningKey(config));
    const tokenId =
      payload && typeof payload.jti === 'string' && payload.jti
        ? payload.jti
        : crypto.createHash('sha256').update(rawToken).digest('hex');
    const expMs =
      payload && typeof payload.exp === 'number'
        ? payload.exp
        : Date.now() + SESSION_TTL_SECONDS * 1000;

    this.pruneRevokedTokens();
    this.revokedTokens.set(tokenId, expMs);
  }

  validateCsrfOrigin(req, res, config = loadEnvConfig()) {
    const allowed = buildAllowedOrigins(req, config);
    const rawOrigin = String(req.headers?.origin || '').trim();
    const rawReferer = String(req.headers?.referer || '').trim();
    const requestOrigin = parseOriginSafe(rawOrigin) || parseOriginSafe(rawReferer);

    if (!requestOrigin || !allowed.has(requestOrigin)) {
      sendJson(res, 403, {
        ok: false,
        error: 'Origem da requisição não autorizada (proteção CSRF).',
      });
      return false;
    }
    return true;
  }

  setServerStatusProvider(fn) {
    this.serverStatusProvider = fn;
  }

  setBotStatusProvider(fn) {
    this.botStatusProvider = fn;
  }

  /**
   * Valida o cookie de sessão e reafirma estritamente que o usuário está
   * na lista ADMIN_ALLOWED_EMAILS do .env com e-mail verificado pelo Google.
   */
  getAdminSession(req) {
    const config = loadEnvConfig();
    const cookies = parseCookies(req);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (!rawToken) return null;

    const payload = verifyToken(rawToken, getSigningKey(config));
    if (!payload) return null;

    const tokenId =
      typeof payload.jti === 'string' && payload.jti
        ? payload.jti
        : crypto.createHash('sha256').update(rawToken).digest('hex');
    if (this.isTokenRevoked(tokenId)) return null;

    if (payload.role !== 'admin') return null;
    const normalizedEmail = normalizeEmail(payload.email);
    if (!isAuthorizedAdminIdentity(normalizedEmail, payload.emailVerified, config)) {
      return null;
    }

    return {
      sub: typeof payload.sub === 'string' ? payload.sub : null,
      email: normalizedEmail,
      emailVerified: true,
      name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : 'Administrador',
      picture: sanitizeAvatarUrl(payload.picture),
      role: 'admin',
      isAdmin: true,
      issuedAt: typeof payload.iat === 'number' ? new Date(payload.iat).toISOString() : null,
      expiresAt: typeof payload.exp === 'number' ? new Date(payload.exp).toISOString() : null,
    };
  }

  /**
   * Guard reutilizável para todas as rotas administrativas presentes e futuras.
   */
  requireAdmin(req, res) {
    const config = loadEnvConfig();
    const session = this.getAdminSession(req);
    if (
      !session ||
      !session.isAdmin ||
      !isAuthorizedAdminIdentity(session.email, session.emailVerified, config)
    ) {
      sendJson(res, 403, {
        ok: false,
        error: 'Acesso negado. Apenas administradores autorizados podem acessar este recurso.',
      });
      return null;
    }

    const method = String(req.method || 'GET').toUpperCase();
    if (MUTATING_METHODS.has(method) && !this.validateCsrfOrigin(req, res, config)) {
      return null;
    }
    return session;
  }

  handleGoogleStart(req, res) {
    const config = loadEnvConfig();
    const secure = isSecureRequest(req);

    if (!isGoogleOAuthConfigured(config)) {
      sendRedirect(res, '/admin?error=not_configured', [clearCookie(OAUTH_STATE_COOKIE_NAME, secure)]);
      return;
    }

    const state = crypto.randomBytes(24).toString('base64url');
    const nonce = crypto.randomBytes(24).toString('base64url');
    const { codeVerifier, codeChallenge } = createPkcePair();
    const redirectUri = resolveRedirectUri(req, config);

    const stateToken = signToken(
      {
        state,
        nonce,
        codeVerifier,
        redirectUri,
        exp: Date.now() + OAUTH_STATE_TTL_SECONDS * 1000,
      },
      getSigningKey(config)
    );

    const authUrl = new URL(GOOGLE_AUTH_URL);
    authUrl.searchParams.set('client_id', config.GOOGLE_CLIENT_ID.trim());
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('nonce', nonce);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('prompt', 'select_account');

    sendRedirect(res, authUrl.toString(), [
      serializeCookie(OAUTH_STATE_COOKIE_NAME, stateToken, {
        maxAge: OAUTH_STATE_TTL_SECONDS,
        secure,
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
      }),
    ]);
  }

  async handleGoogleCallback(req, res, url) {
    const config = loadEnvConfig();
    const secure = isSecureRequest(req);
    const clearedStateCookie = clearCookie(OAUTH_STATE_COOKIE_NAME, secure);
    const clearedSessionCookie = clearCookie(SESSION_COOKIE_NAME, secure);

    if (!isGoogleOAuthConfigured(config)) {
      sendRedirect(res, '/admin?error=not_configured', [clearedStateCookie, clearedSessionCookie]);
      return;
    }

    const oauthError = url.searchParams.get('error');
    if (oauthError) {
      const errorCode = oauthError === 'access_denied' ? 'cancelled' : 'oauth_failed';
      sendRedirect(res, `/admin?error=${errorCode}`, [clearedStateCookie]);
      return;
    }

    const code = (url.searchParams.get('code') || '').trim();
    const returnedState = (url.searchParams.get('state') || '').trim();
    const cookies = parseCookies(req);
    const rawStateCookie = cookies[OAUTH_STATE_COOKIE_NAME];
    const signingKey = getSigningKey(config);
    const storedState = verifyToken(rawStateCookie, signingKey);

    if (
      !code ||
      !returnedState ||
      !storedState ||
      typeof storedState.state !== 'string' ||
      typeof storedState.nonce !== 'string' ||
      typeof storedState.codeVerifier !== 'string' ||
      !safeStringEquals(returnedState, storedState.state)
    ) {
      sendRedirect(res, '/admin?error=invalid_state', [clearedStateCookie, clearedSessionCookie]);
      return;
    }

    const redirectUri =
      typeof storedState.redirectUri === 'string' && storedState.redirectUri
        ? storedState.redirectUri
        : resolveRedirectUri(req, config);

    try {
      const tokenBody = new URLSearchParams({
        code,
        client_id: config.GOOGLE_CLIENT_ID.trim(),
        client_secret: config.GOOGLE_CLIENT_SECRET.trim(),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: storedState.codeVerifier,
      });

      const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: tokenBody.toString(),
        signal: AbortSignal.timeout(GOOGLE_FETCH_TIMEOUT_MS),
      });

      if (!tokenRes.ok) {
        sendRedirect(res, '/admin?error=oauth_failed', [clearedStateCookie, clearedSessionCookie]);
        return;
      }

      const tokenJson = await tokenRes.json();
      const accessToken = typeof tokenJson?.access_token === 'string' ? tokenJson.access_token : '';
      const idToken = typeof tokenJson?.id_token === 'string' ? tokenJson.id_token : '';
      const idClaims = decodeAndValidateGoogleIdToken(idToken, {
        expectedClientId: config.GOOGLE_CLIENT_ID.trim(),
        expectedNonce: storedState.nonce,
      });
      if (!accessToken || !idClaims) {
        sendRedirect(res, '/admin?error=oauth_failed', [clearedStateCookie, clearedSessionCookie]);
        return;
      }

      const userinfoRes = await fetch(GOOGLE_USERINFO_URL, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(GOOGLE_FETCH_TIMEOUT_MS),
      });

      if (!userinfoRes.ok) {
        sendRedirect(res, '/admin?error=oauth_failed', [clearedStateCookie, clearedSessionCookie]);
        return;
      }

      const profile = await userinfoRes.json();
      const email = normalizeEmail(profile?.email);
      const emailVerified = profile?.email_verified === true && idClaims.email_verified === true;
      const idEmail = normalizeEmail(idClaims.email);
      const subMatches =
        typeof idClaims.sub !== 'string' ||
        typeof profile?.sub !== 'string' ||
        safeStringEquals(idClaims.sub, profile.sub);

      // Bloqueio estrito: somente e-mails verificados presentes em ADMIN_ALLOWED_EMAILS podem entrar
      if (
        !safeStringEquals(email, idEmail) ||
        !subMatches ||
        !isAuthorizedAdminIdentity(email, emailVerified, config)
      ) {
        sendRedirect(res, '/admin?error=unauthorized', [clearedStateCookie, clearedSessionCookie]);
        return;
      }

      const now = Date.now();
      const sessionPayload = {
        jti: crypto.randomUUID(),
        sub: typeof profile?.sub === 'string' ? profile.sub : '',
        email,
        emailVerified: true,
        name:
          typeof profile?.name === 'string' && profile.name.trim()
            ? profile.name.trim().slice(0, 80)
            : 'Administrador',
        picture: sanitizeAvatarUrl(profile?.picture),
        role: 'admin',
        iat: now,
        exp: now + SESSION_TTL_SECONDS * 1000,
      };

      const sessionToken = signToken(sessionPayload, signingKey);
      const sessionCookie = serializeCookie(SESSION_COOKIE_NAME, sessionToken, {
        maxAge: SESSION_TTL_SECONDS,
        secure,
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
      });

      sendRedirect(res, '/admin', [clearedStateCookie, sessionCookie]);
    } catch {
      sendRedirect(res, '/admin?error=oauth_failed', [clearedStateCookie, clearedSessionCookie]);
    }
  }

  handleAuthRequest(req, res, next) {
    const url = new URL(req.url || '/', 'http://localhost');

    if (url.pathname === '/api/auth/me' && req.method === 'GET') {
      const config = loadEnvConfig();
      const configured = isGoogleOAuthConfigured(config);
      const session = this.getAdminSession(req);

      if (!session) {
        sendJson(res, 200, {
          configured,
          authenticated: false,
          isAdmin: false,
          user: null,
        });
        return true;
      }

      sendJson(res, 200, {
        configured,
        authenticated: true,
        isAdmin: true,
        user: {
          email: session.email,
          name: session.name,
          picture: session.picture,
          role: session.role,
          issuedAt: session.issuedAt,
          expiresAt: session.expiresAt,
        },
      });
      return true;
    }

    if (url.pathname === '/api/auth/google' && req.method === 'GET') {
      this.handleGoogleStart(req, res);
      return true;
    }

    if (url.pathname === '/api/auth/google/callback' && req.method === 'GET') {
      this.handleGoogleCallback(req, res, url);
      return true;
    }

    if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
      if (!this.validateCsrfOrigin(req, res)) {
        return true;
      }
      this.revokeSessionToken(req);
      const secure = isSecureRequest(req);
      sendJson(
        res,
        200,
        { ok: true },
        {
          'Set-Cookie': [
            clearCookie(SESSION_COOKIE_NAME, secure),
            clearCookie(OAUTH_STATE_COOKIE_NAME, secure),
          ],
        }
      );
      return true;
    }

    if (typeof next === 'function') {
      next();
    }
    return false;
  }

  handleAdminRequest(req, res, next) {
    const url = new URL(req.url || '/', 'http://localhost');

    if (url.pathname === '/api/admin/overview' && req.method === 'GET') {
      const session = this.requireAdmin(req, res);
      if (!session) return true;

      const serverStatus =
        typeof this.serverStatusProvider === 'function' ? this.serverStatusProvider() : null;
      const botStatus =
        typeof this.botStatusProvider === 'function' ? this.botStatusProvider() : null;

      sendJson(res, 200, {
        ok: true,
        admin: {
          name: session.name,
          email: session.email,
          picture: session.picture,
          role: session.role,
          issuedAt: session.issuedAt,
          expiresAt: session.expiresAt,
        },
        site: {
          uptimeSec: Math.floor(process.uptime()),
        },
        bot: botStatus || {
          integrationReady: true,
          secretConfigured: false,
          connected: false,
          sseConnected: false,
          lastSeenAt: null,
          botTag: null,
          guildCount: 0,
          guildName: null,
        },
        minecraft: {
          online: Boolean(serverStatus?.online),
          state: serverStatus?.state || 'verificando',
          playersOnline: Number(serverStatus?.playersOnline || 0),
          playersMax: Number(serverStatus?.playersMax || 0),
        },
      });
      return true;
    }

    if (typeof next === 'function') {
      next();
    }
    return false;
  }
}

export const adminAuthService = new AdminAuthService();
