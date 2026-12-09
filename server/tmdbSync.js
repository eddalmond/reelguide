import { db, getProviderConfig, setSetting, computeScores } from './db.js';

const TMDB_API_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_POSTER = 'https://image.tmdb.org/t/p/w500';
const TMDB_IMG_BACKDROP = 'https://image.tmdb.org/t/p/w1280';
const TMDB_IMG_PROFILE = 'https://image.tmdb.org/t/p/w185';

// Verified TMDB company IDs for acclaimed independent, British, & festival-circuit cinema
export const INDIE_COMPANY_MAP = new Map([
  [41077, 'A24'],
  [90733, 'NEON'],
  [204957, 'MUBI'],
  [6705, 'Film4'],
  [288, 'BBC Film'],
  [7281, 'BFI'],
  [28323, 'BFI'],
  [124380, 'BFI'],
  [12180, 'Warp Films'],
  [2690, 'Screen Yorkshire'],
  [3353, 'Element Pictures'],
  [7217, 'See-Saw Films'],
  [215182, 'See-Saw Films'],
  [11752, 'Number 9 Films'],
  [11895, 'Curzon Artificial Eye'],
  [182698, 'Curzon Artificial Eye'],
  [154322, 'Curzon'],
  [8191, 'Dogwoof'],
  [20277, 'Protagonist'],
  [2395, 'HanWay Films'],
  [19638, 'Altitude'],
  [43, 'Searchlight'],
  [127929, 'Searchlight'],
  [10146, 'Focus Features'],
  [307, 'IFC Films'],
  [58, 'Sony Pictures Classics'],
  [1030, 'Magnolia'],
  [19414, 'Bleecker Street'],
  [167986, 'Bleecker Street'],
  [13184, 'Annapurna'],
  [1422, 'Killer Films'],
  [52005, 'Picturehouse'],
]);

// Verified TMDB keyword IDs for indie & festival cinema
export const INDIE_KEYWORD_MAP = new Map([
  [281237, 'Independent Film'],
  [318182, 'Arthouse'],
  [314753, 'Film Festival'],
  [171993, 'Mumblecore'],
  [360004, 'Scottish Indie'],
]);

function safeParseArray(jsonStr) {
  if (!jsonStr) return [];
  try {
    const arr = JSON.parse(jsonStr);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function mergeTags(existingJson, newTags = []) {
  const set = new Set(safeParseArray(existingJson));
  for (const t of newTags) {
    if (t) set.add(t);
  }
  return [...set];
}

function detectIndieFromMovieDetail(data) {
  if (!data) return { isIndie: false, tags: [] };
  const tags = [];
  for (const co of data.production_companies || []) {
    const label = INDIE_COMPANY_MAP.get(co.id);
    if (label && !tags.includes(label)) tags.push(label);
  }
  const kwList = data.keywords?.keywords || data.keywords?.results || [];
  for (const kw of kwList) {
    const label = INDIE_KEYWORD_MAP.get(kw.id);
    if (label && !tags.includes(label)) tags.push(label);
  }
  // Low-budget critically well-received indie heuristic
  const budget = Number(data.budget || 0);
  const votes = Number(data.vote_count || 0);
  const rating = Number(data.vote_average || 0);
  if (budget > 0 && budget <= 12_000_000 && rating >= 6.9 && votes >= 30 && votes <= 4500) {
    if (!tags.includes('Low-Budget Indie')) tags.push('Low-Budget Indie');
  }
  return { isIndie: tags.length > 0, tags };
}

export const tmdbState = {
  running: false,
  phase: 'idle',
  progress: 0,
  total: 0,
  matched: 0,
  message: '',
  lastError: null,
  startedAt: null,
  finishedAt: null,
  cancelRequested: false,
};

function isBearerToken(key) {
  return key.startsWith('eyJ') || key.length > 60;
}

export async function tmdbFetch(endpoint, params = {}, apiKeyOverride = null) {
  const apiKey = (apiKeyOverride ?? getProviderConfig().tmdbApiKey).trim();
  if (!apiKey) {
    throw new Error('TMDB API key is not configured.');
  }

  const url = new URL(`${TMDB_API_BASE}${endpoint}`);
  const headers = { Accept: 'application/json' };
  if (isBearerToken(apiKey)) {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    url.searchParams.set('api_key', apiKey);
  }
  url.searchParams.set('language', 'en-US');
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url.toString(), { headers, signal: controller.signal });
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after') || 2);
        await new Promise((r) => setTimeout(r, Math.min(retryAfter, 5) * 1000));
        continue;
      }
      if (res.status === 404) return null;
      if (res.status === 401) {
        throw new Error('TMDB API key was rejected (401 Unauthorized). Check your v3 API Key or v4 Read Access Token.');
      }
      if (!res.ok) {
        throw new Error(`TMDB ${endpoint} returned HTTP ${res.status}`);
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`TMDB ${endpoint} rate-limited after retries`);
}

