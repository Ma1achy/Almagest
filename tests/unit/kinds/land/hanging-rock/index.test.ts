import { valueOf } from '../../../names/value';
import { expect, it } from 'vitest';
import { inFrame } from '../../../../../src/core/physics/frames/stand';
import { PAINT_UM } from '../../../../../src/makers/land/planet-sites/land/paint';
import { onOld, TURN, there } from '../../../../../src/makers/land/planet-sites/site-place';
import { EAST, NORTH, PLACE } from '../../../../../src/makers/land/terrain-processes/landforms/scene';
import { siteMaker } from '../../../../../src/makers/land/terrain-processes/site';
import { SIDE, WORDS, columnAt, columnsIn, mesh, type Column } from '../../../../../src/kinds/land/hanging-rock/index';

const read = (c: Column, n: number) => { const m = mesh(c, n), f = new Float32Array(m.words.buffer), mid = [(c.i + 0.5) * SIDE, (c.j + 0.5) * SIDE, (c.low + c.high) / 2]; return { m, at: (k: number) => [0, 1, 2].map(a => f[k * WORDS + a]! + mid[a]!) as [number, number, number], count: m.words.length / WORDS }; };
it('lies on the plane as the maker laid it', () => { for (const [own, old] of [[[1, 0, 0], EAST], [[0, 1, 0], NORTH], [[0, 0, 1], PLACE]] as const) inFrame(TURN, own).forEach((v, i) => expect(v).toBeCloseTo(onOld(old)[i]!, 9)); });
it('stands where the old solid ends, looks out of it, and hangs over', () => {
  const r = valueOf(siteMaker('arch', PAINT_UM)).hangs!, all = valueOf(columnsIn('arch', [-48, -16, 48, 16])); let worst = 0, turned = 0, faces = 0, under = 0;
  expect(all.length).toBeGreaterThan(4);
  for (const c of all) {
    const { m, at, count } = read(c, 48), d = SIDE / 48;
    for (let k = 0; k < count; k += 7) { const [x, y, z] = at(k); worst = Math.max(worst, Math.abs(r.gap(x, y, z, d))); }
    for (let t = 0; t < m.index.length; t += 33) {
      const [a, b, q] = [0, 1, 2].map(i => at(m.index[t - t % 3 + i]!)) as [number, number, number][], u = b!.map((v, i) => v - a![i]!), v = q!.map((w, i) => w - a![i]!), N = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...N); if (l < 1e-9) continue;
      const p = [0, 1, 2].map(i => (a![i]! + b![i]! + q![i]!) / 3 + 0.7 * d * N[i]! / l); faces++; if (r.gap(p[0]!, p[1]!, p[2]!, d) < 0) turned++; if (N[2]! / l < -0.5) under++;
    }
  }
  console.log('arch:', all.length, 'columns; corner off the solid by', worst.toFixed(3), '; faces', faces, 'turned in', turned, 'looking down', under);
  expect(worst).toBeLessThan(0.2); expect(turned / faces).toBeLessThan(0.02); expect(under).toBeGreaterThan(10);
}, 120000);
it('meets the next column, corner for corner', () => {
  const all = valueOf(columnsIn('arch', [-48, -16, 48, 16])), a = all.find(c => all.some(q => q.i === c.i + 1 && q.j === c.j))!, b = all.find(q => q.i === a.i + 1 && q.j === a.j)!, n = 20, d = SIDE / n, edge = b.i * SIDE;
  const near = (c: Column) => { const r = read(c, n), out: number[][] = []; for (let k = 0; k < r.count; k++) { const p = r.at(k); if (p[0] > edge && p[0] < edge + d) out.push(p); } return out; }, A = near(a), B = near(b);
  expect(A.length).toBeGreaterThan(10); let worst = 0; for (const p of A) worst = Math.max(worst, Math.min(...B.map(q => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!)))); expect(worst).toBeLessThan(1e-3);
}, 120000);
it('pillars and the arch of the sea have theirs; the page under them keeps the ground, a far page their tops', () => {
  const q = valueOf(siteMaker('hoodoos', PAINT_UM)), t = performance.now(), all = valueOf(columnsIn('hoodoos', [-80, 200, 80, 400])); console.log('hoodoos:', all.length, 'columns in', (performance.now() - t).toFixed(0), 'ms; one cut', (() => { const s = performance.now(), m = mesh(all[0]!, 128); return `${(performance.now() - s).toFixed(0)} ms, ${m.words.length / WORDS} corners`; })());
  expect(all.length).toBeGreaterThan(20); let up = 0; for (const c of all) for (let k = 0; k < 16; k++) { const x = (c.i + (k % 4 + .5) / 4) * SIDE, y = (c.j + (Math.floor(k / 4) + .5) / 4) * SIDE; up = Math.max(up, q.height(x, y, 1.2) - q.height(x, y, 0.9)); } expect(up).toBeGreaterThan(5);
  const sea = valueOf(siteMaker('water-arch', PAINT_UM)), r = sea.hangs!, some: Column[] = []; for (let j = 0; j < 103; j++) for (let i = 0; i < 103; i++) if (r.range((i + .5) * SIDE, (j + .5) * SIDE)[1]) { const c = valueOf(columnAt('water-arch', i, j)); if (c) some.push(c); }
  console.log('sea arch:', some.length, 'columns'); expect(some.length).toBeGreaterThan(3); const p = there(r, r.from[0], r.from[1], 10); expect(Math.hypot(...p)).toBeCloseTo(r.R + 10, 3);
}, 120000);
