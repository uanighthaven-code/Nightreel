import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxHeightClass?: string;
  ariaLabel?: string;
  hideHeader?: boolean;
  zIndexClass?: string;
}

export function BottomSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxHeightClass = 'max-h-[90dvh]',
  ariaLabel,
  hideHeader = false,
  zIndexClass = 'z-50',
}: BottomSheetProps) {
  const [dragY, setDragY] = useState(0);
  const startYRef = useRef<number | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setDragY(0);
      startYRef.current = null;
      draggingRef.current = false;
    }
  }, [open]);

  if (!open) return null;

  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startYRef.current = e.clientY;
    draggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  };

  const onHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || startYRef.current === null) return;
    const dy = Math.max(0, e.clientY - startYRef.current);
    setDragY(dy);
  };

  const onHandlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (dragY > 84) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
    startYRef.current = null;
  };

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-end justify-center bg-black/75 nr-fade-enter`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || title || 'Sheet dialog'}
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg bg-[#0D1322] border-t border-x border-[#1F2D45] rounded-t-3xl flex flex-col overflow-hidden ${maxHeightClass} ${
          dragY === 0 ? 'nr-sheet-enter' : ''
        }`}
        style={
          dragY > 0
            ? { transform: `translate3d(0, ${dragY}px, 0)`, transition: 'none' }
            : undefined
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle zone */}
        <div
          className="pt-3 pb-1.5 flex justify-center touch-none cursor-grab active:cursor-grabbing shrink-0"
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerUp}
          onPointerCancel={onHandlePointerUp}
        >
          <span className="w-10 h-1 rounded-full bg-slate-600/90" aria-hidden="true" />
        </div>

        {!hideHeader && (title || subtitle) && (
          <div className="px-5 pb-3 pt-1 flex items-center justify-between gap-3 border-b border-[#1F2D45]/80 shrink-0">
            <div className="min-w-0">
              {title && (
                <h2 className="font-display text-lg font-semibold text-white truncate">{title}</h2>
              )}
              {subtitle && <p className="text-xs text-slate-400 truncate mt-0.5">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title || 'sheet'}`}
              className="w-11 h-11 rounded-xl bg-[#111827] border border-[#1F2D45] text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-[#1F2D45]/90 bg-[#0A0F1A]/95 px-5 py-3 pb-safe">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
