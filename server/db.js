import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CONFIG } from './env.js';

fs.mkdirSync(CONFIG.dataDir, { recursive: true });
const dbPath = path.join(CONFIG.dataDir, 'watchguide.db');

export const db = new DatabaseSync(dbPath);

// Performance and reliability pragmas
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA temp_store = MEMORY;
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    media_type TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    name TEXT NOT NULL,
    clean_name TEXT NOT NULL,
    is_english_default INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 0,
    item_count INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS titles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    canonical_key TEXT UNIQUE NOT NULL,
    media_type TEXT NOT NULL,
    tmdb_id INTEGER,
    title TEXT NOT NULL,
    original_title TEXT,
    year INTEGER,
    release_date TEXT,
    overview TEXT,
    tagline TEXT,
    poster_url TEXT,
    backdrop_url TEXT,
    trailer_key TEXT,
    genres_json TEXT NOT NULL DEFAULT '[]',
    cast_json TEXT NOT NULL DEFAULT '[]',
    director TEXT,
    runtime INTEGER,
    seasons_count INTEGER,
    episodes_count INTEGER,
    status TEXT,
    original_language TEXT,
    provider_rating REAL DEFAULT 0,
    tmdb_rating REAL,
    tmdb_votes INTEGER DEFAULT 0,
    tmdb_popularity REAL DEFAULT 0,
    effective_rating REAL DEFAULT 0,
    quality_score REAL DEFAULT 0,
    is_trending INTEGER DEFAULT 0,
    trending_rank INTEGER,
    is_4k INTEGER DEFAULT 0,
    is_dolby INTEGER DEFAULT 0,
    is_kids INTEGER DEFAULT 0,
    added_at INTEGER DEFAULT 0,
    tmdb_enriched INTEGER DEFAULT 0,
    recommendations_json TEXT NOT NULL DEFAULT '[]',
    source_count INTEGER DEFAULT 1,
    updated_at INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS iptv_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_id INTEGER NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
    media_type TEXT NOT NULL,
    provider_stream_id TEXT NOT NULL,
    raw_name TEXT NOT NULL,
    category_id TEXT NOT NULL,
    category_name TEXT NOT NULL,
    quality_tags TEXT NOT NULL DEFAULT '[]',
    added_at INTEGER DEFAULT 0,
    UNIQUE(media_type, provider_stream_id, category_id)
  );

  CREATE TABLE IF NOT EXISTS user_lists (
    canonical_key TEXT PRIMARY KEY,
    in_watchlist INTEGER NOT NULL DEFAULT 0,
    watched INTEGER NOT NULL DEFAULT 0,
    dismissed INTEGER NOT NULL DEFAULT 0,
    user_rating INTEGER,
    notes TEXT,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_titles_media_type ON titles(media_type);
  CREATE INDEX IF NOT EXISTS idx_titles_tmdb ON titles(media_type, tmdb_id);
  CREATE INDEX IF NOT EXISTS idx_titles_quality ON titles(quality_score DESC);
  CREATE INDEX IF NOT EXISTS idx_titles_rating ON titles(effective_rating DESC);
  CREATE INDEX IF NOT EXISTS idx_titles_popularity ON titles(tmdb_popularity DESC);
  CREATE INDEX IF NOT EXISTS idx_titles_added ON titles(added_at DESC);
  CREATE INDEX IF NOT EXISTS idx_titles_year ON titles(year DESC);
  CREATE INDEX IF NOT EXISTS idx_titles_trending ON titles(is_trending DESC, trending_rank ASC);
  CREATE INDEX IF NOT EXISTS idx_titles_enriched ON titles(tmdb_enriched, provider_rating DESC);
  CREATE INDEX IF NOT EXISTS idx_titles_lang ON titles(original_language);
  CREATE INDEX IF NOT EXISTS idx_sources_title ON iptv_sources(title_id);
  CREATE INDEX IF NOT EXISTS idx_sources_category ON iptv_sources(category_id);
`);

// Safe additive migrations for existing databases
const titleCols = new Set(db.prepare('PRAGMA table_info(titles)').all().map((c) => c.name));
if (!titleCols.has('is_indie')) {
  db.exec('ALTER TABLE titles ADD COLUMN is_indie INTEGER DEFAULT 0');
}
if (!titleCols.has('indie_tags_json')) {
  db.exec("ALTER TABLE titles ADD COLUMN indie_tags_json TEXT NOT NULL DEFAULT '[]'");
}
db.exec('CREATE INDEX IF NOT EXISTS idx_titles_indie ON titles(is_indie DESC, quality_score DESC)');

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (row && row.value !== undefined) return row.value;
  return fallback;
}

export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value ?? ''));
}

// Seed default settings from .env if missing
export function initSettingsFromEnv() {
  const pairs = [
    ['iptv_base_url', CONFIG.iptvBaseUrl],
    ['iptv_username', CONFIG.iptvUsername],
    ['iptv_password', CONFIG.iptvPassword],
    ['tmdb_api_key', CONFIG.tmdbApiKey],
    ['strict_english_only', 'false'],
    ['hide_kids_default', 'false'],
  ];
  for (const [key, val] of pairs) {
    const existing = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!existing) {
      setSetting(key, val);
    } else if (key === 'tmdb_api_key' && !existing.value && val) {
      setSetting(key, val);
    }
  }
}

initSettingsFromEnv();

export function getProviderConfig() {
  return {
    baseUrl: getSetting('iptv_base_url', CONFIG.iptvBaseUrl).replace(/\/+$/, ''),
    username: getSetting('iptv_username', CONFIG.iptvUsername),
    password: getSetting('iptv_password', CONFIG.iptvPassword),
    tmdbApiKey: getSetting('tmdb_api_key', CONFIG.tmdbApiKey).trim(),
  };
}

/**
 * Computes a Bayesian quality score so titles with genuine consensus beat
 * obscure 1-vote 10/10 entries, while still working smoothly before TMDB enrichment.
 */
export function computeScores({
  providerRating,
  tmdbRating,
  tmdbVotes,
  tmdbPopularity,
  isTrending,
  sourceCount = 1,
  is4k = 0,
}) {
  const pRating = Number(providerRating) || 0;
  const tRating = tmdbRating != null && Number(tmdbRating) > 0 ? Number(tmdbRating) : null;
  const votes = Number(tmdbVotes) || 0;
  const pop = Number(tmdbPopularity) || 0;
  const sources = Math.max(1, Number(sourceCount) || 1);

  let effectiveRating = pRating;
  if (tRating !== null && votes >= 15) {
    effectiveRating = tRating;
  } else if (tRating !== null && pRating <= 0) {
    effectiveRating = tRating;
  } else if (tRating !== null && votes > 0) {
    effectiveRating = (tRating * votes + pRating * 10) / (votes + 10);
  } else if (pRating >= 9.0 && votes === 0 && tRating === null) {
    // Unverified provider-only ratings >= 9.0 are overwhelmingly 1-vote flukes on TMDB.
    // Keyed on the absence of real TMDB votes rather than source_count: multi-category
    // IPTV duplication inflates source_count, so counting categories proved nothing.
    effectiveRating = Number((6.8 + (pRating - 9.0) * 0.4).toFixed(2));
  }

  // Bayesian average: prior mean 6.3, minimum vote weight 180
  const C = 6.3;
  const m = 180;
  let bayesian;
  if (tRating !== null && votes > 0) {
    bayesian = (votes / (votes + m)) * tRating + (m / (votes + m)) * C;
  } else if (effectiveRating > 0) {
    // Provider-only score: multi-category presence (e.g., 4K + Top Movies + Genre) is a strong real-world popularity signal!
    // Unverified: high provider rating with no TMDB votes backing it.
    const unverified = pRating >= 9.0 && votes === 0;
    const suspiciousPenalty = unverified ? -1.4 : 0;
    // Category duplication is a weak popularity signal, not a truth signal, so cap
    // confidence much lower when nothing outside the provider corroborates the rating.
    const confidence = unverified
      ? Math.min(0.45, 0.25 + sources * 0.05)
      : Math.min(0.85, 0.35 + sources * 0.14);
    bayesian = confidence * effectiveRating + (1 - confidence) * C + suspiciousPenalty;
  } else {
    bayesian = 0;
  }

  // Subtle boosts for genuine popularity, multi-copy IPTV prominence, 4K availability & trending
  const popBonus = pop > 0 ? Math.min(0.75, Math.log10(pop + 1) * 0.28) : 0;
  const sourceBonus = votes === 0 ? Math.min(0.75, (sources - 1) * 0.22) : Math.min(0.2, (sources - 1) * 0.05);
  const fourKBonus = is4k && votes === 0 ? 0.12 : 0;
  const trendBonus = isTrending ? 0.45 : 0;
  const qualityScore =
    bayesian > 0 ? Number((bayesian + popBonus + sourceBonus + fourKBonus + trendBonus).toFixed(4)) : 0;

  return {
    effectiveRating: Number(effectiveRating.toFixed(2)),
    qualityScore,
  };
}
