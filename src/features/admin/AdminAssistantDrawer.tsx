import { useEffect } from 'react';
import { Badge, Button } from '../../ui';

interface AdminAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
}

const SAMPLE_PROMPTS = [
  'Tóm tắt tỉ lệ duyệt thẻ KB trong 7 ngày qua',
  'Liệt kê các build job bị lỗi gần nhất',
  'Phân tích phân bố chế độ phỏng vấn theo tuần',
];

/**
 * Future-feature Admin Assistant UI preview (Plan 041 — User chốt 2026-12-07).
 * Pure UI placeholder: disabled controls, clearly marked "Sắp có", no backend wiring.
 */
export function AdminAssistantDrawer({ open, onClose }: AdminAssistantDrawerProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-assistant-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="adm-rise flex h-full w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-border bg-elevated/70 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2 id="admin-assistant-title" className="m-0 font-sans text-sm font-semibold text-fg">
              Admin Assistant
            </h2>
            <Badge tone="warn">Sắp có</Badge>
          </div>
          <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={onClose} aria-label="Close assistant">
            Close
          </Button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <div className="adm-card space-y-2 border-warn/40 bg-elevated/50 p-4">
            <p className="m-0 font-sans text-xs font-semibold text-warn">
              Tính năng tương lai — Chưa kết nối backend
            </p>
            <p className="m-0 font-sans text-xs leading-relaxed text-muted">
              Trợ lý quản trị sẽ hỗ trợ truy vấn nhanh số liệu KB, trạng thái build job và cảnh báo
              guardrail ngay trong console. Hiện tại đây là bản xem trước giao diện.
            </p>
          </div>

          <div className="space-y-2">
            <p className="m-0 font-sans text-xs font-medium uppercase tracking-wider text-muted">
              Gợi ý câu hỏi (sắp có)
            </p>
            <div className="space-y-2">
              {SAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled
                  className="flex w-full items-center justify-between border border-border bg-bg/60 px-3.5 py-2.5 text-left font-sans text-xs text-muted opacity-70"
                >
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <footer className="border-t border-border bg-elevated/40 p-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
              disabled
              aria-label="Admin assistant message"
              placeholder="Tính năng đang phát triển (sắp có)..."
              className="w-full border border-border bg-bg px-3 py-2 font-sans text-xs text-muted placeholder:text-muted/70 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <Button variant="primary" disabled className="shrink-0 px-3 py-2 text-xs">
              Send
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}
