import { useEffect, useRef, useState } from 'react';
import { X, Plus, Trash2, Lock, Cloud, Download, Volume2, VolumeX, LogOut, Tv, Smartphone } from 'lucide-react';
import { verifyPin } from '../utils/backup';
import { useRemoteFocusTrap } from '../hooks/useRemoteFocusTrap';
import { PWAInstallButton } from './PWAInstallButton';
import type { Profile } from '../types';

const COLORS = ['#22D3EE', '#38BDF8', '#34D399', '#FBBF24', '#F472B6', '#A78BFA', '#FB7185', '#94A3B8'];

interface ProfileRoomModalProps {
  profiles: Profile[];
  activeRoomId: string;
  activeProfile: Profile;
  signedInEmail?: string | null;
  tvMode?: boolean;
  phoneMode?: boolean;
  onToggleTvMode?: () => void;
  onTogglePhoneMode?: () => void;
  onClose: () => void;
  onSwitchProfile: (profileId: string) => void;
  onCreateProfile: (data: { name: string; avatarGlyph: string; avatarColor: string; pin: string }) => void;
  onUpdateProfile: (profileId: string, patch: { name?: string; avatarColor?: string; pin?: string; audioCuesEnabled?: boolean; autoNextEnabled?: boolean }) => void;
  onDeleteProfile: (profileId: string) => void;
  onOpenBackup: () => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
}

export function ProfileRoomModal({
  profiles,
  activeRoomId,
  activeProfile,
  signedInEmail,
  tvMode = false,
  phoneMode = false,
  onToggleTvMode,
  onTogglePhoneMode,
  onClose,
  onSwitchProfile,
  onCreateProfile,
  onUpdateProfile,
  onDeleteProfile,
  onOpenBackup,
  onSignInGoogle,
  onSignOutGoogle,
}: ProfileRoomModalProps) {
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileColor, setNewProfileColor] = useState('#34D399');
  const [newProfilePin, setNewProfilePin] = useState('');
  const [renameDraft, setRenameDraft] = useState(activeProfile.name);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pinChallengeProfile, setPinChallengeProfile] = useState<Profile | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRenameDraft(activeProfile.name);
  }, [activeProfile.id, activeProfile.name]);

  useRemoteFocusTrap({
    containerRef: modalRef,
    active: true,
    initialSelector: '[data-tv-primary="true"]',
  });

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
      ref={modalRef}
      className="fixed inset-0 z-40 bg-black/80 flex items-start justify-center overflow-y-auto p-5 sm:p-8 lg:p-12"
      role="dialog"
      aria-modal="true"
      aria-label="Profiles and settings"
    >
      <div className="w-full max-w-2xl bg-[#0D1322] border border-[#1F2D45] rounded-2xl p-6 sm:p-8 space-y-6 my-4 sm:my-8">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-semibold text-white">Profiles &amp; Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profiles and settings"
            className="w-11 h-11 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-200 hover:border-cyan-400 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* PIN Gate Sub-view */}
        {pinChallengeProfile && (
          <div className="p-4 rounded-xl bg-[#111827] border border-cyan-400/60 space-y-3">
            <div className="flex items-center gap-2 text-cyan-300 text-sm font-medium">
              <Lock className="w-4 h-4" aria-hidden="true" />
              Enter 4-digit PIN for {pinChallengeProfile.name}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitPin();
              }}
              className="flex gap-2"
            >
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
                type="submit"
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
            </form>
            {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
          </div>
        )}

        {/* Profiles */}
        <section className="space-y-3">
          <h3 className="text-xs font-medium text-slate-400">Switch or manage profiles</h3>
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
                  data-tv-primary={p.id === activeProfile.id ? 'true' : undefined}
                  onClick={() => attemptSwitch(p)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer rounded-lg p-1 focus:outline-none focus:ring-[3px] focus:ring-cyan-400 focus:ring-offset-2 focus:ring-offset-[#111827]"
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
                  confirmDeleteId === p.id ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteProfile(p.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[32px] px-2 rounded-md bg-rose-500/20 border border-rose-400 text-rose-200 text-[11px] font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[32px] px-2 rounded-md bg-[#0A0F1A] border border-[#1F2D45] text-slate-300 text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      aria-label={`Delete profile ${p.name}`}
                      className="w-8 h-8 rounded-md bg-[#0A0F1A] border border-[#1F2D45] text-slate-400 hover:text-rose-300 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )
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
              className="flex-1 min-w-[140px] min-h-[46px] px-3.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              aria-label="Optional 4-digit PIN for new profile"
              value={newProfilePin}
              onChange={(e) => setNewProfilePin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="PIN (opt)"
              className="w-24 min-h-[46px] px-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs font-mono text-slate-100 text-center"
            />
            <div className="flex gap-1.5">
              {COLORS.slice(0, 4).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewProfileColor(c)}
                  aria-label={`Color ${c}`}
                  className={`w-8 h-8 rounded-md border-2 ${newProfileColor === c ? 'border-white' : 'border-transparent'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="min-h-[46px] px-4 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add profile
            </button>
          </form>
        </section>

        {/* Active Profile Settings */}
        <section className="space-y-3 border-t border-[#1F2D45] pt-5">
          <h3 className="text-xs font-medium text-slate-400">Active profile settings ({activeProfile.name})</h3>
          <div className="flex flex-wrap gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (renameDraft.trim()) {
                  onUpdateProfile(activeProfile.id, { name: renameDraft.trim() });
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                aria-label="Rename active profile"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
              />
              <button
                type="submit"
                className="min-h-[40px] px-3 rounded-lg bg-[#162032] border border-[#1F2D45] text-xs text-slate-100 hover:border-cyan-400"
              >
                Rename
              </button>
            </form>
            <button
              type="button"
              onClick={() => onUpdateProfile(activeProfile.id, { audioCuesEnabled: !activeProfile.audioCuesEnabled })}
              className="min-h-[40px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-200 flex items-center gap-1.5"
            >
              {activeProfile.audioCuesEnabled ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />}
              Focus audio: {activeProfile.audioCuesEnabled ? 'On' : 'Off'}
            </button>
            {onToggleTvMode && (
              <button
                type="button"
                onClick={() => {
                  onToggleTvMode();
                  onClose();
                }}
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  tvMode
                    ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:border-cyan-400'
                }`}
              >
                <Tv className="w-3.5 h-3.5" aria-hidden="true" />
                TV Mode: {tvMode ? 'On' : 'Off'}
              </button>
            )}
            {onTogglePhoneMode && (
              <button
                type="button"
                onClick={() => {
                  onTogglePhoneMode();
                  onClose();
                }}
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  phoneMode
                    ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:border-cyan-400'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                Phone Mode: {phoneMode ? 'On' : 'Off'}
              </button>
            )}
          </div>
        </section>

        {/* Sync & Backup Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2D45] pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBackup();
              }}
              className="min-h-[42px] px-4 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 text-xs font-medium text-cyan-300 flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Backup, JSON &amp; QR transfer
            </button>
            <PWAInstallButton variant="compact" />
          </div>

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
