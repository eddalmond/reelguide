// Handles fancy superscript/small-caps characters used by IPTV providers
const FANCY_CHAR_MAP = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  'ᴬ': 'A', 'ᴮ': 'B', 'ᴰ': 'D', 'ᴱ': 'E', 'ᴳ': 'G',
  'ᴴ': 'H', 'ᴵ': 'I', 'ᴶ': 'J', 'ᴷ': 'K', 'ᴸ': 'L',
  'ᴹ': 'M', 'ᴺ': 'N', 'ᴼ': 'O', 'ᴾ': 'P', 'ᴿ': 'R',
  'ᵀ': 'T', 'ᵁ': 'U', 'ⱽ': 'V', 'ᵂ': 'W',
  'ᵃ': 'a', 'ᵇ': 'b', 'ᵈ': 'd', 'ᵉ': 'e', 'ᶠ': 'f',
  'ᵍ': 'g', 'ʰ': 'h', 'ᶦ': 'i', 'ʲ': 'j', 'ᵏ': 'k',
  'ˡ': 'l', 'ᵐ': 'm', 'ⁿ': 'n', 'ᵒ': 'o', 'ᵖ': 'p',
  'ʳ': 'r', 'ˢ': 's', 'ᵗ': 't', 'ᵘ': 'u', 'ᵛ': 'v',
  'ʷ': 'w', 'ʸ': 'y', 'ᶻ': 'z',
};

