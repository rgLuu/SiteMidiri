import { useEffect, useMemo, useRef, useState } from 'react';
import ChannelSearchSelect from './ChannelSearchSelect.jsx';
import DiscordFormattingHints from './DiscordFormattingHints.jsx';
import DiscordMessagePreview from './DiscordMessagePreview.jsx';
import {
  DISCORD_EMBED_MAX_TOTAL_CHARS,
  getDiscordCustomEmojiImageUrl,
  getEmbedTotalChars,
  hasEmbedContent,
  parseDiscordReactionEmoji,
  sanitizeHttpUrl,
} from './discordEmbedUtils.js';

const BRASILIA_TZ = 'America/Sao_Paulo';
const SNOWFLAKE_RE = /^\d{15,22}$/;
const CORES_RAPIDAS = ['#9333ea', '#5865f2', '#22c55e', '#eab308', '#ef4444', '#38bdf8'];

function normalizarBuscaCargo(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function criarParReactionRoleVazio(seed = Date.now()) {
  return {
    pairKey: `rr_${seed}_${Math.random().toString(36).slice(2, 7)}`,
    emoji: '',
    roleId: '',
  };
}

function getTimeZoneOffsetMsBrasilia(utcMs) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: BRASILIA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = {};
  for (const part of formatter.formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value);
    }
  }
  const asUtcMs = Date.UTC(
    parts.year,
    (parts.month || 1) - 1,
    parts.day || 1,
    parts.hour === 24 ? 0 : parts.hour || 0,
    parts.minute || 0,
    parts.second || 0
  );
  return asUtcMs - utcMs;
}

function converterBrasiliaParaUtcMs(dateStr, timeStr) {
  const dStr = String(dateStr || '').trim();
  const tStr = String(timeStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr) || !/^\d{2}:\d{2}$/.test(tStr)) {
    return null;
  }
  const [year, month, day] = dStr.split('-').map(Number);
  const [hour, minute] = tStr.split(':').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const wallMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const guessMs = wallMs - getTimeZoneOffsetMsBrasilia(wallMs);
  return wallMs - getTimeZoneOffsetMsBrasilia(guessMs);
}

