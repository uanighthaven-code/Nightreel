import type { NightReelStore, ProfileItemState } from '../types';

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function createShareCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function createEmptyStore(): NightReelStore {
  return {
    version: 1,
    rooms: [],
    profiles: [],
    itemsByProfile: {},
    collectionsByProfile: {},
    sourceSettingsByProfile: {},
    customEntriesByRoom: {},
    activeRoomId: null,
    activeProfileId: null,
    unlockedProfileIds: [],
    watchDatesByProfile: {},
    importedListsByProfile: {},
  };
}

/** Deterministic local PIN obfuscation hash (keeps raw 4-digit PIN out of state) */
export function hashPin(pin: string): string {
  const clean = pin.trim();
  if (!clean) return '';
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `pin_${(h >>> 0).toString(16)}`;
}

export function verifyPin(input: string, storedHash?: string): boolean {
  if (!storedHash) return true;
  return hashPin(input) === storedHash;
}

export function exportBackupJson(store: NightReelStore, stripPins = false): string {
  const clone: NightReelStore = {
    ...store,
    profiles: stripPins
      ? store.profiles.map((p) => ({ ...p, pinHash: undefined }))
      : store.profiles,
    unlockedProfileIds: [],
  };
  return JSON.stringify(clone, null, 2);
}

export function validateAndParseBackup(rawJson: string): {
  store?: NightReelStore;
  error?: string;
  summary?: { rooms: number; profiles: number; items: number };
} {
  try {
    const parsed = JSON.parse(rawJson) as Partial<NightReelStore>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.rooms) || !Array.isArray(parsed.profiles)) {
      return { error: 'This file does not look like a valid NightReel backup.' };
    }
    const itemsByProfile = parsed.itemsByProfile && typeof parsed.itemsByProfile === 'object' ? parsed.itemsByProfile : {};
    const itemCount = Object.values(itemsByProfile).reduce(
      (sum, m) => sum + (m && typeof m === 'object' ? Object.keys(m).length : 0),
      0
    );
    const store: NightReelStore = {
      version: 1,
      rooms: parsed.rooms,
      profiles: parsed.profiles,
      itemsByProfile,
      collectionsByProfile: parsed.collectionsByProfile || {},
      sourceSettingsByProfile: parsed.sourceSettingsByProfile || {},
      customEntriesByRoom: parsed.customEntriesByRoom || {},
      activeRoomId: parsed.activeRoomId || parsed.rooms[0]?.id || null,
      activeProfileId: parsed.activeProfileId || parsed.profiles[0]?.id || null,
      unlockedProfileIds: [],
      watchDatesByProfile: parsed.watchDatesByProfile || {},
      importedListsByProfile:
        parsed.importedListsByProfile && typeof parsed.importedListsByProfile === 'object'
          ? parsed.importedListsByProfile
          : {},
    };
    return {
      store,
      summary: {
        rooms: store.rooms.length,
        profiles: store.profiles.length,
        items: itemCount,
      },
    };
  } catch {
    return { error: 'Could not read JSON backup. Check that the text is complete.' };
  }
}

export function encodeSnapshotHash(title: string, items: ProfileItemState[]): string {
  const compact = {
    t: title.slice(0, 60),
    i: items.slice(0, 30).map((it) => ({
      id: it.itemId,
      n: it.title.slice(0, 80),
      y: it.year || 0,
      tp: it.type,
      st: it.status,
      pr: it.priority,
    })),
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSnapshotHash(encoded: string): {
  title: string;
  items: Array<{ id: string; title: string; year: number; type: 'movie' | 'tv' | 'anime'; status: string; priority: string }>;
} | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const bin = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as { t?: string; i?: Array<{ id: string; n: string; y: number; tp: 'movie' | 'tv' | 'anime'; st: string; pr: string }> };
    if (!Array.isArray(parsed?.i)) return null;
    return {
      title: parsed.t || 'Shared Watchlist',
      items: parsed.i.map((x) => ({
        id: x.id,
        title: x.n,
        year: x.y || 2024,
        type: x.tp || 'movie',
        status: x.st || 'watchlist',
        priority: x.pr || 'normal',
      })),
    };
  } catch {
    return null;
  }
}
