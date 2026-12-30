import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, googleProvider, testFirestoreConnection } from './lib/firebase';
import {
  customEntryToMediaItem,
  fetchDiscoverCatalog,
  fetchItemDetails,
  fetchUpcomingSchedule,
  searchCatalog,
} from './lib/catalog';
import {
  loadCloudRoomsForUser,
  loadLocalStore,
  publishSnapshotToCloud,
  saveLocalStore,
  syncCollection,
  syncCreateRoom,
  syncCustomEntry,
  syncDeleteCollection,
  syncDeleteProfile,
  syncDeleteProfileItem,
  syncProfile,
  syncProfileItem,
  syncRoomSyncTimer,
  syncSourceSettings,
} from './lib/storage';
import {
  createId,
  createShareCode,
  decodeSnapshotHash,
  hashPin,
  validateAndParseBackup,
} from './utils/backup';
import { collectGenres, DEFAULT_DISCOVER_FILTERS, filterCatalog, type DiscoverFilterState } from './utils/filters';
import { buildRecommendations } from './utils/recommendations';
import { DEFAULT_SOURCE_SETTINGS } from './utils/sources';
import { computeWatchStats } from './utils/stats';
import { useGamepadNav } from './hooks/useGamepadNav';
import { TopBar } from './components/TopBar';
import { WelcomeSetup } from './components/WelcomeSetup';
import { HomeView } from './components/HomeView';
import { DiscoverView } from './components/DiscoverView';
import { WatchlistView } from './components/WatchlistView';
import { CalendarView } from './components/CalendarView';
import { ForYouView } from './components/ForYouView';
import { CompareView } from './components/CompareView';
import { RecapView } from './components/RecapView';
import { TitleDetailModal } from './components/TitleDetailModal';
import { PlayerStage } from './components/PlayerStage';
import { TvPlayer } from './components/TvPlayer';
import { RemotePlayer } from './components/RemotePlayer';
import { TonightPickModal } from './components/TonightPickModal';
import { SwipePickDeck } from './components/SwipePickDeck';
import { CustomEntryModal } from './components/CustomEntryModal';
import { ProfileRoomModal } from './components/ProfileRoomModal';
import { BackupQrModal } from './components/BackupQrModal';
import { ImportListModal } from './components/ImportListModal';
import { ListsView } from './components/ListsView';
import { UndoToast } from './components/UndoToast';
import { TvModeView } from './components/TvModeView';
import { TvSearchOverlay } from './components/TvSearchOverlay';
import { StartupPrompt } from './components/StartupPrompt';
import { PhoneModeShell } from './components/PhoneModeShell';
import { PhoneHomeView } from './components/PhoneHomeView';
import { PhoneDiscoverView } from './components/PhoneDiscoverView';
import { PhoneWatchlistView } from './components/PhoneWatchlistView';
import { PhoneSearchSheet } from './components/PhoneSearchSheet';
import { PhoneTitleDetailSheet } from './components/PhoneTitleDetailSheet';
import { MobilePlayer } from './components/MobilePlayer';
import { OfflineIndicator } from './components/OfflineIndicator';
import type {
  Collection,
  CustomEntry,
  ImportedList,
  MediaItem,
  NavTab,
  NightReelStore,
  Profile,
  ProfileItemState,
  Room,
  ScheduleEntry,
  SourceSettings,
  SyncTimer,
  UndoEntry,
} from './types';

