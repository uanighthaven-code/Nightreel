// server.ts
import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var TMDB_KEY = process.env.TMDB_API_KEY?.trim() || "";
var CACHE_TTL_MS = 10 * 60 * 1e3;
var cache = /* @__PURE__ */ new Map();
function getCached(key) {
  const hit = cache.get(key);
  if (!hit || Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.data;
}
function setCached(key, data) {
  if (cache.size > 120) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
  return data;
}
async function fetchJson(url, timeoutMs = 6500) {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "Accept": "application/json",
        "User-Agent": "NightReel/1.0"
      }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
function stripHtml(input) {
  if (!input) return "";
  return input.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
function inferTriggerWarnings(text, genres) {
  const lower = `${text} ${genres.join(" ")}`.toLowerCase();
  const warnings = [];
  if (/\b(dog dies|animal abuse|animal harm|animal cruelty|pet dies|horse dies)\b/.test(lower)) {
    warnings.push("Animal harm");
  }
  if (/\b(sexual assault|rape|abuse)\b/.test(lower)) {
    warnings.push("Sexual violence / abuse");
  }
  if (/\b(suicide|self-harm|self harm)\b/.test(lower)) {
    warnings.push("Self-harm themes");
  }
  if (/\b(gore|brutal|torture|slasher|graphic violence)\b/.test(lower)) {
    warnings.push("Graphic violence");
  }
  if (/\b(strobe|flashing lights|epilepsy)\b/.test(lower)) {
    warnings.push("Flashing lights");
  }
  return warnings;
}
function slugId(prefix, raw) {
  return `${prefix}-${String(raw).replace(/[^a-zA-Z0-9_-]/g, "")}`;
}
function upgradeItunesArt(url) {
  if (!url) return void 0;
  return url.replace(/\d+x\d+bb/, "600x900bb");
}
var TMDB_GENRES = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10765: "Sci-Fi & Fantasy",
  10768: "War & Politics"
};
function mapTmdbItem(item, fallbackType) {
  const isAnime = (item.genre_ids || []).includes(16) && item.original_language === "ja";
  const baseType = item.media_type === "tv" || fallbackType === "tv" ? "tv" : "movie";
  const type = isAnime ? "anime" : baseType;
  const dateStr = item.release_date || item.first_air_date || "";
  const year = dateStr ? Number(dateStr.slice(0, 4)) || (/* @__PURE__ */ new Date()).getFullYear() : (/* @__PURE__ */ new Date()).getFullYear();
  const genres = (item.genre_ids || []).map((g) => TMDB_GENRES[g]).filter(Boolean);
  const overview = item.overview || "No synopsis available yet.";
  return {
    id: slugId(`tmdb-${baseType}`, item.id),
    title: item.title || item.name || "Untitled",
    type,
    year,
    runtimeMin: type === "movie" ? 115 : type === "anime" ? 24 : 45,
    rating: Number((item.vote_average || 0).toFixed(1)),
    popularity: Math.round(item.popularity || 50),
    genres: genres.length ? genres : [type === "anime" ? "Anime" : "Drama"],
    overview,
    posterUrl: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : void 0,
    backdropUrl: item.backdrop_path ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}` : void 0,
    cast: [],
    directors: [],
    triggerWarnings: inferTriggerWarnings(overview, genres),
    tmdbId: String(item.id),
    sourceProvider: "tmdb"
  };
}
async function discoverTmdb(type) {
  if (!TMDB_KEY) return [];
  const pathUrl = type === "movie" ? `/trending/movie/week` : type === "tv" ? `/trending/tv/week` : type === "anime" ? `/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc` : `/trending/all/week`;
  const sep = pathUrl.includes("?") ? "&" : "?";
  const data = await fetchJson(`https://api.themoviedb.org/3${pathUrl}${sep}api_key=${encodeURIComponent(TMDB_KEY)}`);
  if (!data?.results) return [];
  return data.results.filter((r) => r.media_type !== "person").slice(0, 24).map((r) => mapTmdbItem(r, type === "tv" || type === "anime" ? "tv" : "movie"));
}
function mapTvMazeShow(s) {
  const genres = s.genres && s.genres.length ? s.genres : ["Drama"];
  const overview = stripHtml(s.summary) || "No synopsis available yet.";
  const year = s.premiered ? Number(s.premiered.slice(0, 4)) || 2024 : 2024;
  const isAnime = genres.some((g) => g.toLowerCase() === "anime");
  return {
    id: slugId("tvmaze", s.id),
    title: s.name,
    type: isAnime ? "anime" : "tv",
    year,
    runtimeMin: s.averageRuntime || s.runtime || (isAnime ? 24 : 45),
    rating: s.rating?.average ? Number(s.rating.average.toFixed(1)) : 7,
    popularity: s.weight ?? 50,
    genres,
    overview,
    posterUrl: s.image?.medium || s.image?.original,
    backdropUrl: s.image?.original || s.image?.medium,
    cast: [],
    directors: [],
    studio: s.network?.name || s.webChannel?.name,
    triggerWarnings: inferTriggerWarnings(overview, genres),
    imdbId: s.externals?.imdb || void 0,
    tvmazeId: String(s.id),
    sourceProvider: "tvmaze"
  };
}
function parseJikanDuration(dur) {
  if (!dur) return 24;
  const hrMatch = dur.match(/(\d+)\s*hr/);
  const minMatch = dur.match(/(\d+)\s*min/);
  return (hrMatch ? Number(hrMatch[1]) * 60 : 0) + (minMatch ? Number(minMatch[1]) : 0) || 24;
}
function mapJikanAnime(a) {
  const genres = (a.genres || []).map((g) => g.name);
  const overview = (a.synopsis || "").replace(/\[Written by MAL Rewrite\]/gi, "").trim() || "No synopsis available yet.";
  const year = a.year || a.aired?.prop?.from?.year || 2024;
  const pop = a.popularity ? Math.max(1, 100 - Math.min(99, Math.round(a.popularity / 50))) : 60;
  return {
    id: slugId("jikan", a.mal_id),
    title: a.title_english || a.title,
    type: "anime",
    year,
    runtimeMin: parseJikanDuration(a.duration),
    rating: a.score ? Number(a.score.toFixed(1)) : 7.5,
    popularity: pop,
    genres: genres.length ? genres : ["Anime"],
    overview,
    posterUrl: a.images?.jpg?.large_image_url || a.images?.jpg?.image_url,
    backdropUrl: a.images?.jpg?.large_image_url || a.images?.jpg?.image_url,
    cast: [],
    directors: [],
    studio: a.studios?.[0]?.name,
    trailerUrl: a.trailer?.url || void 0,
    triggerWarnings: inferTriggerWarnings(overview, genres),
    malId: String(a.mal_id),
    totalEpisodes: a.episodes || void 0,
    sourceProvider: "jikan"
  };
}
function mapItunesMovie(m) {
  const overview = m.longDescription || m.shortDescription || "Feature film from the live catalog.";
  const genres = m.primaryGenreName ? [m.primaryGenreName] : ["Movie"];
  const year = m.releaseDate ? Number(m.releaseDate.slice(0, 4)) || 2020 : 2020;
  const runtimeMin = m.trackTimeMillis ? Math.round(m.trackTimeMillis / 6e4) : 112;
  return {
    id: slugId("itunes", m.trackId),
    title: m.trackName || "Untitled Film",
    type: "movie",
    year,
    runtimeMin: runtimeMin || 110,
    rating: 7.4,
    popularity: 65,
    genres,
    overview,
    posterUrl: upgradeItunesArt(m.artworkUrl100),
    backdropUrl: upgradeItunesArt(m.artworkUrl100),
    cast: [],
    directors: m.artistName ? [m.artistName] : [],
    trailerUrl: m.previewUrl || void 0,
    triggerWarnings: inferTriggerWarnings(overview, genres),
    sourceProvider: "itunes"
  };
}
async function discoverTvMaze() {
  const [p0, p1] = await Promise.all([
    fetchJson("https://api.tvmaze.com/shows?page=0"),
    fetchJson("https://api.tvmaze.com/shows?page=1")
  ]);
  const all = [...Array.isArray(p0) ? p0 : [], ...Array.isArray(p1) ? p1 : []];
  const tvShows = all.filter((s) => s.weight && s.weight > 75 && s.image?.medium && !(s.genres || []).includes("Anime")).sort((a, b) => (b.rating?.average || 0) - (a.rating?.average || 0)).slice(0, 20).map(mapTvMazeShow);
  const animeShows = all.filter((s) => (s.genres || []).includes("Anime") && s.image?.medium).sort((a, b) => (b.rating?.average || 0) - (a.rating?.average || 0)).slice(0, 12).map(mapTvMazeShow);
  return [...tvShows, ...animeShows];
}
async function discoverJikan() {
  const data = await fetchJson("https://api.jikan.moe/v4/top/anime?limit=16&filter=bypopularity", 3500);
  if (Array.isArray(data?.data) && data.data.length > 0) {
    return data.data.map(mapJikanAnime);
  }
  const fallback = await fetchJson(
    "https://api.tvmaze.com/search/shows?q=anime",
    4500
  );
  if (!Array.isArray(fallback)) return [];
  return fallback.map((x) => x.show).filter((s) => s && s.image?.medium).map((s) => ({ ...mapTvMazeShow(s), type: "anime" }));
}
async function discoverItunesMovies(term = "matrix") {
  const data = await fetchJson(
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=movie&entity=movie&limit=8`,
    4500
  );
  if (!Array.isArray(data?.results)) return [];
  return data.results.filter((r) => r.trackId && r.trackName && r.artworkUrl100).map(mapItunesMovie);
}
var app = express();
app.use(express.json({ limit: "1mb" }));
app.get("/api/catalog/health", (_req, res) => {
  res.json({
    tmdbConfigured: Boolean(TMDB_KEY),
    feeds: TMDB_KEY ? ["tmdb", "tvmaze", "jikan"] : ["tvmaze", "jikan", "itunes"]
  });
});
app.get("/api/catalog/discover", async (req, res) => {
  const type = String(req.query.type || "all").toLowerCase();
  const cacheKey = `discover:${type}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return res.json({ items: cached, tmdbConfigured: Boolean(TMDB_KEY), cached: true });
  }
  let items = [];
  if (TMDB_KEY) {
    items = await discoverTmdb(type);
  }
  if (items.length < 6) {
    const tasks = [];
    if (type === "all" || type === "tv" || type === "anime") tasks.push(discoverTvMaze());
    if (type === "all" || type === "anime") tasks.push(discoverJikan());
    if (type === "all" || type === "movie") {
      tasks.push(discoverItunesMovies("inception"));
      tasks.push(discoverItunesMovies("blade"));
      tasks.push(discoverItunesMovies("alien"));
      tasks.push(discoverItunesMovies("interstellar"));
    }
    const settled = await Promise.allSettled(tasks);
    const merged = [...items];
    const seen = new Set(merged.map((i) => `${i.type}:${i.title.toLowerCase()}`));
    const buckets = settled.filter((r) => r.status === "fulfilled").map((r) => r.value);
    const maxLen = Math.max(0, ...buckets.map((b) => b.length));
    for (let idx = 0; idx < maxLen; idx++) {
      for (const b of buckets) {
        const item = b[idx];
        if (!item) continue;
        if (type !== "all" && item.type !== type) continue;
        const key = `${item.type}:${item.title.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(item);
        }
      }
    }
    items = merged.slice(0, 64);
  }
  setCached(cacheKey, items);
  return res.json({ items, tmdbConfigured: Boolean(TMDB_KEY), cached: false });
});
app.get("/api/catalog/search", async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 100);
  const type = String(req.query.type || "all").toLowerCase();
  if (!q) {
    return res.json({ items: [], tmdbConfigured: Boolean(TMDB_KEY) });
  }
  const cacheKey = `search:${type}:${q.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ items: cached, tmdbConfigured: Boolean(TMDB_KEY), cached: true });
  const tasks = [];
  if (TMDB_KEY) {
    tasks.push(
      fetchJson(
        `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(q)}&api_key=${encodeURIComponent(TMDB_KEY)}`
      ).then(
        (d) => (d?.results || []).filter((r) => r.media_type === "movie" || r.media_type === "tv").slice(0, 18).map((r) => mapTmdbItem(r))
      )
    );
  } else {
    if (type === "all" || type === "tv") {
      tasks.push(
        fetchJson(
          `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`
        ).then((d) => Array.isArray(d) ? d.slice(0, 14).map((x) => mapTvMazeShow(x.show)) : [])
      );
    }
    if (type === "all" || type === "anime") {
      tasks.push(
        fetchJson(
          `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=10`
        ).then((d) => Array.isArray(d?.data) ? d.data.map(mapJikanAnime) : [])
      );
    }
    if (type === "all" || type === "movie") {
      tasks.push(discoverItunesMovies(q));
    }
  }
  const settled = await Promise.allSettled(tasks);
  const seen = /* @__PURE__ */ new Set();
  const items = [];
  for (const r of settled) {
    if (r.status === "fulfilled") {
      for (const item of r.value) {
        if (type !== "all" && item.type !== type) continue;
        const key = `${item.type}:${item.title.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          items.push(item);
        }
      }
    }
  }
  setCached(cacheKey, items);
  return res.json({ items, tmdbConfigured: Boolean(TMDB_KEY) });
});
app.get("/api/catalog/details", async (req, res) => {
  const id = String(req.query.id || "").trim();
  if (!id) return res.status(400).json({ error: "Missing id" });
  const cacheKey = `details:${id}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);
  if (id.startsWith("tvmaze-")) {
    const rawId = id.replace("tvmaze-", "");
    const data = await fetchJson(`https://api.tvmaze.com/shows/${encodeURIComponent(rawId)}?embed[]=cast&embed[]=crew&embed[]=episodes`);
    if (!data) return res.status(404).json({ error: "Show not found" });
    const base = mapTvMazeShow(data);
    const cast = (data._embedded?.cast || []).slice(0, 12).map((c) => c.person.name);
    const directors = (data._embedded?.crew || []).filter((c) => /creator|director|showrunner/i.test(c.type)).slice(0, 4).map((c) => c.person.name);
    const episodes = (data._embedded?.episodes || []).slice(0, 200).map((e) => ({
      season: e.season,
      episode: e.number || 1,
      title: e.name || `Episode ${e.number}`,
      airDate: e.airdate || void 0,
      runtimeMin: e.runtime || base.runtimeMin,
      overview: stripHtml(e.summary) || void 0
    }));
    const seasons = new Set(episodes.map((e) => e.season)).size;
    const enriched = {
      ...base,
      cast,
      directors: Array.from(new Set(directors)),
      totalSeasons: seasons || 1,
      totalEpisodes: episodes.length || void 0,
      episodes
    };
    setCached(cacheKey, enriched);
    return res.json(enriched);
  }
  if (id.startsWith("jikan-")) {
    const rawId = id.replace("jikan-", "");
    const [full, chars] = await Promise.all([
      fetchJson(`https://api.jikan.moe/v4/anime/${encodeURIComponent(rawId)}/full`),
      fetchJson(
        `https://api.jikan.moe/v4/anime/${encodeURIComponent(rawId)}/characters`
      )
    ]);
    if (!full?.data) return res.status(404).json({ error: "Anime not found" });
    const base = mapJikanAnime(full.data);
    const cast = (chars?.data || []).slice(0, 10).map((c) => c.voice_actors?.find((v) => v.language === "English" || v.language === "Japanese")?.person.name || c.character.name).filter(Boolean);
    const epCount = Math.min(full.data.episodes || 12, 100);
    const episodes = Array.from({ length: epCount }, (_, idx) => ({
      season: 1,
      episode: idx + 1,
      title: `Episode ${idx + 1}`,
      runtimeMin: base.runtimeMin
    }));
    const enriched = {
      ...base,
      cast: Array.from(new Set(cast)),
      totalSeasons: 1,
      totalEpisodes: full.data.episodes || episodes.length,
      episodes
    };
    setCached(cacheKey, enriched);
    return res.json(enriched);
  }
  if (id.startsWith("tmdb-") && TMDB_KEY) {
    const isTv = id.startsWith("tmdb-tv-");
    const rawId = id.replace(/^tmdb-(movie|tv)-/, "");
    const data = await fetchJson(
      `https://api.themoviedb.org/3/${isTv ? "tv" : "movie"}/${encodeURIComponent(rawId)}?api_key=${encodeURIComponent(TMDB_KEY)}&append_to_response=credits,videos,external_ids`
    );
    if (!data) return res.status(404).json({ error: "Title not found" });
    const genres = (data.genres || []).map((g) => g.name);
    const cast = (data.credits?.cast || []).slice(0, 12).map((c) => c.name);
    const directors = (data.credits?.crew || []).filter((c) => c.job === "Director" || c.job === "Creator" || c.job === "Executive Producer").slice(0, 4).map((c) => c.name);
    const trailer = (data.videos?.results || []).find((v) => v.site === "YouTube" && v.type === "Trailer");
    const overview = data.overview || "";
    const enriched = {
      id,
      title: data.title || data.name || "Untitled",
      type: isTv ? "tv" : "movie",
      year: Number((data.release_date || data.first_air_date || "2024").slice(0, 4)) || 2024,
      runtimeMin: data.runtime || data.episode_run_time?.[0] || (isTv ? 45 : 115),
      rating: Number((data.vote_average || 0).toFixed(1)),
      popularity: Math.round(data.popularity || 50),
      genres: genres.length ? genres : ["Drama"],
      overview,
      posterUrl: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : void 0,
      backdropUrl: data.backdrop_path ? `https://image.tmdb.org/t/p/w1280${data.backdrop_path}` : void 0,
      cast,
      directors: Array.from(new Set(directors)),
      studio: data.production_companies?.[0]?.name,
      trailerUrl: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : void 0,
      triggerWarnings: inferTriggerWarnings(overview, genres),
      tmdbId: String(data.id),
      imdbId: data.external_ids?.imdb_id,
      totalSeasons: data.number_of_seasons,
      totalEpisodes: data.number_of_episodes,
      sourceProvider: "tmdb"
    };
    setCached(cacheKey, enriched);
    return res.json(enriched);
  }
  return res.status(404).json({ error: "Details not available for this entry" });
});
app.get("/api/catalog/schedule", async (_req, res) => {
  const cacheKey = "schedule:upcoming";
  const cached = getCached(cacheKey);
  if (cached) return res.json({ entries: cached });
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const [tvSched, animeSched] = await Promise.allSettled([
    fetchJson(`https://api.tvmaze.com/schedule?country=US&date=${today}`),
    fetchJson("https://api.jikan.moe/v4/schedules?limit=12")
  ]);
  const entries = [];
  if (tvSched.status === "fulfilled" && Array.isArray(tvSched.value)) {
    for (const row of tvSched.value.slice(0, 20)) {
      if (!row.show?.name) continue;
      entries.push({
        id: `sched-tv-${row.id}`,
        itemId: slugId("tvmaze", row.show.id),
        title: row.show.name,
        type: "tv",
        episodeLabel: `S${String(row.season || 1).padStart(2, "0")}E${String(row.number || 1).padStart(2, "0")}`,
        episodeTitle: row.name || "New Episode",
        airDate: row.airdate || today,
        airTime: row.airtime || void 0,
        posterUrl: row.show.image?.medium,
        network: row.show.network?.name || row.show.webChannel?.name
      });
    }
  }
  if (animeSched.status === "fulfilled" && Array.isArray(animeSched.value?.data)) {
    for (const a of animeSched.value.data.slice(0, 12)) {
      entries.push({
        id: `sched-anime-${a.mal_id}`,
        itemId: slugId("jikan", a.mal_id),
        title: a.title_english || a.title,
        type: "anime",
        episodeLabel: "New Ep",
        episodeTitle: a.studios?.[0]?.name ? `Airing via ${a.studios[0].name}` : "Weekly simulcast",
        airDate: today,
        posterUrl: a.images?.jpg?.image_url,
        network: a.studios?.[0]?.name
      });
    }
  }
  setCached(cacheKey, entries);
  return res.json({ entries });
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NightReel server listening on http://localhost:${PORT} (TMDB: ${TMDB_KEY ? "configured" : "public feeds"})`);
  });
}
startServer();
