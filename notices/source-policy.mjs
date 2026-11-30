import { CURATED_OFFICIAL_HOSTS } from './official-source-catalog.mjs';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const DEFAULT_SOURCE_CHECK_MAX_AGE_DAYS = 30;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function daysBetweenDateOnly(start, end) {
  return (Date.parse(end + 'T00:00:00.000Z') - Date.parse(start + 'T00:00:00.000Z')) / 86400000;
}

function seoulToday() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

function normalizeHostname(value) {
  if (typeof value !== 'string') return null;
  const hostname = value.trim().toLowerCase().replace(/\.$/, '');
  if (!hostname || hostname.length > 253 || !hostname.includes('.')) return null;
  if (/[*:/?#@\\]/.test(hostname) || /^\d+(?:\.\d+){3}$/.test(hostname)) return null;

  const labels = hostname.split('.');
  if (labels.some(label => label.length > 63 || !DNS_LABEL.test(label))) return null;
  if (!/[a-z]/.test(labels[labels.length - 1])) return null;
  return hostname;
}

function createResult(status, reason, details = {}) {
  return { status, reason, ...details };
}

/**
 * Check whether a checked HTTPS URL uses an exact host in server-owned config.
 *
 * The source-check date expires after the configured age (30 days by default),
 * so old checks return needs-verification. A host match is still only an
 * allowlist signal; it does not establish that a page is an official notice,
 * confirm its contents, or prove that an application is still open. Callers
 * must keep the host list curated and separately verify the publisher/content.
 */
export function evaluateOfficialSource(source, options = {}) {
  if (!isRecord(options)) throw new TypeError('options must be an object');
  const allowedHosts = options.allowedHosts ?? [];
  const today = options.today ?? seoulToday();
  const maxCheckAgeDays = options.maxCheckAgeDays ?? DEFAULT_SOURCE_CHECK_MAX_AGE_DAYS;
  if (!Array.isArray(allowedHosts)) throw new TypeError('allowedHosts must be an array');
  if (!validDateOnly(today)) throw new TypeError('today must be a valid YYYY-MM-DD date');
  if (!Number.isInteger(maxCheckAgeDays) || maxCheckAgeDays < 0 || maxCheckAgeDays > 365) {
    throw new TypeError('maxCheckAgeDays must be an integer from 0 to 365');
  }

  const normalizedHosts = allowedHosts.map(normalizeHostname);
  if (normalizedHosts.some(host => host === null)) {
    throw new TypeError('allowedHosts entries must be exact DNS hostnames');
  }
  if (normalizedHosts.length === 0) {
    return createResult('needs-verification', 'allowlist-not-configured');
  }
  if (!isRecord(source) || typeof source.url !== 'string' || !source.url.trim()) {
    return createResult('needs-verification', 'source-url-required');
  }

  let url;
  try {
    url = new URL(source.url.trim());
  } catch {
    return createResult('needs-verification', 'invalid-source-url');
  }

  if (url.protocol !== 'https:') {
    return createResult('needs-verification', 'https-required');
  }
  if (url.username || url.password) {
    return createResult('needs-verification', 'credentials-not-allowed');
  }
  if (url.port) {
    return createResult('needs-verification', 'nonstandard-port');
  }

  const hostname = normalizeHostname(url.hostname);
  if (!hostname) {
    return createResult('needs-verification', 'invalid-source-hostname');
  }
  if (!new Set(normalizedHosts).has(hostname)) {
    return createResult('needs-verification', 'host-not-allowlisted', { hostname });
  }
  if (!validDateOnly(source.checkedAt)) {
    return createResult('needs-verification', 'invalid-check-date', { hostname });
  }
  if (source.checkedAt > today) {
    return createResult('needs-verification', 'check-date-in-future', { hostname });
  }

  const checkAgeDays = daysBetweenDateOnly(source.checkedAt, today);
  if (checkAgeDays > maxCheckAgeDays) {
    return createResult('needs-verification', 'check-date-stale', {
      hostname,
      checkedAt: source.checkedAt,
      checkAgeDays,
      maxCheckAgeDays
    });
  }

  url.hash = '';
  return createResult('host-allowlisted', null, {
    hostname,
    checkedAt: source.checkedAt,
    sourceUrl: url.toString(),
    publisherVerified: false
  });
}

/**
 * Apply the repository's curated portal host list. Host matching is still only
 * a directory signal; callers must verify each notice and publisher separately.
 */
export function evaluateCuratedOfficialSource(source, options = {}) {
  if (!isRecord(options)) throw new TypeError('options must be an object');
  return evaluateOfficialSource(source, {
    ...options,
    allowedHosts: CURATED_OFFICIAL_HOSTS
  });
}
