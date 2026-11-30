import { evaluateCuratedOfficialPortalsByCategory } from './discovery.mjs';

const ROLE_LABELS = Object.freeze({
  issuer: '공고 게시 기관',
  'official-aggregator': '공식 공고 모음 포털'
});

function sourceStatusLabel(status) {
  return status === 'host-allowlisted'
    ? '포털 주소 목록 일치 · 확인일 유효'
    : '포털 출처 재확인 필요';
}

/**
 * Build a user-facing directory model for curated source portals.
 * The model contains portal references only; it never represents a notice as
 * verified or eligible.
 */
export function buildOfficialSourceDirectory(category = 'all', options = {}) {
  return Object.freeze(evaluateCuratedOfficialPortalsByCategory(category, options).map(({ portal, sourceCheck }) =>
    Object.freeze({
      id: portal.id,
      name: portal.name,
      roleLabel: ROLE_LABELS[portal.role] ?? '출처 유형 확인 필요',
      categories: portal.categories,
      referenceUrl: portal.referenceUrl,
      checkedAt: portal.checkedAt,
      sourceCheckStatus: sourceCheck.status,
      sourceStatusLabel: sourceStatusLabel(sourceCheck.status),
      publisherVerificationStatus: 'not-verified',
      noticeVerificationStatus: 'not-verified',
      note: portal.note
    })
  ));
}
