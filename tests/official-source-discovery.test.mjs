import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateCuratedOfficialPortalsByCategory } from '../notices/discovery.mjs';

test('category discovery evaluates curated source dates without claiming notice verification', () => {
  const results = evaluateCuratedOfficialPortalsByCategory(' CONTEST ', {
    today: '2026-11-30'
  });

  assert.deepEqual(results.map(result => result.portal.id), [
    'gangwon-external-activities',
    'daejeon-contests'
  ]);
  for (const result of results) {
    assert.equal(result.sourceCheck.status, 'host-allowlisted');
    assert.equal(result.sourceCheck.publisherVerified, false);
    assert.equal(result.sourceCheck.checkedAt, result.portal.checkedAt);
    assert.equal(Object.hasOwn(result, 'noticeVerified'), false);
    assert.equal(Object.isFrozen(result), true);
    assert.equal(Object.isFrozen(result.sourceCheck), true);
  }
  assert.equal(Object.isFrozen(results), true);
});

test('all returns the complete curated directory in catalog order', () => {
  const results = evaluateCuratedOfficialPortalsByCategory('ALL', {
    today: '2026-11-30'
  });

  assert.deepEqual(results.map(result => result.portal.id), [
    'kosaf-scholarships',
    'youthcenter-policy-search',
    'k-startup-notices',
    'bizinfo-support',
    'gangwon-external-activities',
    'daejeon-contests'
  ]);
  assert.equal(Object.isFrozen(results), true);
});

test('category discovery marks stale portal checks for re-verification and supports an explicit age limit', () => {
  const stale = evaluateCuratedOfficialPortalsByCategory('scholarship', {
    today: '2027-01-01'
  });

  assert.equal(stale.length, 1);
  assert.equal(stale[0].sourceCheck.status, 'needs-verification');
  assert.equal(stale[0].sourceCheck.reason, 'check-date-stale');
  assert.equal(stale[0].sourceCheck.checkAgeDays, 32);

  const extended = evaluateCuratedOfficialPortalsByCategory('scholarship', {
    today: '2027-01-01',
    maxCheckAgeDays: 365
  });
  assert.equal(extended[0].sourceCheck.status, 'host-allowlisted');
  assert.equal(extended[0].sourceCheck.publisherVerified, false);
});

test('unknown categories return an immutable empty result and invalid options fail clearly', () => {
  const empty = evaluateCuratedOfficialPortalsByCategory('unknown-category', {
    today: '2026-11-30'
  });
  assert.deepEqual(empty, []);
  assert.equal(Object.isFrozen(empty), true);
  assert.deepEqual(evaluateCuratedOfficialPortalsByCategory(null), []);

  assert.throws(
    () => evaluateCuratedOfficialPortalsByCategory('contest', null),
    /options must be an object/
  );
  assert.throws(
    () => evaluateCuratedOfficialPortalsByCategory('contest', { today: 'tomorrow' }),
    /valid YYYY-MM-DD/
  );
});
