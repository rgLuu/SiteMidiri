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

const DEFAULT_OPTION_OPEN_CONTENT = '{usuario} {equipe}';
const DEFAULT_OPTION_OPEN_TITLE = 'Ticket #{numero} — {opcao}';
const DEFAULT_OPTION_OPEN_DESCRIPTION =
  'Esse é um ticket de **{opcao}**, aguarde a {equipe} para te auxiliar.';
const DEFAULT_OPTION_OPEN_FOOTER = 'Aberto por {usuario}';

const DEFAULT_TICKET_MESSAGES = {
  createdReply: '✅ Ticket **#{numero}** criado! Acesse aqui: {canal}',
  closeConfirmPrompt:
    'Tem certeza que deseja fechar o ticket **#{numero}**? O canal será renomeado para fechado e usuários normais não poderão mais enviar mensagens.',
  closedMessage:
    '🔒 Ticket fechado por {usuario}. Usuários normais não conseguem mais enviar mensagens neste canal.',
  reopenedMessage:
    '🔓 Ticket reaberto por {usuario}! Usuários normais podem voltar a enviar mensagens neste canal.',
  deletingMessage: 'O ticket será apagado em alguns segundos.',
  maxOpenError: 'Você já possui {limite} ticket(s) aberto(s). Feche um antes de abrir outro.',
  optionDisabled: 'A opção **{opcao}** está temporariamente pausada pela administração.',
  moduleDisabled: 'O módulo de Tickets está temporariamente desativado pela administração.',
  noPermissionClose: 'Você não tem permissão para fechar este ticket.',
  noPermissionManage:
    'Apenas membros da equipe ou administradores podem reabrir ou excluir este ticket.',
  noPermissionOpen: 'Você não possui o cargo necessário para abrir um ticket de **{opcao}**.',
};

const TICKET_FLOW_MESSAGE_FIELDS = [
  {
    key: 'createdReply',
    label: 'Resposta privada após criar ticket',
    description: 'Mensagem efêmera exibida ao jogador com o link do canal criado.',
    placeholders: ['{numero}', '{canal}', '{opcao}'],
    multiline: false,
    maxLength: 500,
  },
  {
    key: 'closeConfirmPrompt',
    label: 'Confirmação no Discord ao clicar em Fechar Ticket',
    description: 'Pergunta exibida ao usuário no Discord antes de confirmar o fechamento.',
    placeholders: ['{numero}', '{opcao}', '{usuario}'],
    multiline: true,
    maxLength: 600,
  },
  {
    key: 'closedMessage',
    label: 'Mensagem de ticket fechado',
    description: 'Enviada no canal quando o ticket é fechado (junto aos botões Reabrir e Excluir).',
    placeholders: ['{usuario}', '{numero}', '{motivo}'],
    multiline: true,
    maxLength: 1000,
  },
  {
    key: 'reopenedMessage',
    label: 'Mensagem de ticket reaberto',
    description: 'Enviada no canal quando alguém reabre o ticket.',
    placeholders: ['{usuario}', '{numero}'],
    multiline: true,
    maxLength: 600,
  },
  {
    key: 'deletingMessage',
    label: 'Aviso antes de apagar canal do ticket',
    description: 'Mensagem enviada no canal imediatamente antes da exclusão no Discord.',
    placeholders: ['{usuario}', '{numero}'],
    multiline: false,
    maxLength: 500,
  },
  {
    key: 'maxOpenError',
    label: 'Erro de limite de tickets abertos',
    description: 'Aviso exibido quando o jogador atinge o limite simultâneo configurado.',
    placeholders: ['{limite}'],
    multiline: false,
    maxLength: 400,
  },
  {
    key: 'optionDisabled',
    label: 'Aviso de opção de ticket pausada',
    description: 'Exibido caso um jogador tente abrir uma categoria temporariamente pausada.',
    placeholders: ['{opcao}'],
    multiline: false,
    maxLength: 400,
  },
  {
    key: 'moduleDisabled',
    label: 'Aviso de módulo Tickets desativado',
    description: 'Exibido quando tentam abrir tickets com o módulo desligado.',
    placeholders: [],
    multiline: false,
    maxLength: 400,
  },
  {
    key: 'noPermissionClose',
    label: 'Sem permissão para fechar ticket',
    description: 'Exibido quando alguém sem permissão tenta fechar o ticket.',
    placeholders: [],
    multiline: false,
    maxLength: 400,
  },
  {
    key: 'noPermissionManage',
    label: 'Sem permissão para reabrir ou excluir ticket',
    description: 'Exibido quando alguém fora da equipe tenta reabrir ou excluir um ticket.',
    placeholders: [],
    multiline: false,
    maxLength: 400,
  },
  {
    key: 'noPermissionOpen',
    label: 'Sem cargo permitido para abrir ticket da categoria',
    description:
      'Resposta efêmera exibida quando um usuário tenta abrir um ticket restrito sem possuir nenhum dos cargos permitidos.',
    placeholders: ['{opcao}'],
    multiline: false,
    maxLength: 400,
  },
];

