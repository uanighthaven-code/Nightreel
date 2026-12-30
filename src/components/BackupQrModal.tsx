import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Download, Upload, Link2, Check } from 'lucide-react';
import { encodeSnapshotHash, exportBackupJson } from '../utils/backup';
import type { NightReelStore, Profile, ProfileItemState } from '../types';

interface BackupQrModalProps {
  store: NightReelStore;
  activeProfile: Profile;
  activeItems: ProfileItemState[];
  onClose: () => void;
  onImportJson: (raw: string) => { error?: string; summary?: { rooms: number; profiles: number; items: number } };
  onPublishCloudSnapshot: (title: string, items: ProfileItemState[]) => Promise<string | null>;
}

export function BackupQrModal({
  store,
  activeProfile,
  activeItems,
  onClose,
  onImportJson,
  onPublishCloudSnapshot,
}: BackupQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const hash = encodeSnapshotHash(`${activeProfile.name}'s Watchlist`, activeItems);
    const url = `${window.location.origin}${window.location.pathname}#snapshot=${hash}`;
    setShareUrl(url);

    // Generate real local QR code data URL (zero external requests, zero raw HTML)
    const qrPayload = url.length <= 2200 ? url : window.location.origin;
    QRCode.toDataURL(qrPayload, {
      width: 220,
      margin: 1,
      color: { dark: '#0A0F1A', light: '#F1F5F9' },
    })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => setQrDataUrl(''));
  }, [activeProfile.name, activeItems]);

  const handleDownloadJson = () => {
    const json = exportBackupJson(store);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nightreel-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = onImportJson(String(reader.result || ''));
      if (res.error) setImportStatus(res.error);
      else if (res.summary) {
        setImportStatus(
          `Imported ${res.summary.rooms} room(s), ${res.summary.profiles} profile(s), and ${res.summary.items} saved item(s).`
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setImportStatus('');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setImportStatus('Clipboard blocked on this browser — use the QR code or download JSON instead.');
    }
    await onPublishCloudSnapshot(`${activeProfile.name}'s Watchlist`, activeItems);
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Backup and QR transfer"
    >
      <div className="w-full max-w-xl bg-[#0D1322] border border-[#1F2D45] rounded-2xl p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold text-white">Backup &amp; QR Transfer</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup dialog"
            className="w-9 h-9 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid sm:grid-cols-[180px_1fr] gap-5 items-center">
          <div className="w-44 h-44 mx-auto rounded-xl overflow-hidden bg-slate-100 p-2 flex items-center justify-center">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="QR code for watchlist transfer" className="w-full h-full object-contain" />
            ) : (
              <span className="text-xs text-slate-600">Generating QR…</span>
            )}
          </div>
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-white">Scan on your phone</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Point a phone camera at this QR code to open a shareable snapshot of {activeProfile.name}&apos;s watchlist ({activeItems.length} item{activeItems.length === 1 ? '' : 's'}) without typing on your TV controller.
            </p>
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[40px] px-4 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Link2 className="w-3.5 h-3.5" aria-hidden="true" />}
              {copied ? 'Copied share link' : 'Copy share link'}
            </button>
          </div>
        </div>

        <div className="border-t border-[#1F2D45] pt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="min-h-[42px] px-4 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 text-xs font-medium text-slate-100 flex items-center gap-2"
          >
            <Download className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            Export full JSON backup
          </button>

          <label className="min-h-[42px] px-4 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 text-xs font-medium text-slate-100 flex items-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            Import JSON backup
            <input type="file" accept="application/json,.json" onChange={handleFile} className="sr-only" />
          </label>
        </div>

        {importStatus && <p className="text-xs text-cyan-300">{importStatus}</p>}
      </div>
    </div>
  );
}
