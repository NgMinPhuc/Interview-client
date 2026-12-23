const REDACTED_TOKEN_LABELS: Record<string, string> = {
  URL: '[link hidden]',
  EMAIL: '[email hidden]',
  PHONE: '[phone hidden]',
  ADDRESS: '[address hidden]',
  NAME: '[name hidden]',
};

export function formatRedactedTokens(text: string): string {
  return text.replace(/\[REDACTED_([A-Z0-9_]+)\]/g, (_match, kind: string) => {
    return REDACTED_TOKEN_LABELS[kind] ?? '[redacted]';
  });
}

export function stripBasicMarkdown(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/^```[^\n]*$/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/^\s*\*\*(?=\S)/gm, '')
    .replace(/(?<=\S)\*\*\s*$/gm, '')
    // Only strip emphasis around whole words, so a * b, get_user_name and __init__ survive.
    .replace(/(^|[\s(])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(/(^|[\s(])_([^\s_](?:[^_\n]*[^\s_])?)_(?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
