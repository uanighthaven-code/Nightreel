import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Download,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  Shuffle,
  Trash2,
} from 'lucide-react';
import {
  compactMediaItemForStorage,
  fetchCuratedListItems,
  fetchCuratedLists,
} from '../lib/catalog';
import { createId } from '../utils/backup';
import { MediaCard } from './MediaCard';
import { PhonePosterCard } from './PhonePosterCard';
import type {
  CuratedListSummary,
  ImportedList,
  MediaItem,
  MediaType,
  ProfileItemState,
} from '../types';

type ListsFilterTab = 'All' | 'All-Time' | 'Movies' | 'Series & Anime' | 'Mood & Genre' | 'My Lists';
type ListSort = 'rank' | 'rating' | 'newest' | 'title';

interface BrowseSelection {
  kind: 'curated' | 'imported';
  id: string;
  name: string;
  sourceLabel: string;
  description?: string;
  curatedId?: string;
  importedListId?: string;
  items: MediaItem[];
}

interface ListsViewProps {
  profileName: string;
  importedLists: ImportedList[];
  itemStates: Record<string, ProfileItemState>;
  initialBrowseListId?: string | null;
  onClearInitialBrowse?: () => void;
  onOpenImportModal: () => void;
  onAddImportedLists: (lists: ImportedList[], alsoSaveToWatchlist: boolean) => void;
  onSaveMultipleToWatchlist: (items: MediaItem[], label: string) => void;
  onRemoveImportedList: (listId: string) => void;
  onOpenItem: (item: MediaItem) => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  phoneMode?: boolean;
}

const TABS: ListsFilterTab[] = [
  'All',
  'All-Time',
  'Movies',
  'Series & Anime',
  'Mood & Genre',
  'My Lists',
];

