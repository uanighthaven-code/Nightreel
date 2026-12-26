import type { CustomSourceTemplate, MediaItem, SourceSettings } from '../types';

export interface VideoSource {
  id: string;
  label: string;
  note: string;
  moviePattern: string;
  tvPattern: string;
  supportsImdb?: boolean;
  allowSandbox?: boolean;
  isCustom?: boolean;
}

export const BUILT_IN_SOURCES: VideoSource[] = [
  {
    id: 'vidprime',
    label: 'VidPrime',
    note: 'Clean player that allows pop-up shield / sandboxing',
    moviePattern: 'https://vidprime.top/movie/{id}',
    tvPattern: 'https://vidprime.top/tv/{id}/{season}/{episode}',
    supportsImdb: false,
    allowSandbox: true,
  },
  {
    id: 'cinesrc',
    label: 'CineSrc',
    note: 'Subtitle-rich player that allows pop-up shield / sandboxing',
    moviePattern: 'https://cinesrc.st/embed/movie/{id}',
    tvPattern: 'https://cinesrc.st/embed/tv/{id}?s={season}&e={episode}',
    supportsImdb: false,
    allowSandbox: true,
  },
  {
    id: 'vidsrc-pm',
    label: 'VidSrc PM',
    note: 'Alternate mirror (allows pop-up shield / sandboxing)',
    moviePattern: 'https://vidsrc.pm/embed/movie/{id}',
    tvPattern: 'https://vidsrc.pm/embed/tv/{id}/{season}/{episode}',
    supportsImdb: true,
    allowSandbox: true,
  },
  {
    id: 'vidlink',
    label: 'VidLink',
    note: 'Fast primary player (TMDB ID, unsandboxed only)',
    moviePattern: 'https://vidlink.pro/movie/{id}',
    tvPattern: 'https://vidlink.pro/tv/{id}/{season}/{episode}',
    supportsImdb: false,
  },
  {
    id: 'vidfast',
    label: 'VidFast',
    note: 'Adaptive HD mirror (TMDB ID)',
    moviePattern: 'https://vidfast.pro/movie/{id}',
    tvPattern: 'https://vidfast.pro/tv/{id}/{season}/{episode}',
    supportsImdb: false,
  },
  {
    id: 'vidsrc-cc',
    label: 'VidSrc CC',
    note: 'Supports TMDB & IMDb IDs',
    moviePattern: 'https://vidsrc.cc/v2/embed/movie/{id}',
    tvPattern: 'https://vidsrc.cc/v2/embed/tv/{id}/{season}/{episode}',
    supportsImdb: true,
  },
  {
    id: 'vidsrc-to',
    label: 'VidSrc TO',
    note: 'Backup VidSrc cluster (TMDB & IMDb)',
    moviePattern: 'https://vidsrc.to/embed/movie/{id}',
    tvPattern: 'https://vidsrc.to/embed/tv/{id}/{season}/{episode}',
    supportsImdb: true,
  },
  {
    id: 'videasy',
    label: 'Videasy',
    note: 'Minimal player supporting TMDB IDs',
    moviePattern: 'https://player.videasy.net/movie/{id}',
    tvPattern: 'https://player.videasy.net/tv/{id}/{season}/{episode}',
    supportsImdb: false,
  },
  {
    id: '2embed',
    label: '2Embed',
    note: 'Supports TMDB & IMDb IDs',
    moviePattern: 'https://www.2embed.cc/embed/{id}',
    tvPattern: 'https://www.2embed.cc/embedtv/{id}&s={season}&e={episode}',
    supportsImdb: true,
  },
  {
    id: 'superembed',
    label: 'SuperEmbed',
    note: 'Multi-host backup aggregator',
    moviePattern: 'https://multiembed.mov/?video_id={id}&tmdb=1',
    tvPattern: 'https://multiembed.mov/?video_id={id}&tmdb=1&s={season}&e={episode}',
    supportsImdb: true,
  },
  {
    id: 'autoembed',
    label: 'AutoEmbed',
    note: 'Automatic mirror backup',
    moviePattern: 'https://player.autoembed.cc/embed/movie/{id}',
    tvPattern: 'https://player.autoembed.cc/embed/tv/{id}/{season}/{episode}',
    supportsImdb: true,
  },
];

