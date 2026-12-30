import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  phoneMode?: boolean;
}

export function OfflineIndicator({ phoneMode = false }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      className={`fixed left-4 right-4 sm:left-4 sm:right-auto z-40 flex items-center gap-2 rounded-xl bg-amber-950/95 border border-amber-500/60 px-3.5 py-2.5 text-xs font-medium text-amber-100 ${
        phoneMode ? 'bottom-[74px]' : 'bottom-4'
      }`}
      role="status"
      aria-live="polite"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
      <span>Offline Mode — showing cached data</span>
    </div>
  );
}
