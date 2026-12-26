import { useState } from 'react';
import { Copy, Users } from 'lucide-react';
import { compareProfiles } from '../utils/stats';
import { MediaPoster } from './MediaPoster';
import type { MediaItem, Profile, ProfileItemState } from '../types';

interface CompareViewProps {
  activeProfile: Profile;
  allProfiles: Profile[];
  itemsByProfile: Record<string, Record<string, ProfileItemState>>;
  catalog: MediaItem[];
  onOpenItem: (item: MediaItem) => void;
  onCopyItemToActive: (state: ProfileItemState) => void;
  onOpenProfileModal: () => void;
}

export function CompareView({
  activeProfile,
  allProfiles,
  itemsByProfile,
  catalog,
  onOpenItem,
  onCopyItemToActive,
  onOpenProfileModal,
}: CompareViewProps) {
  const others = allProfiles.filter((p) => p.id !== activeProfile.id);
  const [otherId, setOtherId] = useState(others[0]?.id || '');

  const targetProfile = others.find((p) => p.id === otherId) || others[0];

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
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm"
          >
            Create second profile
          </button>
        </div>
      </div>
    );
  }

  const cmp = compareProfiles(
    itemsByProfile[activeProfile.id] || {},
    itemsByProfile[targetProfile.id] || {}
  );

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

  const renderSection = (title: string, list: ProfileItemState[], allowCopy = false) => (
    <section className="space-y-3 bg-[#111827] border border-[#1F2D45] rounded-2xl p-5">
      <h2 className="font-display text-lg font-semibold text-white tabular-nums">
        {title} ({list.length})
      </h2>
      {list.length === 0 ? (
        <p className="text-xs text-slate-400">No titles in this bucket yet.</p>
      ) : (
        <div className="space-y-2">
          {list.map((st) => (
            <div
              key={st.itemId}
              className="flex items-center gap-3 p-2 rounded-lg bg-[#0A0F1A] border border-[#1F2D45]"
            >
              <button
                type="button"
                onClick={() => onOpenItem(toMedia(st))}
                className="w-10 shrink-0"
                aria-label={`Open ${st.title}`}
              >
                <MediaPoster src={st.posterUrl} alt={st.title} type={st.type} />
              </button>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onOpenItem(toMedia(st))}
                  className="text-sm font-medium text-white hover:text-cyan-200 truncate block w-full text-left"
                >
                  {st.title}
                </button>
                <p className="text-xs text-slate-400 tabular-nums">
                  {st.type.toUpperCase()} · {st.year || '—'}
                </p>
              </div>
              {allowCopy && (
                <button
                  type="button"
                  onClick={() => onCopyItemToActive(st)}
                  className="min-h-[34px] px-2.5 rounded-md bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs text-cyan-300 flex items-center gap-1 shrink-0"
                >
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  Add
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-white">Compare Profiles</h1>
          <p className="text-sm text-slate-400">
            Comparing <span className="text-slate-100 font-medium">{activeProfile.name}</span> with{' '}
            <span className="text-cyan-300 font-medium">{targetProfile.name}</span>.
          </p>
        </div>

        <select
          aria-label="Choose profile to compare with"
          value={targetProfile.id}
          onChange={(e) => setOtherId(e.target.value)}
          className="min-h-[42px] px-3.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
        >
          {others.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {renderSection('Both want to watch', cmp.bothWant)}
        {renderSection('Both already saw', cmp.bothSeen)}
        {renderSection(`Only ${activeProfile.name}`, cmp.onlyA)}
        {renderSection(`Only ${targetProfile.name}`, cmp.onlyB, true)}
      </div>
    </div>
  );
}
