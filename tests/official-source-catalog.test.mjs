import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CURATED_OFFICIAL_HOSTS,
  CURATED_OFFICIAL_PORTALS,
  findCuratedOfficialPortal,
  findCuratedOfficialPortalsByCategory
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

test('catalog covers scholarship, youth policy, startup support, contests and external activities', () => {
  assert.deepEqual(
    CURATED_OFFICIAL_PORTALS.map(portal => portal.id),
    [
      'kosaf-scholarships',
      'youthcenter-policy-search',
      'k-startup-notices',
      'bizinfo-support',
      'gangwon-external-activities',
      'daejeon-contests'
    ]
  );

  assert.deepEqual(
    CURATED_OFFICIAL_PORTALS
      .filter(portal => portal.categories.includes('contest'))
      .map(portal => portal.id),
    ['gangwon-external-activities', 'daejeon-contests']
  );
  assert.deepEqual(
    CURATED_OFFICIAL_PORTALS
      .filter(portal => portal.categories.includes('external-activity'))
      .map(portal => portal.id),
    ['gangwon-external-activities']
  );
});

test('category lookup returns frozen source entries in catalog order', () => {
  const contests = findCuratedOfficialPortalsByCategory(' CONTEST ');
  assert.deepEqual(contests.map(portal => portal.id), [
    'gangwon-external-activities',
    'daejeon-contests'
  ]);
  assert.equal(Object.isFrozen(contests), true);

  assert.deepEqual(
    findCuratedOfficialPortalsByCategory('external-activity').map(portal => portal.id),
    ['gangwon-external-activities']
  );
  assert.deepEqual(
    findCuratedOfficialPortalsByCategory('scholarship').map(portal => portal.id),
    ['kosaf-scholarships']
  );
  assert.deepEqual(findCuratedOfficialPortalsByCategory('unknown-category'), []);
  assert.deepEqual(findCuratedOfficialPortalsByCategory(null), []);
  assert.deepEqual(findCuratedOfficialPortalsByCategory('   '), []);
});

test('new public activity portals resolve to their reviewed exact hosts', () => {
  const gangwon = findCuratedOfficialPortal('JOB.GWD.GO.KR.');
  assert.equal(gangwon.id, 'gangwon-external-activities');
  assert.equal(gangwon.referenceUrl, 'https://job.gwd.go.kr/gwjob/community/intrnActvt');

  const daejeon = findCuratedOfficialPortal('www.daejeon.go.kr');
  assert.equal(daejeon.id, 'daejeon-contests');
  assert.equal(daejeon.referenceUrl, 'https://www.daejeon.go.kr/online/recruitmentNoticeList.do');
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
  for (const hostname of ['www.youthcenter.go.kr', 'job.gwd.go.kr', 'www.daejeon.go.kr']) {
    const portal = findCuratedOfficialPortal(hostname);
    assert.equal(portal.role, 'official-aggregator');
    assert.equal(Object.hasOwn(portal, 'publisherVerified'), false);
    assert.equal(Object.hasOwn(portal, 'noticeVerified'), false);
  }
});
