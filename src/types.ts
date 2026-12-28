export type MediaType = 'movie' | 'tv' | 'anime';
export type WatchStatus = 'watchlist' | 'watching' | 'completed' | 'dismissed';
export type WatchPriority = 'high' | 'normal' | 'someday';
export type RoomMode = 'solo' | 'shared';
export type EraFilter = 'all' | '80s' | '90s' | '2000s' | '2010s' | 'new';

export type NavTab =
  | 'home'
  | 'discover'
  | 'lists'
  | 'watchlist'
  | 'calendar'
  | 'foryou'
  | 'compare'
  | 'recap';

export interface EpisodeInfo {
  season: number;
  episode: number;
  title: string;
  airDate?: string;
  runtimeMin?: number;
  overview?: string;
}

export interface MediaItem {
  id: string;
  title: string;
  type: MediaType;
  year: number;
  runtimeMin: number;
  rating: number;
  popularity?: number;
  genres: string[];
  overview: string;
  posterUrl?: string;
  backdropUrl?: string;
  cast: string[];
  directors: string[];
  studio?: string;
  trailerUrl?: string;
  triggerWarnings: string[];
  tmdbId?: string;
  imdbId?: string;
  tvmazeId?: string;
  malId?: string;
  customEmbedUrl?: string;
  totalSeasons?: number;
  totalEpisodes?: number;
  episodes?: EpisodeInfo[];
  collectionId?: string;
  collectionName?: string;
  sourceProvider: 'tmdb' | 'tvmaze' | 'jikan' | 'itunes' | 'custom';
  isCustom?: boolean;
}

export interface EpisodeNote {
  note: string;
  timestampSec?: number;
  updatedAt: string;
}

export interface LastPlayed {
  itemId: string;
  title: string;
  type: MediaType;
  posterUrl?: string;
  season?: number;
  episode?: number;
  timestampSec?: number;
  updatedAt: string;
}

export interface ProfileItemState {
  itemId: string;
  title: string;
  type: MediaType;
  year?: number;
  runtimeMin?: number;
  genres: string[];
  posterUrl?: string;
  ratingAvg?: number;
  tmdbId?: string;
  imdbId?: string;
  status: WatchStatus;
  priority: WatchPriority;
  vibeTags: string[];
  rating?: number;
  loved: boolean;
  reactionMood?: string;
  notes: string;
  episodeNotes: Record<string, EpisodeNote>;
  watchedEpisodes: Record<string, boolean>;
  totalEpisodes?: number;
  lastSeason?: number;
  lastEpisode?: number;
  lastSourceId?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Collection {
  id: string;
  roomId: string;
  profileId: string;
  name: string;
  itemIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomSourceTemplate {
  id: string;
  label: string;
  moviePattern: string;
  tvPattern: string;
}

export interface SourceSettings {
  disabledSourceIds: string[];
  customTemplates: CustomSourceTemplate[];
  proxyPrefix: string;
  preferredOrder: string[];
  blockPopups?: boolean;
}

export interface SyncTimer {
  itemId: string;
  title: string;
  season?: number;
  episode?: number;
  targetEpochMs: number;
  startedByProfileId: string;
}

export interface Room {
  id: string;
  name: string;
  mode: RoomMode;
  ownerUid?: string;
  shareCode: string;
  syncTimer?: SyncTimer | null;
  createdAt: string;
  updatedAt: string;
}

export interface Profile {
  id: string;
  roomId: string;
  name: string;
  avatarGlyph: string;
  avatarColor: string;
  pinHash?: string;
  favoriteGenres: string[];
  preferredMaxRuntime: number;
  audioCuesEnabled: boolean;
  autoNextEnabled: boolean;
  theaterDimLevel: number;
  lastPlayed?: LastPlayed | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomEntry {
  id: string;
  roomId: string;
  title: string;
  type: MediaType;
  year: number;
  runtimeMin: number;
  genres: string[];
  cast: string[];
  directors: string[];
  studio?: string;
  overview: string;
  posterUrl?: string;
  tmdbId?: string;
  imdbId?: string;
  customEmbedUrl?: string;
  triggerWarnings: string[];
  createdAt: string;
  updatedAt: string;
}

export interface NightReelStore {
  version: number;
  rooms: Room[];
  profiles: Profile[];
  /** key: `${profileId}` -> `${itemId}` -> ProfileItemState */
  itemsByProfile: Record<string, Record<string, ProfileItemState>>;
  collectionsByProfile: Record<string, Collection[]>;
  sourceSettingsByProfile: Record<string, SourceSettings>;
  customEntriesByRoom: Record<string, CustomEntry[]>;
  activeRoomId: string | null;
  activeProfileId: string | null;
  unlockedProfileIds: string[];
  watchDatesByProfile: Record<string, string[]>;
  importedListsByProfile?: Record<string, ImportedList[]>;
}

export interface ImportedList {
  id: string;
  name: string;
  source: 'imdb' | 'letterboxd' | 'trakt' | 'tmdb' | 'curated' | 'csv' | 'text' | 'merged';
  curatedId?: string;
  sourceUrl?: string;
  description?: string;
  itemIds: string[];
  items: MediaItem[];
  importedAt: string;
}

export interface CuratedListSummary {
  id: string;
  name: string;
  sourceLabel: string;
  category: 'All-Time' | 'Movies' | 'Series & Anime' | 'Mood & Genre';
  description: string;
  count: number;
}

export interface ScheduleEntry {
  id: string;
  itemId: string;
  title: string;
  type: 'tv' | 'anime';
  episodeLabel: string;
  episodeTitle: string;
  airDate: string;
  airTime?: string;
  posterUrl?: string;
  network?: string;
  tmdbId?: string;
}

export interface UndoEntry {
  id: string;
  message: string;
  restore: () => void;
  expiresAt: number;
}

export interface CatalogHealth {
  tmdbConfigured: boolean;
  feeds: string[];
}
