import React, { useState } from 'react';
import { X, Plus } from 'lucide-react';
import { isSafeHttpUrl } from '../utils/sources';
import type { CustomEntry, MediaType } from '../types';

interface CustomEntryModalProps {
  roomId: string;
  onClose: () => void;
  onSave: (entry: Omit<CustomEntry, 'id' | 'createdAt' | 'updatedAt'>) => void;
}

const WARNING_PRESETS = ['Animal harm', 'Graphic violence', 'Flashing lights', 'Self-harm themes', 'Sexual violence / abuse'];

export function CustomEntryModal({ roomId, onClose, onSave }: CustomEntryModalProps) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<MediaType>('movie');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [runtimeMin, setRuntimeMin] = useState('110');
  const [genres, setGenres] = useState('');
  const [directors, setDirectors] = useState('');
  const [cast, setCast] = useState('');
  const [studio, setStudio] = useState('');
  const [tmdbId, setTmdbId] = useState('');
  const [imdbId, setImdbId] = useState('');
  const [customEmbedUrl, setCustomEmbedUrl] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [overview, setOverview] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState('');

  const toggleWarning = (w: string) => {
    setWarnings((prev) => (prev.includes(w) ? prev.filter((x) => x !== w) : [...prev, w]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Enter a title name.');
      return;
    }
    if (customEmbedUrl.trim() && !isSafeHttpUrl(customEmbedUrl)) {
      setError('Custom embed URL must start with https:// or http://');
      return;
    }
    if (posterUrl.trim() && !isSafeHttpUrl(posterUrl)) {
      setError('Poster URL must start with https:// or http://');
      return;
    }
    setError('');
    onSave({
      roomId,
      title: title.trim(),
      type,
      year: Number(year) || new Date().getFullYear(),
      runtimeMin: Number(runtimeMin) || 90,
      genres: genres.split(',').map((s) => s.trim()).filter(Boolean),
      directors: directors.split(',').map((s) => s.trim()).filter(Boolean),
      cast: cast.split(',').map((s) => s.trim()).filter(Boolean),
      studio: studio.trim() || undefined,
      tmdbId: tmdbId.trim() || undefined,
      imdbId: imdbId.trim() || undefined,
      customEmbedUrl: customEmbedUrl.trim() || undefined,
      posterUrl: posterUrl.trim() || undefined,
      overview: overview.trim(),
      triggerWarnings: warnings,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 flex items-start justify-center overflow-y-auto p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Add custom entry"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl bg-[#0D1322] border border-[#1F2D45] rounded-2xl p-6 space-y-4 my-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-white">Add custom entry</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom entry dialog"
            className="w-9 h-9 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="ce-title" className="block text-xs text-slate-400 mb-1">Title</label>
            <input
              id="ce-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Classic Film or Indie Short"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="ce-type" className="block text-xs text-slate-400 mb-1">Type</label>
            <select
              id="ce-type"
              value={type}
              onChange={(e) => setType(e.target.value as MediaType)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            >
              <option value="movie">Movie</option>
              <option value="tv">TV Show</option>
              <option value="anime">Anime</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="ce-year" className="block text-xs text-slate-400 mb-1">Year</label>
              <input
                id="ce-year"
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm font-mono text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="ce-runtime" className="block text-xs text-slate-400 mb-1">Runtime (min)</label>
              <input
                id="ce-runtime"
                type="number"
                value={runtimeMin}
                onChange={(e) => setRuntimeMin(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm font-mono text-slate-100"
              />
            </div>
          </div>
          <div>
            <label htmlFor="ce-genres" className="block text-xs text-slate-400 mb-1">Genres (comma-separated)</label>
            <input
              id="ce-genres"
              type="text"
              value={genres}
              onChange={(e) => setGenres(e.target.value)}
              placeholder="Sci-Fi, Thriller"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="ce-studio" className="block text-xs text-slate-400 mb-1">Studio / Network</label>
            <input
              id="ce-studio"
              type="text"
              value={studio}
              onChange={(e) => setStudio(e.target.value)}
              placeholder="A24"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="ce-directors" className="block text-xs text-slate-400 mb-1">Director / Creator</label>
            <input
              id="ce-directors"
              type="text"
              value={directors}
              onChange={(e) => setDirectors(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="ce-cast" className="block text-xs text-slate-400 mb-1">Cast (comma-separated)</label>
            <input
              id="ce-cast"
              type="text"
              value={cast}
              onChange={(e) => setCast(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="ce-tmdb" className="block text-xs text-slate-400 mb-1">TMDB ID (for sources)</label>
            <input
              id="ce-tmdb"
              type="text"
              value={tmdbId}
              onChange={(e) => setTmdbId(e.target.value)}
              placeholder="e.g. 27205"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm font-mono text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="ce-imdb" className="block text-xs text-slate-400 mb-1">IMDb ID (optional)</label>
            <input
              id="ce-imdb"
              type="text"
              value={imdbId}
              onChange={(e) => setImdbId(e.target.value)}
              placeholder="tt1375666"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm font-mono text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ce-embed" className="block text-xs text-slate-400 mb-1">Direct custom embed URL (optional)</label>
            <input
              id="ce-embed"
              type="url"
              value={customEmbedUrl}
              onChange={(e) => setCustomEmbedUrl(e.target.value)}
              placeholder="https://…"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ce-poster" className="block text-xs text-slate-400 mb-1">Poster URL (optional)</label>
            <input
              id="ce-poster"
              type="url"
              value={posterUrl}
              onChange={(e) => setPosterUrl(e.target.value)}
              placeholder="https://…"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ce-overview" className="block text-xs text-slate-400 mb-1">Overview</label>
            <textarea
              id="ce-overview"
              rows={2}
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              className="w-full p-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs text-slate-400">Content / trigger warnings</span>
          <div className="flex flex-wrap gap-1.5">
            {WARNING_PRESETS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => toggleWarning(w)}
                className={`min-h-[34px] px-3 rounded-lg border text-xs ${
                  warnings.includes(w)
                    ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-sm text-rose-400">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[42px] px-5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Save entry
          </button>
        </div>
      </form>
    </div>
  );
}
