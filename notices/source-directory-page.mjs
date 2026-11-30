import { buildOfficialSourceDirectory } from './source-directory-view.mjs';

const CATEGORY_NAMES = Object.freeze({
  scholarship: '장학금',
  'youth-policy': '청년 정책',
  'startup-support': '창업 지원',
  'small-business-support': '소상공인 지원',
  contest: '공모전',
  'external-activity': '대외활동'
});

const VALID_CATEGORIES = new Set(['all', ...Object.keys(CATEGORY_NAMES)]);

function requestedCategory() {
  try {
    const category = new URL(window.location.href).searchParams.get('category');
    return VALID_CATEGORIES.has(category) ? category : 'all';
  } catch {
    return 'all';
  }
}

function updateCategoryUrl(category) {
  if (!VALID_CATEGORIES.has(category)) return;
  const url = new URL(window.location.href);
  if (category === 'all') url.searchParams.delete('category');
  else url.searchParams.set('category', category);
  window.history.pushState(null, '', url);
}

const filterButtons = [...document.querySelectorAll('[data-category]')];
const statusNode = document.querySelector('#directory-status');
const sourceList = document.querySelector('#source-list');

function appendText(parent, tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value;
  parent.append(element);
  return element;
}

function renderSource(source) {
  const item = document.createElement('li');
  item.className = 'source-card';

  const head = document.createElement('div');
  head.className = 'source-head';
  appendText(head, 'h2', '', source.name);
  appendText(head, 'span', 'role', source.roleLabel);
  item.append(head);

  const state = appendText(item, 'span', 'source-state', source.sourceStatusLabel);
  state.dataset.status = source.sourceCheckStatus;

  const categoryNames = source.categories.map(category =>
    CATEGORY_NAMES[category] ?? category
  );
  appendText(
    item,
    'p',
    'source-meta',
    categoryNames.join(' · ') + ' · 마지막 확인일 ' + source.checkedAt
  );
  appendText(item, 'p', 'source-note', source.note);

  const link = appendText(item, 'a', 'source-link', '공식 포털 열기');
  link.href = source.referenceUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';

  return item;
}

function render(category) {
  filterButtons.forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.category === category));
  });

  try {
    const sources = buildOfficialSourceDirectory(category);
    statusNode.textContent = '출처 ' + sources.length + '곳 · 주소와 확인일 상태를 표시합니다.';
    if (sources.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '이 분야에 등록된 출처가 없습니다.';
      sourceList.replaceChildren(empty);
      return;
    }
    sourceList.replaceChildren(...sources.map(renderSource));
  } catch {
    sourceList.replaceChildren();
    statusNode.textContent = '출처 목록을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.';
  }
}

filterButtons.forEach(button => {
  button.addEventListener('click', () => {
    const category = button.dataset.category;
    if (!VALID_CATEGORIES.has(category)) return;
    updateCategoryUrl(category);
    render(category);
  });
});

window.addEventListener('popstate', () => render(requestedCategory()));

render(requestedCategory());
