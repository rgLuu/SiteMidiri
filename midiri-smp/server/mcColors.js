// =========================================================
// PARSER DE CORES E FORMATAÇÃO (Minecraft + ANSI + Discord)
// =========================================================

export const MC_LEGACY_COLORS = {
  '0': '#000000',
  '1': '#0000aa',
  '2': '#00aa00',
  '3': '#00aaaa',
  '4': '#aa0000',
  '5': '#aa00aa',
  '6': '#ffaa00',
  '7': '#aaaaaa',
  '8': '#555555',
  '9': '#5555ff',
  a: '#55ff55',
  b: '#55ffff',
  c: '#ff5555',
  d: '#ff55ff',
  e: '#ffff55',
  f: '#ffffff',
};

const ANSI_STANDARD_COLORS = {
  30: '#4f545c',
  31: '#ff5555',
  32: '#55ff55',
  33: '#ffff55',
  34: '#5555ff',
  35: '#ff55ff',
  36: '#55ffff',
  37: '#ffffff',
  90: '#7f8c8d',
  91: '#ff6b6b',
  92: '#69f0ae',
  93: '#ffe57f',
  94: '#82b1ff',
  95: '#ea80fc',
  96: '#84ffff',
  97: '#ffffff',
};

// Paleta agradável de fallback caso o nick não venha com cor explícita nem cargo colorido
const FALLBACK_NICK_PALETTE = [
  '#ff79c6',
  '#8be9fd',
  '#50fa7b',
  '#ffb86c',
  '#bd93f9',
  '#f1fa8c',
  '#ff6e6e',
  '#64ffda',
  '#ffd166',
  '#a5b4fc',
  '#f472b6',
  '#38bdf8',
];

/**
 * Converte um inteiro RGB do Discord (ex: 16755200) para "#ffaa00".
 * Retorna null se a cor for 0 (padrão/sem cor no Discord).
 */
export function discordColorToHex(colorInt) {
  if (typeof colorInt !== 'number' || !Number.isFinite(colorInt) || colorInt <= 0) {
    return null;
  }
  const clamped = colorInt & 0xffffff;
  if (clamped === 0) return null;
  return `#${clamped.toString(16).padStart(6, '0')}`;
}

/**
 * Gera uma cor consistente a partir do nick do jogador (fallback limpo).
 */
export function getDeterministicNickColor(nick) {
  if (!nick) return '#ffaa00';
  const normalized = nick.toLowerCase().trim();
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_NICK_PALETTE[hash % FALLBACK_NICK_PALETTE.length];
}

/**
 * Faz o parse de códigos de cor Minecraft (§a, &b, §#RRGGBB, &#RRGGBB, <#RRGGBB>,
 * §x§R§R§G§G§B§B) e ANSI (\x1b[...m) em segmentos estruturados + texto limpo.
 */
