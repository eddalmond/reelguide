import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { CONFIG, ROOT_DIR } from './env.js';
import { db, getProviderConfig, getSetting, setSetting } from './db.js';
import { syncIptvCatalog, syncCategories, syncState } from './iptvSync.js';
import {
  syncTmdbCuratedLists,
  syncTmdbIndieGems,
  enrichTitleDeepOnDemand,
  testTmdbKey,
  tmdbState,
} from './tmdbSync.js';
import {
  getHomeShelves,
  getTrueCrimeHome,
  browseCatalog,
  getTitleDetailRow,
  getTitleSources,
  getSimilarInCatalog,
  getAllGenres,
  pickTonightsWatch,
  serializeTitle,
} from './queries.js';

const app = express();
app.use(express.json({ limit: '1mb' }));

// --- Status & Dashboard Stats ---
app.get('/api/status', (req, res) => {
  const { baseUrl, username, tmdbApiKey } = getProviderConfig();
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN media_type = 'movie' THEN 1 ELSE 0 END) AS movies,
        SUM(CASE WHEN media_type = 'series' THEN 1 ELSE 0 END) AS series,
        SUM(CASE WHEN tmdb_enriched > 0 THEN 1 ELSE 0 END) AS enriched,
        SUM(CASE WHEN is_4k = 1 THEN 1 ELSE 0 END) AS fourK,
        SUM(CASE WHEN is_trending = 1 THEN 1 ELSE 0 END) AS trending,
        SUM(CASE WHEN is_indie = 1 THEN 1 ELSE 0 END) AS indie
      FROM titles`
    )
    .get();

  const userCounts = db
    .prepare(
      `SELECT
        SUM(CASE WHEN in_watchlist = 1 THEN 1 ELSE 0 END) AS watchlist,
        SUM(CASE WHEN watched = 1 THEN 1 ELSE 0 END) AS watched,
        SUM(CASE WHEN dismissed = 1 THEN 1 ELSE 0 END) AS dismissed
      FROM user_lists`
    )
    .get();

  const catCounts = db
    .prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled FROM categories`
    )
    .get();

  res.json({
    configured: {
      iptv: Boolean(baseUrl && username),
      tmdb: Boolean(tmdbApiKey),
    },
    counts: {
      total: counts.total || 0,
      movies: counts.movies || 0,
      series: counts.series || 0,
      enriched: counts.enriched || 0,
      fourK: counts.fourK || 0,
      trending: counts.trending || 0,
      indie: counts.indie || 0,
      watchlist: userCounts.watchlist || 0,
      watched: userCounts.watched || 0,
      dismissed: userCounts.dismissed || 0,
      categoriesTotal: catCounts.total || 0,
      categoriesEnabled: catCounts.enabled || 0,
    },
    preferences: {
      strictEnglishOnly: getSetting('strict_english_only', 'false') === 'true',
      hideKidsDefault: getSetting('hide_kids_default', 'false') === 'true',
    },
    lastIptvSync: Number(getSetting('last_iptv_sync', '0')) || null,
    lastTmdbSync: Number(getSetting('last_tmdb_sync', '0')) || null,
    sync: {
      iptv: syncState.iptv,
      tmdb: {
        running: tmdbState.running,
        phase: tmdbState.phase,
        progress: tmdbState.progress,
        total: tmdbState.total,
        matched: tmdbState.matched,
        message: tmdbState.message,
        lastError: tmdbState.lastError,
      },
    },
  });
});

// --- Curated Home Shelves ---
app.get('/api/home', (req, res) => {
  const mediaType = ['all', 'movie', 'series'].includes(req.query.type) ? req.query.type : 'all';
  res.json(getHomeShelves({ mediaType }));
});

// --- True Crime Tab ---
app.get('/api/true-crime', (req, res) => {
  res.json(getTrueCrimeHome());
});

// --- Full Browse / Search / Filter ---
app.get('/api/browse', (req, res) => {
  res.json(browseCatalog(req.query));
});

app.get('/api/genres', (req, res) => {
  res.json({ genres: getAllGenres() });
});

