import { findCuratedOfficialPortalsByCategory } from './official-source-catalog.mjs';
import { evaluateCuratedOfficialSource } from './source-policy.mjs';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Return curated portals for a category with their directory source checks.
 *
 * This evaluates only the portal URL and its catalog check date. It does not
 * fetch or verify an individual notice, publisher, eligibility rule, deadline,
 * or application status.
 */
export function evaluateCuratedOfficialPortalsByCategory(category, options = {}) {
  if (!isRecord(options)) throw new TypeError('options must be an object');

  const portals = findCuratedOfficialPortalsByCategory(category);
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
