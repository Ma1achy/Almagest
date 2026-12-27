import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import viteConfig from '../../vite.config';
import { handPage, pagePaths } from '../../tools/look/hand-page.mjs';
import { published } from '../../tools/look/remote.mjs';
import { bareTwin } from '../../tools/look/bare-twin.mjs';

function inlineScripts(html) {
  const found = [];
  for (const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1] ?? '';
    if (/\bsrc\s*=|\btype\s*=\s*['"]?(?:module|application\/json)/i.test(attrs)) continue;
    found.push(match[2] ?? '');
  }
  return found;
}

function runStaleBundleError(html, href, targetKind = 'module') {
  const scripts = inlineScripts(html);
  const listeners = [];
  const timers = [];
  const replaced = [];
  const makeEl = tagName => {
    const el = {
      tagName,
      style: '',
      textContent: '',
      children: [],
      append(...items) { el.children.push(...items); },
    };
    return el;
  };
  const body = makeEl('body');
  class HTMLScriptElement {
    constructor(type) { this.type = type; }
  }
  const sandbox = {
    URL,
    HTMLScriptElement,
    location: { href, replace(next) { replaced.push(String(next)); } },
    window: { addEventListener(type, fn) { if (type === 'error') listeners.push(fn); } },
    document: { body, createElement: tag => makeEl(tag) },
    setTimeout(fn, delayMs) { timers.push({ fn, delayMs }); },
  };
  for (const code of scripts) runInNewContext(code, sandbox);
  const target = targetKind === 'other' ? {} : new HTMLScriptElement(targetKind);
  for (const fn of listeners) fn({ target });
  return { scripts: scripts.length, body, timers, replaced };
}

it('serves the bare page at index.html, keeps old.html for dev only, and removes bare.html', () => {
  expect(existsSync('bare.html')).toBe(false);
  expect(existsSync('old.html')).toBe(true);
  const html = readFileSync('index.html', 'utf8');
  expect(html).toContain('<script type="module" src="./src/app/bare.ts"></script>');
  expect(html).not.toContain('/src/main.ts');
  expect(html).toContain('viewport-fit=cover');
  expect(html).toContain('<link rel="icon" href="data:," />');
  expect(html).toContain('<canvas aria-label="Universe"></canvas>');
  expect(html).toContain('id="viewport-root"');
  expect(html).not.toContain('galaxy-canvas');
  expect(html).not.toContain('view-picture');
  expect(html).not.toContain('debug-overlay');
  const oldHtml = readFileSync('old.html', 'utf8');
  expect(oldHtml).toContain('<script type="module" src="/src/main.ts"></script>');
  const configured = viteConfig({ command: 'build', mode: 'production' });
  const inputs = Object.values(configured.build.rollupOptions.input).map(p => p.split('/').pop());
  expect(inputs.sort()).toEqual(['headless.html', 'index.html']);
});

it('retries a stale module bundle with bounded backoff on index.html and fails without the script', () => {
  const html = readFileSync('index.html', 'utf8');
  const base = 'https://example.test/Almagest/engine/?at=UnS&seed=17&stamp=1';

  const ignored = runStaleBundleError(html, base, 'classic');
  expect(ignored.body.children).toHaveLength(0);
  expect(ignored.timers).toHaveLength(0);

  const first = runStaleBundleError(html, base);
  expect(first.scripts).toBe(1);
  expect(first.body.children).toHaveLength(1);
  expect(first.body.children[0].textContent).toBe('Viewer files unavailable. ');
  expect(first.body.children[0].children).toEqual(['Reconnecting…']);
  expect(first.timers.map(t => t.delayMs)).toEqual([500]);
  first.timers[0].fn();
  expect(first.replaced).toEqual([base + '&assetRetry=1']);

  const second = runStaleBundleError(html, base + '&assetRetry=1');
  expect(second.timers.map(t => t.delayMs)).toEqual([1000]);
  second.timers[0].fn();
  expect(second.replaced).toEqual([base + '&assetRetry=2']);

  const exhausted = runStaleBundleError(html, base + '&assetRetry=2');
  expect(exhausted.timers).toHaveLength(0);
  const button = exhausted.body.children[0].children[0];
  expect(button.tagName).toBe('button');
  expect(button.textContent).toBe('Retry');
  button.onclick();
  expect(exhausted.replaced).toEqual([base + '&assetRetry=3']);

  const withoutRecovery = html.replace(/<script>[\s\S]*?<\/script>/, '');
  const broken = runStaleBundleError(withoutRecovery, base);
  expect(broken.scripts).toBe(0);
  expect(broken.timers).toHaveLength(0);
  expect(broken.body.children).toHaveLength(0);
});

it('routes bare tools to index.html and old dev tools to old.html, and opens the page in twin mode', async () => {
  expect(handPage('bare')).toBe(true);
  expect(handPage('bare?at=foo&stamp=1&seed=7')).toBe(true);
  expect(handPage('app')).toBe(true);
  expect(pagePaths).toEqual({ bare: 'index.html', app: 'old.html' });

  const visited = [];
  const fakePage = {
    on() {},
    async goto(url) { visited.push(url); },
    url: () => visited.at(-1) ?? 'http://127.0.0.1:1/',
    async waitForFunction() {},
    async evaluate() { return { at: { build: 'b', settings: { engine: 'bare' } }, value: {} }; },
  };
  await published(fakePage, 'http://127.0.0.1:1/', { bare: true, seed: '42' }, () => {});
  expect(visited).toEqual(['http://127.0.0.1:1/index.html?menu=0&seed=42']);

  const host = await bareTwin({ seed: '7', size: '160x120' }, {
    __ALMAGEST_VERSION__: JSON.stringify('0.1.0'),
    __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }),
  });
  try {
    expect(location.href).toBe('twin:/index.html');
    expect(location.search).toBe('?menu=0&seed=7');
    expect(host.bare).toBe(true);
    expect(host.faults).toEqual([]);
  } finally {
    host.close();
  }
}, 60000);
