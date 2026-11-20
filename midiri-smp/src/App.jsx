import { useState, useEffect, useRef } from 'react';
import './App.css';

function App() {
  // ==========================================
  // ESTADOS (A "Memória" do nosso site)
  // ==========================================
  const [temaClaro, setTemaClaro] = useState(false);

  const [mensagens, setMensagens] = useState([
    {
      id: 'init-1',
      tipo: 'sistema',
      horario: '--:--:--',
      jogador: 'Sistema',
      texto: 'Conectando ao servidor Midiri SMP...',
    },
  ]);

  const [statusConexao, setStatusConexao] = useState({
    mode: 'conectando', // 'ao_vivo' | 'simulacao' | 'erro' | 'conectando'
    connected: false,
    error: null,
  });

  const chatBoxRef = useRef(null);

  // ==========================================
  // EFEITO 1: Conexão em Tempo Real com o Servidor (Kinetic Host API)
  // ==========================================
  useEffect(() => {
    let eventSource = null;
    let fallbackTimer = null;

    const carregarHistorico = async () => {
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
      } catch {
        setStatusConexao({
          mode: 'erro',
          connected: false,
          error: 'Não foi possível comunicar com o backend local (/api/chat).',
        });
      }
    };

    // Inicia conexão SSE (Server-Sent Events) para receber mensagens em tempo real
    try {
      eventSource = new EventSource('/api/chat/stream');

      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);

          if (payload.type === 'init') {
            if (Array.isArray(payload.messages)) {
              setMensagens(payload.messages);
            }
            if (payload.status) {
              setStatusConexao(payload.status);
            }
          } else if (payload.type === 'reset') {
            setMensagens(payload.messages || []);
          } else if (payload.type === 'message' && payload.message) {
            setMensagens((msgsAntigas) => {
              // Evita duplicar caso o ID já exista na lista
              if (msgsAntigas.some((m) => m.id === payload.message.id)) {
                return msgsAntigas;
              }
              return [...msgsAntigas.slice(-99), payload.message];
            });
          } else if (payload.type === 'status' && payload.status) {
            setStatusConexao(payload.status);
          }
        } catch {
          // Ignora pacotes malformados
        }
      };

      eventSource.onerror = () => {
        // Caso o stream caia temporariamente, fazemos polling de segurança
        if (!fallbackTimer) {
          fallbackTimer = setInterval(carregarHistorico, 4000);
        }
      };
    } catch {
      carregarHistorico();
      fallbackTimer = setInterval(carregarHistorico, 4000);
    }

    return () => {
      if (eventSource) eventSource.close();
      if (fallbackTimer) clearInterval(fallbackTimer);
    };
  }, []);

  // ==========================================
  // EFEITO 2: Rolagem Automática do Chat para a última mensagem
  // ==========================================
  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [mensagens]);

  // ==========================================
  // AUXILIAR: Texto e classe do selo de status
  // ==========================================
  const obterBadgeStatus = () => {
    if (statusConexao.mode === 'ao_vivo') {
      return { classe: 'status-online', texto: 'Ao Vivo • Kinetic Host (1.20.1)' };
    }
    if (statusConexao.mode === 'simulacao') {
      return { classe: 'status-simulacao', texto: 'Modo Simulação (Configure o .env)' };
    }
    if (statusConexao.mode === 'erro') {
      return { classe: 'status-erro', texto: 'Erro de Conexão com a API' };
    }
    return { classe: 'status-conectando', texto: 'Conectando...' };
  };

  const badge = obterBadgeStatus();

  // ==========================================
  // RENDERIZAÇÃO (O Visual)
  // ==========================================
  return (
    <div className={`app-wrapper ${temaClaro ? 'tema-claro' : ''}`}>
      <header>
        <button id="btn-tema" onClick={() => setTemaClaro(!temaClaro)}>
          Trocar Tema
        </button>
        <div className="logo-container">
          <img src="/favicon.svg" alt="Logo de Midiri" className="logo" />
        </div>
      </header>

      <main className="container">
        {/* Lado Esquerdo: Chat (70%) */}
        <section className="chat-jogo">
          <div className="chat-topo">
            <h2>Chat do Servidor</h2>
            <span className={`badge-status ${badge.classe}`}>{badge.texto}</span>
          </div>

          {statusConexao.error && (
            <div className="aviso-status">
              <small>{statusConexao.error}</small>
            </div>
          )}

          <div className="mensagens-jogo" ref={chatBoxRef}>
            {mensagens.length === 0 ? (
              <p className="mensagem-vazia">Aguardando novas mensagens no servidor...</p>
            ) : (
              mensagens.map((msg) => (
                <div
                  key={msg.id}
                  className={`mensagem-linha tipo-${msg.tipo || 'chat'}`}
                >
                  {msg.horario && (
                    <span className="horario-msg">[{msg.horario}]</span>
                  )}

                  {msg.tipo !== 'sistema' && msg.jogador && (
                    <img
                      src={`https://mc-heads.net/avatar/${encodeURIComponent(msg.jogador)}/20`}
                      alt={msg.jogador}
                      className="avatar-jogador"
                      loading="lazy"
                    />
                  )}

                  {msg.tipo === 'sistema' ? (
                    <span className="texto-sistema">
                      ⚡ <strong>{msg.jogador}</strong> {msg.texto}
                    </span>
                  ) : msg.tipo === 'acao' ? (
                    <span className="texto-acao">
                      * {msg.jogador} {msg.texto}
                    </span>
                  ) : (
                    <>
                      <span className="nome-jogador">&lt;{msg.jogador}&gt;</span>{' '}
                      <span className="texto-mensagem">{msg.texto}</span>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Lado Direito: Discord (30%) */}
        <aside className="sidebar-discord">
          <div className="caixa-discord">
            <iframe
              src="https://discord.com/widget?id=1126918817201786890&theme=dark"
              width="100%"
              height="400"
              allowTransparency="true"
              frameBorder="0"
              sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
              title="Widget do Discord"
            ></iframe>
          </div>
          <a
            href="https://discord.gg/midirismp"
            target="_blank"
            rel="noreferrer"
            className="btn-discord"
          >
            Entrar no Discord
          </a>
        </aside>
      </main>

      <footer>
        <p>site feito por: Lu - Msmp9</p>
      </footer>
    </div>
  );
}

export default App;
