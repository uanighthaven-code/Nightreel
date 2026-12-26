import { useEffect, useRef } from 'react';
import { playFocusCue } from '../utils/audioCues';

interface GamepadNavOptions {
  enabled?: boolean;
  audioCuesEnabled: boolean;
  onBack?: () => void;
}

function getFocusableElements(): HTMLElement[] {
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  );
  return nodes.filter((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && window.getComputedStyle(el).visibility !== 'hidden';
  });
}

function moveSpatialFocus(direction: 'up' | 'down' | 'left' | 'right', audioCuesEnabled: boolean): void {
  const focusables = getFocusableElements();
  if (focusables.length === 0) return;
  const active = document.activeElement as HTMLElement | null;
  if (!active || !focusables.includes(active)) {
    focusables[0].focus();
    playFocusCue('tick', audioCuesEnabled);
    return;
  }

  const rect = active.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of focusables) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    if (direction === 'right' && dx <= 6) continue;
    if (direction === 'left' && dx >= -6) continue;
    if (direction === 'down' && dy <= 6) continue;
    if (direction === 'up' && dy >= -6) continue;

    const primary = direction === 'left' || direction === 'right' ? Math.abs(dx) : Math.abs(dy);
    const ortho = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
    const score = primary + ortho * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) {
    best.focus();
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    playFocusCue('tick', audioCuesEnabled);
  }
}

export function useGamepadNav({ enabled = true, audioCuesEnabled, onBack }: GamepadNavOptions): void {
  const lastMoveRef = useRef<number>(0);
  const lastBtnRef = useRef<Record<string, boolean>>({});
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !navigator.getGamepads) return;

    let raf = 0;
    const tick = () => {
      const pads = navigator.getGamepads();
      const pad = pads.find((p) => p && p.connected);
      if (pad) {
        const now = performance.now();
        const ax = pad.axes[0] || 0;
        const ay = pad.axes[1] || 0;
        const dir: 'up' | 'down' | 'left' | 'right' | null =
          pad.buttons[12]?.pressed || ay < -0.65
            ? 'up'
            : pad.buttons[13]?.pressed || ay > 0.65
            ? 'down'
            : pad.buttons[14]?.pressed || ax < -0.65
            ? 'left'
            : pad.buttons[15]?.pressed || ax > 0.65
            ? 'right'
            : null;

        if (dir && now - lastMoveRef.current > 180) {
          lastMoveRef.current = now;
          moveSpatialFocus(dir, audioCuesEnabled);
        }

        const aPressed = Boolean(pad.buttons[0]?.pressed);
        if (aPressed && !lastBtnRef.current.a) {
          const active = document.activeElement as HTMLElement | null;
          if (active && typeof active.click === 'function') {
            active.click();
            playFocusCue('select', audioCuesEnabled);
          }
        }
        lastBtnRef.current.a = aPressed;

        const bPressed = Boolean(pad.buttons[1]?.pressed);
        if (bPressed && !lastBtnRef.current.b) {
          onBackRef.current?.();
          playFocusCue('back', audioCuesEnabled);
        }
        lastBtnRef.current.b = bPressed;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled, audioCuesEnabled]);
}
