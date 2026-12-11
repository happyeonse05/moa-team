import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcileOpportunityChecklist, reconcileOpportunityUserState } from '../opportunities/checklist-reconcile.mjs';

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


test('preserves unrelated persisted user data while reconciling checklist fields', () => {
  const previousUserState = {
    criteriaStatus: ['met', 'not-met'],
    checked: ['shared-form', 'removed-form'],
    applied: false,
    failed: false,
    savedNote: { text: '사용자가 적어 둔 메모', pinned: true },
    reminder: { date: '2026-12-15' }
  };
  const snapshot = JSON.stringify(previousUserState);
  const result = reconcileOpportunityUserState({
    previousNotice: {
      criteria: ['국내 거주', '성년'],
      criterionTypes: ['required', 'required'],
      docs: ['shared-form', 'removed-form']
    },
    previousUserState,
    nextNotice: {
      criteria: ['성년', '국내 거주', '재학 중'],
      criterionTypes: ['required', 'required', 'preferred'],
      docs: ['shared-form', 'new-form']
    }
  });

  assert.deepEqual(result, {
    criteriaStatus: ['not-met', 'met', 'needs-check'],
    checked: ['shared-form'],
    applied: false,
    failed: false,
    savedNote: { text: '사용자가 적어 둔 메모', pinned: true },
    reminder: { date: '2026-12-15' }
  });
  assert.notStrictEqual(result.savedNote, previousUserState.savedNote);
  assert.notStrictEqual(result.reminder, previousUserState.reminder);
  assert.equal(JSON.stringify(previousUserState), snapshot);
  assert.equal(Object.isFrozen(result), true);
});

test('rejects non-JSON saved state instead of returning a partial user record', () => {
  const previousUserState = { savedNote: {} };
  previousUserState.savedNote.self = previousUserState.savedNote;

  assert.throws(() => reconcileOpportunityUserState({
    previousUserState,
    nextNotice: { criteria: [], criterionTypes: [], docs: [] }
  }), /JSON-compatible data/);
});


test('resets a completed document when its stable ID keeps a changed official descriptor', () => {
  const result = reconcileOpportunityChecklist({
    previousNotice: {
      criteria: [],
      criterionTypes: [],
      docs: [
        { id: 'income-form', title: 'Income form', instructions: { copies: 1, signed: true } },
        { id: 'transcript', title: 'Transcript', url: 'https://example.gov/transcript' }
      ]
    },
    previousUserState: { criteriaStatus: [], checked: ['income-form', 'transcript'] },
    nextNotice: {
      criteria: [],
      criterionTypes: [],
      docs: [
        { instructions: { signed: true, copies: 1 }, title: 'Income form', id: 'income-form' },
        { id: 'transcript', title: 'Official transcript', url: 'https://example.gov/transcript' }
      ]
    }
  });

  assert.deepEqual(result.checked, ['income-form']);
});

test('does not carry a document check when its ID is duplicated in either snapshot', () => {
  const duplicatePrevious = reconcileOpportunityChecklist({
    previousNotice: {
      criteria: [],
      criterionTypes: [],
      docs: [{ id: 'form', title: 'Form A' }, { id: 'form', title: 'Form B' }]
    },
    previousUserState: { criteriaStatus: [], checked: ['form'] },
    nextNotice: { criteria: [], criterionTypes: [], docs: [{ id: 'form', title: 'Form A' }] }
  });
  const duplicateNext = reconcileOpportunityChecklist({
    previousNotice: { criteria: [], criterionTypes: [], docs: [{ id: 'form', title: 'Form A' }] },
    previousUserState: { criteriaStatus: [], checked: ['form'] },
    nextNotice: {
      criteria: [],
      criterionTypes: [],
      docs: [{ id: 'form', title: 'Form A' }, { id: 'form', title: 'Form A' }]
    }
  });

  assert.deepEqual(duplicatePrevious.checked, []);
  assert.deepEqual(duplicateNext.checked, []);
});