export function parseFormattedText(input) {
  if (!input || typeof input !== 'string') {
    return { plainText: '', segments: [], firstColor: null };
  }

  // Converte blocos ```ansi ... ``` para seu conteúdo interno
  let text = input.replace(/^```ansi\r?\n([\s\S]*?)```$/i, '$1');

  // Converte formato Bungee/Spigot §x§R§R§G§G§B§B ou &x&R&R&G&G&B&B em §#RRGGBB
  text = text.replace(
    /[§&]x([§&][0-9a-fA-F]){6}/g,
    (match) => {
      const hex = match.replace(/[§&]x/i, '').replace(/[§&]/g, '');
      return `§#${hex}`;
    }
  );

  // Expressão combinada para tokens de formatação:
  // 1) ANSI: \x1b[...m
  // 2) Hex MC: §#RRGGBB ou &#RRGGBB ou <#RRGGBB>
  // 3) Legacy MC: §[0-9a-fk-or] ou &[0-9a-fk-or] (cuidado: só aceita & se não for URL/entidade)
  // eslint-disable-next-line no-control-regex
  const TOKEN_REGEX = /\x1b\[([0-9;]*)m|[§&]#([0-9a-fA-F]{6})|<#([0-9a-fA-F]{6})>|§([0-9a-fk-orA-FK-OR])|(?<![A-Za-z0-9=?])&([0-9a-fk-orA-FK-OR])/g;

  const segments = [];
  let currentStyle = {
    color: null,
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
  };

  let firstColor = null;
  let lastIndex = 0;
  let match;

  const pushText = (chunk) => {
    if (!chunk) return;
    if (currentStyle.color && !firstColor) {
      firstColor = currentStyle.color;
    }
    const prev = segments[segments.length - 1];
    if (
      prev &&
      prev.color === currentStyle.color &&
      prev.bold === currentStyle.bold &&
      prev.italic === currentStyle.italic &&
      prev.underline === currentStyle.underline &&
      prev.strikethrough === currentStyle.strikethrough
    ) {
      prev.text += chunk;
    } else {
      segments.push({
        text: chunk,
        ...(currentStyle.color ? { color: currentStyle.color } : {}),
        ...(currentStyle.bold ? { bold: true } : {}),
        ...(currentStyle.italic ? { italic: true } : {}),
        ...(currentStyle.underline ? { underline: true } : {}),
        ...(currentStyle.strikethrough ? { strikethrough: true } : {}),
      });
    }
  };

  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushText(text.slice(lastIndex, match.index));
    }

    const [
      ,
      ansiParams,
      mcHex,
      miniHex,
      sectionCode,
      ampCode,
    ] = match;

    if (ansiParams !== undefined) {
      const codes = ansiParams ? ansiParams.split(';').map(Number) : [0];
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i];
        if (code === 0) {
          currentStyle = { color: null, bold: false, italic: false, underline: false, strikethrough: false };
        } else if (code === 1) {
          currentStyle.bold = true;
        } else if (code === 3) {
          currentStyle.italic = true;
        } else if (code === 4) {
          currentStyle.underline = true;
        } else if (code === 9) {
          currentStyle.strikethrough = true;
        } else if (code === 38 && codes[i + 1] === 2 && i + 4 < codes.length) {
          const r = Math.max(0, Math.min(255, codes[i + 2]));
          const g = Math.max(0, Math.min(255, codes[i + 3]));
          const b = Math.max(0, Math.min(255, codes[i + 4]));
          currentStyle.color = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
          i += 4;
        } else if (ANSI_STANDARD_COLORS[code]) {
          currentStyle.color = ANSI_STANDARD_COLORS[code];
        }
      }
    } else if (mcHex || miniHex) {
      const hex = `#${(mcHex || miniHex).toLowerCase()}`;
      currentStyle = {
        ...currentStyle,
        color: hex,
      };
    } else {
      const code = (sectionCode || ampCode || '').toLowerCase();
      if (MC_LEGACY_COLORS[code]) {
        currentStyle = {
          color: MC_LEGACY_COLORS[code],
          bold: false,
          italic: false,
          underline: false,
          strikethrough: false,
        };
      } else if (code === 'l') {
        currentStyle.bold = true;
      } else if (code === 'o') {
        currentStyle.italic = true;
      } else if (code === 'n') {
        currentStyle.underline = true;
      } else if (code === 'm') {
        currentStyle.strikethrough = true;
      } else if (code === 'r') {
        currentStyle = {
          color: null,
          bold: false,
          italic: false,
          underline: false,
          strikethrough: false,
        };
      }
    }

    lastIndex = TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < text.length) {
    pushText(text.slice(lastIndex));
  }

  // Remove tags MiniMessage residuais (ex: <reset>, </color>, <bold>, <gradient:...>)
  const cleanSegments = segments
    .map((seg) => ({
      ...seg,
      text: seg.text.replace(/<\/?(?:reset|bold|italic|underlined|strikethrough|color|gradient|rainbow)[^>]*>/gi, ''),
    }))
    .filter((seg) => seg.text.length > 0);

  const plainText = cleanSegments.map((s) => s.text).join('');
  return { plainText, segments: cleanSegments, firstColor };
}

/**
 * Remove códigos de cor Minecraft/ANSI e retorna texto puro.
 */
export function stripFormatting(input) {
  return parseFormattedText(input).plainText;
}

/**
 * Extrai informações limpas de um nome de autor/nick vindo do Minecraft/MC2Discord.
 * Suporta formatos como:
 * - "Lu"
 * - "§c[Admin] §bLu"
 * - "[VIP] Steve"
 * - "<#ff79c6>Lu"
 * - "[Mod] Lu (AFK)"
 */
export function parsePlayerIdentity(rawName) {
  if (!rawName || typeof rawName !== 'string') {
    return {
      displayName: 'Jogador',
      mcUsername: null,
      prefix: null,
      prefixColor: null,
      nickColor: null,
    };
  }

  // Remove formatação markdown do Discord ao redor do nick (ex: **Nick**, __Nick__)
  const unwrapped = rawName.trim().replace(/^\*+|\*+$/g, '').replace(/^_+|_+$/g, '').trim();
  const parsed = parseFormattedText(unwrapped);
  const fullPlain = parsed.plainText.trim();

  // Tenta separar prefixo entre colchetes no início: "[VIP] Lu" ou "[Admin][Mod] Lu"
  let prefix = null;
  let prefixColor = null;
  let displayName = fullPlain;
  let nickColor = null;

  const prefixMatch = fullPlain.match(/^(\[[^\]]{1,24}\](?:\s*\[[^\]]{1,24}\])*)\s+(.+)$/);
  if (prefixMatch) {
    prefix = prefixMatch[1].trim();
    displayName = prefixMatch[2].trim();

    // Descobre a cor do prefixo e a cor do nick a partir dos segmentos
    let cursor = 0;
    const prefixEnd = fullPlain.indexOf(displayName);
    for (const seg of parsed.segments) {
      const segStart = cursor;
      const segEnd = cursor + seg.text.length;
      cursor = segEnd;

      if (seg.color) {
        if (segStart < prefixEnd && !prefixColor) {
          prefixColor = seg.color;
        }
        if (segEnd > prefixEnd && !nickColor) {
          nickColor = seg.color;
        }
      }
    }
  } else {
    // Sem prefixo: usa a primeira cor explícita encontrada no nick
    nickColor = parsed.firstColor;
  }

  // Extrai um username Minecraft válido (3-16 chars alfanuméricos + _) para avatar/lookup
  let mcUsername = null;
  const cleanCandidates = displayName
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^A-Za-z0-9_\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  for (const token of cleanCandidates) {
    if (/^[A-Za-z0-9_]{2,16}$/.test(token)) {
      mcUsername = token;
      break;
    }
  }

  return {
    displayName: displayName || fullPlain || 'Jogador',
    mcUsername,
    prefix,
    prefixColor,
    nickColor,
  };
}
