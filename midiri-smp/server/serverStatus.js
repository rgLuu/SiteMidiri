import dns from 'node:dns/promises';
import net from 'node:net';
import {
  isKineticConfigured,
  loadEnvConfig,
} from './envConfig.js';
import { createSseLimiter } from './httpSecurity.js';
import { stripFormatting } from './mcColors.js';

const statusSseLimiter = createSseLimiter({ maxPerIp: 6, maxGlobal: 200 });

// =========================================================
// PROTOCOLO MINECRAFT SERVER LIST PING (SLP 1.7+ / 1.20.1)
// =========================================================

export function writeVarInt(value) {
  const bytes = [];
  let v = value >>> 0;
  do {
    let temp = v & 0x7f;
    v >>>= 7;
    if (v !== 0) temp |= 0x80;
    bytes.push(temp);
  } while (v !== 0);
  return Buffer.from(bytes);
}

export function readVarInt(buffer, offset = 0) {
  let numRead = 0;
  let result = 0;
  let read;

  do {
    if (offset + numRead >= buffer.length) {
      return null; // Ainda incompleto, aguardar mais bytes do socket
    }
    read = buffer[offset + numRead];
    const value = read & 0x7f;
    result |= value << (7 * numRead);
    numRead++;
    if (numRead > 5) {
      throw new Error('VarInt muito grande');
    }
  } while ((read & 0x80) !== 0);

  return { value: result, bytesRead: numRead };
}

function buildPacket(packetId, payloadBuffers) {
  const idBuf = writeVarInt(packetId);
  const body = Buffer.concat([idBuf, ...payloadBuffers]);
  const lengthBuf = writeVarInt(body.length);
  return Buffer.concat([lengthBuf, body]);
}

function writeMcString(str) {
  const strBuf = Buffer.from(str, 'utf-8');
  return Buffer.concat([writeVarInt(strBuf.length), strBuf]);
}

function flattenMinecraftComponent(comp) {
  if (!comp) return '';
  if (typeof comp === 'string') return stripFormatting(comp);
  if (Array.isArray(comp)) {
    return comp.map((item) => flattenMinecraftComponent(item)).join('');
  }
  if (typeof comp === 'object') {
    let out = typeof comp.text === 'string' ? stripFormatting(comp.text) : '';
    if (Array.isArray(comp.extra)) {
      out += comp.extra.map((child) => flattenMinecraftComponent(child)).join('');
    }
    return out;
  }
  return '';
}

