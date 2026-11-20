import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');

// ==========================================
// LEITOR DE .ENV AUTOMÁTICO (Recarrega ao salvar)
// ==========================================
function loadEnvConfig() {
  const config = {
    KINETIC_PANEL_URL: process.env.KINETIC_PANEL_URL || 'https://panel.kinetichosting.net',
    KINETIC_API_KEY: process.env.KINETIC_API_KEY || '',
    KINETIC_SERVER_ID: process.env.KINETIC_SERVER_ID || '',
    POLL_INTERVAL_MS: Number(process.env.POLL_INTERVAL_MS) || 3000,
    SHOW_JOIN_LEAVE: (process.env.SHOW_JOIN_LEAVE ?? 'true').toLowerCase() !== 'false',
    MAX_HISTORY: Number(process.env.MAX_HISTORY) || 100,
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
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (key in config) {
          if (key === 'POLL_INTERVAL_MS' || key === 'MAX_HISTORY') {
            config[key] = Number(val) || config[key];
          } else if (key === 'SHOW_JOIN_LEAVE') {
            config[key] = val.toLowerCase() !== 'false';
          } else {
            config[key] = val;
          }
        }
      }
    } catch {
      // Ignora erro de leitura temporário
    }
  }

  config.KINETIC_PANEL_URL = config.KINETIC_PANEL_URL.replace(/\/+$/, '');
  return config;
}

// ==========================================
// PARSER DE LOGS DO MINECRAFT FORGE 1.20.1
// ==========================================
const ANSI_REGEX = /\x1b\[[0-9;]*[a-zA-Z]/g;
const MC_COLOR_REGEX = /§[0-9a-fk-orA-FK-OR]/g;

// Formato padrão do Forge 1.20.1 / Vanilla:
// [14:22:01] [Server thread/INFO] [minecraft/MinecraftServer]: <Jogador> Mensagem
// [14:22:01] [Server thread/INFO] [minecraft/MinecraftServer]: [Not Secure] <Jogador> Mensagem
// [15Nov2026 14:22:01.123] [Server thread/INFO] [net.minecraft.server.MinecraftServer/]: <Jogador> Mensagem
const LOG_PREFIX_REGEX = /^\[([^\]]+)\]\s+\[(?:Server thread|Async Chat Thread[^/]*)\/INFO\](?:\s+\[[^\]]*\])?:\s+(.+)$/;

export function parseMinecraftLogLine(rawLine, showJoinLeave = true) {
  if (!rawLine || typeof rawLine !== 'string') return null;

  const cleanLine = rawLine.replace(ANSI_REGEX, '').replace(MC_COLOR_REGEX, '').trim();
  if (!cleanLine) return null;

  const match = cleanLine.match(LOG_PREFIX_REGEX);
  if (!match) return null;

  const rawTime = match[1];
  // Extrai HH:MM:SS mesmo se houver data antes (ex: "15Nov2026 14:22:01.123")
  const timeMatch = rawTime.match(/(\d{2}:\d{2}:\d{2})/);
  const horario = timeMatch ? timeMatch[1] : rawTime;

  // Remove prefixo "[Not Secure]" do chat do MC 1.19+ / 1.20.1
  const body = match[2].replace(/^(?:\[Not Secure\]\s*)+/i, '').trim();

  // 1. Mensagem normal de jogador: <Jogador> texto
  const chatMatch = body.match(/^<([^>]+)>\s*(.+)$/);
  if (chatMatch) {
    return {
      tipo: 'chat',
      horario,
      jogador: chatMatch[1].trim(),
      texto: chatMatch[2].trim(),
    };
  }

  // 2. Mensagem do comando /say ou [Server]
  const serverMatch = body.match(/^\[(?:Server|Servidor)\]\s*(.+)$/i);
  if (serverMatch) {
    return {
      tipo: 'servidor',
      horario,
      jogador: 'Servidor',
      texto: serverMatch[1].trim(),
    };
  }

  // 3. Ação (/me): * Jogador fez algo
  const meMatch = body.match(/^\*\s+([A-Za-z0-9_]{2,16})\s+(.+)$/);
  if (meMatch) {
    return {
      tipo: 'acao',
      horario,
      jogador: meMatch[1],
      texto: meMatch[2].trim(),
    };
  }

  // 4. Entrada e saída de jogadores (joined / left the game)
  if (showJoinLeave) {
    const joinLeaveMatch = body.match(/^([A-Za-z0-9_]{2,16})\s+(joined|left) the game$/);
    if (joinLeaveMatch) {
      const entrou = joinLeaveMatch[2] === 'joined';
      return {
        tipo: 'sistema',
        horario,
        jogador: joinLeaveMatch[1],
        texto: entrou ? 'entrou no servidor' : 'saiu do servidor',
      };
    }
  }

  return null;
}

