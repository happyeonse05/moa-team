import assert from 'node:assert/strict';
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
  const categories = ['all', 'scholarship', 'startup-support', 'contest', 'external-activity', 'youth-policy'];
  const buttons = categories.map(category => {
    const button = new ElementStub('button');
    button.dataset.category = category;
    return button;
  });
  const statusNode = new ElementStub('p');
  const sourceList = new ElementStub('ul');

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
    assert.equal(sourceList.children.length, 2);
    assert.equal(statusNode.textContent, '출처 2곳 · 주소와 확인일 상태를 표시합니다.');
    assert.equal(buttons.find(button => button.dataset.category === 'contest').attributes['aria-pressed'], 'true');
    assert.equal(buttons.find(button => button.dataset.category === 'all').attributes['aria-pressed'], 'false');
    assert.equal(
      walk(sourceList).some(element => element.textContent.includes('개별 공고')),
      false
    );
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
