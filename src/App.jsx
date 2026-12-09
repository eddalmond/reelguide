import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Clapperboard,
  Compass,
  Dices,
  Film,
  FolderOpen,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  Skull,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { api } from './api.js';
import { ShelfRow } from './components/ShelfRow.jsx';
import { BrowseView } from './components/BrowseView.jsx';
import { TrueCrimeView } from './components/TrueCrimeView.jsx';
import { TonightsPick } from './components/TonightsPick.jsx';
import { TitleModal } from './components/TitleModal.jsx';
import { SettingsModal } from './components/SettingsModal.jsx';

export default function App() {
  const [view, setView] = useState('home'); // 'home' | 'browse' | 'pick' | 'watchlist' | 'watched'
  const [homeMediaType, setHomeMediaType] = useState('all');
  const [status, setStatus] = useState(null);
  const [homeData, setHomeData] = useState({ hero: null, shelves: [] });
  const [genres, setGenres] = useState([]);
  const [loadingHome, setLoadingHome] = useState(true);
  const [selectedTitleId, setSelectedTitleId] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tmdbBannerDismissed, setTmdbBannerDismissed] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  // Browse filters & live search
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    q: '',
    type: 'all',
    genre: '',
    minRating: '',
    yearFrom: '',
    yearTo: '',
    only4k: '',
    onlyIndie: '',
    trueCrime: '',
    hideWatched: 'true',
    sort: 'quality',
    page: 1,
  });

  const searchRef = useRef(null);
  const wasSyncingRef = useRef(false);

  const loadStatus = useCallback(async () => {
    try {
      const s = await api.getStatus();
      setStatus(s);
      const isNowSyncing = Boolean(s.sync?.iptv?.running || s.sync?.tmdb?.running);
      if (wasSyncingRef.current && !isNowSyncing) {
        // Refresh shelves & genres right when background sync completes
        setRefreshToken((n) => n + 1);
      }
      wasSyncingRef.current = isNowSyncing;
    } catch (err) {
      console.error('Status fetch error:', err);
    }
  }, []);

  const loadHome = useCallback(async () => {
    setLoadingHome(true);
    try {
      const [h, g] = await Promise.all([api.getHome(homeMediaType), api.getGenres()]);
      setHomeData(h);
      setGenres(g.genres || []);
    } finally {
      setLoadingHome(false);
    }
  }, [homeMediaType]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    loadHome();
  }, [loadHome, refreshToken]);

  // Poll status while a sync is running
  useEffect(() => {
    const isSyncing = Boolean(status?.sync?.iptv?.running || status?.sync?.tmdb?.running);
    if (!isSyncing) return;
    const id = setInterval(loadStatus, 1800);
    return () => clearInterval(id);
  }, [status?.sync?.iptv?.running, status?.sync?.tmdb?.running, loadStatus]);

  // Keyboard shortcut: "/" focuses search
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Debounced search -> switch smoothly to Browse
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() !== filters.q) {
        setFilters((prev) => ({ ...prev, q: searchInput.trim(), page: 1 }));
        if (searchInput.trim()) {
          setView('browse');
        }
      }
    }, 260);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const handleQuickAction = async (item, patch) => {
    try {
      await api.updateListState(item.id, patch);
      setRefreshToken((n) => n + 1);
      loadStatus();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSeeAll = (browseParams) => {
    if (browseParams.list === 'watchlist') {
      setView('watchlist');
      return;
    }
    setSearchInput('');
    setFilters({
      q: '',
      type: browseParams.type || 'all',
      genre: browseParams.genre || '',
      minRating: browseParams.minRating || '',
      yearFrom: browseParams.yearFrom || '',
      yearTo: browseParams.yearTo || '',
      only4k: browseParams.only4k || '',
      onlyIndie: browseParams.onlyIndie || '',
      hideWatched: 'true',
      sort: browseParams.sort || 'quality',
      page: 1,
    });
    setView('browse');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartInitialSync = async () => {
    await api.triggerIptvSync(true);
    loadStatus();
  };

  const isSyncing = Boolean(status?.sync?.iptv?.running || status?.sync?.tmdb?.running);
  const catalogEmpty = status && status.counts.total === 0;
  const hero = homeData.hero;

  return (
    <div className="min-h-screen bg-[#090a0f] text-zinc-100">
      {/* Top Sticky Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#090a0f]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Logo */}
          <button
            type="button"
            onClick={() => {
              setView('home');
              setSearchInput('');
            }}
            className="flex shrink-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-zinc-950 shadow-lg shadow-amber-500/20">
              <Clapperboard className="h-5 w-5" />
            </div>
            <div className="hidden sm:block">
              <span className="block font-display text-base font-extrabold leading-none tracking-tight text-white">
                ReelGuide
              </span>
              <span className="text-[10px] font-medium text-zinc-400">
                English IPTV Discovery
              </span>
            </div>
          </button>

          {/* Primary Nav Tabs */}
          <nav className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'home', label: 'Discover', icon: Compass },
              { id: 'browse', label: 'Browse', icon: Film },
              { id: 'truecrime', label: 'True Crime', icon: Skull },
              { id: 'pick', label: "Tonight's Pick", icon: Dices },
              {
                id: 'watchlist',
                label: 'Watchlist',
                icon: Bookmark,
                badge: status?.counts?.watchlist || 0,
              },
              { id: 'watched', label: 'Watched', icon: Check },
            ].map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-white/12 text-white ring-1 ring-white/15'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-amber-400' : ''}`} />
                  <span className="hidden md:inline">{item.label}</span>
                  {item.badge > 0 && (
                    <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Search & Settings */}
          <div className="flex items-center gap-2">
            <div className="relative w-36 sm:w-56 md:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                ref={searchRef}
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search titles, cast... (/)"
                className="w-full rounded-xl bg-white/[0.06] py-2 pl-8 pr-7 text-xs text-white placeholder-zinc-500 ring-1 ring-white/10 transition focus:bg-white/[0.09] focus:outline-none focus:ring-amber-400/50"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Settings, TMDB Key & Sync"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-zinc-300 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
            >
              {isSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              ) : (
                <Settings className="h-4 w-4" />
              )}
              {status && !status.configured.tmdb && !isSyncing && (
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-[#090a0f]" />
              )}
            </button>
          </div>
        </div>

        {/* Live Sync Progress Strip */}
        {isSyncing && (
          <div className="border-t border-white/10 bg-amber-400/10 px-4 py-2 text-xs text-amber-200">
            <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4">
              <span className="flex items-center gap-2 truncate font-medium">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                {status.sync.iptv.running ? status.sync.iptv.message : status.sync.tmdb.message}
              </span>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="shrink-0 font-semibold text-amber-300 underline"
              >
                Details
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Container */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8">
        {/* Optional TMDB Key Nudge Banner */}
        {status && !status.configured.tmdb && !tmdbBannerDismissed && !catalogEmpty && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-gradient-to-r from-amber-400/10 via-orange-500/5 to-transparent px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-amber-200 sm:text-sm">
                  Unlock TMDB Trending, Cast, Accurate Votes & Similar Recommendations
                </p>
                <p className="text-[11px] text-zinc-400 sm:text-xs">
                  Your IPTV catalog is already browsable below. Paste your free TMDB API key in Settings to supercharge ratings & recommendations.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300"
              >
                Add TMDB Key
              </button>
              <button
                type="button"
                onClick={() => setTmdbBannerDismissed(true)}
                className="p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Empty State (before first sync) */}
        {catalogEmpty ? (
          <div className="mx-auto my-12 max-w-xl rounded-3xl border border-white/10 bg-[#11131d] p-8 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-400">
              <Sparkles className="h-7 w-7" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
              Ready to Index Your English IPTV Catalog
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              ReelGuide will fetch your English Movies &amp; TV Series categories, deduplicate 4K/HD copies, and build a clean discovery guide.
            </p>
            {status?.sync?.iptv?.lastError && !isSyncing && (
              <div className="mt-4 rounded-xl bg-rose-500/15 px-4 py-3 text-xs text-rose-200 ring-1 ring-rose-500/30">
                {status.sync.iptv.lastError}
              </div>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartInitialSync}
                disabled={isSyncing}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-bold text-zinc-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {isSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                {isSyncing ? 'Syncing Catalog...' : 'Sync English IPTV Catalog Now'}
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="rounded-xl bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
              >
                Configure TMDB Key
              </button>
            </div>
          </div>
        ) : view === 'home' ? (
          <div className="space-y-10">
            {/* Sub-bar: Media Filter + Quick Stats */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl bg-white/[0.04] p-1 ring-1 ring-white/10">
                {[
                  { id: 'all', label: 'Everything' },
                  { id: 'movie', label: 'Movies' },
                  { id: 'series', label: 'TV Series' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setHomeMediaType(opt.id)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                      homeMediaType === opt.id
                        ? 'bg-amber-400 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {status && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                  <span>
                    <strong className="text-zinc-200">{status.counts.movies.toLocaleString()}</strong> movies
                  </span>
                  <span className="text-zinc-700">•</span>
                  <span>
                    <strong className="text-zinc-200">{status.counts.series.toLocaleString()}</strong> series
                  </span>
                  <span className="text-zinc-700">•</span>
                  <span>
                    <strong className="text-indigo-300">{status.counts.fourK.toLocaleString()}</strong> in 4K
                  </span>
                  {status.counts.indie > 0 && (
                    <>
                      <span className="text-zinc-700">•</span>
                      <button
                        type="button"
                        onClick={() => handleSeeAll({ type: 'movie', onlyIndie: 'true', sort: 'indie' })}
                        className="font-semibold text-fuchsia-300 transition hover:text-fuchsia-200 hover:underline"
                      >
                        <strong>{status.counts.indie.toLocaleString()}</strong> indie &amp; festival gems
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Hero Spotlight */}
            {hero && !loadingHome && (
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

                <div className="relative flex flex-col justify-end gap-4 px-6 py-10 sm:min-h-[370px] sm:px-10 sm:py-12 md:max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-300 ring-1 ring-amber-400/35">
                      <Sparkles className="h-3 w-3" />
                      Featured Pick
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
                    {hero.is4k && (
                      <span className="rounded bg-indigo-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                        4K
                      </span>
                    )}
                  </div>

                  <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
                    {hero.title}
                  </h1>

                  {hero.overview && (
                    <p className="line-clamp-3 text-sm leading-relaxed text-zinc-300 sm:text-base">
                      {hero.overview}
                    </p>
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
                      onClick={() => setSelectedTitleId(hero.id)}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300"
                    >
                      <Info className="h-4 w-4" />
                      Details &amp; Where to Find
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickAction(hero, { inWatchlist: !hero.inWatchlist })}
                      className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/15 backdrop-blur-md transition hover:bg-white/15"
                    >
                      <Bookmark className={`h-4 w-4 ${hero.inWatchlist ? 'fill-emerald-400 text-emerald-400' : ''}`} />
                      {hero.inWatchlist ? 'In Watchlist' : 'Save to Watchlist'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('pick')}
                      className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm font-semibold text-zinc-200 ring-1 ring-white/10 transition hover:bg-white/10"
                    >
                      <Dices className="h-4 w-4 text-amber-400" />
                      Surprise Me
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Curated Shelves */}
            {loadingHome ? (
              <div className="flex h-64 items-center justify-center text-zinc-400">
                <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
              </div>
            ) : (
              <div className="space-y-9">
                {homeData.shelves.map((shelf) => (
                  <ShelfRow
                    key={shelf.id}
                    shelf={shelf}
                    onSelect={(item) => setSelectedTitleId(item.id)}
                    onQuickAction={handleQuickAction}
                    onSeeAll={handleSeeAll}
                  />
                ))}
              </div>
            )}
          </div>
        ) : view === 'truecrime' ? (
          <TrueCrimeView
            onSelectTitle={(item) => setSelectedTitleId(item.id)}
            onQuickAction={handleQuickAction}
            refreshToken={refreshToken}
            onBrowseAll={() => {
              setSearchInput('');
              setFilters({
                q: '',
                type: 'all',
                genre: '',
                minRating: '',
                yearFrom: '',
                yearTo: '',
                only4k: '',
                onlyIndie: '',
                trueCrime: 'true',
                hideWatched: 'true',
                sort: 'quality',
                page: 1,
              });
              setView('browse');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : view === 'pick' ? (
          <TonightsPick
            onSelectTitle={(item) => setSelectedTitleId(item.id)}
            onQuickAction={handleQuickAction}
          />
        ) : view === 'watchlist' ? (
          <BrowseView
            filters={filters}
            setFilters={setFilters}
            genres={genres}
            listMode="watchlist"
            onSelectTitle={(item) => setSelectedTitleId(item.id)}
            onQuickAction={handleQuickAction}
            refreshToken={refreshToken}
          />
        ) : view === 'watched' ? (
          <BrowseView
            filters={filters}
            setFilters={setFilters}
            genres={genres}
            listMode="watched"
            onSelectTitle={(item) => setSelectedTitleId(item.id)}
            onQuickAction={handleQuickAction}
            refreshToken={refreshToken}
          />
        ) : (
          <BrowseView
            filters={filters}
            setFilters={setFilters}
            genres={genres}
            onSelectTitle={(item) => setSelectedTitleId(item.id)}
            onQuickAction={handleQuickAction}
            refreshToken={refreshToken}
          />
        )}
      </main>

      {/* Title Detail Modal */}
      {selectedTitleId && (
        <TitleModal
          titleId={selectedTitleId}
          onClose={() => setSelectedTitleId(null)}
          onSelectTitle={(item) => setSelectedTitleId(item.id)}
          onStateChanged={() => {
            setRefreshToken((n) => n + 1);
            loadStatus();
          }}
        />
      )}

      {/* Settings & Sync Modal */}
      {settingsOpen && (
        <SettingsModal
          status={status}
          onClose={() => setSettingsOpen(false)}
          onUpdated={() => {
            loadStatus();
            setRefreshToken((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
