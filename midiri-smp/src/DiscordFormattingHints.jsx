/* eslint-disable react-refresh/only-export-components */
import { Fragment } from 'react';

const INLINE_TOKEN_RE =
  /(\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|`[^`\n]+`|\*[^*\n]+\*|<#\d{15,22}>|<@!?\d{15,22}>|<@&\d{15,22}>)/g;

export function renderDiscordPreviewText(texto, channels = []) {
  if (!texto) return null;
  const canalPorId = new Map((channels || []).map((c) => [c.id, c.name]));
  const linhas = String(texto).split('\n');

  return linhas.map((linha, lineIdx) => {
    const isQuote = linha.startsWith('> ');
    const conteudoLinha = isQuote ? linha.slice(2) : linha;
    const partes = conteudoLinha.split(INLINE_TOKEN_RE);

    const renderedParts = partes.map((part, idx) => {
      if (!part) return null;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
        return <u key={idx}>{part.slice(2, -2)}</u>;
      }
      if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
        return <s key={idx}>{part.slice(2, -2)}</s>;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code key={idx} className="discord-inline-code">
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return <em key={idx}>{part.slice(1, -1)}</em>;
      }
      const chMatch = part.match(/^<#(\d{15,22})>$/);
      if (chMatch) {
        const nome = canalPorId.get(chMatch[1]);
        return (
          <span key={idx} className="discord-mention-pill">
            #{nome || chMatch[1]}
          </span>
        );
      }
      if (/^<@!?\d{15,22}>$/.test(part)) {
        return (
          <span key={idx} className="discord-mention-pill">
            @usuário
          </span>
        );
      }
      if (/^<@&\d{15,22}>$/.test(part)) {
        return (
          <span key={idx} className="discord-mention-pill">
            @cargo
          </span>
        );
      }
      return <Fragment key={idx}>{part}</Fragment>;
    });

    if (isQuote) {
      return (
        <div key={lineIdx} className="discord-quote-line">
          {renderedParts}
        </div>
      );
    }

    return (
      <Fragment key={lineIdx}>
        {renderedParts}
        {lineIdx < linhas.length - 1 && <br />}
      </Fragment>
    );
  });
}

export default function DiscordFormattingHints({ showEveryoneHint = false, compact = false }) {
  return (
    <div className={`discord-hints-box ${compact ? 'compact' : ''}`} aria-label="Dicas de formatação do Discord">
      <span className="discord-hints-titulo">Formatação e menções do Discord:</span>
      <div className="discord-hints-itens">
        <span>
          <code>**texto**</code> <strong>negrito</strong>
        </span>
        <span>
          <code>*texto*</code> <em>itálico</em>
        </span>
        <span>
          <code>__texto__</code> <u>sublinhado</u>
        </span>
        <span>
          <code>~~texto~~</code> <s>tachado</s>
        </span>
        <span>
          <code>`código`</code> destaque
        </span>
        <span>
          <code>&gt; frase</code> citação
        </span>
        <span>
          <code>&lt;#ID_CANAL&gt;</code> canal
        </span>
        <span>
          <code>&lt;@ID_USER&gt;</code> usuário
        </span>
        <span>
          <code>&lt;@&amp;ID_CARGO&gt;</code> cargo
        </span>
        {showEveryoneHint && (
          <span>
            <code>@everyone</code> / <code>@here</code> menção geral
          </span>
        )}
      </div>
    </div>
  );
}
