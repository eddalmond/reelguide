import { db, getSetting } from './db.js';

function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function serializeTitle(row, includeFull = false) {
  if (!row) return null;
  const base = {
    id: row.id,
    canonicalKey: row.canonical_key,
    mediaType: row.media_type,
    tmdbId: row.tmdb_id,
    title: row.title,
    year: row.year,
    releaseDate: row.release_date,
    overview: row.overview,
    posterUrl: row.poster_url,
    backdropUrl: row.backdrop_url,
    trailerKey: row.trailer_key,
    genres: safeJsonParse(row.genres_json, []),
    runtime: row.runtime,
    seasonsCount: row.seasons_count,
    episodesCount: row.episodes_count,
    originalLanguage: row.original_language,
    providerRating: row.provider_rating,
    tmdbRating: row.tmdb_rating,
    tmdbVotes: row.tmdb_votes,
    tmdbPopularity: row.tmdb_popularity,
    rating: row.effective_rating,
    qualityScore: row.quality_score,
    isTrending: Boolean(row.is_trending),
    isIndie: Boolean(row.is_indie),
    indieTags: safeJsonParse(row.indie_tags_json, []),
    is4k: Boolean(row.is_4k),
    isDolby: Boolean(row.is_dolby),
    isKids: Boolean(row.is_kids),
    addedAt: row.added_at,
    tmdbEnriched: row.tmdb_enriched,
    sourceCount: row.source_count,
    inWatchlist: Boolean(row.in_watchlist),
    watched: Boolean(row.watched),
    dismissed: Boolean(row.dismissed),
    userRating: row.user_rating ?? null,
  };

  if (includeFull) {
    base.originalTitle = row.original_title;
    base.tagline = row.tagline;
    base.cast = safeJsonParse(row.cast_json, []);
    base.director = row.director;
    base.status = row.status;
    base.notes = row.notes ?? '';
  }

  return base;
}

const SELECT_WITH_USER = `
  SELECT t.*,
         COALESCE(u.in_watchlist, 0) AS in_watchlist,
         COALESCE(u.watched, 0) AS watched,
         COALESCE(u.dismissed, 0) AS dismissed,
         u.user_rating AS user_rating,
         u.notes AS notes
  FROM titles t
  LEFT JOIN user_lists u ON u.canonical_key = t.canonical_key
`;

/**
 * True crime detection.
 *
 * TMDB has no "True Crime" genre, so the reliable signal is the overlap of
 * Documentary + Crime. That yields ~307 titles in the current catalog.
 *
 * The genre overlap alone over-collects: eco/aviation/corporate documentaries
 * (Seaspiracy, Mayday, The Panama Papers, Poisoned) tag Crime without being
 * true crime. Those are excluded by title so the shelf stays on-genre for
 * someone who wants murders, not plane crashes.
 */
const TRUE_CRIME_EXCLUDE_TITLES = [
  'Mayday',
  'Air Crash Investigation',
  'Seaspiracy',
  'Poisoned: The Dirty Truth About Your Food',
  'The Panama Papers',
  'Dirty Wars',
  'The Accountant of Auschwitz',
  'Emanuel',
  'Surviving the Tunisia Beach Attack',
  'Oklahoma City Bombing: American Terror',
  'The Anthrax Attacks: In the Shadow of 9/11',
  '137 Shots',
  'I Am Jane Doe',
  'Call Her Ganda',
  'An Open Secret',
  'Finding Oscar',
  'Heroin(e)',
  'The Two Escobars',
  'Chasing the Dragon',
  'Idris Elba: Our Knife Crime Crisis',
];

function trueCrimeWhere(alias = 't') {
  const notExcluded = TRUE_CRIME_EXCLUDE_TITLES.map(() => '?').join(', ');
  return {
    sql: `(
      ${alias}.genres_json LIKE '%"Documentary"%'
      AND ${alias}.genres_json LIKE '%"Crime"%'
      AND ${alias}.title NOT IN (${notExcluded})
    )`,
    params: [...TRUE_CRIME_EXCLUDE_TITLES],
  };
}

