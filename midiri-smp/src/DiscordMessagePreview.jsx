import { renderDiscordPreviewText } from './DiscordFormattingHints.jsx';
import { hasEmbedContent } from './discordEmbedUtils.js';

export default function DiscordMessagePreview({
  titleHeader = 'Pré-visualização (Discord)',
  headerMeta = '',
  sendMode = 'bot',
  webhookName = 'Midiri SMP',
  webhookAvatarUrl = '',
  content = '',
  embed = {},
  channels = [],
  timestampLabel = 'Hoje às agora',
  emptyHint = 'Preencha os campos ao lado para visualizar a mensagem em tempo real.',
  requireEmbedOrContent = 'either', // 'either' | 'embedOnly'
}) {
  const emb = embed || {};
  const fields = Array.isArray(emb.fields) ? emb.fields : [];
  const temEmbed = hasEmbedContent(emb);
  const textoFora = String(content || '').trim();
  const listaCanais = Array.isArray(channels) ? channels : [];
  const mostrarVazio =
    requireEmbedOrContent === 'embedOnly' ? !temEmbed : !temEmbed && !textoFora;

  const isWebhook = sendMode === 'webhook';
  const avatarSrc = isWebhook && String(webhookAvatarUrl || '').trim()
    ? String(webhookAvatarUrl).trim()
    : '/midiri-logo.png';
  const autorLabel = isWebhook
    ? String(webhookName || '').trim() || 'Midiri SMP'
    : 'MidiriBOT';

  return (
    <div className="embed-preview-sticky">
      <div className="embed-preview-cabecalho">
        <h4>{titleHeader}</h4>
        {headerMeta ? <span className="pill-meta">{headerMeta}</span> : null}
      </div>

      <div className="discord-preview-canvas">
        <div className="discord-preview-msg-topo">
          <img src={avatarSrc} alt="" className="discord-preview-avatar" />
          <div className="discord-preview-autor-linha">
            <strong>{autorLabel}</strong>
            <span className="discord-app-tag">APP</span>
            <span className="discord-preview-hora">{timestampLabel}</span>
          </div>
        </div>

        {textoFora && (
          <div className="discord-preview-content">
            {renderDiscordPreviewText(content, listaCanais)}
          </div>
        )}

        {temEmbed && (
          <div
            className="discord-embed-card"
            style={{
              borderLeftColor: /^#[0-9a-fA-F]{6}$/.test(String(emb.color || ''))
                ? emb.color
                : '#9333ea',
            }}
          >
            <div className="discord-embed-body-row">
              <div className="discord-embed-main">
                {String(emb.authorName || '').trim() && (
                  <div className="discord-embed-author">
                    {String(emb.authorIconUrl || '').trim() && (
                      <img src={emb.authorIconUrl} alt="" className="discord-embed-author-icon" />
                    )}
                    <span>{emb.authorName}</span>
                  </div>
                )}

                {String(emb.title || '').trim() && (
                  <div className="discord-embed-title">
                    {String(emb.url || '').trim() ? (
                      <a href={emb.url} target="_blank" rel="noreferrer">
                        {emb.title}
                      </a>
                    ) : (
                      emb.title
                    )}
                  </div>
                )}

                {String(emb.description || '').trim() && (
                  <div className="discord-embed-desc">
                    {renderDiscordPreviewText(emb.description, listaCanais)}
                  </div>
                )}

                {fields.length > 0 && (
                  <div className="discord-embed-fields">
                    {fields.map((f, i) => (
                      <div
                        key={i}
                        className={`discord-embed-field ${f.inline ? 'inline' : ''}`}
                      >
                        <div className="discord-embed-field-name">
                          {String(f.name || '').trim() || '\u200b'}
                        </div>
                        <div className="discord-embed-field-value">
                          {renderDiscordPreviewText(
                            String(f.value || '').trim() || '\u200b',
                            listaCanais
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {String(emb.thumbnailUrl || '').trim() && (
                <img src={emb.thumbnailUrl} alt="" className="discord-embed-thumb" />
              )}
            </div>

            {String(emb.imageUrl || '').trim() && (
              <img src={emb.imageUrl} alt="" className="discord-embed-image" />
            )}

            {(String(emb.footerText || '').trim() || emb.timestamp) && (
              <div className="discord-embed-footer">
                {String(emb.footerIconUrl || '').trim() && (
                  <img src={emb.footerIconUrl} alt="" className="discord-embed-footer-icon" />
                )}
                <span>
                  {String(emb.footerText || '').trim()}
                  {String(emb.footerText || '').trim() && emb.timestamp ? ' • ' : ''}
                  {emb.timestamp ? 'Hoje' : ''}
                </span>
              </div>
            )}
          </div>
        )}

        {mostrarVazio && <div className="discord-preview-vazio">{emptyHint}</div>}
      </div>
    </div>
  );
}
