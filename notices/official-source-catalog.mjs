const RAW_PORTALS = [
  {
    id: 'kosaf-scholarships',
    name: '한국장학재단 장학금 일정·공지',
    hostnames: ['www.kosaf.go.kr'],
    categories: ['scholarship'],
    role: 'issuer',
    referenceUrl: 'https://www.kosaf.go.kr/ko/scholarnf.do?pg=scholarship05_12_07p',
    checkedAt: '2026-11-30',
    note: '한국장학재단의 장학금 일정·공지 게시판입니다.'
  },
  {
    id: 'youthcenter-policy-search',
    name: '온통청년 청년정책 통합검색',
    hostnames: ['www.youthcenter.go.kr'],
    categories: ['youth-policy'],
    role: 'official-aggregator',
    referenceUrl: 'https://www.youthcenter.go.kr/youthPolicy/ythPlcyTotalSearch',
    checkedAt: '2026-11-30',
    note: '청년정책 검색 포털입니다. 개별 사업의 시행기관과 원문 공고를 별도로 확인해야 합니다.'
  },
  {
    id: 'k-startup-notices',
    name: 'K-Startup 사업공고',
    hostnames: ['www.k-startup.go.kr'],
    categories: ['startup-support'],
    role: 'official-aggregator',
    referenceUrl: 'https://www.k-startup.go.kr/web/main/mainSection1.do',
    checkedAt: '2026-11-30',
    note: '창업지원 공고 포털입니다. 개별 공고의 주관기관과 원문을 별도로 확인해야 합니다.'
  },
  {
    id: 'bizinfo-support',
    name: '기업마당 지원사업공고',
    hostnames: ['bizinfo.go.kr', 'www.bizinfo.go.kr'],
    categories: ['startup-support', 'small-business-support'],
    role: 'official-aggregator',
    referenceUrl: 'https://www.bizinfo.go.kr/web/index.do',
    checkedAt: '2026-11-30',
    note: '중소기업 지원사업 포털입니다. 개별 공고의 시행기관과 원문을 별도로 확인해야 합니다.'
  },
  {
    id: 'gangwon-external-activities',
    name: '강원일자리정보망 이달의 대외활동',
    hostnames: ['job.gwd.go.kr'],
    categories: ['contest', 'external-activity'],
    role: 'official-aggregator',
    referenceUrl: 'https://job.gwd.go.kr/gwjob/community/intrnActvt',
    checkedAt: '2026-11-30',
    note: '강원특별자치도일자리센터의 대외활동 목록입니다. 전국·지역 개별 모집은 원문 기관과 마감 상태를 별도 확인해야 합니다.'
  },
  {
    id: 'daejeon-contests',
    name: '대전광역시 공모·설문 홈페이지',
    hostnames: ['www.daejeon.go.kr'],
    categories: ['contest'],
    role: 'official-aggregator',
    referenceUrl: 'https://www.daejeon.go.kr/online/recruitmentNoticeList.do',
    checkedAt: '2026-11-30',
    note: '대전광역시가 운영하는 공모·모집 게시판입니다. 공고별 주최 기관, 신청 기간, 현재 상태를 별도로 확인해야 합니다.'
  }
];

export const CURATED_OFFICIAL_PORTALS = Object.freeze(RAW_PORTALS.map(portal =>
  Object.freeze({
    ...portal,
    hostnames: Object.freeze([...portal.hostnames]),
    categories: Object.freeze([...portal.categories])
  })
));

export const CURATED_OFFICIAL_HOSTS = Object.freeze(
  [...new Set(CURATED_OFFICIAL_PORTALS.flatMap(portal => portal.hostnames))].sort()
);

const EMPTY_PORTALS = Object.freeze([]);

/**
 * Look up an exact portal hostname. This is a source directory only: it does
 * not verify an individual notice, its publisher, current status, or contents.
 */
export function findCuratedOfficialPortal(hostname) {
  if (typeof hostname !== 'string') return null;
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!normalized) return null;
  return CURATED_OFFICIAL_PORTALS.find(portal =>
    portal.hostnames.includes(normalized)
  ) ?? null;
}

/**
 * Return a read-only list of curated source portals for a discovery category.
 * A category match is only a directory filter, not notice verification.
 */
export function findCuratedOfficialPortalsByCategory(category) {
  if (typeof category !== 'string') return EMPTY_PORTALS;
  const normalized = category.trim().toLowerCase();
  if (!normalized) return EMPTY_PORTALS;
  return Object.freeze(CURATED_OFFICIAL_PORTALS.filter(portal =>
    portal.categories.includes(normalized)
  ));
}