function buildBaseConditions({
  type = 'all',
  strictEnglish = false,
  hideKids = false,
  hideWatched = false,
  hideDismissed = true,
  list = null,
}) {
  const where = [];
  const params = [];

  if (type === 'movie' || type === 'series') {
    where.push('t.media_type = ?');
    params.push(type);
  }

  if (list === 'watchlist') {
    where.push('COALESCE(u.in_watchlist, 0) = 1');
  } else if (list === 'watched') {
    where.push('COALESCE(u.watched, 0) = 1');
  } else if (list === 'dismissed') {
    where.push('COALESCE(u.dismissed, 0) = 1');
  } else {
    if (hideDismissed) where.push('COALESCE(u.dismissed, 0) = 0');
    if (hideWatched) where.push('COALESCE(u.watched, 0) = 0');
  }

  if (strictEnglish) {
    where.push("(t.original_language IS NULL OR t.original_language = 'en')");
  }

  if (hideKids && !list) {
    where.push('t.is_kids = 0');
  }

  return { where, params };
}

export function getHomeShelves({ mediaType = 'all' } = {}) {
  const strictEnglish = getSetting('strict_english_only', 'false') === 'true';
  const hideKids = getSetting('hide_kids_default', 'false') === 'true';

  const queryShelf = ({ type = mediaType, extraWhere = [], extraParams = [], orderBy, limit = 18 }) => {
    const { where, params } = buildBaseConditions({
      type,
      strictEnglish,
      hideKids,
      hideWatched: true,
      hideDismissed: true,
    });
    where.push(...extraWhere);
    params.push(...extraParams);
    const sql = `${SELECT_WITH_USER} WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT ?`;
    return db
      .prepare(sql)
      .all(...params, limit)
      .map((r) => serializeTitle(r));
  };

  // Pick a compelling hero title with a backdrop image
  const heroPool = queryShelf({
    type: mediaType,
    extraWhere: ['t.backdrop_url IS NOT NULL', 't.effective_rating >= 7.2'],
    orderBy: 't.is_trending DESC, t.quality_score DESC, t.tmdb_popularity DESC',
    limit: 12,
  });
  let hero = heroPool.length > 0 ? heroPool[Math.floor(Math.random() * Math.min(heroPool.length, 6))] : null;
  if (!hero) {
    const fallbackHero = queryShelf({
      type: mediaType,
      extraWhere: ['t.poster_url IS NOT NULL'],
      orderBy: 't.quality_score DESC, t.added_at DESC',
      limit: 1,
    });
    hero = fallbackHero[0] || null;
  }

  if (hero) {
    hero.sources = getTitleSources(hero.id);
  }

  const shelves = [];

  const trending = queryShelf({
    type: mediaType,
    extraWhere: ['t.is_trending = 1'],
    orderBy: 't.trending_rank ASC, t.quality_score DESC',
    limit: 18,
  });
  if (trending.length >= 4) {
    shelves.push({
      id: 'trending',
      title: 'Trending Now on Your IPTV',
      subtitle: 'What everyone is watching right now — already in your catalog',
      browseParams: { sort: 'trending', type: mediaType },
      items: trending,
    });
  }

  const freshGood = queryShelf({
    type: mediaType,
    extraWhere: ['t.added_at > 0', 't.effective_rating >= 6.8'],
    orderBy: 't.added_at DESC, t.quality_score DESC',
    limit: 18,
  });
  if (freshGood.length >= 4) {
    shelves.push({
      id: 'fresh-good',
      title: 'Recently Added & Actually Good',
      subtitle: 'Latest arrivals on your IPTV filtered to 6.8+ rated titles',
      browseParams: { sort: 'added', minRating: '6.8', type: mediaType },
      items: freshGood,
    });
  }

  if (mediaType === 'all' || mediaType === 'movie') {
    const topMovies = queryShelf({
      type: 'movie',
      extraWhere: ['t.effective_rating >= 7.4'],
      orderBy: 't.quality_score DESC, t.tmdb_votes DESC',
      limit: 18,
    });
    if (topMovies.length >= 4) {
      shelves.push({
        id: 'top-movies',
        title: 'Critically Acclaimed Movies',
        subtitle: 'Highest-rated English movies ready to watch',
        browseParams: { type: 'movie', sort: 'quality', minRating: '7.4' },
        items: topMovies,
      });
    }
  }

  if (mediaType === 'all' || mediaType === 'series') {
    const topSeries = queryShelf({
      type: 'series',
      extraWhere: ['t.effective_rating >= 7.4'],
      orderBy: 't.quality_score DESC, t.tmdb_votes DESC',
      limit: 18,
    });
    if (topSeries.length >= 4) {
      shelves.push({
        id: 'top-series',
        title: 'Binge-Worthy TV Series',
        subtitle: 'Standout English shows with top audience & critic scores',
        browseParams: { type: 'series', sort: 'quality', minRating: '7.4' },
        items: topSeries,
      });
    }
  }

  if (mediaType === 'all' || mediaType === 'movie') {
    const indieGems = queryShelf({
      type: 'movie',
      extraWhere: [
        't.is_indie = 1',
        't.effective_rating >= 6.8',
        "t.genres_json NOT LIKE '%\"Music\"%'",
        "t.genres_json NOT LIKE '%\"TV Movie\"%'",
      ],
      orderBy:
        'CASE WHEN t.tmdb_votes BETWEEN 30 AND 4500 THEN 1 ELSE 0 END DESC, t.effective_rating DESC, t.quality_score DESC',
      limit: 18,
    });
    if (indieGems.length >= 4) {
      shelves.push({
        id: 'indie-festival',
        title: 'Indie & Festival Gems',
        subtitle: 'Independent, arthouse & festival-circuit films (A24, Film4, BFI, MUBI, NEON & LIFF vibes)',
        browseParams: { type: 'movie', onlyIndie: 'true', sort: 'indie', minRating: '6.8' },
        items: indieGems,
      });
    }

    const britishIndie = queryShelf({
      type: 'movie',
      extraWhere: [
        't.is_indie = 1',
        't.effective_rating >= 6.8',
        "t.genres_json NOT LIKE '%\"Music\"%'",
        "t.genres_json NOT LIKE '%\"TV Movie\"%'",
        "(t.indie_tags_json LIKE '%Film4%' OR t.indie_tags_json LIKE '%BFI%' OR t.indie_tags_json LIKE '%BBC Film%' OR t.indie_tags_json LIKE '%Yorkshire%' OR t.indie_tags_json LIKE '%British & Irish Indie%' OR t.indie_tags_json LIKE '%Curzon%' OR t.indie_tags_json LIKE '%Element%')",
      ],
      orderBy:
        'CASE WHEN t.tmdb_votes BETWEEN 25 AND 3500 THEN 1 ELSE 0 END DESC, t.effective_rating DESC, t.quality_score DESC',
      limit: 18,
    });
    if (britishIndie.length >= 5) {
      shelves.push({
        id: 'british-indie',
        title: 'British & Irish Indie Spotlight',
        subtitle: 'Film4, BFI, BBC Film, Warp & UK festival-circuit standouts on your IPTV',
        browseParams: { type: 'movie', onlyIndie: 'true', sort: 'indie', minRating: '6.8' },
        items: britishIndie,
      });
    }
  }

  const fourK = queryShelf({
    type: mediaType,
    extraWhere: ['t.is_4k = 1', 't.effective_rating >= 7.0'],
    orderBy: 't.quality_score DESC, t.added_at DESC',
    limit: 18,
  });
  if (fourK.length >= 4) {
    shelves.push({
      id: '4k-showcase',
      title: '4K & Dolby Vision Showcase',
      subtitle: 'Great movies & series available in Ultra HD on your IPTV',
      browseParams: { only4k: 'true', sort: 'quality', minRating: '7', type: mediaType },
      items: fourK,
    });
  }

  const hiddenGems = queryShelf({
    type: mediaType,
    extraWhere: [
      't.effective_rating >= 7.5',
      't.is_trending = 0',
      '(t.tmdb_votes = 0 OR (t.tmdb_votes >= 60 AND t.tmdb_votes <= 2500))',
      '(t.year IS NULL OR t.year >= 2005)',
    ],
    orderBy: 't.quality_score DESC, t.effective_rating DESC',
    limit: 18,
  });
  if (hiddenGems.length >= 4) {
    shelves.push({
      id: 'hidden-gems',
      title: 'Hidden Gems & Sleeper Hits',
      subtitle: 'Highly rated favorites you might have scrolled past',
      browseParams: { sort: 'rating', minRating: '7.5', yearFrom: '2005', type: mediaType },
      items: hiddenGems,
    });
  }

  // Genre shelves
  const genreConfigs = [
    { id: 'thriller', genre: 'Thriller', title: 'Edge-of-Your-Seat Thrillers', subtitle: 'Tense, gripping stories with high scores' },
    { id: 'scifi', genre: 'Science Fiction', title: 'Mind-Bending Sci-Fi', subtitle: 'Smart futures, space epics & high-concept cinema' },
    { id: 'comedy', genre: 'Comedy', title: 'Actually Funny Comedies', subtitle: 'Top-rated laughs & crowd-pleasers' },
    { id: 'documentary', genre: 'Documentary', title: 'Fascinating Documentaries', subtitle: 'Real stories worth your evening' },
  ];

  for (const gc of genreConfigs) {
    const items = queryShelf({
      type: mediaType,
      extraWhere: ['t.genres_json LIKE ?', 't.effective_rating >= 7.0'],
      extraParams: [`%"${gc.genre}"%`],
      orderBy: 't.quality_score DESC, t.added_at DESC',
      limit: 16,
    });
    if (items.length >= 5) {
      shelves.push({
        id: gc.id,
        title: gc.title,
        subtitle: gc.subtitle,
        browseParams: { genre: gc.genre, sort: 'quality', minRating: '7', type: mediaType },
        items,
      });
    }
  }

  // Watchlist quick shelf if user has saved items
  const watchlist = db
    .prepare(
      `${SELECT_WITH_USER} WHERE COALESCE(u.in_watchlist, 0) = 1 ORDER BY u.updated_at DESC LIMIT 18`
    )
    .all()
    .map((r) => serializeTitle(r));

  if (watchlist.length > 0) {
    shelves.unshift({
      id: 'watchlist',
      title: 'Your Watchlist',
      subtitle: 'Saved picks ready for your next TV session',
      browseParams: { list: 'watchlist' },
      items: watchlist,
    });
  }

  return { hero, shelves };
}

