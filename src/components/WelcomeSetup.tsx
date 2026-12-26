import React, { useState } from 'react';
import { Cloud, Upload, Plus } from 'lucide-react';
import type { RoomMode } from '../types';

const AVATAR_GLYPHS = ['N', 'A', 'K', 'M', 'S', 'R', 'J', 'L', 'V', 'Z'];
const AVATAR_COLORS = ['#22D3EE', '#38BDF8', '#34D399', '#FBBF24', '#F472B6', '#A78BFA', '#FB7185', '#94A3B8'];
const GENRE_HINTS = ['Sci-Fi', 'Thriller', 'Drama', 'Action', 'Comedy', 'Mystery', 'Horror', 'Animation', 'Crime', 'Fantasy'];

interface WelcomeSetupProps {
  onCreateFirst: (data: {
    roomName: string;
    roomMode: RoomMode;
    profileName: string;
    avatarGlyph: string;
    avatarColor: string;
    pin: string;
    favoriteGenres: string[];
  }) => void;
  onImportJson: (raw: string) => { error?: string };
  onSignInGoogle: () => void;
  signedInEmail?: string | null;
  authBusy?: boolean;
}

export function WelcomeSetup({
  onCreateFirst,
  onImportJson,
  onSignInGoogle,
  signedInEmail,
  authBusy,
}: WelcomeSetupProps) {
  const [roomName, setRoomName] = useState('');
  const [roomMode, setRoomMode] = useState<RoomMode>('shared');
  const [profileName, setProfileName] = useState('');
  const [avatarGlyph, setAvatarGlyph] = useState('A');
  const [avatarColor, setAvatarColor] = useState('#22D3EE');
  const [pin, setPin] = useState('');
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const toggleGenre = (g: string) => {
    setFavoriteGenres((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rName = roomName.trim();
    const pName = profileName.trim();
    if (!rName) {
      setError('Enter a room name (for example, Living Room or Personal).');
      return;
    }
    if (!pName) {
      setError('Enter your profile name.');
      return;
    }
    if (pin && !/^\d{4}$/.test(pin.trim())) {
      setError('Optional PIN must be exactly 4 digits.');
      return;
    }
    setError('');
    onCreateFirst({
      roomName: rName,
      roomMode,
      profileName: pName,
      avatarGlyph,
      avatarColor,
      pin: pin.trim(),
      favoriteGenres,
    });
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = onImportJson(String(reader.result || ''));
      if (result.error) setImportMsg(result.error);
    };
    reader.readAsText(file);
  };

  return (
    <div className="min-h-screen bg-[#0A0F1A] text-slate-100 grid lg:grid-cols-12 items-stretch">
      <div className="relative lg:col-span-5 min-h-[260px] lg:min-h-screen overflow-hidden">
        <img
          src="/src/assets/images/nightreel_theater_backdrop_1798259662882.jpg"
          alt="Midnight slate home theater screen"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0F1A] via-[#0A0F1A]/55 to-[#0A0F1A]/25 lg:bg-gradient-to-r lg:from-[#0A0F1A]/30 lg:via-[#0A0F1A]/45 lg:to-[#0A0F1A]" />
        <div className="relative z-10 h-full flex flex-col justify-between p-8 lg:p-12">
          <div className="font-display text-2xl font-bold tracking-tight text-white">NightReel</div>
          <div className="space-y-3 max-w-md">
            <h1 className="font-display text-3xl lg:text-4xl font-semibold text-white leading-tight">
              Your clean, ad-free TV and movie hub.
            </h1>
            <p className="text-sm lg:text-base text-slate-300 leading-relaxed">
              Starts completely blank with no leftover profiles, keys, or rooms. Built for fast Xbox Series S and living-room controller navigation with unsandboxed multi-source playback.
            </p>
            <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
              <span>Zero ads</span>
              <span aria-hidden="true">·</span>
              <span>9 swappable sources</span>
              <span aria-hidden="true">·</span>
              <span>Offline + cloud sync</span>
            </div>
          </div>
        </div>
      </div>

      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-xl space-y-6">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-semibold text-white">Create your first room &amp; profile</h2>
            <p className="text-sm text-slate-400">
              Saved automatically to this device right away, with optional Google sign-in for live cloud sync across TV and phone.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5 bg-[#111827] border border-[#1F2D45] rounded-2xl p-6">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="setup-room-name" className="block text-sm font-medium text-slate-200">
                  Room name
                </label>
                <input
                  id="setup-room-name"
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Living Room"
                  maxLength={60}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-100 placeholder:text-slate-500 text-sm focus:border-cyan-400"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-sm font-medium text-slate-200">Room type</span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#0A0F1A] border border-[#1F2D45] rounded-lg min-h-[44px]">
                  <button
                    type="button"
                    onClick={() => setRoomMode('shared')}
                    className={`rounded-md text-xs font-medium whitespace-nowrap ${
                      roomMode === 'shared' ? 'bg-[#162032] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Shared
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomMode('solo')}
                    className={`rounded-md text-xs font-medium whitespace-nowrap ${
                      roomMode === 'solo' ? 'bg-[#162032] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Solo
                  </button>
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="setup-profile-name" className="block text-sm font-medium text-slate-200">
                  Your profile name
                </label>
                <input
                  id="setup-profile-name"
                  type="text"
                  value={profileName}
                  onChange={(e) => {
                    setProfileName(e.target.value);
                    if (e.target.value.trim() && avatarGlyph === 'A') {
                      setAvatarGlyph(e.target.value.trim()[0].toUpperCase());
                    }
                  }}
                  placeholder="Alex"
                  maxLength={40}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-100 placeholder:text-slate-500 text-sm focus:border-cyan-400"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="setup-pin" className="block text-sm font-medium text-slate-200">
                  Optional 4-digit PIN
                </label>
                <input
                  id="setup-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Leave blank for open"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-100 placeholder:text-slate-500 text-sm font-mono focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium text-slate-200">Avatar badge &amp; color</span>
              <div className="flex flex-wrap items-center gap-3">
                <div
                  className="w-11 h-11 rounded-lg flex items-center justify-center font-display font-bold text-lg text-slate-950 shrink-0"
                  style={{ backgroundColor: avatarColor }}
                  aria-hidden="true"
                >
                  {avatarGlyph}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAvatarColor(c)}
                      aria-label={`Select color ${c}`}
                      className={`w-7 h-7 rounded-md border-2 ${
                        avatarColor === c ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {AVATAR_GLYPHS.slice(0, 6).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setAvatarGlyph(g)}
                      className={`w-8 h-8 rounded-md text-xs font-semibold ${
                        avatarGlyph === g ? 'bg-cyan-400 text-slate-950' : 'bg-[#0A0F1A] text-slate-300 border border-[#1F2D45]'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium text-slate-200">Favorite genres (optional seed for For You)</span>
              <div className="flex flex-wrap gap-2">
                {GENRE_HINTS.map((g) => {
                  const active = favoriteGenres.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGenre(g)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium border ${
                        active
                          ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                          : 'bg-[#0A0F1A] border-[#1F2D45] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && <p className="text-sm text-rose-400" role="alert">{error}</p>}

            <button
              type="submit"
              className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Start NightReel
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <label className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-200 text-sm font-medium hover:border-slate-500 cursor-pointer flex items-center gap-2">
              <Upload className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              Import JSON backup
              <input type="file" accept="application/json,.json" onChange={handleFile} className="sr-only" />
            </label>

            <button
              type="button"
              onClick={onSignInGoogle}
              disabled={authBusy}
              className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-200 text-sm font-medium hover:border-cyan-400/60 flex items-center gap-2 disabled:opacity-60"
            >
              <Cloud className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              {signedInEmail ? `Synced (${signedInEmail})` : 'Sign in for cloud sync'}
            </button>
          </div>
          {importMsg && <p className="text-sm text-rose-400">{importMsg}</p>}
        </div>
      </main>
    </div>
  );
}
