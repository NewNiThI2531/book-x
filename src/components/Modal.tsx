import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  hideHeader?: boolean;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  hideHeader = false,
  children,
}: ModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 animate-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Modal'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[92dvh] sm:max-h-[90vh] flex flex-col bg-[#1C1C1E] border-t sm:border border-[#2C2C2E] rounded-t-2xl sm:rounded-lg shadow-2xl overflow-hidden animate-modal-panel pb-[env(safe-area-inset-bottom)] sm:pb-0`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* iOS Sheet Drag Indicator on Mobile */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 shrink-0">
          <div className="w-9 h-1 rounded-full bg-[#3A3A3C]" />
        </div>
        {!hideHeader && (
          <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#2C2C2E] bg-[#171719]/60 shrink-0">
            <div className="min-w-0">
              {title && (
                <h2 className="text-base font-semibold text-[#F5F5F7] tracking-tight truncate">
                  {title}
                </h2>
              )}
              {subtitle && <p className="text-xs text-[#98989D] mt-0.5">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#98989D] hover:text-[#F5F5F7] hover:bg-[#222225] transition-colors cursor-pointer"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