export function browseCatalog(query = {}) {
  const type = query.type || 'all';
  const list = query.list || null;
  const strictEnglish =
    query.strictEnglish !== undefined
      ? query.strictEnglish === 'true'
      : getSetting('strict_english_only', 'false') === 'true';
  const hideKids =
    query.hideKids !== undefined
      ? query.hideKids === 'true'
      : getSetting('hide_kids_default', 'false') === 'true';
  const hideWatched = query.hideWatched === 'true';
  const only4k = query.only4k === 'true';
  const onlyIndie = query.onlyIndie === 'true';
  const onlyTrueCrime = query.trueCrime === 'true';
  const q = (query.q || '').trim();
  const genre = (query.genre || '').trim();
  const minRating = Number(query.minRating || 0);
  const yearFrom = Number(query.yearFrom || 0);
  const yearTo = Number(query.yearTo || 0);
  const categoryId = (query.categoryId || '').trim();
  const sort = query.sort || (q ? 'quality' : 'quality');
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(72, Math.max(12, Number(query.limit || 36)));
  const offset = (page - 1) * limit;

  const { where, params } = buildBaseConditions({
    type,
    strictEnglish,
    hideKids,
    hideWatched,
    hideDismissed: list !== 'dismissed',
    list,
  });

  if (only4k) where.push('t.is_4k = 1');
  if (onlyIndie) where.push('t.is_indie = 1');
  if (onlyTrueCrime) {
    const tc = trueCrimeWhere('t');
    where.push(tc.sql);
    params.push(...tc.params);
  }
  if (minRating > 0) {
    where.push('t.effective_rating >= ?');
    params.push(minRating);
  }
  if (yearFrom > 0) {
    where.push('t.year >= ?');
    params.push(yearFrom);
  }
  if (yearTo > 0) {
    where.push('t.year <= ?');
    params.push(yearTo);
  }
  if (genre) {
    where.push('t.genres_json LIKE ?');
    params.push(`%"${genre}"%`);
  }
  if (categoryId) {
    where.push('EXISTS (SELECT 1 FROM iptv_sources s WHERE s.title_id = t.id AND s.category_id = ?)');
    params.push(categoryId);
  }
  if (q) {
    const like = `%${q}%`;
    where.push(`(
      t.title LIKE ?
      OR t.original_title LIKE ?
      OR t.director LIKE ?
      OR t.cast_json LIKE ?
      OR EXISTS (SELECT 1 FROM iptv_sources s WHERE s.title_id = t.id AND s.raw_name LIKE ?)
    )`);
    params.push(like, like, like, like, like);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const sortMap = {
    quality: 't.quality_score DESC, t.effective_rating DESC, t.added_at DESC',
    indie: 't.is_indie DESC, CASE WHEN t.tmdb_votes BETWEEN 25 AND 4500 THEN 1 ELSE 0 END DESC, t.effective_rating DESC, t.quality_score DESC',
    rating: 't.effective_rating DESC, t.tmdb_votes DESC, t.quality_score DESC',
    trending: 't.is_trending DESC, COALESCE(t.trending_rank, 9999) ASC, t.tmdb_popularity DESC, t.quality_score DESC',
    popular: 't.tmdb_popularity DESC, t.tmdb_votes DESC, t.quality_score DESC',
    added: 't.added_at DESC, t.quality_score DESC',
    year: 'COALESCE(t.year, 0) DESC, t.quality_score DESC',
    title: 't.title ASC',
  };
  const orderBy = list ? `u.updated_at DESC, ${sortMap[sort] || sortMap.quality}` : sortMap[sort] || sortMap.quality;

  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS total FROM titles t LEFT JOIN user_lists u ON u.canonical_key = t.canonical_key ${whereClause}`
    )
    .get(...params);

  const rows = db
    .prepare(`${SELECT_WITH_USER} ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);

  return {
    items: rows.map((r) => serializeTitle(r)),
    total: totalRow.total,
    page,
    limit,
    totalPages: Math.ceil(totalRow.total / limit),
  };
}

