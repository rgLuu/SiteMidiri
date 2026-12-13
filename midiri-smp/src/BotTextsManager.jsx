import { useMemo, useState } from 'react';
import DiscordFormattingHints from './DiscordFormattingHints.jsx';

function normalizarBusca(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export default function BotTextsManager({
  botTexts,
  botConnected = false,
  onBotTextsChange,
}) {
  const [busca, setBusca] = useState('');
  const [filtroModulo, setFiltroModulo] = useState('todos');
  const [filtroEstado, setFiltroEstado] = useState('todos'); // 'todos' | 'personalizados' | 'atualizados'
  const [rascunhos, setRascunhos] = useState({}); // { [key]: string }
  const [salvandoKey, setSalvandoKey] = useState('');
  const [feedback, setFeedback] = useState(null);

  const itens = useMemo(
    () =>
      (Array.isArray(botTexts?.items) ? botTexts.items : []).filter(
        (item) => !String(item?.key || '').startsWith('tickets.') && item?.module !== 'Tickets'
      ),
    [botTexts]
  );

  const modulosDisponiveis = useMemo(() => {
    const set = new Set();
    for (const item of itens) {
      if (item.module) set.add(item.module);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [itens]);

  const resumo = useMemo(() => {
    let personalizados = 0;
    let atualizadosNoBot = 0;
    for (const item of itens) {
      if (item.isCustomized) personalizados += 1;
      if (item.defaultUpdatedSinceCustom) atualizadosNoBot += 1;
    }
    return { total: itens.length, personalizados, atualizadosNoBot };
  }, [itens]);

  const itensFiltrados = useMemo(() => {
    const termo = normalizarBusca(busca);
    return itens.filter((item) => {
      if (filtroModulo !== 'todos' && item.module !== filtroModulo) return false;
      if (filtroEstado === 'personalizados' && !item.isCustomized) return false;
      if (filtroEstado === 'atualizados' && !item.defaultUpdatedSinceCustom) return false;
      if (!termo) return true;
      return (
        normalizarBusca(item.label).includes(termo) ||
        normalizarBusca(item.command).includes(termo) ||
        normalizarBusca(item.module).includes(termo) ||
        normalizarBusca(item.key).includes(termo) ||
        normalizarBusca(item.description).includes(termo) ||
        normalizarBusca(item.value).includes(termo) ||
        normalizarBusca(item.defaultText).includes(termo)
      );
    });
  }, [itens, busca, filtroModulo, filtroEstado]);

  const valorEditado = (item) =>
    Object.prototype.hasOwnProperty.call(rascunhos, item.key) ? rascunhos[item.key] : item.value;

  const atualizarRascunho = (key, valor) => {
    setRascunhos((prev) => ({ ...prev, [key]: valor }));
  };

  const inserirPlaceholder = (item, placeholder) => {
    const atual = valorEditado(item);
    const sep = atual && !atual.endsWith(' ') && !atual.endsWith('\n') ? ' ' : '';
    atualizarRascunho(item.key, `${atual}${sep}${placeholder}`);
  };

  const handleSalvarTexto = async (item) => {
    const novoValor = valorEditado(item).trim();
    if (!novoValor) {
      setFeedback({
        tipo: 'erro',
        texto: 'O texto não pode ficar vazio. Use "Restaurar padrão" se quiser voltar ao texto original do bot.',
      });
      return;
    }

    setSalvandoKey(item.key);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/texts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: item.key, value: novoValor }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível salvar este texto.');
      }
      if (data.botTexts) {
        onBotTextsChange?.(data.botTexts);
      }
      setRascunhos((prev) => {
        const next = { ...prev };
        delete next[item.key];
        return next;
      });
      setFeedback({
        tipo: 'ok',
        texto: botConnected
          ? `Texto "${item.label}" atualizado em tempo real no MidiriBOT!`
          : `Texto "${item.label}" salvo e será aplicado assim que o bot conectar.`,
      });
    } catch (err) {
      setFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao salvar texto.' });
    } finally {
      setSalvandoKey('');
    }
  };

  const handleRestaurarPadrao = async (item) => {
    setSalvandoKey(item.key);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/texts/reset', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: item.key }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível restaurar o texto padrão.');
      }
      if (data.botTexts) {
        onBotTextsChange?.(data.botTexts);
      }
      setRascunhos((prev) => {
        const next = { ...prev };
        delete next[item.key];
        return next;
      });
      setFeedback({
        tipo: 'ok',
        texto: `Texto "${item.label}" restaurado para o padrão atual do bot.`,
      });
    } catch (err) {
      setFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao restaurar texto.' });
    } finally {
      setSalvandoKey('');
    }
  };

  return (
    <section className="admin-painel-secao" aria-label="Editor de Textos do MidiriBOT">
      <div className="admin-secao-topo">
        <div>
          <h2>Textos do Bot</h2>
          <p>
            Edite qualquer mensagem enviada pelo <strong>MidiriBOT</strong> nos comandos e eventos.
            Este catálogo é sincronizado diretamente do bot — sempre que o bot atualizar seus textos
            padrão ou ganhar novos comandos, este módulo é atualizado automaticamente.
          </p>
        </div>

        <div className="admin-punicoes-resumo">
          <span className="pill-meta">{resumo.total} textos</span>
          <span className="pill-roxo">{resumo.personalizados} personalizado(s)</span>
          {resumo.atualizadosNoBot > 0 && (
            <span className="pill-punicao alerta">
              {resumo.atualizadosNoBot} padrão(ões) atualizado(s) no bot
            </span>
          )}
          {botTexts?.catalogVersion && (
            <span className="pill-meta" title="Versão automática do catálogo sincronizado pelo bot">
              Catálogo #{botTexts.catalogVersion.slice(0, 8)}
            </span>
          )}
        </div>
      </div>

      {!botConnected && (
        <div className="aviso-status">
          <small>
            O MidiriBOT não está conectado em tempo real agora. Suas edições serão salvas e
            sincronizadas automaticamente assim que o bot reconectar.
          </small>
        </div>
      )}

      {feedback && (
        <div
          className={feedback.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
          role="status"
        >
          <span>{feedback.texto}</span>
        </div>
      )}

      {/* Filtros e Busca */}
      <div className="quiz-filtros-barra">
        <input
          type="search"
          className="admin-input quiz-busca-input"
          placeholder="Buscar por comando, módulo, título ou conteúdo da mensagem..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />

        <div className="quiz-filtros-selects">
          <select
            className="admin-input admin-select quiz-filtro-select"
            aria-label="Filtrar por módulo do bot"
            value={filtroModulo}
            onChange={(e) => setFiltroModulo(e.target.value)}
          >
            <option value="todos">Todos os módulos ({modulosDisponiveis.length})</option>
            {modulosDisponiveis.map((mod) => (
              <option key={mod} value={mod}>
                {mod}
              </option>
            ))}
          </select>

          <div className="admin-filtros-grupo" role="group" aria-label="Filtrar por estado">
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'personalizados', label: `Personalizados (${resumo.personalizados})` },
              ...(resumo.atualizadosNoBot > 0
                ? [{ id: 'atualizados', label: `Atualizados no bot (${resumo.atualizadosNoBot})` }]
                : []),
            ].map((op) => (
              <button
                key={op.id}
                type="button"
                className={`admin-filtro-pill ${filtroEstado === op.id ? 'selecionado' : ''}`}
                onClick={() => setFiltroEstado(op.id)}
              >
                {op.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Lista de Textos */}
      {itensFiltrados.length === 0 ? (
        <div className="admin-punicoes-vazio">
          {itens.length === 0
            ? 'Aguardando sincronização inicial do catálogo de textos pelo MidiriBOT...'
            : 'Nenhum texto encontrado com esse filtro.'}
        </div>
      ) : (
        <div className="bot-texts-lista">
          {itensFiltrados.map((item) => {
            const valorAtual = valorEditado(item);
            const alterado = valorAtual.trim() !== String(item.value || '').trim();
            const ocupando = salvandoKey === item.key;

            return (
              <article
                key={item.key}
                className={`bot-text-card ${item.isCustomized ? 'personalizado' : ''}`}
              >
                <div className="bot-text-topo">
                  <div className="bot-text-titulo-bloco">
                    <div className="quiz-card-badges">
                      <span className="quiz-id-badge">{item.module}</span>
                      {item.command && <span className="pill-meta">{item.command}</span>}
                      {item.isCustomized ? (
                        <span className="pill-roxo">Ativo no bot (Personalizado)</span>
                      ) : (
                        <span className="pill-meta">Padrão de fábrica</span>
                      )}
                      {item.defaultUpdatedSinceCustom && (
                        <span className="pill-punicao alerta">Novo padrão no bot</span>
                      )}
                    </div>
                    <h3>{item.label}</h3>
                    {item.description && (
                      <p className="admin-campo-desc">{item.description}</p>
                    )}
                  </div>
                  <code className="bot-text-key">{item.key}</code>
                </div>

                {Array.isArray(item.placeholders) && item.placeholders.length > 0 && (
                  <div className="bot-text-placeholders">
                    <span>Variáveis disponíveis (clique para inserir):</span>
                    {item.placeholders.map((ph) => (
                      <button
                        key={ph}
                        type="button"
                        className="bot-text-ph-btn"
                        onClick={() => inserirPlaceholder(item, ph)}
                      >
                        {ph}
                      </button>
                    ))}
                  </div>
                )}

                {item.multiline || item.maxLength > 260 ? (
                  <textarea
                    className="admin-input admin-textarea"
                    rows={item.maxLength > 1500 ? 6 : 3}
                    maxLength={item.maxLength}
                    value={valorAtual}
                    onChange={(e) => atualizarRascunho(item.key, e.target.value)}
                    aria-label={item.label}
                  />
                ) : (
                  <input
                    type="text"
                    className="admin-input"
                    maxLength={item.maxLength}
                    value={valorAtual}
                    onChange={(e) => atualizarRascunho(item.key, e.target.value)}
                    aria-label={item.label}
                  />
                )}

                <div className="bot-text-rodape">
                  <span className="bot-text-contador">
                    {valorAtual.length}/{item.maxLength} caracteres
                  </span>

                  <div className="admin-form-acoes">
                    {alterado && (
                      <button
                        type="button"
                        className="btn-admin-link"
                        disabled={ocupando}
                        onClick={() =>
                          setRascunhos((prev) => {
                            const next = { ...prev };
                            delete next[item.key];
                            return next;
                          })
                        }
                      >
                        Descartar rascunho
                      </button>
                    )}
                    {(item.isCustomized || item.defaultUpdatedSinceCustom) && (
                      <button
                        type="button"
                        className="btn-admin-secundario"
                        disabled={ocupando}
                        onClick={() => handleRestaurarPadrao(item)}
                      >
                        {item.defaultUpdatedSinceCustom
                          ? 'Adotar novo padrão do bot'
                          : 'Restaurar padrão'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-admin-salvar"
                      disabled={!alterado || ocupando}
                      onClick={() => handleSalvarTexto(item)}
                    >
                      {ocupando ? 'Salvando...' : 'Salvar texto'}
                    </button>
                  </div>
                </div>

                {item.isCustomized && (
                  <div className="bot-text-default-preview">
                    <strong>Texto original de fábrica (usado ao clicar em Restaurar padrão):</strong>
                    <pre>{item.defaultText}</pre>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <DiscordFormattingHints />
    </section>
  );
}
