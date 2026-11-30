import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

class ElementStub {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.handlers = {};
    this.className = '';
    this.textContent = '';
  }

  append(...elements) {
    this.children.push(...elements);
  }

  replaceChildren(...elements) {
    this.children = elements;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  addEventListener(name, handler) {
    this.handlers[name] = handler;
  }
}

function walk(element) {
  return [element, ...element.children.flatMap(walk)];
}

test('source directory page renders curated sources and filters without claiming notice verification', async () => {
  const previousDocument = globalThis.document;
  const categories = ['all', 'scholarship', 'startup-support', 'small-business-support', 'contest', 'external-activity', 'youth-policy'];
  const buttons = categories.map(category => {
    const button = new ElementStub('button');
    button.dataset.category = category;
    return button;
  });
  const statusNode = new ElementStub('p');
  const sourceList = new ElementStub('ul');
  const previousWindow = globalThis.window;
  const historyEntries = [new URL('https://moa.test/official-sources.html?ref=bookmark')];
  let historyIndex = 0;
  const browserEvents = {};
  globalThis.window = {
    get location() {
      return historyEntries[historyIndex];
    },
    history: {
      pushState(_state, _title, nextUrl) {
        const next = new URL(nextUrl, historyEntries[historyIndex]);
        historyEntries.splice(historyIndex + 1);
        historyEntries.push(next);
        historyIndex += 1;
      }
    },
    addEventListener(name, handler) {
      browserEvents[name] = handler;
    }
  };

  globalThis.document = {
    querySelectorAll: selector => selector === '[data-category]' ? buttons : [],
    querySelector: selector => selector === '#directory-status'
      ? statusNode
      : selector === '#source-list'
        ? sourceList
        : null,
    createElement: tagName => new ElementStub(tagName)
  };

  try {
    await import('../notices/source-directory-page.mjs?test=directory-page');

    assert.equal(sourceList.children.length, 6);
    assert.match(statusNode.textContent, /출처 6곳/);
    const links = sourceList.children.flatMap(walk).filter(element => element.tagName === 'a');
    assert.equal(links.length, 6);
    assert.equal(links.every(link => link.href.startsWith('https://')), true);
    assert.equal(links.every(link => link.rel === 'noopener noreferrer'), true);

    buttons.find(button => button.dataset.category === 'contest').handlers.click();
    assert.equal(window.location.searchParams.get('category'), 'contest');
    assert.equal(window.location.searchParams.get('ref'), 'bookmark');
    assert.equal(sourceList.children.length, 2);
    assert.equal(statusNode.textContent, '출처 2곳 · 주소와 확인일 상태를 표시합니다.');
    assert.equal(buttons.find(button => button.dataset.category === 'contest').attributes['aria-pressed'], 'true');
    assert.equal(buttons.find(button => button.dataset.category === 'all').attributes['aria-pressed'], 'false');
    assert.equal(
      walk(sourceList).some(element => element.textContent.includes('개별 공고')),
      false
    );

    buttons.find(button => button.dataset.category === 'small-business-support').handlers.click();
    assert.equal(window.location.searchParams.get('category'), 'small-business-support');
    assert.equal(sourceList.children.length, 1);
    const smallBusinessLinks = sourceList.children.flatMap(walk).filter(element => element.tagName === 'a');
    assert.equal(smallBusinessLinks.length, 1);
    assert.equal(smallBusinessLinks[0].href.includes('bizinfo.go.kr'), true);
    assert.equal(
      buttons.find(button => button.dataset.category === 'small-business-support').attributes['aria-pressed'],
      'true'
    );

    historyIndex -= 1;
    browserEvents.popstate();
    assert.equal(window.location.searchParams.get('category'), 'contest');
    assert.equal(sourceList.children.length, 2);
    assert.equal(buttons.find(button => button.dataset.category === 'contest').attributes['aria-pressed'], 'true');

    historyIndex += 1;
    browserEvents.popstate();
    assert.equal(window.location.searchParams.get('category'), 'small-business-support');
    assert.equal(sourceList.children.length, 1);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});


test('source directory restores a valid category from the URL and ignores unknown categories', async () => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const categories = ['all', 'small-business-support', 'scholarship'];
  const buttons = categories.map(category => {
    const button = new ElementStub('button');
    button.dataset.category = category;
    return button;
  });
  const statusNode = new ElementStub('p');
  const sourceList = new ElementStub('ul');
  const currentUrl = new URL('https://moa.test/official-sources.html?category=small-business-support');

  globalThis.window = { location: currentUrl, history: { pushState() {} }, addEventListener() {} };
  globalThis.document = {
    querySelectorAll: selector => selector === '[data-category]' ? buttons : [],
    querySelector: selector => selector === '#directory-status'
      ? statusNode
      : selector === '#source-list'
        ? sourceList
        : null,
    createElement: tagName => new ElementStub(tagName)
  };

  try {
    await import('../notices/source-directory-page.mjs?test=directory-page-deep-link');
    assert.equal(sourceList.children.length, 1);
    assert.equal(statusNode.textContent, '출처 1곳 · 주소와 확인일 상태를 표시합니다.');
    assert.equal(
      buttons.find(button => button.dataset.category === 'small-business-support').attributes['aria-pressed'],
      'true'
    );

    globalThis.window.location.search = '?category=unknown';
    await import('../notices/source-directory-page.mjs?test=directory-page-invalid-category');
    assert.equal(sourceList.children.length, 6);
    assert.equal(buttons.find(button => button.dataset.category === 'all').attributes['aria-pressed'], 'true');
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('official source page states its scope, verification limits, and filter categories in markup', async () => {
  const html = await readFile(new URL('../official-sources.html', import.meta.url), 'utf8');

  assert.match(html, /이 목록은 공고 목록이 아닙니다/);
  assert.match(html, /실제 공고를 수집하거나 개별 공고를 검증하지 않습니다/);
  assert.match(html, /data-category="scholarship"/);
  assert.match(html, /data-category="startup-support"/);
  assert.match(html, /data-category="small-business-support"/);
  assert.match(html, /data-category="contest"/);
  assert.match(html, /data-category="external-activity"/);
  assert.match(html, /data-category="youth-policy"/);
  assert.match(html, /notices\/source-directory-page\.mjs/);
});
