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
