import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { PhonePosterCard } from './PhonePosterCard';
import { searchCatalog } from '../lib/catalog';
import type { MediaItem, ProfileItemState } from '../types';

interface PhoneSearchSheetProps {
  open: boolean;
  catalog: MediaItem[];
  itemStates: Record<string, ProfileItemState>;
  onClose: () => void;
  onOpenItem: (item: MediaItem) => void;
}

export function PhoneSearchSheet({
  open,
  catalog,
  itemStates,
  onClose,
  onOpenItem,
}: PhoneSearchSheetProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MediaItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const seqRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 120);
      return () => window.clearTimeout(timer);
    }
    setQuery('');
    setResults(null);
    setSearching(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    const seq = ++seqRef.current;
    if (q.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearching(true);
      searchCatalog(q, 'all')
        .then((res) => {
          if (seqRef.current === seq) setResults(res);
        })
        .finally(() => {
          if (seqRef.current === seq) setSearching(false);
        });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  const items = results ?? catalog.slice(0, 12);

  return (
    <BottomSheet
      open={open}
      title="Search"
      subtitle={searching ? 'Searching catalog…' : results ? `${results.length} results` : 'Popular right now'}
      onClose={onClose}
      maxHeightClass="max-h-[88dvh]"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Movies, TV shows, anime…"
            className="w-full min-h-[48px] pl-10 pr-10 rounded-xl bg-[#111827] border border-[#1F2D45] text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search query"
              className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400">
            No titles found for “{query}”.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2.5">
            {items.map((item) => (
              <PhonePosterCard
                key={item.id}
                item={item}
                state={itemStates[item.id]}
                onOpen={(it) => {
                  onClose();
                  onOpenItem(it);
                }}
              />
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
