import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildOfficialSourceDirectory } from '../notices/source-directory-view.mjs';

test('directory view lists portal references without representing notices as verified', () => {
  const sources = buildOfficialSourceDirectory('all', {
    today: '2026-11-30'
  });

  assert.deepEqual(sources.map(source => source.id), [
    'kosaf-scholarships',
    'youthcenter-policy-search',
    'k-startup-notices',
    'bizinfo-support',
    'gangwon-external-activities',
    'daejeon-contests'
  ]);
  assert.equal(sources[0].roleLabel, '공고 게시 기관');
  assert.equal(sources[1].roleLabel, '공식 공고 모음 포털');
  assert.equal(sources[0].sourceCheckStatus, 'host-allowlisted');
  assert.equal(sources[0].sourceStatusLabel, '포털 주소 목록 일치 · 확인일 유효');
  assert.equal(sources[0].publisherVerificationStatus, 'not-verified');
  assert.equal(sources[0].noticeVerificationStatus, 'not-verified');
  assert.equal(sources.every(source => source.referenceUrl.startsWith('https://')), true);
  assert.equal(Object.isFrozen(sources), true);
  assert.equal(Object.isFrozen(sources[0]), true);
});

test('directory view keeps stale sources visible but marks them for re-check', () => {
  const sources = buildOfficialSourceDirectory('scholarship', {
    today: '2027-01-01'
  });

  assert.equal(sources.length, 1);
  assert.equal(sources[0].sourceCheckStatus, 'needs-verification');
  assert.equal(sources[0].sourceStatusLabel, '포털 출처 재확인 필요');
  assert.equal(sources[0].checkedAt, '2026-11-30');
  assert.equal(sources[0].noticeVerificationStatus, 'not-verified');
});
