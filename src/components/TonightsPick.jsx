import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Dices,
  FolderOpen,
  Info,
  Loader2,
  Sparkles,
  Star,
} from 'lucide-react';
import { api } from '../api.js';

const MOODS = [
  { id: 'any', label: 'Surprise Me' },
  { id: 'indie', label: 'Indie / Festival Gem' },
  { id: 'acclaimed', label: 'Masterpieces (7.8+)' },
  { id: 'thrilling', label: 'Gripping Thriller' },
  { id: 'laugh', label: 'Need a Laugh' },
  { id: 'scifi', label: 'Mind-Bending Sci-Fi' },
  { id: 'drama', label: 'Prestige Drama' },
  { id: 'doc', label: 'Fascinating Doc' },
  { id: 'hidden_gem', label: 'Hidden Gem' },
  { id: 'recent', label: 'Recent (2022+)' },
  { id: 'horror', label: 'Late-Night Horror' },
];

export function TonightsPick({ onSelectTitle, onQuickAction }) {
  const [type, setType] = useState('all');
  const [mood, setMood] = useState('any');
  const [minRating, setMinRating] = useState('7.3');
  const [only4k, setOnly4k] = useState(false);
  const [onlyIndie, setOnlyIndie] = useState(false);
  const [picks, setPicks] = useState([]);
  const [seenIds, setSeenIds] = useState([]);
  const [loading, setLoading] = useState(false);

  const rollPicks = async (resetSeen = false) => {
    setLoading(true);
    try {
      const exclude = resetSeen ? [] : seenIds.slice(-30);
      const res = await api.getPicks({
        type,
        mood,
        minRating,
        only4k: only4k ? 'true' : '',
        onlyIndie: onlyIndie ? 'true' : '',
        exclude: exclude.join(','),
        count: 3,
      });
      setPicks(res.picks || []);
      const newIds = (res.picks || []).map((p) => p.id);
      setSeenIds(resetSeen ? newIds : [...exclude, ...newIds]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    rollPicks(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, mood, minRating, only4k, onlyIndie]);

  const handleSave = async (item) => {
    await onQuickAction(item, { inWatchlist: !item.inWatchlist });
    setPicks((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, inWatchlist: !p.inWatchlist } : p))
    );
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#141724] via-[#10121b] to-[#0d0f16] p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30">
              <Sparkles className="h-3.5 w-3.5" />
              Decision Helper
            </div>
            <h1 className="mt-2 font-display text-2xl font-extrabold text-white sm:text-3xl">
              What Should I Watch Tonight?
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Pick a mood and we&apos;ll pull 3 great, unwatched English titles already waiting in your IPTV catalog.
            </p>
          </div>
          <button
            type="button"
            onClick={() => rollPicks(false)}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Dices className="h-4 w-4" />}
            Roll 3 New Picks
          </button>
        </div>

        {/* Controls */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
          <div className="inline-flex rounded-xl bg-black/40 p-1 ring-1 ring-white/10">
            {[
              { id: 'all', label: 'Movies & Series' },
              { id: 'movie', label: 'Movies' },
              { id: 'series', label: 'TV Series' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setType(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  type === opt.id ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            className="rounded-xl bg-black/40 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/50"
          >
            <option value="6.8">Rating 6.8+</option>
            <option value="7.3">Rating 7.3+ (Great)</option>
            <option value="7.8">Rating 7.8+ (Acclaimed)</option>
            <option value="8.2">Rating 8.2+ (All-Time)</option>
          </select>

          <button
            type="button"
            onClick={() => setOnly4k((v) => !v)}
            className={`rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${
              only4k
                ? 'bg-indigo-500/25 text-indigo-200 ring-indigo-400/50'
                : 'bg-black/40 text-zinc-400 ring-white/10 hover:text-white'
            }`}
          >
            4K UHD Only
          </button>

          <button
            type="button"
            onClick={() => setOnlyIndie((v) => !v)}
            className={`rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${
              onlyIndie
                ? 'bg-fuchsia-500/25 text-fuchsia-200 ring-fuchsia-400/50'
                : 'bg-black/40 text-zinc-400 ring-white/10 hover:text-white'
            }`}
          >
            Indie / Festival Only
          </button>
        </div>

        {/* Mood Chips */}
        <div className="mt-4 flex flex-wrap gap-2">
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMood(m.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                mood === m.id
                  ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/50'
                  : 'bg-white/5 text-zinc-400 ring-1 ring-white/10 hover:bg-white/10 hover:text-zinc-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {loading && picks.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
        </div>
      ) : picks.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/40 p-10 text-center">
          <p className="text-sm text-zinc-300">
            No unwatched titles matched those exact filters. Try lowering the rating filter or switching mood!
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-3">
          {picks.map((item) => (
            <div
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl bg-[#12141e] ring-1 ring-white/10 transition hover:ring-amber-400/40"
            >
              <div
                className="relative h-48 cursor-pointer overflow-hidden bg-zinc-900"
                onClick={() => onSelectTitle(item)}
              >
                {item.backdropUrl || item.posterUrl ? (
                  <img
                    src={item.backdropUrl || item.posterUrl}
                    alt={item.title}
                    className="h-full w-full object-cover transition duration-300 hover:scale-105"
                  />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-[#12141e] via-black/30 to-transparent" />
                <div className="absolute left-3 top-3 flex items-center gap-1.5">
                  {item.rating > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-black/80 px-2 py-0.5 text-xs font-bold text-amber-400 ring-1 ring-white/10">
                      <Star className="h-3 w-3 fill-amber-400" />
                      {item.rating.toFixed(1)}
                    </span>
                  )}
                  {item.is4k && (
                    <span className="rounded-md bg-indigo-500/90 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      4K
                    </span>
                  )}
                  {item.isIndie && (
                    <span className="rounded-md bg-fuchsia-500/90 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      {item.indieTags?.[0] || 'INDIE'}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <span className="capitalize">{item.mediaType === 'series' ? 'TV Series' : 'Movie'}</span>
                  {item.year && (
                    <>
                      <span>•</span>
                      <span>{item.year}</span>
                    </>
                  )}
                  {item.genres?.length > 0 && (
                    <>
                      <span>•</span>
                      <span className="truncate">{item.genres.slice(0, 2).join(', ')}</span>
                    </>
                  )}
                </div>

                <h3
                  className="mt-1 cursor-pointer font-display text-lg font-bold text-white hover:text-amber-300"
                  onClick={() => onSelectTitle(item)}
                >
                  {item.title}
                </h3>

                <p className="mt-2 line-clamp-3 flex-1 text-xs leading-relaxed text-zinc-400">
                  {item.overview || 'Click Details to load full TMDB synopsis, trailer, and cast.'}
                </p>

                {item.sources?.[0] && (
                  <div className="mt-3 rounded-lg bg-emerald-950/35 px-2.5 py-2 ring-1 ring-emerald-500/25">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                      <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.sources[0].categoryName}</span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-300">
                      {item.sources[0].rawName}
                    </p>
                  </div>
                )}

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectTitle(item)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
                  >
                    <Info className="h-3.5 w-3.5" />
                    Details & Trailer
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave(item)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      item.inWatchlist
                        ? 'bg-emerald-400 text-zinc-950'
                        : 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                    }`}
                  >
                    {item.inWatchlist ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Saved
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5" /> Save
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
