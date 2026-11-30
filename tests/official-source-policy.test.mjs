import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_SOURCE_CHECK_MAX_AGE_DAYS,
  evaluateCuratedOfficialSource,
  evaluateOfficialSource
} from '../notices/source-policy.mjs';

const allowlist = ['grants.example.go.kr'];
const validSource = overrides => ({
  url: 'https://grants.example.go.kr/program/2026?notice=42#apply',
  checkedAt: '2026-11-29',
  ...overrides
});

test('exact allowlisted HTTPS hostname is eligible for review without claiming publisher verification', () => {
  const source = validSource({ verified: true });
  const result = evaluateOfficialSource(source, {
    allowedHosts: allowlist,
    today: '2026-11-30'
  });

  assert.deepEqual(result, {
    status: 'host-allowlisted',
    reason: null,
    hostname: 'grants.example.go.kr',
    checkedAt: '2026-11-29',
    sourceUrl: 'https://grants.example.go.kr/program/2026?notice=42',
    publisherVerified: false
  });
  assert.equal(DEFAULT_SOURCE_CHECK_MAX_AGE_DAYS, 30);
  assert.equal(source.url.endsWith('#apply'), true);
  assert.equal(source.verified, true);
});

test('old source checks need re-verification and the maximum age can be configured', () => {
  const stale = evaluateOfficialSource(validSource({ checkedAt: '2026-10-30' }), {
    allowedHosts: allowlist,
    today: '2026-11-30'
  });
  assert.deepEqual(stale, {
    status: 'needs-verification',
    reason: 'check-date-stale',
    hostname: 'grants.example.go.kr',
    checkedAt: '2026-10-30',
    checkAgeDays: 31,
    maxCheckAgeDays: 30
  });

  const boundary = evaluateOfficialSource(validSource({ checkedAt: '2026-10-31' }), {
    allowedHosts: allowlist,
    today: '2026-11-30'
  });
  assert.equal(boundary.status, 'host-allowlisted');

  const extended = evaluateOfficialSource(validSource({ checkedAt: '2026-10-30' }), {
    allowedHosts: allowlist,
    today: '2026-11-30',
    maxCheckAgeDays: 31
  });
  assert.equal(extended.status, 'host-allowlisted');
});

test('invalid source-check freshness configuration fails loudly', () => {
  for (const maxCheckAgeDays of [-1, 1.5, 366, '30']) {
    assert.throws(
      () => evaluateOfficialSource(validSource(), {
        allowedHosts: allowlist,
        today: '2026-11-30',
        maxCheckAgeDays
      }),
      /maxCheckAgeDays must be an integer from 0 to 365/
    );
  }
});

test('missing, empty, or unmatched allowlists never accept a source', () => {
  assert.equal(evaluateOfficialSource(validSource(), { today: '2026-11-30' }).reason, 'allowlist-not-configured');
  assert.equal(evaluateOfficialSource(validSource(), { allowedHosts: [], today: '2026-11-30' }).status, 'needs-verification');
  assert.equal(
    evaluateOfficialSource(validSource(), { allowedHosts: ['other.example.go.kr'], today: '2026-11-30' }).reason,
    'host-not-allowlisted'
  );
});

test('hostname matching is exact and rejects deceptive or merely nested domains', () => {
  for (const hostname of [
    'sub.grants.example.go.kr',
    'grants.example.go.kr.attacker.com',
    'attackergrants.example.go.kr'
  ]) {
    const result = evaluateOfficialSource(validSource({
      url: 'https://' + hostname + '/notice/1',
      checkedAt: '2026-11-29'
    }), { allowedHosts: allowlist, today: '2026-11-30' });
    assert.equal(result.status, 'needs-verification', hostname);
    assert.equal(result.reason, 'host-not-allowlisted', hostname);
  }
});

test('only HTTPS without credentials or nonstandard ports is accepted', () => {
  const cases = [
    ['http://grants.example.go.kr/notice/1', 'https-required'],
    ['https://user@grants.example.go.kr/notice/1', 'credentials-not-allowed'],
    ['https://grants.example.go.kr:8443/notice/1', 'nonstandard-port'],
    ['not a URL', 'invalid-source-url']
  ];
  for (const [url, reason] of cases) {
    assert.equal(
      evaluateOfficialSource(validSource({ url }), { allowedHosts: allowlist, today: '2026-11-30' }).reason,
      reason
    );
  }
});

test('invalid and future source-check dates remain unverified', () => {
  assert.equal(
    evaluateOfficialSource(validSource({ checkedAt: '2026-02-30' }), { allowedHosts: allowlist, today: '2026-11-30' }).reason,
    'invalid-check-date'
  );
  assert.equal(
    evaluateOfficialSource(validSource({ checkedAt: '2026-12-01' }), { allowedHosts: allowlist, today: '2026-11-30' }).reason,
    'check-date-in-future'
  );
  assert.throws(
    () => evaluateOfficialSource(validSource(), { allowedHosts: allowlist, today: '2026-02-30' }),
    /valid YYYY-MM-DD/
  );
});

test('invalid allowlist configuration fails loudly instead of broadening trust', () => {
  assert.throws(
    () => evaluateOfficialSource(validSource(), { allowedHosts: ['*.example.go.kr'], today: '2026-11-30' }),
    /exact DNS hostnames/
  );
  assert.throws(
    () => evaluateOfficialSource(validSource(), { allowedHosts: 'grants.example.go.kr', today: '2026-11-30' }),
    /must be an array/
  );
  assert.throws(
    () => evaluateOfficialSource(validSource(), { allowedHosts: allowlist, today: 'tomorrow' }),
    /valid YYYY-MM-DD/
  );
});

test('curated policy uses repository hosts instead of caller-supplied hosts', () => {
  const accepted = evaluateCuratedOfficialSource(validSource({
    url: 'https://www.kosaf.go.kr/ko/scholarnf.do?pg=scholarship05_12_07p'
  }), {
    allowedHosts: ['attacker.example'],
    today: '2026-11-30'
  });
  assert.equal(accepted.status, 'host-allowlisted');
  assert.equal(accepted.hostname, 'www.kosaf.go.kr');

  const rejected = evaluateCuratedOfficialSource(validSource({
    url: 'https://attacker.example/notice/1'
  }), {
    allowedHosts: ['attacker.example'],
    today: '2026-11-30'
  });
  assert.equal(rejected.status, 'needs-verification');
  assert.equal(rejected.reason, 'host-not-allowlisted');
});
