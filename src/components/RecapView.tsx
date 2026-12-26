import { useMemo, useState, useEffect } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Heart,
  Smile,
  Zap,
  Flame,
  Meh,
  BookOpen,
  BarChart3,
} from 'lucide-react';
import { buildMonthlyJournal } from '../utils/stats';
import type { WatchStats } from '../utils/stats';
import type { MediaItem, Profile, ProfileItemState } from '../types';

interface RecapViewProps {
  profile: Profile;
  stats: WatchStats;
  itemStates: Record<string, ProfileItemState>;
  catalog: MediaItem[];
  initialSection?: 'overview' | 'journal';
  onOpenItem?: (item: MediaItem) => void;
  onBack: () => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function MoodBadge({ mood }: { mood?: string }) {
  if (!mood) return null;
  const lower = mood.toLowerCase();
  const Icon = lower.includes('love')
    ? Heart
    : lower.includes('mind')
    ? Sparkles
    : lower.includes('cozy') || lower.includes('moved')
    ? Smile
    : lower.includes('thrill')
    ? Zap
    : lower.includes('meh')
    ? Meh
    : Flame;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-400/10 border border-cyan-400/30 text-[11px] font-medium text-cyan-200 whitespace-nowrap">
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      {mood}
    </span>
  );
}

