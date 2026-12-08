import React, { useState } from 'react';
import { Bookmark, Check, EyeOff, Film, Star, Tv } from 'lucide-react';

export function TitleCard({ item, onSelect, onQuickAction, compact = false }) {
  const [imgError, setImgError] = useState(false);

  const ratingLabel = item.rating > 0 ? item.rating.toFixed(1) : null;

  return (
    <div
      className={`group relative flex flex-col shrink-0 cursor-pointer transition-transform duration-200 hover:-translate-y-1 ${
        compact ? 'w-[152px] sm:w-[168px]' : 'w-full'
      }`}
      onClick={() => onSelect(item)}
    >
      {/* Poster Frame */}
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-zinc-900 ring-1 ring-white/10 transition-all duration-200 group-hover:ring-amber-400/50 group-hover:shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
        {item.posterUrl && !imgError ? (
          <img
            src={item.posterUrl}
            alt={item.title}
            loading="lazy"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 p-4 text-center">
            {item.mediaType === 'series' ? (
              <Tv className="mb-2 h-8 w-8 text-zinc-600" />
            ) : (
              <Film className="mb-2 h-8 w-8 text-zinc-600" />
            )}
            <span className="line-clamp-3 text-xs font-semibold text-zinc-300">{item.title}</span>
          </div>
        )}

        {/* Top-left rating + 4K badges */}
        <div className="absolute left-2 top-2 flex flex-wrap items-center gap-1">
          {ratingLabel && (
            <span className="inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-bold text-amber-400 backdrop-blur-md ring-1 ring-white/10">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              {ratingLabel}
            </span>
          )}
          {item.is4k && (
            <span className="rounded-md bg-indigo-500/85 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white backdrop-blur-md">
              4K
            </span>
          )}
          {item.isIndie && (
            <span
              title={item.indieTags?.length ? `Indie / Festival: ${item.indieTags.join(', ')}` : 'Indie / Festival Gem'}
              className="rounded-md bg-fuchsia-500/85 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white backdrop-blur-md"
            >
              INDIE
            </span>
          )}
        </div>

        {/* Status badge (bottom-left) */}
        {(item.inWatchlist || item.watched) && (
          <div className="absolute bottom-2 left-2">
            {item.inWatchlist && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/90 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950 shadow">
                <Bookmark className="h-2.5 w-2.5 fill-current" />
                Saved
              </span>
            )}
            {!item.inWatchlist && item.watched && (
              <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900/90 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300 ring-1 ring-white/15">
                <Check className="h-2.5 w-2.5 text-emerald-400" />
                Watched
              </span>
            )}
          </div>
        )}

        {/* Hover Quick Actions */}
        {onQuickAction && (
          <div
            className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-1.5 bg-gradient-to-t from-black/95 via-black/70 to-transparent p-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              title={item.inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
              onClick={() => onQuickAction(item, { inWatchlist: !item.inWatchlist })}
              className={`flex h-7 w-7 items-center justify-center rounded-lg backdrop-blur-md transition ${
                item.inWatchlist
                  ? 'bg-emerald-400 text-zinc-950'
                  : 'bg-white/15 text-white hover:bg-amber-400 hover:text-zinc-950'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${item.inWatchlist ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              title={item.watched ? 'Mark unwatched' : 'Mark as watched'}
              onClick={() => onQuickAction(item, { watched: !item.watched })}
              className={`flex h-7 w-7 items-center justify-center rounded-lg backdrop-blur-md transition ${
                item.watched
                  ? 'bg-emerald-500/80 text-zinc-950'
                  : 'bg-white/15 text-white hover:bg-emerald-400 hover:text-zinc-950'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Not interested (hide)"
              onClick={() => onQuickAction(item, { dismissed: true })}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 text-white backdrop-blur-md transition hover:bg-rose-500"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Metadata below poster */}
      <div className="mt-2 px-0.5">
        <h3 className="line-clamp-1 text-sm font-semibold text-zinc-100 transition-colors group-hover:text-amber-300">
          {item.title}
        </h3>
        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
          <span>{item.year || '—'}</span>
          <span className="text-zinc-600">•</span>
          <span className="capitalize">{item.mediaType === 'series' ? 'Series' : 'Movie'}</span>
          {item.genres?.length > 0 && (
            <>
              <span className="text-zinc-600">•</span>
              <span className="truncate">{item.genres[0]}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
