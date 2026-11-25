export const safeCitationAnchorKey = (value) =>
  String(value ?? 'message').replace(/[^a-zA-Z0-9_-]/g, '_');

export const linkCitationMarkers = (content, messageId) => {
  const anchorKey = safeCitationAnchorKey(messageId);
  return String(content || '')
    .split(/(```[\s\S]*?```|`[^`\n]+`)/g)
    .map((segment) => {
      if (segment.startsWith('`') || segment.startsWith('```')) return segment;
      return segment.replace(
        /\[(\d{1,3})\](?!\()/g,
        (_, number) =>
          `[${number}](#rag-citation-${anchorKey}-${number})`
      );
    })
    .join('');
};
