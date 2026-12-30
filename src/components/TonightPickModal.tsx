import { useEffect, useRef, useState } from 'react';
import { Shuffle, X, Play, BookmarkPlus } from 'lucide-react';
import { filterTonightPickCandidates } from '../utils/recommendations';
import { useRemoteFocusTrap } from '../hooks/useRemoteFocusTrap';
import { MediaPoster } from './MediaPoster';
import type { MediaItem, MediaType, ProfileItemState } from '../types';

interface TonightPickModalProps {
  catalog: MediaItem[];
  itemStates: Record<string, ProfileItemState>;
  onClose: () => void;
  onPlay: (item: MediaItem) => void;
  onSaveHighPriority: (item: MediaItem) => void;
}

export function TonightPickModal({
  catalog,
  itemStates,
  onClose,
  onPlay,
  onSaveHighPriority,
}: TonightPickModalProps) {
  const [mood, setMood] = useState('');
  const [maxRuntime, setMaxRuntime] = useState(0);
  const [type, setType] = useState<MediaType | 'all'>('all');
  const [unwatchedOnly, setUnwatchedOnly] = useState(true);
  const [spinning, setSpinning] = useState(false);
  const [picked, setPicked] = useState<MediaItem | null>(null);
  const [emptyMsg, setEmptyMsg] = useState('');
  const modalRef = useRef<HTMLDivElement>(null);
  const spinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) {
        window.clearInterval(spinTimerRef.current);
      }
    };
  }, []);

  useRemoteFocusTrap({
    containerRef: modalRef,
    active: true,
    initialSelector: '[data-tv-primary="true"]',
  });

  const spin = () => {
    if (spinTimerRef.current !== null) {
      window.clearInterval(spinTimerRef.current);
      spinTimerRef.current = null;
    }
    const candidates = filterTonightPickCandidates(catalog, itemStates, {
      mood,
      maxRuntimeMin: maxRuntime,
      type,
      unwatchedOnly,
    });
    if (candidates.length === 0) {
      setSpinning(false);
      setPicked(null);
      setEmptyMsg('No titles match those filters. Try clearing the mood or widening max runtime.');
      return;
    }
    setEmptyMsg('');
    setSpinning(true);
    let step = 0;
    const totalSteps = 8;
    spinTimerRef.current = window.setInterval(() => {
      const next = candidates[Math.floor(Math.random() * candidates.length)];
      setPicked(next);
      step += 1;
      if (step >= totalSteps) {
        if (spinTimerRef.current !== null) {
          window.clearInterval(spinTimerRef.current);
          spinTimerRef.current = null;
        }
        setSpinning(false);
      }
    }, 90);
  };

  return (
    <div
      ref={modalRef}
      className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tonight's Pick spinner"
    >
      <div className="w-full max-w-xl bg-[#0D1322] border border-[#1F2D45] rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold text-white">Tonight&apos;s Pick</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Tonight's Pick"
            className="w-9 h-9 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-300 flex items-center justify-center hover:border-cyan-400"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="pick-mood" className="block text-xs text-slate-400 mb-1">Mood or genre keyword</label>
            <input
              id="pick-mood"
              type="text"
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              placeholder="e.g. sci-fi, comedy, mystery"
              className="w-full min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="pick-runtime" className="block text-xs text-slate-400 mb-1">Max runtime</label>
            <select
              id="pick-runtime"
              value={String(maxRuntime)}
              onChange={(e) => setMaxRuntime(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            >
              <option value="0">Any length</option>
              <option value="30">Under 30 min</option>
              <option value="60">Under 60 min</option>
              <option value="110">Under 110 min</option>
              <option value="150">Under 150 min</option>
            </select>
          </div>
          <div>
            <label htmlFor="pick-type" className="block text-xs text-slate-400 mb-1">Format</label>
            <select
              id="pick-type"
              value={type}
              onChange={(e) => setType(e.target.value as MediaType | 'all')}
              className="w-full min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            >
              <option value="all">Movies, TV &amp; Anime</option>
              <option value="movie">Movies only</option>
              <option value="tv">TV shows only</option>
              <option value="anime">Anime only</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-200 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={unwatchedOnly}
              onChange={(e) => setUnwatchedOnly(e.target.checked)}
              className="accent-cyan-400"
            />
            Unwatched only
          </label>
        </div>

        <button
          type="button"
          data-tv-primary="true"
          onClick={spin}
          disabled={spinning}
          className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center justify-center gap-2 disabled:opacity-70 cursor-pointer focus:outline-none focus:ring-[3px] focus:ring-white focus:ring-offset-2 focus:ring-offset-[#0D1322]"
        >
          <Shuffle className="w-4 h-4" aria-hidden="true" />
          {spinning ? 'Picking…' : picked ? 'Spin again' : "Spin Tonight's Pick"}
        </button>

        {emptyMsg && <p className="text-sm text-amber-300">{emptyMsg}</p>}

        {picked && (
          <div className="flex gap-4 p-4 rounded-xl bg-[#111827] border border-cyan-400/50">
            <div className="w-24 shrink-0">
              <MediaPoster src={picked.posterUrl} alt={picked.title} type={picked.type} />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="font-display text-xl font-semibold text-white">{picked.title}</h3>
              <p className="text-xs text-slate-400 tabular-nums">
                {picked.type.toUpperCase()} · {picked.year} · {picked.runtimeMin} min
                {picked.rating > 0 ? ` · ${picked.rating.toFixed(1)}/10` : ''}
              </p>
              <p className="text-xs text-slate-300 line-clamp-2">{picked.overview}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onPlay(picked)}
                  className="min-h-[38px] px-4 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  Watch now
                </button>
                <button
                  type="button"
                  onClick={() => onSaveHighPriority(picked)}
                  className="min-h-[38px] px-3.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-200 text-xs flex items-center gap-1.5 hover:border-cyan-400/70"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Save high priority
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
