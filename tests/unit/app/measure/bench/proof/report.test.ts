import { expect, it } from 'vitest';
import { compare } from '../../../../../../src/app/measure/bench/compare.dev';
import * as M from '../../../../../../src/app/measure/node.dev';
import type { Budgets, Result } from '../../../../../../src/app/measure/schema.dev';
import { html, text } from '../../../../../../tools/measure/report.mjs';
import { readFileSync } from 'node:fs';
import { madeUpChip } from '../chip';
import { result } from './result';

const budgets = JSON.parse(readFileSync('tools/measure/budgets.json', 'utf8')) as Budgets;
it('sets speed, fps, parts, drawn size, loading and error in one row, and marks times that mean nothing', () => {
  const r = result(), t = text(r, M, budgets);
  expect(t).toMatch(/disc\/fast +83\.3 +47\.6 +12\.0 +15\.0 +18\.0 +21\.0 +2 % .* 3024 x 1890 +none +march 8\.50, display 3\.50 +10\.0 % +1\.0 % +0\.8 +0\.02 +1/);
  expect(t).not.toContain('SAY NOTHING'); expect(t).toContain('disc/fast detail: over');
  r.chip.state = 'contended'; r.chip.why = ['the system says the chip was 94 % in use before we began']; expect(text(r, M, budgets)).toContain('TIMES BELOW SAY NOTHING ABOUT SPEED: others used the chip'); expect(html(r, M, budgets)).toContain('(12.0)');
});
it('gives a verdict in words, with the interval and what more would take', () => {
  const r = result(); r.compares = [{ scene: 'disc', move: 'fast', a: 'a', b: 'set=x', ...compare(madeUpChip({ b: 1.05 }, 1).run(8).blocks), quality: { a: null, b: null } }, { scene: 'galaxy', move: 'fast', a: 'a', b: 'set=x', ...compare(madeUpChip({ blockNoise: .2 }, 1).run(8).blocks), quality: { a: null, b: null } }];
  const t = text(r, M, budgets); expect(t).toMatch(/disc\/fast, set=x against a: slower \(\+[45]\.\d %, between/); expect(t).toMatch(/galaxy\/fast.*cannot tell[\s\S]*5 % would take \d+ groups/);
});
it('is one page that asks nobody for anything, and shows names as text', () => {
  const r: Result = result(); r.notes = ['<img src=x onerror=alert(1)>']; r.machine.gpu = 'A & B'; const h = html(r, M, budgets);
  expect(h).toContain('&lt;img src=x'); expect(h).toContain('A &amp; B'); expect(h).not.toMatch(/https?:|<link|src="\/\//); expect(h).toContain('There is none for A &amp; B'); expect(h.length).toBeLessThan(60000);
});