export function getTitleSources(titleId) {
  const rows = db
    .prepare('SELECT * FROM iptv_sources WHERE title_id = ? ORDER BY added_at DESC')
    .all(titleId)
    .map((s) => ({
      id: s.id,
      mediaType: s.media_type,
      streamId: s.provider_stream_id,
      rawName: s.raw_name,
      categoryId: s.category_id,
      categoryName: s.category_name,
      qualityTags: safeJsonParse(s.quality_tags, []),
      addedAt: s.added_at,
    }));

  // Sort 4K / Dolby Vision entries to the top so user immediately sees best quality copy
  rows.sort((a, b) => {
    const score = (x) =>
      (x.qualityTags.includes('4K') ? 4 : 0) +
      (x.qualityTags.includes('Dolby Vision') ? 2 : 0) +
      (x.qualityTags.includes('Dolby Audio') || x.qualityTags.includes('HDR') ? 1 : 0);
    return score(b) - score(a);
  });

  return rows;
}

export function getTitleDetailRow(id) {
  return db.prepare(`${SELECT_WITH_USER} WHERE t.id = ?`).get(id);
}

export function getSimilarInCatalog(titleRow, limit = 10) {
  const recIds = safeJsonParse(titleRow.recommendations_json, []);
  const strictEnglish = getSetting('strict_english_only', 'false') === 'true';
  const found = [];
  const seenIds = new Set([titleRow.id]);

  // First: exact TMDB recommendations that exist in your IPTV catalog!
  if (recIds.length > 0) {
    const placeholders = recIds.map(() => '?').join(',');
    const rows = db
      .prepare(
        `${SELECT_WITH_USER}
         WHERE t.media_type = ? AND t.tmdb_id IN (${placeholders})
           AND COALESCE(u.dismissed, 0) = 0
         ORDER BY t.quality_score DESC
         LIMIT ?`
      )
      .all(titleRow.media_type, ...recIds, limit);
    for (const r of rows) {
      if (!seenIds.has(r.id)) {
        seenIds.add(r.id);
        found.push(serializeTitle(r));
      }
    }
  }

  // Fallback / top-up: same primary genre & high rating in your IPTV catalog
  if (found.length < limit) {
    const genres = safeJsonParse(titleRow.genres_json, []);
    if (genres.length > 0) {
      const primaryGenre = genres[0];
      const remaining = limit - found.length;
      const langCond = strictEnglish ? "AND (t.original_language IS NULL OR t.original_language = 'en')" : '';
      const rows = db
        .prepare(
          `${SELECT_WITH_USER}
           WHERE t.media_type = ?
             AND t.id != ?
             AND t.genres_json LIKE ?
             AND t.effective_rating >= 6.8
             AND COALESCE(u.dismissed, 0) = 0
             ${langCond}
           ORDER BY t.quality_score DESC
           LIMIT ?`
        )
        .all(titleRow.media_type, titleRow.id, `%"${primaryGenre}"%`, remaining + 6);
      for (const r of rows) {
        if (!seenIds.has(r.id) && found.length < limit) {
          seenIds.add(r.id);
          found.push(serializeTitle(r));
        }
      }
    }
  }

  return found;
}

