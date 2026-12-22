export const DISCORD_EMBED_MAX_TOTAL_CHARS = 6000;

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
