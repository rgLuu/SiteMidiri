import { useMemo, useState } from 'react';

function normalizarBusca(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatarNumero(valor) {
  return Number(valor || 0).toLocaleString('pt-BR');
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

function validarInteiroNaoNegativo(rawStr) {
  const texto = String(rawStr ?? '').trim();
  if (!texto) {
    return { ok: false, error: 'Informe um valor inteiro (0 ou maior).' };
  }
  if (!/^\d+$/.test(texto)) {
    return { ok: false, error: 'Digite apenas números inteiros (sem negativos ou decimais).' };
  }
  const num = Number(texto);
  if (!Number.isSafeInteger(num) || num < 0 || num > 1000000000) {
    return { ok: false, error: 'O valor deve estar entre 0 e 1.000.000.000.' };
  }
  return { ok: true, value: num };
}

export default function ChatPointsManager({
  pointsAdmin,
  botConnected = false,
  onPointsChange,
}) {
  const [busca, setBusca] = useState('');
  const [ordenacao, setOrdenacao] = useState('total'); // 'total' | 'chat' | 'call' | 'nome'
  const [rascunhos, setRascunhos] = useState({}); // { [userId]: string }
  const [salvandoPorId, setSalvandoPorId] = useState({}); // { [userId]: boolean }
  const [feedbackPorId, setFeedbackPorId] = useState({}); // { [userId]: { tipo, texto } }
  const [atualizando, setAtualizando] = useState(false);
  const [feedbackGeral, setFeedbackGeral] = useState(null);

  const entries = useMemo(
    () => (Array.isArray(pointsAdmin?.entries) ? pointsAdmin.entries : []),
    [pointsAdmin]
  );

  const resumo = useMemo(() => {
    let totalChat = 0;
    let totalCall = 0;
    let totalGeral = 0;
    for (const item of entries) {
      const chat = Number(item.chatPoints) || 0;
      const call = Number(item.callPoints) || 0;
      totalChat += chat;
      totalCall += call;
      totalGeral += chat + call;
    }
    return {
      totalUsers: entries.length,
      totalChat,
      totalCall,
      totalGeral,
    };
  }, [entries]);

  const entradasFiltradas = useMemo(() => {
    const termo = normalizarBusca(busca);
    const filtradas = termo
      ? entries.filter((item) => {
          const alvo = `${item.displayName || ''} ${item.username || ''} ${item.userId || ''}`;
          return normalizarBusca(alvo).includes(termo);
        })
      : entries;

    return [...filtradas].sort((a, b) => {
      if (ordenacao === 'chat') {
        return (
          (b.chatPoints || 0) - (a.chatPoints || 0) ||
          (b.totalPoints || 0) - (a.totalPoints || 0) ||
          String(a.displayName || '').localeCompare(String(b.displayName || ''), 'pt-BR')
        );
      }
      if (ordenacao === 'call') {
        return (
          (b.callPoints || 0) - (a.callPoints || 0) ||
          (b.voiceSeconds || 0) - (a.voiceSeconds || 0) ||
          String(a.displayName || '').localeCompare(String(b.displayName || ''), 'pt-BR')
        );
      }
      if (ordenacao === 'nome') {
        return String(a.displayName || '').localeCompare(String(b.displayName || ''), 'pt-BR');
      }
      return (
        (b.totalPoints || 0) - (a.totalPoints || 0) ||
        (b.chatPoints || 0) - (a.chatPoints || 0) ||
        String(a.displayName || '').localeCompare(String(b.displayName || ''), 'pt-BR')
      );
    });
  }, [entries, busca, ordenacao]);

  const valorInput = (item) =>
    Object.prototype.hasOwnProperty.call(rascunhos, item.userId)
      ? rascunhos[item.userId]
      : String(item.chatPoints ?? 0);

  const atualizarRascunho = (userId, valor) => {
    setRascunhos((prev) => ({ ...prev, [userId]: valor }));
    setFeedbackPorId((prev) => {
      if (!prev[userId]) return prev;
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  };

  const handleAtualizarDados = async () => {
    setAtualizando(true);
    setFeedbackGeral(null);
    try {
      const res = await fetch('/api/admin/bot/points/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível atualizar os pontos.');
      }
      if (data.pointsAdmin) {
        onPointsChange?.(data.pointsAdmin);
      }
      setFeedbackGeral({
        tipo: 'ok',
        texto: 'Lista de pontos atualizada com os dados mais recentes do MidiriBOT.',
      });
    } catch (err) {
      setFeedbackGeral({
        tipo: 'erro',
        texto: err?.message || 'Erro ao atualizar pontos.',
      });
    } finally {
      setAtualizando(false);
    }
  };

  const handleSalvarChatPoints = async (item) => {
    const uid = item.userId;
    const validacao = validarInteiroNaoNegativo(valorInput(item));
    if (!validacao.ok) {
      setFeedbackPorId((prev) => ({
        ...prev,
        [uid]: { tipo: 'erro', texto: validacao.error },
      }));
      return;
    }

    setSalvandoPorId((prev) => ({ ...prev, [uid]: true }));
    setFeedbackPorId((prev) => {
      if (!prev[uid]) return prev;
      const next = { ...prev };
      delete next[uid];
      return next;
    });

    try {
      const res = await fetch('/api/admin/bot/points/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: uid,
          chatPoints: validacao.value,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível salvar os pontos de chat.');
      }
      if (data.pointsAdmin) {
        onPointsChange?.(data.pointsAdmin);
      }
      setRascunhos((prev) => {
        const next = { ...prev };
        delete next[uid];
        return next;
      });
      const callMantido = data.entry?.callPoints ?? item.callPoints ?? 0;
      setFeedbackPorId((prev) => ({
        ...prev,
        [uid]: {
          tipo: 'ok',
          texto: `Salvo! Chat: ${formatarNumero(validacao.value)} (call mantido em ${formatarNumero(callMantido)}).`,
        },
      }));
    } catch (err) {
      setFeedbackPorId((prev) => ({
        ...prev,
        [uid]: {
          tipo: 'erro',
          texto: err?.message || 'Erro ao salvar pontos de chat.',
        },
      }));
    } finally {
      setSalvandoPorId((prev) => {
        const next = { ...prev };
        delete next[uid];
        return next;
      });
    }
  };

  return (
    <section className="admin-painel-secao" aria-label="Gerenciamento de Pontos de Chat">
      <div className="admin-secao-topo">
        <div>
          <h2>Pontos de Chat</h2>
          <p>
            Defina exatamente os pontos de <strong>chat</strong> de cada usuário. Os pontos de{' '}
            <strong>call (voz)</strong> ficam apenas em leitura e nunca são alterados, zerados ou
            recalculados por aqui.
          </p>
        </div>

        <div className="admin-form-acoes">
          <span className="pill-meta">
            Atualizado: {formatarDataHoraCurta(pointsAdmin?.updatedAt)}
          </span>
          <button
            type="button"
            className="btn-admin-secundario"
            onClick={handleAtualizarDados}
            disabled={atualizando || !botConnected}
          >
            {atualizando ? 'Atualizando...' : 'Atualizar dados'}
          </button>
        </div>
      </div>

      {!botConnected && (
        <div className="aviso-status">
          <small>
            O MidiriBOT não está conectado em tempo real agora. Você pode consultar o último cache,
            mas para salvar novos valores de chat o bot precisa estar online.
          </small>
        </div>
      )}

      <div className="points-chat-aviso" role="note">
        <strong>Separação garantida:</strong> cada edição atualiza somente o campo{' '}
        <code>chat_points</code> no banco do bot e recalcula o total como{' '}
        <code>chat_points + call_points</code>. O saldo de call e o ranking de horas em call
        permanecem intactos.
      </div>

      {feedbackGeral && (
        <div
          className={feedbackGeral.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
          role="status"
        >
          <span>{feedbackGeral.texto}</span>
        </div>
      )}

      <div className="playtime-resumo-grid">
        <div className="playtime-resumo-card">
          <span>Usuários listados</span>
          <strong>{formatarNumero(resumo.totalUsers)}</strong>
        </div>
        <div className="playtime-resumo-card">
          <span>Soma de Chat (editável)</span>
          <strong>{formatarNumero(resumo.totalChat)}</strong>
        </div>
        <div className="playtime-resumo-card">
          <span>Soma de Call (somente leitura)</span>
          <strong>{formatarNumero(resumo.totalCall)}</strong>
        </div>
        <div className="playtime-resumo-card">
          <span>Total Geral (Chat + Call)</span>
          <strong>{formatarNumero(resumo.totalGeral)}</strong>
        </div>
      </div>

      <div className="playtime-controles-barra">
        <div className="playtime-filtros-linha">
          <input
            type="search"
            className="admin-input"
            placeholder="Buscar por nome, nick, @username ou ID do Discord..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <select
            className="admin-input admin-select"
            aria-label="Ordenar usuários por"
            value={ordenacao}
            onChange={(e) => setOrdenacao(e.target.value)}
          >
            <option value="total">Ordenar: Total</option>
            <option value="chat">Ordenar: Pontos de chat</option>
            <option value="call">Ordenar: Pontos de call</option>
            <option value="nome">Ordenar: Nome (A–Z)</option>
          </select>
        </div>
      </div>

      {entradasFiltradas.length === 0 ? (
        <div className="admin-punicoes-vazio">
          {entries.length === 0
            ? 'Nenhum usuário encontrado ainda. Clique em "Atualizar dados" com o MidiriBOT online.'
            : 'Nenhum usuário corresponde à busca atual.'}
        </div>
      ) : (
        <div className="playtime-tabela-wrap">
          <table className="playtime-tabela points-chat-tabela">
            <thead>
              <tr>
                <th>#</th>
                <th>Usuário</th>
                <th>Pontos de Chat (editável)</th>
                <th className="col-direita">Pontos de Call (fixo)</th>
                <th className="col-direita">Total</th>
              </tr>
            </thead>
            <tbody>
              {entradasFiltradas.map((item) => {
                const uid = item.userId;
                const rawVal = valorInput(item);
                const valid = validarInteiroNaoNegativo(rawVal);
                const salvando = Boolean(salvandoPorId[uid]);
                const fb = feedbackPorId[uid] || null;
                const alterado = valid.ok && valid.value !== item.chatPoints;
                const callPts = Number(item.callPoints) || 0;
                const totalPreview = valid.ok ? valid.value + callPts : item.totalPoints;

                return (
                  <tr key={uid}>
                    <td>
                      <span
                        className={`playtime-pos-badge ${
                          item.position && item.position <= 3 ? `top-${item.position}` : ''
                        }`}
                      >
                        {item.position ? `#${item.position}` : '—'}
                      </span>
                    </td>

                    <td>
                      <div className="points-chat-usuario">
                        <strong>{item.displayName}</strong>
                        <span className="points-chat-sub">
                          {item.username ? `@${item.username} • ` : ''}
                          ID: <code>{uid}</code>
                        </span>
                      </div>
                    </td>

                    <td>
                      <div className="points-chat-editor-cell">
                        <div className="points-chat-editor-row">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={1000000000}
                            step={1}
                            className="admin-input points-chat-input"
                            aria-label={`Pontos de chat de ${item.displayName}`}
                            value={rawVal}
                            disabled={salvando}
                            onChange={(e) => atualizarRascunho(uid, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSalvarChatPoints(item);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn-admin-salvar points-chat-btn-salvar"
                            onClick={() => handleSalvarChatPoints(item)}
                            disabled={salvando || !botConnected}
                          >
                            {salvando ? 'Salvando...' : 'Salvar'}
                          </button>
                        </div>

                        {fb && (
                          <span
                            className={`points-chat-feedback ${fb.tipo}`}
                            role="status"
                          >
                            {fb.texto}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="col-direita">
                      <div className="points-chat-call-cell">
                        <span
                          className="points-chat-call-badge"
                          title="Pontos de call protegidos (somente leitura)"
                        >
                          {formatarNumero(callPts)}
                        </span>
                        <span className="points-chat-sub">
                          {item.voiceFormatted || '0s'} em call
                        </span>
                      </div>
                    </td>

                    <td className="col-direita">
                      <div className="points-chat-total-cell">
                        <strong>{formatarNumero(totalPreview)}</strong>
                        {alterado && (
                          <span className="points-chat-delta">
                            era {formatarNumero(item.totalPoints)}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
