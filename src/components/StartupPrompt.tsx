import { useRef, useState } from 'react';
import { Monitor, Tv, Check, Cloud, Lock } from 'lucide-react';
import { useRemoteFocusTrap } from '../hooks/useRemoteFocusTrap';
import { verifyPin } from '../utils/backup';
import type { Profile } from '../types';

interface StartupPromptProps {
  profiles: Profile[];
  selectedProfileId: string;
  signedInEmail?: string | null;
  onSelectProfile: (profileId: string) => void;
  onLaunch: (tvMode: boolean, rememberChoice: boolean) => void;
  onSignInGoogle: () => void;
}

export function StartupPrompt({
  profiles,
  selectedProfileId,
  signedInEmail,
  onSelectProfile,
  onLaunch,
  onSignInGoogle,
}: StartupPromptProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [rememberChoice, setRememberChoice] = useState(false);
  const [pinTarget, setPinTarget] = useState<Profile | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  useRemoteFocusTrap({
    containerRef,
    active: true,
    initialSelector: '[data-tv-primary="true"]',
  });

  const activeProfile = profiles.find((p) => p.id === selectedProfileId) || profiles[0];

  const handleProfileClick = (p: Profile) => {
    if (p.id === selectedProfileId) return;
    if (p.pinHash) {
      setPinTarget(p);
      setPinInput('');
      setPinError('');
    } else {
      onSelectProfile(p.id);
    }
  };

  const handleSubmitPin = () => {
    if (!pinTarget) return;
    if (verifyPin(pinInput, pinTarget.pinHash)) {
      onSelectProfile(pinTarget.id);
      setPinTarget(null);
      setPinInput('');
      setPinError('');
    } else {
      setPinError('Incorrect PIN. Try again.');
    }
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Choose TV Mode and profile"
      className="fixed inset-0 z-50 bg-[#070B14] text-slate-100 overflow-y-auto flex items-center justify-center p-6 sm:p-10"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.16),transparent_60%)]"
      />

      <div className="relative z-10 w-full max-w-4xl space-y-8 sm:space-y-10">
        {/* Header */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            <span className="w-9 h-9 rounded-xl bg-cyan-400 text-slate-950 flex items-center justify-center text-lg font-extrabold">
              N
            </span>
            NightReel
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-bold text-white leading-tight">
            How are you watching?
          </h1>
          <p className="text-sm sm:text-base text-slate-400">
            Use Arrow keys, TV remote D-pad, or Xbox controller — press OK / Enter to pick.
          </p>
        </div>

        {/* Mode Selection (TV Mode auto-focused) */}
        <div className="grid sm:grid-cols-2 gap-4 max-w-2xl mx-auto">
          <button
            type="button"
            data-tv-primary="true"
            onClick={() => onLaunch(true, rememberChoice)}
            className="min-h-[126px] p-6 rounded-2xl bg-cyan-400 text-slate-950 text-left flex flex-col justify-between gap-3 cursor-pointer shadow-[0_0_32px_rgba(34,211,238,0.28)] hover:bg-cyan-300 transition-transform focus:outline-none focus:ring-[4px] focus:ring-white focus:ring-offset-4 focus:ring-offset-[#070B14] focus:scale-[1.03]"
          >
            <div className="flex items-center justify-between">
              <Tv className="w-8 h-8" aria-hidden="true" />
              <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-slate-950/15">
                Recommended for TV
              </span>
            </div>
            <div>
              <p className="font-display text-2xl font-bold leading-tight">TV Mode</p>
              <p className="text-sm text-slate-900/80 font-medium mt-0.5">
                Zero-cursor remote &amp; controller player
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onLaunch(false, rememberChoice)}
            className="min-h-[126px] p-6 rounded-2xl bg-[#111827] border-2 border-[#1F2D45] text-white text-left flex flex-col justify-between gap-3 cursor-pointer hover:border-cyan-400 transition-transform focus:outline-none focus:ring-[4px] focus:ring-cyan-400 focus:ring-offset-4 focus:ring-offset-[#070B14] focus:scale-[1.03]"
          >
            <Monitor className="w-8 h-8 text-cyan-300" aria-hidden="true" />
            <div>
              <p className="font-display text-2xl font-bold leading-tight">Standard Mode</p>
              <p className="text-sm text-slate-400 mt-0.5">
                Full browse, watchlist &amp; mouse view
              </p>
            </div>
          </button>
        </div>

        {/* 4 Saved Family Profiles */}
        <section className="space-y-4">
          <div className="flex items-center justify-center gap-2 text-sm font-medium text-slate-300">
            <span>Who&apos;s watching?</span>
            {activeProfile && (
              <span className="text-cyan-300 font-semibold">· {activeProfile.name}</span>
            )}
          </div>

          {pinTarget && (
            <div className="max-w-sm mx-auto p-4 rounded-xl bg-[#111827] border border-cyan-400/60 space-y-3 text-center">
              <div className="flex items-center justify-center gap-2 text-cyan-300 text-sm font-medium">
                <Lock className="w-4 h-4" aria-hidden="true" />
                Enter 4-digit PIN for {pinTarget.name}
              </div>
              <div className="flex items-center justify-center gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  aria-label={`4-digit PIN for ${pinTarget.name}`}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSubmitPin();
                  }}
                  placeholder="••••"
                  className="w-28 min-h-[42px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] font-mono text-lg text-white text-center tracking-widest"
                />
                <button
                  type="button"
                  onClick={handleSubmitPin}
                  className="min-h-[42px] px-4 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer"
                >
                  Unlock
                </button>
                <button
                  type="button"
                  onClick={() => setPinTarget(null)}
                  className="min-h-[42px] px-3 rounded-lg text-sm text-slate-400 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 max-w-3xl mx-auto">
            {profiles.map((p) => {
              const selected = p.id === selectedProfileId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleProfileClick(p)}
                  aria-pressed={selected}
                  className={`relative p-5 rounded-2xl border-2 flex flex-col items-center gap-3 cursor-pointer transition-transform focus:outline-none focus:ring-[4px] focus:ring-cyan-400 focus:ring-offset-4 focus:ring-offset-[#070B14] focus:scale-[1.04] ${
                    selected
                      ? 'bg-cyan-400/15 border-cyan-400 text-white'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:border-slate-400'
                  }`}
                >
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                  {!selected && p.pinHash && (
                    <span
                      aria-label="PIN locked"
                      className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-[#0A0F1A] border border-[#1F2D45] text-slate-300 flex items-center justify-center"
                    >
                      <Lock className="w-3 h-3" aria-hidden="true" />
                    </span>
                  )}
                  <span
                    className="w-16 h-16 rounded-2xl flex items-center justify-center font-display text-2xl font-bold text-slate-950 shadow-lg"
                    style={{ backgroundColor: p.avatarColor }}
                    aria-hidden="true"
                  >
                    {p.avatarGlyph}
                  </span>
                  <span className="font-display text-base font-semibold text-center leading-snug">
                    {p.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Footer Preferences */}
        <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
          <button
            type="button"
            onClick={() => setRememberChoice((v) => !v)}
            aria-pressed={rememberChoice}
            className={`min-h-[42px] px-4 rounded-full border text-xs font-semibold flex items-center gap-2 cursor-pointer focus:outline-none focus:ring-[3px] focus:ring-cyan-400 focus:ring-offset-2 focus:ring-offset-[#070B14] ${
              rememberChoice
                ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
            }`}
          >
            <Check className={`w-3.5 h-3.5 ${rememberChoice ? 'opacity-100' : 'opacity-30'}`} aria-hidden="true" />
            Remember mode on this device
          </button>

          <button
            type="button"
            onClick={onSignInGoogle}
            className="min-h-[42px] px-4 rounded-full bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 text-xs font-semibold text-slate-200 flex items-center gap-2 cursor-pointer focus:outline-none focus:ring-[3px] focus:ring-cyan-400 focus:ring-offset-2 focus:ring-offset-[#070B14]"
          >
            <Cloud className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            {signedInEmail ? `Cloud synced (${signedInEmail})` : 'Sign in to sync across devices'}
          </button>
        </div>
      </div>
    </div>
  );
}
