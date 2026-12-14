import { useState, useEffect, useRef } from 'react';
import AdminPanel from './AdminPanel.jsx';
import { sanitizeHttpUrl } from './discordEmbedUtils.js';
import './App.css';

const DISCORD_INVITE_URL = 'https://discord.gg/midirismp';

const LINKS_RELACIONADOS = [
  {
    titulo: 'Catálogo de Edda',
    descricao: 'Explore registros e entradas do universo',
    url: 'https://agnesgb.pythonanywhere.com/',
  },
  {
    titulo: 'Aquele que Observa (Map maker e Tabletop)',
    descricao: 'Mapas interativos e mesa de RPG',
    url: 'https://rpg-archive.yg.net.br/entrar?redirectTo=%2Fmundos%2F5922c662-279a-4402-9994-0c11521b0517%2Fmapas%2F5',
  },
];

const REDES_SOCIAIS = [
  { nome: 'TikTok', url: 'https://www.tiktok.com/@midiri_smp', tipo: 'tiktok' },
  { nome: 'YouTube', url: 'https://www.youtube.com/@MidiriSMP', tipo: 'youtube' },
  { nome: 'X', url: 'https://x.com/midiriarchives', tipo: 'x' },
  { nome: 'Discord', url: DISCORD_INVITE_URL, tipo: 'discord' },
];

// ==========================================
// ÍCONES SVG LIMPOS
// ==========================================
function IconeSol() {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function IconeLua() {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function IconeLinks() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  );
}

function IconeExterno() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  );
}

