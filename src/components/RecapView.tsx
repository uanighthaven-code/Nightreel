import { ArrowLeft } from 'lucide-react';
import type { WatchStats } from '../utils/stats';
import type { Profile } from '../types';

interface RecapViewProps {
  profile: Profile;
  stats: WatchStats;
  onBack: () => void;
}

export function RecapView({ profile, stats, onBack }: RecapViewProps) {
  const year = new Date().getFullYear();
  const maxGenreCount = Math.max(1, ...stats.topGenres.map((g) => g.count));
  const maxDecadeCount = Math.max(1, ...stats.decadeBreakdown.map((d) => d.count));

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="text-xs text-cyan-300 hover:underline flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Home
          </button>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white">
            {profile.name}&apos;s {year} Year in Review
          </h1>
          <p className="text-sm text-slate-400">
            Your watch habits, streaks, top moods, and favorite decades on NightReel.
          </p>
        </div>
      </div>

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
    </div>
  );
}
