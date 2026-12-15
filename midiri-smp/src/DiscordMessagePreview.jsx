import { renderDiscordPreviewText } from './DiscordFormattingHints.jsx';
import {
  getDiscordCustomEmojiImageUrl,
  hasEmbedContent,
  parseDiscordReactionEmoji,
  sanitizeHttpUrl,
} from './discordEmbedUtils.js';

export default function DiscordMessagePreview({
  titleHeader = 'Pré-visualização (Discord)',
  headerMeta = '',
  sendMode = 'bot',
  webhookName = 'Midiri SMP',
  webhookAvatarUrl = '',
  content = '',
  embed = {},
  channels = [],
  reactions = [],
  timestampLabel = 'Hoje às agora',
  emptyHint = 'Preencha os campos ao lado para visualizar a mensagem em tempo real.',
  requireEmbedOrContent = 'either', // 'either' | 'embedOnly'
}) {
  const emb = embed || {};
  const fields = Array.isArray(emb.fields) ? emb.fields : [];
  const temEmbed = hasEmbedContent(emb);
  const textoFora = String(content || '').trim();
  const listaCanais = Array.isArray(channels) ? channels : [];
  const listaReacoes = Array.isArray(reactions)
    ? reactions.filter((item) => item && String(item.emoji || '').trim())
    : [];
  const mostrarVazio =
    requireEmbedOrContent === 'embedOnly' ? !temEmbed : !temEmbed && !textoFora;

  const isWebhook = sendMode === 'webhook';
  const safeWebhookAvatar = isWebhook ? sanitizeHttpUrl(webhookAvatarUrl) : '';
  const avatarSrc = safeWebhookAvatar || '/midiri-logo.png';
  const safeAuthorIcon = sanitizeHttpUrl(emb.authorIconUrl);
  const safeTitleUrl = sanitizeHttpUrl(emb.url);
  const safeThumbnailUrl = sanitizeHttpUrl(emb.thumbnailUrl);
  const safeImageUrl = sanitizeHttpUrl(emb.imageUrl);
  const safeFooterIcon = sanitizeHttpUrl(emb.footerIconUrl);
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
                    {safeAuthorIcon && (
                      <img src={safeAuthorIcon} alt="" className="discord-embed-author-icon" />
                    )}
                    <span>{emb.authorName}</span>
                  </div>
                )}

                {String(emb.title || '').trim() && (
                  <div className="discord-embed-title">
                    {safeTitleUrl ? (
                      <a href={safeTitleUrl} target="_blank" rel="noopener noreferrer">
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

              {safeThumbnailUrl && (
                <img src={safeThumbnailUrl} alt="" className="discord-embed-thumb" />
              )}
            </div>

            {safeImageUrl && (
              <img src={safeImageUrl} alt="" className="discord-embed-image" />
            )}

            {(String(emb.footerText || '').trim() || emb.timestamp) && (
              <div className="discord-embed-footer">
                {safeFooterIcon && (
                  <img src={safeFooterIcon} alt="" className="discord-embed-footer-icon" />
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

        {listaReacoes.length > 0 && (
          <div className="discord-preview-reactions" aria-label="Pré-visualização das reações">
            {listaReacoes.map((item, idx) => {
              const parsed = parseDiscordReactionEmoji(item.emoji);
              const customImgUrl = sanitizeHttpUrl(getDiscordCustomEmojiImageUrl(item.emoji));
              const roleTooltip = item.roleName ? `@${item.roleName}` : item.emoji;
              return (
                <span
                  key={`${item.key || item.emoji}-${idx}`}
                  className="discord-reaction-pill"
                  title={roleTooltip}
                >
                  {customImgUrl ? (
                    <img
                      src={customImgUrl}
                      alt={`:${parsed.name || 'emoji'}:`}
                      className="discord-reaction-emoji-img"
                    />
                  ) : (
                    <span className="discord-reaction-emoji-unicode">{item.emoji.trim()}</span>
                  )}
                  <span className="discord-reaction-count">1</span>
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
