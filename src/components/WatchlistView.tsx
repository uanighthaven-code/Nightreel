import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import type {
  Collection,
  MediaItem,
  Profile,
  ProfileItemState,
  WatchPriority,
  WatchStatus,
} from '../types';

type WatchlistSort = 'priority' | 'rating' | 'newest' | 'title';

interface WatchlistViewProps {
  profile: Profile;
  otherProfiles: Profile[];
  itemStates: Record<string, ProfileItemState>;
  collections: Collection[];
  catalog: MediaItem[];
  onOpenItem: (item: MediaItem) => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onUpdatePriority: (item: MediaItem, priority: WatchPriority) => void;
  onUpdateStatus: (item: MediaItem, status: WatchStatus) => void;
  onRemoveItem: (itemId: string, title: string) => void;
  onClearCompleted: () => void;
  onCreateCollection: (name: string) => void;
  onDeleteCollection: (collectionId: string, name: string) => void;
  onCopyListToProfile: (targetProfileId: string) => void;
  onOpenImportList: () => void;
}

const STATUS_TABS: Array<{ id: WatchStatus; label: string }> = [
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'watching', label: 'Watching' },
  { id: 'completed', label: 'Completed' },
  { id: 'dismissed', label: 'Dismissed' },
];

const PRIORITY_OPTIONS: Array<{ id: WatchPriority; label: string }> = [
  { id: 'high', label: 'High' },
  { id: 'normal', label: 'Normal' },
  { id: 'someday', label: 'Someday' },
];

const PRIORITY_RANK: Record<WatchPriority, number> = { high: 0, normal: 1, someday: 2 };