export function parseServerAddress(rawAddress) {
  if (!rawAddress || typeof rawAddress !== 'string') return null;
  const cleaned = rawAddress
    .trim()
    .replace(/^minecraft:\/\//i, '')
    .replace(/\/.*$/, '');
  if (!cleaned) return null;

  // Suporta IPv4/domínio com ou sem porta (ex: "play.midiri.com" ou "1.2.3.4:25565")
  const lastColon = cleaned.lastIndexOf(':');
  if (lastColon !== -1 && cleaned.indexOf(':') === lastColon) {
    const host = cleaned.slice(0, lastColon).trim();
    const port = Number(cleaned.slice(lastColon + 1).trim());
    if (host && Number.isInteger(port) && port > 0 && port <= 65535) {
      return { host, port, hasExplicitPort: true, display: `${host}:${port}` };
    }
  }

  return { host: cleaned, port: 25565, hasExplicitPort: false, display: cleaned };
}

/**
 * Executa um Minecraft Server List Ping (TCP) nativo com suporte a SRV records.
 */
export async function pingMinecraftServer(rawAddress, timeoutMs = 4500) {
  const parsedAddr = parseServerAddress(rawAddress);
  if (!parsedAddr) {
    throw new Error('Endereço do servidor Minecraft inválido.');
  }

  let connectHost = parsedAddr.host;
  let connectPort = parsedAddr.port;

  // Resolve registro DNS SRV (_minecraft._tcp.<dominio>) se a porta não foi informada
  if (!parsedAddr.hasExplicitPort && !net.isIP(connectHost)) {
    try {
      const records = await dns.resolveSrv(`_minecraft._tcp.${connectHost}`);
      if (records && records.length > 0) {
        records.sort((a, b) => a.priority - b.priority || b.weight - a.weight);
        connectHost = records[0].name;
        connectPort = records[0].port;
      }
    } catch {
      // Sem registro SRV; segue com host e porta 25565
    }
  }

  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    let settled = false;
    let buffer = Buffer.alloc(0);

    const socket = net.createConnection({ host: connectHost, port: connectPort });

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(err);
    };

    const finishSuccess = (data) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(data);
    };

    socket.setTimeout(timeoutMs);

    socket.on('timeout', () => {
      finishError(new Error('Tempo limite excedido ao pingar servidor Minecraft.'));
    });

    socket.on('error', (err) => {
      finishError(err);
    });

    socket.on('connect', () => {
      // 1) Handshake Packet (0x00) -> protocol 763 (1.20.1), next state 1 (Status)
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(connectPort, 0);

      const handshake = buildPacket(0x00, [
        writeVarInt(763),
        writeMcString(connectHost),
        portBuf,
        writeVarInt(1),
      ]);

      // 2) Status Request Packet (0x00)
      const statusRequest = buildPacket(0x00, []);

      socket.write(Buffer.concat([handshake, statusRequest]));
    });

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);

      try {
        const packetLen = readVarInt(buffer, 0);
        if (!packetLen) return;

        const totalExpected = packetLen.bytesRead + packetLen.value;
        if (buffer.length < totalExpected) return;

        let offset = packetLen.bytesRead;
        const packetId = readVarInt(buffer, offset);
        if (!packetId) return;
        offset += packetId.bytesRead;

        if (packetId.value !== 0x00) {
          finishError(new Error(`Packet ID inesperado: ${packetId.value}`));
          return;
        }

        const jsonLen = readVarInt(buffer, offset);
        if (!jsonLen) return;
        offset += jsonLen.bytesRead;

        const jsonStr = buffer.subarray(offset, offset + jsonLen.value).toString('utf-8');
        const payload = JSON.parse(jsonStr);
        const latencyMs = Date.now() - startTime;

        const rawSample = Array.isArray(payload?.players?.sample) ? payload.players.sample : [];
        const playerList = rawSample
          .map((p) => ({
            name: stripFormatting(p?.name || '').trim(),
            id: p?.id || null,
          }))
          .filter(
            (p) =>
              p.name &&
              p.name !== 'Anonymous Player' &&
              /^[A-Za-z0-9_]{2,16}$/.test(p.name)
          );

        finishSuccess({
          online: true,
          state: 'online',
          playersOnline: Number(payload?.players?.online) || 0,
          playersMax: Number(payload?.players?.max) || 0,
          playerList,
          version: stripFormatting(payload?.version?.name || '').trim() || null,
          motd: flattenMinecraftComponent(payload?.description).trim() || null,
          latencyMs,
          source: 'slp',
        });
      } catch (err) {
        finishError(err);
      }
    });
  });
}

/**
 * Fallback via API pública mcsrvstat.us caso a porta TCP direta esteja bloqueada.
 */
