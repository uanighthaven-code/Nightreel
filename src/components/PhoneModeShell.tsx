import type { ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  Bookmark,
  Calendar,
  Compass,
  Download,
  Home,
  ListChecks,
  Menu,
  Monitor,
  Search,
  Sparkles,
  Tv,
  Users,
  GitCompare,
  Settings,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { PWAInstallButton } from './PWAInstallButton';
import type { NavTab, Profile } from '../types';

interface PhoneModeShellProps {
  activeTab: NavTab;
  activeProfile: Profile;
  showMore: boolean;
  onSelectTab: (tab: NavTab) => void;
  onToggleMore: (open: boolean) => void;
  onOpenSearch: () => void;
  onOpenProfileModal: () => void;
  onOpenImportList: () => void;
  onOpenBackup: () => void;
  onOpenRecap: (section: 'overview' | 'journal') => void;
  onSwitchToDesktop: () => void;
  onSwitchToTv: () => void;
  children: ReactNode;
}

const BOTTOM_TABS: Array<{ id: NavTab | 'more'; label: string; Icon: typeof Home }> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'discover', label: 'Discover', Icon: Compass },
  { id: 'lists', label: 'Lists', Icon: ListChecks },
  { id: 'watchlist', label: 'Watchlist', Icon: Bookmark },
  { id: 'more', label: 'More', Icon: Menu },
];

