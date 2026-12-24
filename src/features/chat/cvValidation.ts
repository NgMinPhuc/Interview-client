export const MAX_TEXT_CV_CHARS = 50_000;
const MAX_BINARY_CV_FILE_BYTES = 5 * 1024 * 1024;
const TEXT_CV_EXTENSIONS = ['.txt', '.md', '.text'];
const BINARY_CV_EXTENSIONS = ['.pdf', '.docx'];
const ALLOWED_TEXT_MIME_TYPES = new Set(['', 'text/plain', 'text/markdown', 'text/x-markdown']);
const ALLOWED_BINARY_MIME_TYPES = new Set([
  '',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream',
]);

/** Counts Unicode code points in O(n) time and O(1) space without allocating an array. */
export function countCodePoints(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
      }
    }
    count += 1;
  }
  return count;
}

function formatCharCount(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function validateCvTextLength(text: string): string | null {
  const charCount = countCodePoints(text);
  if (charCount > MAX_TEXT_CV_CHARS) {
    return `Nội dung CV có ${formatCharCount(charCount)} ký tự, vượt quá giới hạn ${formatCharCount(MAX_TEXT_CV_CHARS)} ký tự.`;
  }
  return null;
}

export function isBinaryCvFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  return BINARY_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

export function validateCvFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const isBinary = isBinaryCvFile(file);
  const isText = TEXT_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!isBinary && !isText) {
    return 'Loại tệp không được hỗ trợ. Hãy chọn tệp .pdf, .docx, .txt, .md hoặc .text.';
  }
  const mime = file.type.toLowerCase();
  if (isBinary) {
    if (!ALLOWED_BINARY_MIME_TYPES.has(mime)) {
      return 'Loại tệp không được hỗ trợ. Hãy chọn tệp .pdf, .docx, .txt, .md hoặc .text.';
    }
    if (file.size > MAX_BINARY_CV_FILE_BYTES) {
      return 'Tệp CV quá lớn (tối đa 5 MB cho PDF/DOCX).';
    }
    return null;
  }
  if (!ALLOWED_TEXT_MIME_TYPES.has(mime)) {
    return 'Loại tệp không được hỗ trợ. Hãy chọn tệp .pdf, .docx, .txt, .md hoặc .text.';
  }
  if (file.size > MAX_BINARY_CV_FILE_BYTES) {
    return 'Tệp CV quá lớn (tối đa 5 MB).';
  }
  return null;
}
