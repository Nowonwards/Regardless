export const PINTEREST_TITLE_MAX_CHARS = 100;
export const PINTEREST_DESCRIPTION_MAX_CHARS = 800;
export const PINTEREST_ALT_TEXT_MAX_CHARS = 500;
export const AFFILIATE_DISCLOSURE_LINE =
  'Affiliate link — I may earn a small commission at no extra cost to you. #affiliate';

const BLOCKED_SHORTENER_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'ow.ly',
  'shorturl.at',
  'rb.gy',
  'is.gd',
  'buff.ly',
  'goo.gl',
]);

export interface AffiliateUrlValidation {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  isShortener: boolean;
  error?: string;
  warning?: string;
}

export interface AffiliateProductRow {
  productName: string;
  affiliateUrl: string;
  imageUrl?: string;
  boardName?: string;
  boardId?: string;
  niche?: string;
  notes?: string;
  scheduledAt?: string;
}

/**
 * Validates a Pinterest destination/affiliate URL and warns about blocked URL shorteners.
 */
export function validateAffiliateDestinationUrl(
  rawUrl?: string | null
): AffiliateUrlValidation {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: true, isShortener: false };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      isShortener: false,
      error: 'Enter a valid full URL starting with https:// or http://',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      isShortener: false,
      error: 'Affiliate URL must use https:// or http://',
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const isShortener = BLOCKED_SHORTENER_HOSTS.has(hostname);

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
    isShortener,
    ...(isShortener
      ? {
          warning: `Pinterest often blocks link shorteners (${hostname}). Use the direct affiliate URL or your own domain.`,
        }
      : {}),
  };
}

/**
 * Ensures a Pinterest description includes an FTC/Pinterest affiliate disclosure once
 * when enabled, while respecting Pinterest's 800-character description limit.
 */
export function appendAffiliateDisclosure(
  description: string,
  enabled?: boolean
): string {
  const base = String(description || '').trim();
  if (!enabled) {
    return base.slice(0, PINTEREST_DESCRIPTION_MAX_CHARS);
  }

  const lower = base.toLowerCase();
  const alreadyDisclosed =
    lower.includes('#affiliate') ||
    lower.includes('#ad') ||
    lower.includes('affiliate link') ||
    lower.includes('may earn a small commission') ||
    lower.includes('commission');

  if (alreadyDisclosed) {
    return base.slice(0, PINTEREST_DESCRIPTION_MAX_CHARS);
  }

  const suffix = `\n\n${AFFILIATE_DISCLOSURE_LINE}`;
  if (!base) {
    return AFFILIATE_DISCLOSURE_LINE.slice(0, PINTEREST_DESCRIPTION_MAX_CHARS);
  }

  const maxBaseLen = Math.max(0, PINTEREST_DESCRIPTION_MAX_CHARS - suffix.length);
  const trimmedBase =
    base.length > maxBaseLen ? `${base.slice(0, Math.max(0, maxBaseLen - 1)).trimEnd()}…` : base;

  return `${trimmedBase}${suffix}`;
}

/**
 * Parses a single RFC-4180 CSV line supporting quoted fields and escaped double quotes.
 */
function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeHeaderKey(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Parses a product affiliate sheet CSV string into normalized product rows.
 * Supported columns: product_name, affiliate_url, image_url, board_name, board_id, niche, notes, scheduled_at.
 */
export function parseAffiliateSheetCsv(csvText: string): AffiliateProductRow[] {
  const lines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map(normalizeHeaderKey);
  const rows: AffiliateProductRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) record[h] = (values[idx] || '').trim();
    });

    const productName = record.product_name || record.title || record.name || '';
    const affiliateUrl =
      record.affiliate_url || record.destination_url || record.link || record.url || '';

    if (!productName || !affiliateUrl) continue;

    rows.push({
      productName,
      affiliateUrl,
      ...(record.image_url || record.image ? { imageUrl: record.image_url || record.image } : {}),
      ...(record.board_name || record.board ? { boardName: record.board_name || record.board } : {}),
      ...(record.board_id ? { boardId: record.board_id } : {}),
      ...(record.niche || record.keywords || record.tags
        ? { niche: record.niche || record.keywords || record.tags }
        : {}),
      ...(record.notes || record.description
        ? { notes: record.notes || record.description }
        : {}),
      ...(record.scheduled_at ? { scheduledAt: record.scheduled_at } : {}),
    });
  }

  return rows;
}