// --- Tonight's Pick Roulette ---
app.get('/api/pick', (req, res) => {
  const excludeIds = String(req.query.exclude || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  const picks = pickTonightsWatch({
    type: req.query.type || 'all',
    mood: req.query.mood || 'any',
    minRating: Number(req.query.minRating || 7.2),
    only4k: req.query.only4k === 'true',
    onlyIndie: req.query.onlyIndie === 'true',
    excludeIds,
    count: Math.min(6, Math.max(1, Number(req.query.count || 3))),
  });
  res.json({ picks });
});

// --- Title Detail (+ On-Demand TMDB Deep Enrichment) ---
app.get('/api/titles/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid title ID' });
  }
  let row = getTitleDetailRow(id);
  if (!row) {
    return res.status(404).json({ error: 'Title not found' });
  }

  // Trigger deep on-demand TMDB fetch if TMDB key is configured & not deeply enriched yet
  const { tmdbApiKey } = getProviderConfig();
  if (tmdbApiKey && row.tmdb_enriched < 2 && req.query.skipEnrich !== 'true') {
    await enrichTitleDeepOnDemand(row);
    row = getTitleDetailRow(id);
  }

  const title = serializeTitle(row, true);
  title.sources = getTitleSources(id);
  title.similar = getSimilarInCatalog(row, 10);

  res.json({ title });
});

