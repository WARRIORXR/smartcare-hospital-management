import { useEffect } from 'react';
import { X } from 'lucide-react';

const SIZE = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl' };

// In-app dialog. It closes on Escape and on a click outside the panel.
const Modal = ({ open, onClose, title, subtitle = null, size = 'sm', as: Heading = 'h2', children, footer = null }) => {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={`card flex max-h-[calc(100vh-32px)] w-full flex-col ${SIZE[size]}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <Heading className="text-base leading-6 font-semibold text-ink">{title}</Heading>
            {subtitle && <p className="mt-0.5 text-[13px] leading-[18px] text-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="shrink-0 cursor-pointer rounded-md p-1 text-faint transition-colors hover:bg-raised hover:text-ink"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">{children}</div>

        {footer && <div className="flex justify-end gap-2 border-t border-hairline px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
};

export default Modal;
