import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  Link2,
  ListChecks,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import {
  compactMediaItemForStorage,
  fetchCuratedListItems,
  fetchCuratedLists,
  importExternalList,
} from '../lib/catalog';
import { createId } from '../utils/backup';
import { useRemoteFocusTrap } from '../hooks/useRemoteFocusTrap';
import type { CuratedListSummary, ImportedList, MediaItem } from '../types';

type ImportTab = 'community' | 'url' | 'paste';

interface ImportListModalProps {
  profileName: string;
  importedLists: ImportedList[];
  onClose: () => void;
  onOpenListsView?: () => void;
  onAddImportedLists: (lists: ImportedList[], alsoSaveToWatchlist: boolean) => void;
  onRemoveImportedList: (listId: string) => void;
}

export function ImportListModal({
  profileName,
  importedLists,
  onClose,
  onOpenListsView,
  onAddImportedLists,
  onRemoveImportedList,
}: ImportListModalProps) {
  const [tab, setTab] = useState<ImportTab>('community');
  const [curatedLists, setCuratedLists] = useState<CuratedListSummary[]>([]);
  const [loadingCurated, setLoadingCurated] = useState(true);
  const [selectedCuratedIds, setSelectedCuratedIds] = useState<string[]>([]);
  const [mergeBatch, setMergeBatch] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saveToWatchlist, setSaveToWatchlist] = useState(false);

  const [urlsInput, setUrlsInput] = useState('');
  const [listNameInput, setListNameInput] = useState('');
  const [pasteInput, setPasteInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [warningMsg, setWarningMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const modalRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useRemoteFocusTrap({ containerRef: modalRef, active: true });

  useEffect(() => {
    let alive = true;
    setLoadingCurated(true);
    fetchCuratedLists()
      .then((res) => {
        if (alive) setCuratedLists(res);
      })
      .finally(() => {
        if (alive) setLoadingCurated(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const resetMessages = () => {
    setErrorMsg('');
    setWarningMsg('');
    setSuccessMsg('');
  };

  const toggleCurated = (id: string) => {
    setSelectedCuratedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const makeListObj = (
    name: string,
    source: ImportedList['source'],
    items: MediaItem[],
    meta?: { curatedId?: string; sourceUrl?: string; description?: string }
  ): ImportedList => {
    const compacted = items.map(compactMediaItemForStorage);
    return {
      id: createId('imp'),
      name,
      source,
      curatedId: meta?.curatedId,
      sourceUrl: meta?.sourceUrl,
      description: meta?.description,
      itemIds: compacted.map((i) => i.id),
      items: compacted,
      importedAt: new Date().toISOString(),
    };
  };

  const handleImportCurated = async (summary: CuratedListSummary) => {
    resetMessages();
    setBusyId(summary.id);
    try {
      const res = await fetchCuratedListItems(summary.id, 32);
      if (!res || res.items.length === 0) {
        setErrorMsg(`Could not load "${summary.name}" right now. Try again shortly.`);
        return;
      }
      const obj = makeListObj(res.name, 'curated', res.items, {
        curatedId: summary.id,
        description: summary.description,
      });
      onAddImportedLists([obj], saveToWatchlist);
      setSuccessMsg(
        saveToWatchlist
          ? `Added "${obj.name}" (${obj.items.length} titles) to ${profileName}'s recommendations and Watchlist.`
          : `Added "${obj.name}" (${obj.items.length} titles) to boost ${profileName}'s recommendations.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePullSelectedCurated = async () => {
    if (selectedCuratedIds.length === 0) return;
    resetMessages();
    setSubmitting(true);
    try {
      const targets = curatedLists.filter((c) => selectedCuratedIds.includes(c.id));
      const results = await Promise.all(
        targets.map(async (t) => ({ meta: t, res: await fetchCuratedListItems(t.id, 32) }))
      );
      const valid = results.filter((r) => r.res && r.res.items.length > 0);
      if (valid.length === 0) {
        setErrorMsg('Could not load any of the selected lists right now.');
        return;
      }

      if (mergeBatch && valid.length > 1) {
        const seen = new Set<string>();
        const merged: MediaItem[] = [];
        for (const v of valid) {
          for (const it of v.res!.items) {
            if (!seen.has(it.id)) {
              seen.add(it.id);
              merged.push(it);
            }
          }
        }
        const label =
          listNameInput.trim() ||
          (valid.length === 2
            ? `${valid[0].meta.name} + ${valid[1].meta.name}`
            : `${valid[0].meta.name} + ${valid.length - 1} more`);
        onAddImportedLists(
          [
            makeListObj(label.slice(0, 72), 'merged', merged, {
              description: `Combined from: ${valid.map((v) => v.meta.name).join(', ')}`,
            }),
          ],
          saveToWatchlist
        );
        setSuccessMsg(`Merged ${valid.length} lists into "${label}" (${merged.length} unique titles).`);
      } else {
        const newLists = valid.map((v) =>
          makeListObj(v.res!.name, 'curated', v.res!.items, {
            curatedId: v.meta.id,
            description: v.meta.description,
          })
        );
        onAddImportedLists(newLists, saveToWatchlist);
        const total = newLists.reduce((sum, l) => sum + l.items.length, 0);
        setSuccessMsg(`Added ${newLists.length} lists (${total} titles) to ${profileName}'s picks.`);
      }
      setSelectedCuratedIds([]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportUrls = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const lines = urlsInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setErrorMsg('Paste one or more public HTTPS links from IMDb, Letterboxd, Trakt, or TMDB (one per line).');
      return;
    }
    const cappedUrls = lines.slice(0, 5);
    setSubmitting(true);
    try {
      const results = await Promise.all(
        cappedUrls.map((url) =>
          importExternalList({
            url,
            listName: cappedUrls.length === 1 ? listNameInput.trim() || undefined : undefined,
          })
        )
      );

      const imported: ImportedList[] = [];
      const warnings: string[] = [];
      const errors: string[] = [];

      for (const r of results) {
        if (r.error) {
          errors.push(r.error);
          continue;
        }
        if (r.warning) warnings.push(r.warning);
        if (r.items.length > 0) {
          imported.push(
            makeListObj(r.name, r.source, r.items, { sourceUrl: r.sourceUrl })
          );
        }
      }

      if (lines.length > 5) {
        warnings.push('Processed the first 5 links in one batch.');
      }

      if (imported.length > 0) {
        if (mergeBatch && imported.length > 1) {
          const seen = new Set<string>();
          const mergedItems: MediaItem[] = [];
          for (const l of imported) {
            for (const it of l.items) {
              if (!seen.has(it.id)) {
                seen.add(it.id);
                mergedItems.push(it);
              }
            }
          }
          const mergedName = listNameInput.trim() || `Merged Links (${imported.length})`;
          onAddImportedLists(
            [
              makeListObj(mergedName, 'merged', mergedItems, {
                description: `Combined from: ${imported.map((l) => l.name).join(', ')}`,
              }),
            ],
            saveToWatchlist
          );
          setSuccessMsg(`Merged ${imported.length} links into "${mergedName}" (${mergedItems.length} unique titles).`);
        } else {
          onAddImportedLists(imported, saveToWatchlist);
          const total = imported.reduce((s, l) => s + l.items.length, 0);
          setSuccessMsg(`Imported ${imported.length} list${imported.length === 1 ? '' : 's'} (${total} titles).`);
        }
        setUrlsInput('');
        setListNameInput('');
      }
      if (warnings.length > 0) setWarningMsg(warnings.join(' '));
      if (errors.length > 0) setErrorMsg(errors.join(' '));
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportText = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!pasteInput.trim()) {
      setErrorMsg('Paste titles, IMDb IDs (tt...), or upload an IMDb/Letterboxd CSV file.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await importExternalList({
        rawText: pasteInput.trim(),
        listName: listNameInput.trim() || 'Custom Imported List',
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (res.items.length > 0) {
        const obj = makeListObj(res.name, res.source, res.items);
        onAddImportedLists([obj], saveToWatchlist);
        setSuccessMsg(
          saveToWatchlist
            ? `Added "${obj.name}" (${obj.items.length} titles) to recommendations and Watchlist.`
            : `Added "${obj.name}" (${obj.items.length} titles) to boost ${profileName}'s picks.`
        );
        setPasteInput('');
        setListNameInput('');
      }
      if (res.warning) setWarningMsg(res.warning);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setPasteInput(content.slice(0, 180_000));
      if (!listNameInput.trim()) {
        setListNameInput(file.name.replace(/\.csv$/i, '').replace(/[_-]+/g, ' ').slice(0, 60));
      }
      resetMessages();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      ref={modalRef}
      role="dialog"
      aria-modal="true"
      aria-label="Import external movie and TV lists"
      className="fixed inset-0 z-40 bg-black/80 flex items-start justify-center overflow-y-auto p-4 sm:p-8"
    >
      <div className="w-full max-w-3xl bg-[#0D1322] border border-[#1F2D45] rounded-2xl p-6 sm:p-8 space-y-5 my-4 sm:my-8">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold text-white">Import Lists</h2>
            <p className="text-sm text-slate-400">
              Pull from multiple rankings or public IMDb, Letterboxd, Trakt, and TMDB lists at once to sharpen {profileName}&apos;s picks.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenListsView && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenListsView();
                }}
                className="min-h-[38px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-cyan-200 cursor-pointer"
              >
                Browse all
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close import lists modal"
              className="w-10 h-10 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Options row */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={saveToWatchlist}
              onChange={(e) => setSaveToWatchlist(e.target.checked)}
              className="w-4 h-4 accent-cyan-400"
            />
            Also add titles to {profileName}&apos;s Watchlist
          </label>
          {tab !== 'paste' && (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mergeBatch}
                onChange={(e) => setMergeBatch(e.target.checked)}
                className="w-4 h-4 accent-cyan-400"
              />
              Merge multiple lists into one
            </label>
          )}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-xl w-fit">
          <button
            type="button"
            onClick={() => { setTab('community'); resetMessages(); }}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              tab === 'community' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
            Community Lists
          </button>
          <button
            type="button"
            onClick={() => { setTab('url'); resetMessages(); }}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              tab === 'url' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
            Public URLs
          </button>
          <button
            type="button"
            onClick={() => { setTab('paste'); resetMessages(); }}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              tab === 'paste' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            Paste / CSV
          </button>
        </div>

        {/* Status messages */}
        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/50 text-emerald-200 text-xs flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            {successMsg}
          </div>
        )}
        {warningMsg && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/50 text-amber-200 text-xs leading-relaxed">
            {warningMsg}
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/50 text-rose-200 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Tab 1: Built-in Community Top Lists (with multi-select) */}
        {tab === 'community' && (
          <div className="space-y-3">
            {selectedCuratedIds.length > 0 && (
              <div className="p-3 rounded-xl bg-[#111827] border border-cyan-400/50 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-200 tabular-nums">
                  {selectedCuratedIds.length} list{selectedCuratedIds.length === 1 ? '' : 's'} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCuratedIds([])}
                    className="text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handlePullSelectedCurated}
                    className="min-h-[34px] px-3.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {mergeBatch && selectedCuratedIds.length > 1
                      ? `Merge & pull (${selectedCuratedIds.length})`
                      : `Pull selected (${selectedCuratedIds.length})`}
                  </button>
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
              {loadingCurated ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-28 rounded-xl bg-[#111827] animate-pulse" />
                ))
              ) : (
                curatedLists.map((list) => {
                  const alreadyAdded = importedLists.some(
                    (l) => l.curatedId === list.id || l.name === list.name
                  );
                  const checked = selectedCuratedIds.includes(list.id);
                  const busy = busyId === list.id;
                  return (
                    <div
                      key={list.id}
                      className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                        checked
                          ? 'bg-cyan-400/5 border-cyan-400/70'
                          : 'bg-[#111827] border-[#1F2D45]'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[11px] font-medium text-cyan-300">
                            {list.sourceLabel} · {list.count} titles
                          </p>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCurated(list.id)}
                            aria-label={`Select ${list.name}`}
                            className="w-4 h-4 accent-cyan-400 cursor-pointer"
                          />
                        </div>
                        <h3 className="font-display text-base font-semibold text-white">{list.name}</h3>
                        <p className="text-xs text-slate-400 leading-snug">{list.description}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy || alreadyAdded}
                        onClick={() => handleImportCurated(list)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                          alreadyAdded
                            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-200'
                            : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                        }`}
                      >
                        {busy ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            Importing…
                          </>
                        ) : alreadyAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Added
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            Pull {list.count} titles
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Public URLs (single or multiple, one per line) */}
        {tab === 'url' && (
          <form onSubmit={handleImportUrls} className="space-y-3">
            <p className="text-xs text-slate-400 leading-relaxed">
              Paste up to 5 public HTTPS links (one per line) from <strong className="text-slate-200">TMDB</strong> lists or collections (works best), <strong className="text-slate-200">IMDb</strong>, <strong className="text-slate-200">Letterboxd</strong>, or <strong className="text-slate-200">Trakt</strong>. If a site blocks automated requests, export it as CSV and drop it in the Paste / CSV tab.
            </p>
            <textarea
              rows={4}
              value={urlsInput}
              onChange={(e) => setUrlsInput(e.target.value)}
              placeholder={`https://www.themoviedb.org/list/...\nhttps://www.themoviedb.org/collection/...`}
              className="w-full p-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <input
              type="text"
              value={listNameInput}
              onChange={(e) => setListNameInput(e.target.value)}
              placeholder="Custom list label (optional)"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
              {submitting ? 'Importing…' : 'Import from link(s)'}
            </button>
          </form>
        )}

        {/* Tab 3: Paste / CSV */}
        {tab === 'paste' && (
          <form onSubmit={handleImportText} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-400">
                Upload an official IMDb or Letterboxd <strong className="text-slate-200">.csv</strong> export, or paste titles / <code className="font-mono text-cyan-300">tt...</code> IMDb IDs (up to 40 resolved per import).
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="min-h-[34px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-cyan-200 flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                Choose CSV file
              </button>
            </div>
            <input
              type="text"
              value={listNameInput}
              onChange={(e) => setListNameInput(e.target.value)}
              placeholder="List name (e.g. IMDb Sci-Fi Favorites)"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <textarea
              rows={6}
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
              placeholder={`Inception (2010)\nInterstellar\ntt0133093\nBlade Runner 2049`}
              className="w-full p-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
              {submitting ? 'Resolving titles…' : 'Resolve & import list'}
            </button>
          </form>
        )}

        {/* Active imported lists */}
        {importedLists.length > 0 && (
          <section className="space-y-2.5 border-t border-[#1F2D45] pt-4">
            <h3 className="text-xs font-medium text-slate-400">
              Active lists boosting {profileName}&apos;s picks ({importedLists.length})
            </h3>
            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
              {importedLists.map((list) => (
                <div
                  key={list.id}
                  className="p-3 rounded-xl bg-[#111827] border border-[#1F2D45] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{list.name}</p>
                    <p className="text-xs text-slate-400 tabular-nums">
                      {list.items.length} titles · {list.source.toUpperCase()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveImportedList(list.id)}
                    aria-label={`Remove imported list ${list.name}`}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-rose-400/70 text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
