import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const openTag = html.indexOf('<script>');
const closeTag = html.indexOf('</script>', openTag);
assert.ok(openTag >= 0 && closeTag > openTag, 'inline application script exists');
const script = html.slice(openTag + 8, closeTag);
const start = script.indexOf('function sourceInfo');
const end = script.indexOf('const delta=', start);
assert.ok(start >= 0 && end > start, 'eligibility helpers can be located');
const helpers = script.slice(start, end);
const context = {
  URL,
  today: new Date(2026, 10, 29),
  dateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  },
  criterionStates: ['needs-check', 'met', 'not-met'],
  S: policy => policy.progress
};
vm.createContext(context);
vm.runInContext(helpers + '; globalThis.evaluateEligibility = eligibility; globalThis.getStage = stage;', context);

const sourced = overrides => ({
  isExample: false,
  source: { url: 'https://official.example.gov/opportunity/1', checkedAt: '2026-11-29', verified: true },
  criteria: ['거주 조건'],
  criterionTypes: ['required'],
  docs: ['document'],
  progress: { criteriaStatus: ['met'], checked: ['document'], applied: false, failed: false },
  ...overrides
});

test('empty criteria never imply eligibility or application readiness', () => {
  const policy = sourced({ criteria: [], criterionTypes: [] });
  const result = context.evaluateEligibility(policy, policy.progress);
  assert.equal(result.source.ready, true);
  assert.equal(result.criteriaMissing, true);
  assert.equal(result.needsCheck, true);
  assert.equal(result.ready, false);
  assert.equal(context.getStage(policy), 0);
});

test('complete, explicitly classified required criteria can be ready', () => {
  const policy = sourced({});
  const result = context.evaluateEligibility(policy, policy.progress);
  assert.equal(result.criteriaMissing, false);
  assert.equal(result.ready, true);
  assert.equal(context.getStage(policy), 2);
});

test('unknown requirement type remains blocked for review', () => {
  const policy = sourced({ criterionTypes: ['unknown'] });
  const result = context.evaluateEligibility(policy, policy.progress);
  assert.equal(result.unknownType, true);
  assert.equal(result.ready, false);
});

test('unchecked preferred criteria do not block verified required criteria', () => {
  const policy = sourced({
    criteria: ['거주 조건', '선호 지역'],
    criterionTypes: ['required', 'preferred'],
    progress: { criteriaStatus: ['met'], checked: ['document'], applied: false, failed: false }
  });
  const result = context.evaluateEligibility(policy, policy.progress);
  assert.equal(result.statuses[1], 'needs-check');
  assert.equal(result.needsCheck, false);
  assert.equal(result.ready, true);
  assert.equal(context.getStage(policy), 2);
});

test('a preferred criterion marked not met does not negate required eligibility', () => {
  const policy = sourced({
    criteria: ['거주 조건', '선호 지역'],
    criterionTypes: ['required', 'preferred'],
    progress: { criteriaStatus: ['met', 'not-met'], checked: ['document'], applied: false, failed: false }
  });
  const result = context.evaluateEligibility(policy, policy.progress);
  assert.equal(result.requiredNotMet, false);
  assert.equal(result.ready, true);
});