export function ListsView({
  profileName,
  importedLists,
  itemStates,
  initialBrowseListId,
  onClearInitialBrowse,
  onOpenImportModal,
  onAddImportedLists,
  onSaveMultipleToWatchlist,
  onRemoveImportedList,
  onOpenItem,
  onPlayItem,
  onToggleWatchlist,
  phoneMode = false,
}: ListsViewProps) {
  const [curatedLists, setCuratedLists] = useState<CuratedListSummary[]>([]);
  const [loadingLists, setLoadingLists] = useState(true);
  const [activeTab, setActiveTab] = useState<ListsFilterTab>('All');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mergeSelected, setMergeSelected] = useState(false);
  const [saveToWatchlist, setSaveToWatchlist] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pullingBatch, setPullingBatch] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [browsing, setBrowsing] = useState<BrowseSelection | null>(null);
  const [loadingBrowse, setLoadingBrowse] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [listQuery, setListQuery] = useState('');
  const [listType, setListType] = useState<MediaType | 'all'>('all');
  const [listSort, setListSort] = useState<ListSort>('rank');
  const browseSeqRef = useRef(0);

  useEffect(() => {
    let alive = true;
    setLoadingLists(true);
    fetchCuratedLists()
      .then((lists) => {
        if (alive) setCuratedLists(lists);
      })
      .finally(() => {
        if (alive) setLoadingLists(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Support jumping directly into an imported list (e.g. clicking a chip in For You)
  useEffect(() => {
    if (!initialBrowseListId) return;
    const hit = importedLists.find((l) => l.id === initialBrowseListId);
    if (hit) {
      setBrowsing({
        kind: 'imported',
        id: hit.id,
        importedListId: hit.id,
        curatedId: hit.curatedId,
        name: hit.name,
        sourceLabel: hit.source === 'curated' ? 'Community List' : hit.source.toUpperCase(),
        description: hit.description,
        items: hit.items,
      });
      setListQuery('');
      setListType('all');
      setListSort('rank');
    }
    onClearInitialBrowse?.();
  }, [initialBrowseListId, importedLists, onClearInitialBrowse]);

  const isCuratedAdded = (list: CuratedListSummary) =>
    importedLists.some((l) => l.curatedId === list.id || l.name === list.name);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openCuratedBrowse = async (list: { id: string; name: string; sourceLabel: string; description?: string }) => {
    const seq = ++browseSeqRef.current;
    setLoadingBrowse(true);
    setBrowseError(null);
    setListQuery('');
    setListType('all');
    setListSort('rank');
    setBrowsing({
      kind: 'curated',
      id: list.id,
      curatedId: list.id,
      name: list.name,
      sourceLabel: list.sourceLabel,
      description: list.description,
      items: [],
    });
    try {
      const res = await fetchCuratedListItems(list.id, 40);
      if (seq !== browseSeqRef.current) return;
      if (res) {
        setBrowsing({
          kind: 'curated',
          id: list.id,
          curatedId: list.id,
          name: res.name,
          sourceLabel: res.sourceLabel || list.sourceLabel,
          description: res.description || list.description,
          items: res.items,
        });
      } else {
        const msg = `Could not load "${list.name}" right now. Try again shortly.`;
        setBrowseError(msg);
        setStatusNote(msg);
      }
    } finally {
      if (seq === browseSeqRef.current) setLoadingBrowse(false);
    }
  };

  const openImportedBrowse = (list: ImportedList) => {
    browseSeqRef.current += 1;
    setLoadingBrowse(false);
    setBrowseError(null);
    setListQuery('');
    setListType('all');
    setListSort('rank');
    setBrowsing({
      kind: 'imported',
      id: list.id,
      importedListId: list.id,
      curatedId: list.curatedId,
      name: list.name,
      sourceLabel: list.source === 'curated' ? 'Community List' : list.source.toUpperCase(),
      description: list.description,
      items: list.items,
    });
  };

  const handlePullSingle = async (list: CuratedListSummary) => {
    setBusyId(list.id);
    setStatusNote(null);
    try {
      const res = await fetchCuratedListItems(list.id, 32);
      if (!res || res.items.length === 0) {
        setStatusNote(`Could not load "${list.name}". Please try again.`);
        return;
      }
      const compacted = res.items.map(compactMediaItemForStorage);
      onAddImportedLists(
        [
          {
            id: createId('imp'),
            name: res.name,
            source: 'curated',
            curatedId: list.id,
            description: list.description,
            itemIds: compacted.map((i) => i.id),
            items: compacted,
            importedAt: new Date().toISOString(),
          },
        ],
        saveToWatchlist
      );
      setStatusNote(`Pulled "${res.name}" (${compacted.length} titles).`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePullSelected = async () => {
    if (selectedIds.length === 0) return;
    setPullingBatch(true);
    setStatusNote(null);
    try {
      const targets = curatedLists.filter((l) => selectedIds.includes(l.id));
      const fetched = await Promise.all(
        targets.map(async (t) => ({
          meta: t,
          res: await fetchCuratedListItems(t.id, 32),
        }))
      );
      const valid = fetched.filter((f) => f.res && f.res.items.length > 0);
      if (valid.length === 0) {
        setStatusNote('Could not fetch the selected lists right now. Try again shortly.');
        return;
      }

      if (mergeSelected && valid.length > 1) {
        const seen = new Set<string>();
        const mergedItems: MediaItem[] = [];
        for (const v of valid) {
          for (const it of v.res!.items) {
            if (seen.has(it.id)) continue;
            seen.add(it.id);
            mergedItems.push(compactMediaItemForStorage(it));
          }
        }
        const label =
          valid.length === 2
            ? `${valid[0].meta.name} + ${valid[1].meta.name}`
            : `${valid[0].meta.name} + ${valid.length - 1} more`;
        onAddImportedLists(
          [
            {
              id: createId('imp'),
              name: label.slice(0, 72),
              source: 'merged',
              description: `Combined from: ${valid.map((v) => v.meta.name).join(', ')}`,
              itemIds: mergedItems.map((i) => i.id),
              items: mergedItems,
              importedAt: new Date().toISOString(),
            },
          ],
          saveToWatchlist
        );
        setStatusNote(`Merged ${valid.length} lists into "${label}" (${mergedItems.length} unique titles).`);
      } else {
        const newLists: ImportedList[] = valid.map((v) => {
          const compacted = v.res!.items.map(compactMediaItemForStorage);
          return {
            id: createId('imp'),
            name: v.res!.name,
            source: 'curated',
            curatedId: v.meta.id,
            description: v.meta.description,
            itemIds: compacted.map((i) => i.id),
            items: compacted,
            importedAt: new Date().toISOString(),
          };
        });
        onAddImportedLists(newLists, saveToWatchlist);
        const total = newLists.reduce((sum, l) => sum + l.items.length, 0);
        setStatusNote(`Added ${newLists.length} list${newLists.length === 1 ? '' : 's'} (${total} titles).`);
      }
      setSelectedIds([]);
    } finally {
      setPullingBatch(false);
    }
  };

  const handleRefreshImported = async (list: ImportedList) => {
    if (!list.curatedId) return;
    setBusyId(list.id);
    setStatusNote(null);
    try {
      const res = await fetchCuratedListItems(list.curatedId, 32);
      if (!res || res.items.length === 0) {
        setStatusNote(`Could not refresh "${list.name}".`);
        return;
      }
      const compacted = res.items.map(compactMediaItemForStorage);
      onAddImportedLists(
        [
          {
            ...list,
            items: compacted,
            itemIds: compacted.map((i) => i.id),
            importedAt: new Date().toISOString(),
          },
        ],
        false
      );
      if (browsing?.importedListId === list.id) {
        setBrowsing({ ...browsing, items: compacted });
      }
      setStatusNote(`Refreshed "${list.name}" (${compacted.length} titles).`);
    } finally {
      setBusyId(null);
    }
  };

  const visibleCurated = useMemo(() => {
    if (activeTab === 'My Lists') return [];
    if (activeTab === 'All') return curatedLists;
    return curatedLists.filter((l) => l.category === activeTab);
  }, [curatedLists, activeTab]);

  const browsedFilteredItems = useMemo(() => {
    if (!browsing) return [];
    const q = listQuery.trim().toLowerCase();
    const list = browsing.items.filter((item) => {
      if (listType !== 'all' && item.type !== listType) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q)) ||
        String(item.year).includes(q)
      );
    });
    if (listSort === 'rating') return [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
    if (listSort === 'newest') return [...list].sort((a, b) => (b.year || 0) - (a.year || 0));
    if (listSort === 'title') return [...list].sort((a, b) => a.title.localeCompare(b.title));
    return list;
  }, [browsing, listQuery, listType, listSort]);

  // --- Full List Drill-In Browser ---
  if (browsing) {
    const alreadyAdded = browsing.curatedId
      ? importedLists.some((l) => l.curatedId === browsing.curatedId || l.name === browsing.name)
      : true;
    const matchingImported =
      importedLists.find((l) => l.id === browsing.importedListId) ||
      (browsing.curatedId ? importedLists.find((l) => l.curatedId === browsing.curatedId) : undefined);

    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                browseSeqRef.current += 1;
                setLoadingBrowse(false);
                setBrowseError(null);
                setBrowsing(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              All lists
            </button>
            <div className="space-y-1">
              <p className="text-xs text-slate-400">
                {browsing.sourceLabel} · {browsing.items.length} titles
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
                {browsing.name}
              </h1>
              {browsing.description && (
                <p className="text-sm text-slate-400 max-w-2xl">{browsing.description}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {browsing.items.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const pick =
                      browsedFilteredItems[Math.floor(Math.random() * browsedFilteredItems.length)] ||
                      browsing.items[0];
                    if (pick) onPlayItem(pick, 1, 1);
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-cyan-200 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                  Play random
                </button>
                <button
                  type="button"
                  onClick={() => onSaveMultipleToWatchlist(browsing.items, browsing.name)}
                  className="min-h-[40px] px-4 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-slate-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  Save all
                </button>
              </>
            )}

            {browsing.kind === 'curated' && browsing.curatedId && !alreadyAdded && browsing.items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const compacted = browsing.items.map(compactMediaItemForStorage);
                  onAddImportedLists(
                    [
                      {
                        id: createId('imp'),
                        name: browsing.name,
                        source: 'curated',
                        curatedId: browsing.curatedId,
                        description: browsing.description,
                        itemIds: compacted.map((i) => i.id),
                        items: compacted,
                        importedAt: new Date().toISOString(),
                      },
                    ],
                    false
                  );
                }}
                className="min-h-[40px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Boost For You
              </button>
            )}

            {matchingImported && matchingImported.curatedId && (
              <button
                type="button"
                disabled={busyId === matchingImported.id}
                onClick={() => handleRefreshImported(matchingImported)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${busyId === matchingImported.id ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </button>
            )}

            {matchingImported && (
              <button
                type="button"
                onClick={() => {
                  onRemoveImportedList(matchingImported.id);
                  if (browsing.kind === 'imported') setBrowsing(null);
                }}
                aria-label={`Remove ${browsing.name} from active lists`}
                className="min-h-[40px] px-3 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-rose-400/70 text-slate-400 hover:text-rose-300 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
        </div>

        {/* In-list search, type filter & sort */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-[#1F2D45]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search
              className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={listQuery}
              onChange={(e) => setListQuery(e.target.value)}
              placeholder="Filter inside this list…"
              className="w-full min-h-[38px] pl-9 pr-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-0.5 bg-[#111827] border border-[#1F2D45] rounded-lg">
              {(['all', 'movie', 'tv', 'anime'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setListType(t)}
                  className={`min-h-[32px] px-3 rounded-md text-xs font-medium cursor-pointer ${
                    listType === t ? 'bg-white text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t === 'all' ? 'All' : t === 'movie' ? 'Movies' : t === 'tv' ? 'TV' : 'Anime'}
                </button>
              ))}
            </div>
            <select
              aria-label="Sort list titles"
              value={listSort}
              onChange={(e) => setListSort(e.target.value as ListSort)}
              className="min-h-[36px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-200 cursor-pointer"
            >
              <option value="rank">Sort: List order</option>
              <option value="rating">Sort: Highest rated</option>
              <option value="newest">Sort: Newest</option>
              <option value="title">Sort: Title (A–Z)</option>
            </select>
          </div>
        </div>

        {loadingBrowse ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="aspect-[2/3] rounded-xl bg-[#111827] animate-pulse" />
            ))}
          </div>
        ) : browseError ? (
          <div className="p-10 rounded-2xl bg-[#111827] border border-rose-500/40 text-center space-y-3">
            <p className="text-base font-medium text-rose-200">{browseError}</p>
            {browsing.kind === 'curated' && browsing.curatedId && (
              <button
                type="button"
                onClick={() =>
                  void openCuratedBrowse({
                    id: browsing.curatedId!,
                    name: browsing.name,
                    sourceLabel: browsing.sourceLabel,
                    description: browsing.description,
                  })
                }
                className="min-h-[40px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        ) : browsedFilteredItems.length === 0 ? (
          <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-2">
            <p className="text-base font-medium text-white">No titles match that filter</p>
            <button
              type="button"
              onClick={() => {
                setListQuery('');
                setListType('all');
              }}
              className="text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        ) : phoneMode ? (
          <div className="grid grid-cols-3 gap-2.5">
            {browsedFilteredItems.map((item) => (
              <PhonePosterCard
                key={item.id}
                item={item}
                state={itemStates[item.id]}
                onOpen={onOpenItem}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-6">
            {browsedFilteredItems.map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                state={itemStates[item.id]}
                onOpen={onOpenItem}
                onPlay={(it) => onPlayItem(it, 1, 1)}
                onToggleSave={onToggleWatchlist}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- Main Lists Directory ---
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Lists
          </h1>
          <p className="text-sm text-slate-400">
            Browse top community rankings, pull from multiple lists at once, or import from IMDb, Letterboxd, Trakt &amp; TMDB.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenImportModal}
          className="min-h-[42px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Import URLs / CSV
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar border-b border-[#1F2D45]">
        {TABS.map((t) => {
          const active = activeTab === t;
          const label = t === 'My Lists' ? `My Lists (${importedLists.length})` : t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setActiveTab(t)}
              className={`min-h-[40px] px-3.5 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-cyan-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {statusNote && (
        <div className="p-3 rounded-xl bg-cyan-400/10 border border-cyan-400/40 text-cyan-100 text-xs flex items-center justify-between gap-3">
          <span>{statusNote}</span>
          <button
            type="button"
            onClick={() => setStatusNote(null)}
            className="text-cyan-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Multi-select batch action bar */}
      {selectedIds.length > 0 && activeTab !== 'My Lists' && (
        <section className="p-4 rounded-2xl bg-[#111827] border border-cyan-400/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-200">
            <span className="font-semibold text-white tabular-nums">
              {selectedIds.length} list{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            {selectedIds.length > 1 && (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={mergeSelected}
                  onChange={(e) => setMergeSelected(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
                Merge into one combined list
              </label>
            )}
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveToWatchlist}
                onChange={(e) => setSaveToWatchlist(e.target.checked)}
                className="w-4 h-4 accent-cyan-400"
              />
              Also add titles to {profileName}&apos;s Watchlist
            </label>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="min-h-[38px] px-3 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={pullingBatch}
              onClick={handlePullSelected}
              className="min-h-[38px] px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {pullingBatch ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Pulling…
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  {mergeSelected && selectedIds.length > 1
                    ? `Merge & pull (${selectedIds.length})`
                    : `Pull selected (${selectedIds.length})`}
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Community lists grid */}
      {activeTab !== 'My Lists' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {loadingLists
            ? Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-40 rounded-2xl bg-[#111827] animate-pulse" />
              ))
            : visibleCurated.map((list) => {
                const added = isCuratedAdded(list);
                const checked = selectedIds.includes(list.id);
                const busy = busyId === list.id;
                return (
                  <article
                    key={list.id}
                    className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 transition-colors ${
                      checked
                        ? 'bg-cyan-400/5 border-cyan-400/70'
                        : 'bg-[#111827] border-[#1F2D45] hover:border-cyan-400/40'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs text-cyan-300">
                          {list.sourceLabel} · {list.count} titles
                        </p>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(list.id)}
                          aria-label={`Select ${list.name} for batch import`}
                          className="w-4 h-4 accent-cyan-400 cursor-pointer mt-0.5"
                        />
                      </div>
                      <h2 className="font-display text-lg font-bold text-white leading-snug">
                        {list.name}
                      </h2>
                      <p className="text-xs text-slate-400 leading-relaxed">{list.description}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCuratedBrowse(list)}
                        className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        Browse
                      </button>
                      <button
                        type="button"
                        disabled={busy || added}
                        onClick={() => handlePullSingle(list)}
                        className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70 ${
                          added
                            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-200'
                            : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                        }`}
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : added ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Added
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            Pull
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
        </div>
      )}

      {/* My Imported Lists */}
      {(activeTab === 'My Lists' || (activeTab === 'All' && importedLists.length > 0)) && (
        <section className="space-y-4 pt-2">
          <h2 className="font-display text-xl font-semibold text-white">
            Active lists for {profileName} ({importedLists.length})
          </h2>
          {importedLists.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-3">
              <p className="text-base font-medium text-white">No imported lists yet</p>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Select one or more community rankings above, or pull from public IMDb, Letterboxd, Trakt, and TMDB lists.
              </p>
              <button
                type="button"
                onClick={onOpenImportModal}
                className="min-h-[40px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Import URLs or CSV
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {importedLists.map((list) => (
                <article
                  key={list.id}
                  className="p-5 rounded-2xl bg-[#111827] border border-[#1F2D45] flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <p className="text-xs text-cyan-300 tabular-nums">
                      {list.source.toUpperCase()} · {list.items.length} titles
                    </p>
                    <h3 className="font-display text-lg font-bold text-white leading-snug">
                      {list.name}
                    </h3>
                    {list.description && (
                      <p className="text-xs text-slate-400 line-clamp-2">{list.description}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openImportedBrowse(list)}
                      className="flex-1 min-h-[36px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      Browse
                    </button>
                    {list.curatedId && (
                      <button
                        type="button"
                        disabled={busyId === list.id}
                        onClick={() => handleRefreshImported(list)}
                        aria-label={`Refresh ${list.name}`}
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400/70 text-slate-300 hover:text-cyan-200 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${busyId === list.id ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveImportedList(list.id)}
                      aria-label={`Remove ${list.name}`}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-rose-400/70 text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
