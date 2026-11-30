import {
  CURATED_OFFICIAL_PORTALS,
  findCuratedOfficialPortalsByCategory
} from './official-source-catalog.mjs';
import { evaluateCuratedOfficialSource } from './source-policy.mjs';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Return curated portals for a category (or "all") with their directory
 * source checks. This evaluates portal URLs and catalog check dates only; it
 * does not verify an individual notice, publisher, eligibility rule, deadline,
 * or application status.
 */
export function evaluateCuratedOfficialPortalsByCategory(category, options = {}) {
  if (!isRecord(options)) throw new TypeError('options must be an object');

  const normalizedCategory = typeof category === 'string'
    ? category.trim().toLowerCase()
    : '';
  const portals = normalizedCategory === 'all'
    ? CURATED_OFFICIAL_PORTALS
    : findCuratedOfficialPortalsByCategory(category);

  return Object.freeze(portals.map(portal => {
    const sourceCheck = evaluateCuratedOfficialSource({
      url: portal.referenceUrl,
      checkedAt: portal.checkedAt
    }, options);

    return Object.freeze({
      portal,
      sourceCheck: Object.freeze(sourceCheck)
    });
  }));
}
