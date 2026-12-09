# ReelGuide — English IPTV Discovery Guide

A lightweight, self-hosted web app that turns an overwhelming Xtream Codes IPTV VOD catalog into a clean, curated English movies & TV series discovery guide with Watchlist tracking and TMDB enrichment.

## Features
- **Smart English Filtering**: Automatically selects English movie & TV series categories (`EN -`, `English Series`, `Netflix`, `Amazon`, `Apple+`, `Disney+`, `Top Movies`, etc.) and lets you customize categories in Settings.
- **Deduplication + Quality Badges**: Merges 4K / Dolby Vision / HD duplicates across categories into one clean entry, while listing **every exact IPTV folder & stream name** (with one-click Copy) in the detail view so you can find it immediately on your TV app.
- **TMDB Enrichment**: Supports both TMDB v3 API keys and v4 Read Access Tokens. Cross-matches TMDB Trending, Top Rated, Popular, and Acclaimed English lists against your IPTV catalog in seconds, plus loads full cast, trailers, runtime/seasons, and **similar titles already available on your IPTV** on demand.
- **Discovery Modes**: Curated Home shelves (*Trending*, *Recently Added & Actually Good*, *Critically Acclaimed*, *4K Showcase*, *Hidden Gems*, genre shelves), full Browse & Filter Explorer, and **Tonight's Pick** mood roulette.
- **Persistent Watchlist & History**: Watchlist, Watched, and Dismissed items are stored in local SQLite (`data/watchguide.db`) and preserved across IPTV re-syncs.

## Quick Start (Local)

```bash
npm install
npm run build
npm start
```

Open **http://localhost:3456**.

### Adding Your Free TMDB API Key
1. Create a free account at [themoviedb.org](https://www.themoviedb.org/settings/api) and copy either your **API Key (v3)** or **API Read Access Token (v4)**.
2. Paste it in the app under **Settings (gear icon) → TMDB API Key**, or set `TMDB_API_KEY=...` in `.env`.
3. Click **Sync TMDB Ratings & Trending** in Settings.

## Running with Docker (Home Server / NAS)

```bash
cp .env.example .env
# Edit .env with your IPTV credentials and optional TMDB_API_KEY
docker compose up -d --build
```

The SQLite database is persisted in `./data/watchguide.db`.

### Running as part of a YAMS stack

If you mount this into an existing YAMS install via a
`docker-compose.custom.yaml` alongside the base `docker-compose.yaml`, note that
Docker Compose **only loads `docker-compose.yaml` by default**. The custom file is
silently ignored — `docker compose config --services` will not list your service,
and `docker compose up` won't start it. Services added this way end up running only
because they were started once with explicit `-f` flags, which makes them look
healthy while being outside compose's management entirely.

Fix it by setting the compose file list in `.env` next to the compose files:

```bash
COMPOSE_FILE=docker-compose.yaml:docker-compose.custom.yaml
```

Verify with `docker compose config --services` — every service across both files
should appear.

## Enrichment coverage

TMDB enrichment runs in two stages: curated-list matching, then per-title detail
fetches for anything carrying a `tmdb_id` but no rating yet. The detail stage is
rate-limited and batched, so a large catalogue will not finish in one sync. Check
coverage with:

```sql
SELECT COUNT(*) FROM titles WHERE tmdb_id IS NOT NULL AND tmdb_enriched = 0;
```

`drainUnenrichedBacklog()` in `server/tmdbSync.js` works through the remainder in
repeatable batches and is safe to re-run — it picks up wherever the last run
stopped. Titles that never enrich are usually dead or inaccessible TMDB IDs; the
function stops rather than spinning when a batch makes no progress.

## A note on ranking

`computeScores` deliberately distrusts provider-supplied ratings. IPTV catalogues
routinely carry 10/10 scores that correspond to a single TMDB vote, and
multi-category duplication inflates `source_count` in a way that looks like
popularity but isn't. The unverified-rating guard therefore keys off the absence
of real TMDB votes rather than category count. `quality_score` is not a 0–10
scale — it stacks bonuses (popularity, 4K, trending) on top of a Bayesian
average, so it is not comparable to a star rating even when the number looks
like one.