export function normalizeFancyText(str = '') {
  let out = '';
  for (const ch of String(str)) {
    out += FANCY_CHAR_MAP[ch] ?? ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function extractQualityTags(categoryName = '', streamName = '') {
  const combined = `${normalizeFancyText(categoryName)} ${normalizeFancyText(streamName)}`.toUpperCase();
  const tags = new Set();
  if (/\b(4K|3840P|2160P|UHD)\b/.test(combined)) tags.add('4K');
  if (/DOLBY\s*VISION|\bDV\b/.test(combined)) tags.add('Dolby Vision');
  if (/DOLBY\s*(AUDIO|ATMOS)|\bATMOS\b/.test(combined)) tags.add('Dolby Audio');
  if (/\bHDR(10\+?)?\b/.test(combined)) tags.add('HDR');
  if (/BLURAY|BLU-RAY/.test(combined)) tags.add('Blu-ray');
  if (/\bHEVC\b|H\.?265/.test(combined)) tags.add('HEVC');
  return [...tags];
}

// Foreign language category prefixes/markers to exclude by default
const FOREIGN_PREFIX_RE = /^(DE|IT|NL|BE|IN|BN|SO|PK|PT\/BR|PT|BR|ES|LA|FR|AF|QC|PL|GR|BG|RO|AL|EX|CN|TR|AR|RU|UA|HU|CZ|SK|HR|RS|SE|NO|DK|FI|JP|KR)\s*[-/]/i;
const FOREIGN_KEYWORD_RE = /\b(NORDIC|SVENSK|SVENSKA|DANSK|DANSKE|NORGE|NORSK|SUOMI|SUOMEN|GERMANY|FRANCE|ITALY|ESPAÑA|ESPANA|GREECE|GREEK|NETHERLANDS|BELGIUM|POLSKA|ALBANIA|INDIA|HINDI|PAKISTAN|ROMANIAN|BULGARIYA|BULGARIA|CHINA|LATINO|QUÉBEC|QUEBEC|VIDEOLAND|JOYN|BOLLYWOOD|TURKISH|FOR ADULTS|XXX|ADULT\b|TELENOVELAS|ITALIAN SUB ENG|NETFLIX ASIA|NETFLIX WWE|NETFLIX PODCAST)\b|\(TR\)/i;

// Non-film/non-narrative English VOD categories unchecked by default (user can enable in Settings)
const NICHE_EXCLUDE_RE = /\b(WWE|UFC|BOXING|WORKOUT|CONCERTS|NAATS|KARAOKE|AUDIOBOOKS|FORMULA 1|MOTOGP|LALIGA|RUGBY|FUSSBALL|SPORTIVO)\b/i;

// Positive English indicators
const ENGLISH_POSITIVE_RE = /^(EN\s*-|ENGLISH\b|TOP MOVIES|TOP KIDS|NETFLIX\b|AMAZON\b|DISNEY\+?|APPLE\+?|UNIVERSAL\b|PARAMOUNT|DISCOVERY\+?|SKY\b|HBO\b|JAMES BOND|MARVEL\b)/i;

export function classifyCategory(mediaType, rawName) {
  const cleanName = normalizeFancyText(rawName);
  const isForeign = FOREIGN_PREFIX_RE.test(cleanName) || FOREIGN_KEYWORD_RE.test(cleanName);
  const isNiche = NICHE_EXCLUDE_RE.test(cleanName);
  const isEnglishPositive = ENGLISH_POSITIVE_RE.test(cleanName);

  const isEnglishDefault = !isForeign && !isNiche && isEnglishPositive;
  const isKids = /\b(KIDS|FAMILY|CHILDREN|ANIMATION)\b/i.test(cleanName);

  return {
    cleanName,
    isEnglishDefault,
    isKids,
  };
}

/**
 * Strips provider prefixes and trailing noise from stream names to produce a clean display title & release year.
 * Examples:
 *   "EN-TOP - 250. Paris, Texas (1984)" -> { title: "Paris, Texas", year: 1984 }
 *   "4K-A+ - The Afterparty (2022) (US)" -> { title: "The Afterparty", year: 2022 }
 *   "EN - Inception (2010) 4K" -> { title: "Inception", year: 2010 }
 */
export function cleanStreamTitle(rawName = '') {
  let s = normalizeFancyText(rawName);

  // Strip exact provider prefix tokens followed by " - " or " | " (never swallow hyphens/colons inside real titles!)
  s = s.replace(
    /^(?:(?:4K|UHD|HD|FHD|EN|ENG|UK|US|NF|AMZ|A\+|D\+|DSNP|ATV|PRMT|UNI|SKY|DISC|DIS|TOP|BLURAY|MULTI|DV|HDR|DA|DOLBY)(?:[-+/][A-Z0-9+]{1,6})?)\s+[-|]\s+/i,
    ''
  );
  // Strip ranking numbers like "250. " or "#12 "
  s = s.replace(/^(?:#?\d{1,3}[.)]\s+)/, '');

  // Extract release year from (YYYY) or [YYYY] or trailing YYYY
  let year = null;
  const parenYearMatches = [...s.matchAll(/[(\[](\d{4})[)\]]/g)];
  for (let i = parenYearMatches.length - 1; i >= 0; i--) {
    const y = Number(parenYearMatches[i][1]);
    if (y >= 1910 && y <= 2030) {
      year = y;
      break;
    }
  }
  if (!year) {
    const trailingYear = s.match(/\b((?:19|20)\d{2})\s*$/);
    if (trailingYear) {
      const y = Number(trailingYear[1]);
      if (y >= 1910 && y <= 2030) year = y;
    }
  }

  // Remove trailing parenthetical tags like (2022), (US), (GB), (UK), (CA), (4K), (MULTI), (Kor Sub)
  s = s.replace(
    /\s*[(\[](?:\d{4}|US|UK|GB|CA|AU|NZ|IE|EN|ENG|4K|UHD|HD|FHD|HDR|DV|MULTI|SUB|DUB|HEVC|BLURAY|3840P|2160P|1080P|KOR\s*SUB|ENG\s*SUB)[)\]]/gi,
    ''
  );
  // Remove trailing quality words
  s = s.replace(/\s+(?:4K|UHD|2160P|3840P|1080P|HDR10\+?|DOLBY\s*VISION|DOLBY\s*AUDIO|BLURAY|MULTI-?SUBS?|HEVC)\s*$/gi, '');
  s = s.replace(/\s*[-:|]\s*$/, '').replace(/\s+/g, ' ').trim();

  return {
    title: s || normalizeFancyText(rawName),
    year,
  };
}

export function normalizeTitleKey(title = '') {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function inferGenresFromCategory(cleanCatName = '') {
  const upper = cleanCatName.toUpperCase();
  const genres = [];
  const map = [
    ['ACTION', 'Action'],
    ['ADVENTURE', 'Adventure'],
    ['COMEDY', 'Comedy'],
    ['STAND-UP', 'Comedy'],
    ['DRAMA', 'Drama'],
    ['HORROR', 'Horror'],
    ['THRILLER', 'Thriller'],
    ['SCIENCE FICTION', 'Science Fiction'],
    ['SCI-FI', 'Science Fiction'],
    ['ROMANCE', 'Romance'],
    ['DOCUMENTAR', 'Documentary'],
    ['DOCU-', 'Documentary'],
    ['KIDS', 'Family'],
    ['FAMILY', 'Family'],
    ['ANIME', 'Animation'],
    ['ANIMI', 'Animation'],
    ['MANGA', 'Animation'],
    ['WESTERN', 'Western'],
    ['MUSICAL', 'Music'],
    ['MUSIC', 'Music'],
    ['REALITY', 'Reality'],
    ['CRIME', 'Crime'],
    ['MYSTERY', 'Mystery'],
    ['FANTASY', 'Fantasy'],
  ];
  for (const [needle, genre] of map) {
    if (upper.includes(needle) && !genres.includes(genre)) {
      genres.push(genre);
    }
  }
  return genres;
}
