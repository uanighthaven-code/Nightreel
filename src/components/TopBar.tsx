import { Search, Smartphone, Tv } from 'lucide-react';
import type { NavTab, Profile, Room } from '../types';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeProfile: Profile;
  activeRoom: Room | null;
  onOpenProfileModal: () => void;
  onQuickSearch?: () => void;
  onEnterTvMode?: () => void;
  onEnterPhoneMode?: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'discover', label: 'Discover' },
  { id: 'foryou', label: 'For You' },
  { id: 'lists', label: 'Lists' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'compare', label: 'Compare' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  activeProfile,
  onOpenProfileModal,
  onQuickSearch,
  onEnterTvMode,
  onEnterPhoneMode,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#0A0F1A]/88 backdrop-blur-md border-b border-[#1F2D45]/75">
      <div className="max-w-[1380px] mx-auto px-5 sm:px-8 lg:px-10 h-[68px] flex items-center justify-between gap-6 lg:gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="font-display text-2xl font-bold tracking-tight text-white hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
        >
          NightReel
        </button>

        {/* Zone 2: Clean typographic navigation links */}
        <nav className="hidden md:flex items-center gap-6 lg:gap-7" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-[14px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 -bottom-[2px] h-[2px] rounded-full bg-cyan-400 transition-opacity ${
                    active ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quick actions */}
        <div className="flex items-center gap-2 shrink-0">
          {onQuickSearch && (
            <button
              type="button"
              onClick={onQuickSearch}
              aria-label="Search catalog"
              title="Search (/)"
              className="min-h-[40px] px-2.5 sm:px-3 rounded-lg text-slate-300 hover:text-white hover:bg-[#162032] flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span className="hidden lg:inline">Search</span>
            </button>
          )}
          {onEnterPhoneMode && (
            <button
              type="button"
              onClick={onEnterPhoneMode}
              aria-label="Enter Phone Mode"
              title="Phone Mode"
              className="min-h-[40px] px-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 hover:text-cyan-200 flex items-center gap-1.5 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Smartphone className="w-4 h-4 shrink-0 text-cyan-400" aria-hidden="true" />
              <span className="hidden xl:inline">Phone</span>
            </button>
          )}
          {onEnterTvMode && (
            <button
              type="button"
              onClick={onEnterTvMode}
              aria-label="Enter TV Mode"
              className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 hover:text-cyan-200 flex items-center gap-1.5 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Tv className="w-4 h-4 shrink-0 text-cyan-400" aria-hidden="true" />
              <span className="hidden sm:inline">TV Mode</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenProfileModal}
            aria-label={`Open profile switcher for ${activeProfile.name}`}
            className="min-h-[40px] pl-1.5 pr-3 rounded-lg hover:bg-[#162032] flex items-center gap-2 text-sm font-medium text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span
              className="w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold text-slate-950 shrink-0"
              style={{ backgroundColor: activeProfile.avatarColor }}
              aria-hidden="true"
            >
              {activeProfile.avatarGlyph}
            </span>
            <span className="hidden sm:inline max-w-[110px] truncate">{activeProfile.name}</span>
          </button>
        </div>
      </div>

      {/* Compact mobile nav bar kept well under 15% viewport height */}
      <nav
        className="md:hidden flex items-center justify-between gap-0.5 px-2 pb-2 overflow-x-auto"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                active ? 'text-cyan-300 bg-cyan-400/10' : 'text-slate-400 hover:text-white'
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