export async function testTmdbKey(apiKey) {
  const data = await tmdbFetch('/configuration', {}, apiKey);
  return Boolean(data && data.images);
}

let cachedGenreMaps = null;

async function getGenreMaps() {
  if (cachedGenreMaps) return cachedGenreMaps;
  const [movieGenres, tvGenres] = await Promise.all([
    tmdbFetch('/genre/movie/list'),
    tmdbFetch('/genre/tv/list'),
  ]);
  const movie = new Map((movieGenres?.genres || []).map((g) => [g.id, g.name]));
  const series = new Map((tvGenres?.genres || []).map((g) => [g.id, g.name]));
  cachedGenreMaps = { movie, series };
  return cachedGenreMaps;
}

function pickTrailer(videos) {
  const list = videos?.results || [];
  const yt = list.filter((v) => v.site === 'YouTube' && v.key);
  const officialTrailer = yt.find((v) => v.type === 'Trailer' && v.official);
  if (officialTrailer) return officialTrailer.key;
  const anyTrailer = yt.find((v) => v.type === 'Trailer');
  if (anyTrailer) return anyTrailer.key;
  const teaser = yt.find((v) => v.type === 'Teaser');
  return teaser?.key || yt[0]?.key || null;
}

/**
 * Builds TMDB /discover/movie jobs specifically tailored to independent, British,
 * and film-festival circuit movies (LIFF, BFI London, Sundance, Cannes, A24, Film4, MUBI, etc.)
 */
function buildIndieDiscoveryJobs() {
  const jobs = [];

  // 1. Named Indie & Festival Studio passes (so each match receives its exact studio badge!)
  const studioGroups = [
    { label: 'A24', ids: '41077', pages: 6 },
    { label: 'NEON', ids: '90733', pages: 4 },
    { label: 'MUBI', ids: '204957', pages: 3 },
    { label: 'Film4', ids: '6705', pages: 6 },
    { label: 'BBC Film', ids: '288', pages: 6 },
    { label: 'BFI', ids: '7281|28323|124380', pages: 5 },
    { label: 'Warp & Yorkshire Indie', ids: '12180|2690', pages: 3 },
    { label: 'Element & See-Saw', ids: '3353|7217|215182|11752', pages: 4 },
    { label: 'Curzon / Artificial Eye', ids: '11895|182698|154322|8191|20277|2395|19638', pages: 5 },
    { label: 'Searchlight', ids: '43|127929', pages: 6 },
    { label: 'Focus Features', ids: '10146', pages: 6 },
    { label: 'IFC Films', ids: '307', pages: 6 },
    { label: 'Sony Pictures Classics', ids: '58', pages: 6 },
    { label: 'Magnolia & Bleecker St', ids: '1030|19414|167986|13184|1422|52005', pages: 6 },
  ];

  for (const grp of studioGroups) {
    for (let p = 1; p <= grp.pages; p++) {
      jobs.push({
        mediaType: 'movie',
        endpoint: '/discover/movie',
        indieTag: grp.label,
        params: {
          page: p,
          with_companies: grp.ids,
          with_original_language: 'en',
          'vote_average.gte': 6.5,
          'vote_count.gte': 20,
          sort_by: 'vote_average.desc',
        },
      });
    }
    // Also fetch recent releases (2021+) from top indie studios
    jobs.push({
      mediaType: 'movie',
      endpoint: '/discover/movie',
      indieTag: grp.label,
      params: {
        page: 1,
        with_companies: grp.ids,
        with_original_language: 'en',
        'primary_release_date.gte': '2021-01-01',
        'vote_average.gte': 6.4,
        'vote_count.gte': 15,
        sort_by: 'popularity.desc',
      },
    });
  }

  // 2. TMDB "Independent Film" / "Arthouse" / "Film Festival" / "Mumblecore" Keywords
  for (let p = 1; p <= 10; p++) {
    jobs.push({
      mediaType: 'movie',
      endpoint: '/discover/movie',
      indieTag: 'Independent Film',
      params: {
        page: p,
        with_keywords: '281237|318182|314753|171993',
        with_original_language: 'en',
        'vote_average.gte': 6.6,
        'vote_count.gte': 20,
        'vote_count.lte': 5000,
        sort_by: 'vote_average.desc',
      },
    });
  }
  for (let p = 1; p <= 4; p++) {
    jobs.push({
      mediaType: 'movie',
      endpoint: '/discover/movie',
      indieTag: 'Independent Film',
      params: {
        page: p,
        with_keywords: '281237|318182|314753',
        with_original_language: 'en',
        'primary_release_date.gte': '2018-01-01',
        'vote_average.gte': 6.5,
        'vote_count.gte': 15,
        sort_by: 'popularity.desc',
      },
    });
  }

  // 3. British & Irish Narrative Indie Cinema (LIFF / BFI London circuit sweet spot — excludes concerts, TV specials & broad docs)
  for (let p = 1; p <= 8; p++) {
    jobs.push({
      mediaType: 'movie',
      endpoint: '/discover/movie',
      indieTag: 'British & Irish Indie',
      params: {
        page: p,
        with_origin_country: 'GB|IE',
        with_original_language: 'en',
        'vote_average.gte': 6.8,
        'vote_count.gte': 30,
        'vote_count.lte': 3000,
        without_genres: '10770,10402,99', // exclude TV movies, concert/music films, and generic TV docs (indie docs still match via Dogwoof/Curzon/Film4/BFI)
        sort_by: 'vote_average.desc',
      },
    });
  }

  return jobs;
}

