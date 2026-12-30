import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MediaCard } from './MediaCard';
import type { MediaItem, ProfileItemState } from '../types';

interface MediaShelfProps {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  reasonsById?: Record<string, string>;
  itemStates: Record<string, ProfileItemState>;
  ranked?: boolean;
  showHooks?: boolean;
  onOpenItem: (item: MediaItem) => void;
  onPlayItem?: (item: MediaItem, season?: number, episode?: number) => void;
  onToggleSave?: (item: MediaItem) => void;
  onSeeAll?: () => void;
  headerAction?: React.ReactNode;
}

export function MediaShelf({
  title,
  subtitle,
  items,
  reasonsById,
  itemStates,
  ranked = false,
  showHooks = true,
  onOpenItem,
  onPlayItem,
  onToggleSave,
  onSeeAll,
  headerAction,
}: MediaShelfProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  if (items.length === 0) return null;

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(420, el.clientWidth * 0.78), behavior: 'smooth' });
  };

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-0.5 min-w-0">
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-white tracking-tight truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-slate-400 truncate">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {headerAction}
          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="min-h-[38px] px-2.5 text-sm font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap cursor-pointer"
            >
              See all
            </button>
          )}
          <div className="hidden sm:flex items-center gap-1 ml-1">
            <button
              type="button"
              onClick={() => scrollByDir(-1)}
              aria-label={`Scroll ${title} left`}
              className="w-9 h-9 rounded-full bg-[#111827] hover:bg-[#162032] border border-[#1F2D45] hover:border-cyan-400/60 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByDir(1)}
              aria-label={`Scroll ${title} right`}
              className="w-9 h-9 rounded-full bg-[#111827] hover:bg-[#162032] border border-[#1F2D45] hover:border-cyan-400/60 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex gap-4 sm:gap-5 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth no-scrollbar"
      >
        {items.map((item, idx) => (
          <div
            key={item.id}
            className="w-[152px] sm:w-[172px] lg:w-[186px] shrink-0 snap-start"
          >
            <MediaCard
              item={item}
              state={itemStates[item.id]}
              reason={reasonsById?.[item.id]}
              rank={ranked ? idx + 1 : undefined}
              showHook={showHooks}
              onOpen={onOpenItem}
              onPlay={onPlayItem}
              onToggleSave={onToggleSave}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