export const DEFAULT_SOURCE_SETTINGS: SourceSettings = {
  disabledSourceIds: [],
  customTemplates: [],
  proxyPrefix: '',
  preferredOrder: BUILT_IN_SOURCES.map((s) => s.id),
  blockPopups: false,
};

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeProxyPrefix(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) return '';
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function getAllSources(settings: SourceSettings): VideoSource[] {
  const custom: VideoSource[] = (settings.customTemplates || []).map((tpl: CustomSourceTemplate) => ({
    id: tpl.id,
    label: tpl.label || 'Custom Source',
    note: 'Custom URL pattern',
    moviePattern: tpl.moviePattern,
    tvPattern: tpl.tvPattern || tpl.moviePattern,
    supportsImdb: true,
    isCustom: true,
  }));
  const combined = [...BUILT_IN_SOURCES, ...custom];
  const orderIndex = new Map<string, number>();
  (settings.preferredOrder || []).forEach((id, idx) => orderIndex.set(id, idx));
  return combined.sort((a, b) => {
    const ia = orderIndex.has(a.id) ? (orderIndex.get(a.id) as number) : 999;
    const ib = orderIndex.has(b.id) ? (orderIndex.get(b.id) as number) : 999;
    return ia - ib;
  });
}

export function getEnabledSources(settings: SourceSettings): VideoSource[] {
  const disabled = new Set(settings.disabledSourceIds || []);
  return getAllSources(settings).filter((s) => !disabled.has(s.id));
}

export function pickBestDefaultSourceId(
  item: MediaItem,
  settings: SourceSettings,
  preferredId?: string
): string {
  const enabled = getEnabledSources(settings);
  if (enabled.length === 0) return 'vidsrc-cc';
  const hasTmdb = Boolean(item.tmdbId && /^\d+$/.test(item.tmdbId.trim()));
  const hasImdb = Boolean(item.imdbId && /^tt\d+$/i.test(item.imdbId.trim()));

  if (preferredId && enabled.some((s) => s.id === preferredId)) {
    const pref = enabled.find((s) => s.id === preferredId)!;
    const okId = hasTmdb || !hasImdb || pref.supportsImdb !== false;
    const okSandbox = !settings.blockPopups || Boolean(pref.allowSandbox);
    if (okId && okSandbox) {
      return pref.id;
    }
  }

  if (settings.blockPopups) {
    const sbMatch = enabled.find((s) => s.allowSandbox && (hasTmdb || !hasImdb || s.supportsImdb));
    if (sbMatch) return sbMatch.id;
  }

  if (!hasTmdb && hasImdb) {
    const imdbCapable = enabled.find((s) => s.supportsImdb);
    if (imdbCapable) return imdbCapable.id;
  }

  return enabled[0].id;
}

export const POPUP_SHIELD_SANDBOX =
  'allow-scripts allow-same-origin allow-forms allow-presentation allow-orientation-lock';

export function getSandboxSources(settings: SourceSettings): VideoSource[] {
  const enabledSandbox = getEnabledSources(settings).filter((s) => s.allowSandbox);
  if (enabledSandbox.length > 0) return enabledSandbox;
  return BUILT_IN_SOURCES.filter((s) => s.allowSandbox);
}

export function pickBestSandboxSourceId(
  item: MediaItem,
  settings: SourceSettings,
  preferredId?: string
): string {
  const sandboxSources = getSandboxSources(settings);
  if (sandboxSources.length === 0) return 'vidprime';
  const hasTmdb = Boolean(item.tmdbId && /^\d+$/.test(item.tmdbId.trim()));
  const hasImdb = Boolean(item.imdbId && /^tt\d+$/i.test(item.imdbId.trim()));

  if (preferredId && sandboxSources.some((s) => s.id === preferredId)) {
    const pref = sandboxSources.find((s) => s.id === preferredId)!;
    if (hasTmdb || !hasImdb || pref.supportsImdb !== false) {
      return pref.id;
    }
  }

  if (!hasTmdb && hasImdb) {
    const imdbCapable = sandboxSources.find((s) => s.supportsImdb);
    if (imdbCapable) return imdbCapable.id;
  }

  return sandboxSources[0].id;
}

