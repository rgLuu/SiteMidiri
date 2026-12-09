import { useState } from 'react';

const CORES_RAPIDAS = [
  '#9333ea',
  '#5865f2',
  '#22c55e',
  '#eab308',
  '#ef4444',
  '#38bdf8',
];

function criarEmbedVazio(defaultChannelId = '') {
  return {
    id: null,
    name: '',
    channelId: defaultChannelId || '',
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

function clonarEmbedParaFormulario(record) {
  return {
    id: record.id || null,
    name: record.name || '',
    channelId: record.channelId || '',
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

function renderTextoDiscordSimples(texto, channels) {
  if (!texto) return null;
  const canalPorId = new Map((channels || []).map((c) => [c.id, c.name]));
  const linhas = texto.split('\n');
  return linhas.map((linha, idx) => {
    const formatada = linha.replace(/<#(\d{15,22})>/g, (_, cid) => {
      const nome = canalPorId.get(cid);
      return nome ? `#${nome}` : `#canal`;
    });
    return (
      <span key={idx}>
        {formatada}
        {idx < linhas.length - 1 && <br />}
      </span>
    );
  });
}

export default function EmbedBuilder({
  embeds,
  channels,
  botConnected,
  onEmbedsChange,
}) {
  const [form, setForm] = useState(() => criarEmbedVazio(channels?.[0]?.id || ''));
  const [salvando, setSalvando] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [feedback, setFeedback] = useState(null); // { tipo: 'ok' | 'erro', texto: string }
  const [modalSubstituirAberto, setModalSubstituirAberto] = useState(false);
  const [modalExcluirAberto, setModalExcluirAberto] = useState(false);
  const [apagarMensagemAoExcluir, setApagarMensagemAoExcluir] = useState(true);

  const listaEmbeds = Array.isArray(embeds) ? embeds : [];
  const registroAtualSalvo = form.id
    ? listaEmbeds.find((item) => item.id === form.id) || null
    : null;
  const entregaAtual = registroAtualSalvo?.lastDelivery || form.lastDelivery || null;
  const jaPublicado = Boolean(entregaAtual?.messageId);

  const atualizarRaiz = (campo, valor) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
  };

  const atualizarEmbed = (campo, valor) => {
    setForm((prev) => ({
      ...prev,
      embed: { ...prev.embed, [campo]: valor },
    }));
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

  const selecionarEmbedSalvo = (record) => {
    setForm(clonarEmbedParaFormulario(record));
    setFeedback(null);
  };

  const iniciarNovoEmbed = () => {
    setForm(criarEmbedVazio(channels?.[0]?.id || ''));
    setFeedback(null);
  };

  const montarPayload = () => ({
    ...form,
    name: form.name.trim() || form.embed.title.trim() || 'Embed sem título',
    channelId: form.channelId.trim() || null,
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
    if (form.sendMode === 'bot' && !form.channelId.trim()) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione um canal do Discord para enviar o embed pelo bot.',
      });
      return false;
    }
    if (form.sendMode === 'webhook' && !form.channelId.trim() && !form.webhookUrl.trim()) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione um canal do Discord ou informe uma URL de Webhook válida.',
      });
      return false;
    }
    return true;
  };

  const handleSalvarRascunho = async () => {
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
      if (data.embed) setForm(clonarEmbedParaFormulario(data.embed));
      setFeedback({
        tipo: 'ok',
        texto: `Embed "${data.embed?.name || 'salvo'}" salvo na área do administrador.`,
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
      if (data?.embed) setForm(clonarEmbedParaFormulario(data.embed));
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
      setForm(criarEmbedVazio(channels?.[0]?.id || ''));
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
    ? channels.find((c) => c.id === entregaAtual.channelId)
    : null;
  const canalSelecionadoPresente = channels.some((c) => c.id === form.channelId);

  const emb = form.embed;
  const temPreviewEmbed = Boolean(
    emb.title.trim() ||
      emb.description.trim() ||
      emb.authorName.trim() ||
      emb.thumbnailUrl.trim() ||
      emb.imageUrl.trim() ||
      emb.footerText.trim() ||
      emb.fields.some((f) => f.name.trim() || f.value.trim())
  );

  return (
    <section className="admin-painel-secao" aria-label="Gerador de Embeds para o Discord">
      <div className="admin-secao-topo">
        <div>
          <h2>Gerador de Embeds</h2>
          <p>
            Crie, salve e edite embeds personalizados do Discord com envio pelo{' '}
            <strong>MidiriBOT</strong> ou por <strong>Webhook</strong>.
          </p>
        </div>

        <div className="admin-form-acoes">
          <button
            type="button"
            className="btn-admin-secundario"
            onClick={iniciarNovoEmbed}
            disabled={salvando || publicando}
          >
            + Novo Embed
          </button>
          <button
            type="button"
            className="btn-admin-secundario"
            onClick={handleSalvarRascunho}
            disabled={salvando || publicando}
          >
            {salvando ? 'Salvando...' : 'Salvar rascunho'}
          </button>
          <button
            type="button"
            className="btn-admin-salvar"
            onClick={handleCliqueEnviar}
            disabled={publicando || salvando}
          >
            {publicando
              ? 'Enviando...'
              : jaPublicado
                ? 'Salvar e substituir no Discord'
                : 'Enviar no Discord'}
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

      {/* Barra de Embeds Salvos */}
      <div className="embed-salvos-bloco">
        <div className="embed-salvos-topo">
          <h3>Embeds salvos ({listaEmbeds.length})</h3>
          {!botConnected && (
            <span className="pill-meta">
              Bot offline: você ainda pode salvar rascunhos e enviar quando o bot conectar
            </span>
          )}
        </div>

        {listaEmbeds.length === 0 ? (
          <div className="admin-punicoes-vazio">
            Nenhum embed salvo ainda. Configure abaixo e clique em{' '}
            <strong>Salvar rascunho</strong> ou <strong>Enviar no Discord</strong>.
          </div>
        ) : (
          <div className="embed-salvos-lista">
            {listaEmbeds.map((item) => {
              const selecionado = item.id === form.id;
              const publicado = Boolean(item.lastDelivery?.messageId);
              const canalPub = item.lastDelivery?.channelId
                ? channels.find((c) => c.id === item.lastDelivery.channelId)
                : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  className={`embed-salvo-chip ${selecionado ? 'selecionado' : ''}`}
                  onClick={() => selecionarEmbedSalvo(item)}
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
                          ? `Publicado em #${canalPub.name}`
                          : 'Publicado'
                        : 'Rascunho'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Editor + Pré-visualização estilo Discord */}
      <div className="embed-studio-grid">
        <div className="embed-editor-coluna">
          {/* Bloco 1: Identificação e Destino */}
          <div className="embed-editor-grupo">
            <div className="embed-grupo-header">
              <h4>Destino e Modo de Envio</h4>
              {jaPublicado && (
                <span className="pill-admin-verificado">
                  Publicado
                  {canalAtivoEntrega ? ` em #${canalAtivoEntrega.name}` : ''}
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

            <div className="admin-campo">
              <span className="admin-campo-label">Canal de destino</span>
              {channels.length > 0 ? (
                <select
                  className="admin-input"
                  value={form.channelId}
                  onChange={(e) => atualizarRaiz('channelId', e.target.value)}
                >
                  <option value="">Selecione um canal...</option>
                  {form.channelId && !canalSelecionadoPresente && (
                    <option value={form.channelId}>Canal salvo ({form.channelId})</option>
                  )}
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      #{ch.name}
                      {ch.category ? ` (${ch.category})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  inputMode="numeric"
                  className="admin-input"
                  placeholder="ID do canal do Discord"
                  value={form.channelId}
                  onChange={(e) => atualizarRaiz('channelId', e.target.value)}
                />
              )}
            </div>

            {form.sendMode === 'webhook' && (
              <div className="embed-webhook-box">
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
                    Se deixar vazio, o bot cria/reutiliza automaticamente um webhook no canal
                    escolhido acima.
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
            </div>
          </div>

          {/* Bloco 2: Aparência, Autor, Título e Descrição */}
          <div className="embed-editor-grupo">
            <h4>Conteúdo do Embed</h4>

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
                placeholder="Escreva a mensagem principal do embed (aceita Markdown e menções <#ID>)..."
                value={emb.description}
                onChange={(e) => atualizarEmbed('description', e.target.value)}
              />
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

        {/* Pré-visualização estilo Discord */}
        <aside className="embed-preview-coluna" aria-label="Pré-visualização do embed no Discord">
          <div className="embed-preview-sticky">
            <div className="embed-preview-cabecalho">
              <h4>Pré-visualização (Discord)</h4>
              <span className="pill-meta">
                {form.sendMode === 'webhook' ? 'Webhook' : 'MidiriBOT'}
              </span>
            </div>

            <div className="discord-preview-canvas">
              <div className="discord-preview-msg-topo">
                {form.sendMode === 'webhook' && form.webhookAvatarUrl ? (
                  <img
                    src={form.webhookAvatarUrl}
                    alt=""
                    className="discord-preview-avatar"
                  />
                ) : (
                  <img
                    src="/midiri-logo.png"
                    alt=""
                    className="discord-preview-avatar"
                  />
                )}
                <div className="discord-preview-autor-linha">
                  <strong>
                    {form.sendMode === 'webhook'
                      ? form.webhookName.trim() || 'Midiri SMP'
                      : 'MidiriBOT'}
                  </strong>
                  <span className="discord-app-tag">APP</span>
                  <span className="discord-preview-hora">Hoje às agora</span>
                </div>
              </div>

              {form.content.trim() && (
                <div className="discord-preview-content">
                  {renderTextoDiscordSimples(form.content, channels)}
                </div>
              )}

              {temPreviewEmbed ? (
                <div
                  className="discord-embed-card"
                  style={{
                    borderLeftColor: /^#[0-9a-fA-F]{6}$/.test(emb.color)
                      ? emb.color
                      : '#9333ea',
                  }}
                >
                  <div className="discord-embed-body-row">
                    <div className="discord-embed-main">
                      {emb.authorName.trim() && (
                        <div className="discord-embed-author">
                          {emb.authorIconUrl.trim() && (
                            <img src={emb.authorIconUrl} alt="" className="discord-embed-author-icon" />
                          )}
                          <span>{emb.authorName}</span>
                        </div>
                      )}

                      {emb.title.trim() && (
                        <div className="discord-embed-title">
                          {emb.url.trim() ? (
                            <a href={emb.url} target="_blank" rel="noreferrer">
                              {emb.title}
                            </a>
                          ) : (
                            emb.title
                          )}
                        </div>
                      )}

                      {emb.description.trim() && (
                        <div className="discord-embed-desc">
                          {renderTextoDiscordSimples(emb.description, channels)}
                        </div>
                      )}

                      {emb.fields.length > 0 && (
                        <div className="discord-embed-fields">
                          {emb.fields.map((f, i) => (
                            <div
                              key={i}
                              className={`discord-embed-field ${f.inline ? 'inline' : ''}`}
                            >
                              <div className="discord-embed-field-name">
                                {f.name.trim() || '\u200b'}
                              </div>
                              <div className="discord-embed-field-value">
                                {renderTextoDiscordSimples(f.value.trim() || '\u200b', channels)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {emb.thumbnailUrl.trim() && (
                      <img src={emb.thumbnailUrl} alt="" className="discord-embed-thumb" />
                    )}
                  </div>

                  {emb.imageUrl.trim() && (
                    <img src={emb.imageUrl} alt="" className="discord-embed-image" />
                  )}

                  {(emb.footerText.trim() || emb.timestamp) && (
                    <div className="discord-embed-footer">
                      {emb.footerIconUrl.trim() && (
                        <img src={emb.footerIconUrl} alt="" className="discord-embed-footer-icon" />
                      )}
                      <span>
                        {emb.footerText.trim()}
                        {emb.footerText.trim() && emb.timestamp ? ' • ' : ''}
                        {emb.timestamp ? 'Hoje' : ''}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="discord-preview-vazio">
                  Preencha os campos ao lado para visualizar o embed em tempo real.
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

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
              bot vai <strong>apagar a mensagem antiga</strong> e{' '}
              <strong>enviar uma nova mensagem</strong> com o conteúdo atualizado
              {form.channelId
                ? ` no canal selecionado`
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
    </section>
  );
}
