const DRAFT_PREFIX = 'mockterm.answerDraft:';

function draftKey(userId: string, sessionId: string): string {
  return `${DRAFT_PREFIX}${userId}:${sessionId}`;
}

export function readAnswerDraft(userId: string | undefined, sessionId: string | undefined): string {
  if (!userId || !sessionId) return '';
  try {
    return sessionStorage.getItem(draftKey(userId, sessionId)) ?? '';
  } catch {
    return '';
  }
}

export function writeAnswerDraft(
  userId: string | undefined,
  sessionId: string | undefined,
  text: string,
): void {
  if (!userId || !sessionId) return;
  try {
    if (text) {
      sessionStorage.setItem(draftKey(userId, sessionId), text);
    } else {
      sessionStorage.removeItem(draftKey(userId, sessionId));
    }
  } catch {
    // Storage blocked: ignore.
  }
}

export function clearAnswerDraft(userId: string | undefined, sessionId: string | undefined): void {
  if (!userId || !sessionId) return;
  try {
    sessionStorage.removeItem(draftKey(userId, sessionId));
  } catch {
    // Storage blocked: ignore.
  }
}

export function clearAllAnswerDrafts(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(DRAFT_PREFIX)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      sessionStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: ignore.
  }
}