/**
 * Shared runner for intersecting TMDB list/discover jobs with our local IPTV catalog.
 */
async function runTmdbListJobs(jobs, { clearTrending = false, clearIndie = false, phaseLabel = 'curated' } = {}) {
  const genreMaps = await getGenreMaps();

  const localLookup = new Map();
  for (const row of db
    .prepare(
      'SELECT id, media_type, tmdb_id, provider_rating, tmdb_enriched, source_count, is_4k, is_indie, indie_tags_json FROM titles WHERE tmdb_id IS NOT NULL'
    )
    .all()) {
    localLookup.set(`${row.media_type}:${row.tmdb_id}`, row);
  }

  tmdbState.phase = phaseLabel;
  tmdbState.progress = 0;
  tmdbState.total = jobs.length;

  const updates = new Map();
  const CONCURRENCY = 6;
  let cursor = 0;

  async function listWorker() {
    while (cursor < jobs.length && !tmdbState.cancelRequested) {
      const job = jobs[cursor++];
      try {
        const data = await tmdbFetch(job.endpoint, job.params);
        const results = data?.results || [];
        results.forEach((item, idx) => {
          const key = `${job.mediaType}:${item.id}`;
          const local = localLookup.get(key);
          if (!local) return;

          const existing = updates.get(local.id);
          const trendRank = job.isTrending ? job.pageOffset + idx + 1 : existing?.trending_rank ?? null;
          const isTrending = job.isTrending || existing?.is_trending ? 1 : 0;

          const baseTags = existing?.indieTags || (clearIndie ? [] : safeParseArray(local.indie_tags_json));
          const tagSet = new Set(baseTags);
          if (job.indieTag) tagSet.add(job.indieTag);
          const isIndie = job.indieTag || existing?.is_indie || (!clearIndie && local.is_indie) ? 1 : 0;

          const genreMap = job.mediaType === 'movie' ? genreMaps.movie : genreMaps.series;
          const genres = (item.genre_ids || []).map((id) => genreMap.get(id)).filter(Boolean);
          const releaseDate = job.mediaType === 'movie' ? item.release_date : item.first_air_date;
          const year = releaseDate && /^\d{4}/.test(releaseDate) ? Number(releaseDate.slice(0, 4)) : null;

          updates.set(local.id, {
            id: local.id,
            provider_rating: local.provider_rating,
            source_count: local.source_count,
            is_4k: local.is_4k,
            title: job.mediaType === 'movie' ? item.title : item.name,
            original_title: job.mediaType === 'movie' ? item.original_title : item.original_name,
            release_date: releaseDate || null,
            year,
            overview: item.overview || null,
            poster_url: item.poster_path ? `${TMDB_IMG_POSTER}${item.poster_path}` : null,
            backdrop_url: item.backdrop_path ? `${TMDB_IMG_BACKDROP}${item.backdrop_path}` : null,
            genres_json: genres.length ? JSON.stringify(genres) : null,
            original_language: item.original_language || null,
            tmdb_rating: Number(item.vote_average || 0),
            tmdb_votes: Number(item.vote_count || 0),
            tmdb_popularity: Number(item.popularity || 0),
            is_trending: isTrending,
            trending_rank: trendRank,
            is_indie: isIndie,
            indieTags: [...tagSet],
          });
        });
      } catch (err) {
        console.warn(`TMDB list fetch warning (${job.endpoint}):`, err.message);
        if (err.message.includes('401')) throw err;
      }
      tmdbState.progress += 1;
      tmdbState.matched = updates.size;
      tmdbState.message =
        phaseLabel === 'indie'
          ? `Scanning Indie & Festival cinema (${tmdbState.progress}/${tmdbState.total}) — ${updates.size} found in your IPTV`
          : `Cross-matching TMDB lists (${tmdbState.progress}/${tmdbState.total}) — ${updates.size} matched in your IPTV`;
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => listWorker()));

  const now = Math.floor(Date.now() / 1000);
  db.exec('BEGIN');
  try {
    if (clearTrending) {
      db.exec('UPDATE titles SET is_trending = 0, trending_rank = NULL WHERE is_trending = 1');
    }
    if (clearIndie) {
      db.exec("UPDATE titles SET is_indie = 0, indie_tags_json = '[]' WHERE is_indie = 1");
    }

    const stmt = db.prepare(`
      UPDATE titles SET
        title = COALESCE(NULLIF(?, ''), title),
        original_title = COALESCE(?, original_title),
        year = COALESCE(?, year),
        release_date = COALESCE(?, release_date),
        overview = COALESCE(NULLIF(?, ''), overview),
        poster_url = COALESCE(?, poster_url),
        backdrop_url = COALESCE(?, backdrop_url),
        genres_json = COALESCE(?, genres_json),
        original_language = COALESCE(?, original_language),
        tmdb_rating = ?,
        tmdb_votes = ?,
        tmdb_popularity = ?,
        effective_rating = ?,
        quality_score = ?,
        is_trending = MAX(is_trending, ?),
        trending_rank = COALESCE(?, trending_rank),
        is_indie = MAX(is_indie, ?),
        indie_tags_json = ?,
        tmdb_enriched = MAX(tmdb_enriched, 1),
        updated_at = ?
      WHERE id = ?
    `);

    for (const u of updates.values()) {
      const scores = computeScores({
        providerRating: u.provider_rating,
        tmdbRating: u.tmdb_rating,
        tmdbVotes: u.tmdb_votes,
        tmdbPopularity: u.tmdb_popularity,
        isTrending: u.is_trending,
        sourceCount: u.source_count,
        is4k: u.is_4k,
      });
      stmt.run(
        u.title,
        u.original_title,
        u.year,
        u.release_date,
        u.overview,
        u.poster_url,
        u.backdrop_url,
        u.genres_json,
        u.original_language,
        u.tmdb_rating,
        u.tmdb_votes,
        u.tmdb_popularity,
        scores.effectiveRating,
        scores.qualityScore,
        u.is_trending,
        u.trending_rank,
        u.is_indie,
        JSON.stringify(u.indieTags),
        now,
        u.id
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return updates.size;
}

/**
 * Fast standalone Indie & Festival Discovery sync (~8-12 seconds)
 */
export async function syncTmdbIndieGems() {
  const { tmdbApiKey } = getProviderConfig();
  if (!tmdbApiKey) {
    throw new Error('Add your free TMDB API key in Settings (or .env) to discover Indie & Festival films.');
  }
  if (tmdbState.running) {
    return { alreadyRunning: true };
  }

  tmdbState.running = true;
  tmdbState.cancelRequested = false;
  tmdbState.lastError = null;
  tmdbState.startedAt = Date.now();
  tmdbState.finishedAt = null;
  tmdbState.message = 'Scanning TMDB for Indie, British & Festival-circuit films in your IPTV...';

  try {
    const jobs = buildIndieDiscoveryJobs();
    const matched = await runTmdbListJobs(jobs, { clearTrending: false, clearIndie: true, phaseLabel: 'indie' });
    setSetting('last_tmdb_sync', String(Date.now()));

    tmdbState.running = false;
    tmdbState.phase = 'done';
    tmdbState.finishedAt = Date.now();
    const totalIndie = db.prepare('SELECT COUNT(*) AS c FROM titles WHERE is_indie = 1').get().c;
    tmdbState.message = `Indie & Festival scan complete — ${totalIndie.toLocaleString()} independent & festival films flagged in your IPTV.`;
    return { matched, totalIndie };
  } catch (err) {
    tmdbState.running = false;
    tmdbState.phase = 'error';
    tmdbState.lastError = err.message;
    tmdbState.message = `Indie sync error: ${err.message}`;
    tmdbState.finishedAt = Date.now();
    throw err;
  }
}

/**
 * Full TMDB Curated + Indie/Festival + Progressive Enrichment sync
 */
export async function syncTmdbCuratedLists({ runBackgroundTail = true, tailLimit = 6000 } = {}) {
  const { tmdbApiKey } = getProviderConfig();
  if (!tmdbApiKey) {
    throw new Error('Add your free TMDB API key in Settings (or .env) to enable TMDB enrichment.');
  }
  if (tmdbState.running) {
    return { alreadyRunning: true };
  }

  tmdbState.running = true;
  tmdbState.cancelRequested = false;
  tmdbState.phase = 'curated';
  tmdbState.progress = 0;
  tmdbState.matched = 0;
  tmdbState.lastError = null;
  tmdbState.startedAt = Date.now();
  tmdbState.finishedAt = null;
  tmdbState.message = 'Fetching TMDB trending, top rated, and indie festival lists...';

  try {
    const jobs = [];
    for (let p = 1; p <= 3; p++) {
      jobs.push({ mediaType: 'movie', endpoint: '/trending/movie/week', params: { page: p }, isTrending: true, pageOffset: (p - 1) * 20 });
      jobs.push({ mediaType: 'series', endpoint: '/trending/tv/week', params: { page: p }, isTrending: true, pageOffset: (p - 1) * 20 });
    }
    for (let p = 1; p <= 8; p++) {
      jobs.push({ mediaType: 'movie', endpoint: '/movie/top_rated', params: { page: p } });
      jobs.push({ mediaType: 'series', endpoint: '/tv/top_rated', params: { page: p } });
      jobs.push({ mediaType: 'movie', endpoint: '/movie/popular', params: { page: p } });
      jobs.push({ mediaType: 'series', endpoint: '/tv/popular', params: { page: p } });
    }
    for (let p = 1; p <= 8; p++) {
      jobs.push({
        mediaType: 'movie',
        endpoint: '/discover/movie',
        params: { page: p, with_original_language: 'en', 'vote_count.gte': 250, sort_by: 'vote_average.desc' },
      });
      jobs.push({
        mediaType: 'series',
        endpoint: '/discover/tv',
        params: { page: p, with_original_language: 'en', 'vote_count.gte': 150, sort_by: 'vote_average.desc' },
      });
    }
    for (let p = 1; p <= 5; p++) {
      jobs.push({
        mediaType: 'movie',
        endpoint: '/discover/movie',
        params: { page: p, with_original_language: 'en', 'primary_release_date.gte': '2022-01-01', 'vote_count.gte': 80, sort_by: 'vote_average.desc' },
      });
      jobs.push({
        mediaType: 'series',
        endpoint: '/discover/tv',
        params: { page: p, with_original_language: 'en', 'first_air_date.gte': '2022-01-01', 'vote_count.gte': 60, sort_by: 'vote_average.desc' },
      });
    }

    // Include Indie & Festival Discovery passes right inside full TMDB sync!
    jobs.push(...buildIndieDiscoveryJobs());

    const matchedCurated = await runTmdbListJobs(jobs, { clearTrending: true, phaseLabel: 'curated' });
    setSetting('last_tmdb_sync', String(Date.now()));

    if (runBackgroundTail && !tmdbState.cancelRequested) {
      await enrichTopUnenrichedTitles(tailLimit);
    }

    tmdbState.running = false;
    tmdbState.phase = 'done';
    tmdbState.finishedAt = Date.now();
    const totalEnriched = db.prepare('SELECT COUNT(*) AS c FROM titles WHERE tmdb_enriched > 0').get().c;
    const totalIndie = db.prepare('SELECT COUNT(*) AS c FROM titles WHERE is_indie = 1').get().c;
    tmdbState.message = `TMDB sync complete — ${totalEnriched.toLocaleString()} enriched (${totalIndie.toLocaleString()} indie & festival films).`;
    return { matchedCurated, totalEnriched, totalIndie };
  } catch (err) {
    tmdbState.running = false;
    tmdbState.phase = 'error';
    tmdbState.lastError = err.message;
    tmdbState.message = `TMDB sync error: ${err.message}`;
    tmdbState.finishedAt = Date.now();
    throw err;
  }
}

/**
 * Phase 2: Progressively enrich highest-signal unenriched titles (newest + highest provider rated + 4K)
 */
export async function enrichTopUnenrichedTitles(limit = 600) {
  const candidates = db
    .prepare(
      `SELECT id, media_type, tmdb_id, provider_rating, is_trending, source_count, is_4k, is_indie,
              indie_tags_json, quality_score
       FROM titles
       WHERE tmdb_id IS NOT NULL AND tmdb_enriched = 0
       ORDER BY (CASE WHEN provider_rating >= 9.0 THEN 3
                      WHEN provider_rating >= 7.0 THEN 2
                      ELSE 1 END) DESC,
                quality_score DESC,
                is_4k DESC,
                added_at DESC,
                provider_rating DESC
       LIMIT ?`
    )
    .all(limit);

  if (candidates.length === 0) return 0;

  tmdbState.phase = 'enriching';
  tmdbState.progress = 0;
  tmdbState.total = candidates.length;
  tmdbState.message = `Enriching top ${candidates.length} catalog titles with TMDB details...`;

  const updateStmt = db.prepare(`
    UPDATE titles SET
      title = COALESCE(NULLIF(?, ''), title),
      original_title = COALESCE(?, original_title),
      year = COALESCE(?, year),
      release_date = COALESCE(?, release_date),
      overview = COALESCE(NULLIF(?, ''), overview),
      tagline = COALESCE(NULLIF(?, ''), tagline),
      poster_url = COALESCE(?, poster_url),
      backdrop_url = COALESCE(?, backdrop_url),
      genres_json = COALESCE(?, genres_json),
      runtime = COALESCE(?, runtime),
      seasons_count = COALESCE(?, seasons_count),
      episodes_count = COALESCE(?, episodes_count),
      status = COALESCE(?, status),
      original_language = COALESCE(?, original_language),
      tmdb_rating = ?,
      tmdb_votes = ?,
      tmdb_popularity = ?,
      effective_rating = ?,
      quality_score = ?,
      is_indie = MAX(is_indie, ?),
      indie_tags_json = ?,
      tmdb_enriched = MAX(tmdb_enriched, 1),
      updated_at = ?
    WHERE id = ?
  `);

  const CONCURRENCY = 6;
  let cursor = 0;
  let enrichedCount = 0;

  async function worker() {
    while (cursor < candidates.length && !tmdbState.cancelRequested) {
      const row = candidates[cursor++];
      try {
        const isMovie = row.media_type === 'movie';
        const endpoint = isMovie ? `/movie/${row.tmdb_id}` : `/tv/${row.tmdb_id}`;
        const data = await tmdbFetch(endpoint, isMovie ? { append_to_response: 'keywords' } : {});
        if (data) {
          const releaseDate = isMovie ? data.release_date : data.first_air_date;
          const year = releaseDate && /^\d{4}/.test(releaseDate) ? Number(releaseDate.slice(0, 4)) : null;
          const genres = (data.genres || []).map((g) => g.name).filter(Boolean);
          const runtime = isMovie
            ? data.runtime || null
            : Array.isArray(data.episode_run_time) && data.episode_run_time.length
              ? data.episode_run_time[0]
              : data.last_episode_to_air?.runtime || null;
          const tmdbRating = Number(data.vote_average || 0);
          const tmdbVotes = Number(data.vote_count || 0);
          const tmdbPopularity = Number(data.popularity || 0);
          const scores = computeScores({
            providerRating: row.provider_rating,
            tmdbRating,
            tmdbVotes,
            tmdbPopularity,
            isTrending: row.is_trending,
            sourceCount: row.source_count,
            is4k: row.is_4k,
          });
          const indieInfo = isMovie ? detectIndieFromMovieDetail(data) : { isIndie: false, tags: [] };
          const mergedTags = mergeTags(row.indie_tags_json, indieInfo.tags);

          updateStmt.run(
            isMovie ? data.title : data.name,
            isMovie ? data.original_title : data.original_name,
            year,
            releaseDate || null,
            data.overview || null,
            data.tagline || null,
            data.poster_path ? `${TMDB_IMG_POSTER}${data.poster_path}` : null,
            data.backdrop_path ? `${TMDB_IMG_BACKDROP}${data.backdrop_path}` : null,
            genres.length ? JSON.stringify(genres) : null,
            runtime,
            isMovie ? null : data.number_of_seasons || null,
            isMovie ? null : data.number_of_episodes || null,
            data.status || null,
            data.original_language || null,
            tmdbRating,
            tmdbVotes,
            tmdbPopularity,
            scores.effectiveRating,
            scores.qualityScore,
            indieInfo.isIndie ? 1 : 0,
            JSON.stringify(mergedTags),
            Math.floor(Date.now() / 1000),
            row.id
          );
          enrichedCount += 1;
        }
      } catch (err) {
        if (err.message.includes('401')) throw err;
      }
      tmdbState.progress += 1;
      if (tmdbState.progress % 10 === 0 || tmdbState.progress === candidates.length) {
        tmdbState.message = `Enriching catalog details (${tmdbState.progress}/${candidates.length})...`;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return enrichedCount;
}

/**
 * Drain the unenriched backlog in repeatable batches.
 *
 * `syncTmdbCuratedLists` only enriches a bounded tail per run. This lets the
 * remainder be finished incrementally without refetching every curated TMDB
 * list each time. Idempotent and safe to call repeatedly: each call picks up
 * whatever still has tmdb_id but tmdb_enriched = 0.
 *
 * Returns { enriched, remaining, batches }.
 */
export async function drainUnenrichedBacklog({ batchSize = 2000, maxBatches = 10, onProgress = null } = {}) {
  const countRemaining = () =>
    db.prepare('SELECT COUNT(*) AS c FROM titles WHERE tmdb_id IS NOT NULL AND tmdb_enriched = 0').get().c;

  let total = 0;
  let batches = 0;
  const before = countRemaining();

  while (batches < maxBatches && !tmdbState.cancelRequested) {
    const remaining = countRemaining();
    if (remaining === 0) break;

    // enrichTopUnenrichedTitles sets tmdbState.phase/progress, so reset the
    // running flag around it to avoid colliding with a background sync.
    const wasRunning = tmdbState.running;
    tmdbState.running = true;
    let done = 0;
    try {
      done = await enrichTopUnenrichedTitles(batchSize);
    } finally {
      tmdbState.running = wasRunning;
    }
    total += done;
    batches += 1;
    if (onProgress) onProgress({ batches, enriched: total, remaining: countRemaining(), startedWith: before });
    // No progress in a batch means the rest are failing to resolve; stop
    // rather than spin.
    if (done === 0) break;
  }

  return { enriched: total, remaining: countRemaining(), batches };
}

/**
 * Phase 3: Deep on-demand enrichment when user opens a title's detail view.
 */
export async function enrichTitleDeepOnDemand(titleRow) {
  const { tmdbApiKey } = getProviderConfig();
  if (!tmdbApiKey || !titleRow) return titleRow;
  if (titleRow.tmdb_enriched >= 2) return titleRow;

  try {
    let tmdbId = titleRow.tmdb_id;
    const isMovie = titleRow.media_type === 'movie';

    if (!tmdbId) {
      const searchRes = await tmdbFetch(isMovie ? '/search/movie' : '/search/tv', {
        query: titleRow.title,
        ...(titleRow.year ? (isMovie ? { year: titleRow.year } : { first_air_date_year: titleRow.year }) : {}),
      });
      const hit = searchRes?.results?.[0];
      if (!hit) return titleRow;
      tmdbId = hit.id;
    }

    const endpoint = isMovie ? `/movie/${tmdbId}` : `/tv/${tmdbId}`;
    const data = await tmdbFetch(endpoint, {
      append_to_response: isMovie ? 'videos,credits,recommendations,keywords' : 'videos,credits,recommendations',
    });
    if (!data) return titleRow;

    const releaseDate = isMovie ? data.release_date : data.first_air_date;
    const year = releaseDate && /^\d{4}/.test(releaseDate) ? Number(releaseDate.slice(0, 4)) : titleRow.year;
    const genres = (data.genres || []).map((g) => g.name).filter(Boolean);
    const cast = (data.credits?.cast || []).slice(0, 10).map((c) => ({
      name: c.name,
      character: c.character || '',
      profile_url: c.profile_path ? `${TMDB_IMG_PROFILE}${c.profile_path}` : null,
    }));

    let director = titleRow.director;
    if (isMovie) {
      const dirs = (data.credits?.crew || []).filter((c) => c.job === 'Director').map((c) => c.name);
      if (dirs.length) director = dirs.slice(0, 2).join(', ');
    } else if (Array.isArray(data.created_by) && data.created_by.length) {
      director = data.created_by.map((c) => c.name).slice(0, 2).join(', ');
    }

    const runtime = isMovie
      ? data.runtime || titleRow.runtime
      : Array.isArray(data.episode_run_time) && data.episode_run_time.length
        ? data.episode_run_time[0]
        : data.last_episode_to_air?.runtime || titleRow.runtime;

    const trailerKey = pickTrailer(data.videos) || titleRow.trailer_key;
    const recIds = (data.recommendations?.results || []).map((r) => r.id).slice(0, 20);

    const tmdbRating = Number(data.vote_average || 0);
    const tmdbVotes = Number(data.vote_count || 0);
    const tmdbPopularity = Number(data.popularity || 0);
    const scores = computeScores({
      providerRating: titleRow.provider_rating,
      tmdbRating,
      tmdbVotes,
      tmdbPopularity,
      isTrending: titleRow.is_trending,
      sourceCount: titleRow.source_count,
      is4k: titleRow.is_4k,
    });

    const indieInfo = isMovie ? detectIndieFromMovieDetail(data) : { isIndie: false, tags: [] };
    const mergedTags = mergeTags(titleRow.indie_tags_json, indieInfo.tags);

    db.prepare(`
      UPDATE titles SET
        tmdb_id = ?,
        title = COALESCE(NULLIF(?, ''), title),
        original_title = COALESCE(?, original_title),
        year = COALESCE(?, year),
        release_date = COALESCE(?, release_date),
        overview = COALESCE(NULLIF(?, ''), overview),
        tagline = COALESCE(NULLIF(?, ''), tagline),
        poster_url = COALESCE(?, poster_url),
        backdrop_url = COALESCE(?, backdrop_url),
        trailer_key = COALESCE(?, trailer_key),
        genres_json = COALESCE(?, genres_json),
        cast_json = COALESCE(?, cast_json),
        director = COALESCE(?, director),
        runtime = COALESCE(?, runtime),
        seasons_count = COALESCE(?, seasons_count),
        episodes_count = COALESCE(?, episodes_count),
        status = COALESCE(?, status),
        original_language = COALESCE(?, original_language),
        tmdb_rating = ?,
        tmdb_votes = ?,
        tmdb_popularity = ?,
        effective_rating = ?,
        quality_score = ?,
        is_indie = MAX(is_indie, ?),
        indie_tags_json = ?,
        tmdb_enriched = 2,
        recommendations_json = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      tmdbId,
      isMovie ? data.title : data.name,
      isMovie ? data.original_title : data.original_name,
      year,
      releaseDate || null,
      data.overview || null,
      data.tagline || null,
      data.poster_path ? `${TMDB_IMG_POSTER}${data.poster_path}` : null,
      data.backdrop_path ? `${TMDB_IMG_BACKDROP}${data.backdrop_path}` : null,
      trailerKey,
      genres.length ? JSON.stringify(genres) : null,
      cast.length ? JSON.stringify(cast) : null,
      director || null,
      runtime || null,
      isMovie ? null : data.number_of_seasons || null,
      isMovie ? null : data.number_of_episodes || null,
      data.status || null,
      data.original_language || null,
      tmdbRating,
      tmdbVotes,
      tmdbPopularity,
      scores.effectiveRating,
      scores.qualityScore,
      indieInfo.isIndie ? 1 : 0,
      JSON.stringify(mergedTags),
      JSON.stringify(recIds),
      Math.floor(Date.now() / 1000),
      titleRow.id
    );

    return db.prepare('SELECT * FROM titles WHERE id = ?').get(titleRow.id);
  } catch (err) {
    console.warn(`On-demand TMDB detail enrichment failed for #${titleRow.id}:`, err.message);
    return titleRow;
  }
}
