/** Feeding pairs: Roche's shapes, the stream and the disc against the numbers of the old program (cloud/compact-look-4, feed2.py `System`), and what follows from the causes. */
import { describe, expect, it } from 'vitest';
import { FLOW, packFlow, solveFlow } from '../../../../../src/kinds/star/feeding/flow';
import { skinMap, warmMap } from '../../../../../src/kinds/star/feeding/star';
import { AT, feedingRows, FeedingRows, ringTable } from '../../../../../src/kinds/star/feeding/index';
import { pairOf } from '../../../../../src/kinds/star/feeding/pair';
import { feedingState, feedsOf, PAIRS, pairSystem, steadyOver, throughAt, type Feeds, type PairName } from '../../../../../src/universe/systems/stars/feeding';
import { fall, gradient, innerPoint, lobe, potential } from '../../../../../src/universe/systems/orbits/roche';
import { places } from '../../../../../src/universe/systems/orbits/orbit';

const feeds = (n: PairName): Feeds => { const s = pairSystem({ seed: 1, mass: 1, age: 5, metals: 0, compact: n }); return feedsOf(s.bodies[0]!, s.bodies[1]!, s.bodies[1]!.day, 1, 0); };
describe('feeding pairs', () => {
  it('the pulls are even at the inner point and the stream keeps its energy', () => {
    for (const q of [.1, .5, .679, 1.2]) { const x = innerPoint(q); expect(Math.abs(gradient(x, 0, 0, q)[0])).toBeLessThan(1e-9); const way = fall(q, .05), e = way.map(s => potential(s[0], s[1], 0, q) + .5 * (s[2] ** 2 + s[3] ** 2)); for (const v of e) expect(Math.abs(v - e[0]!)).toBeLessThan(1e-4); }
    expect(lobe(1)).toBeCloseTo(.379, 3);
  });
  it('a field that holds the gas off leaves no disc; a rate over the steady one no outbursts', () => {
    expect(feedingState(feeds('polar'))).toMatchObject({ kind: 'no disc', catch: .3 }); expect(feedingState(feeds('dwarf-nova')).kind).toBe('outburst'); expect(feedingState(feeds('dwarf-nova-quiet')).kind).toBe('quiet');
    const f = feeds('dwarf-nova'), seen = new Set(Array.from({ length: 400 }, (_, i) => feedingState({ ...f, through: throughAt(f, 5, i * 43200) }).kind)); expect([...seen].sort()).toEqual(['outburst', 'quiet']); expect(throughAt({ ...f, rate: 2 * steadyOver(f) }, 5, 0)).toBe(2 * steadyOver(f));
  });
  it('the giver goes round the eater from its first axis to its second', () => { const s = pairSystem({ seed: 1, mass: 1, age: 5, metals: 0, compact: 'dwarf-nova' }), p = places(s, 0n), d = p.get('B')!.map((x, i) => x - p.get('A')![i]!); expect(Math.hypot(...d)).toBeCloseTo(s.pairs[0]!.orbit.a, -3); });
  it('rows hold what the shader reads, and the tables fit their layers', () => {
    const p = pairOf(feeds('dwarf-nova'), 1), f = feeds('dwarf-nova'), look = { giver: 'B', feeds: f, seed: 1, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], period: 6.6 * 3600 }, view = (v: readonly number[]) => [v[0]!, v[1]!, v[2]!] as [number, number, number], r = feedingRows(p, look, [0, 1], view, [0, 0, -3 * p.a / 1e5], { channels: [[[.6, 1]], [[.5, 1]], [[.4, 1]]], z: 0 }, 0n);
    expect(r[FeedingRows.float('eye', 'z')]).toBeCloseTo(3, 5); expect(r[FeedingRows.float('eye', 'rays')]).toBe(2); expect(FeedingRows.at.now).toBe(500); expect(FeedingRows.at.eye).toBe(504); expect(FeedingRows.at.heatOf).toBe(512); expect(FeedingRows.at.way).toBe(640); expect(AT.all).toBeLessThanOrEqual(200);
    for (const n of Object.keys(PAIRS) as PairName[]) { const q = pairOf(feeds(n), 3), t = ringTable(q, 3, 12345.678); expect(t.rows.every(x => Number.isFinite(x) && x >= 0)).toBe(true); expect(q.way.every(Number.isFinite) && q.heats.every(x => x > 0)).toBe(true); }
  });
  it('the disc\'s loop closes, has mean 0 and spread 1, and trails', () => {
    const nu = 32, np = 128, { maps, steps } = solveFlow(3, nu, np, 8); expect(steps).toBeGreaterThan(20);
    let m = 0, v = 0; for (let i = 0; i < maps.length; i += 2) { const x = (maps[i]! - 112) / 28; m += x; v += x * x; } m /= maps.length / 2; v = v / (maps.length / 2) - m * m; expect(Math.abs(m)).toBeLessThan(.06); expect(v).toBeGreaterThan(.7); expect(v).toBeLessThan(1.3);
    const at = (k: number, j: number, i: number) => maps[2 * ((k * nu + j) * np + (i + np) % np)]! - 112, jump = (a: number, b: number) => { let s = 0; for (let j = 0; j < nu; j++) for (let i = 0; i < np; i++) s += (at(a, j, i) - at(b, j, i)) ** 2; return Math.sqrt(s / nu / np); };
    // From the last moment to the first is no farther than from one to the next, but for the shear of one step.
    expect(jump(7, 0)).toBeLessThan(1.5 * jump(3, 4));
    // Farther out the pattern lags: trailing.
    let lag = 0; for (let k = 0; k < 8; k++) for (let j = 4; j < nu - 8; j++) { let best = -1e18, by = 0; for (let s = -10; s <= 10; s++) { let c = 0; for (let i = 0; i < np; i++) c += at(k, j, i) * at(k, j + 3, i + s); if (c > best) { best = c; by = s; } } lag += by; } expect(lag).toBeLessThan(0);
  }, 60000);
  it('the kept loop unpacks to what was put in', () => { const maps = new Uint8Array(FLOW.frames * FLOW.solved * FLOW.cells * 2).map((_, i) => 112 + (i * 7919 % 57) - 28), out = packFlow(maps), byte = (k: number, j: number, i: number, c: number) => { const at = (j % 2) * 6 + (i % 3) * 2 + c; return out[4 * ((k * 40 + (j >> 1)) * 342 + Math.floor(i / 3)) + Math.floor(at / 3)]! / 256 ** (at % 3) & 255; }; for (const [k, j, i] of [[0, 0, 0], [3, 7, 500], [19, 79, 1023]] as const) for (const c of [0, 1]) { const v = byte(k, j, i, c); /* packed to spread 28 about 112 */ expect(v).toBeGreaterThan(112 - 2.2 * 28); expect(v).toBeLessThan(112 + 2.2 * 28); } });
  it('the giver is lit on the side that faces the disc, but for the disc\'s shadow, and spotted by its share', () => {
    const p = pairOf(feeds('dwarf-nova'), 1), w = warmMap(p.ask, 32, 64), sum = (from: number, to: number) => { let s = 0; for (let j = 0; j < 32; j++) for (let i = from; i < to; i++) s += w[j * 64 + i]!; return s; }; expect(sum(0, 16) + sum(48, 64)).toBeGreaterThan(20 * sum(24, 40));
    expect(w[16 * 64]!).toBeLessThan(.5 * Math.max(...w));
    const k = skinMap(p.ask, 64, 128); let dark = 0, all = 0; for (let j = 0; j < 64; j++) for (let i = 0; i < 128; i++) { const a = Math.cos(((j + .5) / 64 - .5) * Math.PI); all += a; dark += a * (k[j * 128 + i]! / 65536 | 0) / 255; } expect(dark / all).toBeGreaterThan(.05); expect(dark / all).toBeLessThan(.3);
  }, 60000);
});
