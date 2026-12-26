import { useState } from 'react';
import { X, Plus, Trash2, Lock, Cloud, Download, Volume2, VolumeX, LogOut } from 'lucide-react';
import { verifyPin } from '../utils/backup';
import type { Profile, Room, RoomMode } from '../types';

const COLORS = ['#22D3EE', '#38BDF8', '#34D399', '#FBBF24', '#F472B6', '#A78BFA', '#FB7185', '#94A3B8'];

interface ProfileRoomModalProps {
  rooms: Room[];
  profiles: Profile[];
  activeRoomId: string;
  activeProfile: Profile;
  signedInEmail?: string | null;
  onClose: () => void;
  onSwitchRoom: (roomId: string) => void;
  onCreateRoom: (name: string, mode: RoomMode) => void;
  onSwitchProfile: (profileId: string) => void;
  onCreateProfile: (data: { name: string; avatarGlyph: string; avatarColor: string; pin: string }) => void;
  onUpdateProfile: (profileId: string, patch: { name?: string; avatarColor?: string; pin?: string; audioCuesEnabled?: boolean; autoNextEnabled?: boolean }) => void;
  onDeleteProfile: (profileId: string) => void;
  onOpenBackup: () => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
}

export function ProfileRoomModal({
  rooms,
  profiles,
  activeRoomId,
  activeProfile,
  signedInEmail,
  onClose,
  onSwitchRoom,
  onCreateRoom,
  onSwitchProfile,
  onCreateProfile,
  onUpdateProfile,
  onDeleteProfile,
  onOpenBackup,
  onSignInGoogle,
  onSignOutGoogle,
}: ProfileRoomModalProps) {
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomMode, setNewRoomMode] = useState<RoomMode>('shared');
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileColor, setNewProfileColor] = useState('#34D399');
  const [newProfilePin, setNewProfilePin] = useState('');
  const [renameDraft, setRenameDraft] = useState(activeProfile.name);
  const [pinChallengeProfile, setPinChallengeProfile] = useState<Profile | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const roomProfiles = profiles.filter((p) => p.roomId === activeRoomId);

  const attemptSwitch = (p: Profile) => {
    if (p.id === activeProfile.id) return;
    if (p.pinHash) {
      setPinChallengeProfile(p);
      setPinInput('');
      setPinError('');
    } else {
      onSwitchProfile(p.id);
      onClose();
    }
  };

  const submitPin = () => {
    if (!pinChallengeProfile) return;
    if (verifyPin(pinInput, pinChallengeProfile.pinHash)) {
      onSwitchProfile(pinChallengeProfile.id);
      setPinChallengeProfile(null);
      onClose();
    } else {
      setPinError('Incorrect PIN. Try again.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 flex items-start justify-center overflow-y-auto p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Profiles and rooms"
    >
      <div className="w-full max-w-2xl bg-[#0D1322] border border-[#1F2D45] rounded-2xl p-6 space-y-6 my-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold text-white">Rooms &amp; Profiles</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rooms and profiles"
            className="w-9 h-9 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* PIN Gate Sub-view */}
        {pinChallengeProfile && (
          <div className="p-4 rounded-xl bg-[#111827] border border-cyan-400/60 space-y-3">
            <div className="flex items-center gap-2 text-cyan-300 text-sm font-medium">
              <Lock className="w-4 h-4" aria-hidden="true" />
              Enter 4-digit PIN for {pinChallengeProfile.name}
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-32 min-h-[42px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] font-mono text-lg text-white text-center tracking-widest"
              />
              <button
                type="button"
                onClick={submitPin}
                className="min-h-[42px] px-4 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm"
              >
                Unlock
              </button>
              <button
                type="button"
                onClick={() => setPinChallengeProfile(null)}
                className="min-h-[42px] px-3 rounded-lg text-sm text-slate-400"
              >
                Cancel
              </button>
            </div>
            {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
          </div>
        )}

        {/* Active Room Switcher */}
        <section className="space-y-3">
          <h3 className="text-xs font-medium text-slate-400">Rooms / spaces</h3>
          <div className="flex flex-wrap gap-2">
            {rooms.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onSwitchRoom(r.id)}
                className={`min-h-[40px] px-3.5 rounded-lg border text-sm font-medium ${
                  r.id === activeRoomId
                    ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
                }`}
              >
                {r.name} · {r.mode === 'shared' ? 'Shared' : 'Solo'}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newRoomName.trim()) return;
              onCreateRoom(newRoomName.trim(), newRoomMode);
              setNewRoomName('');
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              type="text"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="New room name…"
              className="flex-1 min-w-[160px] min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
            />
            <select
              aria-label="New room mode"
              value={newRoomMode}
              onChange={(e) => setNewRoomMode(e.target.value as RoomMode)}
              className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
            >
              <option value="shared">Shared</option>
              <option value="solo">Solo</option>
            </select>
            <button
              type="submit"
              className="min-h-[40px] px-3.5 rounded-lg bg-[#162032] border border-[#1F2D45] hover:border-cyan-400 text-xs font-medium text-cyan-300 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add room
            </button>
          </form>
        </section>

        {/* Profiles in Active Room */}
        <section className="space-y-3 border-t border-[#1F2D45] pt-5">
          <h3 className="text-xs font-medium text-slate-400">Profiles in this room</h3>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {roomProfiles.map((p) => (
              <div
                key={p.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                  p.id === activeProfile.id
                    ? 'bg-cyan-400/10 border-cyan-400'
                    : 'bg-[#111827] border-[#1F2D45]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => attemptSwitch(p)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                  <span
                    className="w-9 h-9 rounded-lg flex items-center justify-center font-display font-bold text-slate-950 shrink-0"
                    style={{ backgroundColor: p.avatarColor }}
                    aria-hidden="true"
                  >
                    {p.avatarGlyph}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                      {p.name}
                      {p.pinHash && <Lock className="w-3 h-3 text-slate-400" aria-label="PIN locked" />}
                    </p>
                    <p className="text-xs text-slate-400">{p.id === activeProfile.id ? 'Active' : 'Switch'}</p>
                  </div>
                </button>
                {roomProfiles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteProfile(p.id)}
                    aria-label={`Delete profile ${p.name}`}
                    className="w-8 h-8 rounded-md bg-[#0A0F1A] border border-[#1F2D45] text-slate-400 hover:text-rose-300 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newProfileName.trim()) return;
              onCreateProfile({
                name: newProfileName.trim(),
                avatarGlyph: newProfileName.trim()[0].toUpperCase(),
                avatarColor: newProfileColor,
                pin: newProfilePin.replace(/\D/g, '').slice(0, 4),
              });
              setNewProfileName('');
              setNewProfilePin('');
            }}
            className="flex flex-wrap items-center gap-2 pt-1"
          >
            <input
              type="text"
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              placeholder="New profile name…"
              className="flex-1 min-w-[140px] min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={newProfilePin}
              onChange={(e) => setNewProfilePin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="PIN"
              className="w-16 min-h-[40px] px-2 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs font-mono text-slate-100"
            />
            <div className="flex gap-1">
              {COLORS.slice(0, 4).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewProfileColor(c)}
                  aria-label={`Color ${c}`}
                  className={`w-6 h-6 rounded border-2 ${newProfileColor === c ? 'border-white' : 'border-transparent'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="min-h-[40px] px-3.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add profile
            </button>
          </form>
        </section>

        {/* Active Profile Settings */}
        <section className="space-y-3 border-t border-[#1F2D45] pt-5">
          <h3 className="text-xs font-medium text-slate-400">Active profile settings ({activeProfile.name})</h3>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              aria-label="Rename active profile"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={() => renameDraft.trim() && onUpdateProfile(activeProfile.id, { name: renameDraft.trim() })}
              className="min-h-[40px] px-3 rounded-lg bg-[#162032] border border-[#1F2D45] text-xs text-slate-100 hover:border-cyan-400"
            >
              Rename
            </button>
            <button
              type="button"
              onClick={() => onUpdateProfile(activeProfile.id, { audioCuesEnabled: !activeProfile.audioCuesEnabled })}
              className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-200 flex items-center gap-1.5"
            >
              {activeProfile.audioCuesEnabled ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />}
              Focus audio: {activeProfile.audioCuesEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </section>

        {/* Sync & Backup Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2D45] pt-5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenBackup();
            }}
            className="min-h-[42px] px-4 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 text-xs font-medium text-cyan-300 flex items-center gap-2"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Backup, JSON &amp; QR transfer
          </button>

          {signedInEmail ? (
            <button
              type="button"
              onClick={onSignOutGoogle}
              className="min-h-[42px] px-4 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-300 flex items-center gap-2 hover:border-rose-400/70"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Sign out ({signedInEmail})
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="min-h-[42px] px-4 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-2"
            >
              <Cloud className="w-4 h-4" aria-hidden="true" />
              Sign in for cloud sync
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
