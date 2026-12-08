import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

export function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnv();

export const CONFIG = {
  port: Number(process.env.PORT || 3456),
  dataDir: path.resolve(ROOT_DIR, process.env.DATA_DIR || './data'),
  iptvBaseUrl: (process.env.IPTV_BASE_URL || '').replace(/\/+$/, ''),
  iptvUsername: process.env.IPTV_USERNAME || '',
  iptvPassword: process.env.IPTV_PASSWORD || '',
  tmdbApiKey: (process.env.TMDB_API_KEY || '').trim(),
};
