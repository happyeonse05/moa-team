const ANSWERS = new Set(['met', 'not-met', 'needs-check']);
const CRITERION_TYPES = new Set(['required', 'preferred']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasJsonRecordShape(value) {
  if (!isRecord(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Reflect.ownKeys(value).every(key => {
    if (typeof key !== 'string') return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor?.enumerable && Object.hasOwn(descriptor, 'value');
  });
}

function criteriaFor(notice) {
  const criteria = isRecord(notice) && Array.isArray(notice.criteria) ? notice.criteria : [];
  const types = isRecord(notice) && Array.isArray(notice.criterionTypes) ? notice.criterionTypes : [];
  return criteria.map((criterion, index) => {
    const structured = hasJsonRecordShape(criterion);
    const structuredLabel = structured
      ? Object.getOwnPropertyDescriptor(criterion, 'label')?.value
      : null;
    const label = typeof criterion === 'string'
      ? criterion
      : typeof structuredLabel === 'string'
        ? structuredLabel
        : '';
    const normalizedLabel = label.normalize('NFKC').trim().replace(/\\s+/gu, ' ').toLocaleLowerCase('ko-KR');
    const type = types[index];
    const descriptor = typeof criterion === 'string'
      ? normalizedLabel
      : typeof structuredLabel === 'string'
        ? { ...criterion, label: normalizedLabel }
        : null;
    const serializedDescriptor = descriptor === null ? null : stableJson(descriptor);
    return {
      key: normalizedLabel && serializedDescriptor !== null && CRITERION_TYPES.has(type)
        ? JSON.stringify([type, serializedDescriptor])
        : null,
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

function stableJson(value, ancestors = new Set()) {
  if (value === null) return JSON.stringify(['null']);
  if (typeof value === 'string') return JSON.stringify(['string', value]);
  if (typeof value === 'boolean') return JSON.stringify(['boolean', value]);
  if (typeof value === 'number') {
    return Number.isFinite(value)
      ? JSON.stringify(['number', Object.is(value, -0) ? 0 : value])
      : null;
  }
  if (typeof value !== 'object' || ancestors.has(value)) return null;

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype
        || Reflect.ownKeys(value).length !== value.length + 1) return null;
      const items = [];
      for (let index = 0; index < value.length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
        const serialized = stableJson(descriptor.value, ancestors);
        if (serialized === null) return null;
        items.push(serialized);
      }
      return JSON.stringify(['array', items]);
    }

    if (!hasJsonRecordShape(value)) return null;
    const entries = [];
    for (const key of Object.keys(value).sort()) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      const serialized = stableJson(descriptor.value, ancestors);
      if (serialized === null) return null;
      entries.push([key, serialized]);
    }
    return JSON.stringify(['object', entries]);
  } finally {
    ancestors.delete(value);
  }
}

function documentSnapshots(notice) {
  const docs = isRecord(notice) && Array.isArray(notice.docs) ? notice.docs : [];
  const snapshots = new Map();
  const counts = new Map();

  for (const document of docs) {
    const record = hasJsonRecordShape(document);
    const id = typeof document === 'string'
      ? document
      : record && typeof Object.getOwnPropertyDescriptor(document, 'id')?.value === 'string'
        ? Object.getOwnPropertyDescriptor(document, 'id').value
        : '';
    if (!id || !id.trim() || id !== id.trim()) continue;

    counts.set(id, (counts.get(id) || 0) + 1);
    if (record) {
      const details = Object.fromEntries(
        Object.keys(document).filter(key => key !== 'id').sort().map(key => [
          key,
          Object.getOwnPropertyDescriptor(document, key).value
        ])
      );
      snapshots.set(id, stableJson(details));
    } else if (!snapshots.has(id)) {
      snapshots.set(id, stableJson({}));
    }
  }

  for (const [id, count] of counts) {
    if (count > 1) snapshots.set(id, null);
  }
  return snapshots;
}

/**
 * Reconcile saved checklist answers after an official notice snapshot changes.
 * Answers follow a criterion only when its normalized label, full descriptor,
 * and declared type still match uniquely in both snapshots. Ambiguous or new criteria need review.
 * Completed documents survive only while their unique IDs and descriptors remain unchanged.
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
  const nextDocuments = documentSnapshots(nextNotice);
  const previousDocuments = documentSnapshots(previousNotice);
  const checked = [...nextDocuments.entries()]
    .filter(([id, snapshot]) => completed.has(id)
      && snapshot !== null
      && (previousNotice === null || previousDocuments.get(id) === snapshot))
    .map(([id]) => id);

  return Object.freeze({
    criteriaStatus: Object.freeze(criteriaStatus),
    checked: Object.freeze(checked)
  });
}

function assertJsonCompatible(value, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (typeof value !== 'object' || ancestors.has(value)) {
    throw new TypeError('previousUserState must contain JSON-compatible data');
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) {
        throw new TypeError('previousUserState must contain JSON-compatible data');
      }
      for (const key of Reflect.ownKeys(value)) {
        if (key === 'length') continue;
        if (typeof key !== 'string' || !Number.isSafeInteger(Number(key)) || Number(key) < 0
          || String(Number(key)) !== key || Number(key) >= value.length) {
          throw new TypeError('previousUserState must contain JSON-compatible data');
        }
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) {
          throw new TypeError('previousUserState must contain JSON-compatible data');
        }
        assertJsonCompatible(descriptor.value, ancestors);
      }
      if (Object.keys(value).length !== value.length) {
        throw new TypeError('previousUserState must contain JSON-compatible data');
      }
      return;
    }

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError('previousUserState must contain JSON-compatible data');
    }
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') {
        throw new TypeError('previousUserState must contain JSON-compatible data');
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) {
        throw new TypeError('previousUserState must contain JSON-compatible data');
      }
      assertJsonCompatible(descriptor.value, ancestors);
    }
  } finally {
    ancestors.delete(value);
  }
}

function copyUserState(value) {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) throw new TypeError('previousUserState must be an object');

  let serialized;
  try {
    assertJsonCompatible(value);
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