export function PhoneModeShell({
  activeTab,
  activeProfile,
  showMore,
  onSelectTab,
  onToggleMore,
  onOpenSearch,
  onOpenProfileModal,
  onOpenImportList,
  onOpenBackup,
  onOpenRecap,
  onSwitchToDesktop,
  onSwitchToTv,
  children,
}: PhoneModeShellProps) {
  const isMoreRouteActive =
    showMore || activeTab === 'foryou' || activeTab === 'calendar' || activeTab === 'compare' || activeTab === 'recap';

  const navAndClose = (tab: NavTab) => {
    onToggleMore(false);
    onSelectTab(tab);
  };

  return (
    <div className="min-h-screen bg-[#0A0F1A] text-slate-100 flex flex-col">
      {/* Slim 52px sticky top bar (keeps aggregate sticky chrome well under 15% viewport height) */}
      <header className="sticky top-0 z-30 bg-[#0A0F1A]/92 backdrop-blur-md border-b border-[#1F2D45]/75 pt-safe">
        <div className="h-[52px] px-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onToggleMore(false);
              onSelectTab('home');
            }}
            className="min-h-[44px] pr-2 flex items-center gap-2 font-display text-[19px] font-bold tracking-tight text-white cursor-pointer"
          >
            <span className="w-6 h-6 rounded-md bg-cyan-400 text-slate-950 text-xs font-extrabold flex items-center justify-center shrink-0">
              N
            </span>
            <span>NightReel</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search catalog"
              className="w-11 h-11 rounded-xl text-slate-200 hover:bg-[#162032] flex items-center justify-center cursor-pointer"
            >
              <Search className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenProfileModal}
              aria-label={`Open profile switcher for ${activeProfile.name}`}
              className="w-11 h-11 rounded-xl hover:bg-[#162032] flex items-center justify-center cursor-pointer"
            >
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-slate-950"
                style={{ backgroundColor: activeProfile.avatarColor }}
                aria-hidden="true"
              >
                {activeProfile.avatarGlyph}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main scrollable content viewport */}
      <main className="flex-1 w-full max-w-lg mx-auto px-3.5 pt-3.5 pb-phone-nav">
        {children}
      </main>

      {/* Fixed 60px + safe-area 5-tab bottom navigation bar */}
      <nav
        aria-label="Phone navigation"
        className="fixed bottom-0 inset-x-0 z-30 bg-[#0A0F1A]/95 backdrop-blur-md border-t border-[#1F2D45]/90 pb-safe"
      >
        <div className="max-w-lg mx-auto h-[60px] grid grid-cols-5 items-stretch px-1">
          {BOTTOM_TABS.map(({ id, label, Icon }) => {
            const active = id === 'more' ? isMoreRouteActive : activeTab === id && !showMore;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'more') {
                    onToggleMore(!showMore);
                  } else {
                    onToggleMore(false);
                    onSelectTab(id);
                  }
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-[2px] rounded-full bg-cyan-400"
                  />
                )}
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium leading-none">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* More Bottom Sheet */}
      <BottomSheet
        open={showMore}
        title="More"
        subtitle={`Signed in as ${activeProfile.name}`}
        onClose={() => onToggleMore(false)}
        ariaLabel="More navigation and settings"
      >
        <div className="space-y-5">
          {/* Mandatory PWA Install UI (auto-hides in standalone mode) */}
          <PWAInstallButton variant="row" />

          {/* Secondary views */}
          <section className="space-y-1.5">
            <h3 className="text-[11px] font-medium text-slate-400 px-1">Explore &amp; Track</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => navAndClose('foryou')}
                className={`min-h-[52px] px-3.5 rounded-xl border flex items-center gap-2.5 text-left cursor-pointer ${
                  activeTab === 'foryou'
                    ? 'bg-cyan-400/12 border-cyan-400/60 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-100'
                }`}
              >
                <Sparkles className="w-4.5 h-4.5 text-cyan-400 shrink-0" aria-hidden="true" />
                <span className="text-sm font-medium">For You</span>
              </button>
              <button
                type="button"
                onClick={() => navAndClose('calendar')}
                className={`min-h-[52px] px-3.5 rounded-xl border flex items-center gap-2.5 text-left cursor-pointer ${
                  activeTab === 'calendar'
                    ? 'bg-cyan-400/12 border-cyan-400/60 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-100'
                }`}
              >
                <Calendar className="w-4.5 h-4.5 text-cyan-400 shrink-0" aria-hidden="true" />
                <span className="text-sm font-medium">Calendar</span>
              </button>
              <button
                type="button"
                onClick={() => navAndClose('compare')}
                className={`min-h-[52px] px-3.5 rounded-xl border flex items-center gap-2.5 text-left cursor-pointer ${
                  activeTab === 'compare'
                    ? 'bg-cyan-400/12 border-cyan-400/60 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-100'
                }`}
              >
                <GitCompare className="w-4.5 h-4.5 text-cyan-400 shrink-0" aria-hidden="true" />
                <span className="text-sm font-medium">Compare</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleMore(false);
                  onOpenRecap('overview');
                }}
                className={`min-h-[52px] px-3.5 rounded-xl border flex items-center gap-2.5 text-left cursor-pointer ${
                  activeTab === 'recap'
                    ? 'bg-cyan-400/12 border-cyan-400/60 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-100'
                }`}
              >
                <BarChart3 className="w-4.5 h-4.5 text-cyan-400 shrink-0" aria-hidden="true" />
                <span className="text-sm font-medium">Recap</span>
              </button>
            </div>
          </section>

          {/* Tools */}
          <section className="space-y-1.5">
            <h3 className="text-[11px] font-medium text-slate-400 px-1">Tools</h3>
            <div className="rounded-xl bg-[#111827] border border-[#1F2D45] divide-y divide-[#1F2D45]">
              <button
                type="button"
                onClick={() => {
                  onToggleMore(false);
                  onOpenRecap('journal');
                }}
                className="w-full min-h-[48px] px-4 flex items-center gap-3 text-sm text-slate-100 hover:bg-[#162032] text-left cursor-pointer"
              >
                <BookOpen className="w-4.5 h-4.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Watch Journal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleMore(false);
                  onOpenImportList();
                }}
                className="w-full min-h-[48px] px-4 flex items-center gap-3 text-sm text-slate-100 hover:bg-[#162032] text-left cursor-pointer"
              >
                <Download className="w-4.5 h-4.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Import External Lists</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleMore(false);
                  onOpenBackup();
                }}
                className="w-full min-h-[48px] px-4 flex items-center gap-3 text-sm text-slate-100 hover:bg-[#162032] text-left cursor-pointer"
              >
                <Users className="w-4.5 h-4.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Backup &amp; QR Transfer</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleMore(false);
                  onOpenProfileModal();
                }}
                className="w-full min-h-[48px] px-4 flex items-center gap-3 text-sm text-slate-100 hover:bg-[#162032] text-left cursor-pointer"
              >
                <Settings className="w-4.5 h-4.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Profiles &amp; Settings</span>
              </button>
            </div>
          </section>

          {/* Device Mode Switcher */}
          <section className="space-y-1.5 pb-1">
            <h3 className="text-[11px] font-medium text-slate-400 px-1">Device Mode</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onToggleMore(false);
                  onSwitchToTv();
                }}
                className="min-h-[48px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/60 text-sm font-medium text-slate-100 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Tv className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                <span>TV Mode</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleMore(false);
                  onSwitchToDesktop();
                }}
                className="min-h-[48px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/60 text-sm font-medium text-slate-100 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Monitor className="w-4 h-4 text-slate-300" aria-hidden="true" />
                <span>Desktop</span>
              </button>
            </div>
          </section>
        </div>
      </BottomSheet>
    </div>
  );
}
