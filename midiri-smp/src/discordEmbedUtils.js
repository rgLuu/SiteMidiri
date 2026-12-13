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
