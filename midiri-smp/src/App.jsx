import { useState, useEffect, useRef } from 'react';
import './App.css';

function App() {
  // ==========================================
  // ESTADOS (A "Memória" do nosso site)
  // ==========================================
  const [temaClaro, setTemaClaro] = useState(false);
  
  const [mensagens, setMensagens] = useState([
    { id: 1, jogador: "Sistema", texto: "Bem-vindo ao Midiri SMP!" }
  ]);

  const chatBoxRef = useRef(null);

// ==========================================
  // EFEITOS (Simulador do Servidor Corrigido)
  // ==========================================
  useEffect(() => {
    // 1. Declaramos as listas ANTES de tentar usá-las (isto resolve o erro da consola!)
    const mensagensTeste = [
      "Alguém tem ferro sobrando?",
      "Cuidado, tem creeper perto do spawn!",
      "Vou dormir, passem a noite por favor.",
      "Achei diamante!!",
      "Quem pegou os meus blocos de terra?",
      "O servidor está com lag?"
    ];
    
    const jogadoresTeste = ["Lu", "Steve", "Alex", "Notch", "Herobrine"];

    // 2. Iniciamos o gerador que roda a cada 3 segundos (3000ms)
    const intervalo = setInterval(() => {
      
      // 3. Sorteamos um jogador e uma mensagem das listas acima
      const jogadorSorteado = jogadoresTeste[Math.floor(Math.random() * jogadoresTeste.length)];
      const mensagemSorteada = mensagensTeste[Math.floor(Math.random() * mensagensTeste.length)];

      // 4. Injetamos as variáveis que acabámos de criar no nosso estado do React
      setMensagens((msgsAntigas) => [
        ...msgsAntigas, 
        { 
          id: Date.now(), 
          jogador: jogadorSorteado, 
          texto: mensagemSorteada // Aqui o computador já sabe o que é a mensagemSorteada!
        }
      ]);
      
    }, 3000);

    // Limpeza de segurança quando o componente for fechado
    return () => clearInterval(intervalo);
  }, []);     

  // ==========================================
  // RENDERIZAÇÃO (O Visual)
  // ==========================================
  return (
    // Se 'temaClaro' for verdadeiro, adicionamos a classe 'tema-claro'
    <div className={`app-wrapper ${temaClaro ? 'tema-claro' : ''}`}>
      
      <header>
        <button id="btn-tema" onClick={() => setTemaClaro(!temaClaro)}>
          Trocar Tema
        </button>
        <div className="logo-container">
          <img src="" alt="Logo de Midiri" className="logo" />
        </div>
      </header>

      <main className="container">
        
        {/* Lado Esquerdo: Chat (70%) */}
        <section className="chat-jogo">
          <h2>Chat do Servidor</h2>
          <div className="mensagens-jogo" ref={chatBoxRef}>
            {/* O map percorre as mensagens e cria uma linha para cada uma */}
            {mensagens.map((msg) => (
              <p key={msg.id} className="mensagem-linha">
                <span className="nome-jogador">&lt;{msg.jogador}&gt;</span> {msg.texto}
              </p>
            ))}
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
          <a href="https://discord.gg/midirismp" target="_blank" rel="noreferrer" className="btn-discord">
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