export function RecapView({
  profile,
  stats,
  itemStates,
  catalog,
  initialSection = 'overview',
  onOpenItem,
  onBack,
}: RecapViewProps) {
  const now = new Date();
  const year = now.getFullYear();
  const [section, setSection] = useState<'overview' | 'journal'>(initialSection);
  const [journalYear, setJournalYear] = useState(now.getFullYear());
  const [journalMonth, setJournalMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState<number | null>(now.getDate());

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const journalDays = useMemo(
    () => buildMonthlyJournal(itemStates, journalYear, journalMonth),
    [itemStates, journalYear, journalMonth]
  );

  const byDay = useMemo(() => {
    const map = new Map<number, typeof journalDays[number]>();
    for (const d of journalDays) map.set(d.day, d);
    return map;
  }, [journalDays]);

  const daysInMonth = new Date(journalYear, journalMonth + 1, 0).getDate();
  const firstWeekday = new Date(journalYear, journalMonth, 1).getDay();
  const totalEntriesThisMonth = journalDays.reduce((acc, d) => acc + d.entries.length, 0);

  const shiftMonth = (delta: number) => {
    const d = new Date(journalYear, journalMonth + delta, 1);
    setJournalYear(d.getFullYear());
    setJournalMonth(d.getMonth());
    setSelectedDay(null);
  };

  const openEntryItem = (itemId: string) => {
    if (!onOpenItem) return;
    const found = catalog.find((c) => c.id === itemId);
    if (found) {
      onOpenItem(found);
      return;
    }
    const st = itemStates[itemId];
    if (st) {
      onOpenItem({
        id: st.itemId,
        title: st.title,
        type: st.type,
        year: st.year || year,
        runtimeMin: st.runtimeMin || 45,
        rating: st.ratingAvg || 0,
        genres: st.genres || [],
        overview: '',
        posterUrl: st.posterUrl,
        cast: [],
        directors: [],
        triggerWarnings: [],
        tmdbId: st.tmdbId,
        imdbId: st.imdbId,
        sourceProvider: 'custom',
      });
    }
  };

  const activeDayRecord = selectedDay !== null ? byDay.get(selectedDay) || null : null;
  const maxGenreCount = Math.max(1, ...stats.topGenres.map((g) => g.count));
  const maxDecadeCount = Math.max(1, ...stats.decadeBreakdown.map((d) => d.count));

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[36px] text-xs text-cyan-300 hover:underline flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Home
          </button>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white">
            {section === 'journal'
              ? `${profile.name}'s Watch Journal`
              : `${profile.name}'s ${year} Year in Review`}
          </h1>
          <p className="text-sm text-slate-400">
            {section === 'journal'
              ? 'Every movie and episode finished each month, with moods and notes.'
              : 'Your watch habits, streaks, top moods, and favorite decades on NightReel.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-xl shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSection('overview')}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 whitespace-nowrap ${
              section === 'overview' ? 'bg-[#162032] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-4 h-4" aria-hidden="true" />
            Overview
          </button>
          <button
            type="button"
            onClick={() => setSection('journal')}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 whitespace-nowrap ${
              section === 'journal' ? 'bg-[#162032] text-emerald-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            Watch Journal
          </button>
        </div>
      </div>

      {section === 'journal' ? (
        <div className="grid lg:grid-cols-[1.45fr_1fr] gap-6">
          {/* Monthly Calendar Grid */}
          <section className="p-5 sm:p-6 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-white">
                  {MONTH_NAMES[journalMonth]} {journalYear}
                </h2>
                <p className="text-xs text-slate-400 tabular-nums">
                  {totalEntriesThisMonth} {totalEntriesThisMonth === 1 ? 'entry' : 'entries'} across {journalDays.length} {journalDays.length === 1 ? 'day' : 'days'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400 text-slate-200 flex items-center justify-center"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400 text-slate-200 flex items-center justify-center"
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="text-[11px] font-medium text-slate-500 pb-1">
                  {wd}
                </div>
              ))}
              {Array.from({ length: firstWeekday }).map((_, idx) => (
                <div key={`pad-${idx}`} aria-hidden="true" className="min-h-[46px]" />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const rec = byDay.get(dayNum);
                const isSelected = selectedDay === dayNum;
                const isToday =
                  journalYear === now.getFullYear() &&
                  journalMonth === now.getMonth() &&
                  dayNum === now.getDate();

                return (
                  <button
                    key={dayNum}
                    type="button"
                    onClick={() => setSelectedDay(dayNum)}
                    className={`min-h-[46px] rounded-xl border p-1 flex flex-col items-center justify-center gap-1 transition-colors ${
                      isSelected
                        ? 'bg-cyan-400/20 border-cyan-400 text-white'
                        : rec
                        ? 'bg-emerald-500/12 border-emerald-400/50 text-emerald-100 hover:border-emerald-300'
                        : isToday
                        ? 'bg-[#0A0F1A] border-slate-500 text-slate-100 hover:border-cyan-400/60'
                        : 'bg-[#0A0F1A] border-[#1F2D45] text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <span className="font-mono text-xs font-medium tabular-nums">{dayNum}</span>
                    {rec && (
                      <div className="flex items-center gap-0.5">
                        {rec.entries.slice(0, 3).map((_, dotIdx) => (
                          <span
                            key={dotIdx}
                            className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Day Detail & Monthly Log */}
          <section className="p-5 sm:p-6 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-lg font-semibold text-white">
                {selectedDay !== null
                  ? `${MONTH_NAMES[journalMonth]} ${selectedDay}, ${journalYear}`
                  : `${MONTH_NAMES[journalMonth]} timeline`}
              </h2>
              <p className="text-xs text-slate-400">
                {activeDayRecord
                  ? `${activeDayRecord.entries.length} logged ${activeDayRecord.entries.length === 1 ? 'entry' : 'entries'}`
                  : selectedDay !== null
                  ? 'No completions or episode notes on this day.'
                  : 'Tap a highlighted day or browse everything logged this month.'}
              </p>
            </div>

            {activeDayRecord ? (
              <div className="space-y-3">
                {activeDayRecord.entries.map((entry, idx) => (
                  <button
                    key={`${entry.itemId}-${entry.episodeLabel || idx}`}
                    type="button"
                    onClick={() => openEntryItem(entry.itemId)}
                    className="w-full text-left p-3.5 rounded-xl bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400/70 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{entry.title}</p>
                        <p className="text-xs text-slate-400 font-mono tabular-nums">
                          {entry.type.toUpperCase()}
                          {entry.episodeLabel ? ` · ${entry.episodeLabel}` : ' · Finished'}
                          {entry.rating ? ` · ${entry.rating}/10` : ''}
                        </p>
                      </div>
                      <MoodBadge mood={entry.mood} />
                    </div>
                    {entry.note && (
                      <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">&ldquo;{entry.note}&rdquo;</p>
                    )}
                  </button>
                ))}
              </div>
            ) : journalDays.length > 0 ? (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {journalDays
                  .slice()
                  .reverse()
                  .map((d) => (
                    <div key={d.date} className="space-y-1.5 border-b border-[#1F2D45] pb-3 last:border-0">
                      <button
                        type="button"
                        onClick={() => setSelectedDay(d.day)}
                        className="text-xs font-mono text-emerald-300 hover:underline tabular-nums"
                      >
                        {MONTH_NAMES[journalMonth].slice(0, 3)} {d.day}
                      </button>
                      {d.entries.map((entry, idx) => (
                        <button
                          key={`${entry.itemId}-${idx}`}
                          type="button"
                          onClick={() => openEntryItem(entry.itemId)}
                          className="w-full text-left p-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400/60 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm text-slate-100 font-medium truncate">
                              {entry.title}
                              {entry.episodeLabel && (
                                <span className="ml-1.5 font-mono text-xs text-cyan-300">{entry.episodeLabel}</span>
                              )}
                            </p>
                            {entry.note && <p className="text-xs text-slate-400 truncate">{entry.note}</p>}
                          </div>
                          <MoodBadge mood={entry.mood} />
                        </button>
                      ))}
                    </div>
                  ))}
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-[#0A0F1A] border border-[#1F2D45] text-center space-y-2">
                <p className="text-sm text-slate-300">Nothing logged for {MONTH_NAMES[journalMonth]} yet.</p>
                <p className="text-xs text-slate-400">
                  Mark movies or shows as Watched, pick a mood, or add an episode note to build your timeline.
                </p>
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {/* Headline Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Hours watched', value: stats.totalHours },
              { label: 'Titles completed', value: stats.completedCount },
              { label: 'Longest streak', value: `${stats.longestStreak}d` },
              { label: 'Average rating', value: stats.averageRating !== null ? `${stats.averageRating}/10` : '—' },
            ].map((card) => (
              <div key={card.label} className="p-6 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-1">
                <p className="text-xs text-slate-400">{card.label}</p>
                <p className="font-mono text-3xl font-bold text-white tabular-nums">{card.value}</p>
              </div>
            ))}
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* Top Genres */}
            <section className="p-6 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-4">
              <h2 className="font-display text-lg font-semibold text-white">Top genres</h2>
              {stats.topGenres.length === 0 ? (
                <p className="text-sm text-slate-400">Watch or save a few titles to see your top genres.</p>
              ) : (
                <div className="space-y-3">
                  {stats.topGenres.map((g) => (
                    <div key={g.label} className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-200">{g.label}</span>
                        <span className="font-mono text-xs text-cyan-300 tabular-nums">{g.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#0A0F1A] overflow-hidden">
                        <div
                          className="h-full bg-cyan-400 rounded-full"
                          style={{ width: `${Math.round((g.count / maxGenreCount) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Decade Breakdown */}
            <section className="p-6 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-4">
              <h2 className="font-display text-lg font-semibold text-white">Era breakdown</h2>
              {stats.decadeBreakdown.length === 0 ? (
                <p className="text-sm text-slate-400">Your watched decades will appear here.</p>
              ) : (
                <div className="space-y-3">
                  {stats.decadeBreakdown.map((d) => (
                    <div key={d.label} className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="font-mono text-slate-200">{d.label}</span>
                        <span className="font-mono text-xs text-emerald-300 tabular-nums">{d.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#0A0F1A] overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 rounded-full"
                          style={{ width: `${Math.round((d.count / maxDecadeCount) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Top Moods & Loved Titles */}
          <div className="grid md:grid-cols-2 gap-6">
            <section className="p-6 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-3">
              <h2 className="font-display text-lg font-semibold text-white">Post-watch moods</h2>
              {stats.topMoods.length === 0 ? (
                <p className="text-sm text-slate-400">Use the mood check-in after finishing a movie or episode to populate this.</p>
              ) : (
                <div className="space-y-2">
                  {stats.topMoods.map((m) => (
                    <div key={m.label} className="flex justify-between text-sm border-b border-[#1F2D45] pb-2 last:border-0">
                      <span className="text-slate-200">{m.label}</span>
                      <span className="font-mono text-xs text-cyan-300 tabular-nums">{m.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="p-6 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-3">
              <h2 className="font-display text-lg font-semibold text-white">Loved favorites</h2>
              {stats.lovedTitles.length === 0 ? (
                <p className="text-sm text-slate-400">Heart titles you love to feature them here.</p>
              ) : (
                <div className="space-y-2">
                  {stats.lovedTitles.map((t) => (
                    <div key={t.itemId} className="flex justify-between text-sm border-b border-[#1F2D45] pb-2 last:border-0">
                      <span className="text-slate-100 truncate pr-4">{t.title}</span>
                      <span className="font-mono text-xs text-rose-300 tabular-nums shrink-0">
                        {t.rating ? `${t.rating}/10` : 'Loved'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

