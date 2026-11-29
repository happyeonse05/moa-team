const TRACKED_NOTICE_FIELDS = Object.freeze([
  'title',
  'summary',
  'benefit',
  'deadline',
  'eligibility',
  'requirements',
  'status'
]);

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const TRACKING_PARAM = /^(utm_.+|fbclid|gclid|dclid|mc_cid|mc_eid)$/i;
const CLOSED_STATUSES = new Set(['closed', 'expired']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function localToday() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

function copyJson(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (isRecord(value)) {
    return '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + stableJson(value[key])
    ).join(',') + '}';
  }
  return JSON.stringify(value);
}

function validateNoticeArray(value, name) {
  if (!Array.isArray(value)) throw new TypeError(name + ' must be an array');
  for (const [index, notice] of value.entries()) {
    if (!isRecord(notice) || typeof notice.id !== 'string' || !notice.id.trim()) {
      throw new TypeError(name + '[' + index + '] needs a non-empty string id');
    }
  }
}

export function canonicalSourceUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;

  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' || url.username || url.password) return null;

  url.hash = '';
  const retained = [...url.searchParams.entries()]
    .filter(([key]) => !TRACKING_PARAM.test(key))
    .sort(([keyA, valueA], [keyB, valueB]) => {
      const a = keyA + '\u0000' + valueA;
      const b = keyB + '\u0000' + valueB;
      return a < b ? -1 : a > b ? 1 : 0;
    });
  url.search = '';
  for (const [key, item] of retained) url.searchParams.append(key, item);
  return url.toString();
}

export function hasVerifiedSource(notice, today = localToday()) {
  if (!isRecord(notice) || !isRecord(notice.source)) return false;
  if (notice.source.verified !== true || !canonicalSourceUrl(notice.source.url)) return false;
  const checkedAt = notice.source.checkedAt;
  return validDateOnly(checkedAt) && validDateOnly(today) && checkedAt <= today;
}

export function noticeLifecycleStatus(notice, today = localToday()) {
  if (!hasVerifiedSource(notice, today)) return 'needs-verification';

  const status = typeof notice.status === 'string' ? notice.status.toLowerCase() : '';
  if (CLOSED_STATUSES.has(status)) return 'closed';
  if (validDateOnly(notice.deadline) && notice.deadline < today) return 'closed';
  return 'open';
}

function trackedChanges(previous, incoming) {
  if (!previous) return [];
  return TRACKED_NOTICE_FIELDS.filter(field =>
    Object.hasOwn(incoming, field)
    && stableJson(previous[field]) !== stableJson(incoming[field])
  );
}

/**
 * Merge a fetched notice snapshot while retaining local application state.
 * Source verification is an upstream attestation; this function does not fetch
 * a page or establish that its publisher is official.
 */
export function reconcileNoticeFeed(current = [], fetched = [], { today = localToday() } = {}) {
  validateNoticeArray(current, 'current');
  validateNoticeArray(fetched, 'fetched');
  if (!validDateOnly(today)) throw new TypeError('today must be a valid YYYY-MM-DD date');

  const result = current.map(notice => ({
    ...copyJson(notice),
    changedFields: [],
    duplicateOf: null
  }));
  const positionById = new Map(result.map((notice, index) => [notice.id, index]));
  const existingCount = result.length;
  const claimedExisting = new Set();
  const positionBySource = new Map();

  for (const [index, notice] of result.entries()) {
    const sourceKey = hasVerifiedSource(notice, today) ? canonicalSourceUrl(notice.source?.url) : null;
    if (sourceKey && !positionBySource.has(sourceKey)) positionBySource.set(sourceKey, index);
  }

  for (const incoming of fetched) {
    const sourceKey = hasVerifiedSource(incoming, today) ? canonicalSourceUrl(incoming.source?.url) : null;
    let previousIndex = positionById.has(incoming.id)
      ? positionById.get(incoming.id)
      : sourceKey && positionBySource.has(sourceKey)
        ? positionBySource.get(sourceKey)
        : -1;
    if (previousIndex >= existingCount || claimedExisting.has(previousIndex)) previousIndex = -1;
    if (previousIndex >= 0) claimedExisting.add(previousIndex);
    const previous = previousIndex >= 0 ? result[previousIndex] : null;
    const merged = {
      ...(previous || {}),
      ...copyJson(incoming),
      id: previous?.id || incoming.id,
      userState: previous && Object.hasOwn(previous, 'userState')
        ? copyJson(previous.userState)
        : copyJson(incoming.userState),
      changedFields: trackedChanges(previous, incoming),
      duplicateOf: null
    };

    if (previousIndex >= 0) {
      result[previousIndex] = merged;
      positionById.set(merged.id, previousIndex);
    } else {
      const newIndex = result.length;
      result.push(merged);
      positionById.set(merged.id, newIndex);
    }
  }

  const primaryBySource = new Map();
  for (const notice of result) {
    const sourceKey = hasVerifiedSource(notice, today) ? canonicalSourceUrl(notice.source?.url) : null;
    if (!sourceKey) continue;
    const primary = primaryBySource.get(sourceKey);
    if (primary) notice.duplicateOf = primary.id;
    else primaryBySource.set(sourceKey, notice);
  }

  return result.map(notice => ({
    ...notice,
    lifecycleStatus: noticeLifecycleStatus(notice, today)
  }));
}