// ==========================================
// GERENCIADOR DE CHAT (KINETIC HOST + SSE)
// ==========================================
class KineticChatService {
  constructor() {
    this.messages = [];
    this.clients = new Set();
    this.nextId = 1;
    this.lastProcessedLineCount = 0;
    this.lastRawSignature = '';
    this.recentFingerprints = new Map();

    this.status = {
      mode: 'simulacao', // 'ao_vivo' | 'simulacao' | 'erro'
      connected: false,
      error: null,
      lastUpdate: null,
    };

    this.timer = null;
    this.ws = null;
    this.wsConfigKey = '';
    this.started = false;
  }

  start() {
    if (this.started) return;
    this.started = true;

    this.addMessage({
      tipo: 'sistema',
      horario: new Date().toLocaleTimeString('pt-BR', { hour12: false }),
      jogador: 'Sistema',
      texto: 'Bem-vindo ao chat do Midiri SMP!',
    });

    this.tick();
  }

  addMessage(msg) {
    const config = loadEnvConfig();
    const now = Date.now();

    // Evita mensagens duplicadas entre WebSocket e leitura do latest.log
    const fingerprint = `${msg.tipo}|${msg.horario}|${msg.jogador}|${msg.texto}`;
    const lastSeen = this.recentFingerprints.get(fingerprint);
    if (lastSeen && now - lastSeen < 5000) {
      return null;
    }
    this.recentFingerprints.set(fingerprint, now);

    // Limpa fingerprints antigos
    if (this.recentFingerprints.size > 300) {
      for (const [k, t] of this.recentFingerprints.entries()) {
        if (now - t > 10000) this.recentFingerprints.delete(k);
      }
    }

    const fullMsg = {
      id: `${now}-${this.nextId++}`,
      ...msg,
    };

    this.messages.push(fullMsg);
    if (this.messages.length > config.MAX_HISTORY) {
      this.messages = this.messages.slice(-config.MAX_HISTORY);
    }

    this.broadcast({ type: 'message', message: fullMsg });
    return fullMsg;
  }

