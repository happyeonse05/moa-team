const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const CRITERION_STATES = new Set(['met', 'not-met', 'needs-check']);
const DECISION_ORDER = Object.freeze({
  recommended: 0,
  'needs-check': 1,
  'not-eligible': 2,
  'needs-verification': 3,
  closed: 4
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function koreaDateOnly(now = new Date()) {
  if (!(now instanceof Date) || !Number.isFinite(now.valueOf())) {
    throw new TypeError('now must be a valid Date');
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

function localToday() {
  return koreaDateOnly();
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function checkedSource(notice, today) {
  const source = isRecord(notice.source) ? notice.source : {};
  let url = null;
  try {
    const parsed = new URL(String(source.url || ''));
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) url = parsed.href;
  } catch {}
  const checkedAt = source.checkedAt;
  const valid = notice.isExample !== true
    && source.verified === true
    && !!url
    && validDateOnly(checkedAt)
    && validDateOnly(today)
    && checkedAt <= today;
  return { valid, url, checkedAt: validDateOnly(checkedAt) ? checkedAt : null };
}

function stateFor(statesById, id) {
  if (statesById instanceof Map) return statesById.get(id) || {};
  if (isRecord(statesById)) return isRecord(statesById[id]) ? statesById[id] : {};
  return {};
}

function criterionText(value) {
  if (typeof value === 'string') return value.trim();
  if (isRecord(value) && typeof value.label === 'string') return value.label.trim();
  return '';
}

function ratioCompare(leftMet, leftTotal, rightMet, rightTotal) {
  if (!leftTotal || !rightTotal) return Number(rightTotal > 0) - Number(leftTotal > 0);
  return rightMet * leftTotal - leftMet * rightTotal;
}

/**
 * Compare opportunities using only their checked source, declared criteria,
 * explicit user answers, and checklist state. A preferred criterion never
 * blocks eligibility; an unknown or missing required criterion does.
 */
export function compareOpportunities(opportunities, statesById = {}, { today = localToday() } = {}) {
  if (!Array.isArray(opportunities)) throw new TypeError('opportunities must be an array');
  if (!validDateOnly(today)) throw new TypeError('today must be a valid YYYY-MM-DD date');

  const ids = new Set();
  const rows = opportunities.map((notice, index) => {
    if (!isRecord(notice) || typeof notice.id !== 'string' || !notice.id.trim()) {
      throw new TypeError('each opportunity needs a non-empty string id');
    }
    if (ids.has(notice.id)) throw new TypeError('opportunity ids must be unique');
    ids.add(notice.id);

    const criteria = Array.isArray(notice.criteria) ? notice.criteria : [];
    const types = Array.isArray(notice.criterionTypes) ? notice.criterionTypes : [];
    const state = stateFor(statesById, notice.id);
    const statuses = Array.isArray(state.criteriaStatus) ? state.criteriaStatus : [];
    const required = [];
    const preferred = [];
    const unknown = [];

    criteria.forEach((criterion, criterionIndex) => {
      const text = criterionText(criterion);
      const label = text || '이름 없는 자격 조건';
      const type = types[criterionIndex];
      const answer = CRITERION_STATES.has(statuses[criterionIndex]) ? statuses[criterionIndex] : 'needs-check';
      const item = { label, answer };
      if (!text) unknown.push(item);
      else if (type === 'required') required.push(item);
      else if (type === 'preferred') preferred.push(item);
      else unknown.push(item);
    });
    for (let index = criteria.length; index < types.length; index++) {
      unknown.push({ label: '자격 조건 없이 유형만 지정됨', answer: 'needs-check' });
    }

    const requiredNotMet = required.filter(item => item.answer === 'not-met');
    const requiredNeedsCheck = required.filter(item => item.answer === 'needs-check');
    const requiredMet = required.filter(item => item.answer === 'met');
    const preferredMet = preferred.filter(item => item.answer === 'met');
    const source = checkedSource(notice, today);
    const rawStatus = typeof notice.status === 'string' ? notice.status.toLowerCase() : '';
    const deadline = typeof notice.deadline === 'string' && validDateOnly(notice.deadline) ? notice.deadline : null;
    const isClosed = ['closed', 'expired'].includes(rawStatus) || (deadline && deadline < today);
    const criteriaMissing = criteria.length === 0;
    let decision = 'recommended';

    if (!source.valid) decision = 'needs-verification';
    else if (isClosed) decision = 'closed';
    else if (requiredNotMet.length) decision = 'not-eligible';
    else if (criteriaMissing || required.length === 0 || unknown.length || requiredNeedsCheck.length) decision = 'needs-check';

    const documents = Array.isArray(notice.docs) ? notice.docs : [];
    const checkedDocuments = new Set(Array.isArray(state.checked) ? state.checked.filter(value => typeof value === 'string') : []);
    const documentIds = [...new Set(documents.map(document => {
      if (typeof document === 'string') return document;
      if (isRecord(document) && typeof document.id === 'string') return document.id;
      return '';
    }).filter(Boolean))];
    const preparedDocuments = documentIds.filter(id => checkedDocuments.has(id));
    const missingDocuments = documentIds.filter(id => !checkedDocuments.has(id));

    const reasons = [];
    if (source.valid) reasons.push('출처 확인 ' + source.checkedAt);
    else reasons.push('공식 출처와 확인 날짜 검토 필요');
    if (isClosed && source.valid) reasons.push('종료되었거나 신청 기한이 지남');
    if (required.length) {
      if (requiredNotMet.length) reasons.push('필수 자격 미충족: ' + requiredNotMet.map(item => item.label).join(', '));
      else if (requiredNeedsCheck.length) reasons.push('필수 자격 확인 필요: ' + requiredNeedsCheck.map(item => item.label).join(', '));
      else reasons.push('필수 자격 ' + requiredMet.length + '/' + required.length + ' 충족');
    } else {
      reasons.push('필수 자격 기준을 확인할 수 없음');
    }
    if (unknown.length) reasons.push('유형이 구분되지 않은 자격 확인 필요: ' + unknown.map(item => item.label).join(', '));
    if (preferred.length) {
      const unresolvedPreferred = preferred.filter(item => item.answer !== 'met').length;
      reasons.push('선호 조건 ' + preferredMet.length + '/' + preferred.length + ' 충족' + (unresolvedPreferred ? ' (미충족·미확인 조건은 필수 자격 판정에 반영하지 않음)' : ''));
    }
    reasons.push('서류 준비 ' + preparedDocuments.length + '/' + documentIds.length);

    return {
      id: notice.id,
      title: typeof notice.name === 'string' ? notice.name : (typeof notice.title === 'string' ? notice.title : ''),
      decision,
      source: { verified: source.valid, url: source.url, checkedAt: source.checkedAt },
      required: { met: requiredMet.length, total: required.length, notMet: requiredNotMet.map(item => item.label), needsCheck: requiredNeedsCheck.map(item => item.label) },
      preferred: { met: preferredMet.length, total: preferred.length, unresolved: preferred.filter(item => item.answer !== 'met').map(item => item.label) },
      documents: { prepared: preparedDocuments.length, total: documentIds.length, missing: missingDocuments },
      deadline,
      reasons,
      _index: index
    };
  });

  rows.sort((left, right) => {
    const byDecision = DECISION_ORDER[left.decision] - DECISION_ORDER[right.decision];
    if (byDecision) return byDecision;
    const byPreferred = ratioCompare(left.preferred.met, left.preferred.total, right.preferred.met, right.preferred.total);
    if (byPreferred) return byPreferred;
    const byDocuments = ratioCompare(left.documents.prepared, left.documents.total, right.documents.prepared, right.documents.total);
    if (byDocuments) return byDocuments;
    return left._index - right._index;
  });

  return rows.map(({ _index, ...row }) => row);
}


/**
 * Build a side-by-side view without turning missing data into a negative answer.
 * Each criterion row keeps its own status per opportunity; absent criteria stay
 * absent from that cell, while incomplete eligibility is surfaced as a data row.
 */
export function compareOpportunityMatrix(opportunities, statesById = {}, { today = localToday() } = {}) {
  const ranked = compareOpportunities(opportunities, statesById, { today });
  const rows = new Map();

  function addCell(type, label, id, answer, kind = 'criterion') {
    const key = type + ':' + label.toLocaleLowerCase('ko-KR');
    if (!rows.has(key)) rows.set(key, { key, type, label, kind, cells: {} });
    const row = rows.get(key);
    if (!row.cells[id]) row.cells[id] = [];
    row.cells[id].push(answer);
  }

  for (const notice of opportunities) {
    const criteria = Array.isArray(notice.criteria) ? notice.criteria : [];
    const types = Array.isArray(notice.criterionTypes) ? notice.criterionTypes : [];
    const state = stateFor(statesById, notice.id);
    const statuses = Array.isArray(state.criteriaStatus) ? state.criteriaStatus : [];

    if (!criteria.length) {
      addCell('required', '필수 자격 기준 입력 필요', notice.id, 'needs-check', 'missing-data');
    }

    criteria.forEach((criterion, index) => {
      const text = criterionText(criterion);
      const label = text || '이름 없는 자격 조건';
      const declaredType = types[index];
      const type = text && (declaredType === 'required' || declaredType === 'preferred') ? declaredType : 'unknown';
      const answer = CRITERION_STATES.has(statuses[index]) ? statuses[index] : 'needs-check';
      addCell(type, label, notice.id, answer);
    });

    for (let index = criteria.length; index < types.length; index++) {
      addCell('unknown', '자격 조건 없이 유형만 지정됨', notice.id, 'needs-check');
    }
  }

  return {
    columns: ranked.map(({ id, title, decision, source, required, preferred, documents, deadline }) => ({
      id, title, decision, source, required, preferred, documents, deadline
    })),
    criteria: [...rows.values()]
  };
}

