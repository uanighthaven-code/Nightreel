import { useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'row' | 'compact';
  className?: string;
}

export function PWAInstallButton({ variant = 'row', className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS) return null;

  const trigger = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const label = isInstallable ? 'Install NightReel' : 'Add to Home Screen';

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={trigger}
          className={`min-h-[40px] px-3 rounded-lg bg-cyan-400/15 border border-cyan-400/50 text-cyan-200 hover:bg-cyan-400/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={trigger}
          className={`w-full min-h-[52px] px-4 rounded-xl bg-cyan-400/12 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-400/18 flex items-center justify-between gap-3 text-left cursor-pointer ${className}`}
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-cyan-400/20 text-cyan-300 flex items-center justify-center shrink-0">
              <Download className="w-4.5 h-4.5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-white">{label}</span>
              <span className="block text-xs text-slate-400 truncate">
                {isInstallable ? 'Launch fullscreen from your home screen' : '2 quick taps in Safari'}
              </span>
            </span>
          </span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4 nr-fade-enter"
          role="dialog"
          aria-modal="true"
          aria-label="Add NightReel to Home Screen"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-[#0D1322] border-t sm:border border-[#1F2D45] rounded-t-3xl sm:rounded-2xl p-6 pb-safe space-y-5 nr-sheet-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-semibold text-white">Install on iPhone</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install guide"
                className="w-11 h-11 rounded-xl bg-[#111827] border border-[#1F2D45] text-slate-300 flex items-center justify-center"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-200">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-[#111827] border border-[#1F2D45]">
                <Share className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-white">1. Tap Share in Safari</p>
                  <p className="text-xs text-slate-400 mt-0.5">Look for the square-with-arrow icon along the bottom toolbar.</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-xl bg-[#111827] border border-[#1F2D45]">
                <PlusSquare className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-white">2. Tap Add to Home Screen</p>
                  <p className="text-xs text-slate-400 mt-0.5">Confirm the name “NightReel” and tap Add in the top corner.</p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[48px] rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
