import { Tv } from 'lucide-react';
import type { NavTab, Profile, Room } from '../types';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeProfile: Profile;
  activeRoom: Room | null;
  onOpenProfileModal: () => void;
  onEnterTvMode?: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'discover', label: 'Discover' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'foryou', label: 'For You' },
  { id: 'compare', label: 'Compare' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  activeProfile,
  onOpenProfileModal,
  onEnterTvMode,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#0A0F1A]/95 border-b border-[#1F2D45]">
      <div className="max-w-[1220px] mx-auto px-5 sm:px-8 lg:px-12 h-[72px] flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="font-display text-2xl font-bold tracking-tight text-white hover:text-cyan-300 whitespace-nowrap shrink-0 px-1 py-1"
        >
          NightReel
        </button>

        <nav className="hidden md:flex items-center gap-3 lg:gap-5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative min-h-[44px] px-3 py-2 text-[15px] font-medium whitespace-nowrap shrink-0 rounded-lg border-b-2 ${
                  active
                    ? 'text-cyan-300 border-cyan-400 bg-cyan-400/10'
                    : 'text-slate-300 border-transparent hover:text-white hover:bg-[#162032]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {onEnterTvMode && (
            <button
              type="button"
              onClick={onEnterTvMode}
              aria-label="Enter TV Mode"
              className="flex min-h-[44px] px-3 sm:px-4 py-2 rounded-xl bg-cyan-400/15 border border-cyan-400/60 hover:bg-cyan-400 hover:text-slate-950 items-center gap-2 text-sm font-semibold text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Tv className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden xs:inline sm:inline">TV Mode</span>
              <span className="sm:hidden">TV</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenProfileModal}
            aria-label={`Open profile switcher for ${activeProfile.name}`}
            className="min-h-[46px] px-4 py-2 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 hover:bg-[#162032] flex items-center gap-2.5 text-sm font-medium text-slate-100 whitespace-nowrap shrink-0"
          >
            <span
              className="w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold text-slate-950 shrink-0"
              style={{ backgroundColor: activeProfile.avatarColor }}
              aria-hidden="true"
            >
              {activeProfile.avatarGlyph}
            </span>
            <span className="max-w-[120px] truncate">{activeProfile.name}</span>
          </button>
        </div>
      </div>

      {/* Compact mobile nav bar kept well under 15% viewport height */}
      <nav
        className="md:hidden flex items-center justify-between gap-0.5 px-2 pb-2"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                active ? 'bg-cyan-400/15 text-cyan-300' : 'text-slate-300 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