export function getNextSandboxSourceId(
  currentId: string,
  settings: SourceSettings
): string | null {
  const sandboxSources = getSandboxSources(settings);
  if (sandboxSources.length === 0) return null;
  const idx = sandboxSources.findIndex((s) => s.id === currentId);
  if (idx === -1) return sandboxSources[0].id;
  return sandboxSources[(idx + 1) % sandboxSources.length].id;
}

export function getNextSourceId(
  currentId: string,
  settings: SourceSettings
): string | null {
  const enabled = getEnabledSources(settings);
  if (enabled.length === 0) return null;
  const idx = enabled.findIndex((s) => s.id === currentId);
  if (idx === -1) return enabled[0].id;
  return enabled[(idx + 1) % enabled.length].id;
}

export function resolveEmbedIdentifier(item: MediaItem): string {
  if (item.tmdbId && item.tmdbId.trim()) return item.tmdbId.trim();
  if (item.imdbId && item.imdbId.trim()) return item.imdbId.trim();
  if (item.malId && item.malId.trim()) return item.malId.trim();
  if (item.tvmazeId && item.tvmazeId.trim()) return item.tvmazeId.trim();
  return item.id.replace(/^(tmdb-movie-|tmdb-tv-|tvmaze-|jikan-|itunes-|custom-)/, '');
}

export function buildSourceUrl(
  source: VideoSource,
  item: MediaItem,
  season = 1,
  episode = 1,
  proxyPrefix = ''
): { url: string; rawUrl: string; usesCustomDirect: boolean; missingExternalId: boolean; needsTmdbId: boolean } {
  if (item.customEmbedUrl && isSafeHttpUrl(item.customEmbedUrl)) {
    const safePrefix = normalizeProxyPrefix(proxyPrefix);
    const direct = item.customEmbedUrl.trim();
    return {
      url: safePrefix ? `${safePrefix}${encodeURIComponent(direct)}` : direct,
      rawUrl: direct,
      usesCustomDirect: true,
      missingExternalId: false,
      needsTmdbId: false,
    };
  }

  const hasTmdb = Boolean(item.tmdbId && /^\d+$/.test(item.tmdbId.trim()));
  const hasImdb = Boolean(item.imdbId && /^tt\d+$/i.test(item.imdbId.trim()));
  const needsTmdbId = !hasTmdb && source.supportsImdb === false;

  const identifier = resolveEmbedIdentifier(item);
  let pattern = item.type === 'movie' ? source.moviePattern : source.tvPattern || source.moviePattern;

  // Drop tmdb=1 flag on SuperEmbed when supplying an IMDb ID
  if (source.id === 'superembed' && !hasTmdb && hasImdb) {
    pattern = pattern.replace('&tmdb=1', '');
  }

  const rawUrl = pattern
    .replaceAll('{id}', encodeURIComponent(identifier))
    .replaceAll('{tmdb_id}', encodeURIComponent(item.tmdbId || identifier))
    .replaceAll('{imdb_id}', encodeURIComponent(item.imdbId || identifier))
    .replaceAll('{season}', String(Math.max(1, season)))
    .replaceAll('{episode}', String(Math.max(1, episode)))
    .replaceAll('{title}', encodeURIComponent(item.title));

  if (!isSafeHttpUrl(rawUrl)) {
    return { url: '', rawUrl: '', usesCustomDirect: false, missingExternalId: true, needsTmdbId };
  }

  const safePrefix = normalizeProxyPrefix(proxyPrefix);
  const missingExternalId = !hasTmdb && !hasImdb;
  return {
    url: safePrefix ? `${safePrefix}${encodeURIComponent(rawUrl)}` : rawUrl,
    rawUrl,
    usesCustomDirect: false,
    missingExternalId,
    needsTmdbId,
  };
}
