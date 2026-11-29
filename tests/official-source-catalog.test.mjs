import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CURATED_OFFICIAL_HOSTS,
  CURATED_OFFICIAL_PORTALS,
  findCuratedOfficialPortal
} from '../notices/official-source-catalog.mjs';

test('catalogued portals point to HTTPS references on an explicitly listed exact host', () => {
  for (const portal of CURATED_OFFICIAL_PORTALS) {
    const reference = new URL(portal.referenceUrl);
    assert.equal(reference.protocol, 'https:');
    assert.equal(portal.hostnames.includes(reference.hostname), true, portal.id);
    assert.match(portal.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(portal.categories.length > 0);
    assert.ok(portal.note.length > 0);
  }
});

test('catalog lists confirmed scholarship, youth policy, startup and small-business portals only', () => {
  assert.deepEqual(
    CURATED_OFFICIAL_PORTALS.map(portal => portal.id),
    [
      'kosaf-scholarships',
      'youthcenter-policy-search',
      'k-startup-notices',
      'bizinfo-support'
    ]
  );
  assert.equal(CURATED_OFFICIAL_PORTALS.some(portal => portal.categories.includes('contest')), false);
  assert.equal(CURATED_OFFICIAL_PORTALS.some(portal => portal.categories.includes('external-activity')), false);
});

test('host lookup is exact, case-insensitive and trailing-dot tolerant', () => {
  assert.equal(findCuratedOfficialPortal('WWW.KOSAF.GO.KR').id, 'kosaf-scholarships');
  assert.equal(findCuratedOfficialPortal('www.kosaf.go.kr.').id, 'kosaf-scholarships');
  assert.equal(findCuratedOfficialPortal('kosaf.go.kr'), null);
  assert.equal(findCuratedOfficialPortal('sub.www.kosaf.go.kr'), null);
  assert.equal(findCuratedOfficialPortal('www.kosaf.go.kr.attacker.example'), null);
  assert.equal(findCuratedOfficialPortal(null), null);
  assert.equal(findCuratedOfficialPortal('  '), null);
});

test('catalog and nested arrays are immutable', () => {
  assert.equal(Object.isFrozen(CURATED_OFFICIAL_PORTALS), true);
  assert.equal(Object.isFrozen(CURATED_OFFICIAL_HOSTS), true);
  for (const portal of CURATED_OFFICIAL_PORTALS) {
    assert.equal(Object.isFrozen(portal), true);
    assert.equal(Object.isFrozen(portal.hostnames), true);
    assert.equal(Object.isFrozen(portal.categories), true);
  }
});

test('catalog lookup never claims an individual publisher or notice is verified', () => {
  const portal = findCuratedOfficialPortal('www.youthcenter.go.kr');
  assert.equal(portal.role, 'official-aggregator');
  assert.equal(Object.hasOwn(portal, 'publisherVerified'), false);
  assert.equal(Object.hasOwn(portal, 'noticeVerified'), false);
});
