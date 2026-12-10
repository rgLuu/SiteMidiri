import { useEffect, useMemo, useState } from 'react';
import ChannelSearchSelect from './ChannelSearchSelect.jsx';
import DiscordFormattingHints, { renderDiscordPreviewText } from './DiscordFormattingHints.jsx';

function formatarDuracaoInatividade(segundos) {
  const s = Math.max(0, Math.floor(Number(segundos) || 0));
  if (s < 60) return 'menos de 1 min';
  const mins = Math.floor(s / 60);
  if (mins < 60) return `${mins} min`;
  const horas = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (horas < 24) {
    return remMins > 0 ? `${horas}h ${remMins}m` : `${horas}h`;
  }
  const dias = Math.floor(horas / 24);
  const remHoras = horas % 24;
  return remHoras > 0 ? `${dias}d ${remHoras}h` : `${dias}d`;
}

function nivelInatividade(segundos) {
  const s = Math.max(0, Number(segundos) || 0);
  if (s >= 48 * 3600) return 'critico'; // >= 48h
  if (s >= 12 * 3600) return 'alerta'; // 12h - 48h
  return 'recente'; // < 12h
}

function formatarDataHoraCurta(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function iniciaisDoNome(nome) {
  return (
    String(nome || '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || '?'
  );
}

function criarOpcaoVazia(indice = 1) {
  return {
    id: `opt_${Date.now().toString(36)}_${indice}`,
    label: '',
    description: '',
    emoji: '🎫',
    categoryId: '',
    welcomeMessage: '',
    staffRoleIds: [],
    enabled: true,
  };
}

function normalizarPainelParaEstado(panel) {
  const src = panel && typeof panel === 'object' ? panel : {};
  const opts =
    Array.isArray(src.options) && src.options.length > 0
      ? src.options.map((o, idx) => ({
          id: o.id || `opt_${idx + 1}`,
          label: o.label || '',
          description: o.description || '',
          emoji: o.emoji || '',
          categoryId: o.categoryId || '',
          welcomeMessage: o.welcomeMessage || '',
          staffRoleIds: Array.isArray(o.staffRoleIds) ? o.staffRoleIds : [],
          enabled: o.enabled !== false,
        }))
      : [
          {
            id: 'suporte',
            label: 'Suporte Geral',
            description: 'Dúvidas gerais, problemas técnicos ou ajuda no servidor.',
            emoji: '🎫',
            categoryId: '',
            welcomeMessage: '',
            staffRoleIds: [],
            enabled: true,
          },
        ];

  return {
    channelId: src.channelId || '',
    messageId: src.messageId || '',
    title: src.title || 'Central de Atendimento — Midiri SMP',
    description:
      src.description ||
      'Precisa de ajuda, quer fazer uma denúncia ou tirar alguma dúvida?\nSelecione abaixo a opção correspondente para abrir um ticket privado com a equipe.',
    color: src.color || '#9333ea',
    imageUrl: src.imageUrl || '',
    footerText: src.footerText || 'Midiri SMP • Sistema de Tickets',
    selectPlaceholder: src.selectPlaceholder || 'Selecione o motivo do seu ticket...',
    interactionMode: src.interactionMode === 'buttons' ? 'buttons' : 'select',
    defaultCategoryId: src.defaultCategoryId || '',
    staffRoleIds: Array.isArray(src.staffRoleIds) ? src.staffRoleIds : [],
    maxOpenPerUser: Number(src.maxOpenPerUser) || 3,
    options: opts,
  };
}

export default function TicketsManager({
  ticketsData,
  channels = [],
  categories = [],
  roles = [],
  botConnected = false,
  onTicketsChange,
}) {
  const [subAba, setSubAba] = useState('lista'); // 'lista' | 'config'
  const [abaHistorico, setAbaHistorico] = useState('abertos'); // 'abertos' | 'fechados'
  const [ordenacao, setOrdenacao] = useState('inativos'); // 'inativos' | 'recentes' | 'numero'
  const [filtroOpcao, setFiltroOpcao] = useState('todas');
  const [busca, setBusca] = useState('');

  const [draftPanelForm, setDraftPanelForm] = useState(null);
  const [salvandoPainel, setSalvandoPainel] = useState(false);
  const [publicandoPainel, setPublicandoPainel] = useState(false);
  const [ticketParaFechar, setTicketParaFechar] = useState(null);
  const [ticketParaExcluir, setTicketParaExcluir] = useState(null);
  const [motivoFechar, setMotivoFechar] = useState('');
  const [acaoTicketId, setAcaoTicketId] = useState('');
  const [alternandoOpcaoId, setAlternandoOpcaoId] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());

  // Atualiza contador visual de inatividade a cada 30s
  useEffect(() => {
    const timer = setInterval(() => setAgoraMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const painelBase = useMemo(
    () => normalizarPainelParaEstado(ticketsData?.panel),
    [ticketsData]
  );
  const panelForm = draftPanelForm ?? painelBase;
  const painelEditado = draftPanelForm !== null;

  const listaCategorias = useMemo(
    () => (Array.isArray(categories) ? categories : []),
    [categories]
  );
  const listaCargos = useMemo(() => (Array.isArray(roles) ? roles : []), [roles]);

  const ticketsAbertos = useMemo(() => {
    const raw = Array.isArray(ticketsData?.open) ? ticketsData.open : [];
    return raw.map((item) => {
      const refIso = item.lastActivityAt || item.createdAt;
      const refMs = refIso ? Date.parse(refIso) : NaN;
      const inativoSeg = Number.isFinite(refMs)
        ? Math.max(0, Math.floor((agoraMs - refMs) / 1000))
        : Number(item.inactiveSeconds) || 0;
      return { ...item, liveInactiveSeconds: inativoSeg };
    });
  }, [ticketsData, agoraMs]);

  const ticketsFechados = useMemo(
    () => (Array.isArray(ticketsData?.closed) ? ticketsData.closed : []),
    [ticketsData]
  );

  const ticketsExcluidos = useMemo(
    () => (Array.isArray(ticketsData?.deleted) ? ticketsData.deleted : []),
    [ticketsData]
  );

  const totalInativos24h = useMemo(
    () => ticketsAbertos.filter((t) => t.liveInactiveSeconds >= 24 * 3600).length,
    [ticketsAbertos]
  );

  const opcoesPresentes = useMemo(() => {
    const set = new Set();
    for (const t of ticketsAbertos) {
      if (t.optionLabel) set.add(t.optionLabel);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [ticketsAbertos]);

  const abertosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const filtrados = ticketsAbertos.filter((t) => {
      if (filtroOpcao !== 'todas' && t.optionLabel !== filtroOpcao) return false;
      if (!q) return true;
      return (
        String(t.number).includes(q) ||
        String(t.channelName || '').toLowerCase().includes(q) ||
        String(t.creatorName || '').toLowerCase().includes(q) ||
        String(t.creatorUsername || '').toLowerCase().includes(q) ||
        String(t.optionLabel || '').toLowerCase().includes(q) ||
        String(t.categoryName || '').toLowerCase().includes(q) ||
        String(t.claimedByName || '').toLowerCase().includes(q)
      );
    });

    const ordenados = [...filtrados];
    if (ordenacao === 'inativos') {
      ordenados.sort((a, b) => b.liveInactiveSeconds - a.liveInactiveSeconds || a.number - b.number);
    } else if (ordenacao === 'recentes') {
      ordenados.sort((a, b) => a.liveInactiveSeconds - b.liveInactiveSeconds || b.number - a.number);
    } else {
      ordenados.sort((a, b) => b.number - a.number);
    }
    return ordenados;
  }, [ticketsAbertos, filtroOpcao, busca, ordenacao]);

  const fechadosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return ticketsFechados;
    return ticketsFechados.filter(
      (t) =>
        String(t.number).includes(q) ||
        String(t.channelName || '').toLowerCase().includes(q) ||
        String(t.creatorName || '').toLowerCase().includes(q) ||
        String(t.optionLabel || '').toLowerCase().includes(q) ||
        String(t.closedBy || '').toLowerCase().includes(q)
    );
  }, [ticketsFechados, busca]);

  const excluidosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return ticketsExcluidos;
    return ticketsExcluidos.filter(
      (t) =>
        String(t.number).includes(q) ||
        String(t.channelName || '').toLowerCase().includes(q) ||
        String(t.creatorName || '').toLowerCase().includes(q) ||
        String(t.optionLabel || '').toLowerCase().includes(q) ||
        String(t.deletedBy || t.closedBy || '').toLowerCase().includes(q)
    );
  }, [ticketsExcluidos, busca]);

  const atualizarPainel = (updater) => {
    setDraftPanelForm((prev) => {
      const base = prev ?? painelBase;
      return typeof updater === 'function' ? updater(base) : updater;
    });
  };

  const atualizarCampoPainel = (campo, valor) => {
    atualizarPainel((prev) => ({ ...prev, [campo]: valor }));
  };

  const toggleCargoEquipePadrao = (roleId) => {
    atualizarPainel((prev) => {
      const atual = prev.staffRoleIds || [];
      const existe = atual.includes(roleId);
      return {
        ...prev,
        staffRoleIds: existe ? atual.filter((r) => r !== roleId) : [...atual, roleId],
      };
    });
  };

  const adicionarOpcao = () => {
    if (panelForm.options.length >= 25) return;
    atualizarPainel((prev) => ({
      ...prev,
      options: [...prev.options, criarOpcaoVazia(prev.options.length + 1)],
    }));
  };

  const atualizarOpcao = (idx, campo, valor) => {
    atualizarPainel((prev) => ({
      ...prev,
      options: prev.options.map((opt, i) => (i === idx ? { ...opt, [campo]: valor } : opt)),
    }));
  };

  const moverOpcao = (idx, dir) => {
    atualizarPainel((prev) => {
      const next = [...prev.options];
      const destino = idx + dir;
      if (destino < 0 || destino >= next.length) return prev;
      const [movida] = next.splice(idx, 1);
      next.splice(destino, 0, movida);
      return { ...prev, options: next };
    });
  };

  const removerOpcao = (idx) => {
    if (panelForm.options.length <= 1) return;
    atualizarPainel((prev) => ({
      ...prev,
      options: prev.options.filter((_, i) => i !== idx),
    }));
  };

  const montarPayloadPainel = () => {
    const opcoesValidas = panelForm.options
      .map((o) => ({
        ...o,
        label: o.label.trim(),
        description: o.description.trim(),
        emoji: o.emoji.trim(),
        categoryId: o.categoryId || null,
        welcomeMessage: o.welcomeMessage.trim(),
        enabled: o.enabled !== false,
      }))
      .filter((o) => o.label);

    return {
      ...panelForm,
      channelId: panelForm.channelId || null,
      defaultCategoryId: panelForm.defaultCategoryId || null,
      maxOpenPerUser: Math.max(1, Math.min(10, Number(panelForm.maxOpenPerUser) || 3)),
      options: opcoesValidas,
    };
  };

  const handleToggleRapidoOpcao = async (optId) => {
    const base = montarPayloadPainel();
    const alvo = base.options.find((o) => o.id === optId);
    if (!alvo) return;
    const proximoEstado = alvo.enabled === false;
    const proximoPayload = {
      ...base,
      options: base.options.map((o) =>
        o.id === optId ? { ...o, enabled: proximoEstado } : o
      ),
    };

    setAlternandoOpcaoId(optId);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/tickets/panel', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ panel: proximoPayload }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível alternar a opção de ticket.');
      }
      if (data.tickets) {
        onTicketsChange?.(data.tickets);
      }
      setDraftPanelForm(null);
      setFeedback({
        tipo: 'ok',
        texto: proximoEstado
          ? `Opção "${alvo.label}" reativada e atualizada no painel do Discord.`
          : `Opção "${alvo.label}" pausada temporariamente no Discord.`,
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao alternar opção de ticket.',
      });
    } finally {
      setAlternandoOpcaoId('');
    }
  };

  const handleSalvarPainel = async () => {
    const payload = montarPayloadPainel();
    if (payload.options.length === 0) {
      setFeedback({ tipo: 'erro', texto: 'Adicione pelo menos uma opção de ticket com nome.' });
      return;
    }

    setSalvandoPainel(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/tickets/panel', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ panel: payload }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível salvar a configuração de tickets.');
      }
      if (data.tickets) {
        onTicketsChange?.(data.tickets);
      }
      setDraftPanelForm(null);
      setFeedback({
        tipo: 'ok',
        texto: 'Configuração de tickets salva com sucesso!',
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao salvar configuração de tickets.',
      });
    } finally {
      setSalvandoPainel(false);
    }
  };

  const handlePublicarPainel = async (forceNew = false) => {
    const payload = montarPayloadPainel();
    if (!payload.channelId) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione o canal do Discord onde a mensagem de tickets deve ser enviada.',
      });
      return;
    }
    if (payload.options.length === 0) {
      setFeedback({ tipo: 'erro', texto: 'Adicione pelo menos uma opção de ticket com nome.' });
      return;
    }

    setPublicandoPainel(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/tickets/publish', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ panel: payload, forceNew }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível publicar o painel de tickets no Discord.');
      }
      if (data.tickets) {
        onTicketsChange?.(data.tickets);
      }
      setDraftPanelForm(null);
      const chNome = data.channelName ? `#${data.channelName}` : `ID ${data.channelId}`;
      setFeedback({
        tipo: 'ok',
        texto: forceNew
          ? `Nova mensagem de tickets enviada em ${chNome}!`
          : `Painel de tickets publicado/atualizado com sucesso em ${chNome}!`,
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao publicar painel de tickets.',
      });
    } finally {
      setPublicandoPainel(false);
    }
  };

  const confirmarFecharTicket = async () => {
    if (!ticketParaFechar?.id) return;
    const target = ticketParaFechar;
    const motivo = motivoFechar.trim();
    setTicketParaFechar(null);
    setMotivoFechar('');
    setAcaoTicketId(target.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/tickets/close', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId: target.id,
          reason: motivo || '',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível fechar o ticket.');
      }
      if (data.tickets) onTicketsChange?.(data.tickets);
      setFeedback({
        tipo: 'ok',
        texto: `Ticket #${target.number} fechado e renomeado para #${data.channelName || `fechado-${target.number}`}. Você pode reabrir ou excluir na aba Fechados.`,
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao fechar o ticket.',
      });
    } finally {
      setAcaoTicketId('');
    }
  };

  const handleReabrirTicket = async (target) => {
    setAcaoTicketId(target.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/tickets/reopen', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: target.id }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível reabrir o ticket.');
      }
      if (data.tickets) onTicketsChange?.(data.tickets);
      setFeedback({
        tipo: 'ok',
        texto: `Ticket #${target.number} reaberto com sucesso (#${data.channelName || target.channelName}).`,
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao reabrir o ticket.',
      });
    } finally {
      setAcaoTicketId('');
    }
  };

  const confirmarExcluirTicket = async () => {
    if (!ticketParaExcluir?.id) return;
    const target = ticketParaExcluir;
    setTicketParaExcluir(null);
    setAcaoTicketId(target.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/tickets/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: target.id }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível excluir o canal do ticket.');
      }
      if (data.tickets) onTicketsChange?.(data.tickets);
      setFeedback({
        tipo: 'ok',
        texto: `Ticket #${target.number} excluído no Discord e movido para o histórico.`,
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao excluir o ticket.',
      });
    } finally {
      setAcaoTicketId('');
    }
  };

  const canalPublicado = ticketsData?.panel?.channelId
    ? channels.find((c) => c.id === ticketsData.panel.channelId) || null
    : null;

  return (
    <section className="admin-painel-secao" aria-label="Sistema de Tickets do MidiriBOT">
      <div className="admin-secao-topo">
        <div>
          <h2>Sistema de Tickets</h2>
          <p>
            Configure a mensagem e as opções de atendimento no Discord e acompanhe os tickets
            abertos com destaque para os que estão inativos há mais tempo.
          </p>
        </div>

        <div className="admin-punicoes-resumo">
          <span className={`pill-punicao ${ticketsAbertos.length > 0 ? 'alerta' : 'limpo'}`}>
            {ticketsAbertos.length}{' '}
            {ticketsAbertos.length === 1 ? 'ticket aberto' : 'tickets abertos'}
          </span>
          {totalInativos24h > 0 && (
            <span className="pill-punicao ban">{totalInativos24h} inativo(s) +24h</span>
          )}
          <span className="pill-meta">{ticketsFechados.length} fechado(s)</span>
        </div>
      </div>

      {/* Sub-abas internas: Visualização de Tickets x Configuração do Painel */}
      <div className="admin-punicoes-barra">
        <div className="admin-punicoes-tabs" role="tablist" aria-label="Seções de Tickets">
          <button
            type="button"
            role="tab"
            aria-selected={subAba === 'lista'}
            className={`admin-tab-btn ${subAba === 'lista' ? 'ativa' : ''}`}
            onClick={() => setSubAba('lista')}
          >
            Visualizar Tickets ({ticketsAbertos.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subAba === 'config'}
            className={`admin-tab-btn ${subAba === 'config' ? 'ativa' : ''}`}
            onClick={() => setSubAba('config')}
          >
            Configurar Mensagem e Opções
            {painelEditado ? ' •' : ''}
          </button>
        </div>

        {ticketsData?.panel?.messageId && (
          <span className="pill-meta">
            Painel publicado em{' '}
            {canalPublicado ? `#${canalPublicado.name}` : `ID ${ticketsData.panel.channelId}`}
          </span>
        )}
      </div>

      {!botConnected && (
        <div className="aviso-status">
          <small>
            O MidiriBOT não está conectado em tempo real no momento. Você pode editar rascunhos de
            configuração, mas publicar a mensagem ou fechar tickets no Discord requer o bot online.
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

      {/* Barra rápida de switches para pausar/reativar opções de ticket com 1 clique */}
      {panelForm.options.some((o) => o.label.trim()) && (
        <div className="ticket-quick-switches" aria-label="Ativar ou pausar opções de ticket rapidamente">
          <div className="ticket-quick-switches-topo">
            <strong>Disponibilidade das opções de ticket</strong>
            <span>Ative ou pause cada tipo de ticket temporariamente (atualiza o painel no Discord automaticamente).</span>
          </div>
          <div className="ticket-quick-switches-grid">
            {panelForm.options
              .filter((o) => o.label.trim())
              .map((opt) => {
                const ativa = opt.enabled !== false;
                const ocupando = alternandoOpcaoId === opt.id;
                return (
                  <div
                    key={opt.id}
                    className={`ticket-quick-switch-item ${ativa ? 'ativa' : 'pausada'}`}
                  >
                    <div className="ticket-quick-switch-info">
                      <strong>
                        {opt.emoji ? `${opt.emoji} ` : ''}
                        {opt.label}
                      </strong>
                      <span className={`pill-modulo-estado ${ativa ? 'ativo' : 'inativo'}`}>
                        {ativa ? 'Aceitando' : 'Pausada'}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={ativa}
                      aria-label={`${ativa ? 'Pausar' : 'Ativar'} opção de ticket ${opt.label}`}
                      className={`admin-toggle ${ativa ? 'ligado' : ''}`}
                      disabled={ocupando || salvandoPainel || publicandoPainel}
                      onClick={() => handleToggleRapidoOpcao(opt.id)}
                    >
                      <span className="admin-toggle-thumb" />
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* =========================================
          SUB-ABA 1: VISUALIZAÇÃO DE TICKETS (INATIVOS PRIMEIRO)
      ========================================= */}
      {subAba === 'lista' && (
        <div className="tickets-lista-secao">
          <div className="admin-punicoes-barra">
            <div className="admin-filtros-grupo">
              <button
                type="button"
                className={`admin-filtro-pill ${abaHistorico === 'abertos' ? 'selecionado' : ''}`}
                onClick={() => setAbaHistorico('abertos')}
              >
                Abertos ({ticketsAbertos.length})
              </button>
              <button
                type="button"
                className={`admin-filtro-pill ${abaHistorico === 'fechados' ? 'selecionado' : ''}`}
                onClick={() => setAbaHistorico('fechados')}
              >
                Fechados ({ticketsFechados.length})
              </button>
              <button
                type="button"
                className={`admin-filtro-pill ${abaHistorico === 'excluidos' ? 'selecionado' : ''}`}
                onClick={() => setAbaHistorico('excluidos')}
              >
                Excluídos ({ticketsExcluidos.length})
              </button>
            </div>

            <div className="admin-punicoes-controles">
              {abaHistorico === 'abertos' && (
                <>
                  <select
                    className="admin-input admin-select quiz-filtro-select"
                    aria-label="Ordenar tickets"
                    value={ordenacao}
                    onChange={(e) => setOrdenacao(e.target.value)}
                  >
                    <option value="inativos">Inativos há mais tempo primeiro</option>
                    <option value="recentes">Atividade mais recente primeiro</option>
                    <option value="numero">Número do ticket (maior primeiro)</option>
                  </select>

                  {opcoesPresentes.length > 0 && (
                    <select
                      className="admin-input admin-select quiz-filtro-select"
                      aria-label="Filtrar por opção de ticket"
                      value={filtroOpcao}
                      onChange={(e) => setFiltroOpcao(e.target.value)}
                    >
                      <option value="todas">Todas as opções</option>
                      {opcoesPresentes.map((op) => (
                        <option key={op} value={op}>
                          {op}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}

              <input
                type="search"
                className="admin-input admin-busca-punicoes"
                placeholder="Buscar por número, canal, jogador ou opção..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
          </div>

          {abaHistorico === 'abertos' ? (
            abertosFiltrados.length === 0 ? (
              <div className="admin-punicoes-vazio">
                {ticketsAbertos.length === 0
                  ? 'Nenhum ticket aberto no servidor no momento.'
                  : 'Nenhum ticket aberto encontrado com esse filtro.'}
              </div>
            ) : (
              <div className="tickets-cards-grid">
                {abertosFiltrados.map((item) => {
                  const nivel = nivelInatividade(item.liveInactiveSeconds);
                  return (
                    <article key={item.id} className={`ticket-card nivel-${nivel}`}>
                      <div className="ticket-card-topo">
                        <div className="admin-punicao-usuario">
                          {item.creatorAvatar ? (
                            <img
                              src={item.creatorAvatar}
                              alt={item.creatorName}
                              className="admin-punicao-avatar"
                              loading="lazy"
                            />
                          ) : (
                            <div className="admin-punicao-avatar fallback" aria-hidden="true">
                              {iniciaisDoNome(item.creatorName)}
                            </div>
                          )}
                          <div className="admin-punicao-nome-grupo">
                            <strong>
                              #{item.number} • #{item.channelName}
                            </strong>
                            <span className="admin-punicao-sub">
                              Aberto por {item.creatorName}
                              {item.creatorUsername ? ` (@${item.creatorUsername})` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="ticket-card-badges">
                          <span className={`ticket-inatividade-pill nivel-${nivel}`}>
                            {item.liveInactiveSeconds < 60
                              ? 'Ativo agora'
                              : `Inativo há ${formatarDuracaoInatividade(item.liveInactiveSeconds)}`}
                          </span>
                          <span className="pill-meta">{item.optionLabel}</span>
                          {item.categoryName && (
                            <span className="pill-meta">{item.categoryName}</span>
                          )}
                        </div>
                      </div>

                      <div className="ticket-card-detalhes">
                        <p className="ticket-ultima-msg">
                          <span>Última atividade:</span>{' '}
                          {item.lastMessageBy ? <strong>{item.lastMessageBy}: </strong> : null}
                          {item.lastMessagePreview || 'Sem mensagens registradas ainda'}
                        </p>

                        <div className="admin-punicao-meta-linha">
                          <span>
                            Aberto em: <strong>{formatarDataHoraCurta(item.createdAt)}</strong>
                          </span>
                          <span>
                            Última msg:{' '}
                            <strong>{formatarDataHoraCurta(item.lastActivityAt)}</strong>
                          </span>
                          <span>
                            Mensagens: <strong>{item.messageCount}</strong>
                          </span>
                          <span>
                            Responsável:{' '}
                            <strong>{item.claimedByName || 'Aguardando equipe'}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="ticket-card-acoes">
                        <button
                          type="button"
                          className="btn-admin-sair"
                          disabled={!botConnected || acaoTicketId === item.id}
                          onClick={() => {
                            setTicketParaFechar(item);
                            setMotivoFechar('');
                          }}
                        >
                          {acaoTicketId === item.id ? 'Fechando...' : '🔒 Fechar Ticket'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : abaHistorico === 'fechados' ? (
            fechadosFiltrados.length === 0 ? (
              <div className="admin-punicoes-vazio">
                {ticketsFechados.length === 0
                  ? 'Nenhum ticket fechado aguardando reabertura ou exclusão.'
                  : 'Nenhum ticket fechado encontrado com essa busca.'}
              </div>
            ) : (
              <div className="tickets-cards-grid">
                {fechadosFiltrados.map((item) => (
                  <article key={item.id} className="ticket-card nivel-alerta">
                    <div className="ticket-card-topo">
                      <div className="admin-punicao-nome-grupo">
                        <strong>
                          #{item.number} • #{item.channelName}
                        </strong>
                        <span className="admin-punicao-sub">
                          Aberto por {item.creatorName} • {item.optionLabel}
                        </span>
                      </div>
                      <span className="pill-punicao alerta">Fechado (canal ativo)</span>
                    </div>

                    <div className="admin-punicao-meta-linha">
                      <span>
                        Fechado por: <strong>{item.closedBy || 'Equipe'}</strong>
                      </span>
                      <span>
                        Em: <strong>{formatarDataHoraCurta(item.closedAt)}</strong>
                      </span>
                      <span>
                        Mensagens: <strong>{item.messageCount}</strong>
                      </span>
                    </div>
                    {item.closeReason && (
                      <p className="ticket-ultima-msg">
                        <span>Motivo:</span> {item.closeReason}
                      </p>
                    )}

                    <div className="ticket-card-acoes">
                      <div className="admin-form-acoes">
                        <button
                          type="button"
                          className="btn-admin-secundario"
                          disabled={!botConnected || acaoTicketId === item.id}
                          onClick={() => handleReabrirTicket(item)}
                        >
                          {acaoTicketId === item.id ? 'Processando...' : '🔓 Reabrir'}
                        </button>
                        <button
                          type="button"
                          className="btn-admin-sair"
                          disabled={!botConnected || acaoTicketId === item.id}
                          onClick={() => setTicketParaExcluir(item)}
                        >
                          ⛔ Excluir Canal
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )
          ) : excluidosFiltrados.length === 0 ? (
            <div className="admin-punicoes-vazio">
              {ticketsExcluidos.length === 0
                ? 'Nenhum ticket excluído no histórico ainda.'
                : 'Nenhum ticket excluído encontrado com essa busca.'}
            </div>
          ) : (
            <div className="tickets-cards-grid">
              {excluidosFiltrados.map((item) => (
                <article key={item.id} className="ticket-card ticket-fechado">
                  <div className="ticket-card-topo">
                    <div className="admin-punicao-nome-grupo">
                      <strong>
                        #{item.number} • #{item.channelName}
                      </strong>
                      <span className="admin-punicao-sub">
                        Aberto por {item.creatorName} • {item.optionLabel}
                      </span>
                    </div>
                    <span className="pill-meta">Excluído</span>
                  </div>

                  <div className="admin-punicao-meta-linha">
                    <span>
                      Excluído por: <strong>{item.deletedBy || item.closedBy || 'Equipe'}</strong>
                    </span>
                    <span>
                      Em: <strong>{formatarDataHoraCurta(item.deletedAt || item.closedAt)}</strong>
                    </span>
                    <span>
                      Mensagens: <strong>{item.messageCount}</strong>
                    </span>
                  </div>
                  {item.closeReason && (
                    <p className="ticket-ultima-msg">
                      <span>Motivo:</span> {item.closeReason}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =========================================
          SUB-ABA 2: CONFIGURAÇÃO DA MENSAGEM E OPÇÕES DE TICKET
      ========================================= */}
      {subAba === 'config' && (
        <div className="embed-studio-grid">
          {/* Coluna Esquerda: Formulário */}
          <div className="embed-editor-col">
            <div className="embed-grupo">
              <h4>Canal e Aparência da Mensagem</h4>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Canal onde enviar o painel</span>
                  <ChannelSearchSelect
                    channels={channels}
                    value={panelForm.channelId}
                    onChange={(cid) => atualizarCampoPainel('channelId', cid)}
                    ariaLabel="Canal do painel de tickets"
                    emptyLabel="Selecione um canal..."
                  />
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Categoria padrão (fallback)</span>
                  <select
                    className="admin-input admin-select"
                    value={panelForm.defaultCategoryId}
                    onChange={(e) => atualizarCampoPainel('defaultCategoryId', e.target.value)}
                  >
                    <option value="">Sem categoria fixa (usa a da opção)</option>
                    {listaCategorias.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Título da mensagem</span>
                  <input
                    type="text"
                    className="admin-input"
                    maxLength={256}
                    value={panelForm.title}
                    onChange={(e) => atualizarCampoPainel('title', e.target.value)}
                  />
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Cor da barra lateral</span>
                  <div className="embed-cor-linha">
                    <input
                      type="color"
                      className="embed-color-picker"
                      value={/^#[0-9a-fA-F]{6}$/.test(panelForm.color) ? panelForm.color : '#9333ea'}
                      onChange={(e) => atualizarCampoPainel('color', e.target.value)}
                    />
                    <input
                      type="text"
                      className="admin-input"
                      maxLength={7}
                      value={panelForm.color}
                      onChange={(e) => atualizarCampoPainel('color', e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="admin-campo">
                <span className="admin-campo-label">Descrição da mensagem de tickets</span>
                <textarea
                  className="admin-input admin-textarea"
                  rows={5}
                  maxLength={3500}
                  value={panelForm.description}
                  onChange={(e) => atualizarCampoPainel('description', e.target.value)}
                />
                <DiscordFormattingHints showEveryoneHint />
              </div>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Modo de seleção no Discord</span>
                  <select
                    className="admin-input admin-select"
                    value={panelForm.interactionMode}
                    onChange={(e) => atualizarCampoPainel('interactionMode', e.target.value)}
                  >
                    <option value="select">Menu de Seleção (Dropdown)</option>
                    <option value="buttons">Botões diretos</option>
                  </select>
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Limite de tickets abertos por jogador</span>
                  <input
                    type="number"
                    className="admin-input"
                    min={1}
                    max={10}
                    value={panelForm.maxOpenPerUser}
                    onChange={(e) => atualizarCampoPainel('maxOpenPerUser', e.target.value)}
                  />
                </div>
              </div>

              {panelForm.interactionMode === 'select' && (
                <div className="admin-campo">
                  <span className="admin-campo-label">Texto do menu de seleção (placeholder)</span>
                  <input
                    type="text"
                    className="admin-input"
                    maxLength={150}
                    value={panelForm.selectPlaceholder}
                    onChange={(e) => atualizarCampoPainel('selectPlaceholder', e.target.value)}
                  />
                </div>
              )}

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">URL da Imagem / Banner (opcional)</span>
                  <input
                    type="url"
                    className="admin-input"
                    placeholder="https://..."
                    value={panelForm.imageUrl}
                    onChange={(e) => atualizarCampoPainel('imageUrl', e.target.value)}
                  />
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Texto do rodapé</span>
                  <input
                    type="text"
                    className="admin-input"
                    maxLength={200}
                    value={panelForm.footerText}
                    onChange={(e) => atualizarCampoPainel('footerText', e.target.value)}
                  />
                </div>
              </div>

              {listaCargos.length > 0 && (
                <div className="admin-campo">
                  <span className="admin-campo-label">
                    Cargos da equipe com acesso aos tickets (além dos administradores)
                  </span>
                  <div className="ticket-roles-picker">
                    {listaCargos.map((role) => {
                      const selecionado = (panelForm.staffRoleIds || []).includes(role.id);
                      return (
                        <button
                          key={role.id}
                          type="button"
                          className={`ticket-role-chip ${selecionado ? 'selecionado' : ''}`}
                          onClick={() => toggleCargoEquipePadrao(role.id)}
                        >
                          <span
                            className="ticket-role-dot"
                            style={{ background: role.color || '#a855f7' }}
                            aria-hidden="true"
                          />
                          <span>{role.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Opções que aparecem na mensagem para o jogador abrir o ticket */}
            <div className="embed-grupo">
              <div className="embed-grupo-header">
                <div>
                  <h4>Opções de Ticket ({panelForm.options.length}/25)</h4>
                  <span className="admin-campo-desc">
                    Cada opção define o nome exibido aos jogadores e em qual categoria do Discord o
                    canal <code>ticket-(número)-(apelido)</code> será criado.
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={adicionarOpcao}
                  disabled={panelForm.options.length >= 25}
                >
                  + Adicionar opção
                </button>
              </div>

              <div className="ticket-opcoes-lista">
                {panelForm.options.map((opt, idx) => {
                  const optAtiva = opt.enabled !== false;
                  return (
                  <div
                    key={opt.id}
                    className={`ticket-opcao-editor ${optAtiva ? '' : 'pausada'}`}
                  >
                    <div className="embed-field-topo">
                      <div className="ticket-opcao-titulo-linha">
                        <strong>Opção #{idx + 1}</strong>
                        <span className={`pill-modulo-estado ${optAtiva ? 'ativo' : 'inativo'}`}>
                          {optAtiva ? 'Ativa' : 'Pausada'}
                        </span>
                      </div>
                      <div className="embed-field-acoes">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={optAtiva}
                          aria-label={`${optAtiva ? 'Pausar' : 'Ativar'} opção ${opt.label || `#${idx + 1}`}`}
                          title={optAtiva ? 'Pausar temporariamente esta opção' : 'Reativar esta opção'}
                          className={`admin-toggle ticket-opt-toggle ${optAtiva ? 'ligado' : ''}`}
                          onClick={() => atualizarOpcao(idx, 'enabled', !optAtiva)}
                        >
                          <span className="admin-toggle-thumb" />
                        </button>
                        <button
                          type="button"
                          className="btn-field-mini"
                          disabled={idx === 0}
                          onClick={() => moverOpcao(idx, -1)}
                          title="Mover para cima"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn-field-mini"
                          disabled={idx === panelForm.options.length - 1}
                          onClick={() => moverOpcao(idx, 1)}
                          title="Mover para baixo"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="btn-field-mini danger"
                          disabled={panelForm.options.length <= 1}
                          onClick={() => removerOpcao(idx)}
                          title="Remover opção"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    <div className="embed-campos-2col">
                      <div className="admin-campo">
                        <span className="admin-campo-label">Nome da opção *</span>
                        <input
                          type="text"
                          className="admin-input"
                          maxLength={80}
                          placeholder="Ex.: Denúncia, Suporte Técnico, Dúvidas..."
                          value={opt.label}
                          onChange={(e) => atualizarOpcao(idx, 'label', e.target.value)}
                        />
                      </div>

                      <div className="admin-campo">
                        <span className="admin-campo-label">Emoji (opcional)</span>
                        <input
                          type="text"
                          className="admin-input"
                          maxLength={64}
                          placeholder="Ex.: 🎫, 🛠️, ⚖️"
                          value={opt.emoji}
                          onChange={(e) => atualizarOpcao(idx, 'emoji', e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="embed-campos-2col">
                      <div className="admin-campo">
                        <span className="admin-campo-label">
                          Categoria do Discord onde criar o ticket
                        </span>
                        <select
                          className="admin-input admin-select"
                          value={opt.categoryId}
                          onChange={(e) => atualizarOpcao(idx, 'categoryId', e.target.value)}
                        >
                          <option value="">Usar categoria padrão</option>
                          {listaCategorias.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="admin-campo">
                        <span className="admin-campo-label">Descrição curta (no menu)</span>
                        <input
                          type="text"
                          className="admin-input"
                          maxLength={100}
                          placeholder="Ex.: Abrir ticket para reportar um jogador ou bug"
                          value={opt.description}
                          onChange={(e) => atualizarOpcao(idx, 'description', e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="admin-campo">
                      <span className="admin-campo-label">
                        Mensagem inicial dentro do ticket (opcional)
                      </span>
                      <textarea
                        className="admin-input admin-textarea"
                        rows={2}
                        maxLength={1500}
                        placeholder="Ex.: Informe seu nick no Minecraft, horário do ocorrido e prints..."
                        value={opt.welcomeMessage}
                        onChange={(e) => atualizarOpcao(idx, 'welcomeMessage', e.target.value)}
                      />
                      <DiscordFormattingHints compact />
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>

            <div className="admin-form-acoes">
              <button
                type="button"
                className="btn-admin-secundario"
                disabled={salvandoPainel || publicandoPainel}
                onClick={handleSalvarPainel}
              >
                {salvandoPainel ? 'Salvando...' : 'Salvar configuração'}
              </button>
              <button
                type="button"
                className="btn-admin-salvar"
                disabled={publicandoPainel || salvandoPainel || !botConnected}
                onClick={() => handlePublicarPainel(false)}
              >
                {publicandoPainel
                  ? 'Publicando...'
                  : ticketsData?.panel?.messageId
                    ? 'Salvar e atualizar painel no Discord'
                    : 'Publicar painel no Discord'}
              </button>
              {ticketsData?.panel?.messageId && (
                <button
                  type="button"
                  className="btn-admin-link"
                  disabled={publicandoPainel || salvandoPainel || !botConnected}
                  onClick={() => handlePublicarPainel(true)}
                >
                  Enviar como nova mensagem
                </button>
              )}
            </div>
          </div>

          {/* Coluna Direita: Pré-visualização ao vivo estilo Discord */}
          <div className="embed-preview-col">
            <div className="embed-preview-sticky">
              <div className="embed-preview-cabecalho">
                <h4>Pré-visualização (Discord)</h4>
                <span className="pill-meta">
                  {panelForm.interactionMode === 'buttons' ? 'Botões' : 'Menu de Seleção'}
                </span>
              </div>

              <div className="discord-preview-canvas">
                <div className="discord-preview-msg-topo">
                  <img src="/midiri-logo.png" alt="" className="discord-preview-avatar" />
                  <div className="discord-preview-autor-linha">
                    <strong>MidiriBOT</strong>
                    <span className="discord-app-tag">APP</span>
                    <span className="discord-preview-hora">Hoje às agora</span>
                  </div>
                </div>

                <div
                  className="discord-embed-card"
                  style={{
                    borderLeftColor: /^#[0-9a-fA-F]{6}$/.test(panelForm.color)
                      ? panelForm.color
                      : '#9333ea',
                  }}
                >
                  <div className="discord-embed-title">
                    {panelForm.title.trim() || 'Central de Atendimento'}
                  </div>
                  <div className="discord-embed-desc">
                    {renderDiscordPreviewText(panelForm.description, channels)}
                  </div>
                  {panelForm.imageUrl.trim() && (
                    <img
                      src={panelForm.imageUrl.trim()}
                      alt="Banner do painel de tickets"
                      className="discord-embed-image"
                    />
                  )}
                  {panelForm.footerText.trim() && (
                    <div className="discord-embed-footer">
                      <span>{panelForm.footerText.trim()}</span>
                    </div>
                  )}
                </div>

                {/* Simulação do componente interativo do Discord */}
                {panelForm.interactionMode === 'buttons' ? (
                  <div className="discord-preview-buttons">
                    {panelForm.options.map((opt) => {
                      const ativa = opt.enabled !== false;
                      return (
                        <span
                          key={opt.id}
                          className={`discord-preview-btn ${ativa ? '' : 'desativado'}`}
                        >
                          {opt.emoji ? `${opt.emoji} ` : ''}
                          {opt.label.trim() || 'Opção sem nome'}
                          {!ativa ? ' (Pausada)' : ''}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div className="discord-preview-select-wrap">
                    <div className="discord-preview-select-box">
                      <span>
                        {panelForm.options.some((o) => o.enabled !== false)
                          ? panelForm.selectPlaceholder || 'Selecione uma opção...'
                          : 'Todas as opções de ticket estão temporariamente pausadas'}
                      </span>
                      <span>▾</span>
                    </div>
                    <div className="discord-preview-select-menu">
                      {panelForm.options.map((opt) => {
                        const ativa = opt.enabled !== false;
                        const catObj = opt.categoryId
                          ? listaCategorias.find((c) => c.id === opt.categoryId)
                          : null;
                        return (
                          <div
                            key={opt.id}
                            className={`discord-preview-select-item ${ativa ? '' : 'pausada'}`}
                          >
                            <strong>
                              {opt.emoji ? `${opt.emoji} ` : ''}
                              {opt.label.trim() || 'Opção sem nome'}
                              {!ativa ? ' — Pausada (oculta aos jogadores)' : ''}
                            </strong>
                            {opt.description.trim() && <span>{opt.description.trim()}</span>}
                            {catObj && (
                              <small className="discord-preview-cat-hint">
                                Categoria: {catObj.name}
                              </small>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmação para fechar ticket */}
      {ticketParaFechar && (
        <div
          className="admin-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-fechar-ticket-titulo"
          onClick={() => setTicketParaFechar(null)}
        >
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <span className="pill-punicao alerta">🔒 Fechar Ticket</span>
            <h3 id="modal-fechar-ticket-titulo">
              Fechar o ticket #{ticketParaFechar.number} (#{ticketParaFechar.channelName})?
            </h3>
            <p>
              O canal será renomeado para <code>fechado-{ticketParaFechar.number}-...</code>,
              usuários normais não poderão mais enviar mensagens e o bot enviará os botões{' '}
              <strong>🔓 Reabrir</strong> e <strong>⛔ Excluir</strong>.
            </p>
            <div className="admin-campo">
              <span className="admin-campo-label">Motivo (opcional)</span>
              <input
                type="text"
                className="admin-input"
                maxLength={200}
                placeholder="Ex.: Resolvido, inatividade prolongada..."
                value={motivoFechar}
                onChange={(e) => setMotivoFechar(e.target.value)}
              />
            </div>
            <div className="admin-modal-acoes">
              <button
                type="button"
                className="btn-admin-secundario"
                onClick={() => setTicketParaFechar(null)}
              >
                Cancelar
              </button>
              <button type="button" className="btn-admin-salvar" onClick={confirmarFecharTicket}>
                Sim, fechar ticket
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmação para excluir canal do ticket */}
      {ticketParaExcluir && (
        <div
          className="admin-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-excluir-ticket-titulo"
          onClick={() => setTicketParaExcluir(null)}
        >
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <span className="pill-punicao ban">⛔ Excluir Canal do Ticket</span>
            <h3 id="modal-excluir-ticket-titulo">
              Apagar permanentemente #{ticketParaExcluir.channelName}?
            </h3>
            <p>
              O bot enviará <strong>&ldquo;O ticket será apagado em alguns segundos.&rdquo;</strong>{' '}
              no canal e excluirá o canal do Discord definitivamente.
            </p>
            <div className="admin-modal-acoes">
              <button
                type="button"
                className="btn-admin-secundario"
                onClick={() => setTicketParaExcluir(null)}
              >
                Cancelar
              </button>
              <button type="button" className="btn-admin-sair" onClick={confirmarExcluirTicket}>
                Sim, excluir canal
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
