import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { createEmptyStore } from '../utils/backup';
import type {
  Collection,
  CustomEntry,
  NightReelStore,
  Profile,
  ProfileItemState,
  Room,
  SourceSettings,
  SyncTimer,
} from '../types';

const STORAGE_KEY = 'nightreel_store_v1';
const FAMILY_SEED_FLAG = 'nightreel_family_seeded_v1';

export const DEFAULT_FAMILY_PROFILES: ReadonlyArray<{
  id: string;
  name: string;
  avatarGlyph: string;
  avatarColor: string;
}> = [
  { id: 'prof-mom', name: 'Mom', avatarGlyph: 'M', avatarColor: '#F472B6' },
  { id: 'prof-wiam-hidayer', name: 'Wiam and Hidayer', avatarGlyph: 'W', avatarColor: '#34D399' },
  { id: 'prof-haroun', name: 'Haroun', avatarGlyph: 'H', avatarColor: '#22D3EE' },
  { id: 'prof-guest', name: 'Guest', avatarGlyph: 'G', avatarColor: '#FBBF24' },
];

export function buildDefaultFamilyProfiles(roomId: string, now = new Date().toISOString()): Profile[] {
  return DEFAULT_FAMILY_PROFILES.map((tpl) => ({
    id: tpl.id,
    roomId,
    name: tpl.name,
    avatarGlyph: tpl.avatarGlyph,
    avatarColor: tpl.avatarColor,
    favoriteGenres: [],
    preferredMaxRuntime: 0,
    audioCuesEnabled: false,
    autoNextEnabled: true,
    theaterDimLevel: 0,
    lastPlayed: null,
    createdAt: now,
    updatedAt: now,
  }));
}

export function ensureDefaultFamilyStore(base: NightReelStore): {
  store: NightReelStore;
  addedRoom: Room | null;
  addedProfiles: Profile[];
} {
  let alreadySeeded = false;
  try {
    alreadySeeded = window.localStorage.getItem(FAMILY_SEED_FLAG) === '1';
  } catch {
    alreadySeeded = false;
  }

  const now = new Date().toISOString();
  let rooms = [...base.rooms];
  let profiles = [...base.profiles];
  let activeRoomId = base.activeRoomId || rooms[0]?.id || null;
  let activeProfileId = base.activeProfileId || profiles[0]?.id || null;
  let addedRoom: Room | null = null;
  const addedProfiles: Profile[] = [];

  if (rooms.length === 0) {
    addedRoom = {
      id: 'room-family',
      name: 'Family NightReel',
      mode: 'shared',
      shareCode: 'FAMILY',
      syncTimer: null,
      createdAt: now,
      updatedAt: now,
    };
    rooms = [addedRoom];
    activeRoomId = addedRoom.id;
  }

  if (activeRoomId && (!alreadySeeded || profiles.length === 0)) {
    const existingNames = new Set(
      profiles
        .filter((p) => p.roomId === activeRoomId)
        .map((p) => p.name.trim().toLowerCase())
    );
    const existingIds = new Set(profiles.map((p) => p.id));

    for (const tpl of buildDefaultFamilyProfiles(activeRoomId, now)) {
      if (!existingNames.has(tpl.name.trim().toLowerCase())) {
        const finalProfile = existingIds.has(tpl.id)
          ? { ...tpl, id: `${tpl.id}-${activeRoomId.slice(-6)}` }
          : tpl;
        profiles.push(finalProfile);
        addedProfiles.push(finalProfile);
        existingNames.add(finalProfile.name.trim().toLowerCase());
        existingIds.add(finalProfile.id);
      }
    }

    if (!activeProfileId || !profiles.some((p) => p.id === activeProfileId)) {
      const haroun = profiles.find(
        (p) => p.roomId === activeRoomId && p.name.trim().toLowerCase() === 'haroun'
      );
      activeProfileId = haroun?.id || profiles[0]?.id || null;
    }

    try {
      window.localStorage.setItem(FAMILY_SEED_FLAG, '1');
    } catch {
      // Ignore storage errors
    }
  }

  return {
    store: {
      ...base,
      rooms,
      profiles,
      activeRoomId,
      activeProfileId,
    },
    addedRoom,
    addedProfiles,
  };
}