function IconeRedeSocial({ tipo }) {
  if (tipo === 'tiktok') {
    return (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.04-.1z" />
      </svg>
    );
  }
  if (tipo === 'youtube') {
    return (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        <path d="M23.5 6.2a3.01 3.01 0 0 0-2.12-2.13C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.52A3.01 3.01 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3.01 3.01 0 0 0 2.12 2.13c1.88.52 9.38.52 9.38.52s7.5 0 9.38-.52a3.01 3.01 0 0 0 2.12-2.13A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z" />
      </svg>
    );
  }
  if (tipo === 'x') {
    return (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

// ==========================================
// AUXILIARES
// ==========================================
function adaptColorForTheme(hexColor, isLightTheme) {
  if (!hexColor || !/^#[0-9a-fA-F]{6}$/.test(hexColor)) {
    return isLightTheme ? '#7e22ce' : '#c084fc';
  }

  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);

  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;

  if (isLightTheme && luminance > 155) {
    const factor = 135 / luminance;
    const nr = Math.round(r * factor);
    const ng = Math.round(g * factor);
    const nb = Math.round(b * factor);
    return `rgb(${nr}, ${ng}, ${nb})`;
  }

  if (!isLightTheme && luminance < 65) {
    const boost = 90;
    const nr = Math.min(255, Math.round(r + (255 - r) * (boost / 255)));
    const ng = Math.min(255, Math.round(g + (255 - g) * (boost / 255)));
    const nb = Math.min(255, Math.round(b + (255 - b) * (boost / 255)));
    return `rgb(${nr}, ${ng}, ${nb})`;
  }

  return hexColor;
}

function formatarHorarioCurto(msg) {
  if (msg?.timestamp) {
    const data = new Date(msg.timestamp);
    if (!Number.isNaN(data.getTime())) {
      return data.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
  }
  if (typeof msg?.horario === 'string' && msg.horario.trim()) {
    const match = msg.horario.match(/(\d{2}:\d{2}|--:--)/);
    return match ? match[1] : msg.horario.slice(0, 5);
  }
  return '';
}

function renderFormattedSegments(segmentos, textoFallback, temaClaro) {
  if (!Array.isArray(segmentos) || segmentos.length === 0) {
    return textoFallback;
  }

  return segmentos.map((seg, index) => {
    const style = {};
    if (seg.color) style.color = adaptColorForTheme(seg.color, temaClaro);
    if (seg.bold) style.fontWeight = 'bold';
    if (seg.italic) style.fontStyle = 'italic';

    const decorations = [];
    if (seg.underline) decorations.push('underline');
    if (seg.strikethrough) decorations.push('line-through');
    if (decorations.length > 0) style.textDecoration = decorations.join(' ');

    return (
      <span key={index} style={style}>
        {seg.text}
      </span>
    );
  });
}

function obterEstadoUrl() {
  const path = window.location.pathname || '/';
  const params = new URLSearchParams(window.location.search || '');
  return {
    isAdminRoute: path === '/admin' || path.startsWith('/admin/'),
    erroOAuth: params.get('error') || '',
  };
}

function App() {
  // ==========================================
  // ESTADOS (A "Memória" do nosso site)
  // ==========================================
  const [temaClaro, setTemaClaro] = useState(false);
  const [drawerAberto, setDrawerAberto] = useState(false);
  const [mostrarBotaoNovas, setMostrarBotaoNovas] = useState(false);
  const [rotaAdmin, setRotaAdmin] = useState(() => obterEstadoUrl().isAdminRoute);
  const [erroOAuth, setErroOAuth] = useState(() => obterEstadoUrl().erroOAuth);
  const [menuPerfilAberto, setMenuPerfilAberto] = useState(false);
  const [saindoAdmin, setSaindoAdmin] = useState(false);
  const [avatarHeaderErroUrl, setAvatarHeaderErroUrl] = useState(null);
  const [introFase, setIntroFase] = useState(() => {
    if (obterEstadoUrl().isAdminRoute) return 'done';
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return 'done';
    }
    return 'livro'; // 'livro' -> 'logo' -> 'saindo' -> 'done'
  });
  const [authAdmin, setAuthAdmin] = useState({
    loading: true,
    configured: false,
    authenticated: false,
    isAdmin: false,
    user: null,
  });

  const [mensagens, setMensagens] = useState([
    {
      id: 'init-1',
      tipo: 'sistema',
      origem: 'sistema',
      horario: '--:--:--',
      jogador: 'Sistema',
      cor: '#a855f7',
      texto: 'Conectando ao chat do servidor...',
      segmentos: [],
      anexos: [],
    },
  ]);

  const [statusConexao, setStatusConexao] = useState({
    mode: 'conectando', // 'ao_vivo' | 'simulacao' | 'erro' | 'conectando'
    connected: false,
    transport: 'none',
    channelName: null,
    error: null,
  });

  const [statusServidor, setStatusServidor] = useState({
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
    source: 'none',
    simulated: false,
    error: null,
  });

  const chatBoxRef = useRef(null);
  const autoScrollRef = useRef(true);
  const perfilMenuRef = useRef(null);

  // ==========================================
  // EFEITO 0: Sessão Administrativa e Navegação (/admin)
  // ==========================================
  useEffect(() => {
    let cancelado = false;

    const carregarSessaoAdmin = async () => {
      try {
        const res = await fetch('/api/auth/me', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!res.ok) {
          if (!cancelado) {
            setAuthAdmin({
              loading: false,
              configured: false,
              authenticated: false,
              isAdmin: false,
              user: null,
            });
          }
          return;
        }
        const data = await res.json();
        const emailValido =
          typeof data?.user?.email === 'string' && data.user.email.trim().includes('@');
        const adminAutorizado = Boolean(data?.authenticated && data?.isAdmin && emailValido);

        if (!cancelado) {
          setAuthAdmin({
            loading: false,
            configured: Boolean(data?.configured),
            authenticated: adminAutorizado,
            isAdmin: adminAutorizado,
            user: adminAutorizado ? data.user : null,
          });
        }
      } catch {
        if (!cancelado) {
          setAuthAdmin({
            loading: false,
            configured: false,
            authenticated: false,
            isAdmin: false,
            user: null,
          });
        }
      }
    };

    const onPopState = () => {
      const next = obterEstadoUrl();
      setRotaAdmin(next.isAdminRoute);
      setErroOAuth(next.erroOAuth);
    };

    carregarSessaoAdmin();
    window.addEventListener('popstate', onPopState);
    return () => {
      cancelado = true;
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  // ==========================================
  // EFEITO 0B: Animação breve de abertura (livro -> logo -> site)
  // ==========================================
  const introConcluida = introFase === 'done';
  useEffect(() => {
    if (introConcluida) return undefined;
    const t1 = setTimeout(() => setIntroFase('logo'), 820);
    const t2 = setTimeout(() => setIntroFase('saindo'), 1480);
    const t3 = setTimeout(() => setIntroFase('done'), 1950);

    const pularIntro = (e) => {
      if (e.key === 'Escape') setIntroFase('done');
    };
    window.addEventListener('keydown', pularIntro);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('keydown', pularIntro);
    };
  }, [introConcluida]);

  // ==========================================
  // EFEITO 1: Conexão em Tempo Real (SSE + fallback REST)
  // ==========================================
  useEffect(() => {
    if (rotaAdmin) {
      return undefined;
    }

    let eventSource = null;
    let fallbackTimer = null;

    const limparFallbackTimer = () => {
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const carregarSnapshot = async () => {
      try {
        const res = await fetch('/api/chat/history');
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.messages)) {
          setMensagens(data.messages);
        }
        if (data.status) {
          setStatusConexao(data.status);
        }
        if (data.serverStatus) {
          setStatusServidor(data.serverStatus);
        }
      } catch {
        setStatusConexao({
          mode: 'erro',
          connected: false,
          transport: 'none',
          channelName: null,
          error: 'Não foi possível comunicar com o backend local (/api/chat).',
        });
      }
    };

    try {
      eventSource = new EventSource('/api/chat/stream');

      eventSource.onopen = () => {
        limparFallbackTimer();
      };

      eventSource.onmessage = (event) => {
        limparFallbackTimer();
        try {
          const payload = JSON.parse(event.data);

          if (payload.type === 'init') {
            if (Array.isArray(payload.messages)) {
              setMensagens(payload.messages);
            }
            if (payload.status) {
              setStatusConexao(payload.status);
            }
            if (payload.serverStatus) {
              setStatusServidor(payload.serverStatus);
            }
          } else if (payload.type === 'reset') {
            setMensagens(payload.messages || []);
          } else if (payload.type === 'message' && payload.message) {
            setMensagens((msgsAntigas) => {
              if (msgsAntigas.some((m) => m.id === payload.message.id)) {
                return msgsAntigas;
              }
              return [...msgsAntigas.slice(-99), payload.message];
            });
          } else if (payload.type === 'message_update' && payload.message) {
            setMensagens((msgsAntigas) =>
              msgsAntigas.map((m) =>
                m.discordId === payload.message.discordId ? payload.message : m
              )
            );
          } else if (payload.type === 'message_delete' && payload.discordId) {
            setMensagens((msgsAntigas) =>
              msgsAntigas.filter((m) => m.discordId !== payload.discordId)
            );
          } else if (payload.type === 'status' && payload.status) {
            setStatusConexao(payload.status);
          } else if (payload.type === 'server_status' && payload.serverStatus) {
            setStatusServidor(payload.serverStatus);
          }
        } catch {
          // Ignora pacotes malformados
        }
      };

      eventSource.onerror = () => {
        if (!fallbackTimer) {
          fallbackTimer = setInterval(carregarSnapshot, 5000);
        }
      };
    } catch {
      carregarSnapshot();
      fallbackTimer = setInterval(carregarSnapshot, 5000);
    }

    return () => {
      if (eventSource) eventSource.close();
      limparFallbackTimer();
    };
  }, [rotaAdmin]);

  // ==========================================
  // EFEITO 2: Rolagem Inteligente do Chat
  // ==========================================
  const handleChatScroll = () => {
    const el = chatBoxRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNearBottom = distanceFromBottom < 48;
    autoScrollRef.current = isNearBottom;
    if (isNearBottom) {
      setMostrarBotaoNovas(false);
    }
  };

  useEffect(() => {
    const el = chatBoxRef.current;
    if (!el) return;
    if (autoScrollRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      setMostrarBotaoNovas(true);
    }
  }, [mensagens]);

  // ==========================================
  // EFEITO 3: Tecla Escape fecha drawer/menu e clique fora fecha menu de perfil
  // ==========================================
  useEffect(() => {
    if (!drawerAberto && !menuPerfilAberto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (drawerAberto) setDrawerAberto(false);
        if (menuPerfilAberto) setMenuPerfilAberto(false);
      }
    };
    const onMouseDown = (e) => {
      if (
        menuPerfilAberto &&
        perfilMenuRef.current &&
        !perfilMenuRef.current.contains(e.target)
      ) {
        setMenuPerfilAberto(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [drawerAberto, menuPerfilAberto]);

  const rolarParaFinal = () => {
    const el = chatBoxRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    autoScrollRef.current = true;
    setMostrarBotaoNovas(false);
  };

  const navegarPara = (caminho) => {
    setDrawerAberto(false);
    setMenuPerfilAberto(false);
    if (window.location.pathname + window.location.search !== caminho) {
      window.history.pushState({}, '', caminho);
    }
    const next = obterEstadoUrl();
    setRotaAdmin(next.isAdminRoute);
    setErroOAuth(next.erroOAuth);
  };

  const iniciarLoginGoogle = () => {
    setDrawerAberto(false);
    window.location.assign('/api/auth/google');
  };

  const abrirAreaAdmin = () => {
    setDrawerAberto(false);
    if (authAdmin.authenticated && authAdmin.isAdmin) {
      navegarPara('/admin');
      return;
    }
    iniciarLoginGoogle();
  };

  const encerrarSessaoAdmin = async () => {
    setSaindoAdmin(true);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // Ignora erro de rede ao encerrar sessão local
    } finally {
      setSaindoAdmin(false);
      setMenuPerfilAberto(false);
    }
    setAuthAdmin((prev) => ({
      ...prev,
      loading: false,
      authenticated: false,
      isAdmin: false,
      user: null,
    }));
    navegarPara('/');
  };

  const limparErroOAuth = () => {
    setErroOAuth('');
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  // ==========================================
  // AUXILIARES DE STATUS (Chat + Servidor)
  // ==========================================
  const obterBadgeChat = () => {
    if (statusConexao.mode === 'ao_vivo') {
      return { classe: 'status-online', texto: 'Ao Vivo' };
    }
    if (statusConexao.mode === 'simulacao') {
      return { classe: 'status-simulacao', texto: 'Modo Simulação' };
    }
    if (statusConexao.mode === 'erro') {
      return { classe: 'status-erro', texto: 'Erro de Conexão' };
    }
    return { classe: 'status-conectando', texto: 'Conectando...' };
  };

  const obterInfoEstadoServidor = () => {
    if (statusServidor.state === 'online' || statusServidor.online) {
      return { classe: 'srv-online', rotulo: 'Online' };
    }
    if (statusServidor.state === 'starting') {
      return { classe: 'srv-starting', rotulo: 'Iniciando...' };
    }
    if (statusServidor.state === 'stopping') {
      return { classe: 'srv-starting', rotulo: 'Desligando...' };
    }
    if (statusServidor.state === 'offline') {
      return { classe: 'srv-offline', rotulo: 'Offline' };
    }
    return { classe: 'srv-verificando', rotulo: 'Verificando...' };
  };

  const badgeChat = obterBadgeChat();
  const infoServidor = obterInfoEstadoServidor();
  const playersOnline = statusServidor.online ? statusServidor.playersOnline || 0 : 0;
  const playersMax = statusServidor.playersMax || 0;
  const playersOnlineFmt = String(playersOnline).padStart(2, '0');
  const playersMaxFmt = playersMax > 0 ? String(playersMax).padStart(2, '0') : '--';
  const playerList = Array.isArray(statusServidor.playerList) ? statusServidor.playerList : [];
  const listaNomesTooltip =
    playerList.length > 0
      ? `Online: ${playerList.map((p) => p.name).join(', ')}`
      : undefined;

  const mostrarPerfilHeader = Boolean(
    rotaAdmin && authAdmin.authenticated && authAdmin.isAdmin
  );
  const iniciaisAdminHeader = (authAdmin.user?.name || 'A')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0].toUpperCase())
    .join('');

  // ==========================================
  // RENDERIZAÇÃO (O Visual)
  // ==========================================
  return (
    <div className={`app-wrapper ${temaClaro ? 'tema-claro' : ''} ${rotaAdmin ? 'rota-admin' : 'rota-home'}`}>
      {/* Abertura breve com o livro -> logo Midiri SMP -> revela o site */}
      {!rotaAdmin && introFase !== 'done' && (
        <div
          className={`intro-splash fase-${introFase}`}
          onClick={() => setIntroFase('done')}
          role="presentation"
        >
          <div className="intro-logo-stage">
            <img
              src="/midiri-logo.png"
              alt="Midiri SMP"
              className="intro-img-texto"
            />
            <img
              src="/midiri-livro-logo.png"
              alt=""
              aria-hidden="true"
              className="intro-img-livro"
            />
          </div>
        </div>
      )}

      {/* Fundo com o mapa de Midiri */}
      <div className="mapa-fundo" aria-hidden="true" />

      <header className="site-header">
        <div className="header-interno">
          <div className="header-acoes-esquerda">
            <button
              id="btn-tema"
              type="button"
              className="btn-icone-header"
              onClick={() => setTemaClaro(!temaClaro)}
              aria-label={temaClaro ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
              title={temaClaro ? 'Tema Claro (clique para Escuro)' : 'Tema Escuro (clique para Claro)'}
            >
              {temaClaro ? <IconeSol /> : <IconeLua />}
            </button>
          </div>

          <div className="logo-container">
            {rotaAdmin ? (
              <button
                type="button"
                className="logo-btn"
                onClick={() => navegarPara('/')}
                aria-label="Voltar para a página inicial do Midiri SMP"
                title="Voltar para a página inicial"
              >
                <img src="/midiri-logo.png" alt="Midiri SMP" className="logo" />
              </button>
            ) : (
              <img src="/midiri-logo.png" alt="Midiri SMP" className="logo" />
            )}
          </div>

          {mostrarPerfilHeader ? (
            <div className="header-admin-perfil-wrap" ref={perfilMenuRef}>
              <button
                type="button"
                className="header-admin-avatar-btn"
                onClick={() => setMenuPerfilAberto((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={menuPerfilAberto}
                aria-label="Menu da conta administrativa"
                title={authAdmin.user?.name || 'Conta administrativa'}
              >
                {(() => {
                  const safeAdminPic = sanitizeHttpUrl(authAdmin.user?.picture);
                  return safeAdminPic && avatarHeaderErroUrl !== safeAdminPic ? (
                    <img
                      src={safeAdminPic}
                      alt={authAdmin.user?.name || 'Administrador'}
                      className="header-admin-avatar"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarHeaderErroUrl(safeAdminPic)}
                    />
                  ) : (
                    <span
                      className="header-admin-avatar header-admin-avatar-fallback"
                      aria-hidden="true"
                    >
                      {iniciaisAdminHeader}
                    </span>
                  );
                })()}
              </button>

              <button
                type="button"
                className="header-admin-voltar-link"
                onClick={() => navegarPara('/')}
              >
                Voltar
              </button>

              {menuPerfilAberto && (
                <div className="header-admin-dropdown" role="menu">
                  <div className="header-admin-dropdown-info">
                    <strong>{authAdmin.user?.name || 'Administrador'}</strong>
                    <span>{authAdmin.user?.email}</span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="header-admin-dropdown-sair"
                    onClick={encerrarSessaoAdmin}
                    disabled={saindoAdmin}
                  >
                    {saindoAdmin ? 'Saindo...' : 'Sair'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="btn-links-header"
              onClick={() => setDrawerAberto(true)}
              aria-expanded={drawerAberto}
              aria-controls="barra-links-relacionados"
            >
              <IconeLinks />
              <span>Links relacionados</span>
            </button>
          )}
        </div>
      </header>

      <main className="conteudo-principal">
        {rotaAdmin ? (
          <AdminPanel
            auth={authAdmin}
            erroOAuth={erroOAuth}
            onVoltarSite={() => navegarPara('/')}
            onIniciarLogin={iniciarLoginGoogle}
            onLimparErro={limparErroOAuth}
          />
        ) : (
        <>
        <div className="container">
          {/* Lado Esquerdo: Chat + Status concentrados */}
          <section className="chat-jogo">
            <div className="chat-topo">
              <div className="chat-servidor-titulo">
                <h2>Servidor</h2>
                <span className={`badge-servidor ${infoServidor.classe}`}>
                  <span className={`led-status ${infoServidor.classe}`} aria-hidden="true" />
                  {infoServidor.rotulo}
                </span>
                <span
                  className="contador-players-inline"
                  title={listaNomesTooltip || 'Jogadores online no servidor'}
                >
                  {playersOnlineFmt}/{playersMaxFmt}
                </span>
              </div>

              <div className="chat-live-grupo">
                <span className="chat-subtitulo">Chat</span>
                <span className={`badge-status ${badgeChat.classe}`}>{badgeChat.texto}</span>
              </div>
            </div>

            {statusConexao.error && (
              <div className="aviso-status">
                <small>{statusConexao.error}</small>
              </div>
            )}

            <div className="chat-caixa-wrapper">
              <div
                className="mensagens-jogo"
                ref={chatBoxRef}
                onScroll={handleChatScroll}
              >
                {mensagens.length === 0 ? (
                  <p className="mensagem-vazia">Aguardando novas mensagens no servidor...</p>
                ) : (
                  mensagens.map((msg, idx) => {
                    const nickColor = adaptColorForTheme(msg.cor, temaClaro);
                    const prefixColor = msg.corPrefixo
                      ? adaptColorForTheme(msg.corPrefixo, temaClaro)
                      : nickColor;

                    const horarioCurto = formatarHorarioCurto(msg);
                    const horarioAnterior = idx > 0 ? formatarHorarioCurto(mensagens[idx - 1]) : '';
                    const mostrarHorario = Boolean(horarioCurto) && horarioCurto !== horarioAnterior;

                    return (
                      <div
                        key={msg.id}
                        className={`mensagem-linha tipo-${msg.tipo || 'chat'}`}
                      >
                        {mostrarHorario ? (
                          <span className="horario-msg">{horarioCurto}</span>
                        ) : (
                          <span className="horario-msg horario-oculto" aria-hidden="true" />
                        )}

                        <div className="mensagem-conteudo">
                          {msg.tipo === 'sistema' ? (
                            <span className="texto-sistema">
                              {msg.jogador && (
                                <strong style={{ color: nickColor }}>{msg.jogador}</strong>
                              )}{' '}
                              {msg.texto}
                            </span>
                          ) : msg.tipo === 'conquista' ? (
                            <span className="texto-conquista">
                              <strong style={{ color: nickColor }}>{msg.jogador}</strong>{' '}
                              {msg.texto}
                            </span>
                          ) : msg.tipo === 'acao' ? (
                            <span className="texto-acao">
                              * <strong style={{ color: nickColor }}>{msg.jogador}</strong>{' '}
                              {renderFormattedSegments(msg.segmentos, msg.texto, temaClaro)}
                            </span>
                          ) : msg.tipo === 'evento' ? (
                            <span className="texto-evento" style={{ color: nickColor }}>
                              {renderFormattedSegments(msg.segmentos, msg.texto, temaClaro)}
                            </span>
                          ) : (
                            <>
                              {msg.prefixo && (
                                <span
                                  className="prefixo-jogador"
                                  style={{ color: prefixColor }}
                                >
                                  {msg.prefixo}
                                </span>
                              )}
                              <span className="nome-jogador" style={{ color: nickColor }}>
                                &lt;{msg.jogador}&gt;
                              </span>{' '}
                              <span className="texto-mensagem">
                                {renderFormattedSegments(msg.segmentos, msg.texto, temaClaro)}
                              </span>
                            </>
                          )}

                          {Array.isArray(msg.anexos) && msg.anexos.length > 0 && (
                            <div className="anexos-mensagem">
                              {msg.anexos.map((anexo, i) => {
                                const safeAnexoUrl = sanitizeHttpUrl(anexo?.url);
                                if (!safeAnexoUrl) {
                                  return (
                                    <span key={i} className="anexo-arquivo">
                                      {anexo?.filename || 'Anexo'}
                                    </span>
                                  );
                                }
                                return anexo.isImage ? (
                                  <a
                                    key={i}
                                    href={safeAnexoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="anexo-imagem-link"
                                  >
                                    <img
                                      src={safeAnexoUrl}
                                      alt={anexo.filename}
                                      className="anexo-imagem"
                                      loading="lazy"
                                    />
                                  </a>
                                ) : (
                                  <a
                                    key={i}
                                    href={safeAnexoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="anexo-arquivo"
                                  >
                                    {anexo.filename}
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {mostrarBotaoNovas && (
                <button
                  type="button"
                  className="btn-novas-mensagens"
                  onClick={rolarParaFinal}
                >
                  Novas mensagens ↓
                </button>
              )}
            </div>
          </section>

          {/* Lado Direito: Discord */}
          <aside className="sidebar-discord">
            <div className="caixa-discord">
              <iframe
                src={`https://discord.com/widget?id=1126918817201786890&theme=${temaClaro ? 'light' : 'dark'}`}
                width="100%"
                allowTransparency="true"
                frameBorder="0"
                sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
                title="Widget do Discord"
              ></iframe>
            </div>
            <a
              href={sanitizeHttpUrl(DISCORD_INVITE_URL) || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-discord"
            >
              <span>Jogue aqui!</span>
              <IconeExterno />
            </a>
          </aside>
        </div>
        </>
        )}
      </main>

      {/* Barra lateral abrível na direita: Links relacionados */}
      <div
        className={`drawer-backdrop ${drawerAberto ? 'visivel' : ''}`}
        onClick={() => setDrawerAberto(false)}
        aria-hidden={!drawerAberto}
      />
      <aside
        id="barra-links-relacionados"
        className={`drawer-lateral ${drawerAberto ? 'aberto' : ''}`}
        aria-label="Links relacionados"
        aria-hidden={!drawerAberto}
      >
        <div className="drawer-topo">
          <h3>Links relacionados</h3>
          <button
            type="button"
            className="btn-fechar-drawer"
            onClick={() => setDrawerAberto(false)}
            aria-label="Fechar links relacionados"
          >
            ✕
          </button>
        </div>

        <nav className="drawer-lista-links">
          {LINKS_RELACIONADOS.map((item) => {
            const safeLinkUrl = sanitizeHttpUrl(item.url);
            if (!safeLinkUrl) return null;
            return (
              <a
                key={item.url}
                href={safeLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="drawer-link-card"
              >
                <div className="drawer-link-texto">
                  <span className="drawer-link-titulo">{item.titulo}</span>
                  <span className="drawer-link-desc">{item.descricao}</span>
                </div>
                <span className="drawer-link-icone">
                  <IconeExterno />
                </span>
              </a>
            );
          })}
        </nav>

        <div className="drawer-rodape">
          <button
            type="button"
            className="drawer-btn-admin"
            onClick={abrirAreaAdmin}
          >
            Admin
          </button>
        </div>
      </aside>

      <footer className="site-footer">
        <div className="footer-interno">
          <div className="footer-redes">
            {REDES_SOCIAIS.map((rede) => {
              const safeSocialUrl = sanitizeHttpUrl(rede.url);
              if (!safeSocialUrl) return null;
              return (
                <a
                  key={rede.nome}
                  href={safeSocialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-rede-link"
                  aria-label={rede.nome}
                  title={rede.nome}
                >
                  <IconeRedeSocial tipo={rede.tipo} />
                </a>
              );
            })}
          </div>
        </div>
      </footer>

      <div id="midiri-overlay-root" className="midiri-overlay-root" />
    </div>
  );
}

export default App;
