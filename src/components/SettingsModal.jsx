import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderCheck,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../api.js';

export function SettingsModal({ status, onClose, onUpdated }) {
  const [tab, setTab] = useState('general');
  const [settings, setSettings] = useState(null);
  const [tmdbKeyInput, setTmdbKeyInput] = useState('');
  const [iptvBaseUrl, setIptvBaseUrl] = useState('');
  const [iptvUsername, setIptvUsername] = useState('');
  const [iptvPassword, setIptvPassword] = useState('');
  const [strictEnglishOnly, setStrictEnglishOnly] = useState(false);
  const [hideKidsDefault, setHideKidsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Categories tab
  const [categories, setCategories] = useState([]);
  const [catFilter, setCatFilter] = useState('');
  const [catMediaFilter, setCatMediaFilter] = useState('all');
  const [enabledSet, setEnabledSet] = useState(new Set());
  const [catDirty, setCatDirty] = useState(false);

  useEffect(() => {
    api.getSettings().then((s) => {
      setSettings(s);
      setIptvBaseUrl(s.iptvBaseUrl || '');
      setIptvUsername(s.iptvUsername || '');
      setStrictEnglishOnly(Boolean(s.strictEnglishOnly));
      setHideKidsDefault(Boolean(s.hideKidsDefault));
    });
    api.getCategories().then((res) => {
      const list = res.categories || [];
      setCategories(list);
      setEnabledSet(new Set(list.filter((c) => c.enabled).map((c) => c.id)));
    });
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        iptvBaseUrl,
        iptvUsername,
        strictEnglishOnly,
        hideKidsDefault,
      };
      if (iptvPassword.trim()) payload.iptvPassword = iptvPassword.trim();
      if (tmdbKeyInput.trim()) payload.tmdbApiKey = tmdbKeyInput.trim();

      await api.saveSettings(payload);
      setTmdbKeyInput('');
      setIptvPassword('');
      const refreshed = await api.getSettings();
      setSettings(refreshed);
      setFeedback({ type: 'ok', text: 'Settings saved! ' + (payload.tmdbApiKey ? 'TMDB API key verified.' : '') });
      onUpdated?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerIptvSync = async () => {
    setFeedback(null);
    try {
      await api.triggerIptvSync(true);
      setFeedback({ type: 'ok', text: 'IPTV sync started in the background.' });
      onUpdated?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleTriggerTmdbSync = async () => {
    setFeedback(null);
    try {
      await api.triggerTmdbSync(800);
      setFeedback({ type: 'ok', text: 'TMDB curated, Indie & detail enrichment started.' });
      onUpdated?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleTriggerIndieSync = async () => {
    setFeedback(null);
    try {
      await api.triggerIndieSync();
      setFeedback({ type: 'ok', text: 'Indie & Festival scan started (~10s).' });
      onUpdated?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const toggleCategory = (id) => {
    setEnabledSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setCatDirty(true);
  };

  const handleSaveCategories = async (andResync = false) => {
    setSaving(true);
    setFeedback(null);
    try {
      await api.saveCategories({ enabledIds: [...enabledSet] });
      setCatDirty(false);
      if (andResync) {
        await api.triggerIptvSync(false);
        setFeedback({ type: 'ok', text: 'Categories saved & IPTV re-sync started!' });
      } else {
        setFeedback({ type: 'ok', text: 'Category selection saved. Run IPTV sync to update catalog.' });
      }
      onUpdated?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleResetCategoryDefaults = async () => {
    await api.saveCategories({ resetDefaults: true });
    const res = await api.getCategories();
    const list = res.categories || [];
    setCategories(list);
    setEnabledSet(new Set(list.filter((c) => c.enabled).map((c) => c.id)));
    setCatDirty(false);
    setFeedback({ type: 'ok', text: 'Reset to smart English category defaults.' });
  };

  const filteredCategories = useMemo(() => {
    const q = catFilter.trim().toLowerCase();
    return categories.filter((c) => {
      if (catMediaFilter !== 'all' && c.mediaType !== catMediaFilter) return false;
      if (q && !c.cleanName.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categories, catFilter, catMediaFilter]);

  const iptvSync = status?.sync?.iptv;
  const tmdbSync = status?.sync?.tmdb;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#11131b] shadow-2xl ring-1 ring-white/15 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <h2 className="font-display text-lg font-bold text-white">Settings & Catalog Sync</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-white/10 px-6 pt-3">
          {[
            { id: 'general', label: 'TMDB & Sync' },
            { id: 'categories', label: `English Categories (${enabledSet.size})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`border-b-2 px-3 pb-2.5 text-xs font-semibold transition ${
                tab === t.id
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {feedback && (
            <div
              className={`mb-4 rounded-xl px-4 py-3 text-xs font-medium ring-1 ${
                feedback.type === 'error'
                  ? 'bg-rose-500/15 text-rose-200 ring-rose-500/30'
                  : 'bg-emerald-500/15 text-emerald-200 ring-emerald-500/30'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {tab === 'general' && (
            <div className="space-y-6">
              {/* Sync Status Cards */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-200">
                      <Server className="h-3.5 w-3.5 text-emerald-400" />
                      IPTV Catalog
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {(status?.counts?.total || 0).toLocaleString()} titles
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-400">
                    {iptvSync?.running
                      ? iptvSync.message
                      : status?.lastIptvSync
                        ? `Last synced ${new Date(status.lastIptvSync).toLocaleString()}`
                        : 'Not synced yet'}
                  </p>
                  {iptvSync?.lastError && !iptvSync?.running && (
                    <p className="mt-1.5 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200 ring-1 ring-rose-500/30">
                      {iptvSync.lastError}
                    </p>
                  )}
                  {iptvSync?.running && iptvSync.total > 0 && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-emerald-400 transition-all"
                        style={{ width: `${Math.round((iptvSync.progress / iptvSync.total) * 100)}%` }}
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleTriggerIptvSync}
                    disabled={iptvSync?.running}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/15 disabled:opacity-50"
                  >
                    {iptvSync?.running ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {iptvSync?.running ? 'Syncing IPTV...' : 'Sync IPTV Catalog'}
                  </button>
                </div>

                <div className="rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-200">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      TMDB Enrichment
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {(status?.counts?.enriched || 0).toLocaleString()} enriched ·{' '}
                      <span className="text-fuchsia-300">{(status?.counts?.indie || 0).toLocaleString()} indie</span>
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-400">
                    {tmdbSync?.running
                      ? tmdbSync.message
                      : settings?.hasTmdbKey
                        ? status?.lastTmdbSync
                          ? `Last synced ${new Date(status.lastTmdbSync).toLocaleString()}`
                          : 'API key ready — click to enrich'
                        : 'Add a free TMDB API key below'}
                  </p>
                  {tmdbSync?.lastError && !tmdbSync?.running && (
                    <p className="mt-1.5 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200 ring-1 ring-rose-500/30">
                      {tmdbSync.lastError}
                    </p>
                  )}
                  {tmdbSync?.running && tmdbSync.total > 0 && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-amber-400 transition-all"
                        style={{ width: `${Math.round((tmdbSync.progress / tmdbSync.total) * 100)}%` }}
                      />
                    </div>
                  )}
                  <div className="mt-3 flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={handleTriggerTmdbSync}
                      disabled={tmdbSync?.running || !settings?.hasTmdbKey}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 disabled:opacity-40"
                    >
                      {tmdbSync?.running ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {tmdbSync?.running ? 'Enriching...' : 'Sync TMDB Ratings & Trending'}
                    </button>
                    <button
                      type="button"
                      onClick={handleTriggerIndieSync}
                      disabled={tmdbSync?.running || !settings?.hasTmdbKey}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-fuchsia-500/20 px-3 py-1.5 text-[11px] font-semibold text-fuchsia-200 ring-1 ring-fuchsia-400/35 transition hover:bg-fuchsia-500/30 disabled:opacity-40"
                    >
                      Scan Indie &amp; Festival Films Only
                    </button>
                  </div>
                </div>
              </div>

              {/* Form */}
              <form onSubmit={handleSaveSettings} className="space-y-5">
                {/* TMDB Key */}
                <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-4">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                      <KeyRound className="h-3.5 w-3.5" />
                      TMDB API Key (v3 Key or v4 Read Access Token)
                    </label>
                    <a
                      href="https://www.themoviedb.org/settings/api"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:underline"
                    >
                      Get free key
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <input
                    type="password"
                    value={tmdbKeyInput}
                    onChange={(e) => setTmdbKeyInput(e.target.value)}
                    placeholder={
                      settings?.hasTmdbKey
                        ? `Configured (${settings.tmdbKeyPreview}) — paste to replace`
                        : 'Paste your TMDB API key or Read Access Token...'
                    }
                    className="mt-2 w-full rounded-lg bg-black/50 px-3 py-2 text-xs text-white placeholder-zinc-500 ring-1 ring-white/15 focus:outline-none focus:ring-amber-400/60"
                  />
                  {settings?.hasTmdbKey && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> TMDB key active ({settings.tmdbKeyPreview})
                    </p>
                  )}
                </div>

                {/* Discovery Preferences */}
                <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10">
                  <h3 className="text-xs font-bold text-zinc-200">Discovery Preferences</h3>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={strictEnglishOnly}
                      onChange={(e) => setStrictEnglishOnly(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-amber-400"
                    />
                    <div>
                      <span className="text-xs font-semibold text-zinc-200">
                        Strictly English Original Language
                      </span>
                      <p className="text-[11px] text-zinc-400">
                        Hides non-English original films (e.g. foreign films in IMDB Top 250) once TMDB language data is loaded.
                      </p>
                    </div>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={hideKidsDefault}
                      onChange={(e) => setHideKidsDefault(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-amber-400"
                    />
                    <div>
                      <span className="text-xs font-semibold text-zinc-200">
                        Hide Kids-Only Categories on Home Shelves
                      </span>
                      <p className="text-[11px] text-zinc-400">
                        Keeps your main Discover shelves focused on adult & general audience shows and films.
                      </p>
                    </div>
                  </label>
                </div>

                {/* IPTV Connection */}
                <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10">
                  <h3 className="text-xs font-bold text-zinc-200">IPTV Xtream Codes Provider</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="text-[11px] text-zinc-400">Server Base URL</label>
                      <input
                        type="text"
                        value={iptvBaseUrl}
                        onChange={(e) => setIptvBaseUrl(e.target.value)}
                        className="mt-1 w-full rounded-lg bg-black/50 px-3 py-2 text-xs text-white ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/50"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-zinc-400">Username</label>
                      <input
                        type="text"
                        value={iptvUsername}
                        onChange={(e) => setIptvUsername(e.target.value)}
                        className="mt-1 w-full rounded-lg bg-black/50 px-3 py-2 text-xs text-white ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/50"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-zinc-400">Password</label>
                      <input
                        type="password"
                        value={iptvPassword}
                        onChange={(e) => setIptvPassword(e.target.value)}
                        placeholder={settings?.hasIptvPassword ? '•••••••• (unchanged)' : 'Enter password'}
                        className="mt-1 w-full rounded-lg bg-black/50 px-3 py-2 text-xs text-white placeholder-zinc-500 ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/50"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 disabled:opacity-50"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Settings
                  </button>
                </div>
              </form>
            </div>
          )}

          {tab === 'categories' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-400">
                  Only checked categories are synced into ReelGuide. Smart English defaults are pre-selected.
                </p>
                <button
                  type="button"
                  onClick={handleResetCategoryDefaults}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300 ring-1 ring-white/10 hover:bg-white/10"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset to English Defaults
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={catFilter}
                    onChange={(e) => setCatFilter(e.target.value)}
                    placeholder="Filter categories (e.g. EN, Netflix, 4K, Kids)..."
                    className="w-full rounded-lg bg-black/50 py-2 pl-8 pr-3 text-xs text-white placeholder-zinc-500 ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/50"
                  />
                </div>
                <div className="inline-flex rounded-lg bg-black/40 p-0.5 ring-1 ring-white/10">
                  {['all', 'movie', 'series'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setCatMediaFilter(m)}
                      className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold capitalize ${
                        catMediaFilter === m ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {m === 'all' ? 'All' : m === 'movie' ? 'Movies' : 'Series'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl bg-black/30 p-2 ring-1 ring-white/10">
                {filteredCategories.map((cat) => {
                  const checked = enabledSet.has(cat.id);
                  return (
                    <label
                      key={cat.id}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs transition ${
                        checked ? 'bg-emerald-500/10 text-white' : 'text-zinc-400 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCategory(cat.id)}
                          className="h-3.5 w-3.5 rounded accent-emerald-400"
                        />
                        <span className="truncate font-medium">{cat.cleanName}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {cat.itemCount > 0 && (
                          <span className="text-[10px] text-zinc-500">{cat.itemCount}</span>
                        )}
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-zinc-300">
                          {cat.mediaType === 'series' ? 'TV' : 'VOD'}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={!catDirty || saving}
                  onClick={() => handleSaveCategories(false)}
                  className="rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/15 disabled:opacity-40"
                >
                  Save Only
                </button>
                <button
                  type="button"
                  disabled={!catDirty || saving}
                  onClick={() => handleSaveCategories(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 disabled:opacity-40"
                >
                  <FolderCheck className="h-3.5 w-3.5" />
                  Save & Re-Sync IPTV
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