export function loadLocalStore(): NightReelStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const { store } = ensureDefaultFamilyStore(createEmptyStore());
      saveLocalStore(store);
      return store;
    }
    const parsed = JSON.parse(raw) as Partial<NightReelStore>;
    if (!parsed || !Array.isArray(parsed.rooms) || !Array.isArray(parsed.profiles)) {
      const { store } = ensureDefaultFamilyStore(createEmptyStore());
      saveLocalStore(store);
      return store;
    }
    const hydrated: NightReelStore = {
      version: 1,
      rooms: parsed.rooms,
      profiles: parsed.profiles,
      itemsByProfile: parsed.itemsByProfile || {},
      collectionsByProfile: parsed.collectionsByProfile || {},
      sourceSettingsByProfile: parsed.sourceSettingsByProfile || {},
      customEntriesByRoom: parsed.customEntriesByRoom || {},
      activeRoomId: parsed.activeRoomId || parsed.rooms[0]?.id || null,
      activeProfileId: parsed.activeProfileId || parsed.profiles[0]?.id || null,
      unlockedProfileIds: [],
      watchDatesByProfile: parsed.watchDatesByProfile || {},
      importedListsByProfile: parsed.importedListsByProfile || {},
    };
    const { store, addedRoom, addedProfiles } = ensureDefaultFamilyStore(hydrated);
    if (addedRoom || addedProfiles.length > 0) {
      saveLocalStore(store);
    }
    return store;
  } catch {
    const { store } = ensureDefaultFamilyStore(createEmptyStore());
    return store;
  }
}

