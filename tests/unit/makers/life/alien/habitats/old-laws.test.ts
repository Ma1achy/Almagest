import { expect, it } from 'vitest';
import * as laws from '../../../../../../src/makers/life/alien/habitats/laws';
import * as solids from '../../../../../../src/makers/life/alien/habitats/solids';
import * as stairs from '../../../../../../src/makers/life/alien/habitats/stairs';
import * as record from '../../../../../../src/makers/life/alien/habitats/record';
import * as globe from '../../../../../../src/makers/life/alien/habitats/globe';
import * as islands from '../../../../../../src/makers/life/alien/island-ecology/islands';
import * as world from '../../../../../../src/makers/life/alien/island-ecology/world';
import old from './old-laws.reference.json';

// source: cloud/wild-worlds a1f5b459d; what differs is the shared law now used: newer constants and vapour curve, one colour matrix
const SHARED: Readonly<Record<string, number>> = { 'laws.shineOf': 1e-4, 'laws.year': 5e-5, 'laws.density': 1e-4, 'laws.boil': 0.02, 'laws.pace': 2e-3, 'laws.blanket': 1e-4, 'world.shine': 5e-3, 'record.WILD': 3e-4, 'globe.GLOBES': 1e-3 };
// source: round-off of the reference, kept to ten figures
const SAME = 1e-8;

const R = (i: number, k: number) => (Math.imul(i * 2654435761 + k * 40503, 2246822519) >>> 0) / 4294967296;
function measure(): Record<string, number[]> {
  const out: Record<string, number[]> = {}, L = laws;
  const put = (k: string, v: number) => (out[k] ??= []).push(v);
  for (let i = 0; i < 300; i++) {
    const a = R(i, 1), b = R(i, 2), c = R(i, 3);
    put('laws.shineOf', L.shineOf(2800 + 4000 * a, 0.1 + b)); put('laws.orbitFor', L.orbitFor(1e26 * (1 + a), 200 + 1000 * b)); put('laws.year', L.year(1e9 + 1e11 * a, 1e27 * (1 + b))); put('laws.halfWidth', L.halfWidth(1e7 * a, 1e8 * (b + 0.1)));
    put('laws.density', L.density(1e5 * a, 100 + 300 * b, 0.002 + 0.04 * c)); put('laws.push', L.push(1 + a, 10 * b)); put('laws.feelsLike', L.feelsLike(10 * a, 10 * b)); put('laws.eclipse', L.eclipse(1e8 * a, 4e8, 1e6 * b));
    put('laws.tide', L.tide(1e22 * (1 + a), 1e24 * (1 + b), 6e6, 1e8 * (1 + c))); put('laws.wave', L.wave(1 + 10 * a, 100 * b)); put('laws.shelf', L.shelf(9 * a + 1, 60, 4e4 * b));
    put('laws.bagRadius', L.bagRadius(0.008, 0.05 + a)); put('laws.bagLoad', L.bagLoad(5 + 40 * a, 0.008, 0.05 + b)); const k = L.kite(1 + 9 * a, 1 + 8 * b, 2.4, 3 + 9 * c); put('laws.kite', k.lift); put('laws.kite', k.angle);
    put('laws.boil', L.boil(2e4 + 1e6 * a)); put('laws.pace', L.pace(80 + 300 * a, 288)); put('laws.under', L.under(20 * a)); put('laws.runOff', L.runOff(200 * a, 80, 20, 0.001 + 0.01 * b)); put('laws.glowFed', L.glowFed(100 * a)); put('laws.blanket', L.blanket(0.1 + a, 250 + 80 * b));
  }
  
  [solids.tower(5, 1.6), solids.butte(3, 0.75)].forEach((s, n) => { for (let i = 0; i < 600; i++) put(n ? 'solids.butte' : 'solids.tower', s.f(3 * R(i, 4) - 1.5, 3 * R(i, 5) - 1.5, 2 * R(i, 6) - 0.2)); });
  const S = { size: 8.5, seed: 615, hot: 88, air: 26, run: (x: number, y: number) => Math.hypot(x - 14, y - 196), slope: (x: number, y: number) => 0.088 * y - 0.0007 * x * x };
  for (let i = 0; i < 400; i++) { const p = stairs.pools(S, 200 * R(i, 7) - 100, 200 * R(i, 8), 0.1); put('stairs.pools', p.z); put('stairs.pools', p.T); put('stairs.pools', p.dry); put('stairs.mat', stairs.mat(20 + 70 * R(i, 9))[0]); }
  const holm = world.world('holm', { imaginedLand: true, imaginedLife: true }), isles = islands.isles(holm, -6000, -6000, 6000, 6000, 40);
  put('islands.isles', isles.length); for (const i of isles.slice(0, 100)) for (const v of [...i.c, i.R, i.T, i.yaw, i.peak]) put('islands.isles', v);
  for (const k of [0, 6, 13]) { const I = isles[k]!, B = islands.body(I); for (let i = 0; i < 200; i++) { put('islands.body', B.f((R(i, 10) - 0.5) * 2 * I.R, (R(i, 11) - 0.5) * 2 * I.R, (0.2 - 1.2 * R(i, 12)) * I.T)); put('islands.body', B.top((R(i, 10) - 0.5) * I.R, (R(i, 11) - 0.5) * I.R)); } const s = islands.supply(holm, I); put('islands.supply', s.rain); put('islands.supply', s.comb); }
  for (const n of Object.keys(world.GLOWS)) for (const v of world.shine(world.GLOWS[n as keyof typeof world.GLOWS])) put('world.shine', v);
  for (const [n, w] of Object.entries(record.WILD)) { for (const v of [w.radius, w.g, w.p0, w.T, w.wet, w.wind, w.day, ...w.lights.flatMap((l: record.Light) => [l.az, l.el, l.teff, l.half, l.flux]), ...w.reasons.map((r: record.Reason) => r.value ?? 0)]) put('record.WILD', v); void n; }
  for (const [n, make] of Object.entries(globe.GLOBES)) { const G = make(record.WILD[n]!); for (let i = 0; i < 100; i++) { const z = 2 * R(i, 13) - 1, a = 6.283 * R(i, 14), r = Math.sqrt(1 - z * z), q = G([r * Math.cos(a), r * Math.sin(a), z], 0.01); for (const v of Object.values(q)) for (const x of [v].flat()) if (typeof x === 'number') put('globe.GLOBES', x); } }
  return out;
}
it('gives what the old program gave, law by law and solid by solid', () => {
  const now = measure();
  for (const [name, was] of Object.entries(old)) {
    const x = now[name]!, step = Math.max(1, Math.floor(x.length / 100)), some = x.filter((_, i) => i % step === 0);
    expect(some.length, name).toBe(was.length);
    some.forEach((v, i) => expect(Math.abs(v - was[i]!), `${name} ${i}`).toBeLessThanOrEqual((SHARED[name] ?? SAME) * Math.max(1, Math.abs(was[i]!))));
  }
});
