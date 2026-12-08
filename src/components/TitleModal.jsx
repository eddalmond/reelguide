import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  Copy,
  ExternalLink,
  EyeOff,
  Film,
  FolderOpen,
  Layers,
  Loader2,
  Play,
  Sparkles,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { TitleCard } from './TitleCard.jsx';

function formatRuntime(mins) {
  if (!mins) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function TitleModal({ titleId, onClose, onSelectTitle, onStateChanged }) {
  const [title, setTitle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showTrailer, setShowTrailer] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setShowTrailer(false);
    setError(null);
    api
      .getTitle(titleId)
      .then((res) => {
        if (active) {
          setTitle(res.title);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [titleId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copyText = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback
    }
  };

  const handleToggle = async (patch) => {
    if (!title) return;
    try {
      const res = await api.updateListState(title.id, patch);
      const updated = { ...title, ...res.state };
      setTitle(updated);
      onStateChanged?.(title.id, res.state);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-[#11131b] shadow-2xl ring-1 ring-white/15 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="fixed right-6 top-6 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-zinc-200 ring-1 ring-white/15 backdrop-blur-md transition hover:bg-white/20 hover:text-white sm:absolute sm:right-4 sm:top-4"
        >
          <X className="h-5 w-5" />
        </button>

        {loading && (
          <div className="flex h-80 flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
            <p className="text-sm">Loading title details & IPTV locations...</p>
          </div>
        )}

        {error && !loading && (
          <div className="p-8 text-center text-rose-400">{error}</div>
        )}

        {title && !loading && (
          <>
            {/* Backdrop / Trailer Header */}
            <div className="relative h-60 w-full overflow-hidden bg-zinc-950 sm:h-80">
              {showTrailer && title.trailerKey ? (
                <iframe
                  title={`${title.title} Trailer`}
                  src={`https://www.youtube.com/embed/${title.trailerKey}?autoplay=1&rel=0`}
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <>
                  {title.backdropUrl || title.posterUrl ? (
                    <img
                      src={title.backdropUrl || title.posterUrl}
                      alt={title.title}
                      className="h-full w-full object-cover opacity-55"
                    />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-amber-900/30 via-zinc-900 to-zinc-950" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#11131b] via-[#11131b]/55 to-transparent" />
                </>
              )}
            </div>

            {/* Main Body */}
            <div className="relative -mt-20 px-5 pb-8 sm:px-8">
              <div className="flex flex-col gap-6 sm:flex-row">
                {/* Poster */}
                <div className="hidden w-40 shrink-0 sm:block">
                  <div className="aspect-[2/3] overflow-hidden rounded-xl bg-zinc-900 shadow-2xl ring-1 ring-white/15">
                    {title.posterUrl ? (
                      <img src={title.posterUrl} alt={title.title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-zinc-600">
                        {title.mediaType === 'series' ? <Tv className="h-10 w-10" /> : <Film className="h-10 w-10" />}
                      </div>
                    )}
                  </div>
                </div>

                {/* Title Info */}
                <div className="min-w-0 flex-1 pt-2 sm:pt-8">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="rounded-md bg-white/10 px-2 py-0.5 uppercase tracking-wider text-zinc-200">
                      {title.mediaType === 'series' ? 'TV Series' : 'Movie'}
                    </span>
                    {title.year && <span className="text-zinc-300">{title.year}</span>}
                    {title.runtime && (
                      <span className="inline-flex items-center gap-1 text-zinc-400">
                        <Clock className="h-3.5 w-3.5" />
                        {title.mediaType === 'series'
                          ? `${title.runtime}m / ep`
                          : formatRuntime(title.runtime)}
                      </span>
                    )}
                    {title.seasonsCount && (
                      <span className="inline-flex items-center gap-1 text-zinc-400">
                        <Layers className="h-3.5 w-3.5" />
                        {title.seasonsCount} {title.seasonsCount === 1 ? 'Season' : 'Seasons'}
                        {title.episodesCount ? ` (${title.episodesCount} eps)` : ''}
                      </span>
                    )}
                    {title.is4k && (
                      <span className="rounded bg-indigo-500/85 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                        4K UHD
                      </span>
                    )}
                    {title.isDolby && (
                      <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold text-sky-300 ring-1 ring-sky-400/30">
                        DOLBY / HDR
                      </span>
                    )}
                    {title.isIndie && (
                      <span className="rounded bg-fuchsia-500/25 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-fuchsia-200 ring-1 ring-fuchsia-400/40">
                        Indie / Festival
                      </span>
                    )}
                  </div>

                  <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                    {title.title}
                  </h2>
                  {title.tagline && (
                    <p className="mt-1 text-sm italic text-amber-200/80">“{title.tagline}”</p>
                  )}
                  {title.indieTags?.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {title.indieTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-fuchsia-500/15 px-2 py-0.5 text-[11px] font-semibold text-fuchsia-200 ring-1 ring-fuchsia-400/30"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Rating + Genres */}
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {title.rating > 0 && (
                      <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400/15 px-2.5 py-1 ring-1 ring-amber-400/30">
                        <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                        <span className="text-sm font-bold text-amber-300">{title.rating.toFixed(1)}</span>
                        <span className="text-xs text-zinc-400">/ 10</span>
                        {title.tmdbVotes > 0 && (
                          <span className="text-xs text-zinc-400">
                            ({title.tmdbVotes.toLocaleString()} TMDB votes)
                          </span>
                        )}
                      </div>
                    )}
                    {title.genres?.map((g) => (
                      <span
                        key={g}
                        className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-medium text-zinc-300 ring-1 ring-white/10"
                      >
                        {g}
                      </span>
                    ))}
                  </div>

                  {/* Primary Action Bar */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggle({ inWatchlist: !title.inWatchlist })}
                      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                        title.inWatchlist
                          ? 'bg-emerald-400 text-zinc-950 hover:bg-emerald-300'
                          : 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                      }`}
                    >
                      <Bookmark className={`h-4 w-4 ${title.inWatchlist ? 'fill-current' : ''}`} />
                      {title.inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggle({ watched: !title.watched })}
                      className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold ring-1 transition ${
                        title.watched
                          ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-400/40'
                          : 'bg-white/5 text-zinc-200 ring-white/10 hover:bg-white/10'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                      {title.watched ? 'Watched' : 'Mark Watched'}
                    </button>

                    {title.trailerKey && (
                      <button
                        type="button"
                        onClick={() => setShowTrailer((v) => !v)}
                        className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-3.5 py-2 text-sm font-semibold text-zinc-200 ring-1 ring-white/10 transition hover:bg-white/10"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        {showTrailer ? 'Hide Trailer' : 'Watch Trailer'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggle({ dismissed: !title.dismissed })}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium ring-1 transition ${
                        title.dismissed
                          ? 'bg-rose-500/20 text-rose-300 ring-rose-500/40'
                          : 'bg-white/5 text-zinc-400 ring-white/10 hover:bg-rose-500/15 hover:text-rose-300'
                      }`}
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      {title.dismissed ? 'Dismissed' : 'Not for me'}
                    </button>

                    {title.tmdbId && (
                      <a
                        href={`https://www.themoviedb.org/${title.mediaType === 'series' ? 'tv' : 'movie'}/${title.tmdbId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl bg-white/5 px-3 py-2 text-xs font-medium text-zinc-400 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
                      >
                        TMDB
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Overview */}
              {title.overview && (
                <div className="mt-6">
                  <p className="text-sm leading-relaxed text-zinc-300 sm:text-[15px]">{title.overview}</p>
                  {title.director && (
                    <p className="mt-2 text-xs text-zinc-400">
                      <span className="font-semibold text-zinc-300">
                        {title.mediaType === 'series' ? 'Created by:' : 'Directed by:'}
                      </span>{' '}
                      {title.director}
                    </p>
                  )}
                </div>
              )}

              {/* WHERE TO FIND ON YOUR IPTV — Core Discovery Companion Feature */}
              <div className="mt-6 rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 text-emerald-400" />
                    <h3 className="font-display text-sm font-bold text-emerald-300">
                      Where to Find It on Your IPTV ({title.sources?.length || 0}{' '}
                      {title.sources?.length === 1 ? 'copy' : 'copies'})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(title.title, 'clean-title')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30 transition hover:bg-emerald-500/25"
                  >
                    {copiedKey === 'clean-title' ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copied “{title.title}”
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Search Title
                      </>
                    )}
                  </button>
                </div>

                <div className="mt-3 space-y-2">
                  {(title.sources || []).map((src) => (
                    <div
                      key={src.id}
                      className="flex flex-col justify-between gap-2 rounded-lg bg-black/40 px-3 py-2.5 ring-1 ring-white/10 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                            {src.categoryName}
                          </span>
                          {src.qualityTags?.map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-indigo-500/30 px-1.5 py-0.5 text-[10px] font-bold text-indigo-200 ring-1 ring-indigo-400/30"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                        <p className="mt-1 truncate font-mono text-xs text-zinc-200">{src.rawName}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(src.rawName, `src-${src.id}`)}
                        className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white sm:self-center"
                      >
                        {copiedKey === `src-${src.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy exact
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cast */}
              {title.cast?.length > 0 && (
                <div className="mt-6">
                  <h3 className="mb-2.5 font-display text-sm font-bold text-zinc-200">Top Cast</h3>
                  <div className="shelf-scroll flex gap-3 overflow-x-auto pb-1">
                    {title.cast.map((person, idx) => (
                      <div
                        key={`${person.name}-${idx}`}
                        className="flex w-24 shrink-0 flex-col items-center text-center"
                      >
                        <div className="h-16 w-16 overflow-hidden rounded-full bg-zinc-800 ring-1 ring-white/10">
                          {person.profile_url ? (
                            <img
                              src={person.profile_url}
                              alt={person.name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-xs font-bold text-zinc-500">
                              {person.name
                                .split(' ')
                                .map((w) => w[0])
                                .slice(0, 2)
                                .join('')}
                            </div>
                          )}
                        </div>
                        <span className="mt-1.5 line-clamp-1 text-xs font-medium text-zinc-200">
                          {person.name}
                        </span>
                        {person.character && (
                          <span className="line-clamp-1 text-[10px] text-zinc-500">
                            {person.character}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Similar In Your IPTV Catalog */}
              {title.similar?.length > 0 && (
                <div className="mt-7">
                  <div className="mb-3 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-sm font-bold text-white">
                      Similar Titles Already on Your IPTV
                    </h3>
                  </div>
                  <div className="shelf-scroll flex gap-3 overflow-x-auto pb-1">
                    {title.similar.map((sim) => (
                      <TitleCard
                        key={sim.id}
                        item={sim}
                        compact
                        onSelect={(clicked) => onSelectTitle(clicked)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
