import { useRef, useState, type ReactNode } from 'react';
import { Check, Trash2 } from 'lucide-react';

interface SwipeActionRowProps {
  children: ReactNode;
  rightLabel?: string;
  leftLabel?: string;
  rightIcon?: ReactNode;
  leftIcon?: ReactNode;
  rightTone?: 'emerald' | 'cyan';
  leftTone?: 'rose' | 'amber';
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  threshold?: number;
  className?: string;
  testId?: string;
}

export function SwipeActionRow({
  children,
  rightLabel = 'Done',
  leftLabel = 'Remove',
  rightIcon,
  leftIcon,
  rightTone = 'emerald',
  leftTone = 'rose',
  onSwipeRight,
  onSwipeLeft,
  threshold = 88,
  className = '',
  testId,
}: SwipeActionRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [swiping, setSwiping] = useState(false);

  const startRef = useRef<{ x: number; y: number; locked: 'none' | 'h' | 'v' } | null>(null);
  const committedRef = useRef(false);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onSwipeRight && !onSwipeLeft) return;
    // Do not intercept clicks on interactive buttons/selects inside the row
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, textarea')) return;

    committedRef.current = false;
    startRef.current = { x: e.clientX, y: e.clientY, locked: 'none' };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (start.locked === 'none') {
      if (Math.hypot(dx, dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.4) {
        start.locked = 'h';
        setSwiping(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      } else {
        start.locked = 'v';
        return;
      }
    }

    if (start.locked !== 'h') return;

    let clamped = dx;
    if (dx > 0 && !onSwipeRight) clamped = dx * 0.15;
    if (dx < 0 && !onSwipeLeft) clamped = dx * 0.15;
    clamped = Math.max(-140, Math.min(140, clamped));
    setOffsetX(clamped);
  };

  const finishSwipe = () => {
    const start = startRef.current;
    startRef.current = null;
    if (!start || start.locked !== 'h') {
      setOffsetX(0);
      setSwiping(false);
      return;
    }

    const finalOffset = offsetX;
    setSwiping(false);
    setOffsetX(0);

    if (finalOffset >= threshold && onSwipeRight) {
      committedRef.current = true;
      onSwipeRight();
    } else if (finalOffset <= -threshold && onSwipeLeft) {
      committedRef.current = true;
      onSwipeLeft();
    }
  };

  const rightActive = offsetX >= threshold;
  const leftActive = offsetX <= -threshold;

  const rightBg = rightTone === 'cyan' ? 'bg-cyan-500/25 text-cyan-200' : 'bg-emerald-500/25 text-emerald-200';
  const leftBg = leftTone === 'amber' ? 'bg-amber-500/25 text-amber-200' : 'bg-rose-500/25 text-rose-200';

  return (
    <div
      data-testid={testId}
      className={`relative overflow-hidden rounded-xl ${className}`}
    >
      {/* Revealed directional cue background */}
      {offsetX > 6 && (
        <div
          className={`absolute inset-y-0 left-0 right-0 flex items-center justify-start px-5 gap-2 text-xs font-semibold transition-opacity ${rightBg} ${
            rightActive ? 'opacity-100' : 'opacity-75'
          }`}
          aria-hidden="true"
        >
          {rightIcon || <Check className="w-4 h-4" />}
          <span>{rightLabel}</span>
        </div>
      )}
      {offsetX < -6 && (
        <div
          className={`absolute inset-y-0 left-0 right-0 flex items-center justify-end px-5 gap-2 text-xs font-semibold transition-opacity ${leftBg} ${
            leftActive ? 'opacity-100' : 'opacity-75'
          }`}
          aria-hidden="true"
        >
          <span>{leftLabel}</span>
          {leftIcon || <Trash2 className="w-4 h-4" />}
        </div>
      )}

      <div
        className="relative bg-[#111827] will-change-transform touch-pan-y"
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: swiping ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
      >
        {children}
      </div>
    </div>
  );
}
