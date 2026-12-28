import { expect, it, vi } from 'vitest';
import config from '../../../../playwright.config';
import '../../../page.spec';

const register = vi.hoisted(() => Object.assign(vi.fn(), { describe: { configure: vi.fn() } }));
vi.mock('@playwright/test', () => ({
  defineConfig: config => config,
  devices: { 'iPhone 13': { isMobile: true } },
  test: { extend: () => register },
  expect: vi.fn(),
}));
vi.mock('../../../../tools/cli/browser/soft-browser.mjs', () => ({ chipOptions: () => ({}) }));

it('registers all page visits on desktop and the startup visit on both WebKit projects', () => {
  const visits = register.mock.calls.map(([name, options]) => [name, options.tag].join(' '));
  const selected = project => (project.testMatch ?? config.testMatch).includes('page.spec.ts')
    ? visits.filter(title => !project.grep || project.grep.test(title)) : [];
  const desktop = config.projects.find(project => project.name === 'desktop');
  expect(selected(desktop)).toEqual(visits);
  const start = visits.filter(title => title.includes('@page-start'));
  expect(start).toHaveLength(1);
  const webkit = config.projects.filter(project => project.use?.browserName === 'webkit');
  expect(webkit.map(p => !!p.use.isMobile).sort()).toEqual([false, true]);
  for (const project of webkit) expect(selected(project)).toEqual(start);
});
