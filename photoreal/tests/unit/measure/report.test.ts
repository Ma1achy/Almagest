import { expect, it } from 'vitest';
import { compare } from '../../../src/measure/compare';
import * as M from '../../../src/measure/node';
import type { Budgets, Result } from '../../../src/measure/schema';
import { html, text } from '../../../tools/measure/report.mjs';
import { readFileSync } from 'node:fs';
import { madeUpChip } from './made-up-chip';
import { result } from './made-up-result';

const budgets = JSON.parse(readFileSync('tools/measure/budgets.json', 'utf8')) as Budgets;
it('sets speed and error in one row, and marks times that mean nothing', () => {
  const r = result(), t = text(r, M, budgets); expect(t).toMatch(/inside\/fast +12\.0 +15\.0 +18\.0 +21\.0 +2 % .* 10\.0 % +1\.0 % +0\.8 +0\.02 +1/); expect(t).not.toContain('SAY NOTHING'); expect(t).toContain('inside/fast detail: over');
  r.chip.state = 'contended'; r.chip.why = ['the system says the chip was 94 % in use before we began']; expect(text(r, M, budgets)).toContain('TIMES BELOW SAY NOTHING ABOUT SPEED: others used the chip'); expect(html(r, M, budgets)).toContain('(12.0)');
});
it('gives a verdict in words, with the interval and what more would take', () => {
  const r = result(); r.compares = [{ scene: 'inside', move: 'fast', a: 'a', b: 'set=x', ...compare(madeUpChip({ b: 1.05 }, 1).run(8).blocks), quality: { a: null, b: null } }, { scene: 'edge', move: 'fast', a: 'a', b: 'set=x', ...compare(madeUpChip({ blockNoise: .2 }, 1).run(8).blocks), quality: { a: null, b: null } }];
  const t = text(r, M, budgets); expect(t).toMatch(/inside\/fast, set=x against a: slower \(\+[45]\.\d %, between/); expect(t).toMatch(/edge\/fast.*cannot tell[\s\S]*5 % would take \d+ groups/);
});
it('is one page that asks nobody for anything, and shows names as text', () => {
  const r: Result = result(); r.notes = ['<img src=x onerror=alert(1)>']; r.machine.gpu = 'A & B'; const h = html(r, M, budgets);
  expect(h).toContain('&lt;img src=x'); expect(h).toContain('A &amp; B'); expect(h).not.toMatch(/https?:|<link|src="\/\//); expect(h).toContain('There is none for A &amp; B'); expect(h.length).toBeLessThan(60000);
});
