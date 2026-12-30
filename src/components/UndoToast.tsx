import { Undo2, X } from 'lucide-react';
import type { UndoEntry } from '../types';

interface UndoToastProps {
  entries: UndoEntry[];
  phoneMode?: boolean;
  onUndo: (id: string) => void;
  onDismiss: (id: string) => void;
}

export function UndoToast({ entries, phoneMode = false, onUndo, onDismiss }: UndoToastProps) {
  if (entries.length === 0) return null;
  const latest = entries[entries.length - 1];

  return (
    <div
      className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-50 sm:max-w-sm bg-[#162032] border border-[#2B3D5B] rounded-xl px-4 py-3 flex items-center justify-between gap-3 ${
        phoneMode ? 'bottom-[74px]' : 'bottom-4'
      }`}
      role="status"
      aria-live="polite"
    >
      <p className="text-sm text-slate-100 truncate">{latest.message}</p>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onUndo(latest.id)}
          className="min-h-[34px] px-3 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1"
        >
          <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          Undo
        </button>
        <button
          type="button"
          onClick={() => onDismiss(latest.id)}
          aria-label="Dismiss notification"
          className="w-7 h-7 rounded-md text-slate-400 hover:text-white flex items-center justify-center"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