export function WatchlistView({
  otherProfiles,
  itemStates,
  collections,
  catalog,
  onOpenItem,
  onPlayItem,
  onUpdatePriority,
  onUpdateStatus,
  onRemoveItem,
  onClearCompleted,
  onCreateCollection,
  onDeleteCollection,
  onCopyListToProfile,
  onOpenImportList,
}: WatchlistViewProps) {
  const [statusTab, setStatusTab] = useState<WatchStatus>('watchlist');
  const [vibeFilter, setVibeFilter] = useState('all');
  const [sortBy, setSortBy] = useState<WatchlistSort>('priority');
  const [newColName, setNewColName] = useState('');
  const [copyTargetId, setCopyTargetId] = useState(otherProfiles[0]?.id || '');
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);

  useEffect(() => {
    if (otherProfiles.length > 0 && !otherProfiles.some((p) => p.id === copyTargetId)) {
      setCopyTargetId(otherProfiles[0].id);
    }
  }, [otherProfiles, copyTargetId]);

  const allItems = Object.values(itemStates);
  const allVibes = Array.from(new Set(allItems.flatMap((i) => i.vibeTags || []))).sort();
  const completedCount = allItems.filter((i) => i.status === 'completed').length;

  const filtered = useMemo(() => {
    const list = allItems
      .filter((i) => i.status === statusTab)
      .filter((i) => vibeFilter === 'all' || (i.vibeTags || []).includes(vibeFilter));

    return [...list].sort((a, b) => {
      if (sortBy === 'rating') {
        const ra = a.rating ?? a.ratingAvg ?? 0;
        const rb = b.rating ?? b.ratingAvg ?? 0;
        return rb - ra;
      }
      if (sortBy === 'newest') {
        return (b.year || 0) - (a.year || 0);
      }
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      const pr = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pr !== 0) return pr;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [allItems, statusTab, vibeFilter, sortBy]);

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

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Watchlist
          </h1>
          <p className="text-sm text-slate-400">
            Reorder priority right inline, sort by rating or year, or import lists from IMDb, Letterboxd &amp; TMDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenImportList}
            className="min-h-[42px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Import list
          </button>

          {otherProfiles.length > 0 && (
            <>
              <select
                aria-label="Select profile to copy watchlist to"
                value={copyTargetId}
                onChange={(e) => setCopyTargetId(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
              >
                {otherProfiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => copyTargetId && onCopyListToProfile(copyTargetId)}
                className="min-h-[42px] px-4 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-cyan-300 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy list
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tabs + Sort + Vibe Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-xl overflow-x-auto no-scrollbar">
          {STATUS_TABS.map((t) => {
            const count = allItems.filter((i) => i.status === t.id).length;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setStatusTab(t.id);
                  setConfirmClearCompleted(false);
                }}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap tabular-nums cursor-pointer ${
                  statusTab === t.id
                    ? 'bg-white text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sort watchlist"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as WatchlistSort)}
            className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-200 cursor-pointer"
          >
            <option value="priority">Sort: Priority</option>
            <option value="rating">Sort: Highest rated</option>
            <option value="newest">Sort: Newest</option>
            <option value="title">Sort: Title (A–Z)</option>
          </select>

          {allVibes.length > 0 && (
            <select
              aria-label="Filter by vibe tag"
              value={vibeFilter}
              onChange={(e) => setVibeFilter(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-200 cursor-pointer"
            >
              <option value="all">All vibes</option>
              {allVibes.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          )}

          {statusTab === 'completed' && completedCount > 0 && (
            confirmClearCompleted ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearCompleted();
                    setConfirmClearCompleted(false);
                  }}
                  className="min-h-[38px] px-3 rounded-lg bg-rose-500/20 border border-rose-400 text-rose-200 text-xs font-semibold cursor-pointer"
                >
                  Confirm clear ({completedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearCompleted(false)}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-300 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearCompleted(true)}
                className="min-h-[38px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-rose-400/70 text-xs text-slate-300 hover:text-rose-200 cursor-pointer"
              >
                Clear completed
              </button>
            )
          )}
        </div>
      </div>

      {/* Watchlist Rows */}
      {filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-3">
          <p className="text-base font-medium text-white">No titles in {statusTab}</p>
          <p className="text-sm text-slate-400">
            Save titles from Discover, or import a public IMDb, Letterboxd, or community top list.
          </p>
          <button
            type="button"
            onClick={onOpenImportList}
            className="min-h-[40px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Import a list
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#1F2D45] border-y border-[#1F2D45]">
          {filtered.map((st) => {
            const media = toMedia(st);
            return (
              <div
                key={st.itemId}
                className="flex flex-col sm:flex-row sm:items-center gap-3.5 py-3.5"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onOpenItem(media)}
                    className="w-12 shrink-0 cursor-pointer"
                    aria-label={`Open ${st.title}`}
                  >
                    <MediaPoster src={st.posterUrl} alt={st.title} type={st.type} />
                  </button>
                  <div className="min-w-0 flex-1 space-y-1">
                    <button
                      type="button"
                      onClick={() => onOpenItem(media)}
                      className="font-display text-base font-semibold text-white hover:text-cyan-200 truncate block w-full text-left cursor-pointer"
                    >
                      {st.title}
                    </button>
                    <p className="text-xs text-slate-400 tabular-nums truncate">
                      {st.type.toUpperCase()}
                      {st.year ? ` · ${st.year}` : ''}
                      {st.rating ? ` · Rated ${st.rating}/10` : st.ratingAvg ? ` · ${st.ratingAvg.toFixed(1)}/10` : ''}
                      {st.vibeTags?.length ? ` · ${st.vibeTags.join(', ')}` : ''}
                    </p>
                  </div>
                </div>

                {/* Inline priority switcher + quick status + Play */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(statusTab === 'watchlist' || statusTab === 'watching') && (
                    <div
                      className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#111827] border border-[#1F2D45]"
                      role="group"
                      aria-label={`Priority for ${st.title}`}
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onUpdatePriority(media, p.id)}
                          aria-pressed={st.priority === p.id}
                          className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-medium cursor-pointer ${
                            st.priority === p.id
                              ? p.id === 'high'
                                ? 'bg-amber-400/20 text-amber-200'
                                : 'bg-[#1E293B] text-cyan-200'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onPlayItem(media, st.lastSeason || 1, st.lastEpisode || 1)}
                    className="min-h-[36px] px-3.5 rounded-lg bg-white text-slate-950 font-semibold text-xs hover:bg-cyan-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    Watch
                  </button>

                  {statusTab === 'watchlist' || statusTab === 'watching' ? (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(media, 'completed')}
                      title="Mark completed"
                      aria-label={`Mark ${st.title} completed`}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-emerald-400/70 text-slate-300 hover:text-emerald-300 cursor-pointer"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(media, 'watchlist')}
                      title="Move back to Watchlist"
                      aria-label={`Move ${st.title} back to Watchlist`}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-slate-300 hover:text-cyan-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onRemoveItem(st.itemId, st.title)}
                    aria-label={`Remove ${st.title}`}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-rose-400/70 text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Collections */}
      <section className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-white">Custom collections</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newColName.trim()) return;
              onCreateCollection(newColName.trim());
              setNewColName('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="e.g. Friday Sci-Fi"
              className="min-h-[38px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
            />
            <button
              type="submit"
              className="min-h-[38px] px-3.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Create
            </button>
          </form>
        </div>

        {collections.length === 0 ? (
          <p className="text-sm text-slate-400">
            No custom collections yet. Group favorites like &ldquo;Rainy Sundays&rdquo; or &ldquo;Co-op Anime&rdquo;.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {collections.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl bg-[#111827] border border-[#1F2D45] flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-display text-base font-semibold text-white">{c.name}</p>
                  <p className="text-xs text-slate-400 tabular-nums">{c.itemIds.length} titles</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteCollection(c.id, c.name)}
                  aria-label={`Delete collection ${c.name}`}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
