import { db, getProviderConfig, setSetting, computeScores } from './db.js';
import {
  classifyCategory,
  cleanStreamTitle,
  extractQualityTags,
  inferGenresFromCategory,
  normalizeTitleKey,
} from './categoryClassifier.js';

export const syncState = {
  iptv: {
    running: false,
    phase: 'idle',
    progress: 0,
    total: 0,
    message: '',
    lastError: null,
    startedAt: null,
    finishedAt: null,
  },
};

async function xtreamFetch(action, extraParams = {}, timeoutMs = 90000) {
  const { baseUrl, username, password } = getProviderConfig();
  if (!baseUrl || !username || !password) {
    throw new Error('IPTV credentials are not configured. Set IPTV_BASE_URL, IPTV_USERNAME, and IPTV_PASSWORD.');
  }
  const url = new URL('/player_api.php', baseUrl);
  url.searchParams.set('username', username);
  url.searchParams.set('password', password);
  url.searchParams.set('action', action);
  for (const [k, v] of Object.entries(extraParams)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'ReelGuide/1.0',
          Accept: 'application/json, */*',
        },
      });
      if ([429, 502, 503, 504].includes(res.status) && attempt < 2) {
        await new Promise((r) => setTimeout(r, (attempt + 1) * 2500));
        continue;
      }
      if (!res.ok) {
        throw new Error(
          res.status === 403
            ? `IPTV provider temporarily returned 403 Forbidden for ${action} (usually a brief rate limit — wait 1–2 minutes and try again).`
            : `IPTV API ${action} failed with HTTP ${res.status}`
        );
      }
      const text = await res.text();
      if (!text || !text.trim()) return [];
      const data = JSON.parse(text);
      return Array.isArray(data) ? data : [];
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

export async function syncCategories() {
  const vodCats = await xtreamFetch('get_vod_categories', {}, 30000);
  await new Promise((r) => setTimeout(r, 400));
  const seriesCats = await xtreamFetch('get_series_categories', {}, 30000);

  const existingEnabled = new Map();
  for (const row of db.prepare('SELECT id, enabled FROM categories').all()) {
    existingEnabled.set(row.id, row.enabled);
  }

  const upsert = db.prepare(`
    INSERT INTO categories (id, media_type, provider_id, name, clean_name, is_english_default, enabled, item_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT item_count FROM categories WHERE id = ?), 0))
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      clean_name = excluded.clean_name,
      is_english_default = excluded.is_english_default,
      enabled = excluded.enabled
  `);

  db.exec('BEGIN');
  try {
    for (const [mediaType, list] of [
      ['movie', vodCats],
      ['series', seriesCats],
    ]) {
      for (const cat of list) {
        const providerId = String(cat.category_id);
        const id = `${mediaType}:${providerId}`;
        const { cleanName, isEnglishDefault } = classifyCategory(mediaType, cat.category_name);
        const enabled = existingEnabled.has(id)
          ? existingEnabled.get(id)
          : isEnglishDefault
            ? 1
            : 0;
        upsert.run(id, mediaType, providerId, cat.category_name, cleanName, isEnglishDefault ? 1 : 0, enabled, id);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    vodTotal: vodCats.length,
    seriesTotal: seriesCats.length,
    enabledCount: db.prepare('SELECT COUNT(*) AS c FROM categories WHERE enabled = 1').get().c,
  };
}

function parseRating(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n > 10) return Number((n / 10).toFixed(2));
  return Number(n.toFixed(2));
}

function parseTimestamp(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n > 2051222400) return 0;
  return Math.floor(n);
}

