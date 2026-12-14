import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ChannelSearchSelect from './ChannelSearchSelect.jsx';
import DiscordFormattingHints from './DiscordFormattingHints.jsx';
import DiscordMessagePreview from './DiscordMessagePreview.jsx';
import { DISCORD_EMBED_MAX_TOTAL_CHARS, getEmbedTotalChars, sanitizeHttpUrl } from './discordEmbedUtils.js';

const CORES_RAPIDAS = [
  '#9333ea',
  '#5865f2',
  '#22c55e',
  '#eab308',
  '#ef4444',
  '#38bdf8',
];

const SNOWFLAKE_RE = /^\d{15,22}$/;

function criarEmbedVazio(defaultChannelId = '') {
  return {
    id: null,
    name: '',
    channelId: defaultChannelId || '',
    threadId: '',
    sendMode: 'bot',
    webhookName: 'Midiri SMP',
    webhookAvatarUrl: '',
    webhookUrl: '',
    content: '',
    embed: {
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
    },
    lastDelivery: null,
  };
}

function criarWebhookVazio() {
  return {
    id: null,
    name: '',
    avatarUrl: '',
    channelId: '',
    threadId: '',
    webhookUrl: '',
  };
}

function criarLinhasLoteIniciais() {
  return [
    { key: 'lote-1', name: '', webhookUrl: '', avatarUrl: '', channelId: '', threadId: '' },
    { key: 'lote-2', name: '', webhookUrl: '', avatarUrl: '', channelId: '', threadId: '' },
    { key: 'lote-3', name: '', webhookUrl: '', avatarUrl: '', channelId: '', threadId: '' },
  ];
}

function clonarEmbedParaFormulario(record) {
  return {
    id: record.id || null,
    name: record.name || '',
    channelId: record.channelId || '',
    threadId: record.threadId || '',
    sendMode: record.sendMode === 'webhook' ? 'webhook' : 'bot',
    webhookName: record.webhookName || 'Midiri SMP',
    webhookAvatarUrl: record.webhookAvatarUrl || '',
    webhookUrl: record.webhookUrl || '',
    content: record.content || '',
    embed: {
      title: record.embed?.title || '',
      url: record.embed?.url || '',
      description: record.embed?.description || '',
      color: record.embed?.color || '#9333ea',
      authorName: record.embed?.authorName || '',
      authorIconUrl: record.embed?.authorIconUrl || '',
      authorUrl: record.embed?.authorUrl || '',
      thumbnailUrl: record.embed?.thumbnailUrl || '',
      imageUrl: record.embed?.imageUrl || '',
      footerText: record.embed?.footerText || '',
      footerIconUrl: record.embed?.footerIconUrl || '',
      timestamp: Boolean(record.embed?.timestamp),
      fields: Array.isArray(record.embed?.fields)
        ? record.embed.fields.map((f) => ({
            name: f.name || '',
            value: f.value || '',
            inline: Boolean(f.inline),
          }))
        : [],
    },
    lastDelivery: record.lastDelivery || null,
  };
}

