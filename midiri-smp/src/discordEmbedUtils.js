export const DISCORD_EMBED_MAX_TOTAL_CHARS = 6000;

const CUSTOM_DISCORD_EMOJI_RE = /^<(a?):([a-zA-Z0-9_]{1,64}):(\d{15,22})>$/;
const KEYCAP_EMOJI_RE = /^[0-9#*]\ufe0f?\u20e3$/;
const ASCII_ONLY_RE = /^[\x00-\x7F]+$/;
const UNICODE_EMOJI_LIKE_RE = /[\u{200d}\u{20e3}\u{fe0f}]|\p{So}|\p{Extended_Pictographic}/u;

export function parseDiscordReactionEmoji(rawEmoji) {
  const cleaned = typeof rawEmoji === 'string' ? rawEmoji.trim() : '';
  if (!cleaned) {
    return { valid: false, emoji: '', key: '', isCustom: false, animated: false, name: '', id: '' };
  }

  if (cleaned.startsWith('<') || cleaned.endsWith('>')) {
    const match = CUSTOM_DISCORD_EMOJI_RE.exec(cleaned);
    if (!match) {
      return { valid: false, emoji: cleaned, key: '', isCustom: true, animated: false, name: '', id: '' };
    }
    return {
      valid: true,
      emoji: cleaned,
      key: `custom:${match[3]}`,
      isCustom: true,
      animated: Boolean(match[1]),
      name: match[2],
      id: match[3],
    };
  }

  if (cleaned.length > 16 || /\s/.test(cleaned)) {
    return { valid: false, emoji: cleaned, key: '', isCustom: false, animated: false, name: '', id: '' };
  }

  const isKeycap = KEYCAP_EMOJI_RE.test(cleaned);
  if (ASCII_ONLY_RE.test(cleaned) && !isKeycap) {
    return { valid: false, emoji: cleaned, key: '', isCustom: false, animated: false, name: '', id: '' };
  }
  if (!isKeycap && !UNICODE_EMOJI_LIKE_RE.test(cleaned)) {
    return { valid: false, emoji: cleaned, key: '', isCustom: false, animated: false, name: '', id: '' };
  }

  return {
    valid: true,
    emoji: cleaned,
    key: `unicode:${cleaned.replace(/\ufe0f/g, '')}`,
    isCustom: false,
    animated: false,
    name: cleaned,
    id: '',
  };
}

export function getDiscordCustomEmojiImageUrl(rawEmoji) {
  const parsed = parseDiscordReactionEmoji(rawEmoji);
  if (!parsed.valid || !parsed.isCustom || !parsed.id) return '';
  const ext = parsed.animated ? 'gif' : 'png';
  return `https://cdn.discordapp.com/emojis/${parsed.id}.${ext}?size=32`;
}

export function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function getEmbedTotalChars(embed) {
  if (!embed || typeof embed !== 'object') return 0;
  let total =
    String(embed.title || '').length +
    String(embed.description || '').length +
    String(embed.authorName || '').length +
    String(embed.footerText || '').length;
  const fields = Array.isArray(embed.fields) ? embed.fields : [];
  for (const field of fields.slice(0, 25)) {
    if (!field || typeof field !== 'object') continue;
    total += String(field.name || '').length + String(field.value || '').length;
  }
  return total;
}

export function hasEmbedContent(embed) {
  if (!embed || typeof embed !== 'object') return false;
  const fields = Array.isArray(embed.fields) ? embed.fields : [];
  return Boolean(
    String(embed.title || '').trim() ||
      String(embed.description || '').trim() ||
      String(embed.authorName || '').trim() ||
      String(embed.thumbnailUrl || '').trim() ||
      String(embed.imageUrl || '').trim() ||
      String(embed.footerText || '').trim() ||
      fields.some((f) => String(f?.name || '').trim() || String(f?.value || '').trim())
  );
}
