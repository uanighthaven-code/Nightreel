import { useState } from 'react';
import { Copy, Play, Plus, Trash2 } from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import type { Collection, MediaItem, Profile, ProfileItemState, WatchStatus } from '../types';

interface WatchlistViewProps {
  profile: Profile;
  otherProfiles: Profile[];
  itemStates: Record<string, ProfileItemState>;
  collections: Collection[];
  catalog: MediaItem[];
  onOpenItem: (item: MediaItem) => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onRemoveItem: (itemId: string, title: string) => void;
  onCreateCollection: (name: string) => void;
  onDeleteCollection: (collectionId: string, name: string) => void;
  onCopyListToProfile: (targetProfileId: string) => void;
}

const STATUS_TABS: Array<{ id: WatchStatus; label: string }> = [
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'watching', label: 'Watching' },
  { id: 'completed', label: 'Completed' },
  { id: 'dismissed', label: 'Dismissed' },
];

const PRIORITY_RANK = { high: 0, normal: 1, someday: 2 };

export function WatchlistView({
  otherProfiles,
  itemStates,
  collections,
  catalog,
  onOpenItem,
  onPlayItem,
  onRemoveItem,
  onCreateCollection,
  onDeleteCollection,
  onCopyListToProfile,
}: WatchlistViewProps) {
  const [statusTab, setStatusTab] = useState<WatchStatus>('watchlist');
  const [vibeFilter, setVibeFilter] = useState('all');
  const [newColName, setNewColName] = useState('');
  const [copyTargetId, setCopyTargetId] = useState(otherProfiles[0]?.id || '');

  const allItems = Object.values(itemStates);
  const allVibes = Array.from(new Set(allItems.flatMap((i) => i.vibeTags || []))).sort();

  const filtered = allItems
    .filter((i) => i.status === statusTab)
    .filter((i) => vibeFilter === 'all' || (i.vibeTags || []).includes(vibeFilter))
    .sort((a, b) => {
      const pr = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pr !== 0) return pr;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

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
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-white">Watchlist</h1>
          <p className="text-sm text-slate-400">
            Ordered by your priority queue (High, Normal, Someday) with vibe-tag filtering and custom collections.
          </p>
        </div>

        {otherProfiles.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Select profile to copy watchlist to"
              value={copyTargetId}
              onChange={(e) => setCopyTargetId(e.target.value)}
              className="min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
            >
              {otherProfiles.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => copyTargetId && onCopyListToProfile(copyTargetId)}
              className="min-h-[42px] px-4 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-cyan-300 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy list to profile
            </button>
          </div>
        )}
      </div>

      {/* Tabs + Vibe Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-lg">
          {STATUS_TABS.map((t) => {
            const count = allItems.filter((i) => i.status === t.id).length;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusTab(t.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap tabular-nums ${
                  statusTab === t.id ? 'bg-[#162032] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>

        {allVibes.length > 0 && (
          <select
            aria-label="Filter by vibe tag"
            value={vibeFilter}
            onChange={(e) => setVibeFilter(e.target.value)}
            className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-200"
          >
            <option value="all">All vibes</option>
            {allVibes.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        )}
      </div>

      {/* Watchlist Rows */}
      {filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-2">
          <p className="text-base font-medium text-white">No titles in {statusTab}</p>
          <p className="text-sm text-slate-400">Open any title in Discover to queue, rate, or tag it.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((st) => {
            const media = toMedia(st);
            return (
              <div
                key={st.itemId}
                className="flex items-center gap-4 p-3 rounded-xl bg-[#111827] border border-[#1F2D45]"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem(media)}
                  className="w-12 shrink-0"
                  aria-label={`Open ${st.title}`}
                >
                  <MediaPoster src={st.posterUrl} alt={st.title} type={st.type} />
                </button>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => onOpenItem(media)}
                    className="font-display text-base font-semibold text-white hover:text-cyan-200 truncate block w-full text-left"
                  >
                    {st.title}
                  </button>
                  <p className="text-xs text-slate-400 tabular-nums truncate">
                    {st.type.toUpperCase()} · {st.priority === 'high' ? 'High priority' : st.priority === 'someday' ? 'Someday' : 'Normal'}
                    {st.rating ? ` · Rated ${st.rating}/10` : ''}
                    {st.vibeTags?.length ? ` · ${st.vibeTags.join(', ')}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPlayItem(media, st.lastSeason || 1, st.lastEpisode || 1)}
                    className="min-h-[38px] px-3.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    Watch
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(st.itemId, st.title)}
                    aria-label={`Remove ${st.title}`}
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-rose-400/70 text-slate-400 hover:text-rose-300"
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
      <section className="space-y-4 border-t border-[#1F2D45] pt-6">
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
              className="min-h-[38px] px-3.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Create
            </button>
          </form>
        </div>

        {collections.length === 0 ? (
          <p className="text-sm text-slate-400">No custom collections yet. Group favorites like &ldquo;Rainy Sundays&rdquo; or &ldquo;Co-op Anime&rdquo;.</p>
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
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-400 hover:text-rose-300"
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