export function saveLocalStore(store: NightReelStore): void {
  try {
    const sanitized: NightReelStore = {
      ...store,
      unlockedProfileIds: [],
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function requireVerifiedUid(): string | null {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  return user.uid;
}

export async function syncCreateRoom(room: Room): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const roomRef = doc(db, 'rooms', room.id);
  const memberRef = doc(db, 'rooms', room.id, 'members', uid);
  try {
    const batch = writeBatch(db);
    batch.set(roomRef, {
      id: room.id,
      name: room.name.slice(0, 80),
      mode: room.mode,
      ownerUid: uid,
      shareCode: room.shareCode,
      syncTimer: room.syncTimer || null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      uid,
      role: 'owner',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${room.id}`);
  }
}

export async function syncRoomSyncTimer(roomId: string, syncTimer: SyncTimer | null): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const roomRef = doc(db, 'rooms', roomId);
  try {
    await setDoc(
      roomRef,
      {
        syncTimer: syncTimer
          ? {
              itemId: syncTimer.itemId.slice(0, 128),
              title: syncTimer.title.slice(0, 120),
              season: syncTimer.season ?? null,
              episode: syncTimer.episode ?? null,
              targetEpochMs: syncTimer.targetEpochMs,
              startedByProfileId: syncTimer.startedByProfileId,
            }
          : null,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
  }
}

export async function syncProfile(profile: Profile, isCreate = false): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const ref = doc(db, 'rooms', profile.roomId, 'profiles', profile.id);
  const payload: Record<string, unknown> = {
    name: profile.name.slice(0, 60),
    avatarGlyph: profile.avatarGlyph.slice(0, 8),
    avatarColor: profile.avatarColor.slice(0, 32),
    pinHash: profile.pinHash || null,
    favoriteGenres: (profile.favoriteGenres || []).slice(0, 20),
    preferredMaxRuntime: profile.preferredMaxRuntime || 0,
    audioCuesEnabled: Boolean(profile.audioCuesEnabled),
    autoNextEnabled: Boolean(profile.autoNextEnabled),
    theaterDimLevel: Math.min(90, Math.max(0, profile.theaterDimLevel || 0)),
    lastPlayed: profile.lastPlayed
      ? {
          itemId: profile.lastPlayed.itemId.slice(0, 128),
          title: profile.lastPlayed.title.slice(0, 120),
          type: profile.lastPlayed.type,
          posterUrl: profile.lastPlayed.posterUrl?.slice(0, 512) || null,
          season: profile.lastPlayed.season ?? null,
          episode: profile.lastPlayed.episode ?? null,
          timestampSec: profile.lastPlayed.timestampSec ?? null,
          updatedAt: profile.lastPlayed.updatedAt,
        }
      : null,
    updatedAt: serverTimestamp(),
  };
  try {
    if (isCreate) {
      await setDoc(ref, {
        ...payload,
        id: profile.id,
        roomId: profile.roomId,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload, { merge: true });
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, `rooms/${profile.roomId}/profiles/${profile.id}`);
  }
}

export async function syncDeleteProfile(roomId: string, profileId: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'profiles', profileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `rooms/${roomId}/profiles/${profileId}`);
  }
}

export async function syncProfileItem(roomId: string, profileId: string, item: ProfileItemState, isCreate = false): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const path = `rooms/${roomId}/profiles/${profileId}/items/${item.itemId}`;
  const ref = doc(db, 'rooms', roomId, 'profiles', profileId, 'items', item.itemId);
  const payload: Record<string, unknown> = {
    title: item.title.slice(0, 200),
    type: item.type,
    year: item.year ?? null,
    runtimeMin: item.runtimeMin ?? null,
    genres: (item.genres || []).slice(0, 15),
    posterUrl: item.posterUrl?.slice(0, 512) || null,
    ratingAvg: item.ratingAvg ?? null,
    tmdbId: item.tmdbId?.slice(0, 40) || null,
    imdbId: item.imdbId?.slice(0, 40) || null,
    status: item.status,
    priority: item.priority,
    vibeTags: (item.vibeTags || []).slice(0, 12),
    rating: typeof item.rating === 'number' ? item.rating : null,
    loved: Boolean(item.loved),
    reactionMood: item.reactionMood?.slice(0, 40) || null,
    notes: (item.notes || '').slice(0, 4000),
    episodeNotes: item.episodeNotes || {},
    watchedEpisodes: item.watchedEpisodes || {},
    totalEpisodes: item.totalEpisodes ?? null,
    lastSeason: item.lastSeason ?? null,
    lastEpisode: item.lastEpisode ?? null,
    lastSourceId: item.lastSourceId?.slice(0, 64) || null,
    completedAt: item.completedAt || null,
    updatedAt: serverTimestamp(),
  };
  try {
    if (isCreate) {
      await setDoc(ref, {
        ...payload,
        itemId: item.itemId,
        roomId,
        profileId,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload, { merge: true });
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function syncDeleteProfileItem(roomId: string, profileId: string, itemId: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const path = `rooms/${roomId}/profiles/${profileId}/items/${itemId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'profiles', profileId, 'items', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncCustomEntry(entry: CustomEntry, isCreate = true): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const path = `rooms/${entry.roomId}/customEntries/${entry.id}`;
  try {
    const ref = doc(db, 'rooms', entry.roomId, 'customEntries', entry.id);
    const payload = {
      title: entry.title.slice(0, 200),
      type: entry.type,
      year: entry.year,
      runtimeMin: entry.runtimeMin,
      genres: entry.genres.slice(0, 15),
      cast: entry.cast.slice(0, 30),
      directors: entry.directors.slice(0, 10),
      studio: entry.studio?.slice(0, 120) || null,
      overview: entry.overview.slice(0, 4000),
      posterUrl: entry.posterUrl?.slice(0, 512) || null,
      tmdbId: entry.tmdbId?.slice(0, 40) || null,
      imdbId: entry.imdbId?.slice(0, 40) || null,
      customEmbedUrl: entry.customEmbedUrl?.slice(0, 512) || null,
      triggerWarnings: entry.triggerWarnings.slice(0, 15),
      updatedAt: serverTimestamp(),
    };
    if (isCreate) {
      await setDoc(ref, {
        ...payload,
        id: entry.id,
        roomId: entry.roomId,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload, { merge: true });
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function syncCollection(col: Collection, isCreate = true): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const path = `rooms/${col.roomId}/profiles/${col.profileId}/collections/${col.id}`;
  try {
    const ref = doc(db, 'rooms', col.roomId, 'profiles', col.profileId, 'collections', col.id);
    if (isCreate) {
      await setDoc(ref, {
        id: col.id,
        roomId: col.roomId,
        profileId: col.profileId,
        ownerUid: uid,
        name: col.name.slice(0, 80),
        itemIds: col.itemIds.slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          name: col.name.slice(0, 80),
          itemIds: col.itemIds.slice(0, 200),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function syncDeleteCollection(roomId: string, profileId: string, collectionId: string): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const path = `rooms/${roomId}/profiles/${profileId}/collections/${collectionId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'profiles', profileId, 'collections', collectionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncSourceSettings(roomId: string, profileId: string, settings: SourceSettings): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  const path = `rooms/${roomId}/profiles/${profileId}/settings/sources`;
  try {
    await setDoc(doc(db, 'rooms', roomId, 'profiles', profileId, 'settings', 'sources'), {
      roomId,
      profileId,
      ownerUid: uid,
      disabledSourceIds: settings.disabledSourceIds.slice(0, 40),
      customTemplates: settings.customTemplates.slice(0, 15),
      proxyPrefix: settings.proxyPrefix.slice(0, 300),
      preferredOrder: settings.preferredOrder.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadCloudRoomsForUser(): Promise<Partial<NightReelStore> | null> {
  const uid = requireVerifiedUid();
  if (!uid) return null;
  try {
    const roomsQ = query(collection(db, 'rooms'), where('ownerUid', '==', uid), limit(15));
    const roomSnap = await getDocs(roomsQ);
    if (roomSnap.empty) return null;

    const rooms: Room[] = [];
    const profiles: Profile[] = [];
    const itemsByProfile: Record<string, Record<string, ProfileItemState>> = {};
    const collectionsByProfile: Record<string, Collection[]> = {};
    const customEntriesByRoom: Record<string, CustomEntry[]> = {};
    const sourceSettingsByProfile: Record<string, SourceSettings> = {};

    for (const rDoc of roomSnap.docs) {
      const r = rDoc.data();
      rooms.push({
        id: r.id,
        name: r.name,
        mode: r.mode,
        ownerUid: r.ownerUid,
        shareCode: r.shareCode,
        syncTimer: r.syncTimer || null,
        createdAt: r.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
        updatedAt: r.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
      });

      const [profSnap, customSnap] = await Promise.all([
        getDocs(query(collection(db, 'rooms', rDoc.id, 'profiles'), limit(20))),
        getDocs(query(collection(db, 'rooms', rDoc.id, 'customEntries'), limit(50))),
      ]);

      customEntriesByRoom[rDoc.id] = customSnap.docs.map((c) => {
        const d = c.data();
        return {
          id: d.id,
          roomId: d.roomId,
          title: d.title,
          type: d.type,
          year: d.year || 2024,
          runtimeMin: d.runtimeMin || 100,
          genres: d.genres || [],
          cast: d.cast || [],
          directors: d.directors || [],
          studio: d.studio || undefined,
          overview: d.overview || '',
          posterUrl: d.posterUrl || undefined,
          tmdbId: d.tmdbId || undefined,
          imdbId: d.imdbId || undefined,
          customEmbedUrl: d.customEmbedUrl || undefined,
          triggerWarnings: d.triggerWarnings || [],
          createdAt: d.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
          updatedAt: d.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
        };
      });

      for (const pDoc of profSnap.docs) {
        const p = pDoc.data();
        profiles.push({
          id: p.id,
          roomId: p.roomId,
          name: p.name,
          avatarGlyph: p.avatarGlyph,
          avatarColor: p.avatarColor,
          pinHash: p.pinHash || undefined,
          favoriteGenres: p.favoriteGenres || [],
          preferredMaxRuntime: p.preferredMaxRuntime || 0,
          audioCuesEnabled: Boolean(p.audioCuesEnabled),
          autoNextEnabled: p.autoNextEnabled !== false,
          theaterDimLevel: p.theaterDimLevel || 0,
          lastPlayed: p.lastPlayed || null,
          createdAt: p.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
          updatedAt: p.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
        });

        const [itemsSnap, colsSnap, srcDoc] = await Promise.all([
          getDocs(query(collection(db, 'rooms', rDoc.id, 'profiles', pDoc.id, 'items'), limit(200))),
          getDocs(query(collection(db, 'rooms', rDoc.id, 'profiles', pDoc.id, 'collections'), limit(30))),
          getDoc(doc(db, 'rooms', rDoc.id, 'profiles', pDoc.id, 'settings', 'sources')),
        ]);

        const iMap: Record<string, ProfileItemState> = {};
        for (const it of itemsSnap.docs) {
          const d = it.data();
          iMap[d.itemId] = {
            itemId: d.itemId,
            title: d.title,
            type: d.type,
            year: d.year ?? undefined,
            runtimeMin: d.runtimeMin ?? undefined,
            genres: d.genres || [],
            posterUrl: d.posterUrl || undefined,
            ratingAvg: d.ratingAvg ?? undefined,
            tmdbId: d.tmdbId || undefined,
            imdbId: d.imdbId || undefined,
            status: d.status,
            priority: d.priority,
            vibeTags: d.vibeTags || [],
            rating: typeof d.rating === 'number' ? d.rating : undefined,
            loved: Boolean(d.loved),
            reactionMood: d.reactionMood || undefined,
            notes: d.notes || '',
            episodeNotes: d.episodeNotes || {},
            watchedEpisodes: d.watchedEpisodes || {},
            totalEpisodes: d.totalEpisodes ?? undefined,
            lastSeason: d.lastSeason ?? undefined,
            lastEpisode: d.lastEpisode ?? undefined,
            lastSourceId: d.lastSourceId || undefined,
            completedAt: d.completedAt || undefined,
            createdAt: d.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            updatedAt: d.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
          };
        }
        itemsByProfile[pDoc.id] = iMap;

        collectionsByProfile[pDoc.id] = colsSnap.docs.map((c) => {
          const d = c.data();
          return {
            id: d.id,
            roomId: d.roomId,
            profileId: d.profileId,
            name: d.name,
            itemIds: d.itemIds || [],
            createdAt: d.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            updatedAt: d.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
          };
        });

        if (srcDoc.exists()) {
          const sd = srcDoc.data();
          sourceSettingsByProfile[pDoc.id] = {
            disabledSourceIds: sd.disabledSourceIds || [],
            customTemplates: sd.customTemplates || [],
            proxyPrefix: sd.proxyPrefix || '',
            preferredOrder: sd.preferredOrder || [],
          };
        }
      }
    }

    return {
      rooms,
      profiles,
      itemsByProfile,
      collectionsByProfile,
      customEntriesByRoom,
      sourceSettingsByProfile,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'rooms');
  }
}

export async function publishSnapshotToCloud(id: string, title: string, items: ProfileItemState[]): Promise<void> {
  const uid = requireVerifiedUid();
  if (!uid) return;
  try {
    await setDoc(doc(db, 'snapshots', id), {
      id,
      ownerUid: uid,
      title: title.slice(0, 120),
      itemCount: items.length,
      payloadItems: items.slice(0, 100).map((it) => ({
        itemId: it.itemId,
        title: it.title,
        type: it.type,
        year: it.year || 2024,
        status: it.status,
        priority: it.priority,
      })),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `snapshots/${id}`);
  }
}
