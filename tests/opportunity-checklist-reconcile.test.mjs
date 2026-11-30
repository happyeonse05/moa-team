import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcileOpportunityChecklist } from '../opportunities/checklist-reconcile.mjs';

test('keeps answers with unchanged criteria when the official notice reorders them', () => {
  const previousNotice = {
    criteria: ['만 19세 이상', '국내 거주', { label: '재학생' }],
    criterionTypes: ['required', 'required', 'preferred'],
    docs: [{ id: 'identity' }, { id: 'transcript' }]
  };
  const previousUserState = {
    criteriaStatus: ['met', 'not-met', 'met'],
    checked: ['transcript', 'removed-document', 'transcript']
  };
  const nextNotice = {
    criteria: [{ label: ' 재학생 ' }, '국내 거주', '만 19세 이상', '소득 기준'],
    criterionTypes: ['preferred', 'required', 'required', 'required'],
    docs: ['transcript', { id: 'new-document' }]
  };

  const result = reconcileOpportunityChecklist({ previousNotice, previousUserState, nextNotice });

  assert.deepEqual(result.criteriaStatus, ['met', 'not-met', 'met', 'needs-check']);
  assert.deepEqual(result.checked, ['transcript']);
});

test('resets answers if a criterion changes wording or required/preferred classification', () => {
  const result = reconcileOpportunityChecklist({
    previousNotice: {
      criteria: ['연령 기준', '성년'],
      criterionTypes: ['required', 'required']
    },
    previousUserState: { criteriaStatus: ['met', 'not-met'] },
    nextNotice: {
      criteria: ['연령 기준', '성년'],
      criterionTypes: ['preferred', 'required']
    }
  });
  const reworded = reconcileOpportunityChecklist({
    previousNotice: { criteria: ['연령 기준'], criterionTypes: ['required'] },
    previousUserState: { criteriaStatus: ['met'] },
    nextNotice: { criteria: ['연령 조건'], criterionTypes: ['required'] }
  });

  assert.deepEqual(result.criteriaStatus, ['needs-check', 'not-met']);
  assert.deepEqual(reworded.criteriaStatus, ['needs-check']);
});

test('new criteria and documents start unchecked while removed document checks are discarded', () => {
  const result = reconcileOpportunityChecklist({
    previousNotice: { criteria: ['국내 거주'], criterionTypes: ['required'], docs: ['old-form', 'shared-form'] },
    previousUserState: { criteriaStatus: ['met'], checked: ['old-form', 'shared-form'] },
    nextNotice: { criteria: ['국내 거주', '소득 기준'], criterionTypes: ['required', 'required'], docs: ['shared-form', 'new-form'] }
  });

  assert.deepEqual(result.criteriaStatus, ['met', 'needs-check']);
  assert.deepEqual(result.checked, ['shared-form']);
});

test('ambiguous duplicate prior criteria do not transfer a potentially misapplied answer', () => {
  const result = reconcileOpportunityChecklist({
    previousNotice: { criteria: ['연령 기준', '연령 기준'], criterionTypes: ['required', 'required'] },
    previousUserState: { criteriaStatus: ['met', 'not-met'] },
    nextNotice: { criteria: ['연령 기준'], criterionTypes: ['required'] }
  });

  assert.deepEqual(result.criteriaStatus, ['needs-check']);
});

test('ambiguous duplicate next criteria require review rather than duplicating a saved answer', () => {
  const result = reconcileOpportunityChecklist({
    previousNotice: { criteria: ['연령 기준'], criterionTypes: ['required'] },
    previousUserState: { criteriaStatus: ['met'] },
    nextNotice: {
      criteria: ['연령 기준', '연령 기준'],
      criterionTypes: ['required', 'required']
    }
  });

  assert.deepEqual(result.criteriaStatus, ['needs-check', 'needs-check']);
});

test('invalid saved answers default to needs-check and inputs are not mutated', () => {
  const previousNotice = { criteria: ['국내 거주'], criterionTypes: ['required'], docs: ['form'] };
  const previousUserState = { criteriaStatus: ['complete'], checked: ['form'] };
  const nextNotice = { criteria: ['국내 거주'], criterionTypes: ['required'], docs: ['form'] };
  const snapshots = JSON.stringify([previousNotice, previousUserState, nextNotice]);

  const result = reconcileOpportunityChecklist({ previousNotice, previousUserState, nextNotice });

  assert.deepEqual(result.criteriaStatus, ['needs-check']);
  assert.deepEqual(result.checked, ['form']);
  assert.equal(JSON.stringify([previousNotice, previousUserState, nextNotice]), snapshots);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.criteriaStatus), true);
  assert.equal(Object.isFrozen(result.checked), true);
});

test('requires a next notice snapshot', () => {
  assert.throws(() => reconcileOpportunityChecklist(), /nextNotice must be an object/);
});
