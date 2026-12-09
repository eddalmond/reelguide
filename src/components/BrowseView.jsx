import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Loader2,
  RotateCcw,
  Skull,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../api.js';
import { TitleCard } from './TitleCard.jsx';

const DECADES = [
  { label: 'Any Year', from: '', to: '' },
  { label: '2024 – Now', from: '2024', to: '' },
  { label: '2020s', from: '2020', to: '2029' },
  { label: '2010s', from: '2010', to: '2019' },
  { label: '2000s', from: '2000', to: '2009' },
  { label: '1990s', from: '1990', to: '1999' },
  { label: 'Classics (Pre-1990)', from: '', to: '1989' },
];

export function BrowseView({
  filters,
  setFilters,
  genres,
  listMode = null,
  onSelectTitle,
  onQuickAction,
  refreshToken,
}) {
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = {
      ...filters,
      ...(listMode ? { list: listMode } : {}),
    };
    api
      .browse(params)
      .then((res) => {
        if (active) {
          setData(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, listMode, refreshToken]);

  const updateFilter = (patch) => {
    setFilters((prev) => ({ ...prev, ...patch, page: 1 }));
  };

  const resetFilters = () => {
    setFilters({
      q: '',
      type: 'all',
      genre: '',
      minRating: '',
      yearFrom: '',
      yearTo: '',
      only4k: '',
      onlyIndie: '',
      trueCrime: '',
      hideWatched: listMode ? '' : 'true',
      sort: 'quality',
      page: 1,
    });
  };

  const activeDecadeIdx = Math.max(
    0,
    DECADES.findIndex(
      (d) => d.from === String(filters.yearFrom || '') && d.to === String(filters.yearTo || '')
    )
  );

  const heading =
    listMode === 'watchlist'
      ? 'Your Watchlist'
      : listMode === 'watched'
        ? 'Watched History'
        : listMode === 'dismissed'
          ? 'Hidden / Not Interested'
          : filters.q
            ? `Search: “${filters.q}”`
            : 'Explore English Catalog';

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header & Filter Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#11131c]/90 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-extrabold text-white sm:text-2xl">{heading}</h1>
            <p className="mt-0.5 text-xs text-zinc-400">
              {loading ? 'Searching catalog...' : `${data.total.toLocaleString()} titles matching your filters`}
            </p>
          </div>
          {!listMode && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-300 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          )}
        </div>

        {/* Filter Controls */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-4">
          {/* Type Switcher */}
          <div className="inline-flex rounded-xl bg-black/50 p-1 ring-1 ring-white/10">
            {[
              { id: 'all', label: 'All' },
              { id: 'movie', label: 'Movies' },
              { id: 'series', label: 'Series' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => updateFilter({ type: t.id })}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  (filters.type || 'all') === t.id
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Genre */}
          <div className="relative">
            <select
              value={filters.genre || ''}
              onChange={(e) => updateFilter({ genre: e.target.value })}
              className="rounded-xl bg-black/50 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/50"
            >
              <option value="">All Genres</option>
              {genres.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name} ({g.count.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          {/* Min Rating */}
          <select
            value={filters.minRating || ''}
            onChange={(e) => updateFilter({ minRating: e.target.value })}
            className="rounded-xl bg-black/50 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/50"
          >
            <option value="">Any Rating</option>
            <option value="6.5">6.5+ Good</option>
            <option value="7">7.0+ Very Good</option>
            <option value="7.5">7.5+ Great</option>
            <option value="8">8.0+ Acclaimed</option>
          </select>

          {/* Decade / Year */}
          <select
            value={activeDecadeIdx}
            onChange={(e) => {
              const dec = DECADES[Number(e.target.value)] || DECADES[0];
              updateFilter({ yearFrom: dec.from, yearTo: dec.to });
            }}
            className="rounded-xl bg-black/50 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/50"
          >
            {DECADES.map((d, i) => (
              <option key={d.label} value={i}>
                {d.label}
              </option>
            ))}
          </select>

          {/* Sort */}
          {!listMode && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-black/50 pl-3 ring-1 ring-white/10">
              <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-500" />
              <select
                value={filters.sort || 'quality'}
                onChange={(e) => updateFilter({ sort: e.target.value })}
                className="bg-transparent py-2 pr-3 text-xs font-semibold text-zinc-200 focus:outline-none"
              >
                <option value="quality" className="bg-zinc-900">Best Overall</option>
                <option value="indie" className="bg-zinc-900">Indie &amp; Festival Gems</option>
                <option value="rating" className="bg-zinc-900">Highest Rated</option>
                <option value="trending" className="bg-zinc-900">Trending Now</option>
                <option value="added" className="bg-zinc-900">Recently Added to IPTV</option>
                <option value="popular" className="bg-zinc-900">Most Popular</option>
                <option value="year" className="bg-zinc-900">Newest Release Year</option>
                <option value="title" className="bg-zinc-900">Alphabetical (A–Z)</option>
              </select>
            </div>
          )}

          {/* Toggle Pills */}
          <button
            type="button"
            onClick={() => updateFilter({ only4k: filters.only4k === 'true' ? '' : 'true' })}
            className={`rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${
              filters.only4k === 'true'
                ? 'bg-indigo-500/25 text-indigo-200 ring-indigo-400/50'
                : 'bg-black/40 text-zinc-400 ring-white/10 hover:text-white'
            }`}
          >
            4K Only
          </button>

          <button
            type="button"
            onClick={() => updateFilter({ onlyIndie: filters.onlyIndie === 'true' ? '' : 'true' })}
            className={`rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${
              filters.onlyIndie === 'true'
                ? 'bg-fuchsia-500/25 text-fuchsia-200 ring-fuchsia-400/50'
                : 'bg-black/40 text-zinc-400 ring-white/10 hover:text-white'
            }`}
          >
            Indie / Festival
          </button>

          <button
            type="button"
            onClick={() => updateFilter({ trueCrime: filters.trueCrime === 'true' ? '' : 'true' })}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${
              filters.trueCrime === 'true'
                ? 'bg-rose-500/25 text-rose-200 ring-rose-400/50'
                : 'bg-black/40 text-zinc-400 ring-white/10 hover:text-white'
            }`}
          >
            <Skull className="h-3.5 w-3.5" />
            True Crime
          </button>

          {!listMode && (
            <button
              type="button"
              onClick={() =>
                updateFilter({ hideWatched: filters.hideWatched === 'true' ? '' : 'true' })
              }
              className={`rounded-xl px-3 py-2 text-xs font-semibold ring-1 transition ${
                filters.hideWatched === 'true'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-400/40'
                  : 'bg-black/40 text-zinc-400 ring-white/10 hover:text-white'
              }`}
            >
              Hide Watched
            </button>
          )}
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="flex h-64 items-center justify-center text-zinc-400">
          <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
        </div>
      ) : data.items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-zinc-900/30 px-6 py-16 text-center">
          <Filter className="mb-3 h-8 w-8 text-zinc-600" />
          <p className="text-sm font-semibold text-zinc-200">
            {listMode === 'watchlist'
              ? 'Your Watchlist is empty'
              : listMode === 'watched'
                ? 'Nothing marked as watched yet'
                : 'No titles match those filters'}
          </p>
          <p className="mt-1 max-w-md text-xs text-zinc-400">
            {listMode === 'watchlist'
              ? 'Hover any movie or series card and click the bookmark icon to save it for later.'
              : 'Try broadening your rating, genre, or search terms.'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {data.items.map((item) => (
              <TitleCard
                key={item.id}
                item={item}
                onSelect={onSelectTitle}
                onQuickAction={onQuickAction}
              />
            ))}
          </div>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => {
                  setFilters((p) => ({ ...p, page: Math.max(1, (p.page || 1) - 1) }));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </button>
              <span className="text-xs font-medium text-zinc-400">
                Page <strong className="text-white">{data.page}</strong> of{' '}
                <strong className="text-white">{data.totalPages}</strong>
              </span>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => {
                  setFilters((p) => ({ ...p, page: (p.page || 1) + 1 }));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-35"
              >
                Next <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
