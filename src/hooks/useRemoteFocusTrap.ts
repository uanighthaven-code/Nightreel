import { useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"]):not(.sr-only)',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getVisibleFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

function findSpatialNext(
  candidates: HTMLElement[],
  current: HTMLElement,
  dir: 'up' | 'down' | 'left' | 'right'
): HTMLElement | null {
  const cRect = current.getBoundingClientRect();
  const cx = cRect.left + cRect.width / 2;
  const cy = cRect.top + cRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2;
    const ey = r.top + r.height / 2;
    const dx = ex - cx;
    const dy = ey - cy;

    const isHorizontal = dir === 'left' || dir === 'right';
    if (dir === 'right' && dx <= 8) continue;
    if (dir === 'left' && dx >= -8) continue;
    if (dir === 'down' && dy <= 8) continue;
    if (dir === 'up' && dy >= -8) continue;

    // Slight overlap bonus so items sharing the same row/column feel sticky
    const primary = isHorizontal ? Math.abs(dx) : Math.abs(dy);
    const ortho = isHorizontal ? Math.abs(dy) : Math.abs(dx);
    const orthoWeight = ortho < (isHorizontal ? Math.max(cRect.height, r.height) * 0.75 : Math.max(cRect.width, r.width) * 0.75) ? 0.65 : 2.35;
    const score = primary + ortho * orthoWeight;

    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  // Fallback linear step if spatial ray misses (e.g. wrapped rows or long scrolled dialog)
  if (!best) {
    const idx = candidates.indexOf(current);
    if (idx !== -1) {
      if (dir === 'right' || dir === 'down') {
        return candidates[Math.min(candidates.length - 1, idx + 1)] || null;
      }
      return candidates[Math.max(0, idx - 1)] || null;
    }
  }

  return best;
}

interface UseRemoteFocusTrapOptions {
  containerRef: React.RefObject<HTMLElement | null>;
  active?: boolean;
  /** Optional selector or ref for the initial focus target when mounted */
  initialSelector?: string;
}

/**
 * Enables 100% cursor-free Arrow / TV D-pad spatial navigation inside modals and overlays.
 * Leaves text editing inside INPUT / TEXTAREA natural when moving left/right unless empty/boundary.
 */
export function useRemoteFocusTrap({
  containerRef,
  active = true,
  initialSelector,
}: UseRemoteFocusTrapOptions): void {
  useEffect(() => {
    if (!active) return;
    const root = containerRef.current;
    if (!root) return;

    const focusInitTimer = window.setTimeout(() => {
      const target =
        (initialSelector ? root.querySelector<HTMLElement>(initialSelector) : null) ||
        root.querySelector<HTMLElement>('[data-tv-primary="true"]') ||
        getVisibleFocusable(root)[0];
      if (target && !root.contains(document.activeElement)) {
        target.focus({ preventScroll: true });
      }
    }, 55);

    const onKeyDown = (e: KeyboardEvent) => {
      const rootNow = containerRef.current;
      if (!rootNow) return;

      const dir =
        e.key === 'ArrowUp'
          ? 'up'
          : e.key === 'ArrowDown'
            ? 'down'
            : e.key === 'ArrowLeft'
              ? 'left'
              : e.key === 'ArrowRight'
                ? 'right'
                : null;
      if (!dir) return;

      const current = document.activeElement as HTMLElement | null;
      const tag = current?.tagName;

      // Allow normal caret editing inside text inputs/textareas on Left/Right, and option cycling in SELECT on Up/Down
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        const inputType = (current as HTMLInputElement).type;
        const isText = tag === 'TEXTAREA' || ['text', 'password', 'search', 'url', 'email', 'number'].includes(inputType);
        if (isText && (dir === 'left' || dir === 'right')) return;
        if (tag === 'TEXTAREA' && (dir === 'up' || dir === 'down')) return;
      }
      if (tag === 'SELECT' && (dir === 'up' || dir === 'down')) return;

      const candidates = getVisibleFocusable(rootNow);
      if (candidates.length === 0) return;

      if (!current || !rootNow.contains(current)) {
        e.preventDefault();
        e.stopPropagation();
        const first =
          (initialSelector ? rootNow.querySelector<HTMLElement>(initialSelector) : null) ||
          rootNow.querySelector<HTMLElement>('[data-tv-primary="true"]') ||
          candidates[0];
        first.focus({ preventScroll: true });
        first.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }

      const next = findSpatialNext(candidates, current, dir);
      if (next && next !== current) {
        e.preventDefault();
        e.stopPropagation();
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.clearTimeout(focusInitTimer);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [containerRef, active, initialSelector]);
}