// --- Watchlist / Watched / Dismissed ---
app.post('/api/titles/:id/list', (req, res) => {
  const id = Number(req.params.id);
  const titleRow = db.prepare('SELECT id, canonical_key FROM titles WHERE id = ?').get(id);
  if (!titleRow) return res.status(404).json({ error: 'Title not found' });

  const existing = db
    .prepare('SELECT * FROM user_lists WHERE canonical_key = ?')
    .get(titleRow.canonical_key) || {
    in_watchlist: 0,
    watched: 0,
    dismissed: 0,
    user_rating: null,
    notes: '',
  };

  const body = req.body || {};
  let inWatchlist = body.inWatchlist !== undefined ? (body.inWatchlist ? 1 : 0) : existing.in_watchlist;
  let watched = body.watched !== undefined ? (body.watched ? 1 : 0) : existing.watched;
  let dismissed = body.dismissed !== undefined ? (body.dismissed ? 1 : 0) : existing.dismissed;
  const userRating = body.userRating !== undefined ? body.userRating : existing.user_rating;
  const notes = body.notes !== undefined ? String(body.notes) : existing.notes;

  // Sensible state transitions
  if (body.watched === true) {
    inWatchlist = 0;
    dismissed = 0;
  }
  if (body.inWatchlist === true) {
    dismissed = 0;
  }
  if (body.dismissed === true) {
    inWatchlist = 0;
  }

  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT INTO user_lists (canonical_key, in_watchlist, watched, dismissed, user_rating, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(canonical_key) DO UPDATE SET
      in_watchlist = excluded.in_watchlist,
      watched = excluded.watched,
      dismissed = excluded.dismissed,
      user_rating = excluded.user_rating,
      notes = excluded.notes,
      updated_at = excluded.updated_at
  `).run(titleRow.canonical_key, inWatchlist, watched, dismissed, userRating, notes, now);

  res.json({
    ok: true,
    state: {
      inWatchlist: Boolean(inWatchlist),
      watched: Boolean(watched),
      dismissed: Boolean(dismissed),
      userRating,
      notes,
    },
  });
});

// --- Categories Management ---
app.get('/api/categories', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM categories ORDER BY media_type ASC, enabled DESC, is_english_default DESC, clean_name ASC')
    .all()
    .map((c) => ({
      id: c.id,
      mediaType: c.media_type,
      providerId: c.provider_id,
      name: c.name,
      cleanName: c.clean_name,
      isEnglishDefault: Boolean(c.is_english_default),
      enabled: Boolean(c.enabled),
      itemCount: c.item_count,
    }));
  res.json({ categories: rows });
});

app.post('/api/categories', (req, res) => {
  const { enabledIds, resetDefaults } = req.body || {};
  db.exec('BEGIN');
  try {
    if (resetDefaults) {
      db.exec('UPDATE categories SET enabled = is_english_default');
    } else if (Array.isArray(enabledIds)) {
      db.exec('UPDATE categories SET enabled = 0');
      const stmt = db.prepare('UPDATE categories SET enabled = 1 WHERE id = ?');
      for (const id of enabledIds) {
        stmt.run(String(id));
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: err.message });
  }
  const enabledCount = db.prepare('SELECT COUNT(*) AS c FROM categories WHERE enabled = 1').get().c;
  res.json({ ok: true, enabledCount });
});

app.post('/api/categories/refresh', async (req, res) => {
  try {
    const result = await syncCategories();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Settings ---
app.get('/api/settings', (req, res) => {
  const cfg = getProviderConfig();
  const maskedKey = cfg.tmdbApiKey
    ? `${cfg.tmdbApiKey.slice(0, 4)}••••••••${cfg.tmdbApiKey.slice(-4)}`
    : '';
  res.json({
    iptvBaseUrl: cfg.baseUrl,
    iptvUsername: cfg.username,
    hasIptvPassword: Boolean(cfg.password),
    hasTmdbKey: Boolean(cfg.tmdbApiKey),
    tmdbKeyPreview: maskedKey,
    strictEnglishOnly: getSetting('strict_english_only', 'false') === 'true',
    hideKidsDefault: getSetting('hide_kids_default', 'false') === 'true',
  });
});

app.post('/api/settings', async (req, res) => {
  try {
    const body = req.body || {};
    if (body.iptvBaseUrl !== undefined) {
      setSetting('iptv_base_url', String(body.iptvBaseUrl).trim().replace(/\/+$/, ''));
    }
    if (body.iptvUsername !== undefined) {
      setSetting('iptv_username', String(body.iptvUsername).trim());
    }
    if (body.iptvPassword !== undefined && String(body.iptvPassword).trim() !== '') {
      setSetting('iptv_password', String(body.iptvPassword).trim());
    }
    if (body.strictEnglishOnly !== undefined) {
      setSetting('strict_english_only', body.strictEnglishOnly ? 'true' : 'false');
    }
    if (body.hideKidsDefault !== undefined) {
      setSetting('hide_kids_default', body.hideKidsDefault ? 'true' : 'false');
    }
    if (body.tmdbApiKey !== undefined) {
      const key = String(body.tmdbApiKey).trim();
      if (key) {
        const valid = await testTmdbKey(key);
        if (!valid) {
          return res.status(400).json({ error: 'TMDB API key check failed. Please verify the key.' });
        }
      }
      setSetting('tmdb_api_key', key);
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Sync Triggers ---
app.post('/api/sync/iptv', (req, res) => {
  if (syncState.iptv.running) {
    return res.json({ started: false, alreadyRunning: true });
  }
  const refreshCategories = req.body?.refreshCategories !== false;
  syncIptvCatalog({ refreshCategories })
    .then(() => {
      const { tmdbApiKey } = getProviderConfig();
      if (tmdbApiKey && !tmdbState.running) {
        syncTmdbCuratedLists({ runBackgroundTail: true, tailLimit: 500 }).catch((e) =>
          console.warn('Post-IPTV TMDB sync error:', e.message)
        );
      }
    })
    .catch((err) => console.error('IPTV sync failed:', err.message));

  res.json({ started: true });
});

app.post('/api/sync/tmdb', (req, res) => {
  const { tmdbApiKey } = getProviderConfig();
  if (!tmdbApiKey) {
    return res.status(400).json({ error: 'No TMDB API key configured. Add one in Settings first.' });
  }
  if (tmdbState.running) {
    return res.json({ started: false, alreadyRunning: true });
  }
  const tailLimit = Math.min(5000, Math.max(0, Number(req.body?.tailLimit ?? 800)));
  syncTmdbCuratedLists({ runBackgroundTail: tailLimit > 0, tailLimit }).catch((err) =>
    console.error('TMDB sync failed:', err.message)
  );
  res.json({ started: true });
});

app.post('/api/sync/tmdb/cancel', (req, res) => {
  tmdbState.cancelRequested = true;
  res.json({ ok: true });
});

app.post('/api/sync/indie', (req, res) => {
  const { tmdbApiKey } = getProviderConfig();
  if (!tmdbApiKey) {
    return res.status(400).json({ error: 'No TMDB API key configured. Add one in Settings first.' });
  }
  if (tmdbState.running) {
    return res.json({ started: false, alreadyRunning: true });
  }
  syncTmdbIndieGems().catch((err) => console.error('Indie sync failed:', err.message));
  res.json({ started: true });
});

// --- Serve Built Frontend in Production ---
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API route not found' });
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(CONFIG.port, '0.0.0.0', () => {
  console.log(`ReelGuide server running at http://localhost:${CONFIG.port}`);
});
