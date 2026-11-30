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
    const normalizedLabel = label.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('ko-KR');
    const type = types[index];
    return {
      key: normalizedLabel && CRITERION_TYPES.has(type) ? JSON.stringify([type, normalizedLabel]) : null,
      type,
      label: normalizedLabel
    };
  });
}

function countsByKey(criteria) {
  const counts = new Map();
  for (const { key } of criteria) {
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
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
 * Answers follow a criterion only when its normalized label and declared type
 * still match uniquely in both snapshots. Ambiguous or new criteria need review.
 * Completed documents survive only while their stable document IDs remain.
 */
export function reconcileOpportunityChecklist({
  previousNotice = null,
  previousUserState = {},
  nextNotice
} = {}) {
  if (!isRecord(nextNotice)) throw new TypeError('nextNotice must be an object');

  const previousCriteria = criteriaFor(previousNotice);
  const nextCriteria = criteriaFor(nextNotice);
  const previousCounts = countsByKey(previousCriteria);
  const nextCounts = countsByKey(nextCriteria);
  const previousStatuses = isRecord(previousUserState) && Array.isArray(previousUserState.criteriaStatus)
    ? previousUserState.criteriaStatus
    : [];
  const answersByKey = new Map();

  previousCriteria.forEach(({ key }, index) => {
    if (!key || previousCounts.get(key) !== 1) return;
    const answer = ANSWERS.has(previousStatuses[index]) ? previousStatuses[index] : 'needs-check';
    answersByKey.set(key, answer);
  });

  const criteriaStatus = nextCriteria.map(({ key }) =>
    key && nextCounts.get(key) === 1 && answersByKey.has(key)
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

function copyUserState(value) {
  if (!isRecord(value)) return {};
  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new TypeError('previousUserState must contain JSON-compatible data');
  }
  if (typeof serialized !== 'string') {
    throw new TypeError('previousUserState must contain JSON-compatible data');
  }
  const copy = JSON.parse(serialized);
  if (!isRecord(copy)) throw new TypeError('previousUserState must be an object');
  return copy;
}

/**
 * Reconcile checklist fields while retaining unrelated persisted user data.
 * Local-storage-backed application state is JSON data; non-serializable state
 * is rejected so callers cannot accidentally overwrite it with a partial copy.
 */
export function reconcileOpportunityUserState(options = {}) {
  const input = isRecord(options) ? options : {};
  const previousUserState = copyUserState(input.previousUserState);
  const checklist = reconcileOpportunityChecklist({
    ...input,
    previousUserState
  });

  return Object.freeze({
    ...previousUserState,
    criteriaStatus: checklist.criteriaStatus,
    checked: checklist.checked
  });
}

