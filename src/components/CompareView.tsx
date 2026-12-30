import { useEffect, useMemo, useState } from 'react';
import { Copy, Play, RefreshCw, Shuffle, Users } from 'lucide-react';
import { compareProfiles } from '../utils/stats';
import { MediaPoster } from './MediaPoster';
import type { MediaItem, Profile, ProfileItemState } from '../types';

interface CompareViewProps {
  activeProfile: Profile;
  allProfiles: Profile[];
  itemsByProfile: Record<string, Record<string, ProfileItemState>>;
  catalog: MediaItem[];
  onOpenItem: (item: MediaItem) => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onCopyItemToActive: (state: ProfileItemState) => void;
  onOpenProfileModal: () => void;
}

export function CompareView({
  activeProfile,
  allProfiles,
  itemsByProfile,
  catalog,
  onOpenItem,
  onPlayItem,
  onCopyItemToActive,
  onOpenProfileModal,
}: CompareViewProps) {
  const others = allProfiles.filter((p) => p.id !== activeProfile.id);
  const [otherId, setOtherId] = useState(others[0]?.id || '');
  const [pickedState, setPickedState] = useState<{ state: ProfileItemState; source: string } | null>(null);

  useEffect(() => {
    setPickedState(null);
  }, [activeProfile.id]);

  const targetProfile = others.find((p) => p.id === otherId) || others[0];

  const statesA = itemsByProfile[activeProfile.id] || {};
  const statesB = targetProfile ? itemsByProfile[targetProfile.id] || {} : {};

  const cmp = useMemo(() => compareProfiles(statesA, statesB), [statesA, statesB]);

  const matchPercent = useMemo(() => {
    const aKeys = Object.keys(statesA);
    const bKeys = Object.keys(statesB);
    if (aKeys.length === 0 || bKeys.length === 0) return null;
    const union = new Set([...aKeys, ...bKeys]);
    const overlap = cmp.bothWant.length + cmp.bothSeen.length;
    const genresA = new Set(Object.values(statesA).flatMap((s) => s.genres || []));
    const genresB = new Set(Object.values(statesB).flatMap((s) => s.genres || []));
    let sharedGenres = 0;
    for (const g of genresA) if (genresB.has(g)) sharedGenres += 1;
    const genreRatio = genresA.size + genresB.size > 0
      ? (sharedGenres * 2) / (genresA.size + genresB.size)
      : 0;
    const titleRatio = union.size > 0 ? overlap / union.size : 0;
    return Math.min(99, Math.round((titleRatio * 0.6 + genreRatio * 0.4) * 100));
  }, [statesA, statesB, cmp.bothWant.length, cmp.bothSeen.length]);

  if (!targetProfile) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-white">Compare Profiles</h1>
          <p className="text-sm text-slate-400">See what both of you want to watch vs. what you already saw.</p>
        </div>
        <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-4">
          <Users className="w-8 h-8 text-cyan-400 mx-auto" aria-hidden="true" />
          <p className="text-base font-medium text-white">Add a second profile to compare lists</p>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Create another profile inside this room so you can spot overlapping movie-night picks right away.
          </p>
          <button
            type="button"
            onClick={onOpenProfileModal}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Create second profile
          </button>
        </div>
      </div>
    );
  }

  const toMedia = (s: ProfileItemState): MediaItem =>
    catalog.find((c) => c.id === s.itemId) || {
      id: s.itemId,
      title: s.title,
      type: s.type,
      year: s.year || 2024,
      runtimeMin: s.runtimeMin || 45,
      rating: s.ratingAvg || 0,
      genres: s.genres || [],
      overview: '',
      posterUrl: s.posterUrl,
      cast: [],
      directors: [],
      triggerWarnings: [],
      tmdbId: s.tmdbId,
      imdbId: s.imdbId,
      sourceProvider: 'custom',
    };

  const handlePickShared = () => {
    const sharedPool = cmp.bothWant;
    const combinedPool = [...cmp.bothWant, ...cmp.onlyA, ...cmp.onlyB].filter(
      (s) => s.status === 'watchlist' || s.status === 'watching'
    );
    const pool = sharedPool.length > 0 ? sharedPool : combinedPool;
    if (pool.length === 0) return;

    const candidates =
      pickedState && pool.length > 1
        ? pool.filter((s) => s.itemId !== pickedState.state.itemId)
        : pool;
    const choice = candidates[Math.floor(Math.random() * candidates.length)];
    setPickedState({
      state: choice,
      source:
        sharedPool.length > 0
          ? 'Both of you want to watch this'
          : 'From your combined watchlists',
    });
  };

  const hasAnyWatchable =
    cmp.bothWant.length > 0 ||
    [...cmp.onlyA, ...cmp.onlyB].some((s) => s.status === 'watchlist' || s.status === 'watching');

  const renderSection = (
    title: string,
    list: ProfileItemState[],
    options?: { allowCopy?: boolean; highlight?: boolean }
  ) => (
    <section
      className={`space-y-3 rounded-2xl p-5 border ${
        options?.highlight && list.length > 0
          ? 'bg-cyan-400/5 border-cyan-400/50'
          : 'bg-[#111827] border-[#1F2D45]'
      }`}
    >
      <h2 className="font-display text-lg font-semibold text-white tabular-nums">
        {title} ({list.length})
      </h2>
      {list.length === 0 ? (
        <p className="text-xs text-slate-400">No titles in this bucket yet.</p>
      ) : (
        <div className="space-y-2">
          {list.map((st) => {
            const media = toMedia(st);
            return (
              <div
                key={st.itemId}
                className="flex items-center gap-3 p-2 rounded-xl bg-[#0A0F1A] border border-[#1F2D45]"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem(media)}
                  className="w-10 shrink-0 cursor-pointer"
                  aria-label={`Open ${st.title}`}
                >
                  <MediaPoster src={st.posterUrl} alt={st.title} type={st.type} />
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onOpenItem(media)}
                    className="text-sm font-medium text-white hover:text-cyan-200 truncate block w-full text-left cursor-pointer"
                  >
                    {st.title}
                  </button>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {st.type.toUpperCase()} · {st.year || '—'}
                    {st.rating ? ` · Rated ${st.rating}/10` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPlayItem(media, st.lastSeason || 1, st.lastEpisode || 1)}
                    aria-label={`Play ${st.title}`}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white hover:bg-cyan-200 text-slate-950 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    Play
                  </button>
                  {options?.allowCopy && (
                    <button
                      type="button"
                      onClick={() => onCopyItemToActive(st)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs text-cyan-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      Add
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Compare Profiles
          </h1>
          <p className="text-sm text-slate-400">
            Comparing <span className="text-slate-100 font-medium">{activeProfile.name}</span> with{' '}
            <span className="text-cyan-300 font-medium">{targetProfile.name}</span>
            {matchPercent !== null ? (
              <>
                {' '}·{' '}
                <span className="font-mono text-emerald-300 font-semibold tabular-nums">
                  {matchPercent}% taste match
                </span>
              </>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasAnyWatchable && (
            <button
              type="button"
              onClick={handlePickShared}
              className="min-h-[42px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Shuffle className="w-4 h-4" aria-hidden="true" />
              Pick from both lists
            </button>
          )}
          <select
            aria-label="Choose profile to compare with"
            value={targetProfile.id}
            onChange={(e) => {
              setOtherId(e.target.value);
              setPickedState(null);
            }}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] text-sm text-slate-100 cursor-pointer"
          >
            {others.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Movie Night Shared Pick Spotlight */}
      {pickedState && (
        <section className="p-5 rounded-2xl bg-[#111827] border border-cyan-400/60 flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="w-20 shrink-0">
            <MediaPoster
              src={pickedState.state.posterUrl}
              alt={pickedState.state.title}
              type={pickedState.state.type}
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs font-semibold text-cyan-300">
              Tonight&apos;s pick · {pickedState.source}
            </p>
            <h2 className="font-display text-2xl font-bold text-white leading-tight">
              {pickedState.state.title}
            </h2>
            <p className="text-xs text-slate-400 tabular-nums">
              {pickedState.state.type.toUpperCase()}
              {pickedState.state.year ? ` · ${pickedState.state.year}` : ''}
              {pickedState.state.genres?.length ? ` · ${pickedState.state.genres.slice(0, 3).join(', ')}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const media = toMedia(pickedState.state);
                onPlayItem(media, pickedState.state.lastSeason || 1, pickedState.state.lastEpisode || 1);
              }}
              className="min-h-[42px] px-5 rounded-xl bg-white hover:bg-cyan-200 text-slate-950 font-semibold text-sm flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              Play now
            </button>
            <button
              type="button"
              onClick={handlePickShared}
              className="min-h-[42px] px-4 rounded-xl bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400/70 text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Spin again
            </button>
          </div>
        </section>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {renderSection('Both want to watch', cmp.bothWant, { highlight: true })}
        {renderSection('Both already saw', cmp.bothSeen)}
        {renderSection(`Only ${activeProfile.name}`, cmp.onlyA)}
        {renderSection(`Only ${targetProfile.name}`, cmp.onlyB, { allowCopy: true })}
      </div>
    </div>
  );
}
