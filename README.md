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
