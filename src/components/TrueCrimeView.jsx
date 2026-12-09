import React, { useEffect, useState } from 'react';
import { Bookmark, FolderOpen, Info, Loader2, Skull, Star } from 'lucide-react';
import { api } from '../api.js';
import { ShelfRow } from './ShelfRow.jsx';

/**
 * Dedicated True Crime tab.
 *
 * Backed by /api/true-crime, which selects Documentary + Crime genre overlaps
 * and excludes crime-adjacent non-true-crime docs (eco, aviation, war) so the
 * tab stays on-genre. Shelves are themed off title/overview matches.
 */
export function TrueCrimeView({ onSelectTitle, onQuickAction, refreshToken, onBrowseAll }) {
  const [data, setData] = useState({ hero: null, shelves: [], counts: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getTrueCrime()
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load true crime');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const hero = data.hero;

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-zinc-400">
        <Loader2 className="h-7 w-7 animate-spin text-rose-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto my-12 max-w-xl rounded-3xl border border-rose-500/25 bg-rose-500/10 p-8 text-center">
        <p className="text-sm font-semibold text-rose-200">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/30">
            <Skull className="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 className="font-display text-lg font-extrabold tracking-tight text-white">
              Emma&apos;s Murders
            </h1>
            <p className="text-[11px] text-zinc-400">
              True crime documentaries &amp; series — cases, killers, cons and cold cases
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
          {data.counts && (
            <>
              <span>
                <strong className="text-zinc-200">{data.counts.series.toLocaleString()}</strong> series
              </span>
              <span className="text-zinc-700">•</span>
              <span>
                <strong className="text-zinc-200">{data.counts.movies.toLocaleString()}</strong> films
              </span>
              <span className="text-zinc-700">•</span>
            </>
          )}
          <button
            type="button"
            onClick={onBrowseAll}
            className="font-semibold text-rose-300 transition hover:text-rose-200 hover:underline"
          >
            Browse all true crime →
          </button>
        </div>
      </div>

      {/* Hero */}
      {hero && (
        <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#10121a] shadow-2xl">
          <div className="absolute inset-0">
            {hero.backdropUrl || hero.posterUrl ? (
              <img
                src={hero.backdropUrl || hero.posterUrl}
                alt={hero.title}
                className="h-full w-full object-cover object-center opacity-45"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-r from-[#090a0f] via-[#090a0f]/80 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-transparent to-black/20" />
          </div>

          <div className="relative flex flex-col justify-end gap-4 px-6 py-10 sm:min-h-[340px] sm:px-10 sm:py-12 md:max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-1 text-rose-300 ring-1 ring-rose-400/35">
                <Skull className="h-3 w-3" />
                Case File
              </span>
              {hero.rating > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-amber-400 ring-1 ring-white/15">
                  <Star className="h-3 w-3 fill-amber-400" />
                  {hero.rating.toFixed(1)}
                </span>
              )}
              {hero.year && <span className="text-zinc-300">{hero.year}</span>}
              <span className="capitalize text-zinc-300">
                {hero.mediaType === 'series' ? 'TV Series' : 'Movie'}
              </span>
            </div>

            <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {hero.title}
            </h2>

            {hero.overview && (
              <p className="line-clamp-3 text-sm leading-relaxed text-zinc-300">{hero.overview}</p>
            )}

            {hero.sources?.[0] && (
              <div className="inline-flex max-w-full items-center gap-2 self-start rounded-xl bg-emerald-950/60 px-3 py-1.5 text-xs text-emerald-200 ring-1 ring-emerald-500/30 backdrop-blur-md">
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="truncate">
                  On your IPTV: <strong className="text-white">{hero.sources[0].categoryName}</strong>
                </span>
              </div>
            )}

            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onSelectTitle(hero)}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-rose-500/20 transition hover:bg-rose-400"
              >
                <Info className="h-4 w-4" />
                Details &amp; Where to Find
              </button>
              <button
                type="button"
                onClick={() => onQuickAction(hero, { inWatchlist: !hero.inWatchlist })}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/15 backdrop-blur-md transition hover:bg-white/15"
              >
                <Bookmark className={`h-4 w-4 ${hero.inWatchlist ? 'fill-emerald-400 text-emerald-400' : ''}`} />
                {hero.inWatchlist ? 'In Watchlist' : 'Save to Watchlist'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Shelves */}
      {data.shelves.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-sm text-zinc-400">
          No true crime titles matched. Try a TMDB sync to enrich genres.
        </div>
      ) : (
        <div className="space-y-9">
          {data.shelves.map((shelf) => (
            <ShelfRow
              key={shelf.id}
              shelf={shelf}
              onSelect={(item) => onSelectTitle(item)}
              onQuickAction={onQuickAction}
              onSeeAll={() => onBrowseAll()}
            />
          ))}
        </div>
      )}
    </div>
  );
}