function obterPartesBrasilia(dateOrMs) {
  const ms = typeof dateOrMs === 'number' ? dateOrMs : dateOrMs instanceof Date ? dateOrMs.getTime() : Date.now();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: BRASILIA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = {};
  for (const part of formatter.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }
  const h = parts.hour === '24' ? '00' : parts.hour || '00';
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${h}:${parts.minute || '00'}`,
  };
}

function formatarBrasiliaDataHora(isoOrMs) {
  if (!isoOrMs) return '—';
  const dt = new Date(isoOrMs);
  if (Number.isNaN(dt.getTime())) return '—';
  return `${dt.toLocaleString('pt-BR', {
    timeZone: BRASILIA_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })} (Brasília)`;
}

function criarEmbedOpcionalVazio() {
  return {
    title: '',
    url: '',
    description: '',
    color: '#9333ea',
    authorName: '',
    authorIconUrl: '',
    authorUrl: '',
    thumbnailUrl: '',
    imageUrl: '',
    footerText: '',
    footerIconUrl: '',
    timestamp: false,
    fields: [],
  };
}

function criarFormularioAgendamentoInicial(defaultChannelId = '') {
  const agora = Date.now();
  const padrao = obterPartesBrasilia(agora + 30 * 60 * 1000);
  const padraoFim = obterPartesBrasilia(agora + (24 * 60 + 30) * 60 * 1000);
  return {
    id: null,
    name: '',
    isReactionRole: false,
    sendMode: 'bot',
    channelId: defaultChannelId || '',
    threadId: '',
    webhookId: '',
    webhookName: 'Midiri SMP',
    webhookAvatarUrl: '',
    webhookUrl: '',
    content: '',
    scheduledDate: padrao.date,
    scheduledTime: padrao.time,
    expiresDate: padraoFim.date,
    expiresTime: padraoFim.time,
    reactionRoles: [criarParReactionRoleVazio()],
    embed: criarEmbedOpcionalVazio(),
  };
}

function clonarAgendamentoParaFormulario(item) {
  const inicioMs = item?.scheduledFor ? Date.parse(item.scheduledFor) : Date.now() + 30 * 60 * 1000;
  const partes = obterPartesBrasilia(Number.isNaN(inicioMs) ? Date.now() + 30 * 60 * 1000 : inicioMs);
  const fimMs = item?.expiresAt ? Date.parse(item.expiresAt) : inicioMs + 24 * 60 * 60 * 1000;
  const partesFim = obterPartesBrasilia(Number.isNaN(fimMs) ? inicioMs + 24 * 60 * 60 * 1000 : fimMs);
  const isReactionRole = Boolean(item?.isReactionRole || item?.kind === 'reaction_role');
  const pares =
    Array.isArray(item?.reactionRoles) && item.reactionRoles.length > 0
      ? item.reactionRoles.map((par, i) => ({
          pairKey: `rr_edit_${i}_${Date.now()}`,
          emoji: String(par?.emoji || ''),
          roleId: String(par?.roleId || ''),
        }))
      : [criarParReactionRoleVazio()];

  return {
    id: item.id || null,
    name: item.name || '',
    isReactionRole,
    sendMode: isReactionRole ? 'bot' : item.sendMode === 'webhook' ? 'webhook' : 'bot',
    channelId: item.channelId || '',
    threadId: item.threadId || '',
    webhookId: isReactionRole ? '' : item.webhookId || '',
    webhookName: item.webhookName || 'Midiri SMP',
    webhookAvatarUrl: item.webhookAvatarUrl || '',
    webhookUrl: item.webhookUrl || '',
    content: item.content || '',
    scheduledDate: partes.date,
    scheduledTime: partes.time,
    expiresDate: partesFim.date,
    expiresTime: partesFim.time,
    reactionRoles: pares,
    embed: {
      title: item.embed?.title || '',
      url: item.embed?.url || '',
      description: item.embed?.description || '',
      color: item.embed?.color || '#9333ea',
      authorName: item.embed?.authorName || '',
      authorIconUrl: item.embed?.authorIconUrl || '',
      authorUrl: item.embed?.authorUrl || '',
      thumbnailUrl: item.embed?.thumbnailUrl || '',
      imageUrl: item.embed?.imageUrl || '',
      footerText: item.embed?.footerText || '',
      footerIconUrl: item.embed?.footerIconUrl || '',
      timestamp: Boolean(item.embed?.timestamp),
      fields: Array.isArray(item.embed?.fields)
        ? item.embed.fields.map((f) => ({
            name: f.name || '',
            value: f.value || '',
            inline: Boolean(f.inline),
          }))
        : [],
    },
  };
}

function extrairThreadIdDeWebhookUrl(urlTexto) {
  const txt = String(urlTexto || '').trim();
  if (!txt) return '';
  try {
    const parsed = new URL(txt);
    const tid = (parsed.searchParams.get('thread_id') || '').trim();
    return SNOWFLAKE_RE.test(tid) ? tid : '';
  } catch {
    return '';
  }
}

export default function ScheduledMessagesManager({
  scheduledMessages = [],
  webhooks = [],
  channels = [],
  threads = [],
  roles = [],
  botConnected = false,
  onScheduledMessagesChange,
}) {
  const topoFormRef = useRef(null);
  const [form, setForm] = useState(() => criarFormularioAgendamentoInicial(channels?.[0]?.id || ''));
  const [embedAberto, setEmbedAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [excluindoId, setExcluindoId] = useState('');
  const [confirmacaoExclusaoId, setConfirmacaoExclusaoId] = useState('');
  const [confirmacaoEncerrarId, setConfirmacaoEncerrarId] = useState('');
  const [encerrandoId, setEncerrandoId] = useState('');
  const [buscaCargoPorPar, setBuscaCargoPorPar] = useState({});
  const [filtroStatus, setFiltroStatus] = useState('todos'); // 'todos' | 'ativa' | 'pendente' | 'enviada' | 'encerrada' | 'erro'
  const [feedback, setFeedback] = useState(null);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setAgoraMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const listaAgendamentos = useMemo(
    () => (Array.isArray(scheduledMessages) ? scheduledMessages : []),
    [scheduledMessages]
  );
  const listaWebhooks = useMemo(() => (Array.isArray(webhooks) ? webhooks : []), [webhooks]);
  const listaCanais = useMemo(() => (Array.isArray(channels) ? channels : []), [channels]);
  const listaThreads = useMemo(() => (Array.isArray(threads) ? threads : []), [threads]);
  const listaCargos = useMemo(() => (Array.isArray(roles) ? roles : []), [roles]);

  const contadores = useMemo(() => {
    let ativa = 0;
    let pendente = 0;
    let enviada = 0;
    let encerrada = 0;
    let erro = 0;
    for (const item of listaAgendamentos) {
      if (item.status === 'ativa') ativa += 1;
      else if (item.status === 'pendente') pendente += 1;
      else if (item.status === 'enviada') enviada += 1;
      else if (item.status === 'encerrada') encerrada += 1;
      else if (item.status === 'erro') erro += 1;
    }
    return { total: listaAgendamentos.length, ativa, pendente, enviada, encerrada, erro };
  }, [listaAgendamentos]);

  const agendamentosFiltrados = useMemo(() => {
    if (filtroStatus === 'todos') return listaAgendamentos;
    return listaAgendamentos.filter((item) => item.status === filtroStatus);
  }, [listaAgendamentos, filtroStatus]);

  const topicosFiltrados = form.channelId.trim()
    ? listaThreads.filter((t) => t.parentId === form.channelId.trim())
    : listaThreads;
  const topicosParaExibir = topicosFiltrados.length > 0 ? topicosFiltrados : listaThreads;

  const atualizarCampo = (campo, valor) => {
    setForm((prev) => {
      if (campo === 'webhookUrl') {
        const tidUrl = extrairThreadIdDeWebhookUrl(valor);
        return {
          ...prev,
          webhookUrl: valor,
          threadId: prev.threadId.trim() ? prev.threadId : tidUrl || '',
        };
      }
      return { ...prev, [campo]: valor };
    });
  };

  const atualizarEmbed = (campo, valor) => {
    setForm((prev) => ({
      ...prev,
      embed: { ...prev.embed, [campo]: valor },
    }));
  };

  const aplicarWebhookSalvo = (whId) => {
    if (!whId) {
      atualizarCampo('webhookId', '');
      return;
    }
    const preset = listaWebhooks.find((w) => w.id === whId);
    if (!preset) return;
    setForm((prev) => ({
      ...prev,
      sendMode: 'webhook',
      webhookId: preset.id,
      webhookName: preset.name || prev.webhookName,
      webhookAvatarUrl: preset.avatarUrl || '',
      webhookUrl: preset.webhookUrl || '',
      channelId: preset.channelId || prev.channelId,
      threadId: preset.threadId || prev.threadId || '',
    }));
  };

  const aplicarAtalhoHorario = (tipo) => {
    const baseMs = Date.now();
    let alvoMs = baseMs + 15 * 60 * 1000;
    if (tipo === '1h') {
      alvoMs = baseMs + 60 * 60 * 1000;
    } else if (tipo === 'amanha18') {
      const amanha = obterPartesBrasilia(baseMs + 24 * 60 * 60 * 1000);
      setForm((prev) => ({ ...prev, scheduledDate: amanha.date, scheduledTime: '18:00' }));
      return;
    }
    const partes = obterPartesBrasilia(alvoMs);
    setForm((prev) => ({ ...prev, scheduledDate: partes.date, scheduledTime: partes.time }));
  };

  const alternarTipoAgendamento = (isRR) => {
    const ativar = Boolean(isRR);
    setForm((prev) => ({
      ...prev,
      isReactionRole: ativar,
      sendMode: ativar ? 'bot' : prev.sendMode,
      reactionRoles:
        Array.isArray(prev.reactionRoles) && prev.reactionRoles.length > 0
          ? prev.reactionRoles
          : [criarParReactionRoleVazio()],
    }));
  };

  const aplicarDuracaoTermino = (duracaoMs) => {
    const baseInicioMs = converterBrasiliaParaUtcMs(form.scheduledDate, form.scheduledTime);
    const origemMs = baseInicioMs !== null ? baseInicioMs : Date.now() + 30 * 60 * 1000;
    const fimPartes = obterPartesBrasilia(origemMs + duracaoMs);
    setForm((prev) => ({
      ...prev,
      expiresDate: fimPartes.date,
      expiresTime: fimPartes.time,
    }));
  };

  const adicionarParReactionRole = () => {
    if ((form.reactionRoles || []).length >= 20) return;
    setForm((prev) => ({
      ...prev,
      reactionRoles: [...(prev.reactionRoles || []), criarParReactionRoleVazio()],
    }));
  };

  const atualizarParReactionRole = (pairKey, campo, valor) => {
    setForm((prev) => ({
      ...prev,
      reactionRoles: (prev.reactionRoles || []).map((par) =>
        par.pairKey === pairKey ? { ...par, [campo]: valor } : par
      ),
    }));
  };

  const removerParReactionRole = (pairKey) => {
    setForm((prev) => {
      const restantes = (prev.reactionRoles || []).filter((par) => par.pairKey !== pairKey);
      return {
        ...prev,
        reactionRoles: restantes.length > 0 ? restantes : [criarParReactionRoleVazio()],
      };
    });
  };

  const adicionarField = () => {
    if (form.embed.fields.length >= 25) return;
    atualizarEmbed('fields', [...form.embed.fields, { name: '', value: '', inline: false }]);
  };

  const atualizarField = (idx, key, val) => {
    atualizarEmbed(
      'fields',
      form.embed.fields.map((f, i) => (i === idx ? { ...f, [key]: val } : f))
    );
  };

  const removerField = (idx) => {
    atualizarEmbed(
      'fields',
      form.embed.fields.filter((_, i) => i !== idx)
    );
  };

  const limparEmbedOpcional = () => {
    setForm((prev) => ({ ...prev, embed: criarEmbedOpcionalVazio() }));
    setEmbedAberto(false);
  };

  const resetarFormulario = () => {
    setForm(criarFormularioAgendamentoInicial(listaCanais?.[0]?.id || ''));
    setEmbedAberto(false);
    setBuscaCargoPorPar({});
  };

  const abrirEdicao = (item) => {
    const clonado = clonarAgendamentoParaFormulario(item);
    setForm(clonado);
    setEmbedAberto(hasEmbedContent(clonado.embed));
    setConfirmacaoExclusaoId('');
    setConfirmacaoEncerrarId('');
    setBuscaCargoPorPar({});
    setFeedback(null);
    topoFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const totalCharsEmbed = getEmbedTotalChars(form.embed);
  const embedExcedeLimite = totalCharsEmbed > DISCORD_EMBED_MAX_TOTAL_CHARS;
  const horarioDigitadoUtcMs = converterBrasiliaParaUtcMs(form.scheduledDate, form.scheduledTime);
  const horarioNoPassado = horarioDigitadoUtcMs !== null && horarioDigitadoUtcMs <= agoraMs;
  const terminoDigitadoUtcMs = form.isReactionRole
    ? converterBrasiliaParaUtcMs(form.expiresDate, form.expiresTime)
    : null;
  const terminoNoPassado =
    form.isReactionRole && terminoDigitadoUtcMs !== null && terminoDigitadoUtcMs <= agoraMs;
  const terminoAntesDoInicio =
    form.isReactionRole &&
    horarioDigitadoUtcMs !== null &&
    terminoDigitadoUtcMs !== null &&
    terminoDigitadoUtcMs <= horarioDigitadoUtcMs;

  const chavesEmojiPorPar = useMemo(() => {
    const contagem = new Map();
    const resultado = new Map();
    for (const par of form.reactionRoles || []) {
      const parsed = parseDiscordReactionEmoji(par.emoji);
      if (parsed.valid) {
        contagem.set(parsed.key, (contagem.get(parsed.key) || 0) + 1);
      }
      resultado.set(par.pairKey, parsed);
    }
    return { contagem, resultado };
  }, [form.reactionRoles]);

  const reactionPreviewItems = useMemo(() => {
    if (!form.isReactionRole) return [];
    const roleMap = new Map(listaCargos.map((r) => [r.id, r.name]));
    return (form.reactionRoles || [])
      .map((par) => {
        const parsed = chavesEmojiPorPar.resultado.get(par.pairKey);
        if (!parsed?.valid) return null;
        return {
          key: parsed.key,
          emoji: parsed.emoji,
          roleName: roleMap.get(par.roleId) || '',
        };
      })
      .filter(Boolean);
  }, [form.isReactionRole, form.reactionRoles, chavesEmojiPorPar, listaCargos]);

  const handleSalvarAgendamento = async (e) => {
    e.preventDefault();
    setFeedback(null);

    const textoPreenchido = Boolean(form.content.trim());
    const embedPreenchida = hasEmbedContent(form.embed);
    if (!textoPreenchido && !embedPreenchida) {
      setFeedback({
        tipo: 'erro',
        texto: 'Preencha o texto da mensagem ou ao menos um campo da embed antes de agendar.',
      });
      return;
    }

    if (embedExcedeLimite) {
      setFeedback({
        tipo: 'erro',
        texto: `A embed excede o limite de ${DISCORD_EMBED_MAX_TOTAL_CHARS} caracteres do Discord (${totalCharsEmbed}/${DISCORD_EMBED_MAX_TOTAL_CHARS}).`,
      });
      return;
    }

    const tid = form.threadId.trim();
    if (tid && !SNOWFLAKE_RE.test(tid)) {
      setFeedback({
        tipo: 'erro',
        texto: 'ID do tópico (thread_id) inválido. Informe apenas números (15 a 22 dígitos).',
      });
      return;
    }

    const modoEfetivo = form.isReactionRole ? 'bot' : form.sendMode;
    if (modoEfetivo === 'bot' && !form.channelId.trim() && !tid) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione um canal de destino ou informe o ID do tópico para envio pelo bot.',
      });
      return;
    }

    if (
      modoEfetivo === 'webhook' &&
      !form.webhookUrl.trim() &&
      !form.channelId.trim() &&
      !tid
    ) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione um webhook salvo, informe uma URL de webhook ou escolha um canal/tópico.',
      });
      return;
    }

    const alvoMs = converterBrasiliaParaUtcMs(form.scheduledDate, form.scheduledTime);
    if (alvoMs === null) {
      setFeedback({
        tipo: 'erro',
        texto: 'Informe uma data e horário de início válidos (Horário de Brasília).',
      });
      return;
    }
    if (alvoMs <= Date.now()) {
      setFeedback({
        tipo: 'erro',
        texto: 'Não é possível agendar o início para data ou horário no passado (Horário de Brasília).',
      });
      return;
    }

    let expiresMs = null;
    let paresLimpos = [];
    if (form.isReactionRole) {
      expiresMs = converterBrasiliaParaUtcMs(form.expiresDate, form.expiresTime);
      if (expiresMs === null) {
        setFeedback({
          tipo: 'erro',
          texto: 'Informe uma data e horário de término válidos para o Reaction Role (Horário de Brasília).',
        });
        return;
      }
      if (expiresMs <= Date.now()) {
        setFeedback({
          tipo: 'erro',
          texto: 'A data e o horário de término não podem estar no passado (Horário de Brasília).',
        });
        return;
      }
      if (expiresMs <= alvoMs) {
        setFeedback({
          tipo: 'erro',
          texto: 'A data e o horário de término devem ser posteriores ao horário de início.',
        });
        return;
      }

      const listaPares = Array.isArray(form.reactionRoles) ? form.reactionRoles : [];
      if (listaPares.length === 0) {
        setFeedback({
          tipo: 'erro',
          texto: 'Adicione pelo menos 1 par de emoji e cargo para o Reaction Role.',
        });
        return;
      }

      const chavesVistas = new Set();
      for (let i = 0; i < listaPares.length; i += 1) {
        const par = listaPares[i];
        const parsedEmoji = parseDiscordReactionEmoji(par.emoji);
        if (!parsedEmoji.valid) {
          setFeedback({
            tipo: 'erro',
            texto: `Par #${i + 1}: informe um emoji Unicode válido ou customizado no formato <:nome:id>.`,
          });
          return;
        }
        if (chavesVistas.has(parsedEmoji.key)) {
          setFeedback({
            tipo: 'erro',
            texto: `O emoji ${parsedEmoji.emoji} está duplicado. Cada emoji só pode aparecer uma vez.`,
          });
          return;
        }
        const rid = String(par.roleId || '').trim();
        if (!SNOWFLAKE_RE.test(rid)) {
          setFeedback({
            tipo: 'erro',
            texto: `Par #${i + 1} (${parsedEmoji.emoji}): selecione um cargo para atribuir.`,
          });
          return;
        }
        chavesVistas.add(parsedEmoji.key);
        paresLimpos.push({ emoji: parsedEmoji.emoji, roleId: rid });
      }
    }

    setSalvando(true);
    try {
      const res = await fetch('/api/admin/bot/scheduled-messages', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduledMessage: {
            id: form.id || undefined,
            name: form.name.trim(),
            kind: form.isReactionRole ? 'reaction_role' : 'message',
            isReactionRole: form.isReactionRole,
            sendMode: modoEfetivo,
            channelId: form.channelId.trim() || null,
            threadId: tid || null,
            webhookId: !form.isReactionRole && modoEfetivo === 'webhook' ? form.webhookId || null : null,
            webhookName: form.webhookName.trim() || 'Midiri SMP',
            webhookAvatarUrl: form.isReactionRole ? '' : form.webhookAvatarUrl.trim(),
            webhookUrl: form.isReactionRole ? '' : form.webhookUrl.trim(),
            content: form.content,
            embed: form.embed,
            scheduledDate: form.scheduledDate,
            scheduledTime: form.scheduledTime,
            scheduledFor: new Date(alvoMs).toISOString(),
            expiresDate: form.isReactionRole ? form.expiresDate : undefined,
            expiresTime: form.isReactionRole ? form.expiresTime : undefined,
            expiresAt: form.isReactionRole && expiresMs !== null ? new Date(expiresMs).toISOString() : null,
            reactionRoles: form.isReactionRole ? paresLimpos : [],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível salvar a mensagem programada.');
      }
      if (Array.isArray(data.scheduledMessages)) {
        onScheduledMessagesChange?.(data.scheduledMessages);
      }
      const foiEdicao = Boolean(form.id);
      const eraRR = form.isReactionRole;
      resetarFormulario();
      setFeedback({
        tipo: 'ok',
        texto: foiEdicao
          ? 'Agendamento atualizado com sucesso! O envio seguirá o horário de Brasília.'
          : eraRR
            ? 'Reaction Role agendado! O bot publicará no início, reagirá e apagará automaticamente ao término.'
            : 'Mensagem programada salva! Ela será enviada automaticamente no horário agendado.',
      });
    } catch (err) {
      setFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao salvar agendamento.' });
    } finally {
      setSalvando(false);
    }
  };

  const handleExcluirAgendamento = async (itemId) => {
    setExcluindoId(itemId);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/scheduled-messages/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: itemId }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível excluir o agendamento.');
      }
      if (Array.isArray(data.scheduledMessages)) {
        onScheduledMessagesChange?.(data.scheduledMessages);
      }
      if (form.id === itemId) {
        resetarFormulario();
      }
      setConfirmacaoExclusaoId('');
      setFeedback({ tipo: 'ok', texto: 'Agendamento removido com sucesso.' });
    } catch (err) {
      setFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao excluir agendamento.' });
    } finally {
      setExcluindoId('');
    }
  };

  const handleEncerrarReactionRoleAgora = async (itemId) => {
    setEncerrandoId(itemId);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/scheduled-messages/close', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: itemId }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível encerrar o Reaction Role agora.');
      }
      if (Array.isArray(data.scheduledMessages)) {
        onScheduledMessagesChange?.(data.scheduledMessages);
      }
      setConfirmacaoEncerrarId('');
      setFeedback({
        tipo: 'ok',
        texto: 'Reaction Role encerrado! A mensagem foi apagada no Discord e os cargos já obtidos foram mantidos.',
      });
    } catch (err) {
      setFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao encerrar Reaction Role.' });
    } finally {
      setEncerrandoId('');
    }
  };

  const agoraBrasiliaTexto = formatarBrasiliaDataHora(agoraMs);
  const canalPreview = form.channelId.trim()
    ? listaCanais.find((c) => c.id === form.channelId.trim())
    : null;
  const threadPreview = form.threadId.trim()
    ? listaThreads.find((t) => t.id === form.threadId.trim())
    : null;
  const destinoPreviewMeta = [
    form.isReactionRole ? 'Reaction Role • MidiriBOT' : form.sendMode === 'webhook' ? 'Webhook' : 'MidiriBOT',
    canalPreview ? `#${canalPreview.name}` : '',
    form.threadId.trim()
      ? threadPreview
        ? `Tópico ${threadPreview.name}`
        : `Tópico ${form.threadId.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join(' • ');

  const horarioPreviewLabel =
    horarioDigitadoUtcMs !== null
      ? form.isReactionRole && terminoDigitadoUtcMs !== null
        ? `${formatarBrasiliaDataHora(horarioDigitadoUtcMs)} → ${formatarBrasiliaDataHora(terminoDigitadoUtcMs)}`
        : `Agendado: ${formatarBrasiliaDataHora(horarioDigitadoUtcMs)}`
      : 'Agendado (Brasília)';

  const descreverDestino = (item) => {
    const ch = item.channelId ? listaCanais.find((c) => c.id === item.channelId) : null;
    const th = item.threadId ? listaThreads.find((t) => t.id === item.threadId) : null;
    const partes = [];
    if (ch) partes.push(`#${ch.name}`);
    else if (item.channelId) partes.push(`Canal ${item.channelId}`);
    if (item.threadId) {
      partes.push(th ? `Tópico: ${th.name}` : `Tópico: ${item.threadId}`);
    }
    if (item.sendMode === 'webhook') {
      const whLabel = item.webhookName ? `Webhook "${item.webhookName}"` : 'Webhook';
      if (item.webhookUrl && partes.length === 0) {
        return `${whLabel} (URL personalizada)`;
      }
      return partes.length > 0 ? `${whLabel} • ${partes.join(' › ')}` : whLabel;
    }
    return partes.length > 0 ? partes.join(' › ') : 'Canal não informado';
  };

  return (
    <section className="admin-painel-secao" aria-label="Mensagens Programadas e Agendamentos">
      <div className="admin-secao-topo" ref={topoFormRef}>
        <div>
          <h2>Mensagens Programadas</h2>
          <p>
            Agende envios futuros via <strong>MidiriBOT</strong> ou <strong>Webhook</strong> usando o
            horário oficial de Brasília (<code>America/Sao_Paulo</code>).
          </p>
        </div>

        <div className="scheduled-brasilia-relogio">
          <span className="pill-meta">Horário atual em Brasília</span>
          <strong>{agoraBrasiliaTexto}</strong>
        </div>
      </div>

      {!botConnected && (
        <div className="admin-alerta-erro" role="status">
          MidiriBOT offline no momento: agendamentos salvos ficarão armazenados e serão disparados
          assim que o bot reconectar (ou imediatamente no horário se ele voltar antes).
        </div>
      )}

      {feedback && (
        <div
          className={feedback.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
          role="status"
        >
          {feedback.texto}
        </div>
      )}

      <div className="embed-studio-grid">
        <form className="embed-editor-coluna" onSubmit={handleSalvarAgendamento}>
          {/* Bloco 1: Destino e Modo de Envio */}
          <div className="embed-editor-grupo">
            <div className="embed-grupo-header">
              <h4>{form.id ? 'Editando Agendamento Pendente' : '1. Destino e Modo de Envio'}</h4>
              {form.id && (
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={resetarFormulario}
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="admin-campo">
              <span className="admin-campo-label">Tipo de agendamento</span>
              <div className="embed-modo-switch" role="group" aria-label="Tipo de agendamento">
                <button
                  type="button"
                  className={`admin-tab-btn ${!form.isReactionRole ? 'ativa' : ''}`}
                  onClick={() => alternarTipoAgendamento(false)}
                >
                  Mensagem comum
                </button>
                <button
                  type="button"
                  className={`admin-tab-btn ${form.isReactionRole ? 'ativa' : ''}`}
                  onClick={() => alternarTipoAgendamento(true)}
                >
                  Reaction Role
                </button>
              </div>
              {form.isReactionRole && (
                <span className="admin-campo-desc">
                  Enviado exclusivamente pelo <strong>MidiriBOT</strong> para aplicar as reações
                  configuradas, gerenciar os cargos automaticamente e apagar a mensagem ao término.
                </span>
              )}
            </div>

            <div className="embed-campos-2col">
              <div className="admin-campo">
                <span className="admin-campo-label">Nome do agendamento (opcional)</span>
                <input
                  type="text"
                  className="admin-input"
                  maxLength={80}
                  placeholder={
                    form.isReactionRole
                      ? 'Ex.: Evento Temporário de Cargos'
                      : 'Ex.: Aviso Manutenção Semanal'
                  }
                  value={form.name}
                  onChange={(e) => atualizarCampo('name', e.target.value)}
                />
              </div>

              {!form.isReactionRole ? (
                <div className="admin-campo">
                  <span className="admin-campo-label">Enviar usando</span>
                  <div className="embed-modo-switch">
                    <button
                      type="button"
                      className={`admin-tab-btn ${form.sendMode === 'bot' ? 'ativa' : ''}`}
                      onClick={() => atualizarCampo('sendMode', 'bot')}
                    >
                      MidiriBOT
                    </button>
                    <button
                      type="button"
                      className={`admin-tab-btn ${form.sendMode === 'webhook' ? 'ativa' : ''}`}
                      onClick={() => atualizarCampo('sendMode', 'webhook')}
                    >
                      Webhook
                    </button>
                  </div>
                </div>
              ) : (
                <div className="admin-campo">
                  <span className="admin-campo-label">Modo de envio</span>
                  <div className="admin-input" aria-readonly="true">
                    MidiriBOT (obrigatório para Reaction Role)
                  </div>
                </div>
              )}
            </div>

            {!form.isReactionRole && form.sendMode === 'webhook' && (
              <div className="embed-webhook-box">
                <div className="admin-campo">
                  <span className="admin-campo-label">Webhook salvo no painel (opcional)</span>
                  {listaWebhooks.length > 0 ? (
                    <select
                      className="admin-input"
                      aria-label="Selecionar webhook salvo"
                      value={form.webhookId}
                      onChange={(e) => aplicarWebhookSalvo(e.target.value)}
                    >
                      <option value="">Preencher manualmente ou escolher webhook salvo...</option>
                      {listaWebhooks.map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.name}
                          {wh.webhookUrl ? ' (URL configurada)' : ''}
                          {wh.threadId ? ` • tópico ${wh.threadId}` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="admin-campo-desc">
                      Nenhum webhook salvo no painel. Informe a URL abaixo ou selecione um canal para
                      criação automática.
                    </span>
                  )}
                </div>

                <div className="embed-campos-2col">
                  <div className="admin-campo">
                    <span className="admin-campo-label">Nome exibido pelo Webhook</span>
                    <input
                      type="text"
                      className="admin-input"
                      maxLength={80}
                      placeholder="Ex.: Arauto do Midiri"
                      value={form.webhookName}
                      onChange={(e) => atualizarCampo('webhookName', e.target.value)}
                    />
                  </div>
                  <div className="admin-campo">
                    <span className="admin-campo-label">Avatar do Webhook (URL opcional)</span>
                    <input
                      type="url"
                      className="admin-input"
                      placeholder="https://.../avatar.png"
                      value={form.webhookAvatarUrl}
                      onChange={(e) => atualizarCampo('webhookAvatarUrl', e.target.value)}
                    />
                  </div>
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">URL de Webhook (opcional / manual)</span>
                  <span className="admin-campo-desc">
                    Cole a URL do Discord (com ou sem <code>?thread_id=...</code>) ou deixe em branco
                    para o bot usar automaticamente o canal escolhido abaixo.
                  </span>
                  <input
                    type="url"
                    className="admin-input"
                    placeholder="https://discord.com/api/webhooks/..."
                    value={form.webhookUrl}
                    onChange={(e) => atualizarCampo('webhookUrl', e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="embed-campos-2col">
              <div className="admin-campo">
                <span className="admin-campo-label">
                  {form.sendMode === 'webhook'
                    ? 'Canal de destino (opcional se informar URL)'
                    : 'Canal de destino (pesquise pelo nome)'}
                </span>
                <ChannelSearchSelect
                  channels={listaCanais}
                  value={form.channelId}
                  onChange={(cid) => atualizarCampo('channelId', cid)}
                  ariaLabel="Canal de destino do agendamento"
                  emptyLabel="Selecione um canal (ou use tópico/URL)..."
                />
              </div>

              <div className="admin-campo">
                <span className="admin-campo-label">Tópico / Thread (opcional)</span>
                <div className="embed-thread-controles">
                  {topicosParaExibir.length > 0 && (
                    <select
                      className="admin-input"
                      aria-label="Selecionar tópico ativo"
                      value={listaThreads.some((t) => t.id === form.threadId.trim()) ? form.threadId.trim() : ''}
                      onChange={(e) => {
                        const tid = e.target.value;
                        const thObj = listaThreads.find((t) => t.id === tid);
                        setForm((prev) => ({
                          ...prev,
                          threadId: tid,
                          channelId: !prev.channelId.trim() && thObj?.parentId ? thObj.parentId : prev.channelId,
                        }));
                      }}
                    >
                      <option value="">Selecionar tópico ativo (opcional)...</option>
                      {topicosParaExibir.map((th) => (
                        <option key={th.id} value={th.id}>
                          {th.parentName ? `#${th.parentName} › ` : ''}
                          {th.name}
                          {th.isForumPost ? ' (Fórum)' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    className="admin-input"
                    aria-label="ID do tópico (thread_id)"
                    placeholder="Cole o thread_id (ex.: 123456789012345678)"
                    value={form.threadId}
                    onChange={(e) => atualizarCampo('threadId', e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bloco 2: Data e Hora (Horário de Brasília) */}
          <div className="embed-editor-grupo">
            <div className="embed-grupo-header">
              <h4>
                {form.isReactionRole
                  ? '2. Início e Término do Reaction Role'
                  : '2. Data e Horário de Envio'}
              </h4>
              <span className="pill-meta">Fuso: Horário de Brasília (America/Sao_Paulo)</span>
            </div>

            <div className="scheduled-datetime-grid">
              <div className="admin-campo">
                <span className="admin-campo-label">
                  {form.isReactionRole ? 'Início — Data (Brasília)' : 'Data (Brasília)'}
                </span>
                <input
                  type="date"
                  className="admin-input"
                  required
                  value={form.scheduledDate}
                  onChange={(e) => atualizarCampo('scheduledDate', e.target.value)}
                />
              </div>

              <div className="admin-campo">
                <span className="admin-campo-label">
                  {form.isReactionRole ? 'Início — Horário (Brasília)' : 'Horário (Brasília)'}
                </span>
                <input
                  type="time"
                  className="admin-input"
                  required
                  value={form.scheduledTime}
                  onChange={(e) => atualizarCampo('scheduledTime', e.target.value)}
                />
              </div>

              <div className="admin-campo">
                <span className="admin-campo-label">Atalhos de início</span>
                <div className="scheduled-atalhos-linha">
                  <button
                    type="button"
                    className="btn-admin-secundario"
                    onClick={() => aplicarAtalhoHorario('15m')}
                  >
                    +15 min
                  </button>
                  <button
                    type="button"
                    className="btn-admin-secundario"
                    onClick={() => aplicarAtalhoHorario('1h')}
                  >
                    +1 hora
                  </button>
                  <button
                    type="button"
                    className="btn-admin-secundario"
                    onClick={() => aplicarAtalhoHorario('amanha18')}
                  >
                    Amanhã 18h
                  </button>
                </div>
              </div>
            </div>

            {form.isReactionRole && (
              <div className="scheduled-datetime-grid">
                <div className="admin-campo">
                  <span className="admin-campo-label">Término (apagar em) — Data</span>
                  <input
                    type="date"
                    className="admin-input"
                    required
                    value={form.expiresDate}
                    onChange={(e) => atualizarCampo('expiresDate', e.target.value)}
                  />
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Término (apagar em) — Horário</span>
                  <input
                    type="time"
                    className="admin-input"
                    required
                    value={form.expiresTime}
                    onChange={(e) => atualizarCampo('expiresTime', e.target.value)}
                  />
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Duração a partir do início</span>
                  <div className="scheduled-atalhos-linha">
                    <button
                      type="button"
                      className="btn-admin-secundario"
                      onClick={() => aplicarDuracaoTermino(60 * 60 * 1000)}
                    >
                      +1 hora
                    </button>
                    <button
                      type="button"
                      className="btn-admin-secundario"
                      onClick={() => aplicarDuracaoTermino(24 * 60 * 60 * 1000)}
                    >
                      +24 horas
                    </button>
                    <button
                      type="button"
                      className="btn-admin-secundario"
                      onClick={() => aplicarDuracaoTermino(7 * 24 * 60 * 60 * 1000)}
                    >
                      +7 dias
                    </button>
                  </div>
                </div>
              </div>
            )}

            {horarioNoPassado && (
              <div className="admin-alerta-erro" role="alert">
                O horário de início escolhido está no passado no horário de Brasília. Escolha uma
                data/hora futura para poder agendar.
              </div>
            )}

            {form.isReactionRole && terminoNoPassado && !horarioNoPassado && (
              <div className="admin-alerta-erro" role="alert">
                O horário de término está no passado no horário de Brasília.
              </div>
            )}

            {form.isReactionRole && terminoAntesDoInicio && (
              <div className="admin-alerta-erro" role="alert">
                A data/hora de término deve ser posterior à data/hora de início.
              </div>
            )}
          </div>

          {/* Bloco 3: Conteúdo da Mensagem e Embed Opcional */}
          <div className="embed-editor-grupo">
            <h4>3. Conteúdo da Mensagem</h4>

            <div className="admin-campo">
              <span className="admin-campo-label">Texto da mensagem (fora da embed)</span>
              <textarea
                className="admin-input admin-textarea"
                rows={3}
                maxLength={2000}
                placeholder="Digite o texto que será enviado no Discord (ou deixe vazio caso use apenas embed)..."
                value={form.content}
                onChange={(e) => atualizarCampo('content', e.target.value)}
              />
              <DiscordFormattingHints showEveryoneHint compact />
            </div>

            <div className="embed-grupo-header">
              <div>
                <span className="admin-campo-label">Embed opcional</span>
                <span className="admin-campo-desc">
                  Se nenhum campo da embed estiver preenchido, apenas o texto acima será enviado.{' '}
                  <span
                    className={`scheduled-embed-contador ${embedExcedeLimite ? 'excedido' : ''}`}
                  >
                    ({totalCharsEmbed}/{DISCORD_EMBED_MAX_TOTAL_CHARS} caracteres)
                  </span>
                </span>
              </div>
              <div className="admin-form-acoes">
                {hasEmbedContent(form.embed) && (
                  <button
                    type="button"
                    className="btn-admin-link perigo"
                    onClick={limparEmbedOpcional}
                  >
                    Limpar embed
                  </button>
                )}
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={() => setEmbedAberto((prev) => !prev)}
                >
                  {embedAberto ? 'Ocultar campos da embed' : 'Configurar embed opcional'}
                </button>
              </div>
            </div>

            {embedAberto && (
              <div className="scheduled-embed-subbloco">
                <div className="embed-cor-linha">
                  <div className="admin-campo">
                    <span className="admin-campo-label">Cor da faixa lateral</span>
                    <div className="embed-cor-controles">
                      <input
                        type="color"
                        className="embed-color-picker"
                        value={/^#[0-9a-fA-F]{6}$/.test(form.embed.color) ? form.embed.color : '#9333ea'}
                        onChange={(e) => atualizarEmbed('color', e.target.value)}
                      />
                      <input
                        type="text"
                        className="admin-input embed-hex-input"
                        maxLength={7}
                        value={form.embed.color}
                        onChange={(e) => atualizarEmbed('color', e.target.value)}
                      />
                      <div className="embed-cores-rapidas">
                        {CORES_RAPIDAS.map((cor) => (
                          <button
                            key={cor}
                            type="button"
                            className="embed-cor-dot"
                            style={{ background: cor }}
                            onClick={() => atualizarEmbed('color', cor)}
                            aria-label={`Cor ${cor}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="embed-campos-2col">
                  <div className="admin-campo">
                    <span className="admin-campo-label">Autor (opcional)</span>
                    <input
                      type="text"
                      className="admin-input"
                      maxLength={256}
                      value={form.embed.authorName}
                      onChange={(e) => atualizarEmbed('authorName', e.target.value)}
                    />
                  </div>
                  <div className="admin-campo">
                    <span className="admin-campo-label">Ícone do Autor (URL opcional)</span>
                    <input
                      type="url"
                      className="admin-input"
                      value={form.embed.authorIconUrl}
                      onChange={(e) => atualizarEmbed('authorIconUrl', e.target.value)}
                    />
                  </div>
                </div>

                <div className="embed-campos-2col">
                  <div className="admin-campo">
                    <span className="admin-campo-label">Título da Embed</span>
                    <input
                      type="text"
                      className="admin-input"
                      maxLength={256}
                      value={form.embed.title}
                      onChange={(e) => atualizarEmbed('title', e.target.value)}
                    />
                  </div>
                  <div className="admin-campo">
                    <span className="admin-campo-label">Link no Título (URL opcional)</span>
                    <input
                      type="url"
                      className="admin-input"
                      value={form.embed.url}
                      onChange={(e) => atualizarEmbed('url', e.target.value)}
                    />
                  </div>
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Descrição da Embed</span>
                  <textarea
                    className="admin-input admin-textarea"
                    rows={4}
                    maxLength={4096}
                    value={form.embed.description}
                    onChange={(e) => atualizarEmbed('description', e.target.value)}
                  />
                  <DiscordFormattingHints />
                </div>

                <div className="embed-campos-2col">
                  <div className="admin-campo">
                    <span className="admin-campo-label">Miniatura / Thumbnail (URL)</span>
                    <input
                      type="url"
                      className="admin-input"
                      value={form.embed.thumbnailUrl}
                      onChange={(e) => atualizarEmbed('thumbnailUrl', e.target.value)}
                    />
                  </div>
                  <div className="admin-campo">
                    <span className="admin-campo-label">Imagem grande (URL)</span>
                    <input
                      type="url"
                      className="admin-input"
                      value={form.embed.imageUrl}
                      onChange={(e) => atualizarEmbed('imageUrl', e.target.value)}
                    />
                  </div>
                </div>

                <div className="embed-campos-2col">
                  <div className="admin-campo">
                    <span className="admin-campo-label">Rodapé (Footer)</span>
                    <input
                      type="text"
                      className="admin-input"
                      maxLength={2048}
                      value={form.embed.footerText}
                      onChange={(e) => atualizarEmbed('footerText', e.target.value)}
                    />
                  </div>
                  <div className="admin-campo">
                    <span className="admin-campo-label">Ícone do Rodapé (URL opcional)</span>
                    <input
                      type="url"
                      className="admin-input"
                      value={form.embed.footerIconUrl}
                      onChange={(e) => atualizarEmbed('footerIconUrl', e.target.value)}
                    />
                  </div>
                </div>

                <label className="embed-inline-check">
                  <input
                    type="checkbox"
                    checked={form.embed.timestamp}
                    onChange={(e) => atualizarEmbed('timestamp', e.target.checked)}
                  />
                  <span>Incluir data/hora no rodapé da embed</span>
                </label>

                <div className="admin-campo">
                  <div className="embed-grupo-header">
                    <span className="admin-campo-label">
                      Campos (Fields) ({form.embed.fields.length}/25)
                    </span>
                    <button
                      type="button"
                      className="btn-admin-secundario"
                      onClick={adicionarField}
                      disabled={form.embed.fields.length >= 25}
                    >
                      + Adicionar campo
                    </button>
                  </div>

                  {form.embed.fields.length > 0 && (
                    <div className="embed-fields-lista">
                      {form.embed.fields.map((field, idx) => (
                        <div key={idx} className="embed-field-item">
                          <div className="embed-field-topo">
                            <span>Campo #{idx + 1}</span>
                            <div className="embed-field-acoes">
                              <label className="embed-inline-check">
                                <input
                                  type="checkbox"
                                  checked={field.inline}
                                  onChange={(e) => atualizarField(idx, 'inline', e.target.checked)}
                                />
                                <span>Lado a lado</span>
                              </label>
                              <button
                                type="button"
                                className="btn-admin-link perigo"
                                onClick={() => removerField(idx)}
                              >
                                Remover
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            className="admin-input"
                            placeholder="Nome do campo"
                            maxLength={256}
                            value={field.name}
                            onChange={(e) => atualizarField(idx, 'name', e.target.value)}
                          />
                          <textarea
                            className="admin-input embed-textarea-pequeno"
                            rows={2}
                            placeholder="Valor do campo"
                            maxLength={1024}
                            value={field.value}
                            onChange={(e) => atualizarField(idx, 'value', e.target.value)}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {form.isReactionRole && (
            <div className="embed-editor-grupo">
              <div className="embed-grupo-header">
                <div>
                  <h4>4. Emojis e Cargos</h4>
                  <span className="admin-campo-desc">
                    Configure ao menos 1 par de emoji + cargo. Ao reagir, o bot entrega o cargo; ao
                    remover a reação, o cargo é retirado. Após expirar, os cargos obtidos permanecem.
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={adicionarParReactionRole}
                  disabled={(form.reactionRoles || []).length >= 20}
                >
                  + Adicionar par ({(form.reactionRoles || []).length}/20)
                </button>
              </div>

              <div className="scheduled-rr-lista">
                {(form.reactionRoles || []).map((par, idx) => {
                  const parsedEmoji = chavesEmojiPorPar.resultado.get(par.pairKey);
                  const emojiDuplicado =
                    parsedEmoji?.valid && (chavesEmojiPorPar.contagem.get(parsedEmoji.key) || 0) > 1;
                  const emojiInvalido =
                    Boolean(String(par.emoji || '').trim()) && parsedEmoji && !parsedEmoji.valid;

                  const termoBusca = normalizarBuscaCargo(buscaCargoPorPar[par.pairKey] || '');
                  const cargosFiltrados = termoBusca
                    ? listaCargos.filter((r) => normalizarBuscaCargo(r.name).includes(termoBusca))
                    : listaCargos;
                  const cargoSelecionado = listaCargos.find((r) => r.id === par.roleId) || null;

                  return (
                    <div key={par.pairKey} className="scheduled-rr-pair-card">
                      <div className="scheduled-rr-pair-topo">
                        <strong>Par #{idx + 1}</strong>
                        <div className="embed-field-acoes">
                          {cargoSelecionado && (
                            <span className="pill-meta">@{cargoSelecionado.name}</span>
                          )}
                          {(form.reactionRoles || []).length > 1 && (
                            <button
                              type="button"
                              className="btn-admin-link perigo"
                              onClick={() => removerParReactionRole(par.pairKey)}
                            >
                              Remover par
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="admin-campo">
                        <span className="admin-campo-label">Emoji (Unicode ou &lt;:nome:id&gt;)</span>
                        <input
                          type="text"
                          className="admin-input"
                          maxLength={80}
                          placeholder="Ex.: 🎉 ou <:vip:123456789012345678>"
                          value={par.emoji}
                          onChange={(e) =>
                            atualizarParReactionRole(par.pairKey, 'emoji', e.target.value)
                          }
                        />
                        {emojiInvalido && (
                          <span className="scheduled-embed-contador excedido">
                            Formato de emoji inválido. Use Unicode (ex.: 🎉) ou &lt;:nome:id&gt; /
                            &lt;a:nome:id&gt;.
                          </span>
                        )}
                        {emojiDuplicado && (
                          <span className="scheduled-embed-contador excedido">
                            Emoji duplicado na mesma mensagem. Escolha outro emoji.
                          </span>
                        )}
                      </div>

                      <div className="admin-campo">
                        <div className="ticket-roles-header">
                          <span className="admin-campo-label">Cargo entregue por este emoji</span>
                          <span className="pill-meta">
                            {cargoSelecionado
                              ? `@${cargoSelecionado.name}`
                              : par.roleId
                                ? `Cargo ${par.roleId}`
                                : 'Nenhum selecionado'}
                          </span>
                        </div>

                        {listaCargos.length > 0 ? (
                          <>
                            <input
                              type="search"
                              className="admin-input ticket-roles-search"
                              placeholder="Buscar cargo pelo nome..."
                              aria-label={`Buscar cargo do par ${idx + 1}`}
                              value={buscaCargoPorPar[par.pairKey] || ''}
                              onChange={(e) =>
                                setBuscaCargoPorPar((prev) => ({
                                  ...prev,
                                  [par.pairKey]: e.target.value,
                                }))
                              }
                            />
                            <div className="ticket-roles-picker-single">
                              {cargosFiltrados.length === 0 ? (
                                <span className="admin-campo-desc">
                                  Nenhum cargo encontrado com &ldquo;
                                  {buscaCargoPorPar[par.pairKey]}&rdquo;.
                                </span>
                              ) : (
                                cargosFiltrados.map((role) => {
                                  const selecionado = par.roleId === role.id;
                                  return (
                                    <button
                                      key={role.id}
                                      type="button"
                                      className={`ticket-role-row ${selecionado ? 'selecionado' : ''}`}
                                      onClick={() =>
                                        atualizarParReactionRole(
                                          par.pairKey,
                                          'roleId',
                                          selecionado ? '' : role.id
                                        )
                                      }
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
                                        {selecionado ? 'Selecionado' : 'Selecionar'}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </>
                        ) : (
                          <span className="admin-campo-desc">
                            Lista de cargos indisponível enquanto o MidiriBOT não sincronizar os
                            cargos do servidor.
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="admin-form-acoes">
            <button
              type="submit"
              className="btn-admin-salvar"
              disabled={
                salvando ||
                embedExcedeLimite ||
                horarioNoPassado ||
                terminoNoPassado ||
                terminoAntesDoInicio
              }
            >
              {salvando
                ? 'Salvando agendamento...'
                : form.id
                  ? 'Salvar alterações do agendamento'
                  : form.isReactionRole
                    ? 'Agendar Reaction Role'
                    : 'Agendar mensagem'}
            </button>
          </div>
        </form>

        {/* Pré-visualização ao vivo estilo Discord */}
        <aside className="embed-preview-coluna" aria-label="Pré-visualização da mensagem programada">
          <DiscordMessagePreview
            titleHeader="Pré-visualização (Discord)"
            headerMeta={destinoPreviewMeta}
            sendMode={form.isReactionRole ? 'bot' : form.sendMode}
            webhookName={form.webhookName}
            webhookAvatarUrl={form.webhookAvatarUrl}
            content={form.content}
            embed={form.embed}
            channels={listaCanais}
            reactions={reactionPreviewItems}
            timestampLabel={horarioPreviewLabel}
            emptyHint="Preencha o texto fora da embed ou configure os campos da embed ao lado para visualizar como a mensagem será enviada."
            requireEmbedOrContent="either"
          />
        </aside>
      </div>

      {/* Lista de Mensagens Programadas e Histórico */}
      <div className="scheduled-lista-bloco">
        <div className="embed-grupo-header">
          <div>
            <h3>Agendamentos e Histórico Recente</h3>
            <span className="admin-campo-desc">
              Todos os horários abaixo estão no fuso oficial de Brasília (America/Sao_Paulo).
            </span>
          </div>

          <div className="admin-punicoes-tabs">
            {[
              { id: 'todos', label: `Todos (${contadores.total})` },
              { id: 'ativa', label: `Ativas (${contadores.ativa})` },
              { id: 'pendente', label: `Pendentes (${contadores.pendente})` },
              { id: 'enviada', label: `Enviadas (${contadores.enviada})` },
              { id: 'encerrada', label: `Encerradas (${contadores.encerrada})` },
              { id: 'erro', label: `Com erro (${contadores.erro})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`admin-tab-btn ${filtroStatus === tab.id ? 'ativa' : ''}`}
                onClick={() => {
                  setFiltroStatus(tab.id);
                  setConfirmacaoExclusaoId('');
                  setConfirmacaoEncerrarId('');
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {agendamentosFiltrados.length === 0 ? (
          <div className="admin-punicoes-vazio">
            Nenhuma mensagem programada encontrada para este filtro.
          </div>
        ) : (
          <div className="scheduled-lista-cards">
            {agendamentosFiltrados.map((item) => {
              const isPendente = item.status === 'pendente';
              const isAtiva = item.status === 'ativa';
              const isRR = Boolean(item.isReactionRole || item.kind === 'reaction_role');
              const confirmandoExclusao = confirmacaoExclusaoId === item.id;
              const confirmandoEncerrar = confirmacaoEncerrarId === item.id;
              const tituloResumo =
                item.name ||
                item.embed?.title ||
                (item.content
                  ? item.content.slice(0, 60)
                  : isRR
                    ? 'Reaction Role programado'
                    : 'Mensagem programada');
              const paresItem = Array.isArray(item.reactionRoles) ? item.reactionRoles : [];

              return (
                <article
                  key={item.id}
                  className={`scheduled-item-card status-${item.status}`}
                >
                  <div className="scheduled-item-topo">
                    <div className="scheduled-item-titulos">
                      <strong>{tituloResumo}</strong>
                      <div className="scheduled-item-badges">
                        {isRR && (
                          <span className="scheduled-kind-pill reaction-role">Reaction Role</span>
                        )}
                        <span className="pill-meta">
                          {item.sendMode === 'webhook' && !isRR ? 'Webhook' : 'Bot'}
                        </span>
                        <span className={`scheduled-status-pill status-${item.status}`}>
                          {item.status === 'pendente'
                            ? 'Pendente'
                            : item.status === 'enviando'
                              ? 'Enviando...'
                              : item.status === 'ativa'
                                ? 'Ativa'
                                : item.status === 'encerrada'
                                  ? 'Encerrada'
                                  : item.status === 'enviada'
                                    ? 'Enviada'
                                    : 'Erro'}
                        </span>
                      </div>
                    </div>

                    <div className="scheduled-item-acoes">
                      {isPendente && !confirmandoExclusao && (
                        <button
                          type="button"
                          className="btn-admin-secundario"
                          onClick={() => abrirEdicao(item)}
                          disabled={excluindoId === item.id}
                        >
                          Editar
                        </button>
                      )}

                      {isAtiva && !confirmandoEncerrar && !confirmandoExclusao && (
                        <button
                          type="button"
                          className="btn-admin-secundario"
                          onClick={() => {
                            setConfirmacaoExclusaoId('');
                            setConfirmacaoEncerrarId(item.id);
                          }}
                          disabled={!botConnected || encerrandoId === item.id}
                          title={
                            botConnected
                              ? 'Apagar a mensagem no Discord e encerrar o Reaction Role imediatamente'
                              : 'MidiriBOT offline no momento'
                          }
                        >
                          Encerrar agora
                        </button>
                      )}

                      {isAtiva && confirmandoEncerrar && (
                        <div
                          className="ticket-inline-confirm"
                          role="group"
                          aria-label="Confirmar encerramento do Reaction Role"
                        >
                          <span className="ticket-inline-confirm-texto">
                            Apagar mensagem e encerrar agora?
                          </span>
                          <button
                            type="button"
                            className="ticket-inline-btn confirmar"
                            onClick={() => handleEncerrarReactionRoleAgora(item.id)}
                            disabled={encerrandoId === item.id}
                          >
                            {encerrandoId === item.id ? 'Encerrando...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            className="ticket-inline-btn cancelar"
                            onClick={() => setConfirmacaoEncerrarId('')}
                            disabled={encerrandoId === item.id}
                          >
                            Voltar
                          </button>
                        </div>
                      )}

                      {!isAtiva && !confirmandoExclusao && (
                        <button
                          type="button"
                          className="btn-admin-link perigo"
                          onClick={() => {
                            setConfirmacaoEncerrarId('');
                            setConfirmacaoExclusaoId(item.id);
                          }}
                          disabled={excluindoId === item.id}
                        >
                          {isPendente ? 'Cancelar envio' : 'Excluir'}
                        </button>
                      )}

                      {!isAtiva && confirmandoExclusao && (
                        <div className="ticket-inline-confirm" role="group" aria-label="Confirmar ação">
                          <span className="ticket-inline-confirm-texto">
                            {isPendente ? 'Cancelar agendamento?' : 'Excluir registro?'}
                          </span>
                          <button
                            type="button"
                            className="ticket-inline-btn confirmar"
                            onClick={() => handleExcluirAgendamento(item.id)}
                            disabled={excluindoId === item.id}
                          >
                            {excluindoId === item.id ? 'Removendo...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            className="ticket-inline-btn cancelar"
                            onClick={() => setConfirmacaoExclusaoId('')}
                            disabled={excluindoId === item.id}
                          >
                            Voltar
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="scheduled-item-meta">
                    <span>
                      <strong>Destino:</strong> {descreverDestino(item)}
                    </span>
                    {isRR && item.expiresAt ? (
                      <span>
                        <strong>Período:</strong> {formatarBrasiliaDataHora(item.scheduledFor)} →{' '}
                        {formatarBrasiliaDataHora(item.expiresAt)}
                      </span>
                    ) : (
                      <span>
                        <strong>Agendado para:</strong> {formatarBrasiliaDataHora(item.scheduledFor)}
                      </span>
                    )}
                    {(item.status === 'enviada' || item.status === 'ativa') && item.sentAt && (
                      <span>
                        <strong>Publicado em:</strong> {formatarBrasiliaDataHora(item.sentAt)}
                      </span>
                    )}
                    {item.status === 'encerrada' && item.closedAt && (
                      <span>
                        <strong>Encerrado em:</strong> {formatarBrasiliaDataHora(item.closedAt)}
                      </span>
                    )}
                  </div>

                  {isRR && paresItem.length > 0 && (
                    <div className="scheduled-rr-resumo-lista" aria-label="Pares emoji e cargo">
                      {paresItem.map((par, pIdx) => {
                        const cargoObj = listaCargos.find((r) => r.id === par.roleId);
                        const customImg = sanitizeHttpUrl(getDiscordCustomEmojiImageUrl(par.emoji));
                        return (
                          <span key={`${par.emoji}-${par.roleId}-${pIdx}`} className="scheduled-rr-resumo-chip">
                            {customImg ? (
                              <img src={customImg} alt={par.emoji} />
                            ) : (
                              <span>{par.emoji}</span>
                            )}
                            <span>→ {cargoObj ? `@${cargoObj.name}` : `Cargo ${par.roleId}`}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {item.content && (
                    <p className="scheduled-item-preview-txt">
                      {item.content.length > 180 ? `${item.content.slice(0, 180)}...` : item.content}
                    </p>
                  )}

                  {item.reactionWarnings && (
                    <div className="admin-alerta-erro scheduled-erro-box" role="status">
                      Aviso nas reações: {item.reactionWarnings}
                    </div>
                  )}

                  {item.status === 'erro' && item.errorMessage && (
                    <div className="admin-alerta-erro scheduled-erro-box" role="status">
                      Falha no envio: {item.errorMessage}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
