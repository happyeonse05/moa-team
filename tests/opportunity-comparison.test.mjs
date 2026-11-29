import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareOpportunities, compareOpportunityMatrix, koreaDateOnly } from './comparison.mjs';

const today = '2026-11-29';
const verifiedSource = {
  url: 'https://official.example.gov/opportunity/1',
  checkedAt: today,
  verified: true
};
const opportunity = overrides => ({
  id: 'notice-1',
  name: '청년 지원 공고',
  isExample: false,
  source: verifiedSource,
  status: 'open',
  deadline: '2026-12-31',
  criteria: ['대학생'],
  criterionTypes: ['required'],
  docs: ['enrollment', 'application'],
  ...overrides
});

test('a checked source and met required criteria can be recommended while unchecked preferences remain non-blocking', () => {
  const notice = opportunity({
    criteria: ['대학생', '지역 거주'],
    criterionTypes: ['required', 'preferred']
  });
  const [result] = compareOpportunities([notice], {
    [notice.id]: { criteriaStatus: ['met', 'needs-check'], checked: ['enrollment'] }
  }, { today });

  assert.equal(result.decision, 'recommended');
  assert.deepEqual(result.required, { met: 1, total: 1, notMet: [], needsCheck: [] });
  assert.deepEqual(result.preferred, { met: 0, total: 1, unresolved: ['지역 거주'] });
  assert.deepEqual(result.documents, { prepared: 1, total: 2, missing: ['application'] });
  assert.ok(result.reasons.includes('필수 자격 1/1 충족'));
  assert.ok(result.reasons.some(reason => reason.includes('선호 조건 0/1') && reason.includes('필수 자격 판정에 반영하지 않음')));
  assert.deepEqual(notice.criteria, ['대학생', '지역 거주']);
});

test('explicitly unmet required criteria block recommendation; missing and unknown required answers need review', () => {
  const unmet = opportunity({ id: 'unmet' });
  const missing = opportunity({ id: 'missing' });
  const unknownType = opportunity({ id: 'unknown-type', criterionTypes: ['uncategorized'] });
  const results = compareOpportunities([unmet, missing, unknownType], {
    unmet: { criteriaStatus: ['not-met'] },
    missing: { criteriaStatus: [] },
    'unknown-type': { criteriaStatus: ['met'] }
  }, { today });

  assert.equal(results.find(item => item.id === 'unmet').decision, 'not-eligible');
  assert.ok(results.find(item => item.id === 'unmet').reasons.some(reason => reason.includes('필수 자격 미충족')));
  assert.equal(results.find(item => item.id === 'missing').decision, 'needs-check');
  assert.equal(results.find(item => item.id === 'unknown-type').decision, 'needs-check');
});

test('empty eligibility data does not become a recommendation', () => {
  const noCriteria = opportunity({ criteria: [], criterionTypes: [] });
  const onlyPreferred = opportunity({ id: 'only-preferred', criteria: ['지역 거주'], criterionTypes: ['preferred'] });
  const results = compareOpportunities([noCriteria, onlyPreferred], {
    'only-preferred': { criteriaStatus: ['met'] }
  }, { today });

  assert.ok(results.every(item => item.decision === 'needs-check'));
  assert.ok(results.every(item => item.reasons.includes('필수 자격 기준을 확인할 수 없음')));
});

test('blank criteria and unmatched criterion types require review', () => {
  const blank = opportunity({ id: 'blank', criteria: ['   '], criterionTypes: ['required'] });
  const extraType = opportunity({ id: 'extra-type', criteria: ['대학생'], criterionTypes: ['required', 'preferred'] });
  const results = compareOpportunities([blank, extraType], {
    blank: { criteriaStatus: ['met'] },
    'extra-type': { criteriaStatus: ['met'] }
  }, { today });

  assert.ok(results.every(item => item.decision === 'needs-check'));
  assert.ok(results.every(item => item.reasons.some(reason => reason.includes('유형이 구분되지 않은 자격 확인 필요'))));
});

test('unverified, example, expired, and closed notices are never recommended', () => {
  const unverified = opportunity({ id: 'unverified', source: { ...verifiedSource, verified: false } });
  const example = opportunity({ id: 'example', isExample: true });
  const futureCheck = opportunity({ id: 'future-check', source: { ...verifiedSource, checkedAt: '2026-11-30' } });
  const expired = opportunity({ id: 'expired', deadline: '2026-11-28' });
  const closed = opportunity({ id: 'closed', status: 'closed' });
  const results = compareOpportunities([unverified, example, futureCheck, expired, closed], {
    unverified: { criteriaStatus: ['met'] },
    example: { criteriaStatus: ['met'] },
    'future-check': { criteriaStatus: ['met'] },
    expired: { criteriaStatus: ['met'] },
    closed: { criteriaStatus: ['met'] }
  }, { today });

  assert.deepEqual(results.map(item => [item.id, item.decision]), [
    ['unverified', 'needs-verification'],
    ['example', 'needs-verification'],
    ['future-check', 'needs-verification'],
    ['expired', 'closed'],
    ['closed', 'closed']
  ]);
  assert.ok(results.slice(0, 3).every(item => item.source.verified === false));
});