function parseTmdbId(val) {
  if (val === null || val === undefined) return null;
  const n = Number(String(val).trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseSeriesGenres(genreStr = '') {
  if (!genreStr) return [];
  return genreStr
    .split(/[/,|]+/)
    .map((g) => g.trim())
    .filter(Boolean);
}

function pickBackdrop(backdropPath) {
  if (!backdropPath) return null;
  if (Array.isArray(backdropPath)) {
    return backdropPath.find((u) => typeof u === 'string' && u.startsWith('http')) || null;
  }
  if (typeof backdropPath === 'string' && backdropPath.startsWith('http')) return backdropPath;
  return null;
}

function sanitizeImageUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return null;
  return trimmed;
}

/**
 * Uses Xtream Codes bulk endpoints (only 4 API calls total: vod_categories, series_categories,
 * get_vod_streams, get_series) and filters in-memory to enabled English categories.
 * Avoids hitting per-minute request rate limits on IPTV panels!
 */
export async function syncIptvCatalog({ refreshCategories = true } = {}) {
  if (syncState.iptv.running) {
    return { alreadyRunning: true };
  }

  syncState.iptv = {
    running: true,
    phase: 'categories',
    progress: 0,
    total: 4,
    message: 'Fetching IPTV categories...',
    lastError: null,
    startedAt: Date.now(),
    finishedAt: null,
  };

  try {
    const existingCatCount = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
    if (refreshCategories || existingCatCount === 0) {
      await syncCategories();
    }
    syncState.iptv.progress = 1;

    const allCats = db.prepare('SELECT * FROM categories').all();
    const enabledMovieCats = new Map();
    const enabledSeriesCats = new Map();
    for (const c of allCats) {
      if (!c.enabled) continue;
      if (c.media_type === 'movie') enabledMovieCats.set(c.provider_id, c);
      else enabledSeriesCats.set(c.provider_id, c);
    }

    syncState.iptv.phase = 'fetching';
    syncState.iptv.message = 'Downloading VOD movies catalog (1 bulk request)...';
    await new Promise((r) => setTimeout(r, 400));
    const allVodStreams = enabledMovieCats.size > 0 ? await xtreamFetch('get_vod_streams', {}, 120000) : [];
    syncState.iptv.progress = 2;

    syncState.iptv.message = 'Downloading TV series catalog (1 bulk request)...';
    await new Promise((r) => setTimeout(r, 500));
    const allSeriesStreams = enabledSeriesCats.size > 0 ? await xtreamFetch('get_series', {}, 120000) : [];
    syncState.iptv.progress = 3;

    syncState.iptv.phase = 'merging';
    syncState.iptv.message = 'Filtering to English categories & deduplicating...';

    // Preserve existing TMDB enrichment across IPTV re-syncs
    const existingEnriched = new Map();
    for (const row of db
      .prepare(
        `SELECT canonical_key, tmdb_id, title, original_title, year, release_date, overview, tagline,
                poster_url, backdrop_url, trailer_key, genres_json, cast_json, director, runtime,
                seasons_count, episodes_count, status, original_language, tmdb_rating, tmdb_votes,
                tmdb_popularity, is_trending, trending_rank, tmdb_enriched, recommendations_json,
                is_indie, indie_tags_json
         FROM titles WHERE tmdb_enriched > 0 OR is_indie = 1`
      )
      .all()) {
      existingEnriched.set(row.canonical_key, row);
    }

    const mergedMap = new Map();
    const categoryCounts = new Map();

    const processItems = (mediaType, items, enabledMap) => {
      for (const item of items) {
        if (item.is_adult === 1 || item.is_adult === '1') continue;
        const catIdStr = String(item.category_id ?? '');
        const cat = enabledMap.get(catIdStr);
        if (!cat) continue;

        categoryCounts.set(cat.id, (categoryCounts.get(cat.id) || 0) + 1);

        const rawName = String(item.name || '').trim();
        if (!rawName) continue;

        const { isKids: catIsKids } = classifyCategory(mediaType, cat.name);
        const catGenres = inferGenresFromCategory(cat.clean_name);

        const tmdbId = parseTmdbId(item.tmdb);
        const { title: cleanedTitle, year: parsedYear } = cleanStreamTitle(rawName);
        const releaseDate = item.releaseDate || item.release_date || null;
        const yearFromDate =
          releaseDate && /^\d{4}/.test(String(releaseDate)) ? Number(String(releaseDate).slice(0, 4)) : null;
        const year = yearFromDate || parsedYear || null;

        const canonicalKey = tmdbId
          ? `${mediaType}:tmdb:${tmdbId}`
          : `${mediaType}:norm:${normalizeTitleKey(cleanedTitle)}:${year || '0'}`;

        const qualityTags = extractQualityTags(cat.name, rawName);
        const addedAt = parseTimestamp(mediaType === 'movie' ? item.added : item.last_modified);
        const providerRating = parseRating(item.rating);
        const poster = sanitizeImageUrl(mediaType === 'movie' ? item.stream_icon : item.cover);
        const backdrop = pickBackdrop(item.backdrop_path);
        const trailerKey = (item.trailer || item.youtube_trailer || '').trim() || null;
        const providerGenres = mediaType === 'series' ? parseSeriesGenres(item.genre) : catGenres;
        const providerStreamId = String(mediaType === 'movie' ? item.stream_id : item.series_id);

        let entry = mergedMap.get(canonicalKey);
        if (!entry) {
          entry = {
            canonical_key: canonicalKey,
            media_type: mediaType,
            tmdb_id: tmdbId,
            title: cleanedTitle,
            year,
            release_date: releaseDate,
            overview: item.plot ? String(item.plot).trim() : null,
            poster_url: poster,
            backdrop_url: backdrop,
            trailer_key: trailerKey,
            genres: new Set([...providerGenres, ...catGenres]),
            cast_raw: item.cast ? String(item.cast).trim() : null,
            director: item.director ? String(item.director).trim() : null,
            provider_rating: providerRating,
            is_4k: qualityTags.includes('4K') ? 1 : 0,
            is_dolby:
              qualityTags.includes('Dolby Vision') ||
              qualityTags.includes('Dolby Audio') ||
              qualityTags.includes('HDR')
                ? 1
                : 0,
            is_kids: catIsKids ? 1 : 0,
            added_at: addedAt,
            sources: [],
            sourceKeys: new Set(),
          };
          mergedMap.set(canonicalKey, entry);
        } else {
          if (!entry.year && year) entry.year = year;
          if (!entry.release_date && releaseDate) entry.release_date = releaseDate;
          if (!entry.overview && item.plot) entry.overview = String(item.plot).trim();
          if (
            poster &&
            (!entry.poster_url || (poster.includes('image.tmdb.org') && !entry.poster_url.includes('image.tmdb.org')))
          ) {
            entry.poster_url = poster;
          }
          if (!entry.backdrop_url && backdrop) entry.backdrop_url = backdrop;
          if (!entry.trailer_key && trailerKey) entry.trailer_key = trailerKey;
          if (!entry.director && item.director) entry.director = String(item.director).trim();
          if (!entry.cast_raw && item.cast) entry.cast_raw = String(item.cast).trim();
          if (providerRating > entry.provider_rating) entry.provider_rating = providerRating;
          if (addedAt > entry.added_at) entry.added_at = addedAt;
          if (qualityTags.includes('4K')) entry.is_4k = 1;
          if (
            qualityTags.includes('Dolby Vision') ||
            qualityTags.includes('Dolby Audio') ||
            qualityTags.includes('HDR')
          ) {
            entry.is_dolby = 1;
          }
          if (!catIsKids) entry.is_kids = 0;
          for (const g of [...providerGenres, ...catGenres]) entry.genres.add(g);
        }

        const srcDedupe = `${providerStreamId}:${cat.provider_id}`;
        if (!entry.sourceKeys.has(srcDedupe)) {
          entry.sourceKeys.add(srcDedupe);
          entry.sources.push({
            media_type: mediaType,
            provider_stream_id: providerStreamId,
            raw_name: rawName,
            category_id: cat.provider_id,
            category_name: cat.name,
            quality_tags: JSON.stringify(qualityTags),
            added_at: addedAt,
          });
        }
      }
    };

    processItems('movie', allVodStreams, enabledMovieCats);
    processItems('series', allSeriesStreams, enabledSeriesCats);

    // Atomic database update
    const now = Math.floor(Date.now() / 1000);
    db.exec('BEGIN');
    try {
      const updateCatCount = db.prepare('UPDATE categories SET item_count = ? WHERE id = ?');
      for (const [catId, count] of categoryCounts.entries()) {
        updateCatCount.run(count, catId);
      }

      db.exec('DELETE FROM iptv_sources');

      const activeKeys = new Set(mergedMap.keys());
      const deleteTitle = db.prepare('DELETE FROM titles WHERE canonical_key = ?');
      for (const row of db.prepare('SELECT canonical_key FROM titles').all()) {
        if (!activeKeys.has(row.canonical_key)) {
          deleteTitle.run(row.canonical_key);
        }
      }

      const upsertTitle = db.prepare(`
        INSERT INTO titles (
          canonical_key, media_type, tmdb_id, title, original_title, year, release_date,
          overview, tagline, poster_url, backdrop_url, trailer_key, genres_json, cast_json,
          director, runtime, seasons_count, episodes_count, status, original_language,
          provider_rating, tmdb_rating, tmdb_votes, tmdb_popularity, effective_rating,
          quality_score, is_trending, trending_rank, is_4k, is_dolby, is_kids, added_at,
          tmdb_enriched, recommendations_json, source_count, updated_at, is_indie, indie_tags_json
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?
        )
        ON CONFLICT(canonical_key) DO UPDATE SET
          tmdb_id = COALESCE(excluded.tmdb_id, titles.tmdb_id),
          title = CASE WHEN titles.tmdb_enriched > 0 THEN titles.title ELSE excluded.title END,
          year = COALESCE(titles.year, excluded.year),
          release_date = COALESCE(titles.release_date, excluded.release_date),
          overview = COALESCE(NULLIF(titles.overview, ''), excluded.overview),
          poster_url = CASE WHEN titles.tmdb_enriched > 0 AND titles.poster_url IS NOT NULL THEN titles.poster_url ELSE COALESCE(excluded.poster_url, titles.poster_url) END,
          backdrop_url = COALESCE(titles.backdrop_url, excluded.backdrop_url),
          trailer_key = COALESCE(titles.trailer_key, excluded.trailer_key),
          genres_json = CASE WHEN titles.tmdb_enriched > 0 AND titles.genres_json != '[]' THEN titles.genres_json ELSE excluded.genres_json END,
          provider_rating = excluded.provider_rating,
          effective_rating = excluded.effective_rating,
          quality_score = excluded.quality_score,
          is_4k = excluded.is_4k,
          is_dolby = excluded.is_dolby,
          is_kids = excluded.is_kids,
          added_at = excluded.added_at,
          source_count = excluded.source_count,
          updated_at = excluded.updated_at
        RETURNING id
      `);

      const insertSource = db.prepare(`
        INSERT OR IGNORE INTO iptv_sources (
          title_id, media_type, provider_stream_id, raw_name, category_id, category_name, quality_tags, added_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const entry of mergedMap.values()) {
        const prev = existingEnriched.get(entry.canonical_key);
        const castJson =
          prev?.cast_json && prev.cast_json !== '[]'
            ? prev.cast_json
            : entry.cast_raw
              ? JSON.stringify(
                  entry.cast_raw
                    .split(',')
                    .map((n) => n.trim())
                    .filter(Boolean)
                    .slice(0, 10)
                    .map((name) => ({ name }))
                )
              : '[]';

        const scores = computeScores({
          providerRating: entry.provider_rating,
          tmdbRating: prev?.tmdb_rating ?? null,
          tmdbVotes: prev?.tmdb_votes ?? 0,
          tmdbPopularity: prev?.tmdb_popularity ?? 0,
          isTrending: prev?.is_trending ?? 0,
          sourceCount: entry.sources.length,
          is4k: entry.is_4k,
        });

        const genresJson =
          prev?.genres_json && prev.genres_json !== '[]'
            ? prev.genres_json
            : JSON.stringify([...entry.genres]);

        const row = upsertTitle.get(
          entry.canonical_key,
          entry.media_type,
          entry.tmdb_id,
          prev?.title || entry.title,
          prev?.original_title || null,
          prev?.year || entry.year,
          prev?.release_date || entry.release_date,
          prev?.overview || entry.overview,
          prev?.tagline || null,
          prev?.poster_url || entry.poster_url,
          prev?.backdrop_url || entry.backdrop_url,
          prev?.trailer_key || entry.trailer_key,
          genresJson,
          castJson,
          prev?.director || entry.director,
          prev?.runtime || null,
          prev?.seasons_count || null,
          prev?.episodes_count || null,
          prev?.status || null,
          prev?.original_language || null,
          entry.provider_rating,
          prev?.tmdb_rating ?? null,
          prev?.tmdb_votes ?? 0,
          prev?.tmdb_popularity ?? 0,
          scores.effectiveRating,
          scores.qualityScore,
          prev?.is_trending ?? 0,
          prev?.trending_rank ?? null,
          entry.is_4k,
          entry.is_dolby,
          entry.is_kids,
          entry.added_at,
          prev?.tmdb_enriched ?? 0,
          prev?.recommendations_json || '[]',
          entry.sources.length,
          now,
          prev?.is_indie ?? 0,
          prev?.indie_tags_json || '[]'
        );

        for (const src of entry.sources) {
          insertSource.run(
            row.id,
            src.media_type,
            src.provider_stream_id,
            src.raw_name,
            src.category_id,
            src.category_name,
            src.quality_tags,
            src.added_at
          );
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    setSetting('last_iptv_sync', String(Date.now()));
    const stats = {
      titlesTotal: mergedMap.size,
      moviesCount: [...mergedMap.values()].filter((t) => t.media_type === 'movie').length,
      seriesCount: [...mergedMap.values()].filter((t) => t.media_type === 'series').length,
      sourcesTotal: db.prepare('SELECT COUNT(*) AS c FROM iptv_sources').get().c,
    };

    syncState.iptv = {
      running: false,
      phase: 'done',
      progress: 4,
      total: 4,
      message: `Synced ${stats.moviesCount.toLocaleString()} movies & ${stats.seriesCount.toLocaleString()} series (${stats.sourcesTotal.toLocaleString()} IPTV entries).`,
      lastError: null,
      startedAt: syncState.iptv.startedAt,
      finishedAt: Date.now(),
    };

    return stats;
  } catch (err) {
    syncState.iptv = {
      ...syncState.iptv,
      running: false,
      phase: 'error',
      lastError: err.message,
      message: `Sync failed: ${err.message}`,
      finishedAt: Date.now(),
    };
    throw err;
  }
}