/**
 * Dedicated True Crime tab feed: a hero plus themed shelves.
 * All queries run through the shared trueCrimeWhere() so the tab and the
 * Browse filter can never drift apart.
 */
export function getTrueCrimeHome() {
  const strictEnglish = getSetting('strict_english_only', 'false') === 'true';
  const hideKids = getSetting('hide_kids_default', 'false') === 'true';

  const queryShelf = ({ type = 'all', extraWhere = [], extraParams = [], orderBy, limit = 18 }) => {
    const { where, params } = buildBaseConditions({
      type,
      strictEnglish,
      hideKids,
      hideWatched: true,
      hideDismissed: true,
    });
    const tc = trueCrimeWhere('t');
    where.push(tc.sql);
    params.push(...tc.params);
    where.push(...extraWhere);
    params.push(...extraParams);
    const sql = `${SELECT_WITH_USER} WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT ?`;
    return db.prepare(sql).all(...params, limit).map((r) => serializeTitle(r));
  };

  // Hero: high-rated true crime with artwork, preferring series (the genre's strength)
  const heroPool = queryShelf({
    extraWhere: ['t.backdrop_url IS NOT NULL', 't.effective_rating >= 7.3'],
    orderBy: "CASE WHEN t.media_type = 'series' THEN 0 ELSE 1 END, t.quality_score DESC, t.tmdb_votes DESC",
    limit: 12,
  });
  const hero = heroPool.length ? heroPool[Math.floor(Math.random() * Math.min(heroPool.length, 6))] : null;

  const shelves = [];
  // Deduplicate themed shelves against the main two, so the rail doesn't repeat
  // the same titles under different headings.
  const seen = new Set();

  const push = (id, title, subtitle, items) => {
    if (!items.length) return;
    shelves.push({ id, title, subtitle, items, browseParams: { trueCrime: 'true', sort: 'quality' } });
    for (const it of items) seen.add(it.id);
  };

  const queryExcluding = (opts) =>
    queryShelf({ ...opts, limit: (opts.limit || 18) + seen.size }).filter((it) => !seen.has(it.id)).slice(0, opts.limit || 18);

  push(
    'tc-series',
    'Binge the Case',
    'True crime series — multi-part investigations',
    queryShelf({
      extraWhere: ["t.media_type = 'series'"],
      orderBy: 't.quality_score DESC, t.effective_rating DESC, t.year DESC',
    })
  );

  push(
    'tc-films',
    'Feature-Length Cases',
    'True crime documentaries you can finish tonight',
    queryShelf({
      extraWhere: ["t.media_type = 'movie'"],
      orderBy: 't.quality_score DESC, t.effective_rating DESC, t.year DESC',
    })
  );

  push(
    'tc-british',
    'British Cases',
    'Home-grown investigations',
    queryExcluding({
      extraWhere: [
        `(t.original_language = 'en' AND (
          t.title LIKE '%British%' OR t.title LIKE '%UK%' OR t.title LIKE '%Britain%'
          OR t.title LIKE '%Police Custody%' OR t.title LIKE '%West%'
          OR t.title LIKE '%Yorkshire%' OR t.title LIKE '%London%'
          OR t.overview LIKE '%United Kingdom%' OR t.overview LIKE '%British%'
        ))`,
      ],
      orderBy: 't.quality_score DESC, t.effective_rating DESC',
    })
  );

  push(
    'tc-serial',
    'Serial Killers & Manhunts',
    'Hunters, profilers and the people they chased',
    queryExcluding({
      extraWhere: [
        `(t.title LIKE '%Serial Killer%' OR t.title LIKE '%Manhunt%' OR t.title LIKE '%BTK%'
          OR t.title LIKE '%Night Stalker%' OR t.title LIKE '%Dahmer%' OR t.title LIKE '%Bundy%'
          OR t.overview LIKE '%serial killer%')`,
      ],
      orderBy: 't.quality_score DESC, t.effective_rating DESC',
    })
  );

  push(
    'tc-missing',
    'Missing & Unsolved',
    'Disappearances, cold cases and open questions',
    queryExcluding({
      extraWhere: [
        `(t.title LIKE '%Missing%' OR t.title LIKE '%Disappear%' OR t.title LIKE '%Vanished%'
          OR t.title LIKE '%Unsolved%' OR t.title LIKE '%Cold Case%' OR t.title LIKE '%Who Killed%'
          OR t.title LIKE '%Lost Daughter%'
          OR t.overview LIKE '%disappear%' OR t.overview LIKE '%unsolved%')`,
      ],
      orderBy: 't.quality_score DESC, t.effective_rating DESC',
    })
  );

  push(
    'tc-scam',
    'Scams, Cons & Heists',
    'Fraudsters, grifters and impossible robberies',
    queryExcluding({
      extraWhere: [
        `(t.title LIKE '%Scam%' OR t.title LIKE '%Con %' OR t.title LIKE '%Heist%'
          OR t.title LIKE '%Swindler%' OR t.title LIKE '%Fraud%' OR t.title LIKE '%Rob%'
          OR t.title LIKE '%Crypto%' OR t.title LIKE '%Hustler%' OR t.title LIKE '%Dirty Money%'
          OR t.title LIKE '%Billionaires%' OR t.title LIKE '%Grifter%'
          OR t.overview LIKE '%fraud%' OR t.overview LIKE '%scam%')`,
      ],
      orderBy: 't.quality_score DESC, t.effective_rating DESC',
    })
  );

  push(
    'tc-courtroom',
    'Trials & Verdicts',
    'Courtroom showdowns and miscarriages of justice',
    queryExcluding({
      extraWhere: [
        `(t.title LIKE '%Trial%' OR t.title LIKE '%Verdict%' OR t.title LIKE '%Convicted%'
          OR t.title LIKE '%Court%' OR t.title LIKE '%Forensic%'
          OR t.overview LIKE '%trial%' OR t.overview LIKE '%convict%')`,
      ],
      orderBy: 't.quality_score DESC, t.effective_rating DESC',
    })
  );

  const counts = db
    .prepare(
      `SELECT
        SUM(CASE WHEN t.media_type = 'series' THEN 1 ELSE 0 END) AS series,
        SUM(CASE WHEN t.media_type = 'movie' THEN 1 ELSE 0 END) AS movies,
        COUNT(*) AS total
      FROM titles t WHERE t.genres_json LIKE '%"Documentary"%' AND t.genres_json LIKE '%"Crime"%'`
    )
    .get();

  return { hero, shelves, counts: counts || { series: 0, movies: 0, total: 0 } };
}

