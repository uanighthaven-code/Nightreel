import type { NavTab, Profile, Room } from '../types';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeProfile: Profile;
  activeRoom: Room | null;
  onOpenProfileModal: () => void;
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
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#0A0F1A]/95 border-b border-[#1F2D45]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="font-display text-xl font-bold tracking-tight text-white hover:text-cyan-300 whitespace-nowrap shrink-0"
        >
          NightReel
        </button>

        <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 ${
                  active
                    ? 'text-cyan-300 border-cyan-400'
                    : 'text-slate-300 border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onOpenProfileModal}
          aria-label={`Open profile switcher for ${activeProfile.name}`}
          className="min-h-[42px] px-3.5 py-1.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 flex items-center gap-2.5 text-sm font-medium text-slate-100 whitespace-nowrap shrink-0"
        >
          <span
            className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold text-slate-950 shrink-0"
            style={{ backgroundColor: activeProfile.avatarColor }}
            aria-hidden="true"
          >
            {activeProfile.avatarGlyph}
          </span>
          <span className="max-w-[120px] truncate">{activeProfile.name}</span>
        </button>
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