async function pingViaMcSrvStat(address) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://api.mcsrvstat.us/3/${encodeURIComponent(address)}`,
      {
        headers: { 'User-Agent': 'MidiriSMP-WebStatus/2.0' },
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data.online !== 'boolean') return null;

    if (!data.online) {
      return {
        online: false,
        state: 'offline',
        playersOnline: 0,
        playersMax: Number(data?.players?.max) || 0,
        playerList: [],
        version: null,
        motd: null,
        latencyMs: null,
        source: 'mcsrvstat',
      };
    }

    const rawList = Array.isArray(data?.players?.list) ? data.players.list : [];
    const playerList = rawList
      .map((p) => ({
        name: typeof p === 'string' ? stripFormatting(p).trim() : stripFormatting(p?.name || '').trim(),
        id: typeof p === 'object' ? p?.uuid || null : null,
      }))
      .filter((p) => p.name && /^[A-Za-z0-9_]{2,16}$/.test(p.name));

    return {
      online: true,
      state: 'online',
      playersOnline: Number(data?.players?.online) || 0,
      playersMax: Number(data?.players?.max) || 0,
      playerList,
      version: stripFormatting(data?.version || '').trim() || null,
      motd: Array.isArray(data?.motd?.clean) ? data.motd.clean.join(' ').trim() : null,
      latencyMs: null,
      source: 'mcsrvstat',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Faz o parse da contagem de jogadores a partir do tópico do canal do MC2Discord
 * (ex: "Online: 4/20 players", "Jogadores: 4 / 20", "Players: 4 de 20").
 */
export function parseTopicPlayerCount(topic) {
  if (!topic || typeof topic !== 'string') return null;
  const clean = stripFormatting(topic);

  const ratioMatch = clean.match(
    /(?:players?|jogadores?|online)?\s*:?\s*(\d{1,4})\s*(?:\/|de)\s*(\d{1,4})/i
  );
  if (ratioMatch) {
    const online = Number(ratioMatch[1]);
    const max = Number(ratioMatch[2]);
    if (Number.isFinite(online) && Number.isFinite(max) && max > 0 && online <= max) {
      return { playersOnline: online, playersMax: max };
    }
  }

  return null;
}

// =========================================================
// SERVIÇO DE STATUS DO SERVIDOR & QUANTIDADE DE PLAYERS
// =========================================================

class ServerStatusService {
  constructor() {
    this.started = false;
    this.timer = null;
    this.clients = new Set();
    this.listeners = new Set();

    // Auto-descoberta de endereço via Kinetic Host
    this.discoveredAddress = null;
    this.discoveredForKey = '';

    // Dicas opcionais vindas do MC2Discord (tópico do canal e mensagens start/stop)
    this.topicHint = null;
    this.discordLifecycleHint = null;

    this.status = {
      online: false,
      state: 'verificando', // 'online' | 'offline' | 'starting' | 'stopping' | 'verificando'
      playersOnline: 0,
      playersMax: 0,
      playerList: [],
      version: null,
      motd: null,
      latencyMs: null,
      address: null,
      serverName: 'Midiri SMP',
      source: 'none', // 'slp' | 'mcsrvstat' | 'kinetic' | 'mc2discord' | 'simulacao' | 'none'
      simulated: false,
      lastChecked: null,
      error: null,
    };
  }

  getStatus() {
    return this.status;
  }

  onUpdate(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  applyDiscordTopic(topic) {
    const parsed = parseTopicPlayerCount(topic);
    if (parsed) {
      this.topicHint = parsed;
      if (this.status.source === 'mc2discord' || this.status.source === 'simulacao' || this.status.source === 'none') {
        this.updateStatus({
          online: this.discordLifecycleHint !== 'offline',
          state: this.discordLifecycleHint === 'offline' ? 'offline' : 'online',
          playersOnline: parsed.playersOnline,
          playersMax: parsed.playersMax,
          source: 'mc2discord',
          simulated: false,
          error: null,
        });
      }
    }
  }

  applyDiscordLifecycle(lifecycle) {
    this.discordLifecycleHint = lifecycle;
    if (lifecycle === 'offline') {
      this.updateStatus({
        online: false,
        state: 'offline',
        playersOnline: 0,
        playerList: [],
      });
    } else if (lifecycle === 'online') {
      // Dispara nova checagem imediata quando o MC2Discord anuncia que o servidor ligou
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.tick(), 1500);
      }
    }
  }

  updateStatus(partial) {
    const next = {
      ...this.status,
      ...partial,
      lastChecked: new Date().toISOString(),
    };

    const prevKey = JSON.stringify({
      online: this.status.online,
      state: this.status.state,
      playersOnline: this.status.playersOnline,
      playersMax: this.status.playersMax,
      playerList: this.status.playerList,
      version: this.status.version,
      address: this.status.address,
      source: this.status.source,
      simulated: this.status.simulated,
      error: this.status.error,
    });

    const nextKey = JSON.stringify({
      online: next.online,
      state: next.state,
      playersOnline: next.playersOnline,
      playersMax: next.playersMax,
      playerList: next.playerList,
      version: next.version,
      address: next.address,
      source: next.source,
      simulated: next.simulated,
      error: next.error,
    });

    this.status = next;

    if (prevKey !== nextKey) {
      this.broadcast(this.status);
      for (const fn of this.listeners) {
        try {
          fn(this.status);
        } catch {
          // Ignora erros de ouvintes
        }
      }
    }
  }

  broadcast(statusPayload) {
    const data = `data: ${JSON.stringify({ type: 'server_status', serverStatus: statusPayload })}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(data);
      } catch {
        this.clients.delete(res);
      }
    }
  }

  async discoverKineticAddress(config) {
    if (!isKineticConfigured(config)) return null;

    const key = `${config.KINETIC_PANEL_URL}|${config.KINETIC_SERVER_ID}|${config.KINETIC_API_KEY}`;
    if (this.discoveredForKey === key && this.discoveredAddress) {
      return this.discoveredAddress;
    }

    try {
      const url = `${config.KINETIC_PANEL_URL}/api/client/servers/${encodeURIComponent(
        config.KINETIC_SERVER_ID
      )}`;
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${config.KINETIC_API_KEY}`,
          Accept: 'application/json',
        },
      });
      if (!res.ok) return null;

      const json = await res.json();
      const allocations = json?.attributes?.relationships?.allocations?.data;
      if (!Array.isArray(allocations) || allocations.length === 0) return null;

      const primary =
        allocations.find((a) => a?.attributes?.is_default) || allocations[0];
      const host = primary?.attributes?.ip_alias || primary?.attributes?.ip;
      const port = primary?.attributes?.port;

      if (host && port) {
        this.discoveredAddress = port === 25565 ? host : `${host}:${port}`;
        this.discoveredForKey = key;
        return this.discoveredAddress;
      }
    } catch {
      // Ignora erro de auto-descoberta
    }
    return null;
  }

  async fetchKineticPowerState(config) {
    if (!isKineticConfigured(config)) return null;
    try {
      const url = `${config.KINETIC_PANEL_URL}/api/client/servers/${encodeURIComponent(
        config.KINETIC_SERVER_ID
      )}/resources`;
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${config.KINETIC_API_KEY}`,
          Accept: 'application/json',
        },
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json?.attributes?.current_state || null; // 'running' | 'starting' | 'stopping' | 'offline'
    } catch {
      return null;
    }
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.tick();
  }

  async tick() {
    const config = loadEnvConfig();
    const serverName = config.MC_SERVER_NAME || 'Midiri SMP';

    // 1. Determina o endereço do servidor (manual no .env OU auto-descoberto via Kinetic Host)
    let address = config.MC_SERVER_ADDRESS?.trim() || '';
    if (!address && isKineticConfigured(config)) {
      address = (await this.discoverKineticAddress(config)) || '';
    }

    // 2. Checa estado de energia na Kinetic Host (se disponível)
    const kineticPowerState = await this.fetchKineticPowerState(config);

    // 3. Se temos um endereço Minecraft, fazemos o Server List Ping real!
    if (address) {
      // Se a Kinetic já confirmou que o servidor está offline/starting/stopping, respeitamos
      if (kineticPowerState === 'starting' || kineticPowerState === 'stopping') {
        this.updateStatus({
          online: false,
          state: kineticPowerState,
          playersOnline: 0,
          playersMax: this.status.playersMax || 0,
          playerList: [],
          latencyMs: null,
          address,
          serverName,
          source: 'kinetic',
          simulated: false,
          error: null,
        });
        this.timer = setTimeout(() => this.tick(), config.STATUS_POLL_INTERVAL_MS);
        return;
      }

      let pingResult;
      try {
        pingResult = await pingMinecraftServer(address, 4500);
      } catch {
        // Fallback para mcsrvstat.us caso TCP direto falhe
        pingResult = await pingViaMcSrvStat(address);
      }

      if (pingResult && pingResult.online) {
        this.updateStatus({
          online: true,
          state: 'online',
          playersOnline: pingResult.playersOnline,
          playersMax: pingResult.playersMax,
          playerList: pingResult.playerList,
          version: pingResult.version,
          motd: pingResult.motd,
          latencyMs: pingResult.latencyMs,
          address,
          serverName,
          source: pingResult.source,
          simulated: false,
          error: null,
        });
      } else if (kineticPowerState === 'running') {
        // Painel diz ligado, mas SLP não respondeu ainda (ex: inicializando mods)
        this.updateStatus({
          online: true,
          state: 'online',
          playersOnline: this.topicHint?.playersOnline ?? this.status.playersOnline ?? 0,
          playersMax: this.topicHint?.playersMax ?? this.status.playersMax ?? 0,
          playerList: [],
          latencyMs: null,
          address,
          serverName,
          source: 'kinetic',
          simulated: false,
          error: null,
        });
      } else {
        this.updateStatus({
          online: false,
          state: 'offline',
          playersOnline: 0,
          playersMax: pingResult?.playersMax || this.status.playersMax || 0,
          playerList: [],
          version: null,
          motd: null,
          latencyMs: null,
          address,
          serverName,
          source: pingResult?.source || (kineticPowerState ? 'kinetic' : 'slp'),
          simulated: false,
          error: null,
        });
      }

      this.timer = setTimeout(() => this.tick(), config.STATUS_POLL_INTERVAL_MS);
      return;
    }

    // 4. Sem endereço configurado, mas temos estado via Kinetic Host
    if (kineticPowerState) {
      const isOnline = kineticPowerState === 'running';
      this.updateStatus({
        online: isOnline,
        state: isOnline ? 'online' : kineticPowerState,
        playersOnline: isOnline ? this.topicHint?.playersOnline ?? 0 : 0,
        playersMax: this.topicHint?.playersMax ?? 0,
        playerList: [],
        address: null,
        serverName,
        source: 'kinetic',
        simulated: false,
        error: null,
      });
      this.timer = setTimeout(() => this.tick(), config.STATUS_POLL_INTERVAL_MS);
      return;
    }

    // 5. Fallback via tópico do canal do MC2Discord
    if (this.topicHint || this.discordLifecycleHint) {
      const isOnline = this.discordLifecycleHint !== 'offline';
      this.updateStatus({
        online: isOnline,
        state: isOnline ? 'online' : 'offline',
        playersOnline: isOnline ? this.topicHint?.playersOnline ?? 0 : 0,
        playersMax: this.topicHint?.playersMax ?? 0,
        playerList: [],
        address: null,
        serverName,
        source: 'mc2discord',
        simulated: false,
        error: null,
      });
      this.timer = setTimeout(() => this.tick(), config.STATUS_POLL_INTERVAL_MS);
      return;
    }

    // 6. Modo demonstração caso nenhum endereço esteja configurado no .env
    this.updateStatus({
      online: true,
      state: 'online',
      playersOnline: 4,
      playersMax: 20,
      playerList: [
        { name: 'Lu', id: null },
        { name: 'Midiri', id: null },
        { name: 'Steve', id: null },
        { name: 'Alex', id: null },
      ],
      version: 'Forge 1.20.1',
      motd: 'Midiri SMP',
      latencyMs: 24,
      address: 'play.midirismp.com',
      serverName,
      source: 'simulacao',
      simulated: true,
      error: 'Configure MC_SERVER_ADDRESS no arquivo .env para consultar o servidor real.',
    });

    this.timer = setTimeout(() => this.tick(), config.STATUS_POLL_INTERVAL_MS);
  }

  handleRequest(req, res, next) {
    this.start();

    const url = new URL(req.url, 'http://localhost');

    if (url.pathname === '/api/server/status' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(JSON.stringify(this.status));
      return true;
    }

    if (url.pathname === '/api/server/status/stream' && req.method === 'GET') {
      const releaseSse = statusSseLimiter.acquire(req, res);
      if (!releaseSse) return true;

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });

      res.write(
        `data: ${JSON.stringify({ type: 'server_status', serverStatus: this.status })}\n\n`
      );
      this.clients.add(res);

      let cleanedUp = false;
      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        clearInterval(keepAlive);
        this.clients.delete(res);
        releaseSse();
      };

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          cleanup();
        }
      }, 25000);

      if (typeof keepAlive.unref === 'function') {
        keepAlive.unref();
      }

      req.on('close', cleanup);
      res.on('close', cleanup);
      return true;
    }

    if (typeof next === 'function') {
      next();
    }
    return false;
  }
}

export const serverStatusService = new ServerStatusService();