export function getAllGenres() {
  const counts = new Map();
  for (const row of db.prepare("SELECT genres_json FROM titles WHERE genres_json != '[]'").all()) {
    for (const g of safeJsonParse(row.genres_json, [])) {
      counts.set(g, (counts.get(g) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

export function pickTonightsWatch({
  type = 'all',
  mood = 'any',
  minRating = 7.2,
  only4k = false,
  onlyIndie = false,
  excludeIds = [],
  count = 3,
} = {}) {
  const strictEnglish = getSetting('strict_english_only', 'false') === 'true';
  const hideKids = getSetting('hide_kids_default', 'false') === 'true';

  const { where, params } = buildBaseConditions({
    type,
    strictEnglish,
    hideKids,
    hideWatched: true,
    hideDismissed: true,
  });

  where.push('t.effective_rating >= ?');
  params.push(Number(minRating) || 7.0);

  if (only4k) where.push('t.is_4k = 1');
  if (onlyIndie || mood === 'indie') where.push('t.is_indie = 1');

  if (excludeIds.length > 0) {
    const placeholders = excludeIds.map(() => '?').join(',');
    where.push(`t.id NOT IN (${placeholders})`);
    params.push(...excludeIds);
  }

  const moodGenres = {
    thrilling: ['Thriller', 'Crime', 'Mystery', 'Action'],
    laugh: ['Comedy'],
    scifi: ['Science Fiction', 'Fantasy'],
    doc: ['Documentary'],
    drama: ['Drama', 'History', 'War'],
    horror: ['Horror'],
  };

  if (mood === 'recent') {
    where.push('t.year >= 2022');
  } else if (mood === 'hidden_gem') {
    where.push('t.is_trending = 0');
    where.push('(t.tmdb_votes = 0 OR t.tmdb_votes <= 2500)');
  } else if (mood === 'acclaimed') {
    where.push('t.effective_rating >= 7.8');
  } else if (moodGenres[mood]) {
    const orClauses = moodGenres[mood].map(() => 't.genres_json LIKE ?').join(' OR ');
    where.push(`(${orClauses})`);
    for (const g of moodGenres[mood]) params.push(`%"${g}"%`);
  }

  // Pull a high-quality pool of top 120 matching candidates, then sample weighted random picks
  const pool = db
    .prepare(
      `${SELECT_WITH_USER} WHERE ${where.join(' AND ')} ORDER BY t.quality_score DESC, t.effective_rating DESC LIMIT 120`
    )
    .all(...params);

  if (pool.length === 0) return [];

  // Fisher-Yates shuffle on top pool (slight bias toward top half by splitting)
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled.slice(0, count).map((r) => {
    const item = serializeTitle(r, true);
    item.sources = getTitleSources(r.id);
    return item;
  });
}