test('rejects saved values that JSON serialization would silently discard or coerce', () => {
  const invalidStates = [
    { savedNote: { text: undefined } },
    { savedNote: new Date('2026-01-02T00:00:00.000Z') },
    { savedNote: Number.NaN },
    { savedNote: [1, , 3] },
    { savedNote: { get text() { return 'not plain JSON data'; } } }
  ];

  for (const previousUserState of invalidStates) {
    assert.throws(() => reconcileOpportunityUserState({
      previousUserState,
      nextNotice: { criteria: [], criterionTypes: [], docs: [] }
    }), /JSON-compatible data/);
  }
});

test('rejects an unexpected saved-state root instead of replacing it with an empty record', () => {
  assert.throws(() => reconcileOpportunityUserState({
    previousUserState: ['saved-value'],
    nextNotice: { criteria: [], criterionTypes: [], docs: [] }
  }), /previousUserState must be an object/);

  assert.deepEqual(reconcileOpportunityUserState({
    previousUserState: null,
    nextNotice: { criteria: [], criterionTypes: [], docs: [] }
  }), { criteriaStatus: [], checked: [] });
});

test('rechecks structured criteria when their details change but ignores key order and label spacing', () => {
  const previousNotice = {
    criteria: [{ label: '연령 기준', range: { min: 19, max: 24 }, evidence: ['official notice'] }],
    criterionTypes: ['required']
  };
  const previousUserState = { criteriaStatus: ['met'] };
  const unchanged = reconcileOpportunityChecklist({
    previousNotice,
    previousUserState,
    nextNotice: {
      criteria: [{ evidence: ['official notice'], range: { max: 24, min: 19 }, label: ' 연령 기준 ' }],
      criterionTypes: ['required']
    }
  });
  const changed = reconcileOpportunityChecklist({
    previousNotice,
    previousUserState,
    nextNotice: {
      criteria: [{ label: '연령 기준', range: { min: 19, max: 25 }, evidence: ['official notice'] }],
      criterionTypes: ['required']
    }
  });

  assert.deepEqual(unchanged.criteriaStatus, ['met']);
  assert.deepEqual(changed.criteriaStatus, ['needs-check']);
});

test('rechecks malformed structured criteria instead of matching JSON serialization collisions', () => {
  const previousNotice = {
    criteria: [{ label: '연령 기준', range: { max: Number.NaN } }],
    criterionTypes: ['required']
  };
  const previousUserState = { criteriaStatus: ['met'] };
  const nonFiniteChanged = reconcileOpportunityChecklist({
    previousNotice,
    previousUserState,
    nextNotice: {
      criteria: [{ label: '연령 기준', range: { max: null } }],
      criterionTypes: ['required']
    }
  });
  const cyclicCriterion = { label: '연령 기준' };
  cyclicCriterion.metadata = cyclicCriterion;
  const cyclic = reconcileOpportunityChecklist({
    previousNotice: { criteria: [{ label: '연령 기준' }], criterionTypes: ['required'] },
    previousUserState,
    nextNotice: { criteria: [cyclicCriterion], criterionTypes: ['required'] }
  });

  assert.deepEqual(nonFiniteChanged.criteriaStatus, ['needs-check']);
  assert.deepEqual(cyclic.criteriaStatus, ['needs-check']);
});

test('does not read accessor-backed criteria while building a fingerprint', () => {
  let getterCalls = 0;
  const accessorCriterion = {};
  Object.defineProperty(accessorCriterion, 'label', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return '연령 기준';
    }
  });

  const result = reconcileOpportunityChecklist({
    previousNotice: { criteria: ['연령 기준'], criterionTypes: ['required'] },
    previousUserState: { criteriaStatus: ['met'] },
    nextNotice: { criteria: [accessorCriterion], criterionTypes: ['required'] }
  });

  assert.deepEqual(result.criteriaStatus, ['needs-check']);
  assert.equal(getterCalls, 0);
});
