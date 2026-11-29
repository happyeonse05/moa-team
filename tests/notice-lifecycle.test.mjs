import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canonicalSourceUrl,
  hasVerifiedSource,
  noticeLifecycleStatus,
  reconcileNoticeFeed
} from '../notices/lifecycle.mjs';

const verified = overrides => ({
  id: 'notice-1',
  title: '지원 공고',
  summary: '공식 안내',
  deadline: '2026-12-31',
  eligibility: ['대학생'],
  requirements: ['재학증명서'],
  status: 'open',
  source: {
    url: 'https://official.example.gov/opportunity/1',
    checkedAt: '2026-11-29',
    verified: true
  },
  ...overrides
});

test('source identity removes tracking parameters and fragments but preserves official query values', () => {
  assert.equal(
    canonicalSourceUrl('https://official.example.gov/a?id=7&utm_source=mail#apply'),
    'https://official.example.gov/a?id=7'
  );
  assert.equal(
    canonicalSourceUrl('https://official.example.gov/a?utm_medium=mail&id=7'),
    'https://official.example.gov/a?id=7'
  );
  assert.equal(canonicalSourceUrl('http://official.example.gov/a'), null);
  assert.equal(canonicalSourceUrl('https://user:secret@official.example.gov/a'), null);
});

test('source must have an explicit verification attestation and a valid non-future check date', () => {
  assert.equal(hasVerifiedSource(verified({}), '2026-11-29'), true);
  assert.equal(hasVerifiedSource(verified({ source: { ...verified({}).source, verified: false } }), '2026-11-29'), false);
  assert.equal(hasVerifiedSource(verified({ source: { ...verified({}).source, checkedAt: '2026-02-30' } }), '2026-11-29'), false);
  assert.equal(hasVerifiedSource(verified({ source: { ...verified({}).source, checkedAt: '2026-11-30' } }), '2026-11-29'), false);
  assert.equal(hasVerifiedSource(verified({ source: { ...verified({}).source, url: 'http://official.example.gov/a' } }), '2026-11-29'), false);
});

test('unverified notices never appear open and expired notices become closed', () => {
  assert.equal(noticeLifecycleStatus(verified({ source: { url: 'https://example.gov/a', checkedAt: '', verified: false } }), '2026-11-29'), 'needs-verification');
  assert.equal(noticeLifecycleStatus(verified({ deadline: '2026-11-28' }), '2026-11-29'), 'closed');
  assert.equal(noticeLifecycleStatus(verified({ deadline: '2026-11-28', source: { ...verified({}).source, verified: false } }), '2026-11-29'), 'needs-verification');
  assert.equal(noticeLifecycleStatus(verified({ status: 'closed' }), '2026-11-29'), 'closed');
  assert.equal(noticeLifecycleStatus(verified({ deadline: '2026-11-29' }), '2026-11-29'), 'open');
});

test('changed official fields are reported while local checklist state is retained', () => {
  const old = verified({
    userState: { checklist: ['id-card'], notes: '작성 중' }
  });
  const next = verified({
    title: '지원 공고 변경',
    deadline: '2027-01-15',
    requirements: ['재학증명서', '성적증명서'],
    source: { ...verified({}).source, checkedAt: '2026-11-29' },
    userState: { checklist: [], notes: '덮어쓰면 안 됨' }
  });
  const [merged] = reconcileNoticeFeed([old], [next], { today: '2026-11-29' });
  assert.deepEqual(merged.changedFields, ['title', 'deadline', 'requirements']);
  assert.deepEqual(merged.userState, old.userState);
  assert.equal(merged.lifecycleStatus, 'open');
  assert.deepEqual(old.userState.checklist, ['id-card']);
});

test('same verified source is linked as a duplicate rather than deleting either application record', () => {
  const primary = verified({ id: 'saved-notice', userState: { checklist: ['form'] } });
  const duplicate = verified({
    id: 'duplicate-feed-id',
    source: { ...verified({}).source, url: 'https://official.example.gov/opportunity/1?utm_campaign=copy#details' }
  });
  const merged = reconcileNoticeFeed([primary], [duplicate], { today: '2026-11-29' });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'saved-notice');
  assert.deepEqual(merged[0].userState, { checklist: ['form'] });

  const twoNotices = reconcileNoticeFeed([], [
    primary,
    { ...duplicate, id: 'second-copy' }
  ], { today: '2026-11-29' });
  assert.equal(twoNotices.length, 2);
  assert.equal(twoNotices[1].duplicateOf, 'saved-notice');
  assert.equal(twoNotices[1].lifecycleStatus, 'open');

  const repeatedFetch = reconcileNoticeFeed([primary], [
    duplicate,
    { ...duplicate, id: 'second-copy' }
  ], { today: '2026-11-29' });
  assert.equal(repeatedFetch.length, 2);
  assert.equal(repeatedFetch[0].id, 'saved-notice');
  assert.equal(repeatedFetch[1].duplicateOf, 'saved-notice');

  const unverifiedCopy = { ...duplicate, id: 'unverified-copy', source: { ...duplicate.source, verified: false } };
  const withoutProof = reconcileNoticeFeed([], [primary, unverifiedCopy], { today: '2026-11-29' });
  assert.equal(withoutProof[1].duplicateOf, null);
  assert.equal(withoutProof[1].lifecycleStatus, 'needs-verification');
});

test('old records absent from a fetch remain stored and receive an up-to-date lifecycle status', () => {
  const existing = verified({
    deadline: '2026-11-20',
    userState: { checklist: ['submitted'] }
  });
  const [retained] = reconcileNoticeFeed([existing], [], { today: '2026-11-29' });
  assert.equal(retained.lifecycleStatus, 'closed');
  assert.deepEqual(retained.userState, { checklist: ['submitted'] });
});

test('invalid feed shapes are rejected before producing a partial result', () => {
  assert.throws(() => reconcileNoticeFeed({}, []), /current must be an array/);
  assert.throws(() => reconcileNoticeFeed([], [{ title: 'no id' }]), /non-empty string id/);
});


test('default lifecycle dates follow Korea time across midnight regardless of runtime timezone', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T15:00:00.000Z') });
  const notice = verified({ deadline: '2026-11-29' });
  const checkedToday = verified({
    source: { ...verified({}).source, checkedAt: '2026-11-30' }
  });

  assert.equal(noticeLifecycleStatus(notice), 'closed');
  assert.equal(hasVerifiedSource(checkedToday), true);
});