export default function App() {
  const [store, setStore] = useState<NightReelStore>(() => loadLocalStore());
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [catalog, setCatalog] = useState<MediaItem[]>([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [hasMoreCatalog, setHasMoreCatalog] = useState(false);
  const [loadingMoreCatalog, setLoadingMoreCatalog] = useState(false);
  const [searchResults, setSearchResults] = useState<MediaItem[] | null>(null);
  const [tmdbConfigured, setTmdbConfigured] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchSeqRef = useRef(0);
  const [schedule, setSchedule] = useState<ScheduleEntry[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(false);

  const [filters, setFilters] = useState<DiscoverFilterState>(DEFAULT_DISCOVER_FILTERS);
  const [recSeed, setRecSeed] = useState(1);

  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [playingSession, setPlayingSession] = useState<{ item: MediaItem; season: number; episode: number } | null>(null);
  const [playerKind, setPlayerKind] = useState<'remote' | 'multi' | 'full'>('remote');
  const [showTonightPick, setShowTonightPick] = useState(false);
  const [showSwipeDeck, setShowSwipeDeck] = useState(false);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [showImportListModal, setShowImportListModal] = useState(false);
  const [browseListId, setBrowseListId] = useState<string | null>(null);
  const [showTvSearch, setShowTvSearch] = useState(false);
  const [showMobileMore, setShowMobileMore] = useState(false);
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [recapSection, setRecapSection] = useState<'overview' | 'journal'>('overview');
  const [deviceMode, setDeviceMode] = useState<'standard' | 'phone' | 'tv'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tv') === '1') return 'tv';
      if (params.get('phone') === '1') return 'phone';
      if (params.get('tv') === '0' || params.get('phone') === '0') return 'standard';
      const savedDevice = window.localStorage.getItem('nightreel_device_mode');
      if (savedDevice === 'tv' || savedDevice === 'phone' || savedDevice === 'standard') {
        return savedDevice;
      }
      const savedTv = window.localStorage.getItem('nightreel_tv_mode');
      if (savedTv === '1') return 'tv';
      const ua = navigator.userAgent || '';
      if (/Web0S|LG Browser|Xbox|SMART-TV|BRAVIA|Tizen|Roku|FireTV|AFT|AppleTV|PlayStation/i.test(ua)) {
        return 'tv';
      }
      if (
        /iPhone|iPod|Android.*Mobile|Windows Phone|Mobile Safari/i.test(ua) ||
        window.innerWidth < 768
      ) {
        return 'phone';
      }
      return 'standard';
    } catch {
      return 'standard';
    }
  });
  const tvMode = deviceMode === 'tv';
  const phoneMode = deviceMode === 'phone';
  const setDeviceModePersisted = useCallback((next: 'standard' | 'phone' | 'tv') => {
    setDeviceMode(next);
    setShowMobileMore(false);
    setShowMobileSearch(false);
    if (next !== 'tv') setShowTvSearch(false);
    try {
      window.localStorage.setItem('nightreel_device_mode', next);
      window.localStorage.setItem('nightreel_tv_mode', next === 'tv' ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, []);
  const [showStartupPrompt, setShowStartupPrompt] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (
        params.get('tv') === '1' ||
        params.get('tv') === '0' ||
        params.get('phone') === '1' ||
        params.get('phone') === '0'
      ) {
        return false;
      }
      if (window.localStorage.getItem('nightreel_mode_remembered') === '1') return false;
      const ua = navigator.userAgent || '';
      const isTvUa = /Web0S|LG Browser|Xbox|SMART-TV|BRAVIA|Tizen|Roku|FireTV|AFT|AppleTV|PlayStation/i.test(ua);
      const isPhoneDevice =
        !isTvUa &&
        (/iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua) || window.innerWidth < 768);
      if (isPhoneDevice) return false;
      return true;
    } catch {
      return true;
    }
  });
  const [undoQueue, setUndoQueue] = useState<UndoEntry[]>([]);
  const [snapshotBanner, setSnapshotBanner] = useState<{ title: string; count: number; items: Array<{ id: string; title: string; year: number; type: 'movie' | 'tv' | 'anime'; status: string; priority: string }> } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2800);
  }, []);

  const pushUndo = useCallback((message: string, restore: () => void) => {
    const id = createId('undo');
    const entry: UndoEntry = { id, message, restore, expiresAt: Date.now() + 10000 };
    setUndoQueue((prev) => [...prev, entry]);
    window.setTimeout(() => {
      setUndoQueue((prev) => prev.filter((x) => x.id !== id));
    }, 10000);
  }, []);

  // Persist locally immediately on every store update
  useEffect(() => {
    saveLocalStore(store);
  }, [store]);

  // Follow viewport resize only when no explicit mode is pinned via localStorage or URL
  useEffect(() => {
    const onResize = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('tv') || params.get('phone')) return;
        const pinned = window.localStorage.getItem('nightreel_device_mode');
        if (pinned) return;
        const ua = navigator.userAgent || '';
        if (/Web0S|LG Browser|Xbox|SMART-TV|BRAVIA|Tizen|Roku|FireTV|AFT|AppleTV|PlayStation/i.test(ua)) return;
        setDeviceMode(window.innerWidth < 768 ? 'phone' : 'standard');
      } catch {
        // ignore resize errors
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Startup connection check & auth listener
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u && u.emailVerified) {
        try {
          const cloud = await loadCloudRoomsForUser();
          if (cloud && cloud.rooms && cloud.rooms.length > 0) {
            setStore((prev) => {
              const mergedRooms = [...prev.rooms];
              for (const cr of cloud.rooms || []) {
                if (!mergedRooms.some((r) => r.id === cr.id)) mergedRooms.push(cr);
              }
              const mergedProfiles = [...prev.profiles];
              for (const cp of cloud.profiles || []) {
                if (!mergedProfiles.some((p) => p.id === cp.id)) mergedProfiles.push(cp);
              }
              return {
                ...prev,
                rooms: mergedRooms,
                profiles: mergedProfiles,
                itemsByProfile: { ...cloud.itemsByProfile, ...prev.itemsByProfile },
                collectionsByProfile: { ...cloud.collectionsByProfile, ...prev.collectionsByProfile },
                customEntriesByRoom: { ...cloud.customEntriesByRoom, ...prev.customEntriesByRoom },
                sourceSettingsByProfile: { ...cloud.sourceSettingsByProfile, ...prev.sourceSettingsByProfile },
                activeRoomId: prev.activeRoomId || mergedRooms[0]?.id || null,
                activeProfileId: prev.activeProfileId || mergedProfiles[0]?.id || null,
              };
            });
          } else {
            // Cloud has no rooms yet: push local family room + 4 preset profiles to Firestore
            const localNow = loadLocalStore();
            const roomToSync = localNow.rooms.find((r) => r.id === localNow.activeRoomId) || localNow.rooms[0];
            if (roomToSync) {
              const ownedRoom = { ...roomToSync, ownerUid: u.uid };
              await syncCreateRoom(ownedRoom).catch(() => {});
              const roomProfs = localNow.profiles.filter((p) => p.roomId === roomToSync.id);
              for (const prof of roomProfs) {
                await syncProfile(prof, true).catch(() => {});
              }
            }
          }
        } catch {
          // Offline or no cloud rooms yet
        }
      }
    });
    return unsub;
  }, []);

  // Subscribe to active room syncTimer when signed in (Press Play Together)
  useEffect(() => {
    if (!user || !user.emailVerified || !store.activeRoomId) return;
    const roomId = store.activeRoomId;
    const activeRoomObj = store.rooms.find((r) => r.id === roomId);
    if (!activeRoomObj?.ownerUid) return;

    const unsub = onSnapshot(
      doc(db, 'rooms', roomId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const remoteTimer = (data.syncTimer || null) as SyncTimer | null;
        setStore((prev) => ({
          ...prev,
          rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, syncTimer: remoteTimer } : r)),
        }));
      },
      () => {
        // Ignore transient offline snapshot issues gracefully
      }
    );
    return unsub;
  }, [user, store.activeRoomId]);

  // Check for shareable #snapshot= link
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#snapshot=')) {
      const decoded = decodeSnapshotHash(hash.replace('#snapshot=', ''));
      if (decoded && decoded.items.length > 0) {
        setSnapshotBanner({ title: decoded.title, count: decoded.items.length, items: decoded.items });
      }
    }
  }, []);

  // Load live catalog feeds from server proxy
  useEffect(() => {
    let alive = true;
    setLoadingCatalog(true);
    fetchDiscoverCatalog('all', 1)
      .then((res) => {
        if (!alive) return;
        setCatalog(res.items);
        setCatalogPage(res.page);
        setHasMoreCatalog(res.hasMore);
        setTmdbConfigured(res.tmdbConfigured);
      })
      .finally(() => alive && setLoadingCatalog(false));
    return () => {
      alive = false;
    };
  }, []);

  const handleLoadMoreCatalog = useCallback(async () => {
    if (loadingMoreCatalog || !hasMoreCatalog) return;
    setLoadingMoreCatalog(true);
    try {
      const nextPage = catalogPage + 1;
      const res = await fetchDiscoverCatalog('all', nextPage);
      setCatalog((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        const seenTitles = new Set(prev.map((i) => `${i.type}:${i.title.toLowerCase()}`));
        const additions = res.items.filter((it) => {
          const tKey = `${it.type}:${it.title.toLowerCase()}`;
          if (seen.has(it.id) || seenTitles.has(tKey)) return false;
          seen.add(it.id);
          seenTitles.add(tKey);
          return true;
        });
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setCatalogPage(res.page);
      setHasMoreCatalog(res.hasMore);
    } finally {
      setLoadingMoreCatalog(false);
    }
  }, [catalogPage, hasMoreCatalog, loadingMoreCatalog]);

  // Load release calendar lazily when opening Calendar tab
  useEffect(() => {
    if (activeTab !== 'calendar' || schedule.length > 0) return;
    setLoadingSchedule(true);
    fetchUpcomingSchedule()
      .then(setSchedule)
      .finally(() => setLoadingSchedule(false));
  }, [activeTab, schedule.length]);

  // Debounced live server search when user types in Discover search (guarded against stale races)
  useEffect(() => {
    const q = filters.searchQuery.trim();
    const seq = ++searchSeqRef.current;
    if (q.length < 2) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearching(true);
      searchCatalog(q, filters.type)
        .then((res) => {
          if (searchSeqRef.current === seq) setSearchResults(res);
        })
        .finally(() => {
          if (searchSeqRef.current === seq) setSearching(false);
        });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [filters.searchQuery, filters.type]);

  const activeRoom = useMemo(
    () => store.rooms.find((r) => r.id === store.activeRoomId) || store.rooms[0] || null,
    [store.rooms, store.activeRoomId]
  );

  const activeProfile = useMemo(() => {
    if (!activeRoom) return null;
    return (
      store.profiles.find((p) => p.id === store.activeProfileId && p.roomId === activeRoom.id) ||
      store.profiles.find((p) => p.roomId === activeRoom.id) ||
      store.profiles[0] ||
      null
    );
  }, [store.profiles, store.activeProfileId, activeRoom]);

  const roomProfiles = useMemo(
    () => (activeRoom ? store.profiles.filter((p) => p.roomId === activeRoom.id) : []),
    [store.profiles, activeRoom]
  );

  const otherProfiles = useMemo(
    () => (activeProfile ? roomProfiles.filter((p) => p.id !== activeProfile.id) : []),
    [roomProfiles, activeProfile]
  );

  const customMediaItems = useMemo(() => {
    if (!activeRoom) return [];
    return (store.customEntriesByRoom[activeRoom.id] || []).map(customEntryToMediaItem);
  }, [store.customEntriesByRoom, activeRoom]);

  const activeImportedLists = useMemo(
    () => (activeProfile ? store.importedListsByProfile?.[activeProfile.id] || [] : []),
    [store.importedListsByProfile, activeProfile]
  );

  const importedMediaItems = useMemo(() => {
    const out: MediaItem[] = [];
    for (const list of activeImportedLists) {
      for (const item of list.items || []) out.push(item);
    }
    return out;
  }, [activeImportedLists]);

  const unifiedCatalog = useMemo(() => {
    const seen = new Set<string>();
    const out: MediaItem[] = [];
    for (const item of [...customMediaItems, ...(searchResults || []), ...importedMediaItems, ...catalog]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  }, [customMediaItems, searchResults, importedMediaItems, catalog]);

  const activeItemStates = useMemo(
    () => (activeProfile ? store.itemsByProfile[activeProfile.id] || {} : {}),
    [store.itemsByProfile, activeProfile]
  );

  const activeCollections = useMemo(
    () => (activeProfile ? store.collectionsByProfile[activeProfile.id] || [] : []),
    [store.collectionsByProfile, activeProfile]
  );

  const activeSourceSettings = useMemo(
    () => (activeProfile ? store.sourceSettingsByProfile[activeProfile.id] || DEFAULT_SOURCE_SETTINGS : DEFAULT_SOURCE_SETTINGS),
    [store.sourceSettingsByProfile, activeProfile]
  );

  const filteredDiscover = useMemo(() => {
    const base = searchResults && searchResults.length > 0 ? [...customMediaItems, ...searchResults] : unifiedCatalog;
    return filterCatalog(base, filters);
  }, [searchResults, customMediaItems, unifiedCatalog, filters]);

  const allGenres = useMemo(() => collectGenres(unifiedCatalog), [unifiedCatalog]);

  const recommendations = useMemo(
    () => buildRecommendations(unifiedCatalog, activeItemStates, activeProfile, recSeed, 24, activeImportedLists),
    [unifiedCatalog, activeItemStates, activeProfile, recSeed, activeImportedLists]
  );

  const stats = useMemo(
    () => computeWatchStats(activeItemStates, activeProfile ? store.watchDatesByProfile[activeProfile.id] || [] : []),
    [activeItemStates, store.watchDatesByProfile, activeProfile]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (playingSession) return;
      const tag = (e.target as HTMLElement)?.tagName;
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape') {
        if (selectedItem) setSelectedItem(null);
        else if (showSwipeDeck) setShowSwipeDeck(false);
        else if (showMobileSearch) setShowMobileSearch(false);
        else if (showMobileMore) setShowMobileMore(false);
        else if (showTonightPick) setShowTonightPick(false);
        else if (showAddCustom) setShowAddCustom(false);
        else if (showProfileModal) setShowProfileModal(false);
        else if (showBackupModal) setShowBackupModal(false);
        else if (showImportListModal) setShowImportListModal(false);
        else if (showTvSearch) setShowTvSearch(false);
        return;
      }
      if (isInput) return;
      if (e.key === '/') {
        e.preventDefault();
        if (tvMode) {
          setShowTvSearch(true);
        } else if (phoneMode) {
          setShowMobileSearch(true);
        } else {
          setActiveTab('discover');
          window.setTimeout(() => document.getElementById('discover-search')?.focus(), 40);
        }
      } else if (e.key.toLowerCase() === 't' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setDeviceModePersisted(tvMode ? 'standard' : 'tv');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playingSession, tvMode, phoneMode, selectedItem, showSwipeDeck, showMobileSearch, showMobileMore, showTonightPick, showAddCustom, showProfileModal, showBackupModal, showImportListModal, showTvSearch, setDeviceModePersisted]);

  const anyOverlayOpen = Boolean(
    showStartupPrompt ||
    showTvSearch ||
    showMobileSearch ||
    showMobileMore ||
    playingSession ||
    selectedItem ||
    showSwipeDeck ||
    showTonightPick ||
    showAddCustom ||
    showProfileModal ||
    showBackupModal ||
    showImportListModal
  );

  const isCustomRemotePlayerOpen = Boolean(playingSession && tvMode && playerKind !== 'full');

  // Xbox Series S / Gamepad D-pad spatial focus navigation (yields to TV Mode & remote players' own deterministic engines)
  useGamepadNav({
    enabled: Boolean(activeProfile) && !showStartupPrompt && (!tvMode || (anyOverlayOpen && !isCustomRemotePlayerOpen)),
    audioCuesEnabled: Boolean(activeProfile?.audioCuesEnabled),
    onBack: () => {
      if (playingSession) {
        setPlayingSession(null);
        setPlayerKind('remote');
      } else if (selectedItem) setSelectedItem(null);
      else if (showSwipeDeck) setShowSwipeDeck(false);
      else if (showTonightPick) setShowTonightPick(false);
      else if (showAddCustom) setShowAddCustom(false);
      else if (showProfileModal) setShowProfileModal(false);
      else if (showBackupModal) setShowBackupModal(false);
      else if (showImportListModal) setShowImportListModal(false);
      else if (showTvSearch) setShowTvSearch(false);
      else if (activeTab !== 'home') setActiveTab('home');
    },
  });

  // --- Handlers ---

  const handleSignInGoogle = async () => {
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in — cloud sync enabled');
    } catch {
      notify('Sign-in cancelled or unavailable. Local mode stays active.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOutGoogle = async () => {
    await signOut(auth);
    notify('Signed out. Local data remains saved on this device.');
  };

  const handleCreateFirst = (data: {
    profileName: string;
    avatarGlyph: string;
    avatarColor: string;
    pin: string;
    favoriteGenres: string[];
    startInTvMode?: boolean;
  }) => {
    const now = new Date().toISOString();
    const room: Room = {
      id: createId('room'),
      name: 'My NightReel',
      mode: 'shared',
      ownerUid: user?.uid,
      shareCode: createShareCode(),
      syncTimer: null,
      createdAt: now,
      updatedAt: now,
    };
    const profile: Profile = {
      id: createId('prof'),
      roomId: room.id,
      name: data.profileName,
      avatarGlyph: data.avatarGlyph,
      avatarColor: data.avatarColor,
      pinHash: data.pin ? hashPin(data.pin) : undefined,
      favoriteGenres: data.favoriteGenres,
      preferredMaxRuntime: 0,
      audioCuesEnabled: false,
      autoNextEnabled: true,
      theaterDimLevel: 0,
      lastPlayed: null,
      createdAt: now,
      updatedAt: now,
    };
    setStore((prev) => ({
      ...prev,
      rooms: [...prev.rooms, room],
      profiles: [...prev.profiles, profile],
      activeRoomId: room.id,
      activeProfileId: profile.id,
    }));
    if (data.startInTvMode) {
      setDeviceModePersisted('tv');
    }
    void syncCreateRoom(room).then(() => syncProfile(profile, true)).catch(() => {});
  };

  const handleOpenItem = async (item: MediaItem) => {
    setSelectedItem(item);
    if (!item.isCustom && (item.id.startsWith('tvmaze-') || item.id.startsWith('jikan-') || item.id.startsWith('tmdb-'))) {
      setDetailsLoading(true);
      const enriched = await fetchItemDetails(item.id);
      setDetailsLoading(false);
      if (enriched) {
        setSelectedItem((curr) => (curr && curr.id === item.id ? { ...item, ...enriched } : curr));
        setCatalog((prev) => prev.map((c) => (c.id === item.id ? { ...c, ...enriched } : c)));
      }
    }
  };

  const upsertItemState = (item: MediaItem, patch: Partial<ProfileItemState>, targetProfileId?: string) => {
    const pid = targetProfileId || activeProfile?.id;
    const rid = activeRoom?.id;
    if (!pid || !rid) return;
    const now = new Date().toISOString();
    let updatedItem: ProfileItemState | null = null;
    let isCreate = false;

    setStore((prev) => {
      const pMap = prev.itemsByProfile[pid] || {};
      const existing = pMap[item.id];
      isCreate = !existing;
      const merged: ProfileItemState = {
        itemId: item.id,
        title: item.title,
        type: item.type,
        year: item.year,
        runtimeMin: item.runtimeMin,
        genres: item.genres,
        posterUrl: item.posterUrl,
        ratingAvg: item.rating,
        tmdbId: item.tmdbId,
        imdbId: item.imdbId,
        status: existing?.status || 'watchlist',
        priority: existing?.priority || 'normal',
        vibeTags: existing?.vibeTags || [],
        rating: existing?.rating,
        loved: existing?.loved || false,
        reactionMood: existing?.reactionMood,
        notes: existing?.notes || '',
        episodeNotes: existing?.episodeNotes || {},
        watchedEpisodes: existing?.watchedEpisodes || {},
        totalEpisodes: item.totalEpisodes ?? existing?.totalEpisodes,
        lastSeason: existing?.lastSeason,
        lastEpisode: existing?.lastEpisode,
        lastSourceId: existing?.lastSourceId,
        completedAt: existing?.completedAt,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        ...patch,
      };
      updatedItem = merged;
      const dates = prev.watchDatesByProfile[pid] || [];
      const today = now.slice(0, 10);
      const nextDates =
        patch.status === 'completed' || patch.watchedEpisodes
          ? Array.from(new Set([...dates, today]))
          : dates;

      return {
        ...prev,
        itemsByProfile: {
          ...prev.itemsByProfile,
          [pid]: { ...pMap, [item.id]: merged },
        },
        watchDatesByProfile: {
          ...prev.watchDatesByProfile,
          [pid]: nextDates,
        },
      };
    });

    if (updatedItem) {
      void syncProfileItem(rid, pid, updatedItem, isCreate).catch(() => {});
    }
  };

  const handleRemoveItemState = (itemId: string, title: string) => {
    if (!activeProfile || !activeRoom) return;
    const prevItem = store.itemsByProfile[activeProfile.id]?.[itemId];
    if (!prevItem) return;
    const pid = activeProfile.id;
    const rid = activeRoom.id;

    setStore((prev) => {
      const nextMap = { ...(prev.itemsByProfile[pid] || {}) };
      delete nextMap[itemId];
      return {
        ...prev,
        itemsByProfile: { ...prev.itemsByProfile, [pid]: nextMap },
      };
    });
    void syncDeleteProfileItem(rid, pid, itemId).catch(() => {});

    pushUndo(`Removed "${title}"`, () => {
      setStore((prev) => ({
        ...prev,
        itemsByProfile: {
          ...prev.itemsByProfile,
          [pid]: { ...(prev.itemsByProfile[pid] || {}), [itemId]: prevItem },
        },
      }));
      void syncProfileItem(rid, pid, prevItem, true).catch(() => {});
    });
  };

  const handleToggleWatchlist = (item: MediaItem) => {
    const existing = activeItemStates[item.id];
    const isSaved = existing?.status === 'watchlist' || existing?.status === 'watching';
    upsertItemState(item, {
      status: isSaved ? 'dismissed' : 'watchlist',
      priority: existing?.priority || 'normal',
    });
    notify(isSaved ? `Removed "${item.title}" from Watchlist` : `Saved "${item.title}" to Watchlist`);
  };

  const handleToggleFavoriteGenre = (genre: string) => {
    if (!activeProfile) return;
    const current = activeProfile.favoriteGenres || [];
    const exists = current.includes(genre);
    const nextGenres = exists ? current.filter((g) => g !== genre) : [...current, genre];
    const updated: Profile = {
      ...activeProfile,
      favoriteGenres: nextGenres,
      updatedAt: new Date().toISOString(),
    };
    setStore((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => (p.id === activeProfile.id ? updated : p)),
    }));
    void syncProfile(updated, false).catch(() => {});
  };

  const handlePlayItem = (item: MediaItem, season = 1, episode = 1) => {
    setSelectedItem(null);
    setShowTonightPick(false);
    setShowSwipeDeck(false);
    setPlayerKind(tvMode || phoneMode ? 'remote' : 'full');
    setPlayingSession({ item, season, episode });
  };

  const handleResumeLastPlayed = () => {
    const lp = activeProfile?.lastPlayed;
    if (!lp) return;
    const found = unifiedCatalog.find((c) => c.id === lp.itemId) || {
      id: lp.itemId,
      title: lp.title,
      type: lp.type,
      year: 2024,
      runtimeMin: 45,
      rating: 0,
      genres: [],
      overview: '',
      posterUrl: lp.posterUrl,
      cast: [],
      directors: [],
      triggerWarnings: [],
      sourceProvider: 'custom' as const,
    };
    handlePlayItem(found, lp.season || 1, lp.episode || 1);
  };

  const handleRecordPlayback = (
    item: MediaItem,
    season: number,
    episode: number,
    sourceId: string,
    timestampSec?: number
  ) => {
    if (!activeProfile) return;
    const now = new Date().toISOString();
    const epKey = `${season}-${episode}`;
    const existing = activeItemStates[item.id];
    const nextNotes =
      typeof timestampSec === 'number'
        ? {
            ...(existing?.episodeNotes || {}),
            [epKey]: {
              note: existing?.episodeNotes?.[epKey]?.note || '',
              timestampSec,
              updatedAt: now,
            },
          }
        : existing?.episodeNotes;

    upsertItemState(item, {
      status: existing?.status === 'completed' ? 'completed' : 'watching',
      lastSeason: season,
      lastEpisode: episode,
      lastSourceId: sourceId,
      ...(nextNotes ? { episodeNotes: nextNotes } : {}),
    });

    const updatedProfile: Profile = {
      ...activeProfile,
      lastPlayed: {
        itemId: item.id,
        title: item.title,
        type: item.type,
        posterUrl: item.posterUrl,
        season,
        episode,
        timestampSec: typeof timestampSec === 'number' ? timestampSec : activeProfile.lastPlayed?.timestampSec,
        updatedAt: now,
      },
      updatedAt: now,
    };
    setStore((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => (p.id === activeProfile.id ? updatedProfile : p)),
    }));
    void syncProfile(updatedProfile, false).catch(() => {});
  };

  const handleSaveSourceSettings = (next: SourceSettings) => {
    if (!activeProfile || !activeRoom) return;
    setStore((prev) => ({
      ...prev,
      sourceSettingsByProfile: { ...prev.sourceSettingsByProfile, [activeProfile.id]: next },
    }));
    void syncSourceSettings(activeRoom.id, activeProfile.id, next).catch(() => {});
  };

  const handleAddCustomEntry = (entry: Omit<CustomEntry, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const full: CustomEntry = { ...entry, id: createId('custom'), createdAt: now, updatedAt: now };
    setStore((prev) => ({
      ...prev,
      customEntriesByRoom: {
        ...prev.customEntriesByRoom,
        [entry.roomId]: [full, ...(prev.customEntriesByRoom[entry.roomId] || [])],
      },
    }));
    void syncCustomEntry(full, true).catch(() => {});
    notify(`Added "${full.title}" to your room`);
  };

  const handleCopyListToProfile = (targetProfileId: string) => {
    if (!activeProfile || !activeRoom) return;
    const srcItems = Object.values(activeItemStates).filter((i) => i.status === 'watchlist' || i.status === 'watching');
    if (srcItems.length === 0) {
      notify('No watchlist items to copy.');
      return;
    }
    const targetName = store.profiles.find((p) => p.id === targetProfileId)?.name || 'profile';
    const copied: ProfileItemState[] = [];
    setStore((prev) => {
      const targetMap = { ...(prev.itemsByProfile[targetProfileId] || {}) };
      for (const it of srcItems) {
        if (!targetMap[it.itemId]) {
          const cloned = { ...it };
          targetMap[it.itemId] = cloned;
          copied.push(cloned);
        }
      }
      return {
        ...prev,
        itemsByProfile: { ...prev.itemsByProfile, [targetProfileId]: targetMap },
      };
    });
    for (const cloned of copied) {
      void syncProfileItem(activeRoom.id, targetProfileId, cloned, true).catch(() => {});
    }
    notify(`Copied ${copied.length} new title(s) to ${targetName}`);
  };

  const handleSaveMultipleToWatchlist = useCallback(
    (items: MediaItem[], label: string) => {
      if (!activeProfile || !activeRoom || items.length === 0) return;
      const pid = activeProfile.id;
      const rid = activeRoom.id;
      const now = new Date().toISOString();
      const added: ProfileItemState[] = [];

      setStore((prev) => {
        const pMap = { ...(prev.itemsByProfile[pid] || {}) };
        for (const item of items) {
          if (pMap[item.id]) continue;
          const created: ProfileItemState = {
            itemId: item.id,
            title: item.title,
            type: item.type,
            year: item.year,
            runtimeMin: item.runtimeMin,
            genres: item.genres,
            posterUrl: item.posterUrl,
            ratingAvg: item.rating,
            tmdbId: item.tmdbId,
            imdbId: item.imdbId,
            status: 'watchlist',
            priority: 'normal',
            vibeTags: [],
            loved: false,
            notes: '',
            episodeNotes: {},
            watchedEpisodes: {},
            totalEpisodes: item.totalEpisodes,
            createdAt: now,
            updatedAt: now,
          };
          pMap[item.id] = created;
          added.push(created);
        }
        if (added.length === 0) return prev;
        return {
          ...prev,
          itemsByProfile: { ...prev.itemsByProfile, [pid]: pMap },
        };
      });

      // Avoid blasting Firestore if huge list; sync cleanly in background
      for (const created of added.slice(0, 40)) {
        void syncProfileItem(rid, pid, created, true).catch(() => {});
      }
      if (added.length > 0) {
        notify(`Saved ${added.length} new title(s) from "${label}" to Watchlist`);
      } else {
        notify(`All titles from "${label}" are already in your library`);
      }
    },
    [activeProfile, activeRoom, notify]
  );

  const handleAddImportedLists = useCallback(
    (lists: ImportedList[], alsoSaveToWatchlist: boolean) => {
      if (!activeProfile || lists.length === 0) return;
      const pid = activeProfile.id;
      setStore((prev) => {
        const current = prev.importedListsByProfile?.[pid] || [];
        const incomingKeys = new Set(lists.map((l) => l.curatedId || l.name));
        const kept = current.filter((l) => !incomingKeys.has(l.curatedId || l.name));
        const nextLists = [...lists, ...kept].slice(0, 20);
        return {
          ...prev,
          importedListsByProfile: {
            ...(prev.importedListsByProfile || {}),
            [pid]: nextLists,
          },
        };
      });
      if (alsoSaveToWatchlist) {
        const allItems = lists.flatMap((l) => l.items);
        handleSaveMultipleToWatchlist(
          allItems,
          lists.length === 1 ? lists[0].name : `${lists.length} lists`
        );
      } else {
        const total = lists.reduce((s, l) => s + l.items.length, 0);
        notify(
          lists.length === 1
            ? `Added "${lists[0].name}" (${total} titles)`
            : `Added ${lists.length} lists (${total} titles)`
        );
      }
      setRecSeed((s) => s + 1);
    },
    [activeProfile, handleSaveMultipleToWatchlist, notify]
  );

  const handleRemoveImportedList = useCallback(
    (listId: string) => {
      if (!activeProfile) return;
      const pid = activeProfile.id;
      const prevLists = store.importedListsByProfile?.[pid] || [];
      const removed = prevLists.find((l) => l.id === listId);
      if (!removed) return;

      setStore((prev) => ({
        ...prev,
        importedListsByProfile: {
          ...(prev.importedListsByProfile || {}),
          [pid]: (prev.importedListsByProfile?.[pid] || []).filter((l) => l.id !== listId),
        },
      }));
      setRecSeed((s) => s + 1);
      pushUndo(`Removed list "${removed.name}"`, () => {
        setStore((prev) => ({
          ...prev,
          importedListsByProfile: {
            ...(prev.importedListsByProfile || {}),
            [pid]: [removed, ...(prev.importedListsByProfile?.[pid] || []).filter((l) => l.id !== removed.id)],
          },
        }));
        setRecSeed((s) => s + 1);
      });
    },
    [activeProfile, store.importedListsByProfile, pushUndo]
  );

  const handleImportJson = (raw: string) => {
    const res = validateAndParseBackup(raw);
    if (res.store) {
      setStore(res.store);
      notify('Backup imported cleanly');
    }
    return res;
  };

  const handleStartSyncTimer = (item: MediaItem, season: number, episode: number, delaySec: number) => {
    if (!activeRoom || !activeProfile) return;
    const timer: SyncTimer = {
      itemId: item.id,
      title: item.title,
      season,
      episode,
      targetEpochMs: Date.now() + delaySec * 1000,
      startedByProfileId: activeProfile.id,
    };
    setStore((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => (r.id === activeRoom.id ? { ...r, syncTimer: timer } : r)),
    }));
    void syncRoomSyncTimer(activeRoom.id, timer).catch(() => {});
  };

  const handleCancelSyncTimer = () => {
    if (!activeRoom) return;
    setStore((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => (r.id === activeRoom.id ? { ...r, syncTimer: null } : r)),
    }));
    void syncRoomSyncTimer(activeRoom.id, null).catch(() => {});
  };

  const handleImportSharedSnapshot = () => {
    if (!snapshotBanner || !activeProfile) return;
    for (const it of snapshotBanner.items) {
      upsertItemState(
        {
          id: it.id,
          title: it.title,
          type: it.type,
          year: it.year,
          runtimeMin: 90,
          rating: 0,
          genres: [],
          overview: '',
          cast: [],
          directors: [],
          triggerWarnings: [],
          sourceProvider: 'custom',
        },
        { status: 'watchlist', priority: it.priority === 'high' ? 'high' : 'normal' }
      );
    }
    setSnapshotBanner(null);
    window.history.replaceState(null, '', window.location.pathname);
    notify(`Added shared watchlist "${snapshotBanner.title}"`);
  };

  // --- Blank First-Launch Screen ---
  if (!activeProfile || !activeRoom) {
    return (
      <WelcomeSetup
        onCreateFirst={handleCreateFirst}
        onImportJson={handleImportJson}
        onSignInGoogle={handleSignInGoogle}
        signedInEmail={user?.email}
        authBusy={authBusy}
      />
    );
  }

  if (showStartupPrompt) {
    return (
      <StartupPrompt
        profiles={roomProfiles}
        selectedProfileId={activeProfile.id}
        signedInEmail={user?.email}
        onSelectProfile={(pid) => setStore((prev) => ({ ...prev, activeProfileId: pid }))}
        onLaunch={(useTv, remember) => {
          const nextMode = useTv ? 'tv' : 'standard';
          setDeviceMode(nextMode);
          try {
            window.localStorage.setItem('nightreel_tv_mode', useTv ? '1' : '0');
            if (remember) {
              window.localStorage.setItem('nightreel_device_mode', nextMode);
              window.localStorage.setItem('nightreel_mode_remembered', '1');
            }
          } catch {
            // ignore storage errors
          }
          setShowStartupPrompt(false);
        }}
        onSignInGoogle={handleSignInGoogle}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0F1A] text-slate-100 flex flex-col">
      {tvMode ? (
        <TvModeView
          profile={activeProfile}
          catalog={unifiedCatalog}
          itemStates={activeItemStates}
          recommendations={recommendations}
          suspended={anyOverlayOpen}
          onPlayItem={handlePlayItem}
          onOpenItem={handleOpenItem}
          onToggleWatchlist={handleToggleWatchlist}
          onOpenSearch={() => setShowTvSearch(true)}
          onOpenTonightPick={() => setShowTonightPick(true)}
          onOpenSwipeDeck={() => setShowSwipeDeck(true)}
          onOpenProfiles={() => setShowProfileModal(true)}
          onExitTvMode={() => setDeviceModePersisted('standard')}
        />
      ) : phoneMode ? (
        <PhoneModeShell
          activeTab={activeTab}
          activeProfile={activeProfile}
          showMore={showMobileMore}
          onSelectTab={setActiveTab}
          onToggleMore={setShowMobileMore}
          onOpenSearch={() => setShowMobileSearch(true)}
          onOpenProfileModal={() => setShowProfileModal(true)}
          onOpenImportList={() => setShowImportListModal(true)}
          onOpenBackup={() => setShowBackupModal(true)}
          onOpenRecap={(section) => {
            setRecapSection(section);
            setActiveTab('recap');
          }}
          onSwitchToDesktop={() => setDeviceModePersisted('standard')}
          onSwitchToTv={() => setDeviceModePersisted('tv')}
        >
          {snapshotBanner && (
            <div className="mb-4 p-3 rounded-xl bg-cyan-400/10 border border-cyan-400/50 space-y-2">
              <p className="text-xs text-cyan-100">
                Shared snapshot: <strong>{snapshotBanner.title}</strong> ({snapshotBanner.count} titles)
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleImportSharedSnapshot}
                  className="min-h-[40px] px-3.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs"
                >
                  Import
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSnapshotBanner(null);
                    window.history.replaceState(null, '', window.location.pathname);
                  }}
                  className="min-h-[40px] px-3 rounded-lg text-xs text-slate-300"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {activeTab === 'home' && (
            <PhoneHomeView
              profile={activeProfile}
              itemStates={activeItemStates}
              catalog={unifiedCatalog}
              recommendations={recommendations}
              loadingCatalog={loadingCatalog}
              onOpenItem={handleOpenItem}
              onResumeLastPlayed={handleResumeLastPlayed}
              onPlayItem={handlePlayItem}
              onToggleWatchlist={handleToggleWatchlist}
              onRefreshForYou={() => setRecSeed((s) => s + 1)}
              onOpenTonightPick={() => setShowTonightPick(true)}
              onOpenSwipeDeck={() => setShowSwipeDeck(true)}
              onNavigate={(tab) => {
                if (tab === 'recap') setRecapSection('overview');
                setActiveTab(tab);
              }}
              onBrowseMood={(mood) => {
                setFilters({ ...DEFAULT_DISCOVER_FILTERS, mood });
                setActiveTab('discover');
              }}
            />
          )}

          {activeTab === 'discover' && (
            <PhoneDiscoverView
              items={filteredDiscover}
              allGenres={allGenres}
              filters={filters}
              itemStates={activeItemStates}
              loading={loadingCatalog}
              searching={searching}
              hasMoreCatalog={hasMoreCatalog}
              loadingMoreCatalog={loadingMoreCatalog}
              onLoadMoreCatalog={handleLoadMoreCatalog}
              onUpdateFilters={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
              onResetFilters={() => setFilters(DEFAULT_DISCOVER_FILTERS)}
              onOpenItem={handleOpenItem}
              onOpenAddCustom={() => setShowAddCustom(true)}
              onOpenTonightPick={() => setShowTonightPick(true)}
              onOpenSwipeDeck={() => setShowSwipeDeck(true)}
            />
          )}

          {activeTab === 'lists' && (
            <ListsView
              phoneMode={true}
              profileName={activeProfile.name}
              importedLists={activeImportedLists}
              itemStates={activeItemStates}
              initialBrowseListId={browseListId}
              onClearInitialBrowse={() => setBrowseListId(null)}
              onOpenImportModal={() => setShowImportListModal(true)}
              onAddImportedLists={handleAddImportedLists}
              onSaveMultipleToWatchlist={handleSaveMultipleToWatchlist}
              onRemoveImportedList={handleRemoveImportedList}
              onOpenItem={handleOpenItem}
              onPlayItem={handlePlayItem}
              onToggleWatchlist={handleToggleWatchlist}
            />
          )}

          {activeTab === 'watchlist' && (
            <PhoneWatchlistView
              itemStates={activeItemStates}
              catalog={unifiedCatalog}
              onOpenItem={handleOpenItem}
              onPlayItem={handlePlayItem}
              onUpdateStatus={(item, status) => {
                upsertItemState(item, {
                  status,
                  ...(status === 'completed' ? { completedAt: new Date().toISOString() } : {}),
                });
                notify(
                  status === 'completed'
                    ? `Marked "${item.title}" watched`
                    : `Moved "${item.title}" to Watchlist`
                );
              }}
              onRemoveItem={handleRemoveItemState}
              onClearCompleted={() => {
                const pid = activeProfile.id;
                const prevMap = store.itemsByProfile[pid] || {};
                const removedIds = Object.values(prevMap)
                  .filter((s) => s.status === 'completed')
                  .map((s) => s.itemId);
                if (removedIds.length === 0) return;
                setStore((prev) => {
                  const nextMap = { ...(prev.itemsByProfile[pid] || {}) };
                  for (const id of removedIds) delete nextMap[id];
                  return {
                    ...prev,
                    itemsByProfile: { ...prev.itemsByProfile, [pid]: nextMap },
                  };
                });
                for (const id of removedIds) {
                  void syncDeleteProfileItem(activeRoom.id, pid, id).catch(() => {});
                }
                notify(`Cleared ${removedIds.length} completed titles`);
              }}
              onOpenImportList={() => setShowImportListModal(true)}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              entries={schedule}
              loading={loadingSchedule}
              itemStates={activeItemStates}
              onOpenItem={handleOpenItem}
            />
          )}

          {activeTab === 'foryou' && (
            <ForYouView
              profile={activeProfile}
              recommendations={recommendations}
              itemStates={activeItemStates}
              importedLists={activeImportedLists}
              onRefresh={() => setRecSeed((s) => s + 1)}
              onOpenItem={handleOpenItem}
              onPlayItem={handlePlayItem}
              onQuickSave={(item) => handleToggleWatchlist(item)}
              onDismiss={(item) => {
                upsertItemState(item, { status: 'dismissed' });
                notify(`Dismissed "${item.title}"`);
              }}
              onOpenTonightPick={() => setShowTonightPick(true)}
              onOpenImportList={() => setShowImportListModal(true)}
              onBrowseList={(listId) => {
                setBrowseListId(listId);
                setActiveTab('lists');
              }}
              onBrowseGenre={(genre) => {
                setFilters({ ...DEFAULT_DISCOVER_FILTERS, genre });
                setActiveTab('discover');
              }}
              onToggleFavoriteGenre={handleToggleFavoriteGenre}
            />
          )}

          {activeTab === 'compare' && (
            <CompareView
              activeProfile={activeProfile}
              allProfiles={roomProfiles}
              itemsByProfile={store.itemsByProfile}
              catalog={unifiedCatalog}
              onOpenItem={handleOpenItem}
              onPlayItem={handlePlayItem}
              onCopyItemToActive={(st) => {
                upsertItemState(
                  {
                    id: st.itemId,
                    title: st.title,
                    type: st.type,
                    year: st.year || 2024,
                    runtimeMin: st.runtimeMin || 45,
                    rating: st.ratingAvg || 0,
                    genres: st.genres || [],
                    overview: '',
                    posterUrl: st.posterUrl,
                    cast: [],
                    directors: [],
                    triggerWarnings: [],
                    tmdbId: st.tmdbId,
                    imdbId: st.imdbId,
                    sourceProvider: 'custom',
                  },
                  { status: 'watchlist', priority: 'normal' }
                );
                notify(`Added "${st.title}" to ${activeProfile.name}'s list`);
              }}
              onOpenProfileModal={() => setShowProfileModal(true)}
            />
          )}

          {activeTab === 'recap' && (
            <RecapView
              profile={activeProfile}
              stats={stats}
              itemStates={activeItemStates}
              catalog={unifiedCatalog}
              initialSection={recapSection}
              onOpenItem={handleOpenItem}
              onBack={() => setActiveTab('home')}
            />
          )}
        </PhoneModeShell>
      ) : (
        <>
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeProfile={activeProfile}
        activeRoom={activeRoom}
        onOpenProfileModal={() => setShowProfileModal(true)}
        onQuickSearch={() => {
          setActiveTab('discover');
          window.setTimeout(() => document.getElementById('discover-search')?.focus(), 60);
        }}
        onEnterTvMode={() => setDeviceModePersisted('tv')}
        onEnterPhoneMode={() => setDeviceModePersisted('phone')}
      />

      <main className="flex-1 w-full max-w-[1380px] mx-auto px-5 sm:px-8 lg:px-10 py-6 lg:py-8">
        {snapshotBanner && (
          <div className="mb-6 p-4 rounded-xl bg-cyan-400/10 border border-cyan-400/50 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-cyan-100">
              Shared snapshot ready: <strong>{snapshotBanner.title}</strong> ({snapshotBanner.count} titles)
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleImportSharedSnapshot}
                className="min-h-[38px] px-4 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs"
              >
                Import to {activeProfile.name}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSnapshotBanner(null);
                  window.history.replaceState(null, '', window.location.pathname);
                }}
                className="min-h-[38px] px-3 rounded-lg text-xs text-slate-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {activeTab === 'home' && (
          <HomeView
            profile={activeProfile}
            itemStates={activeItemStates}
            catalog={unifiedCatalog}
            stats={stats}
            recommendations={recommendations}
            loadingCatalog={loadingCatalog}
            onOpenItem={handleOpenItem}
            onResumeLastPlayed={handleResumeLastPlayed}
            onPlayItem={handlePlayItem}
            onToggleWatchlist={handleToggleWatchlist}
            onRefreshForYou={() => setRecSeed((s) => s + 1)}
            onOpenTonightPick={() => setShowTonightPick(true)}
            onOpenSwipeDeck={() => setShowSwipeDeck(true)}
            onOpenJournal={() => {
              setRecapSection('journal');
              setActiveTab('recap');
            }}
            onNavigate={(tab) => {
              if (tab === 'recap') setRecapSection('overview');
              setActiveTab(tab);
            }}
            onBrowseWithFilters={(patch) => {
              setFilters({ ...DEFAULT_DISCOVER_FILTERS, ...patch });
              setActiveTab('discover');
            }}
            onBrowseMood={(mood) => {
              setFilters({ ...DEFAULT_DISCOVER_FILTERS, mood });
              setActiveTab('discover');
            }}
          />
        )}

        {activeTab === 'discover' && (
          <DiscoverView
            items={filteredDiscover}
            allGenres={allGenres}
            filters={filters}
            itemStates={activeItemStates}
            loading={loadingCatalog}
            searching={searching}
            tmdbConfigured={tmdbConfigured}
            hasMoreCatalog={hasMoreCatalog}
            loadingMoreCatalog={loadingMoreCatalog}
            onLoadMoreCatalog={handleLoadMoreCatalog}
            onUpdateFilters={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
            onResetFilters={() => setFilters(DEFAULT_DISCOVER_FILTERS)}
            onOpenItem={handleOpenItem}
            onPlayItem={handlePlayItem}
            onToggleWatchlist={handleToggleWatchlist}
            onOpenAddCustom={() => setShowAddCustom(true)}
            onOpenTonightPick={() => setShowTonightPick(true)}
            onOpenSwipeDeck={() => setShowSwipeDeck(true)}
          />
        )}

        {activeTab === 'lists' && (
          <ListsView
            profileName={activeProfile.name}
            importedLists={activeImportedLists}
            itemStates={activeItemStates}
            initialBrowseListId={browseListId}
            onClearInitialBrowse={() => setBrowseListId(null)}
            onOpenImportModal={() => setShowImportListModal(true)}
            onAddImportedLists={handleAddImportedLists}
            onSaveMultipleToWatchlist={handleSaveMultipleToWatchlist}
            onRemoveImportedList={handleRemoveImportedList}
            onOpenItem={handleOpenItem}
            onPlayItem={handlePlayItem}
            onToggleWatchlist={handleToggleWatchlist}
          />
        )}

        {activeTab === 'watchlist' && (
          <WatchlistView
            profile={activeProfile}
            otherProfiles={otherProfiles}
            itemStates={activeItemStates}
            collections={activeCollections}
            catalog={unifiedCatalog}
            onOpenItem={handleOpenItem}
            onPlayItem={handlePlayItem}
            onUpdatePriority={(item, priority) => {
              upsertItemState(item, { priority });
            }}
            onUpdateStatus={(item, status) => {
              upsertItemState(item, {
                status,
                ...(status === 'completed' ? { completedAt: new Date().toISOString() } : {}),
              });
              notify(
                status === 'completed'
                  ? `Marked "${item.title}" completed`
                  : `Moved "${item.title}" to Watchlist`
              );
            }}
            onRemoveItem={handleRemoveItemState}
            onClearCompleted={() => {
              const pid = activeProfile.id;
              const prevMap = store.itemsByProfile[pid] || {};
              const removedIds = Object.values(prevMap)
                .filter((s) => s.status === 'completed')
                .map((s) => s.itemId);
              if (removedIds.length === 0) return;
              setStore((prev) => {
                const nextMap = { ...(prev.itemsByProfile[pid] || {}) };
                for (const id of removedIds) delete nextMap[id];
                return {
                  ...prev,
                  itemsByProfile: { ...prev.itemsByProfile, [pid]: nextMap },
                };
              });
              for (const id of removedIds) {
                void syncDeleteProfileItem(activeRoom.id, pid, id).catch(() => {});
              }
              notify(`Cleared ${removedIds.length} completed titles`);
            }}
            onCreateCollection={(name) => {
              const now = new Date().toISOString();
              const col: Collection = {
                id: createId('col'),
                roomId: activeRoom.id,
                profileId: activeProfile.id,
                name,
                itemIds: [],
                createdAt: now,
                updatedAt: now,
              };
              setStore((prev) => ({
                ...prev,
                collectionsByProfile: {
                  ...prev.collectionsByProfile,
                  [activeProfile.id]: [...(prev.collectionsByProfile[activeProfile.id] || []), col],
                },
              }));
              void syncCollection(col, true).catch(() => {});
            }}
            onDeleteCollection={(colId, name) => {
              const pid = activeProfile.id;
              const prevList = store.collectionsByProfile[pid] || [];
              const target = prevList.find((c) => c.id === colId);
              setStore((prev) => ({
                ...prev,
                collectionsByProfile: {
                  ...prev.collectionsByProfile,
                  [pid]: (prev.collectionsByProfile[pid] || []).filter((c) => c.id !== colId),
                },
              }));
              void syncDeleteCollection(activeRoom.id, pid, colId).catch(() => {});
              if (target) {
                pushUndo(`Deleted collection "${name}"`, () => {
                  setStore((prev) => ({
                    ...prev,
                    collectionsByProfile: {
                      ...prev.collectionsByProfile,
                      [pid]: [...(prev.collectionsByProfile[pid] || []), target],
                    },
                  }));
                  void syncCollection(target, true).catch(() => {});
                });
              }
            }}
            onCopyListToProfile={handleCopyListToProfile}
            onOpenImportList={() => setShowImportListModal(true)}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarView
            entries={schedule}
            loading={loadingSchedule}
            itemStates={activeItemStates}
            onOpenItem={handleOpenItem}
          />
        )}

        {activeTab === 'foryou' && (
          <ForYouView
            profile={activeProfile}
            recommendations={recommendations}
            itemStates={activeItemStates}
            importedLists={activeImportedLists}
            onRefresh={() => setRecSeed((s) => s + 1)}
            onOpenItem={handleOpenItem}
            onPlayItem={handlePlayItem}
            onQuickSave={(item) => {
              handleToggleWatchlist(item);
            }}
            onDismiss={(item) => {
              upsertItemState(item, { status: 'dismissed' });
              notify(`Dismissed "${item.title}"`);
            }}
            onOpenTonightPick={() => setShowTonightPick(true)}
            onOpenImportList={() => setShowImportListModal(true)}
            onBrowseList={(listId) => {
              setBrowseListId(listId);
              setActiveTab('lists');
            }}
            onBrowseGenre={(genre) => {
              setFilters({ ...DEFAULT_DISCOVER_FILTERS, genre });
              setActiveTab('discover');
            }}
            onToggleFavoriteGenre={handleToggleFavoriteGenre}
          />
        )}

        {activeTab === 'compare' && (
          <CompareView
            activeProfile={activeProfile}
            allProfiles={roomProfiles}
            itemsByProfile={store.itemsByProfile}
            catalog={unifiedCatalog}
            onOpenItem={handleOpenItem}
            onPlayItem={handlePlayItem}
            onCopyItemToActive={(st) => {
              upsertItemState(
                {
                  id: st.itemId,
                  title: st.title,
                  type: st.type,
                  year: st.year || 2024,
                  runtimeMin: st.runtimeMin || 45,
                  rating: st.ratingAvg || 0,
                  genres: st.genres || [],
                  overview: '',
                  posterUrl: st.posterUrl,
                  cast: [],
                  directors: [],
                  triggerWarnings: [],
                  tmdbId: st.tmdbId,
                  imdbId: st.imdbId,
                  sourceProvider: 'custom',
                },
                { status: 'watchlist', priority: 'normal' }
              );
              notify(`Added "${st.title}" to ${activeProfile.name}'s list`);
            }}
            onOpenProfileModal={() => setShowProfileModal(true)}
          />
        )}

        {activeTab === 'recap' && (
          <RecapView
            profile={activeProfile}
            stats={stats}
            itemStates={activeItemStates}
            catalog={unifiedCatalog}
            initialSection={recapSection}
            onOpenItem={handleOpenItem}
            onBack={() => setActiveTab('home')}
          />
        )}
      </main>

      <footer className="border-t border-[#1F2D45] py-6 px-5 sm:px-8 lg:px-10">
        <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-4 text-sm text-slate-400">
          <span>NightReel · Profile: <span className="text-slate-200">{activeProfile.name}</span></span>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => {
                setRecapSection('overview');
                setActiveTab('recap');
              }}
              className="min-h-[40px] hover:text-cyan-300"
            >
              Year in Review
            </button>
            <button
              type="button"
              onClick={() => {
                setRecapSection('journal');
                setActiveTab('recap');
              }}
              className="min-h-[40px] hover:text-emerald-300"
            >
              Watch Journal
            </button>
            <button type="button" onClick={() => setDeviceModePersisted('phone')} className="min-h-[40px] hover:text-cyan-300">
              Phone Mode
            </button>
            <button type="button" onClick={() => setDeviceModePersisted('tv')} className="min-h-[40px] hover:text-cyan-300">
              TV Mode
            </button>
            <button type="button" onClick={() => setShowBackupModal(true)} className="min-h-[40px] hover:text-cyan-300">
              Backup &amp; QR Transfer
            </button>
            <button type="button" onClick={() => setShowProfileModal(true)} className="min-h-[40px] hover:text-cyan-300">
              Profiles &amp; Settings
            </button>
          </div>
        </div>
      </footer>
        </>
      )}

      {/* TV Mode Zero-Cursor Search Overlay (pauses while details or player is open) */}
      {showTvSearch && tvMode && !selectedItem && !playingSession && (
        <TvSearchOverlay
          catalog={unifiedCatalog}
          itemStates={activeItemStates}
          audioCuesEnabled={Boolean(activeProfile.audioCuesEnabled)}
          onClose={() => setShowTvSearch(false)}
          onOpenItem={handleOpenItem}
          onPlayItem={handlePlayItem}
        />
      )}

      {/* Quick Search Bottom Sheet (Phone Mode) */}
      {phoneMode && (
        <PhoneSearchSheet
          open={showMobileSearch}
          catalog={unifiedCatalog}
          itemStates={activeItemStates}
          onClose={() => setShowMobileSearch(false)}
          onOpenItem={handleOpenItem}
        />
      )}

      {/* Modals & Fullscreen Player */}
      {selectedItem && phoneMode && (
        <PhoneTitleDetailSheet
          item={selectedItem}
          detailsLoading={detailsLoading}
          state={activeItemStates[selectedItem.id]}
          otherProfiles={otherProfiles}
          onClose={() => setSelectedItem(null)}
          onPlay={handlePlayItem}
          onUpsertState={(item, patch) => upsertItemState(item, patch)}
          onRemoveState={handleRemoveItemState}
          onFilterByCredit={(credit) => {
            setFilters({ ...DEFAULT_DISCOVER_FILTERS, creditQuery: credit });
            setActiveTab('discover');
          }}
          onCopyToProfile={(targetPid, item) => {
            upsertItemState(item, { status: 'watchlist' }, targetPid);
            const name = store.profiles.find((p) => p.id === targetPid)?.name || 'profile';
            notify(`Copied "${item.title}" to ${name}`);
          }}
        />
      )}

      {selectedItem && !phoneMode && (
        <TitleDetailModal
          item={selectedItem}
          detailsLoading={detailsLoading}
          state={activeItemStates[selectedItem.id]}
          itemStates={activeItemStates}
          catalog={unifiedCatalog}
          otherProfiles={otherProfiles}
          onClose={() => setSelectedItem(null)}
          onPlay={handlePlayItem}
          onUpsertState={(item, patch) => upsertItemState(item, patch)}
          onRemoveState={handleRemoveItemState}
          onFilterByCredit={(credit) => {
            setFilters({ ...DEFAULT_DISCOVER_FILTERS, creditQuery: credit });
            setActiveTab('discover');
          }}
          onOpenItem={handleOpenItem}
          onCopyToProfile={(targetPid, item) => {
            upsertItemState(item, { status: 'watchlist' }, targetPid);
            const name = store.profiles.find((p) => p.id === targetPid)?.name || 'profile';
            notify(`Copied "${item.title}" to ${name}`);
          }}
        />
      )}

      {playingSession && tvMode && playerKind === 'remote' && (
        <RemotePlayer
          item={playingSession.item}
          initialSeason={playingSession.season}
          initialEpisode={playingSession.episode}
          profile={activeProfile}
          room={activeRoom}
          itemState={activeItemStates[playingSession.item.id]}
          sourceSettings={activeSourceSettings}
          onClose={() => {
            setPlayingSession(null);
            setPlayerKind('remote');
          }}
          onSwitchMultiServer={() => setPlayerKind('multi')}
          onOpenFullControls={() => setPlayerKind('full')}
          onRecordPlayback={handleRecordPlayback}
          onMarkEpisodeComplete={(item, s, e) => {
            const existing = activeItemStates[item.id];
            const epKey = `${s}-${e}`;
            upsertItemState(item, {
              status: item.type === 'movie' ? 'completed' : 'watching',
              completedAt: item.type === 'movie' ? new Date().toISOString() : existing?.completedAt,
              watchedEpisodes: { ...(existing?.watchedEpisodes || {}), [epKey]: true },
              lastSeason: s,
              lastEpisode: e,
            });
          }}
          onSaveMoodCheckIn={(item, mood, rating) => {
            upsertItemState(item, {
              reactionMood: mood,
              ...(rating ? { rating } : {}),
              loved: mood === 'Loved it',
            });
            notify(`Saved mood check-in: ${mood}`);
          }}
          onCancelSyncTimer={handleCancelSyncTimer}
        />
      )}

      {playingSession && tvMode && playerKind === 'multi' && (
        <TvPlayer
          item={playingSession.item}
          initialSeason={playingSession.season}
          initialEpisode={playingSession.episode}
          profile={activeProfile}
          room={activeRoom}
          itemState={activeItemStates[playingSession.item.id]}
          sourceSettings={activeSourceSettings}
          onClose={() => {
            setPlayingSession(null);
            setPlayerKind('remote');
          }}
          onOpenFullControls={() => setPlayerKind('full')}
          onRecordPlayback={handleRecordPlayback}
          onMarkEpisodeComplete={(item, s, e) => {
            const existing = activeItemStates[item.id];
            const epKey = `${s}-${e}`;
            upsertItemState(item, {
              status: item.type === 'movie' ? 'completed' : 'watching',
              completedAt: item.type === 'movie' ? new Date().toISOString() : existing?.completedAt,
              watchedEpisodes: { ...(existing?.watchedEpisodes || {}), [epKey]: true },
              lastSeason: s,
              lastEpisode: e,
            });
          }}
          onSaveMoodCheckIn={(item, mood, rating) => {
            upsertItemState(item, {
              reactionMood: mood,
              ...(rating ? { rating } : {}),
              loved: mood === 'Loved it',
            });
            notify(`Saved mood check-in: ${mood}`);
          }}
          onCancelSyncTimer={handleCancelSyncTimer}
        />
      )}

      {playingSession && phoneMode && playerKind !== 'full' && (
        <MobilePlayer
          item={playingSession.item}
          initialSeason={playingSession.season}
          initialEpisode={playingSession.episode}
          itemState={activeItemStates[playingSession.item.id]}
          sourceSettings={activeSourceSettings}
          onClose={() => {
            setPlayingSession(null);
            setPlayerKind('remote');
          }}
          onOpenFullControls={() => setPlayerKind('full')}
          onRecordPlayback={handleRecordPlayback}
          onMarkEpisodeComplete={(item, s, e) => {
            const existing = activeItemStates[item.id];
            const epKey = `${s}-${e}`;
            upsertItemState(item, {
              status: item.type === 'movie' ? 'completed' : 'watching',
              completedAt: item.type === 'movie' ? new Date().toISOString() : existing?.completedAt,
              watchedEpisodes: { ...(existing?.watchedEpisodes || {}), [epKey]: true },
              lastSeason: s,
              lastEpisode: e,
            });
            notify(`Marked S${s} E${e} watched`);
          }}
          onToggleWatchlist={handleToggleWatchlist}
          onSaveMoodCheckIn={(item, mood) => {
            upsertItemState(item, {
              reactionMood: mood,
              loved: mood === 'Loved it',
            });
            notify(`Saved mood check-in: ${mood}`);
          }}
        />
      )}

      {playingSession && ((!tvMode && !phoneMode) || playerKind === 'full') && (
        <PlayerStage
          item={playingSession.item}
          initialSeason={playingSession.season}
          initialEpisode={playingSession.episode}
          profile={activeProfile}
          room={activeRoom}
          itemState={activeItemStates[playingSession.item.id]}
          sourceSettings={activeSourceSettings}
          onClose={() => {
            setPlayingSession(null);
            setPlayerKind('remote');
          }}
          onSaveSourceSettings={handleSaveSourceSettings}
          onRecordPlayback={handleRecordPlayback}
          onMarkEpisodeComplete={(item, s, e) => {
            const existing = activeItemStates[item.id];
            const epKey = `${s}-${e}`;
            upsertItemState(item, {
              status: item.type === 'movie' ? 'completed' : 'watching',
              completedAt: item.type === 'movie' ? new Date().toISOString() : existing?.completedAt,
              watchedEpisodes: { ...(existing?.watchedEpisodes || {}), [epKey]: true },
              lastSeason: s,
              lastEpisode: e,
            });
          }}
          onSaveMoodCheckIn={(item, mood, rating) => {
            upsertItemState(item, {
              reactionMood: mood,
              ...(rating ? { rating } : {}),
              loved: mood === 'Loved it',
            });
            notify(`Saved mood check-in: ${mood}`);
          }}
          onStartSyncTimer={handleStartSyncTimer}
          onCancelSyncTimer={handleCancelSyncTimer}
          onUpdateDimLevel={(level) => {
            const next = { ...activeProfile, theaterDimLevel: level, updatedAt: new Date().toISOString() };
            setStore((prev) => ({
              ...prev,
              profiles: prev.profiles.map((p) => (p.id === activeProfile.id ? next : p)),
            }));
          }}
          onToggleAutoNext={(enabled) => {
            const next = { ...activeProfile, autoNextEnabled: enabled, updatedAt: new Date().toISOString() };
            setStore((prev) => ({
              ...prev,
              profiles: prev.profiles.map((p) => (p.id === activeProfile.id ? next : p)),
            }));
            void syncProfile(next, false).catch(() => {});
          }}
        />
      )}

      {showSwipeDeck && (
        <SwipePickDeck
          catalog={unifiedCatalog}
          itemStates={activeItemStates}
          hasMoreCatalog={hasMoreCatalog}
          loadingMore={loadingMoreCatalog}
          onLoadMore={handleLoadMoreCatalog}
          onClose={() => setShowSwipeDeck(false)}
          onPlay={(item) => handlePlayItem(item, 1, 1)}
          onOpenDetails={(item) => {
            setShowSwipeDeck(false);
            void handleOpenItem(item);
          }}
          onSave={(item) => {
            upsertItemState(item, { status: 'watchlist', priority: 'normal' });
            notify(`Saved "${item.title}" to Watchlist`);
          }}
          onPass={(item) => {
            upsertItemState(item, { status: 'dismissed' });
          }}
          onUndoLast={(item, _action, prevState) => {
            if (!activeProfile || !activeRoom) return;
            const pid = activeProfile.id;
            const rid = activeRoom.id;
            if (prevState) {
              setStore((prev) => ({
                ...prev,
                itemsByProfile: {
                  ...prev.itemsByProfile,
                  [pid]: { ...(prev.itemsByProfile[pid] || {}), [item.id]: prevState },
                },
              }));
              void syncProfileItem(rid, pid, prevState, false).catch(() => {});
            } else {
              setStore((prev) => {
                const nextMap = { ...(prev.itemsByProfile[pid] || {}) };
                delete nextMap[item.id];
                return {
                  ...prev,
                  itemsByProfile: { ...prev.itemsByProfile, [pid]: nextMap },
                };
              });
              void syncDeleteProfileItem(rid, pid, item.id).catch(() => {});
            }
            notify(`Undid swipe on "${item.title}"`);
          }}
        />
      )}

      {showTonightPick && (
        <TonightPickModal
          catalog={unifiedCatalog}
          itemStates={activeItemStates}
          onClose={() => setShowTonightPick(false)}
          onPlay={(item) => handlePlayItem(item, 1, 1)}
          onSaveHighPriority={(item) => {
            upsertItemState(item, { status: 'watchlist', priority: 'high' });
            notify(`Saved "${item.title}" as High Priority`);
          }}
        />
      )}

      {showAddCustom && (
        <CustomEntryModal
          roomId={activeRoom.id}
          onClose={() => setShowAddCustom(false)}
          onSave={handleAddCustomEntry}
        />
      )}

      {showProfileModal && (
        <ProfileRoomModal
          profiles={store.profiles}
          activeRoomId={activeRoom.id}
          activeProfile={activeProfile}
          signedInEmail={user?.email}
          tvMode={tvMode}
          phoneMode={phoneMode}
          onToggleTvMode={() => setDeviceModePersisted(tvMode ? 'standard' : 'tv')}
          onTogglePhoneMode={() => setDeviceModePersisted(phoneMode ? 'standard' : 'phone')}
          onClose={() => setShowProfileModal(false)}
          onSwitchProfile={(pid) => setStore((prev) => ({ ...prev, activeProfileId: pid }))}
          onCreateProfile={(data) => {
            const now = new Date().toISOString();
            const prof: Profile = {
              id: createId('prof'),
              roomId: activeRoom.id,
              name: data.name,
              avatarGlyph: data.avatarGlyph,
              avatarColor: data.avatarColor,
              pinHash: data.pin ? hashPin(data.pin) : undefined,
              favoriteGenres: [],
              preferredMaxRuntime: 0,
              audioCuesEnabled: false,
              autoNextEnabled: true,
              theaterDimLevel: 0,
              createdAt: now,
              updatedAt: now,
            };
            setStore((prev) => ({ ...prev, profiles: [...prev.profiles, prof] }));
            void syncProfile(prof, true).catch(() => {});
          }}
          onUpdateProfile={(pid, patch) => {
            let updated: Profile | null = null;
            setStore((prev) => ({
              ...prev,
              profiles: prev.profiles.map((p) => {
                if (p.id !== pid) return p;
                updated = {
                  ...p,
                  ...(patch.name ? { name: patch.name, avatarGlyph: patch.name[0].toUpperCase() } : {}),
                  ...(patch.avatarColor ? { avatarColor: patch.avatarColor } : {}),
                  ...(patch.audioCuesEnabled !== undefined ? { audioCuesEnabled: patch.audioCuesEnabled } : {}),
                  ...(patch.autoNextEnabled !== undefined ? { autoNextEnabled: patch.autoNextEnabled } : {}),
                  updatedAt: new Date().toISOString(),
                };
                return updated;
              }),
            }));
            if (updated) void syncProfile(updated, false).catch(() => {});
          }}
          onDeleteProfile={(pid) => {
            const target = store.profiles.find((p) => p.id === pid);
            if (!target) return;
            setStore((prev) => {
              const remaining = prev.profiles.filter((p) => p.id !== pid);
              const nextActive = prev.activeProfileId === pid ? remaining.find((p) => p.roomId === activeRoom.id)?.id || null : prev.activeProfileId;
              return { ...prev, profiles: remaining, activeProfileId: nextActive };
            });
            void syncDeleteProfile(target.roomId, pid).catch(() => {});
            pushUndo(`Deleted profile "${target.name}"`, () => {
              setStore((prev) => ({ ...prev, profiles: [...prev.profiles, target] }));
              void syncProfile(target, true).catch(() => {});
            });
          }}
          onOpenBackup={() => setShowBackupModal(true)}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
        />
      )}

      {showBackupModal && (
        <BackupQrModal
          store={store}
          activeProfile={activeProfile}
          activeItems={Object.values(activeItemStates)}
          onClose={() => setShowBackupModal(false)}
          onImportJson={handleImportJson}
          onPublishCloudSnapshot={async (title, items) => {
            const id = createId('snap');
            try {
              await publishSnapshotToCloud(id, title, items);
              return id;
            } catch {
              return null;
            }
          }}
        />
      )}

      {showImportListModal && (
        <ImportListModal
          profileName={activeProfile.name}
          importedLists={activeImportedLists}
          onClose={() => setShowImportListModal(false)}
          onOpenListsView={() => setActiveTab('lists')}
          onAddImportedLists={handleAddImportedLists}
          onRemoveImportedList={handleRemoveImportedList}
        />
      )}

      <OfflineIndicator phoneMode={phoneMode} />

      <UndoToast
        entries={undoQueue}
        phoneMode={phoneMode}
        onUndo={(id) => {
          const hit = undoQueue.find((u) => u.id === id);
          if (hit) hit.restore();
          setUndoQueue((prev) => prev.filter((u) => u.id !== id));
        }}
        onDismiss={(id) => setUndoQueue((prev) => prev.filter((u) => u.id !== id))}
      />

      {toastMsg && undoQueue.length === 0 && (
        <div
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 z-40 bg-[#162032] border border-[#2B3D5B] rounded-xl px-4 py-2.5 text-sm text-slate-100 ${
            phoneMode ? 'bottom-[74px]' : 'bottom-4'
          }`}
          role="status"
          aria-live="polite"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
