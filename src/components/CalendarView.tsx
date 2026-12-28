import { CalendarClock, Bell } from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import type { MediaItem, ProfileItemState, ScheduleEntry } from '../types';

interface CalendarViewProps {
  entries: ScheduleEntry[];
  loading: boolean;
  itemStates: Record<string, ProfileItemState>;
  onOpenItem: (item: MediaItem) => void;
}

export function CalendarView({ entries, loading, itemStates, onOpenItem }: CalendarViewProps) {
  const trackedEntries = entries.filter((e) => Boolean(itemStates[e.itemId]));

  const openScheduleEntry = (entry: ScheduleEntry) => {
    onOpenItem({
      id: entry.itemId,
      title: entry.title,
      type: entry.type,
      year: new Date().getFullYear(),
      runtimeMin: entry.type === 'anime' ? 24 : 45,
      rating: 0,
      genres: [entry.type === 'anime' ? 'Anime' : 'TV'],
      overview: `${entry.episodeLabel}: ${entry.episodeTitle}`,
      posterUrl: entry.posterUrl,
      cast: [],
      directors: [],
      studio: entry.network,
      triggerWarnings: [],
      sourceProvider: entry.type === 'anime' ? 'jikan' : 'tvmaze',
    });
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-semibold text-white">Release Calendar</h1>
        <p className="text-sm text-slate-400">
          Live airing schedule for TV shows and weekly anime, highlighting alerts for titles on your watchlist.
        </p>
      </div>

      {trackedEntries.length > 0 && (
        <section className="space-y-3 bg-cyan-400/5 border border-cyan-400/40 rounded-2xl p-5">
          <div className="flex items-center gap-2 text-cyan-300">
            <Bell className="w-4 h-4" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold">Upcoming alerts on your list</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {trackedEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => openScheduleEntry(entry)}
                className="flex items-center gap-3 p-2.5 rounded-xl bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400 text-left"
              >
                <div className="w-12 shrink-0">
                  <MediaPoster src={entry.posterUrl} alt={entry.title} type={entry.type} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{entry.title}</p>
                  <p className="text-xs text-cyan-300 font-mono tabular-nums">{entry.episodeLabel} · {entry.airDate}</p>
                  <p className="text-xs text-slate-400 truncate">{entry.episodeTitle}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {loading ? (
        <div className="space-y-3">
          <p className="text-xs text-slate-400">Loading live TV &amp; anime schedule…</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-24 rounded-xl bg-[#111827] border border-[#1F2D45] animate-pulse" />
            ))}
          </div>
        </div>
      ) : entries.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-2">
          <CalendarClock className="w-7 h-7 text-slate-500 mx-auto" aria-hidden="true" />
          <p className="text-base font-medium text-white">No schedule items loaded right now</p>
          <p className="text-sm text-slate-400">Live schedule feeds will appear here when reachable.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {entries.map((entry) => {
            const onList = Boolean(itemStates[entry.itemId]);
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => openScheduleEntry(entry)}
                className="flex items-center gap-3.5 p-3 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-left"
              >
                <div className="w-14 shrink-0">
                  <MediaPoster src={entry.posterUrl} alt={entry.title} type={entry.type} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-display text-sm font-semibold text-white truncate">{entry.title}</p>
                  <p className="text-xs text-slate-300 font-mono tabular-nums">
                    {entry.episodeLabel} · {entry.airDate}
                    {entry.airTime ? ` ${entry.airTime}` : ''}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {entry.network || entry.type.toUpperCase()}
                    {onList ? ' · On your list' : ''}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
