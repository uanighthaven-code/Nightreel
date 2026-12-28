import { useState } from 'react';
import { Film, Tv, Sparkles } from 'lucide-react';
import type { MediaType } from '../types';

interface MediaPosterProps {
  src?: string;
  alt: string;
  type: MediaType;
  className?: string;
  aspectClass?: string;
  imgClassName?: string;
}

export function MediaPoster({
  src,
  alt,
  type,
  className = '',
  aspectClass = 'aspect-[2/3]',
  imgClassName = '',
}: MediaPosterProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    const Icon = type === 'tv' ? Tv : type === 'anime' ? Sparkles : Film;
    return (
      <div
        className={`relative ${aspectClass} w-full overflow-hidden rounded-xl bg-gradient-to-br from-[#162032] via-[#111827] to-[#0A0F1A] border border-[#1F2D45] flex flex-col items-center justify-center p-4 text-center ${className}`}
      >
        <Icon className="w-7 h-7 text-cyan-400/70 mb-2 shrink-0" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-300 line-clamp-3 leading-snug">{alt}</span>
      </div>
    );
  }

  return (
    <div className={`relative ${aspectClass} w-full overflow-hidden rounded-xl bg-[#111827] ${className}`}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover transition-transform duration-300 ease-out ${imgClassName}`}
      />
    </div>
  );
}