test('comparison ranks only after decision safety, then compares preference and checklist completion rates', () => {
  const candidates = [
    opportunity({ id: 'review', criteria: ['대학생'], criterionTypes: ['required'] }),
    opportunity({ id: 'low', criteria: ['대학생', '지역 거주'], criterionTypes: ['required', 'preferred'] }),
    opportunity({ id: 'best', criteria: ['대학생', '지역 거주'], criterionTypes: ['required', 'preferred'] }),
    opportunity({ id: 'blocked', criteria: ['대학생'], criterionTypes: ['required'] }),
    opportunity({ id: 'unverified', source: { ...verifiedSource, verified: false } }),
    opportunity({ id: 'closed', status: 'closed' })
  ];
  const states = new Map([
    ['review', { criteriaStatus: ['needs-check'] }],
    ['low', { criteriaStatus: ['met', 'needs-check'], checked: [] }],
    ['best', { criteriaStatus: ['met', 'met'], checked: ['enrollment', 'application'] }],
    ['blocked', { criteriaStatus: ['not-met'] }],
    ['unverified', { criteriaStatus: ['met'] }],
    ['closed', { criteriaStatus: ['met'] }]
  ]);

  const results = compareOpportunities(candidates, states, { today });
  assert.deepEqual(results.map(item => [item.id, item.decision]), [
    ['best', 'recommended'],
    ['low', 'recommended'],
    ['review', 'needs-check'],
    ['blocked', 'not-eligible'],
    ['unverified', 'needs-verification'],
    ['closed', 'closed']
  ]);
});

test('invalid dates, duplicate ids, and malformed lists are rejected', () => {
  assert.throws(() => compareOpportunities([], {}, { today: '2026-02-30' }), /valid YYYY-MM-DD/);
  assert.throws(() => compareOpportunities({}, {}, { today }), /opportunities must be an array/);
  assert.throws(() => compareOpportunities([opportunity(), opportunity()], {}, { today }), /ids must be unique/);
  assert.throws(() => compareOpportunities([{ name: 'missing id' }], {}, { today }), /non-empty string id/);
});


test('comparison matrix shows each opportunity side by side without scoring missing criteria as unmet', () => {
  const complete = opportunity({
    id: 'matrix-complete',
    criteria: ['대학생', '지역 거주'],
    criterionTypes: ['required', 'preferred']
  });
  const review = opportunity({
    id: 'matrix-review',
    criteria: ['대학생', '지역 거주'],
    criterionTypes: ['required', 'preferred']
  });
  const noCriteria = opportunity({
    id: 'matrix-no-criteria',
    criteria: [],
    criterionTypes: []
  });
  const matrix = compareOpportunityMatrix([review, noCriteria, complete], {
    'matrix-review': { criteriaStatus: ['met', 'needs-check'] },
    'matrix-complete': { criteriaStatus: ['met', 'met'], checked: ['enrollment', 'application'] }
  }, { today });

  assert.deepEqual(matrix.columns.map(column => column.id), ['matrix-complete', 'matrix-review', 'matrix-no-criteria']);
  assert.equal(matrix.columns.find(column => column.id === 'matrix-no-criteria').decision, 'needs-check');
  const required = matrix.criteria.find(row => row.type === 'required' && row.label === '대학생');
  const preferred = matrix.criteria.find(row => row.type === 'preferred' && row.label === '지역 거주');
  const missing = matrix.criteria.find(row => row.kind === 'missing-data');

  assert.deepEqual(required.cells['matrix-complete'], ['met']);
  assert.deepEqual(required.cells['matrix-review'], ['met']);
  assert.equal(Object.hasOwn(required.cells, 'matrix-no-criteria'), false);
  assert.deepEqual(preferred.cells['matrix-complete'], ['met']);
  assert.deepEqual(preferred.cells['matrix-review'], ['needs-check']);
  assert.equal(Object.hasOwn(preferred.cells, 'matrix-no-criteria'), false);
  assert.deepEqual(missing.cells['matrix-no-criteria'], ['needs-check']);
});

test('comparison matrix keeps unverified source and unmatched eligibility visible', () => {
  const unverified = opportunity({
    id: 'matrix-unverified',
    source: { ...verifiedSource, verified: false },
    criteria: ['대학생', ''],
    criterionTypes: ['required', 'required', 'preferred']
  });
  const matrix = compareOpportunityMatrix([unverified], {}, { today });

  assert.equal(matrix.columns[0].decision, 'needs-verification');
  assert.equal(matrix.columns[0].source.verified, false);
  assert.ok(matrix.criteria.some(row => row.type === 'unknown' && row.label === '이름 없는 자격 조건' && row.cells['matrix-unverified'][0] === 'needs-check'));
  assert.ok(matrix.criteria.some(row => row.type === 'unknown' && row.label === '자격 조건 없이 유형만 지정됨' && row.cells['matrix-unverified'][0] === 'needs-check'));
});



test('duplicate checklist document ids count only once in comparison readiness', () => {
  const notice = opportunity({
    id: 'duplicate-docs',
    docs: ['application', 'application', { id: 'proof' }, { id: 'proof' }, { name: 'missing id' }, null]
  });
  const [result] = compareOpportunities([notice], {
    [notice.id]: { criteriaStatus: ['met'], checked: ['application', 'unknown-id'] }
  }, { today });

  assert.deepEqual(result.documents, { prepared: 1, total: 2, missing: ['proof'] });
});


test('implicit comparison dates follow Korea time across midnight regardless of runtime timezone', t => {
  assert.equal(koreaDateOnly(new Date('2026-11-29T14:59:59.999Z')), '2026-11-29');
  assert.equal(koreaDateOnly(new Date('2026-11-29T15:00:00.000Z')), '2026-11-30');
  assert.throws(() => koreaDateOnly(new Date('invalid')), /valid Date/);

  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T15:00:00.000Z') });
  const notice = opportunity({ id: 'korea-midnight', deadline: '2026-11-29' });
  const [result] = compareOpportunities([notice], {
    [notice.id]: { criteriaStatus: ['met'] }
  });
  assert.equal(result.decision, 'closed');
});