function normalizarBuscaCargo(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function criarOpcaoVazia(indice = 1, panelColor = '#9333ea') {
  return {
    id: `opt_${Date.now().toString(36)}_${indice}`,
    label: '',
    description: '',
    emoji: '🎫',
    categoryId: '',
    openContent: DEFAULT_OPTION_OPEN_CONTENT,
    openTitle: DEFAULT_OPTION_OPEN_TITLE,
    openDescription: DEFAULT_OPTION_OPEN_DESCRIPTION,
    openFooter: DEFAULT_OPTION_OPEN_FOOTER,
    openColor: panelColor || '#9333ea',
    staffRoleIds: [],
    allowedOpenRoleIds: [],
    enabled: true,
  };
}

function renderizarTemplateAberturaPreview(
  template,
  { opcaoLabel, categoriaNome, equipeTexto, usuarioTexto, numero = '42' }
) {
  if (!template) return '';
  return String(template)
    .replaceAll('{usuario}', usuarioTexto)
    .replaceAll('{user}', usuarioTexto)
    .replaceAll('{player}', usuarioTexto)
    .replaceAll('{equipe}', equipeTexto)
    .replaceAll('{opcao}', opcaoLabel)
    .replaceAll('{categoria}', categoriaNome)
    .replaceAll('{numero}', String(numero))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function normalizarMensagensParaEstado(rawMessages) {
  const src = rawMessages && typeof rawMessages === 'object' ? rawMessages : {};
  const out = {};
  for (const [key, fallback] of Object.entries(DEFAULT_TICKET_MESSAGES)) {
    out[key] = typeof src[key] === 'string' && src[key].trim() ? src[key] : fallback;
  }
  return out;
}

function normalizarOpcaoParaEstado(o, idx, fallbackColor, legacyMessages) {
  const hasNewSchema =
    o &&
    typeof o === 'object' &&
    ['openContent', 'openTitle', 'openDescription', 'openFooter'].some((k) => k in o);

  let openContent;
  let openTitle;
  let openDescription;
  let openFooter;
  if (hasNewSchema) {
    openContent = typeof o.openContent === 'string' ? o.openContent : '';
    openTitle = typeof o.openTitle === 'string' ? o.openTitle : '';
    openDescription = typeof o.openDescription === 'string' ? o.openDescription : '';
    openFooter = typeof o.openFooter === 'string' ? o.openFooter : '';
  } else {
    const leg = legacyMessages && typeof legacyMessages === 'object' ? legacyMessages : {};
    const legacyWelcome = typeof o?.welcomeMessage === 'string' ? o.welcomeMessage.trim() : '';
    const legacyMain =
      typeof leg.openedMessage === 'string'
        ? leg.openedMessage.trim()
        : DEFAULT_OPTION_OPEN_DESCRIPTION;
    openDescription =
      legacyMain && legacyWelcome
        ? `${legacyMain}\n\n${legacyWelcome}`
        : legacyMain || legacyWelcome;
    openContent =
      typeof leg.openedContent === 'string' ? leg.openedContent : DEFAULT_OPTION_OPEN_CONTENT;
    openTitle =
      typeof leg.openedTitle === 'string' ? leg.openedTitle : DEFAULT_OPTION_OPEN_TITLE;
    openFooter =
      typeof leg.openedFooter === 'string' ? leg.openedFooter : DEFAULT_OPTION_OPEN_FOOTER;
  }

  return {
    id: o?.id || `opt_${idx + 1}`,
    label: o?.label || '',
    description: o?.description || '',
    emoji: o?.emoji || '',
    categoryId: o?.categoryId || '',
    openContent,
    openTitle,
    openDescription,
    openFooter,
    openColor:
      typeof o?.openColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.openColor.trim())
        ? o.openColor.trim().toLowerCase()
        : fallbackColor || '#9333ea',
    staffRoleIds: Array.isArray(o?.staffRoleIds) ? o.staffRoleIds : [],
    allowedOpenRoleIds: Array.isArray(o?.allowedOpenRoleIds) ? o.allowedOpenRoleIds : [],
    enabled: o?.enabled !== false,
  };
}

function normalizarPainelParaEstado(panel) {
  const src = panel && typeof panel === 'object' ? panel : {};
  const fallbackColor =
    typeof src.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.color.trim())
      ? src.color.trim().toLowerCase()
      : '#9333ea';
  const opts =
    Array.isArray(src.options) && src.options.length > 0
      ? src.options.map((o, idx) =>
          normalizarOpcaoParaEstado(o, idx, fallbackColor, src.messages)
        )
      : [
          {
            id: 'suporte',
            label: 'Suporte Geral',
            description: 'Dúvidas gerais, problemas técnicos ou ajuda no servidor.',
            emoji: '🎫',
            categoryId: '',
            openContent: DEFAULT_OPTION_OPEN_CONTENT,
            openTitle: DEFAULT_OPTION_OPEN_TITLE,
            openDescription: DEFAULT_OPTION_OPEN_DESCRIPTION,
            openFooter: DEFAULT_OPTION_OPEN_FOOTER,
            openColor: fallbackColor,
            staffRoleIds: [],
            allowedOpenRoleIds: [],
            enabled: true,
          },
        ];

  return {
    channelId: src.channelId || '',
    messageId: src.messageId || '',
    content: typeof src.content === 'string' ? src.content : '',
    title:
      typeof src.title === 'string' ? src.title : 'Central de Atendimento — Midiri SMP',
    description:
      typeof src.description === 'string'
        ? src.description
        : 'Precisa de ajuda, quer fazer uma denúncia ou tirar alguma dúvida?\nSelecione abaixo a opção correspondente para abrir um ticket privado com a equipe.',
    color: src.color || '#9333ea',
    imageUrl: typeof src.imageUrl === 'string' ? src.imageUrl : '',
    footerText:
      typeof src.footerText === 'string' ? src.footerText : 'Midiri SMP • Sistema de Tickets',
    selectPlaceholder: src.selectPlaceholder || 'Selecione o motivo do seu ticket...',
    interactionMode: src.interactionMode === 'buttons' ? 'buttons' : 'select',
    defaultCategoryId: src.defaultCategoryId || '',
    staffRoleIds: [],
    maxOpenPerUser: Number(src.maxOpenPerUser) || 3,
    options: opts,
    messages: normalizarMensagensParaEstado(src.messages),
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
  // Confirmação inline única por vez: null | { tipo: 'fechar' | 'excluir', ticket }
  const [confirmacaoPendente, setConfirmacaoPendente] = useState(null);
  const [buscaCargosPorOpcao, setBuscaCargosPorOpcao] = useState({});
  const [buscaCargosAbrirPorOpcao, setBuscaCargosAbrirPorOpcao] = useState({});
  const [opcaoPreviewId, setOpcaoPreviewId] = useState('');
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

  const atualizarMensagemTicket = (msgKey, valor) => {
    atualizarPainel((prev) => ({
      ...prev,
      messages: {
        ...(prev.messages || DEFAULT_TICKET_MESSAGES),
        [msgKey]: valor,
      },
    }));
  };

  const inserirPlaceholderMensagemTicket = (msgKey, placeholder) => {
    const atual = String(panelForm.messages?.[msgKey] ?? '');
    const sep = atual && !atual.endsWith(' ') && !atual.endsWith('\n') ? ' ' : '';
    atualizarMensagemTicket(msgKey, `${atual}${sep}${placeholder}`);
  };

  const toggleCargoOpcao = (idx, roleId) => {
    atualizarPainel((prev) => ({
      ...prev,
      options: prev.options.map((opt, i) => {
        if (i !== idx) return opt;
        const atual = Array.isArray(opt.staffRoleIds) ? opt.staffRoleIds : [];
        const existe = atual.includes(roleId);
        return {
          ...opt,
          staffRoleIds: existe ? atual.filter((r) => r !== roleId) : [...atual, roleId],
        };
      }),
    }));
  };

  const toggleCargoAbrirOpcao = (idx, roleId) => {
    atualizarPainel((prev) => ({
      ...prev,
      options: prev.options.map((opt, i) => {
        if (i !== idx) return opt;
        const atual = Array.isArray(opt.allowedOpenRoleIds) ? opt.allowedOpenRoleIds : [];
        const existe = atual.includes(roleId);
        return {
          ...opt,
          allowedOpenRoleIds: existe ? atual.filter((r) => r !== roleId) : [...atual, roleId],
        };
      }),
    }));
  };

  const trocarAbaHistorico = (novaAba) => {
    setConfirmacaoPendente(null);
    setAbaHistorico(novaAba);
  };

  const trocarSubAba = (novaSubAba) => {
    setConfirmacaoPendente(null);
    setSubAba(novaSubAba);
  };

  const adicionarOpcao = () => {
    if (panelForm.options.length >= 25) return;
    const novaOpcao = criarOpcaoVazia(panelForm.options.length + 1, panelForm.color);
    atualizarPainel((prev) => ({
      ...prev,
      options: [...prev.options, novaOpcao],
    }));
    setOpcaoPreviewId(novaOpcao.id);
  };

  const atualizarOpcao = (idx, campo, valor) => {
    atualizarPainel((prev) => ({
      ...prev,
      options: prev.options.map((opt, i) => (i === idx ? { ...opt, [campo]: valor } : opt)),
    }));
  };

  const inserirPlaceholderOpcao = (idx, campo, placeholder) => {
    atualizarPainel((prev) => ({
      ...prev,
      options: prev.options.map((opt, i) => {
        if (i !== idx) return opt;
        const atual = String(opt[campo] ?? '');
        const sep = atual && !atual.endsWith(' ') && !atual.endsWith('\n') ? ' ' : '';
        return { ...opt, [campo]: `${atual}${sep}${placeholder}` };
      }),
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
        openContent: String(o.openContent || '').trim(),
        openTitle: String(o.openTitle || '').trim(),
        openDescription: String(o.openDescription || '').trim(),
        openFooter: String(o.openFooter || '').trim(),
        openColor:
          typeof o.openColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.openColor.trim())
            ? o.openColor.trim().toLowerCase()
            : panelForm.color || '#9333ea',
        staffRoleIds: Array.isArray(o.staffRoleIds) ? o.staffRoleIds : [],
        allowedOpenRoleIds: Array.isArray(o.allowedOpenRoleIds) ? o.allowedOpenRoleIds : [],
        enabled: o.enabled !== false,
      }))
      .filter((o) => o.label);

    const msgsPayload = {};
    const currentMsgs = panelForm.messages || DEFAULT_TICKET_MESSAGES;
    for (const [key, fallback] of Object.entries(DEFAULT_TICKET_MESSAGES)) {
      const raw = typeof currentMsgs[key] === 'string' ? currentMsgs[key].trim() : '';
      msgsPayload[key] = raw || fallback;
    }

    return {
      ...panelForm,
      channelId: panelForm.channelId || null,
      content: (panelForm.content || '').trim(),
      title: (panelForm.title || '').trim(),
      description: (panelForm.description || '').trim(),
      imageUrl: (panelForm.imageUrl || '').trim(),
      footerText: (panelForm.footerText || '').trim(),
      defaultCategoryId: panelForm.defaultCategoryId || null,
      staffRoleIds: [],
      maxOpenPerUser: Math.max(1, Math.min(10, Number(panelForm.maxOpenPerUser) || 3)),
      options: opcoesValidas,
      messages: msgsPayload,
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
    const temEmbedPainel = Boolean(
      payload.title || payload.description || payload.imageUrl || payload.footerText
    );
    if (!payload.content && !temEmbedPainel) {
      setFeedback({
        tipo: 'erro',
        texto: 'Preencha o texto fora da embed ou pelo menos um campo da embed antes de publicar.',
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

  const confirmarFecharTicket = async (target) => {
    if (!target?.id) return;
    setConfirmacaoPendente(null);
    setAcaoTicketId(target.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/tickets/close', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId: target.id,
          reason: '',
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
    setConfirmacaoPendente(null);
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

  const confirmarExcluirTicket = async (target) => {
    if (!target?.id) return;
    setConfirmacaoPendente(null);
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
            onClick={() => trocarSubAba('lista')}
          >
            Visualizar Tickets ({ticketsAbertos.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subAba === 'config'}
            className={`admin-tab-btn ${subAba === 'config' ? 'ativa' : ''}`}
            onClick={() => trocarSubAba('config')}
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
                onClick={() => trocarAbaHistorico('abertos')}
              >
                Abertos ({ticketsAbertos.length})
              </button>
              <button
                type="button"
                className={`admin-filtro-pill ${abaHistorico === 'fechados' ? 'selecionado' : ''}`}
                onClick={() => trocarAbaHistorico('fechados')}
              >
                Fechados ({ticketsFechados.length})
              </button>
              <button
                type="button"
                className={`admin-filtro-pill ${abaHistorico === 'excluidos' ? 'selecionado' : ''}`}
                onClick={() => trocarAbaHistorico('excluidos')}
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
                        <div className="ticket-acoes-inline">
                          {confirmacaoPendente?.tipo === 'fechar' &&
                            confirmacaoPendente?.ticket?.id === item.id && (
                              <div
                                className="ticket-inline-confirm"
                                role="group"
                                aria-label="Confirmar fechamento do ticket"
                              >
                                <span className="ticket-inline-confirm-texto">Fechar ticket?</span>
                                <button
                                  type="button"
                                  className="ticket-inline-btn confirmar"
                                  disabled={!botConnected || acaoTicketId === item.id}
                                  onClick={() => confirmarFecharTicket(item)}
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  className="ticket-inline-btn cancelar"
                                  onClick={() => setConfirmacaoPendente(null)}
                                >
                                  Cancelar
                                </button>
                              </div>
                            )}
                          <button
                            type="button"
                            className="btn-admin-sair"
                            disabled={!botConnected || acaoTicketId === item.id}
                            onClick={() => setConfirmacaoPendente({ tipo: 'fechar', ticket: item })}
                          >
                            {acaoTicketId === item.id ? 'Fechando...' : 'Fechar ticket'}
                          </button>
                        </div>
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
                      <div className="ticket-acoes-inline">
                        <button
                          type="button"
                          className="btn-admin-secundario"
                          disabled={!botConnected || acaoTicketId === item.id}
                          onClick={() => handleReabrirTicket(item)}
                        >
                          {acaoTicketId === item.id ? 'Processando...' : 'Reabrir'}
                        </button>

                        {confirmacaoPendente?.tipo === 'excluir' &&
                          confirmacaoPendente?.ticket?.id === item.id && (
                            <div
                              className="ticket-inline-confirm"
                              role="group"
                              aria-label="Confirmar exclusão do ticket"
                            >
                              <span className="ticket-inline-confirm-texto">Excluir canal?</span>
                              <button
                                type="button"
                                className="ticket-inline-btn confirmar"
                                disabled={!botConnected || acaoTicketId === item.id}
                                onClick={() => confirmarExcluirTicket(item)}
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                className="ticket-inline-btn cancelar"
                                onClick={() => setConfirmacaoPendente(null)}
                              >
                                Cancelar
                              </button>
                            </div>
                          )}

                        <button
                          type="button"
                          className="btn-admin-sair"
                          disabled={!botConnected || acaoTicketId === item.id}
                          onClick={() => setConfirmacaoPendente({ tipo: 'excluir', ticket: item })}
                        >
                          Excluir ticket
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

              <div className="admin-campo">
                <span className="admin-campo-label">Texto fora da embed (opcional)</span>
                <textarea
                  className="admin-input admin-textarea"
                  rows={2}
                  maxLength={2000}
                  placeholder="Ex.: @everyone Confira abaixo as categorias de atendimento!"
                  value={panelForm.content}
                  onChange={(e) => atualizarCampoPainel('content', e.target.value)}
                />
                <DiscordFormattingHints showEveryoneHint compact />
              </div>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Título da embed (opcional)</span>
                  <input
                    type="text"
                    className="admin-input"
                    maxLength={256}
                    placeholder="Deixe vazio para não exibir título"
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
                <span className="admin-campo-label">Descrição da embed de tickets (opcional)</span>
                <textarea
                  className="admin-input admin-textarea"
                  rows={5}
                  maxLength={3500}
                  placeholder="Deixe vazio para enviar sem descrição na embed"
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
                  <span className="admin-campo-label">Texto do rodapé (opcional)</span>
                  <input
                    type="text"
                    className="admin-input"
                    maxLength={200}
                    placeholder="Deixe vazio para não exibir rodapé"
                    value={panelForm.footerText}
                    onChange={(e) => atualizarCampoPainel('footerText', e.target.value)}
                  />
                </div>
              </div>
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
              </div>

              <div className="ticket-opcoes-lista">
                {panelForm.options.map((opt, idx) => {
                  const optAtiva = opt.enabled !== false;
                  const emPreview =
                    (panelForm.options.find((o) => o.id === opcaoPreviewId) || panelForm.options[0])
                      ?.id === opt.id;
                  return (
                  <div
                    key={opt.id}
                    className={`ticket-opcao-editor ${optAtiva ? '' : 'pausada'} ${
                      emPreview ? 'em-preview' : ''
                    }`}
                    onFocusCapture={() => setOpcaoPreviewId(opt.id)}
                    onClick={() => setOpcaoPreviewId(opt.id)}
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

                    {/* Mensagem exclusiva desta categoria (pré-visualização na coluna da direita) */}
                    {(() => {
                      const opcaoNomeExemplo = opt.label.trim() || `Opção #${idx + 1}`;
                      const corCategoria = /^#[0-9a-fA-F]{6}$/.test(opt.openColor || '')
                        ? opt.openColor
                        : panelForm.color || '#9333ea';

                      return (
                        <div className="ticket-opcao-abertura-bloco">
                          <div className="embed-grupo-header">
                            <div>
                              <span className="admin-campo-label">
                                Mensagem ao abrir ticket desta categoria
                              </span>
                              <span className="admin-campo-desc">
                                Personalize exclusivamente a mensagem inicial enviada quando alguém
                                abrir <strong>{opcaoNomeExemplo}</strong>. Deixe qualquer campo
                                vazio para omitir.
                              </span>
                            </div>
                          </div>

                          <div className="ticket-opcao-abertura-campos">
                              <div className="admin-campo">
                                <span className="admin-campo-label">
                                  Texto fora da embed (opcional)
                                </span>
                                <div className="bot-text-placeholders">
                                  <span>Variáveis:</span>
                                  {['{usuario}', '{equipe}', '{opcao}', '{categoria}', '{numero}'].map(
                                    (ph) => (
                                      <button
                                        key={ph}
                                        type="button"
                                        className="bot-text-ph-btn"
                                        onClick={() =>
                                          inserirPlaceholderOpcao(idx, 'openContent', ph)
                                        }
                                      >
                                        {ph}
                                      </button>
                                    )
                                  )}
                                </div>
                                <textarea
                                  className="admin-input admin-textarea"
                                  rows={2}
                                  maxLength={2000}
                                  placeholder="Ex.: {usuario} {equipe} — deixe vazio para não enviar"
                                  value={opt.openContent}
                                  onChange={(e) =>
                                    atualizarOpcao(idx, 'openContent', e.target.value)
                                  }
                                />
                              </div>

                              <div className="embed-campos-2col">
                                <div className="admin-campo">
                                  <span className="admin-campo-label">
                                    Título da embed (opcional)
                                  </span>
                                  <input
                                    type="text"
                                    className="admin-input"
                                    maxLength={256}
                                    placeholder="Ex.: Ticket #{numero} — {opcao}"
                                    value={opt.openTitle}
                                    onChange={(e) =>
                                      atualizarOpcao(idx, 'openTitle', e.target.value)
                                    }
                                  />
                                </div>

                                <div className="admin-campo">
                                  <span className="admin-campo-label">Cor da faixa lateral</span>
                                  <div className="embed-cor-linha">
                                    <input
                                      type="color"
                                      className="embed-color-picker"
                                      value={corCategoria}
                                      onChange={(e) =>
                                        atualizarOpcao(idx, 'openColor', e.target.value)
                                      }
                                    />
                                    <input
                                      type="text"
                                      className="admin-input"
                                      maxLength={7}
                                      value={opt.openColor || corCategoria}
                                      onChange={(e) =>
                                        atualizarOpcao(idx, 'openColor', e.target.value)
                                      }
                                    />
                                  </div>
                                </div>
                              </div>

                              <div className="admin-campo">
                                <span className="admin-campo-label">
                                  Descrição da embed (opcional)
                                </span>
                                <div className="bot-text-placeholders">
                                  <span>Variáveis:</span>
                                  {['{opcao}', '{categoria}', '{equipe}', '{usuario}', '{numero}'].map(
                                    (ph) => (
                                      <button
                                        key={ph}
                                        type="button"
                                        className="bot-text-ph-btn"
                                        onClick={() =>
                                          inserirPlaceholderOpcao(idx, 'openDescription', ph)
                                        }
                                      >
                                        {ph}
                                      </button>
                                    )
                                  )}
                                </div>
                                <textarea
                                  className="admin-input admin-textarea"
                                  rows={3}
                                  maxLength={4096}
                                  placeholder="Deixe vazio para enviar sem descrição (ou sem embed)"
                                  value={opt.openDescription}
                                  onChange={(e) =>
                                    atualizarOpcao(idx, 'openDescription', e.target.value)
                                  }
                                />
                                <DiscordFormattingHints showEveryoneHint compact />
                              </div>

                              <div className="admin-campo">
                                <span className="admin-campo-label">
                                  Rodapé da embed (opcional)
                                </span>
                                <input
                                  type="text"
                                  className="admin-input"
                                  maxLength={200}
                                  placeholder="Ex.: Aberto por {usuario} — deixe vazio para omitir"
                                  value={opt.openFooter}
                                  onChange={(e) =>
                                    atualizarOpcao(idx, 'openFooter', e.target.value)
                                  }
                                />
                              </div>
                          </div>
                        </div>
                      );
                    })()}

                    {listaCargos.length > 0 && (() => {
                      const termoCargoAbrir = normalizarBuscaCargo(
                        buscaCargosAbrirPorOpcao[opt.id] || ''
                      );
                      const cargosAbrirSelecionados = Array.isArray(opt.allowedOpenRoleIds)
                        ? opt.allowedOpenRoleIds
                        : [];
                      const cargosAbrirFiltrados = termoCargoAbrir
                        ? listaCargos.filter((r) =>
                            normalizarBuscaCargo(r.name).includes(termoCargoAbrir)
                          )
                        : listaCargos;

                      const termoCargo = normalizarBuscaCargo(buscaCargosPorOpcao[opt.id] || '');
                      const cargosSelecionados = Array.isArray(opt.staffRoleIds)
                        ? opt.staffRoleIds
                        : [];
                      const cargosFiltrados = termoCargo
                        ? listaCargos.filter((r) =>
                            normalizarBuscaCargo(r.name).includes(termoCargo)
                          )
                        : listaCargos;

                      return (
                        <div className="ticket-roles-duplo-grid">
                          <div className="admin-campo">
                            <div className="ticket-roles-header">
                              <span className="admin-campo-label">
                                Cargos permitidos para abrir este ticket
                              </span>
                              <span className="pill-meta">
                                {cargosAbrirSelecionados.length > 0
                                  ? `${cargosAbrirSelecionados.length} selecionado(s)`
                                  : 'Livre (todos)'}
                              </span>
                            </div>
                            <span className="admin-campo-desc">
                              Se nenhum cargo for selecionado, qualquer usuário pode abrir tickets desta
                              categoria. Administradores do servidor sempre podem abrir.
                            </span>
                            <input
                              type="search"
                              className="admin-input ticket-roles-search"
                              placeholder="Buscar cargo para abertura..."
                              aria-label={`Buscar cargo permitido para abrir a opção ${opt.label || `#${idx + 1}`}`}
                              value={buscaCargosAbrirPorOpcao[opt.id] || ''}
                              onChange={(e) =>
                                setBuscaCargosAbrirPorOpcao((prev) => ({
                                  ...prev,
                                  [opt.id]: e.target.value,
                                }))
                              }
                            />
                            <div className="ticket-roles-picker-single">
                              {cargosAbrirFiltrados.length === 0 ? (
                                <span className="admin-campo-desc">
                                  Nenhum cargo encontrado com &ldquo;{buscaCargosAbrirPorOpcao[opt.id]}&rdquo;.
                                </span>
                              ) : (
                                cargosAbrirFiltrados.map((role) => {
                                  const selecionado = cargosAbrirSelecionados.includes(role.id);
                                  return (
                                    <button
                                      key={role.id}
                                      type="button"
                                      className={`ticket-role-row ${selecionado ? 'selecionado' : ''}`}
                                      onClick={() => toggleCargoAbrirOpcao(idx, role.id)}
                                    >
                                      <span className="ticket-role-row-left">
                                        <span
                                          className="ticket-role-dot"
                                          style={{ background: role.color || '#a855f7' }}
                                          aria-hidden="true"
                                        />
                                        <span>{role.name}</span>
                                      </span>
                                      <span className="ticket-role-row-status">
                                        {selecionado ? 'Permitido' : 'Permitir'}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>

                          <div className="admin-campo">
                            <div className="ticket-roles-header">
                              <span className="admin-campo-label">
                                Cargos da equipe com acesso (visualização e atendimento)
                              </span>
                              <span className="pill-meta">
                                {cargosSelecionados.length} selecionado(s)
                              </span>
                            </div>
                            <span className="admin-campo-desc">
                              Cargos que podem visualizar e responder nos canais abertos desta categoria
                              (além dos administradores).
                            </span>
                            <input
                              type="search"
                              className="admin-input ticket-roles-search"
                              placeholder="Buscar cargo da equipe..."
                              aria-label={`Buscar cargo da equipe para a opção ${opt.label || `#${idx + 1}`}`}
                              value={buscaCargosPorOpcao[opt.id] || ''}
                              onChange={(e) =>
                                setBuscaCargosPorOpcao((prev) => ({
                                  ...prev,
                                  [opt.id]: e.target.value,
                                }))
                              }
                            />
                            <div className="ticket-roles-picker-single">
                              {cargosFiltrados.length === 0 ? (
                                <span className="admin-campo-desc">
                                  Nenhum cargo encontrado com &ldquo;{buscaCargosPorOpcao[opt.id]}&rdquo;.
                                </span>
                              ) : (
                                cargosFiltrados.map((role) => {
                                  const selecionado = cargosSelecionados.includes(role.id);
                                  return (
                                    <button
                                      key={role.id}
                                      type="button"
                                      className={`ticket-role-row ${selecionado ? 'selecionado' : ''}`}
                                      onClick={() => toggleCargoOpcao(idx, role.id)}
                                    >
                                      <span className="ticket-role-row-left">
                                        <span
                                          className="ticket-role-dot"
                                          style={{ background: role.color || '#a855f7' }}
                                          aria-hidden="true"
                                        />
                                        <span>{role.name}</span>
                                      </span>
                                      <span className="ticket-role-row-status">
                                        {selecionado ? 'Selecionado' : 'Adicionar'}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                  );
                })}
              </div>

              <div className="ticket-adicionar-opcao-rodape">
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={adicionarOpcao}
                  disabled={panelForm.options.length >= 25}
                >
                  + Adicionar opção ({panelForm.options.length}/25)
                </button>
              </div>
            </div>

            {/* Mensagens de fluxo e avisos dos tickets */}
            <div className="embed-grupo">
              <div className="embed-grupo-header">
                <div>
                  <h4>Mensagens de Fluxo e Avisos</h4>
                  <span className="admin-campo-desc">
                    Mensagens de sistema ao criar, fechar, reabrir ou excluir tickets. A mensagem
                    de abertura é configurada individualmente em cada categoria acima.
                  </span>
                </div>
              </div>

              <div className="ticket-messages-list">
                {TICKET_FLOW_MESSAGE_FIELDS.map((field) => {
                  const val = String(panelForm.messages?.[field.key] ?? '');
                  return (
                    <div key={field.key} className="ticket-message-item">
                      <span className="admin-campo-label">{field.label}</span>
                      <span className="admin-campo-desc">{field.description}</span>
                      {field.placeholders.length > 0 && (
                        <div className="bot-text-placeholders">
                          <span>Variáveis (clique para inserir):</span>
                          {field.placeholders.map((ph) => (
                            <button
                              key={ph}
                              type="button"
                              className="bot-text-ph-btn"
                              onClick={() => inserirPlaceholderMensagemTicket(field.key, ph)}
                            >
                              {ph}
                            </button>
                          ))}
                        </div>
                      )}
                      {field.multiline ? (
                        <textarea
                          className="admin-input admin-textarea"
                          rows={2}
                          maxLength={field.maxLength}
                          value={val}
                          onChange={(e) => atualizarMensagemTicket(field.key, e.target.value)}
                        />
                      ) : (
                        <input
                          type="text"
                          className="admin-input"
                          maxLength={field.maxLength}
                          value={val}
                          onChange={(e) => atualizarMensagemTicket(field.key, e.target.value)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <DiscordFormattingHints showEveryoneHint compact />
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

          {/* Coluna Direita: Pré-visualizações ao vivo estilo Discord */}
          <aside className="embed-preview-coluna" aria-label="Pré-visualizações do Discord">
            <div className="embed-preview-sticky ticket-previews-pilha">
              {/* 1. Pré-visualização do Painel */}
              <div className="ticket-preview-bloco">
                <div className="embed-preview-cabecalho">
                  <h4>Pré-visualização do painel</h4>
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

                  {panelForm.content.trim() && (
                    <div className="discord-preview-content">
                      {renderDiscordPreviewText(panelForm.content, channels)}
                    </div>
                  )}

                  {panelForm.title.trim() ||
                  panelForm.description.trim() ||
                  panelForm.imageUrl.trim() ||
                  panelForm.footerText.trim() ? (
                    <div
                      className="discord-embed-card"
                      style={{
                        borderLeftColor: /^#[0-9a-fA-F]{6}$/.test(panelForm.color)
                          ? panelForm.color
                          : '#9333ea',
                      }}
                    >
                      {panelForm.title.trim() && (
                        <div className="discord-embed-title">{panelForm.title.trim()}</div>
                      )}
                      {panelForm.description.trim() && (
                        <div className="discord-embed-desc">
                          {renderDiscordPreviewText(panelForm.description, channels)}
                        </div>
                      )}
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
                  ) : (
                    !panelForm.content.trim() && (
                      <div className="discord-preview-vazio">
                        Embed vazia: preencha o texto fora da embed ou pelo menos um campo da embed.
                      </div>
                    )
                  )}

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

              {/* 2. Pré-visualização da Mensagem de Abertura do Ticket */}
              {(() => {
                const idxAtivo = Math.max(
                  0,
                  panelForm.options.findIndex((o) => o.id === opcaoPreviewId)
                );
                const optAtivaPreview = panelForm.options[idxAtivo] || panelForm.options[0] || null;
                if (!optAtivaPreview) return null;

                const opcaoNomeExemplo =
                  optAtivaPreview.label.trim() || `Opção #${idxAtivo + 1}`;
                const catObj = optAtivaPreview.categoryId
                  ? listaCategorias.find((c) => c.id === optAtivaPreview.categoryId)
                  : null;
                const catFallbackObj =
                  !catObj && panelForm.defaultCategoryId
                    ? listaCategorias.find((c) => c.id === panelForm.defaultCategoryId)
                    : null;
                const categoriaNomeExemplo =
                  catObj?.name || catFallbackObj?.name || opcaoNomeExemplo;
                const cargosSelecionadosIds = Array.isArray(optAtivaPreview.staffRoleIds)
                  ? optAtivaPreview.staffRoleIds
                  : [];
                const mencoesCargosExemplo = cargosSelecionadosIds
                  .map((rid) => listaCargos.find((r) => r.id === rid)?.name)
                  .filter(Boolean)
                  .map((rName) => `@${rName}`)
                  .join(' ');
                const equipeContentExemplo = mencoesCargosExemplo || '';
                const equipeDescExemplo = mencoesCargosExemplo || 'equipe de moderação';

                const previewContent = renderizarTemplateAberturaPreview(
                  optAtivaPreview.openContent,
                  {
                    opcaoLabel: opcaoNomeExemplo,
                    categoriaNome: categoriaNomeExemplo,
                    equipeTexto: equipeContentExemplo,
                    usuarioTexto: '@Aventureire',
                  }
                );
                const previewTitle = renderizarTemplateAberturaPreview(
                  optAtivaPreview.openTitle,
                  {
                    opcaoLabel: opcaoNomeExemplo,
                    categoriaNome: categoriaNomeExemplo,
                    equipeTexto: equipeDescExemplo,
                    usuarioTexto: 'Aventureire',
                  }
                );
                const previewDesc = renderizarTemplateAberturaPreview(
                  optAtivaPreview.openDescription,
                  {
                    opcaoLabel: opcaoNomeExemplo,
                    categoriaNome: categoriaNomeExemplo,
                    equipeTexto: equipeDescExemplo,
                    usuarioTexto: '@Aventureire',
                  }
                );
                const previewFooter = renderizarTemplateAberturaPreview(
                  optAtivaPreview.openFooter,
                  {
                    opcaoLabel: opcaoNomeExemplo,
                    categoriaNome: categoriaNomeExemplo,
                    equipeTexto: equipeDescExemplo,
                    usuarioTexto: 'Aventureire',
                  }
                );
                const temEmbedCategoria = Boolean(
                  previewTitle || previewDesc || previewFooter
                );
                const corCategoria = /^#[0-9a-fA-F]{6}$/.test(optAtivaPreview.openColor || '')
                  ? optAtivaPreview.openColor
                  : panelForm.color || '#9333ea';

                return (
                  <div
                    className="ticket-preview-bloco"
                    aria-label={`Pré-visualização da mensagem de abertura de ${opcaoNomeExemplo}`}
                  >
                    <div className="embed-preview-cabecalho">
                      <h4>Pré-visualização da mensagem de abertura do ticket</h4>
                      <span className="pill-meta">#ticket-42-aventureire</span>
                    </div>

                    {panelForm.options.length > 0 && (
                      <div
                        className="ticket-preview-cat-tabs"
                        role="tablist"
                        aria-label="Selecionar categoria para pré-visualizar a abertura"
                      >
                        {panelForm.options.map((o, i) => {
                          const selecionada = o.id === optAtivaPreview.id;
                          return (
                            <button
                              key={o.id}
                              type="button"
                              role="tab"
                              aria-selected={selecionada}
                              className={`ticket-preview-cat-btn ${selecionada ? 'ativa' : ''}`}
                              onClick={() => setOpcaoPreviewId(o.id)}
                            >
                              {o.emoji ? `${o.emoji} ` : ''}
                              {o.label.trim() || `Opção #${i + 1}`}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="discord-preview-canvas">
                      <div className="discord-preview-msg-topo">
                        <img
                          src="/midiri-logo.png"
                          alt=""
                          className="discord-preview-avatar"
                        />
                        <div className="discord-preview-autor-linha">
                          <strong>MidiriBOT</strong>
                          <span className="discord-app-tag">APP</span>
                          <span className="discord-preview-hora">Hoje às agora</span>
                        </div>
                      </div>

                      {previewContent && (
                        <div className="discord-preview-content">
                          {renderDiscordPreviewText(previewContent, channels)}
                        </div>
                      )}

                      {temEmbedCategoria ? (
                        <div
                          className="discord-embed-card"
                          style={{ borderLeftColor: corCategoria }}
                        >
                          {previewTitle && (
                            <div className="discord-embed-title">{previewTitle}</div>
                          )}
                          {previewDesc && (
                            <div className="discord-embed-desc">
                              {renderDiscordPreviewText(previewDesc, channels)}
                            </div>
                          )}
                          {previewFooter && (
                            <div className="discord-embed-footer">
                              <span>{previewFooter}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        !previewContent && (
                          <div className="discord-preview-vazio">
                            Embed e texto fora da embed vazios: ao abrir, o bot enviará apenas a
                            menção @Aventureire junto ao botão de fechar.
                          </div>
                        )
                      )}

                      <div className="discord-preview-buttons">
                        <span className="discord-preview-btn danger">🔒 Fechar Ticket</span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </aside>
        </div>
      )}

    </section>
  );
}