function formatarDataCurta(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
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

function parseLinhasWebhooksEmLote(textoBruto, gerarKey) {
  const linhasTexto = String(textoBruto || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed = [];
  for (const linha of linhasTexto) {
    let partes;
    if (linha.includes('|')) {
      partes = linha.split('|').map((p) => p.trim());
    } else if (linha.includes(';')) {
      partes = linha.split(';').map((p) => p.trim());
    } else if (linha.includes('\t')) {
      partes = linha.split('\t').map((p) => p.trim());
    } else {
      const matchColonUrl = linha.match(/^(.+?)\s*[:=-]\s*(https:\/\/\S+)$/i);
      if (matchColonUrl) {
        partes = [matchColonUrl[1].trim(), matchColonUrl[2].trim()];
      } else {
        partes = [linha];
      }
    }

    const name = (partes[0] || '').slice(0, 80);
    const webhookUrl = partes[1] || '';
    const avatarUrl = partes[2] || '';
    const p3 = (partes[3] || '').trim();
    const threadId = SNOWFLAKE_RE.test(p3) ? p3 : extrairThreadIdDeWebhookUrl(webhookUrl);
    if (!name && !webhookUrl) continue;
    parsed.push({
      key: gerarKey(),
      name,
      webhookUrl,
      avatarUrl,
      channelId: '',
      threadId,
    });
  }
  return parsed;
}

export default function EmbedBuilder({
  embeds,
  webhooks,
  channels,
  threads = [],
  botConnected,
  onEmbedsChange,
  onWebhooksChange,
}) {
  const [form, setForm] = useState(() => criarEmbedVazio(channels?.[0]?.id || ''));
  const [vista, setVista] = useState('lista'); // 'lista' | 'editar-embed' | 'editar-webhook'
  const [embedPreviewId, setEmbedPreviewId] = useState('');
  const [webhookPreviewId, setWebhookPreviewId] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [modalSubstituirAberto, setModalSubstituirAberto] = useState(false);
  const [modalExcluirAberto, setModalExcluirAberto] = useState(false);
  const [apagarMensagemAoExcluir, setApagarMensagemAoExcluir] = useState(true);

  // Estado do gerenciador de Webhooks salvos (tela dedicada de edição/cadastro)
  const [whForm, setWhForm] = useState(() => criarWebhookVazio());
  const [whModoCadastro, setWhModoCadastro] = useState('individual'); // 'individual' | 'lote'
  const [whAvatarErroUrl, setWhAvatarErroUrl] = useState('');
  const [salvandoWh, setSalvandoWh] = useState(false);
  const [removendoWhId, setRemovendoWhId] = useState('');
  const [whFeedback, setWhFeedback] = useState(null);
  const [webhookSelecionadoPresetId, setWebhookSelecionadoPresetId] = useState('');

  // Estado do cadastro de vários webhooks em lote
  const loteSeqRef = useRef(4);
  const [whLoteLinhas, setWhLoteLinhas] = useState(() => criarLinhasLoteIniciais());
  const [whLoteTexto, setWhLoteTexto] = useState('');
  const [salvandoLoteWh, setSalvandoLoteWh] = useState(false);

  // Criação inline de webhook diretamente dentro da página de edição do embed
  const [inlineWhAberto, setInlineWhAberto] = useState(false);
  const [inlineWhForm, setInlineWhForm] = useState(() => criarWebhookVazio());
  const [salvandoInlineWh, setSalvandoInlineWh] = useState(false);
  const [inlineWhErro, setInlineWhErro] = useState('');

  const listaEmbeds = Array.isArray(embeds) ? embeds : [];
  const listaWebhooks = Array.isArray(webhooks) ? webhooks : [];
  const listaCanais = Array.isArray(channels) ? channels : [];
  const listaThreads = Array.isArray(threads) ? threads : [];

  const embedVisualizado =
    listaEmbeds.find((item) => item.id === embedPreviewId) || listaEmbeds[0] || null;
  const webhookVisualizado =
    listaWebhooks.find((item) => item.id === webhookPreviewId) || listaWebhooks[0] || null;

  const registroAtualSalvo = form.id
    ? listaEmbeds.find((item) => item.id === form.id) || null
    : null;
  const entregaAtual = registroAtualSalvo?.lastDelivery || form.lastDelivery || null;
  const jaPublicado = Boolean(entregaAtual?.messageId);
  const mostrarBotaoFlutuante = vista === 'editar-embed';

  useEffect(() => {
    const wrapper = document.querySelector('.app-wrapper');
    if (!wrapper) return undefined;
    wrapper.classList.toggle('com-botao-flutuante-embed', mostrarBotaoFlutuante);
    return () => {
      wrapper.classList.remove('com-botao-flutuante-embed');
    };
  }, [mostrarBotaoFlutuante]);

  const portalTarget =
    typeof document !== 'undefined'
      ? document.getElementById('midiri-overlay-root') || document.body
      : null;

  const gerarChaveLinhaLote = () => {
    const num = loteSeqRef.current;
    loteSeqRef.current += 1;
    return `lote-${num}`;
  };

  const atualizarRaiz = (campo, valor) => {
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

  const aplicarWebhookSalvoNoEmbed = (webhookId) => {
    setWebhookSelecionadoPresetId(webhookId);
    if (!webhookId) return;
    const preset = listaWebhooks.find((w) => w.id === webhookId);
    if (!preset) return;
    setForm((prev) => ({
      ...prev,
      sendMode: 'webhook',
      webhookName: preset.name || prev.webhookName,
      webhookAvatarUrl: preset.avatarUrl || '',
      webhookUrl: preset.webhookUrl || '',
      channelId: preset.channelId || prev.channelId,
      threadId: preset.threadId || prev.threadId || '',
    }));
    setFeedback({
      tipo: 'ok',
      texto: `Dados do webhook "${preset.name}" copiados para este embed. Edições feitas aqui não alteram o webhook salvo.`,
    });
  };

  const handleSalvarWebhook = async (e) => {
    e.preventDefault();
    if (!whForm.name.trim()) {
      setWhFeedback({ tipo: 'erro', texto: 'Informe o nome do webhook.' });
      return;
    }
    const tid = whForm.threadId.trim();
    if (tid && !SNOWFLAKE_RE.test(tid)) {
      setWhFeedback({
        tipo: 'erro',
        texto: 'ID do tópico inválido. Informe apenas o ID numérico do Discord.',
      });
      return;
    }
    setSalvandoWh(true);
    setWhFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/webhooks', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhook: {
            id: whForm.id || undefined,
            name: whForm.name.trim(),
            avatarUrl: whForm.avatarUrl.trim(),
            channelId: whForm.channelId.trim() || null,
            threadId: tid || null,
            webhookUrl: whForm.webhookUrl.trim(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível salvar o webhook.');
      }
      if (Array.isArray(data.webhooks)) onWebhooksChange?.(data.webhooks);
      if (data.webhook?.id) setWebhookPreviewId(data.webhook.id);
      setWhForm(criarWebhookVazio());
      setWhFeedback({
        tipo: 'ok',
        texto: `Webhook "${data.webhook?.name}" salvo com sucesso.`,
      });
    } catch (err) {
      setWhFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao salvar webhook.' });
    } finally {
      setSalvandoWh(false);
    }
  };

  const adicionarLinhasLote = (qtd = 1) => {
    setWhLoteLinhas((prev) => {
      const novas = [];
      for (let i = 0; i < qtd; i += 1) {
        novas.push({
          key: gerarChaveLinhaLote(),
          name: '',
          webhookUrl: '',
          avatarUrl: '',
          channelId: '',
          threadId: '',
        });
      }
      return [...prev, ...novas];
    });
  };

  const atualizarLinhaLote = (key, campo, valor) => {
    setWhLoteLinhas((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        if (campo === 'webhookUrl') {
          const tidUrl = extrairThreadIdDeWebhookUrl(valor);
          return {
            ...row,
            webhookUrl: valor,
            threadId: row.threadId.trim() ? row.threadId : tidUrl || '',
          };
        }
        return { ...row, [campo]: valor };
      })
    );
  };

  const removerLinhaLote = (key) => {
    setWhLoteLinhas((prev) => {
      const rest = prev.filter((r) => r.key !== key);
      if (rest.length === 0) {
        return [{ key: gerarChaveLinhaLote(), name: '', webhookUrl: '', avatarUrl: '', channelId: '', threadId: '' }];
      }
      return rest;
    });
  };

  const carregarListaParaLinhas = () => {
    setWhFeedback(null);
    const parsed = parseLinhasWebhooksEmLote(whLoteTexto, gerarChaveLinhaLote);
    if (parsed.length === 0) {
      setWhFeedback({
        tipo: 'erro',
        texto: 'Nenhuma linha válida encontrada. Use o formato: Nome | URL_do_Webhook (uma por linha).',
      });
      return;
    }
    setWhLoteLinhas(parsed);
    setWhFeedback({
      tipo: 'ok',
      texto: `${parsed.length} webhook(s) carregado(s) nas linhas abaixo para revisão.`,
    });
  };

  const enviarWebhooksEmLote = async (linhasOrigem) => {
    const preenchidas = linhasOrigem.filter(
      (r) => r.name.trim() || r.webhookUrl.trim() || r.avatarUrl.trim() || r.threadId.trim()
    );
    if (preenchidas.length === 0) {
      setWhFeedback({
        tipo: 'erro',
        texto: 'Preencha pelo menos um webhook (nome e/ou URL) antes de salvar em lote.',
      });
      return;
    }
    for (let i = 0; i < preenchidas.length; i += 1) {
      const r = preenchidas[i];
      if (!r.name.trim()) {
        setWhFeedback({ tipo: 'erro', texto: `Linha #${i + 1}: informe o nome do webhook.` });
        return;
      }
      if (r.threadId.trim() && !SNOWFLAKE_RE.test(r.threadId.trim())) {
        setWhFeedback({
          tipo: 'erro',
          texto: `Linha #${i + 1} (${r.name}): ID do tópico inválido.`,
        });
        return;
      }
    }

    setSalvandoLoteWh(true);
    setWhFeedback(null);
    try {
      const payload = preenchidas.map((r) => ({
        name: r.name.trim(),
        webhookUrl: r.webhookUrl.trim(),
        avatarUrl: r.avatarUrl.trim(),
        channelId: r.channelId.trim() || null,
        threadId: r.threadId.trim() || null,
      }));
      const res = await fetch('/api/admin/bot/webhooks/batch', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhooks: payload }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível salvar os webhooks em lote.');
      }
      if (Array.isArray(data.webhooks)) onWebhooksChange?.(data.webhooks);
      setWhLoteLinhas(criarLinhasLoteIniciais());
      setWhLoteTexto('');
      setWhFeedback({
        tipo: 'ok',
        texto: `${data.savedCount || payload.length} webhook(s) cadastrado(s) e sincronizado(s) com sucesso!`,
      });
    } catch (err) {
      setWhFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao salvar webhooks em lote.' });
    } finally {
      setSalvandoLoteWh(false);
    }
  };

  const abrirCriacaoWebhookInline = () => {
    setInlineWhErro('');
    setInlineWhForm({
      id: null,
      name: '',
      avatarUrl: form.webhookAvatarUrl || '',
      channelId: form.channelId || '',
      threadId: form.threadId || '',
      webhookUrl: form.webhookUrl || '',
    });
    setInlineWhAberto((prev) => !prev);
  };

  const handleSalvarWebhookInline = async () => {
    if (!inlineWhForm.name.trim()) {
      setInlineWhErro('Informe um nome para o novo webhook.');
      return;
    }
    const tid = inlineWhForm.threadId.trim();
    if (tid && !SNOWFLAKE_RE.test(tid)) {
      setInlineWhErro('ID do tópico inválido (use o ID numérico do Discord).');
      return;
    }
    setSalvandoInlineWh(true);
    setInlineWhErro('');
    try {
      const res = await fetch('/api/admin/bot/webhooks', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhook: {
            name: inlineWhForm.name.trim(),
            avatarUrl: inlineWhForm.avatarUrl.trim(),
            channelId: inlineWhForm.channelId.trim() || null,
            threadId: tid || null,
            webhookUrl: inlineWhForm.webhookUrl.trim(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível criar o webhook.');
      }
      if (Array.isArray(data.webhooks)) onWebhooksChange?.(data.webhooks);
      const criado = data.webhook;
      if (criado) {
        setWebhookSelecionadoPresetId(criado.id || '');
        setForm((prev) => ({
          ...prev,
          sendMode: 'webhook',
          webhookName: criado.name || prev.webhookName,
          webhookAvatarUrl: criado.avatarUrl || '',
          webhookUrl: criado.webhookUrl || '',
          channelId: criado.channelId || prev.channelId,
          threadId: criado.threadId || prev.threadId || '',
        }));
      }
      setInlineWhAberto(false);
      setInlineWhForm(criarWebhookVazio());
      setFeedback({
        tipo: 'ok',
        texto: `Webhook "${criado?.name || 'novo'}" salvo e aplicado neste embed!`,
      });
    } catch (err) {
      setInlineWhErro(err?.message || 'Erro ao salvar novo webhook.');
    } finally {
      setSalvandoInlineWh(false);
    }
  };

  const handleExcluirWebhook = async (wid) => {
    setRemovendoWhId(wid);
    setWhFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/webhooks/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: wid }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível remover o webhook.');
      }
      if (Array.isArray(data.webhooks)) onWebhooksChange?.(data.webhooks);
      if (whForm.id === wid) setWhForm(criarWebhookVazio());
      if (webhookSelecionadoPresetId === wid) setWebhookSelecionadoPresetId('');
      if (webhookPreviewId === wid) setWebhookPreviewId('');
      setWhFeedback({ tipo: 'ok', texto: 'Webhook removido dos salvos.' });
      if (vista === 'editar-webhook') {
        setVista('lista');
      }
    } catch (err) {
      setWhFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao remover webhook.' });
    } finally {
      setRemovendoWhId('');
    }
  };

  const adicionarField = () => {
    setForm((prev) => {
      if (prev.embed.fields.length >= 25) return prev;
      return {
        ...prev,
        embed: {
          ...prev.embed,
          fields: [...prev.embed.fields, { name: '', value: '', inline: false }],
        },
      };
    });
  };

  const atualizarField = (idx, campo, valor) => {
    setForm((prev) => ({
      ...prev,
      embed: {
        ...prev.embed,
        fields: prev.embed.fields.map((f, i) => (i === idx ? { ...f, [campo]: valor } : f)),
      },
    }));
  };

  const moverField = (idx, direcao) => {
    setForm((prev) => {
      const next = [...prev.embed.fields];
      const destino = idx + direcao;
      if (destino < 0 || destino >= next.length) return prev;
      const [movido] = next.splice(idx, 1);
      next.splice(destino, 0, movido);
      return { ...prev, embed: { ...prev.embed, fields: next } };
    });
  };

  const removerField = (idx) => {
    setForm((prev) => ({
      ...prev,
      embed: {
        ...prev.embed,
        fields: prev.embed.fields.filter((_, i) => i !== idx),
      },
    }));
  };

  const abrirEdicaoEmbed = (record) => {
    setForm(clonarEmbedParaFormulario(record));
    setEmbedPreviewId(record.id || '');
    setWebhookSelecionadoPresetId('');
    setInlineWhAberto(false);
    setFeedback(null);
    setVista('editar-embed');
  };

  const iniciarNovoEmbed = () => {
    setForm(criarEmbedVazio(listaCanais?.[0]?.id || ''));
    setWebhookSelecionadoPresetId('');
    setInlineWhAberto(false);
    setFeedback(null);
    setVista('editar-embed');
  };

  const abrirEdicaoWebhook = (wh) => {
    setWhModoCadastro('individual');
    setWhForm({
      id: wh.id,
      name: wh.name || '',
      avatarUrl: wh.avatarUrl || '',
      channelId: wh.channelId || '',
      threadId: wh.threadId || '',
      webhookUrl: wh.webhookUrl || '',
    });
    setWebhookPreviewId(wh.id || '');
    setWhFeedback(null);
    setVista('editar-webhook');
  };

  const iniciarNovoWebhook = (modo = 'individual') => {
    setWhModoCadastro(modo);
    setWhForm(criarWebhookVazio());
    setWhFeedback(null);
    setVista('editar-webhook');
  };

  const voltarParaListagem = () => {
    setVista('lista');
    setInlineWhAberto(false);
    setFeedback(null);
    setWhFeedback(null);
  };

  const montarPayload = () => ({
    ...form,
    name: form.name.trim() || form.embed.title.trim() || 'Embed sem título',
    channelId: form.channelId.trim() || null,
    threadId: form.threadId.trim() || null,
    lastDelivery: entregaAtual,
  });

  const validarAntesDeEnviar = () => {
    const emb = form.embed;
    const temConteudoEmbed = Boolean(
      emb.title.trim() ||
        emb.description.trim() ||
        emb.authorName.trim() ||
        emb.thumbnailUrl.trim() ||
        emb.imageUrl.trim() ||
        emb.footerText.trim() ||
        emb.fields.some((f) => f.name.trim() || f.value.trim())
    );
    if (!temConteudoEmbed && !form.content.trim()) {
      setFeedback({
        tipo: 'erro',
        texto: 'Preencha pelo menos um campo do embed (título, descrição, imagem, etc.) ou o texto da mensagem.',
      });
      return false;
    }
    const totalChars = getEmbedTotalChars(emb);
    if (totalChars > DISCORD_EMBED_MAX_TOTAL_CHARS) {
      setFeedback({
        tipo: 'erro',
        texto: `A soma dos textos do embed está em ${totalChars} caracteres (limite do Discord: ${DISCORD_EMBED_MAX_TOTAL_CHARS}).`,
      });
      return false;
    }
    const tid = form.threadId.trim();
    if (tid && !SNOWFLAKE_RE.test(tid)) {
      setFeedback({
        tipo: 'erro',
        texto: 'ID do tópico (thread_id) inválido. Informe apenas números (15 a 22 dígitos).',
      });
      return false;
    }
    if (form.sendMode === 'bot' && !form.channelId.trim() && !tid) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione um canal ou informe um tópico (thread_id) do Discord para enviar pelo bot.',
      });
      return false;
    }
    if (form.sendMode === 'webhook' && !form.channelId.trim() && !tid && !form.webhookUrl.trim()) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione um canal/tópico do Discord ou informe uma URL de Webhook válida.',
      });
      return false;
    }
    return true;
  };

  const handleSalvarEmbed = async (origem = 'rascunho') => {
    const totalChars = getEmbedTotalChars(form.embed);
    if (totalChars > DISCORD_EMBED_MAX_TOTAL_CHARS) {
      setFeedback({
        tipo: 'erro',
        texto: `A soma dos textos do embed está em ${totalChars} caracteres (limite do Discord: ${DISCORD_EMBED_MAX_TOTAL_CHARS}).`,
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
    setSalvando(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/embeds', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ embed: montarPayload() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível salvar o embed.');
      }
      if (Array.isArray(data.embeds)) onEmbedsChange?.(data.embeds);
      if (data.embed) {
        setForm(clonarEmbedParaFormulario(data.embed));
        if (data.embed.id) setEmbedPreviewId(data.embed.id);
      }
      setFeedback({
        tipo: 'ok',
        texto:
          origem === 'salvar'
            ? `Alterações de "${data.embed?.name || 'embed'}" salvas no painel!`
            : `Rascunho "${data.embed?.name || 'salvo'}" salvo na área do administrador.`,
      });
    } catch (err) {
      setFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao salvar embed.' });
    } finally {
      setSalvando(false);
    }
  };

  const executarPublicacao = async (replacePrevious) => {
    setModalSubstituirAberto(false);
    setPublicando(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/embeds/publish', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          embed: montarPayload(),
          replacePrevious,
        }),
      });
      const data = await res.json();
      if (Array.isArray(data?.embeds)) onEmbedsChange?.(data.embeds);
      if (data?.embed) {
        setForm(clonarEmbedParaFormulario(data.embed));
        if (data.embed.id) setEmbedPreviewId(data.embed.id);
      }
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível enviar o embed no Discord.');
      }
      setFeedback({
        tipo: 'ok',
        texto: data.deletedOld
          ? 'Mensagem antiga apagada e novo embed editado enviado com sucesso no Discord!'
          : 'Embed enviado com sucesso no Discord e salvo no painel!',
      });
    } catch (err) {
      setFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao enviar embed no Discord.' });
    } finally {
      setPublicando(false);
    }
  };

  const handleCliqueEnviar = () => {
    if (!validarAntesDeEnviar()) return;
    if (jaPublicado) {
      setModalSubstituirAberto(true);
      return;
    }
    executarPublicacao(false);
  };

  const handleConfirmarExclusao = async () => {
    if (!form.id) return;
    setModalExcluirAberto(false);
    setExcluindo(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/embeds/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: form.id,
          deleteDiscordMessage: jaPublicado && apagarMensagemAoExcluir,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível remover o embed.');
      }
      if (Array.isArray(data.embeds)) onEmbedsChange?.(data.embeds);
      setForm(criarEmbedVazio(listaCanais?.[0]?.id || ''));
      setEmbedPreviewId('');
      setVista('lista');
      setFeedback({
        tipo: 'ok',
        texto: data.deletedDiscordMessage
          ? 'Embed removido do painel e mensagem apagada no Discord.'
          : 'Embed removido dos salvos.',
      });
    } catch (err) {
      setFeedback({ tipo: 'erro', texto: err?.message || 'Erro ao excluir embed.' });
    } finally {
      setExcluindo(false);
    }
  };

  const canalAtivoEntrega = entregaAtual?.channelId
    ? listaCanais.find((c) => c.id === entregaAtual.channelId)
    : null;
  const threadAtivaEntrega = entregaAtual?.threadId
    ? listaThreads.find((t) => t.id === entregaAtual.threadId)
    : null;
  const threadSelecionadaForm = form.threadId.trim()
    ? listaThreads.find((t) => t.id === form.threadId.trim()) || null
    : null;

  const topicosFiltradosPorCanal = form.channelId.trim()
    ? listaThreads.filter((t) => t.parentId === form.channelId.trim())
    : listaThreads;
  const topicosParaExibir =
    topicosFiltradosPorCanal.length > 0 ? topicosFiltradosPorCanal : listaThreads;

  const linhasLotePreenchidasCount = whLoteLinhas.filter(
    (r) => r.name.trim() || r.webhookUrl.trim()
  ).length;

  const emb = form.embed;

  return (
    <>
      <section className="admin-painel-secao" aria-label="Gerador de Embeds e Webhooks para o Discord">
        {vista === 'lista' && (
          <>
            <div className="admin-secao-topo">
              <div>
                <h2>Embeds e Webhooks</h2>
                <p>
                  Pré-visualize seus embeds e webhooks salvos em modo somente leitura ou clique em{' '}
                  <strong>Editar</strong> para abrir a página dedicada de configuração.
                </p>
              </div>

              <div className="admin-form-acoes">
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={() => iniciarNovoWebhook('lote')}
                >
                  Webhooks em lote
                </button>
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={() => iniciarNovoWebhook('individual')}
                >
                  + Novo Webhook
                </button>
                <button
                  type="button"
                  className="btn-admin-salvar"
                  onClick={iniciarNovoEmbed}
                >
                  + Novo Embed
                </button>
              </div>
            </div>

            {feedback && (
              <div
                className={feedback.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
                role="status"
              >
                <span>{feedback.texto}</span>
              </div>
            )}

            {whFeedback && (
              <div
                className={whFeedback.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
                role="status"
              >
                <span>{whFeedback.texto}</span>
              </div>
            )}

            {/* Pré-visualização somente leitura de Embeds salvos */}
            <div className="embed-salvos-bloco">
              <div className="embed-salvos-topo">
                <h3>Embeds salvos ({listaEmbeds.length})</h3>
                {!botConnected && (
                  <span className="pill-meta">
                    Bot offline: rascunhos salvos e webhooks com URL direta funcionam normalmente
                  </span>
                )}
              </div>

              {listaEmbeds.length === 0 ? (
                <div className="admin-punicoes-vazio">
                  Nenhum embed salvo ainda. Clique em <strong>+ Novo Embed</strong> para criar o primeiro.
                </div>
              ) : (
                <div className="embed-readonly-grid">
                  <div className="embed-readonly-lista" aria-label="Lista de embeds salvos">
                    {listaEmbeds.map((item) => {
                      const selecionado = embedVisualizado?.id === item.id;
                      const publicado = Boolean(item.lastDelivery?.messageId);
                      const canalPub = item.lastDelivery?.channelId
                        ? listaCanais.find((c) => c.id === item.lastDelivery.channelId)
                        : null;
                      const thId = item.lastDelivery?.threadId || item.threadId || '';
                      const thPub = thId ? listaThreads.find((t) => t.id === thId) : null;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`embed-salvo-chip ${selecionado ? 'selecionado' : ''}`}
                          onClick={() => setEmbedPreviewId(item.id)}
                        >
                          <span
                            className="embed-salvo-cor"
                            style={{ background: item.embed?.color || '#9333ea' }}
                            aria-hidden="true"
                          />
                          <div className="embed-salvo-texto">
                            <strong>{item.name}</strong>
                            <span>
                              {item.sendMode === 'webhook' ? 'Webhook' : 'Bot'} •{' '}
                              {publicado
                                ? canalPub
                                  ? `Publicado em #${canalPub.name}${thId ? ` › ${thPub ? thPub.name : `tópico ${thId}`}` : ''}`
                                  : thId
                                    ? `Publicado em tópico ${thPub ? thPub.name : thId}`
                                    : 'Publicado'
                                : 'Rascunho'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {embedVisualizado && (() => {
                    const chPrev = (embedVisualizado.lastDelivery?.channelId || embedVisualizado.channelId)
                      ? listaCanais.find(
                          (c) => c.id === (embedVisualizado.lastDelivery?.channelId || embedVisualizado.channelId)
                        )
                      : null;
                    const thPrevId = embedVisualizado.lastDelivery?.threadId || embedVisualizado.threadId || '';
                    const thPrev = thPrevId ? listaThreads.find((t) => t.id === thPrevId) : null;
                    const publicadoPrev = Boolean(embedVisualizado.lastDelivery?.messageId);

                    return (
                      <div className="embed-readonly-preview-col">
                        <div className="embed-readonly-preview-barra">
                          <div className="embed-readonly-preview-info">
                            <strong>{embedVisualizado.name}</strong>
                            <span>
                              {embedVisualizado.sendMode === 'webhook'
                                ? `Webhook (${embedVisualizado.webhookName || 'Midiri SMP'})`
                                : 'MidiriBOT'}
                              {chPrev ? ` • #${chPrev.name}` : ''}
                              {thPrevId ? ` › ${thPrev ? thPrev.name : `Tópico ${thPrevId}`}` : ''}
                              {' • '}
                              {publicadoPrev ? 'Publicado no Discord' : 'Rascunho'}
                            </span>
                          </div>

                          <button
                            type="button"
                            className="btn-admin-salvar"
                            onClick={() => abrirEdicaoEmbed(embedVisualizado)}
                          >
                            Editar
                          </button>
                        </div>

                        <DiscordMessagePreview
                          titleHeader="Pré-visualização (somente leitura)"
                          headerMeta={embedVisualizado.sendMode === 'webhook' ? 'Webhook' : 'MidiriBOT'}
                          sendMode={embedVisualizado.sendMode}
                          webhookName={embedVisualizado.webhookName}
                          webhookAvatarUrl={embedVisualizado.webhookAvatarUrl}
                          content={embedVisualizado.content}
                          embed={embedVisualizado.embed}
                          channels={listaCanais}
                          timestampLabel={
                            embedVisualizado.lastDelivery?.sentAt
                              ? formatarDataCurta(embedVisualizado.lastDelivery.sentAt)
                              : 'Rascunho'
                          }
                          emptyHint="Este rascunho ainda está vazio. Clique em Editar para preenchê-lo."
                          requireEmbedOrContent="either"
                        />
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Pré-visualização somente leitura de Webhooks salvos */}
            <div className="embed-salvos-bloco">
              <div className="embed-salvos-topo">
                <h3>Webhooks salvos ({listaWebhooks.length})</h3>
                <span className="pill-meta">Perfis reutilizáveis nos embeds e agendamentos</span>
              </div>

              {listaWebhooks.length === 0 ? (
                <div className="admin-punicoes-vazio">
                  Nenhum webhook salvo ainda. Clique em <strong>+ Novo Webhook</strong> ou{' '}
                  <strong>Webhooks em lote</strong> para cadastrar.
                </div>
              ) : (
                <div className="embed-readonly-grid">
                  <div className="embed-readonly-lista" aria-label="Lista de webhooks salvos">
                    {listaWebhooks.map((wh) => {
                      const selecionado = webhookVisualizado?.id === wh.id;
                      const ch = wh.channelId ? listaCanais.find((c) => c.id === wh.channelId) : null;
                      const th = wh.threadId ? listaThreads.find((t) => t.id === wh.threadId) : null;
                      return (
                        <div
                          key={wh.id}
                          className={`webhook-preset-card clicavel ${selecionado ? 'selecionado' : ''}`}
                          role="button"
                          tabIndex={0}
                          onClick={() => setWebhookPreviewId(wh.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setWebhookPreviewId(wh.id);
                            }
                          }}
                        >
                          <div className="webhook-preset-info">
                            {(() => {
                              const safeWhAvatar = sanitizeHttpUrl(wh.avatarUrl);
                              return safeWhAvatar ? (
                                <img src={safeWhAvatar} alt="" className="webhook-preset-avatar" />
                              ) : (
                                <div className="webhook-preset-avatar fallback" aria-hidden="true">
                                  {(wh.name || 'W')[0].toUpperCase()}
                                </div>
                              );
                            })()}
                            <div className="webhook-preset-texto">
                              <strong>{wh.name}</strong>
                              <span>
                                {ch ? `#${ch.name}` : wh.channelId ? `ID ${wh.channelId}` : 'Sem canal fixo'}
                                {wh.threadId ? ` • Tópico ${th ? th.name : wh.threadId}` : ''}
                                {wh.webhookUrl ? ' • URL customizada' : ' • Automático no canal'}
                              </span>
                            </div>
                          </div>
                          <div className="webhook-preset-acoes">
                            <button
                              type="button"
                              className="btn-admin-secundario"
                              onClick={(e) => {
                                e.stopPropagation();
                                abrirEdicaoWebhook(wh);
                              }}
                            >
                              Editar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {webhookVisualizado && (() => {
                    const chWh = webhookVisualizado.channelId
                      ? listaCanais.find((c) => c.id === webhookVisualizado.channelId) || null
                      : null;
                    const thWh = webhookVisualizado.threadId
                      ? listaThreads.find((t) => t.id === webhookVisualizado.threadId) || null
                      : null;
                    const destinoWhTexto = chWh
                      ? `#${chWh.name}${webhookVisualizado.threadId ? ` → ${thWh ? thWh.name : `tópico ${webhookVisualizado.threadId}`}` : ''}`
                      : webhookVisualizado.threadId
                        ? `Tópico ${thWh ? thWh.name : webhookVisualizado.threadId}`
                        : webhookVisualizado.webhookUrl
                          ? 'URL customizada'
                          : 'Canal definido no embed';

                    return (
                      <div className="embed-readonly-preview-col">
                        <div className="embed-readonly-preview-barra">
                          <div className="embed-readonly-preview-info">
                            <strong>{webhookVisualizado.name}</strong>
                            <span>{destinoWhTexto}</span>
                          </div>
                          <button
                            type="button"
                            className="btn-admin-salvar"
                            onClick={() => abrirEdicaoWebhook(webhookVisualizado)}
                          >
                            Editar
                          </button>
                        </div>

                        <div
                          className="webhook-preview-box"
                          aria-label="Pré-visualização somente leitura do webhook"
                        >
                          <div className="embed-preview-cabecalho">
                            <h4>Pré-visualização do Webhook</h4>
                            <span className="pill-meta">{destinoWhTexto}</span>
                          </div>

                          <div className="discord-preview-canvas">
                            <div className="discord-preview-msg-topo">
                              {(() => {
                                const safeWhVisAvatar = sanitizeHttpUrl(webhookVisualizado.avatarUrl);
                                return safeWhVisAvatar && whAvatarErroUrl !== safeWhVisAvatar ? (
                                  <img
                                    src={safeWhVisAvatar}
                                    alt={webhookVisualizado.name}
                                    className="discord-preview-avatar"
                                    onError={() => setWhAvatarErroUrl(safeWhVisAvatar)}
                                  />
                                ) : (
                                  <img
                                    src="/midiri-logo.png"
                                    alt=""
                                    className="discord-preview-avatar"
                                  />
                                );
                              })()}
                              <div className="discord-preview-autor-linha">
                                <strong>{webhookVisualizado.name}</strong>
                                <span className="discord-app-tag">APP</span>
                                <span className="discord-preview-hora">Hoje às agora</span>
                              </div>
                            </div>

                            <div className="discord-preview-content">
                              Perfil pronto para uso nos embeds e mensagens programadas com o nome{' '}
                              <strong>{webhookVisualizado.name}</strong>.
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </>
        )}

        {/* Página dedicada para edição/cadastro de Webhooks */}
        {vista === 'editar-webhook' && (
          <div className="webhook-manager-card">
            <div className="embed-foco-barra">
              <div className="embed-foco-esquerda">
                <button
                  type="button"
                  className="btn-admin-secundario embed-btn-voltar"
                  onClick={voltarParaListagem}
                  disabled={salvandoWh || salvandoLoteWh}
                >
                  ← Voltar
                </button>
                <div className="embed-foco-titulo">
                  <strong>
                    {whModoCadastro === 'lote'
                      ? 'Cadastrar Webhooks em Lote'
                      : whForm.id
                        ? `Editando Webhook: ${whForm.name || 'Webhook'}`
                        : 'Novo Webhook'}
                  </strong>
                </div>
              </div>

              <div className="admin-form-acoes">
                <div className="embed-modo-switch" role="tablist" aria-label="Modo de cadastro de webhooks">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={whModoCadastro === 'individual'}
                    className={`admin-tab-btn ${whModoCadastro === 'individual' ? 'ativa' : ''}`}
                    onClick={() => {
                      setWhModoCadastro('individual');
                      setWhFeedback(null);
                    }}
                  >
                    Individual
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={whModoCadastro === 'lote'}
                    className={`admin-tab-btn ${whModoCadastro === 'lote' ? 'ativa' : ''}`}
                    onClick={() => {
                      setWhModoCadastro('lote');
                      setWhFeedback(null);
                    }}
                  >
                    Cadastrar em lote
                  </button>
                </div>

                {whModoCadastro === 'individual' && whForm.id && (
                  <>
                    <button
                      type="button"
                      className="btn-admin-secundario"
                      onClick={() => setWhForm(criarWebhookVazio())}
                    >
                      + Novo Webhook
                    </button>
                    <button
                      type="button"
                      className="btn-admin-sair"
                      disabled={removendoWhId === whForm.id}
                      onClick={() => handleExcluirWebhook(whForm.id)}
                    >
                      {removendoWhId === whForm.id ? 'Excluindo...' : 'Excluir webhook'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {whFeedback && (
              <div
                className={whFeedback.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
                role="status"
              >
                <span>{whFeedback.texto}</span>
              </div>
            )}

            {whModoCadastro === 'individual' ? (
              <div className="webhook-create-layout">
                <form className="webhook-create-form" onSubmit={handleSalvarWebhook}>
                  <div className="embed-campos-2col">
                    <div className="admin-campo">
                      <span className="admin-campo-label">Nome do Webhook</span>
                      <input
                        type="text"
                        className="admin-input"
                        placeholder="Ex.: Midiri Avisos, Narrador..."
                        maxLength={80}
                        value={whForm.name}
                        onChange={(e) => setWhForm((prev) => ({ ...prev, name: e.target.value }))}
                      />
                    </div>
                    <div className="admin-campo">
                      <span className="admin-campo-label">URL do Avatar (opcional)</span>
                      <input
                        type="url"
                        className="admin-input"
                        placeholder="https://.../avatar.png"
                        value={whForm.avatarUrl}
                        onChange={(e) => setWhForm((prev) => ({ ...prev, avatarUrl: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="embed-campos-2col">
                    <div className="admin-campo">
                      <span className="admin-campo-label">Canal padrão (opcional)</span>
                      <ChannelSearchSelect
                        channels={listaCanais}
                        value={whForm.channelId}
                        onChange={(cid) => setWhForm((prev) => ({ ...prev, channelId: cid }))}
                        ariaLabel="Canal padrão do webhook"
                        emptyLabel="Nenhum canal fixo"
                      />
                    </div>
                    <div className="admin-campo">
                      <span className="admin-campo-label">URL de Webhook do Discord (opcional)</span>
                      <input
                        type="url"
                        className="admin-input"
                        placeholder="https://discord.com/api/webhooks/..."
                        value={whForm.webhookUrl}
                        onChange={(e) => {
                          const val = e.target.value;
                          const tidUrl = extrairThreadIdDeWebhookUrl(val);
                          setWhForm((prev) => ({
                            ...prev,
                            webhookUrl: val,
                            threadId: prev.threadId.trim() ? prev.threadId : tidUrl || '',
                          }));
                        }}
                      />
                    </div>
                  </div>

                  <div className="admin-campo">
                    <span className="admin-campo-label">ID do tópico padrão / thread_id (opcional)</span>
                    <input
                      type="text"
                      className="admin-input"
                      placeholder="Ex.: 123456789012345678 (para enviar em tópico ou post de fórum)"
                      value={whForm.threadId}
                      onChange={(e) => setWhForm((prev) => ({ ...prev, threadId: e.target.value }))}
                    />
                  </div>

                  <div className="admin-form-acoes">
                    <button type="submit" className="btn-admin-salvar" disabled={salvandoWh}>
                      {salvandoWh
                        ? 'Salvando...'
                        : whForm.id
                          ? 'Atualizar webhook salvo'
                          : 'Criar e salvar webhook'}
                    </button>
                  </div>
                </form>

                {/* Pré-visualização ao vivo do Webhook no Discord */}
                {(() => {
                  const canalPreviewWh = whForm.channelId
                    ? listaCanais.find((c) => c.id === whForm.channelId) || null
                    : null;
                  const avatarUrlLimpa = sanitizeHttpUrl(whForm.avatarUrl);
                  const mostrarAvatarCustom =
                    Boolean(avatarUrlLimpa) && whAvatarErroUrl !== avatarUrlLimpa;
                  const nomePreview = whForm.name.trim() || 'Nome do Webhook';
                  const destinoTexto = canalPreviewWh
                    ? `#${canalPreviewWh.name}${whForm.threadId.trim() ? ` → tópico ${whForm.threadId.trim()}` : ''}`
                    : whForm.threadId.trim()
                      ? `Tópico ID ${whForm.threadId.trim()}`
                      : whForm.channelId
                        ? `Canal ID ${whForm.channelId}`
                        : whForm.webhookUrl.trim()
                          ? 'URL de Webhook customizada'
                          : 'Canal definido no embed';

                  return (
                    <div
                      className="webhook-preview-box"
                      aria-label="Pré-visualização do webhook no Discord"
                    >
                      <div className="embed-preview-cabecalho">
                        <h4>Pré-visualização do Webhook</h4>
                        <span className="pill-meta">{destinoTexto}</span>
                      </div>

                      <div className="discord-preview-canvas">
                        <div className="discord-preview-msg-topo">
                          {mostrarAvatarCustom ? (
                            <img
                              src={avatarUrlLimpa}
                              alt={nomePreview}
                              className="discord-preview-avatar"
                              onError={() => setWhAvatarErroUrl(avatarUrlLimpa)}
                            />
                          ) : (
                            <img
                              src="/midiri-logo.png"
                              alt=""
                              className="discord-preview-avatar"
                            />
                          )}
                          <div className="discord-preview-autor-linha">
                            <strong>{nomePreview}</strong>
                            <span className="discord-app-tag">APP</span>
                            <span className="discord-preview-hora">Hoje às agora</span>
                          </div>
                        </div>

                        <div className="discord-preview-content">
                          É assim que <strong>{nomePreview}</strong> vai aparecer ao enviar mensagens ou
                          embeds no Discord!
                        </div>

                        <div className="discord-embed-card" style={{ borderLeftColor: '#9333ea' }}>
                          <div className="discord-embed-title">Exemplo de comunicado</div>
                          <div className="discord-embed-desc">
                            Você poderá carregar este perfil com 1 clique no Gerador de Embeds e ainda
                            personalizar detalhes pontuais sem alterar o webhook salvo.
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="webhook-lote-box">
                <div className="webhook-lote-colar">
                  <div className="embed-grupo-header">
                    <span className="admin-campo-label">
                      Colar lista rápida (opcional — 1 webhook por linha)
                    </span>
                    <div className="admin-form-acoes">
                      <button
                        type="button"
                        className="btn-admin-secundario"
                        onClick={carregarListaParaLinhas}
                        disabled={salvandoLoteWh || !whLoteTexto.trim()}
                      >
                        Carregar lista nas linhas
                      </button>
                      <button
                        type="button"
                        className="btn-admin-salvar"
                        onClick={() => {
                          const parsed = parseLinhasWebhooksEmLote(whLoteTexto, gerarChaveLinhaLote);
                          enviarWebhooksEmLote(parsed);
                        }}
                        disabled={salvandoLoteWh || !whLoteTexto.trim()}
                      >
                        {salvandoLoteWh ? 'Salvando...' : 'Importar lista e salvar tudo'}
                      </button>
                    </div>
                  </div>
                  <span className="admin-campo-desc">
                    Formato por linha: <code>Nome | URL do Webhook</code> ou{' '}
                    <code>Nome | URL | Avatar URL (opcional) | ID do tópico (opcional)</code>
                  </span>
                  <textarea
                    className="admin-input admin-textarea"
                    rows={4}
                    placeholder={
                      'Midiri Avisos | https://discord.com/api/webhooks/123.../abc...\nNarrador | https://discord.com/api/webhooks/456.../def... | https://.../avatar.png | 987654321098765432'
                    }
                    value={whLoteTexto}
                    onChange={(e) => setWhLoteTexto(e.target.value)}
                  />
                </div>

                <div className="webhook-lote-linhas-bloco">
                  <div className="embed-grupo-header">
                    <span className="admin-campo-label">
                      Cadastro em sequência ({whLoteLinhas.length} linha(s))
                    </span>
                    <div className="admin-form-acoes">
                      <button
                        type="button"
                        className="btn-admin-secundario"
                        onClick={() => adicionarLinhasLote(1)}
                        disabled={salvandoLoteWh || whLoteLinhas.length >= 50}
                      >
                        + Adicionar linha
                      </button>
                      <button
                        type="button"
                        className="btn-admin-secundario"
                        onClick={() => adicionarLinhasLote(5)}
                        disabled={salvandoLoteWh || whLoteLinhas.length >= 50}
                      >
                        +5 linhas
                      </button>
                      <button
                        type="button"
                        className="btn-admin-secundario"
                        onClick={() => setWhLoteLinhas(criarLinhasLoteIniciais())}
                        disabled={salvandoLoteWh}
                      >
                        Limpar linhas
                      </button>
                    </div>
                  </div>

                  <div className="webhook-lote-linhas">
                    {whLoteLinhas.map((row, idx) => (
                      <div key={row.key} className="webhook-lote-linha">
                        <input
                          type="text"
                          className="admin-input"
                          placeholder={`Nome #${idx + 1} *`}
                          maxLength={80}
                          value={row.name}
                          onChange={(e) => atualizarLinhaLote(row.key, 'name', e.target.value)}
                        />
                        <input
                          type="url"
                          className="admin-input"
                          placeholder="https://discord.com/api/webhooks/... (opcional)"
                          value={row.webhookUrl}
                          onChange={(e) => atualizarLinhaLote(row.key, 'webhookUrl', e.target.value)}
                        />
                        <input
                          type="url"
                          className="admin-input"
                          placeholder="Avatar URL (opcional)"
                          value={row.avatarUrl}
                          onChange={(e) => atualizarLinhaLote(row.key, 'avatarUrl', e.target.value)}
                        />
                        <input
                          type="text"
                          className="admin-input"
                          placeholder="ID tópico (opcional)"
                          value={row.threadId}
                          onChange={(e) => atualizarLinhaLote(row.key, 'threadId', e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn-field-mini danger"
                          title="Remover esta linha"
                          onClick={() => removerLinhaLote(row.key)}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="admin-form-acoes webhook-lote-rodape">
                    <button
                      type="button"
                      className="btn-admin-salvar"
                      onClick={() => enviarWebhooksEmLote(whLoteLinhas)}
                      disabled={salvandoLoteWh || linhasLotePreenchidasCount === 0}
                    >
                      {salvandoLoteWh
                        ? 'Salvando webhooks...'
                        : `Salvar todos os webhooks (${linhasLotePreenchidasCount})`}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Página dedicada para edição/criação de Embed */}
        {vista === 'editar-embed' && (
          <>
            <div className="embed-foco-barra">
              <div className="embed-foco-esquerda">
                <button
                  type="button"
                  className="btn-admin-secundario embed-btn-voltar"
                  onClick={voltarParaListagem}
                  disabled={salvando || publicando || excluindo}
                >
                  ← Voltar
                </button>
                <div className="embed-foco-titulo">
                  <strong>{form.name.trim() || (form.id ? 'Editando embed' : 'Novo embed')}</strong>
                  <span className={`pill-meta ${jaPublicado ? 'publicado' : ''}`}>
                    {jaPublicado ? 'Publicado no Discord' : 'Rascunho'}
                  </span>
                </div>
              </div>

              <div className="admin-form-acoes">
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={() => handleSalvarEmbed('rascunho')}
                  disabled={salvando || publicando}
                >
                  {salvando ? 'Salvando...' : 'Salvar rascunho'}
                </button>
                <button
                  type="button"
                  className="btn-admin-salvar"
                  onClick={() => handleSalvarEmbed('salvar')}
                  disabled={salvando || publicando}
                >
                  {salvando ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </div>

            {feedback && (
              <div
                className={feedback.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
                role="status"
              >
                <span>{feedback.texto}</span>
              </div>
            )}

            {/* Editor + Pré-visualização estilo Discord */}
            <div className={`embed-studio-grid ${mostrarBotaoFlutuante ? 'com-flutuante' : ''}`}>
          <div className="embed-editor-coluna">
            {/* Bloco 1: Identificação e Destino */}
            <div className="embed-editor-grupo">
              <div className="embed-grupo-header">
                <h4>Destino e Modo de Envio</h4>
                {jaPublicado && (
                  <span className="pill-admin-verificado">
                    Publicado
                    {canalAtivoEntrega ? ` em #${canalAtivoEntrega.name}` : ''}
                    {entregaAtual?.threadId
                      ? ` › ${threadAtivaEntrega ? threadAtivaEntrega.name : `Tópico ${entregaAtual.threadId}`}`
                      : ''}
                    {entregaAtual?.sentAt ? ` • ${formatarDataCurta(entregaAtual.sentAt)}` : ''}
                  </span>
                )}
              </div>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Nome salvo no painel</span>
                  <input
                    type="text"
                    className="admin-input"
                    placeholder="Ex.: Regras do Servidor, Avisos..."
                    maxLength={80}
                    value={form.name}
                    onChange={(e) => atualizarRaiz('name', e.target.value)}
                  />
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Enviar usando</span>
                  <div className="embed-modo-switch">
                    <button
                      type="button"
                      className={`admin-tab-btn ${form.sendMode === 'bot' ? 'ativa' : ''}`}
                      onClick={() => atualizarRaiz('sendMode', 'bot')}
                    >
                      MidiriBOT
                    </button>
                    <button
                      type="button"
                      className={`admin-tab-btn ${form.sendMode === 'webhook' ? 'ativa' : ''}`}
                      onClick={() => atualizarRaiz('sendMode', 'webhook')}
                    >
                      Webhook
                    </button>
                  </div>
                </div>
              </div>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Canal de destino (pesquise pelo nome)</span>
                  <ChannelSearchSelect
                    channels={listaCanais}
                    value={form.channelId}
                    onChange={(cid) => atualizarRaiz('channelId', cid)}
                    ariaLabel="Canal de destino do embed"
                    emptyLabel="Selecione um canal (ou use só o ID do tópico)..."
                  />
                </div>

                <div className="admin-campo">
                  <span className="admin-campo-label">Tópico / Thread (opcional — fórum ou subchat)</span>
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
                      placeholder="Cole ou digite o thread_id (ex.: 123456789012345678)"
                      value={form.threadId}
                      onChange={(e) => atualizarRaiz('threadId', e.target.value)}
                    />
                  </div>
                  <span className="admin-campo-desc">
                    Para enviar ou substituir dentro de um tópico/post de fórum, informe o{' '}
                    <code>thread_id</code>. O envio adiciona <code>?thread_id=...</code> na API do Discord.
                  </span>
                </div>
              </div>

              {form.sendMode === 'webhook' && (
                <div className="embed-webhook-box">
                  <div className="admin-campo">
                    <div className="embed-grupo-header">
                      <span className="admin-campo-label">Puxar de um Webhook salvo (opcional)</span>
                      <div className="admin-form-acoes">
                        <button
                          type="button"
                          className="btn-admin-link"
                          onClick={abrirCriacaoWebhookInline}
                        >
                          {inlineWhAberto ? 'Fechar criação rápida' : '+ Criar e salvar novo webhook'}
                        </button>
                      </div>
                    </div>

                    {listaWebhooks.length > 0 ? (
                      <select
                        className="admin-input"
                        aria-label="Selecionar webhook salvo"
                        value={webhookSelecionadoPresetId}
                        onChange={(e) => aplicarWebhookSalvoNoEmbed(e.target.value)}
                      >
                        <option value="">Escolher webhook salvo para preencher abaixo...</option>
                        {listaWebhooks.map((wh) => (
                          <option key={wh.id} value={wh.id}>
                            {wh.name}
                            {wh.webhookUrl ? ' (URL customizada)' : ''}
                            {wh.threadId ? ` • tópico ${wh.threadId}` : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="admin-campo-desc">
                        Nenhum webhook salvo ainda. Use <strong>+ Criar e salvar novo webhook</strong>{' '}
                        aqui mesmo ou preencha os campos abaixo.
                      </span>
                    )}
                    <span className="admin-campo-desc">
                      Alterar qualquer campo abaixo personaliza apenas este embed — o webhook salvo
                      continua intacto.
                    </span>
                  </div>

                  {inlineWhAberto && (
                    <div className="embed-inline-wh-form">
                      <div className="embed-grupo-header">
                        <strong>Novo Webhook Salvo (direto do editor)</strong>
                      </div>
                      {inlineWhErro && (
                        <div className="admin-alerta-erro" role="alert">
                          <span>{inlineWhErro}</span>
                        </div>
                      )}
                      <div className="embed-campos-2col">
                        <div className="admin-campo">
                          <span className="admin-campo-label">Nome do Webhook *</span>
                          <input
                            type="text"
                            className="admin-input"
                            placeholder="Ex.: Midiri Avisos, NPC..."
                            maxLength={80}
                            value={inlineWhForm.name}
                            onChange={(e) =>
                              setInlineWhForm((prev) => ({ ...prev, name: e.target.value }))
                            }
                          />
                        </div>
                        <div className="admin-campo">
                          <span className="admin-campo-label">URL do Avatar (opcional)</span>
                          <input
                            type="url"
                            className="admin-input"
                            placeholder="https://.../avatar.png"
                            value={inlineWhForm.avatarUrl}
                            onChange={(e) =>
                              setInlineWhForm((prev) => ({ ...prev, avatarUrl: e.target.value }))
                            }
                          />
                        </div>
                      </div>
                      <div className="embed-campos-2col">
                        <div className="admin-campo">
                          <span className="admin-campo-label">URL de Webhook (opcional)</span>
                          <input
                            type="url"
                            className="admin-input"
                            placeholder="https://discord.com/api/webhooks/..."
                            value={inlineWhForm.webhookUrl}
                            onChange={(e) => {
                              const val = e.target.value;
                              const tidUrl = extrairThreadIdDeWebhookUrl(val);
                              setInlineWhForm((prev) => ({
                                ...prev,
                                webhookUrl: val,
                                threadId: prev.threadId.trim() ? prev.threadId : tidUrl || '',
                              }));
                            }}
                          />
                        </div>
                        <div className="admin-campo">
                          <span className="admin-campo-label">ID do tópico (opcional)</span>
                          <input
                            type="text"
                            className="admin-input"
                            placeholder="thread_id (opcional)"
                            value={inlineWhForm.threadId}
                            onChange={(e) =>
                              setInlineWhForm((prev) => ({ ...prev, threadId: e.target.value }))
                            }
                          />
                        </div>
                      </div>
                      <div className="admin-form-acoes">
                        <button
                          type="button"
                          className="btn-admin-secundario"
                          onClick={() => {
                            setInlineWhAberto(false);
                            setInlineWhErro('');
                          }}
                          disabled={salvandoInlineWh}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="btn-admin-salvar"
                          onClick={handleSalvarWebhookInline}
                          disabled={salvandoInlineWh}
                        >
                          {salvandoInlineWh ? 'Salvando...' : 'Salvar webhook e aplicar'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="embed-campos-2col">
                    <div className="admin-campo">
                      <span className="admin-campo-label">Nome do Webhook</span>
                      <input
                        type="text"
                        className="admin-input"
                        placeholder="Ex.: Midiri Avisos"
                        maxLength={80}
                        value={form.webhookName}
                        onChange={(e) => atualizarRaiz('webhookName', e.target.value)}
                      />
                    </div>
                    <div className="admin-campo">
                      <span className="admin-campo-label">Avatar do Webhook (URL opcional)</span>
                      <input
                        type="url"
                        className="admin-input"
                        placeholder="https://.../avatar.png"
                        value={form.webhookAvatarUrl}
                        onChange={(e) => atualizarRaiz('webhookAvatarUrl', e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="admin-campo">
                    <span className="admin-campo-label">URL de Webhook personalizada (opcional)</span>
                    <span className="admin-campo-desc">
                      Se deixar vazio, o bot cria/reutiliza automaticamente um webhook no canal (ou
                      canal-pai do tópico) escolhido acima.
                    </span>
                    <input
                      type="url"
                      className="admin-input"
                      placeholder="https://discord.com/api/webhooks/..."
                      value={form.webhookUrl}
                      onChange={(e) => atualizarRaiz('webhookUrl', e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="admin-campo">
                <span className="admin-campo-label">Texto fora do embed (opcional)</span>
                <textarea
                  className="admin-input embed-textarea-pequeno"
                  rows={2}
                  maxLength={2000}
                  placeholder="Ex.: @everyone ou texto curto acima do card..."
                  value={form.content}
                  onChange={(e) => atualizarRaiz('content', e.target.value)}
                />
                <DiscordFormattingHints showEveryoneHint compact />
              </div>
            </div>

            {/* Bloco 2: Aparência, Autor, Título e Descrição */}
            <div className="embed-editor-grupo">
              <div className="embed-grupo-header">
                <h4>Conteúdo do Embed</h4>
                {(() => {
                  const totalCharsEmbed = getEmbedTotalChars(emb);
                  const excedeuLimite = totalCharsEmbed > DISCORD_EMBED_MAX_TOTAL_CHARS;
                  return (
                    <span
                      className={`pill-meta${excedeuLimite ? ' pill-alerta-erro' : ''}`}
                      style={excedeuLimite ? { color: '#fca5a5', borderColor: 'rgba(239,68,68,0.55)' } : undefined}
                    >
                      {totalCharsEmbed}/{DISCORD_EMBED_MAX_TOTAL_CHARS} caracteres
                    </span>
                  );
                })()}
              </div>

              <div className="embed-cor-linha">
                <div className="admin-campo">
                  <span className="admin-campo-label">Cor da faixa lateral</span>
                  <div className="embed-cor-controles">
                    <input
                      type="color"
                      className="embed-color-picker"
                      value={/^#[0-9a-fA-F]{6}$/.test(emb.color) ? emb.color : '#9333ea'}
                      onChange={(e) => atualizarEmbed('color', e.target.value)}
                    />
                    <input
                      type="text"
                      className="admin-input embed-hex-input"
                      maxLength={7}
                      value={emb.color}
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
                          title={cor}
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
                    placeholder="Nome exibido no topo do embed"
                    value={emb.authorName}
                    onChange={(e) => atualizarEmbed('authorName', e.target.value)}
                  />
                </div>
                <div className="admin-campo">
                  <span className="admin-campo-label">Ícone do Autor (URL)</span>
                  <input
                    type="url"
                    className="admin-input"
                    placeholder="https://.../icone.png"
                    value={emb.authorIconUrl}
                    onChange={(e) => atualizarEmbed('authorIconUrl', e.target.value)}
                  />
                </div>
              </div>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Título</span>
                  <input
                    type="text"
                    className="admin-input"
                    maxLength={256}
                    placeholder="Título principal do embed"
                    value={emb.title}
                    onChange={(e) => atualizarEmbed('title', e.target.value)}
                  />
                </div>
                <div className="admin-campo">
                  <span className="admin-campo-label">Link do Título (URL opcional)</span>
                  <input
                    type="url"
                    className="admin-input"
                    placeholder="https://..."
                    value={emb.url}
                    onChange={(e) => atualizarEmbed('url', e.target.value)}
                  />
                </div>
              </div>

              <div className="admin-campo">
                <span className="admin-campo-label">Descrição</span>
                <textarea
                  className="admin-input admin-textarea"
                  rows={6}
                  maxLength={4096}
                  placeholder="Escreva a mensagem principal do embed..."
                  value={emb.description}
                  onChange={(e) => atualizarEmbed('description', e.target.value)}
                />
                <DiscordFormattingHints />
              </div>
            </div>

            {/* Bloco 3: Campos (Fields) */}
            <div className="embed-editor-grupo">
              <div className="embed-grupo-header">
                <h4>Campos / Fields ({emb.fields.length}/25)</h4>
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={adicionarField}
                  disabled={emb.fields.length >= 25}
                >
                  + Adicionar campo
                </button>
              </div>

              {emb.fields.length === 0 ? (
                <p className="admin-campo-desc">
                  Nenhum campo adicionado. Use campos para organizar listas em colunas ou seções.
                </p>
              ) : (
                <div className="embed-fields-lista">
                  {emb.fields.map((field, idx) => (
                    <div key={idx} className="embed-field-item">
                      <div className="embed-field-topo">
                        <span className="pill-meta">Campo #{idx + 1}</span>
                        <div className="embed-field-acoes">
                          <label className="embed-inline-check">
                            <input
                              type="checkbox"
                              checked={Boolean(field.inline)}
                              onChange={(e) => atualizarField(idx, 'inline', e.target.checked)}
                            />
                            <span>Inline</span>
                          </label>
                          <button
                            type="button"
                            className="btn-field-mini"
                            onClick={() => moverField(idx, -1)}
                            disabled={idx === 0}
                            title="Mover para cima"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="btn-field-mini"
                            onClick={() => moverField(idx, 1)}
                            disabled={idx === emb.fields.length - 1}
                            title="Mover para baixo"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="btn-field-mini danger"
                            onClick={() => removerField(idx)}
                            title="Remover campo"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        className="admin-input"
                        maxLength={256}
                        placeholder="Título do campo"
                        value={field.name}
                        onChange={(e) => atualizarField(idx, 'name', e.target.value)}
                      />
                      <textarea
                        className="admin-input embed-textarea-pequeno"
                        rows={2}
                        maxLength={1024}
                        placeholder="Valor do campo"
                        value={field.value}
                        onChange={(e) => atualizarField(idx, 'value', e.target.value)}
                      />
                    </div>
                  ))}
                  <DiscordFormattingHints compact />
                </div>
              )}
            </div>

            {/* Bloco 4: Imagens e Rodapé */}
            <div className="embed-editor-grupo">
              <h4>Imagens e Rodapé</h4>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Thumbnail (URL canto direito)</span>
                  <input
                    type="url"
                    className="admin-input"
                    placeholder="https://.../thumb.png"
                    value={emb.thumbnailUrl}
                    onChange={(e) => atualizarEmbed('thumbnailUrl', e.target.value)}
                  />
                </div>
                <div className="admin-campo">
                  <span className="admin-campo-label">Imagem principal (URL)</span>
                  <input
                    type="url"
                    className="admin-input"
                    placeholder="https://.../banner.png"
                    value={emb.imageUrl}
                    onChange={(e) => atualizarEmbed('imageUrl', e.target.value)}
                  />
                </div>
              </div>

              <div className="embed-campos-2col">
                <div className="admin-campo">
                  <span className="admin-campo-label">Texto do rodapé</span>
                  <input
                    type="text"
                    className="admin-input"
                    maxLength={2048}
                    placeholder="Ex.: Midiri SMP • Staff"
                    value={emb.footerText}
                    onChange={(e) => atualizarEmbed('footerText', e.target.value)}
                  />
                </div>
                <div className="admin-campo">
                  <span className="admin-campo-label">Ícone do rodapé (URL)</span>
                  <input
                    type="url"
                    className="admin-input"
                    placeholder="https://.../footer.png"
                    value={emb.footerIconUrl}
                    onChange={(e) => atualizarEmbed('footerIconUrl', e.target.value)}
                  />
                </div>
              </div>

              <div className="embed-rodape-extras">
                <label className="embed-inline-check">
                  <input
                    type="checkbox"
                    checked={Boolean(emb.timestamp)}
                    onChange={(e) => atualizarEmbed('timestamp', e.target.checked)}
                  />
                  <span>Incluir data/hora automática (Timestamp) no rodapé</span>
                </label>

                <div className="admin-form-acoes">
                  <button
                    type="button"
                    className="btn-admin-secundario"
                    onClick={() => handleSalvarEmbed('rascunho')}
                    disabled={salvando || publicando}
                  >
                    {salvando ? 'Salvando...' : 'Salvar rascunho'}
                  </button>
                  <button
                    type="button"
                    className="btn-admin-salvar"
                    onClick={() => handleSalvarEmbed('salvar')}
                    disabled={salvando || publicando}
                  >
                    {salvando ? 'Salvando...' : 'Salvar'}
                  </button>
                  {form.id && (
                    <button
                      type="button"
                      className="btn-admin-sair"
                      onClick={() => {
                        setApagarMensagemAoExcluir(jaPublicado);
                        setModalExcluirAberto(true);
                      }}
                      disabled={excluindo}
                    >
                      {excluindo ? 'Removendo...' : 'Excluir embed salvo'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Pré-visualização estilo Discord */}
          <aside className="embed-preview-coluna" aria-label="Pré-visualização do embed no Discord">
            <DiscordMessagePreview
              titleHeader="Pré-visualização (Discord)"
              headerMeta={`${form.sendMode === 'webhook' ? 'Webhook' : 'MidiriBOT'}${
                form.threadId.trim()
                  ? ` • ${threadSelecionadaForm ? threadSelecionadaForm.name : `Tópico ${form.threadId.trim()}`}`
                  : ''
              }`}
              sendMode={form.sendMode}
              webhookName={form.webhookName}
              webhookAvatarUrl={form.webhookAvatarUrl}
              content={form.content}
              embed={emb}
              channels={listaCanais}
              timestampLabel="Hoje às agora"
              emptyHint="Preencha os campos ao lado para visualizar o embed em tempo real."
              requireEmbedOrContent="either"
            />
          </aside>
        </div>
          </>
        )}
      </section>

      {/* Botão fixo e modais renderizados fora do stacking context do <main> */}
      {portalTarget &&
        createPortal(
          <>
            {mostrarBotaoFlutuante && (
              <div className="embed-acao-flutuante-fixa">
                <button
                  type="button"
                  className="btn-admin-salvar embed-btn-substituir-fixo"
                  onClick={handleCliqueEnviar}
                  disabled={publicando || salvando || excluindo}
                >
                  {publicando
                    ? jaPublicado
                      ? 'Substituindo...'
                      : 'Enviando...'
                    : jaPublicado
                      ? 'Substituir no Discord'
                      : 'Enviar no Discord'}
                </button>
              </div>
            )}

            {/* Modal de Aviso ao Editar / Substituir Embed já Publicado */}
            {modalSubstituirAberto && (
              <div
                className="admin-modal-backdrop"
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-substituir-titulo"
              >
                <div className="admin-modal-card">
                  <span className="pill-punicao mute">Atenção</span>
                  <h3 id="modal-substituir-titulo">Substituir embed publicado no Discord?</h3>
                  <p>
                    Como este embed já foi enviado anteriormente no Discord, ao confirmar esta edição o
                    sistema vai <strong>apagar a mensagem antiga</strong> e{' '}
                    <strong>enviar uma nova mensagem</strong> com o conteúdo atualizado
                    {form.threadId.trim()
                      ? ` no tópico ${threadSelecionadaForm ? `"${threadSelecionadaForm.name}"` : form.threadId.trim()}`
                      : form.channelId
                        ? ' no canal selecionado'
                        : ''}
                    .
                  </p>
                  <div className="admin-modal-acoes">
                    <button
                      type="button"
                      className="btn-admin-secundario"
                      onClick={() => setModalSubstituirAberto(false)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="btn-admin-salvar"
                      onClick={() => executarPublicacao(true)}
                    >
                      Confirmar: apagar antigo e enviar novo
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Modal de Confirmação ao Excluir Embed Salvo */}
            {modalExcluirAberto && (
              <div
                className="admin-modal-backdrop"
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-excluir-titulo"
              >
                <div className="admin-modal-card">
                  <span className="pill-punicao ban">Excluir Embed</span>
                  <h3 id="modal-excluir-titulo">Remover &ldquo;{form.name || 'este embed'}&rdquo;?</h3>
                  <p>O embed será removido da lista de salvos na área administrativa.</p>
                  {jaPublicado && (
                    <label className="embed-inline-check">
                      <input
                        type="checkbox"
                        checked={apagarMensagemAoExcluir}
                        onChange={(e) => setApagarMensagemAoExcluir(e.target.checked)}
                      />
                      <span>Também apagar a mensagem publicada no Discord</span>
                    </label>
                  )}
                  <div className="admin-modal-acoes">
                    <button
                      type="button"
                      className="btn-admin-secundario"
                      onClick={() => setModalExcluirAberto(false)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="btn-admin-sair"
                      onClick={handleConfirmarExclusao}
                    >
                      Confirmar exclusão
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>,
          portalTarget
        )}
    </>
  );
}