  updateStatus(partial) {
    const changed =
      this.status.mode !== (partial.mode ?? this.status.mode) ||
      this.status.connected !== (partial.connected ?? this.status.connected) ||
      this.status.error !== (partial.error ?? this.status.error);

    this.status = {
      ...this.status,
      ...partial,
      lastUpdate: new Date().toISOString(),
    };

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

  isConfigured(config) {
    return Boolean(
      config.KINETIC_API_KEY &&
        config.KINETIC_SERVER_ID &&
        !config.KINETIC_API_KEY.includes('SUA_API_KEY') &&
        !config.KINETIC_SERVER_ID.includes('ID_DO_SERVIDOR')
    );
  }

  async tick() {
    const config = loadEnvConfig();

    if (!this.isConfigured(config)) {
      this.closeWebSocket();
      this.updateStatus({
        mode: 'simulacao',
        connected: false,
        error: 'Configure KINETIC_API_KEY e KINETIC_SERVER_ID no arquivo .env para ler o servidor real.',
      });
      this.runSimulationStep();
      this.timer = setTimeout(() => this.tick(), 4000);
      return;
    }

    // Se acabou de sair do modo simulação, limpa mensagens falsas de teste
    if (this.status.mode === 'simulacao') {
      this.messages = [];
      this.lastProcessedLineCount = 0;
      this.lastRawSignature = '';
      this.broadcast({ type: 'reset', messages: [] });
    }

    // Inicia também o WebSocket do console do Pterodactyl caso disponível
    this.ensureWebSocket(config);

    // Faz leitura incremental do /logs/latest.log na Kinetic Host
    await this.pollLatestLog(config);

    this.timer = setTimeout(() => this.tick(), config.POLL_INTERVAL_MS);
  }

  runSimulationStep() {
    const mensagensTeste = [
      'Alguém tem ferro sobrando?',
      'Cuidado, tem creeper perto do spawn!',
      'Vou dormir, passem a noite por favor.',
      'Achei diamante!!',
      'Quem pegou os meus blocos de terra?',
      'O modpack na 1.20.1 está rodando liso!',
    ];
    const jogadoresTeste = ['Lu', 'Steve', 'Alex', 'Notch', 'Herobrine'];

    const jogador = jogadoresTeste[Math.floor(Math.random() * jogadoresTeste.length)];
    const texto = mensagensTeste[Math.floor(Math.random() * mensagensTeste.length)];
    const horario = new Date().toLocaleTimeString('pt-BR', { hour12: false });

    this.addMessage({
      tipo: 'chat',
      horario,
      jogador,
      texto,
    });
  }

  async pollLatestLog(config) {
    const url = `${config.KINETIC_PANEL_URL}/api/client/servers/${encodeURIComponent(
      config.KINETIC_SERVER_ID
    )}/files/contents?file=${encodeURIComponent('/logs/latest.log')}`;

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${config.KINETIC_API_KEY}`,
          Accept: 'application/json, text/plain, */*',
        },
      });

      if (!response.ok) {
        let detail = `HTTP ${response.status}`;
        if (response.status === 401 || response.status === 403) {
          detail = 'API Key inválida ou sem permissão no painel Kinetic Host (erro 401/403).';
        } else if (response.status === 404) {
          detail = 'Servidor ou arquivo /logs/latest.log não encontrado. Verifique o KINETIC_SERVER_ID.';
        }
        this.updateStatus({
          mode: 'erro',
          connected: false,
          error: detail,
        });
        return;
      }

      const logContent = await response.text();
      const lines = logContent.split(/\r?\n/);

      // Remove última linha vazia do split
      if (lines.length > 0 && lines[lines.length - 1] === '') {
        lines.pop();
      }

      const firstLineSig = lines[0] || '';
      // Se o servidor reiniciou, o latest.log foi recriado
      if (lines.length < this.lastProcessedLineCount || firstLineSig !== this.lastRawSignature) {
        this.lastProcessedLineCount = 0;
        this.lastRawSignature = firstLineSig;
      }

      if (this.lastProcessedLineCount === 0) {
        // Primeira leitura: analisa o histórico e guarda apenas as últimas MAX_HISTORY mensagens
        const historico = [];
        for (const line of lines) {
          const parsed = parseMinecraftLogLine(line, config.SHOW_JOIN_LEAVE);
          if (parsed) historico.push(parsed);
        }
        const ultimas = historico.slice(-config.MAX_HISTORY);
        for (const item of ultimas) {
          this.addMessage(item);
        }
      } else if (lines.length > this.lastProcessedLineCount) {
        // Leituras seguintes: processa apenas linhas novas
        const newLines = lines.slice(this.lastProcessedLineCount);
        for (const line of newLines) {
          const parsed = parseMinecraftLogLine(line, config.SHOW_JOIN_LEAVE);
          if (parsed) this.addMessage(parsed);
        }
      }

      this.lastProcessedLineCount = lines.length;

      this.updateStatus({
        mode: 'ao_vivo',
        connected: true,
        error: null,
      });
    } catch (err) {
      this.updateStatus({
        mode: 'erro',
        connected: false,
        error: `Falha ao conectar na Kinetic Host: ${err.message}`,
      });
    }
  }

  closeWebSocket() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignora
      }
      this.ws = null;
      this.wsConfigKey = '';
    }
  }

  async ensureWebSocket(config) {
    if (typeof WebSocket === 'undefined') return;

    const currentKey = `${config.KINETIC_PANEL_URL}|${config.KINETIC_SERVER_ID}|${config.KINETIC_API_KEY}`;
    if (this.ws && this.wsConfigKey === currentKey) return;

    this.closeWebSocket();
    this.wsConfigKey = currentKey;

    try {
      const wsAuthUrl = `${config.KINETIC_PANEL_URL}/api/client/servers/${encodeURIComponent(
        config.KINETIC_SERVER_ID
      )}/websocket`;

      const res = await fetch(wsAuthUrl, {
        headers: {
          Authorization: `Bearer ${config.KINETIC_API_KEY}`,
          Accept: 'application/json',
        },
      });

      if (!res.ok) return;
      const json = await res.json();
      const token = json?.data?.token;
      const socketUrl = json?.data?.socket;
      if (!token || !socketUrl) return;

      const ws = new WebSocket(socketUrl, {
        headers: { Origin: config.KINETIC_PANEL_URL },
      });
      this.ws = ws;

      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ event: 'auth', args: [token] }));
      });

      ws.addEventListener('message', async (event) => {
        try {
          const data = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
          if (data.event === 'console output' && Array.isArray(data.args)) {
            const latestConfig = loadEnvConfig();
            for (const line of data.args) {
              const parsed = parseMinecraftLogLine(line, latestConfig.SHOW_JOIN_LEAVE);
              if (parsed) this.addMessage(parsed);
            }
          } else if (data.event === 'token expiring') {
            const refreshRes = await fetch(wsAuthUrl, {
              headers: {
                Authorization: `Bearer ${config.KINETIC_API_KEY}`,
                Accept: 'application/json',
              },
            });
            if (refreshRes.ok) {
              const refreshJson = await refreshRes.json();
              const newToken = refreshJson?.data?.token;
              if (newToken) {
                ws.send(JSON.stringify({ event: 'auth', args: [newToken] }));
              }
            }
          }
        } catch {
          // Ignora pacotes inválidos
        }
      });

      ws.addEventListener('close', () => {
        if (this.ws === ws) {
          this.ws = null;
        }
      });

      ws.addEventListener('error', () => {
        if (this.ws === ws) {
          this.ws = null;
        }
      });
    } catch {
      // Se o WebSocket falhar, o pollLatestLog continua lendo o chat normalmente
      this.ws = null;
    }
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

      // Envia estado inicial imediatamente
      res.write(
        `data: ${JSON.stringify({
          type: 'init',
          status: this.status,
          messages: this.messages,
        })}\n\n`
      );

      this.clients.add(res);

      req.on('close', () => {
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

export const kineticChatService = new KineticChatService();
