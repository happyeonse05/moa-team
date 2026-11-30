const ANSWERS = new Set(['met', 'not-met', 'needs-check']);
const CRITERION_TYPES = new Set(['required', 'preferred']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function criteriaFor(notice) {
  const criteria = isRecord(notice) && Array.isArray(notice.criteria) ? notice.criteria : [];
  const types = isRecord(notice) && Array.isArray(notice.criterionTypes) ? notice.criterionTypes : [];
  return criteria.map((criterion, index) => {
    const label = typeof criterion === 'string'
      ? criterion
      : isRecord(criterion) && typeof criterion.label === 'string'
        ? criterion.label
        : '';
    const normalizedLabel = label.normalize('NFKC').trim().replace(/\\s+/g, ' ').toLocaleLowerCase('ko-KR');
    const type = types[index];
    return {
      key: normalizedLabel && CRITERION_TYPES.has(type) ? type + '\\u0000' + normalizedLabel : null,
      type,
      label: normalizedLabel
    };
  });
}

function documentIds(notice) {
  const docs = isRecord(notice) && Array.isArray(notice.docs) ? notice.docs : [];
  const ids = [];
  const seen = new Set();
  for (const document of docs) {
    const id = typeof document === 'string'
      ? document
      : isRecord(document) && typeof document.id === 'string'
        ? document.id
        : '';
    if (!id || !id.trim() || id !== id.trim() || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Reconcile saved checklist answers after an official notice snapshot changes.
 * Answers follow a criterion only when both its normalized label and declared
 * type still match. New, reworded, or reclassified criteria require review.
 * Completed documents survive only while their stable document IDs remain.
 */
export function reconcileOpportunityChecklist({
  previousNotice = null,
  previousUserState = {},
  nextNotice
} = {}) {
  if (!isRecord(nextNotice)) throw new TypeError('nextNotice must be an object');

  const previousCriteria = criteriaFor(previousNotice);
  const previousStatuses = isRecord(previousUserState) && Array.isArray(previousUserState.criteriaStatus)
    ? previousUserState.criteriaStatus
    : [];
  const answersByKey = new Map();
  const ambiguousKeys = new Set();

  previousCriteria.forEach(({ key }, index) => {
    const answer = ANSWERS.has(previousStatuses[index]) ? previousStatuses[index] : 'needs-check';
    if (!key) return;
    if (answersByKey.has(key)) ambiguousKeys.add(key);
    else answersByKey.set(key, answer);
  });

  const criteriaStatus = criteriaFor(nextNotice).map(({ key }) =>
    key && !ambiguousKeys.has(key) && answersByKey.has(key)
      ? answersByKey.get(key)
      : 'needs-check'
  );

  const completed = new Set(
    isRecord(previousUserState) && Array.isArray(previousUserState.checked)
      ? previousUserState.checked.filter(id => typeof id === 'string')
      : []
  );
  const checked = documentIds(nextNotice).filter(id => completed.has(id));

  return Object.freeze({
    criteriaStatus: Object.freeze(criteriaStatus),
    checked: Object.freeze(checked)
  });
}
