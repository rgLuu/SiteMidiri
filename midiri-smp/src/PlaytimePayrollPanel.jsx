import { useMemo, useState } from 'react';

function IconeRelogio() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function formatarDataHoraCurta(iso) {
  if (!iso) return 'Aguardando sincronização';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Aguardando sincronização';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatarHorasMinutos(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const totalMin = Math.floor(secs / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function ordenarEntradas(lista, modoOrdenacao) {
  return [...lista].sort((a, b) => {
    if (modoOrdenacao === 'nivel') {
      return (
        (b.highestLevel || 0) - (a.highestLevel || 0) ||
        (b.weeklySeconds || 0) - (a.weeklySeconds || 0) ||
        String(a.realNick || '').localeCompare(String(b.realNick || ''), 'pt-BR')
      );
    }
    return (
      (b.weeklySeconds || 0) - (a.weeklySeconds || 0) ||
      (b.highestLevel || 0) - (a.highestLevel || 0) ||
      String(a.realNick || '').localeCompare(String(b.realNick || ''), 'pt-BR')
    );
  });
}

export default function PlaytimePayrollPanel({
  playtimePayroll,
  botConnected,
  onPlaytimeChange,
}) {
  const [dadosSemanaCustom, setDadosSemanaCustom] = useState(null);
  const [profissaoFiltro, setProfissaoFiltro] = useState('todas');
  const [modoVisualizacao, setModoVisualizacao] = useState('tabela'); // 'tabela' | 'agrupado'
  const [ordenacao, setOrdenacao] = useState('horas'); // 'horas' | 'nivel'
  const [busca, setBusca] = useState('');
  const [apenasComHoras, setApenasComHoras] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [carregandoSemana, setCarregandoSemana] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const snapshotAtivo = dadosSemanaCustom || playtimePayroll || {};
  const entries = useMemo(
    () => (Array.isArray(snapshotAtivo.entries) ? snapshotAtivo.entries : []),
    [snapshotAtivo.entries]
  );
  const weeks =
    Array.isArray(snapshotAtivo.weeks) && snapshotAtivo.weeks.length > 0
      ? snapshotAtivo.weeks
      : Array.isArray(playtimePayroll?.weeks)
        ? playtimePayroll.weeks
        : [];

  const resumoProfissoes = useMemo(() => {
    const mapa = new Map();
    let semProfissao = 0;

    for (const item of entries) {
      const profs = Array.isArray(item.topProfessions) ? item.topProfessions : [];
      if (profs.length === 0) {
        semProfissao += 1;
        continue;
      }
      for (const p of profs) {
        const atual = mapa.get(p) || { name: p, count: 0, totalSeconds: 0 };
        atual.count += 1;
        atual.totalSeconds += Number(item.weeklySeconds) || 0;
        mapa.set(p, atual);
      }
    }

    const lista = Array.from(mapa.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );
    return { lista, semProfissao };
  }, [entries]);

  const entradasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const filtradas = entries.filter((item) => {
      const profs = Array.isArray(item.topProfessions) ? item.topProfessions : [];
      if (profissaoFiltro === '__sem_profissao__') {
        if (profs.length > 0) return false;
      } else if (profissaoFiltro !== 'todas') {
        if (!profs.includes(profissaoFiltro)) return false;
      }
      if (apenasComHoras && !(Number(item.weeklySeconds) > 0)) {
        return false;
      }
      if (termo) {
        const alvo = `${item.realNick || ''} ${item.characterName || ''} ${profs.join(' ')}`.toLowerCase();
        if (!alvo.includes(termo)) return false;
      }
      return true;
    });

    return ordenarEntradas(filtradas, ordenacao);
  }, [entries, profissaoFiltro, apenasComHoras, busca, ordenacao]);

  const gruposPorProfissao = useMemo(() => {
    const mapa = new Map();
    for (const item of entradasFiltradas) {
      const profs = Array.isArray(item.topProfessions) ? item.topProfessions : [];
      const chaves =
        profs.length === 0
          ? ['Sem profissão']
          : profissaoFiltro !== 'todas' && profissaoFiltro !== '__sem_profissao__'
            ? profs.filter((p) => p === profissaoFiltro)
            : profs;

      for (const nomeGrupo of chaves) {
        if (!mapa.has(nomeGrupo)) {
          mapa.set(nomeGrupo, []);
        }
        mapa.get(nomeGrupo).push(item);
      }
    }

    return Array.from(mapa.entries())
      .map(([profName, groupItems]) => {
        const sorted = ordenarEntradas(groupItems, 'horas');
        const totalSeconds = sorted.reduce((acc, it) => acc + (Number(it.weeklySeconds) || 0), 0);
        return {
          profName,
          items: sorted,
          totalSeconds,
        };
      })
      .sort((a, b) => {
        if (a.profName === 'Sem profissão') return 1;
        if (b.profName === 'Sem profissão') return -1;
        return b.totalSeconds - a.totalSeconds || a.profName.localeCompare(b.profName, 'pt-BR');
      });
  }, [entradasFiltradas, profissaoFiltro]);

  const metricas = useMemo(() => {
    let comHoras = 0;
    let totalSeconds = 0;
    for (const item of entradasFiltradas) {
      const secs = Number(item.weeklySeconds) || 0;
      if (secs > 0) comHoras += 1;
      totalSeconds += secs;
    }
    return {
      totalJogadores: entradasFiltradas.length,
      comHoras,
      totalFormatado: formatarHorasMinutos(totalSeconds),
      profissoesAtivas: resumoProfissoes.lista.length,
    };
  }, [entradasFiltradas, resumoProfissoes.lista.length]);

  const handleTrocarSemana = async (targetWeekStart) => {
    setFeedback(null);
    if (!targetWeekStart || targetWeekStart === playtimePayroll?.weekStart) {
      setDadosSemanaCustom(null);
      return;
    }
    setCarregandoSemana(true);
    try {
      const res = await fetch(
        `/api/admin/bot/playtime/professions?weekStart=${encodeURIComponent(targetWeekStart)}`,
        { credentials: 'same-origin', cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok || !data?.ok || !data.playtimePayroll) {
        throw new Error(data?.error || 'Não foi possível carregar os dados dessa semana.');
      }
      setDadosSemanaCustom(data.playtimePayroll);
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao carregar histórico semanal.',
      });
    } finally {
      setCarregandoSemana(false);
    }
  };

  const handleAtualizarDados = async () => {
    setAtualizando(true);
    setFeedback(null);
    try {
      const weekStart = snapshotAtivo.weekStart || undefined;
      const res = await fetch('/api/admin/bot/playtime/professions/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(weekStart ? { weekStart } : {}),
          forceSync: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data.playtimePayroll) {
        throw new Error(data?.error || 'Não foi possível atualizar as horas jogadas.');
      }
      const nextSnap = data.playtimePayroll;
      if (nextSnap.isCurrentWeek) {
        setDadosSemanaCustom(null);
        onPlaytimeChange?.(nextSnap);
      } else {
        setDadosSemanaCustom(nextSnap);
      }
      setFeedback({
        tipo: nextSnap.syncWarning ? 'erro' : 'ok',
        texto: nextSnap.syncWarning
          ? `Dados locais carregados com aviso: ${nextSnap.syncWarning}`
          : 'Ranking de horas por profissão atualizado com o servidor Minecraft!',
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao atualizar horas jogadas.',
      });
    } finally {
      setAtualizando(false);
    }
  };

  return (
    <section className="admin-painel-secao" aria-label="Top horas jogadas por profissão">
      <div className="admin-secao-topo">
        <div className="admin-secao-titulo-grupo">
          <div className="admin-banner-icone">
            <IconeRelogio />
          </div>
          <div>
            <h2>Top Horas por Profissão</h2>
            <p>
              Ranking semanal sincronizado diretamente com o comando{' '}
              <code>/profhorasjog</code> do MidiriBOT para controle de pagamento por profissão
              (desconsiderando <em>Magicista</em> e <em>Combatente</em>).
            </p>
          </div>
        </div>

        <div className="admin-form-acoes">
          {snapshotAtivo.weekLabel && (
            <span className="pill-meta">{snapshotAtivo.weekLabel}</span>
          )}
          <span className="pill-meta">
            Atualizado: {formatarDataHoraCurta(snapshotAtivo.updatedAt)}
          </span>
          <button
            type="button"
            className="btn-admin-salvar"
            onClick={handleAtualizarDados}
            disabled={atualizando || carregandoSemana || !botConnected}
            title={
              botConnected
                ? 'Sincronizar horas e fichas agora pelo SFTP do servidor'
                : 'Aguarde o MidiriBOT ficar online para atualizar pelo SFTP'
            }
          >
            {atualizando ? 'Atualizando...' : 'Atualizar dados'}
          </button>
        </div>
      </div>

      {!botConnected && (
        <div className="aviso-status">
          <small>
            O MidiriBOT está offline no momento — exibindo os últimos dados em cache sincronizados
            pelo bot.
          </small>
        </div>
      )}

      {snapshotAtivo.syncWarning && (
        <div className="admin-alerta-erro" role="status">
          <span>{snapshotAtivo.syncWarning}</span>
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

      {/* Resumo numérico */}
      <div className="playtime-resumo-grid">
        <div className="playtime-resumo-card">
          <span>Jogadores listados</span>
          <strong>{metricas.totalJogadores}</strong>
        </div>
        <div className="playtime-resumo-card">
          <span>Ativos na semana (&gt; 0m)</span>
          <strong>{metricas.comHoras}</strong>
        </div>
        <div className="playtime-resumo-card">
          <span>Soma de horas no filtro</span>
          <strong>{metricas.totalFormatado}</strong>
        </div>
        <div className="playtime-resumo-card">
          <span>Profissões encontradas</span>
          <strong>{metricas.profissoesAtivas}</strong>
        </div>
      </div>

      {/* Barra de filtros e controles */}
      <div className="playtime-controles-barra">
        <div className="playtime-filtros-linha">
          <div className="admin-campo">
            <span className="admin-campo-label">Filtrar por profissão</span>
            <select
              className="admin-input"
              aria-label="Filtrar por profissão"
              value={profissaoFiltro}
              onChange={(e) => setProfissaoFiltro(e.target.value)}
            >
              <option value="todas">Todas as profissões ({entries.length})</option>
              {resumoProfissoes.lista.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name} ({p.count})
                </option>
              ))}
              {resumoProfissoes.semProfissao > 0 && (
                <option value="__sem_profissao__">
                  Sem profissão ({resumoProfissoes.semProfissao})
                </option>
              )}
            </select>
          </div>

          <div className="admin-campo">
            <span className="admin-campo-label">Buscar jogador</span>
            <input
              type="search"
              className="admin-input"
              placeholder="Nick, personagem ou profissão..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>

          <div className="admin-campo">
            <span className="admin-campo-label">Ordenação</span>
            <select
              className="admin-input"
              aria-label="Ordenar ranking"
              value={ordenacao}
              onChange={(e) => setOrdenacao(e.target.value)}
            >
              <option value="horas">Maior para menor tempo jogado</option>
              <option value="nivel">Ordem do /profhorasjog (maior nível)</option>
            </select>
          </div>

          {weeks.length > 0 && (
            <div className="admin-campo">
              <span className="admin-campo-label">Semana (BRT)</span>
              <select
                className="admin-input"
                aria-label="Selecionar semana"
                value={snapshotAtivo.weekStart || weeks[0].weekStart}
                onChange={(e) => handleTrocarSemana(e.target.value)}
                disabled={carregandoSemana}
              >
                {weeks.map((w) => (
                  <option key={w.weekStart} value={w.weekStart}>
                    {w.label}
                    {w.isCurrentWeek ? ' (Atual)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="playtime-opcoes-linha">
          <div className="embed-modo-switch" role="tablist" aria-label="Formato de exibição">
            <button
              type="button"
              role="tab"
              aria-selected={modoVisualizacao === 'tabela'}
              className={`admin-tab-btn ${modoVisualizacao === 'tabela' ? 'ativa' : ''}`}
              onClick={() => setModoVisualizacao('tabela')}
            >
              Ranking (Tabela)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modoVisualizacao === 'agrupado'}
              className={`admin-tab-btn ${modoVisualizacao === 'agrupado' ? 'ativa' : ''}`}
              onClick={() => setModoVisualizacao('agrupado')}
            >
              Agrupado por profissão
            </button>
          </div>

          <label className="embed-inline-check">
            <input
              type="checkbox"
              checked={apenasComHoras}
              onChange={(e) => setApenasComHoras(e.target.checked)}
            />
            <span>Mostrar apenas jogadores com horas (&gt; 0m)</span>
          </label>
        </div>

        {resumoProfissoes.lista.length > 0 && (
          <div className="playtime-prof-pills" aria-label="Filtro rápido por profissão">
            <button
              type="button"
              className={`admin-filtro-pill ${profissaoFiltro === 'todas' ? 'selecionado' : ''}`}
              onClick={() => setProfissaoFiltro('todas')}
            >
              Todas ({entries.length})
            </button>
            {resumoProfissoes.lista.map((p) => (
              <button
                key={p.name}
                type="button"
                className={`admin-filtro-pill ${profissaoFiltro === p.name ? 'selecionado' : ''}`}
                onClick={() =>
                  setProfissaoFiltro((prev) => (prev === p.name ? 'todas' : p.name))
                }
              >
                {p.name} ({p.count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Conteúdo: Tabela ou Agrupado por Profissão */}
      {carregandoSemana ? (
        <div className="admin-punicoes-vazio">Carregando dados da semana selecionada...</div>
      ) : entradasFiltradas.length === 0 ? (
        <div className="admin-punicoes-vazio">
          {entries.length === 0
            ? 'Nenhum dado de profissões/horas sincronizado ainda. Clique em "Atualizar dados" com o bot conectado.'
            : 'Nenhum jogador encontrado com os filtros selecionados.'}
        </div>
      ) : modoVisualizacao === 'tabela' ? (
        <div className="playtime-tabela-wrap">
          <table className="playtime-tabela">
            <thead>
              <tr>
                <th>#</th>
                <th>Jogador</th>
                <th>Profissão principal</th>
                <th className="col-direita">Horas jogadas</th>
              </tr>
            </thead>
            <tbody>
              {entradasFiltradas.map((item, idx) => {
                const pos = idx + 1;
                const profs = Array.isArray(item.topProfessions) ? item.topProfessions : [];
                const temHoras = Number(item.weeklySeconds) > 0;
                const destaqueTop = ordenacao === 'horas' && temHoras && pos <= 3;

                return (
                  <tr
                    key={`${item.minecraftUuid || item.realNick}-${idx}`}
                    className={!temHoras ? 'linha-sem-horas' : ''}
                  >
                    <td>
                      <span
                        className={`playtime-pos-badge ${destaqueTop ? `top-${pos}` : ''}`}
                      >
                        #{pos}
                      </span>
                    </td>
                    <td>
                      <div className="playtime-jogador-celula">
                        <strong>{item.realNick}</strong>
                        {item.characterName && item.characterName !== 'Sem ficha' && (
                          <span>{item.characterName}</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="playtime-prof-badges">
                        {profs.length > 0 && item.highestLevel > 0 ? (
                          <>
                            <span className="pill-meta">{profs.join(' / ')}</span>
                            <span className="playtime-nivel-tag">Nv. {item.highestLevel}</span>
                          </>
                        ) : (
                          <span className="playtime-sem-prof">Nenhuma (0)</span>
                        )}
                      </div>
                    </td>
                    <td className="col-direita">
                      <span className={`playtime-horas-valor ${temHoras ? 'ativo' : 'zero'}`}>
                        {item.formattedHours || formatarHorasMinutos(item.weeklySeconds)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="playtime-grupos-grid">
          {gruposPorProfissao.map((grupo) => (
            <article key={grupo.profName} className="playtime-grupo-card">
              <header className="playtime-grupo-topo">
                <div>
                  <h3>{grupo.profName}</h3>
                  <span>
                    {grupo.items.length} {grupo.items.length === 1 ? 'jogador' : 'jogadores'}
                  </span>
                </div>
                <span className="pill-meta">
                  Total: {formatarHorasMinutos(grupo.totalSeconds)}
                </span>
              </header>

              <ol className="playtime-grupo-lista">
                {grupo.items.map((item, idx) => {
                  const pos = idx + 1;
                  const temHoras = Number(item.weeklySeconds) > 0;
                  return (
                    <li
                      key={`${grupo.profName}-${item.minecraftUuid || item.realNick}`}
                      className={`playtime-grupo-item ${!temHoras ? 'sem-horas' : ''}`}
                    >
                      <div className="playtime-grupo-esq">
                        <span
                          className={`playtime-pos-badge ${temHoras && pos <= 3 ? `top-${pos}` : ''}`}
                        >
                          #{pos}
                        </span>
                        <div className="playtime-jogador-celula">
                          <strong>{item.realNick}</strong>
                          <span>
                            {item.characterName !== 'Sem ficha' ? `${item.characterName} • ` : ''}
                            Nv. {item.highestLevel}
                          </span>
                        </div>
                      </div>
                      <span className={`playtime-horas-valor ${temHoras ? 'ativo' : 'zero'}`}>
                        {item.formattedHours || formatarHorasMinutos(item.weeklySeconds)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
