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

function stripShortcodes(text: string): string {
  return text
    .replace(/\{\{<\s*glossary_tooltip\b[^>]*\btext="([^"]+)"[^>]*>\}\}/gi, '$1')
    .replace(/\{\{<\s*glossary_tooltip\b[^>]*\btext='([^']+)'[^>]*>\}\}/gi, '$1')
    .replace(/\{\{[<%][\s\S]*?[%>]\}\}/g, '');
}

function cleanProseSegment(text: string): string {
  return stripShortcodes(text)
    .replace(/^```[^\n]*$/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\(\s*see\s*[.,;:\s]*\)/gi, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    // Convert prose bullets to "• ", but keep YAML list items like "- name: foo" intact.
    .replace(/^(\s*)[-*+]\s+(?![A-Za-z0-9_.-]+:\s)/gm, '$1• ')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([^*\n]+(?:\n(?!\s*\n)[^*\n]+)*)\*\*/g, '$1')
    .replace(/^\s*\*\*(?=\S)/gm, '')
    .replace(/(?<=\S)\*\*\s*$/gm, '')
    // Only strip emphasis around whole words, so a * b, get_user_name and __init__ survive.
    .replace(/(^|[\s(])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(/(^|[\s(])_([^\s_](?:[^_\n]*[^\s_])?)_(?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(/[ \t]{2,}/g, ' ');
}

/**
 * Clean source passage text for display: strips Hugo shortcodes and raw markdown
 * while keeping fenced code samples intact.
 */
export function cleanSourcePassage(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n');
  const parts = normalized.split(/(```[^\n]*\n[\s\S]*?```)/g);
  return parts
    .map((part) => {
      if (part.startsWith('```') && part.endsWith('```')) {
        return part.replace(/^```[^\n]*\n/, '').replace(/\n?```$/, '');
      }
      return cleanProseSegment(part);
    })
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function stripBasicMarkdown(text: string): string {
  return cleanSourcePassage(text);
}
