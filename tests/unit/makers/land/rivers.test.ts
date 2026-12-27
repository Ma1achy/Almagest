import { expect, it } from 'vitest';
import { STREAMS } from '../../../../src/makers/ground/streams';
import { BED, MAKERS, REACH, aboutPlace, baseAt, bedAt, groundAt, isRiver, levelAt, piecesIn, streamOf } from '../../../../src/makers/ground/core';

/** Rivers, falls and lakes of cloud/rivers-lakes (src/makers/ground/rivers). That their stones and their current are the old program's to the last bit is a test of the core itself: `RIVERS_OLD=folder cargo test`, src/door.rs. */
const RIVERS = MAKERS.filter(isRiver);
it('makes every one of them, with an eye over its ground and finite numbers', () => {
  expect(RIVERS.length).toBe(31);
  for (const m of RIVERS) {
    const t = performance.now(), a = aboutPlace(m), made = performance.now() - t, [x, y, z] = a.eye, s = streamOf(m), at = [x, y, x + 3, y + 2, ...s.at], t1 = performance.now(), /* one place a question: a question is for one box, and the eye may stand 20 km from the river */ each = (f: (p: number[]) => Float32Array) => Float32Array.from([0, 1, 2].flatMap(k => [...f(at.slice(2 * k, 2 * k + 2))])), b = each(p => bedAt(m, p, 0.05)), l = levelAt(m, at), g = each(p => groundAt(m, p, 0.05));
    console.log(m.padEnd(16), `${made.toFixed(0)} ms, 3 places ${(performance.now() - t1).toFixed(0)} ms; eye over ground ${(z - Math.max(b[0]!, l[0]!)).toFixed(2)}; level ${l[2]!.toFixed(2)}, deep ${b[2 * BED + 4]!.toFixed(2)}; ${s.wide.toFixed(1)} m wide, ${s.speed.toFixed(2)} m/s; takes ${s.takes.map(v => v.toFixed(2))}, sends ${s.deep.map(v => v.toFixed(3))}; shapes ${a.shapes}, reach ${REACH[m]}`);
    expect([...a.eye, ...a.look, a.fov, ...b, ...g, ...s.takes, ...s.deep].every(Number.isFinite), m).toBe(true);
    const said = STREAMS[m]!; [...a.sun!, s.index, ...s.takes, ...s.deep].forEach((v, k) => expect(Math.abs(v - [...said.sun, said.index, ...said.takes, ...said.deep][k]!), `${m} ${k}`).toBeLessThan(1e-3 * Math.max(1, Math.abs(v))));
    if (m !== 'river delta') expect(z, m).toBeGreaterThan(Math.max(baseAt(m, at)[0]!, l[0]!));
  }
}, 600000);
it('holds its water level where it stands, and shows a bed under it', () => {
  // A lake lies level; its page is the water's surface where that is over the ground, and the ground where it is not.
  const m = 'lake trough', at: number[] = [], [x, y] = aboutPlace(m).eye; for (let i = 0; i < 60; i++) at.push(x + i * 0.5, y); const b = bedAt(m, at, 0.05), g = groundAt(m, at, 0.05); let wet = 0;
  for (let i = 0; i < 60; i++) if (b[i * BED + 4]! > 0) { wet++; expect(b[i * BED]).toBe(0); expect(b[i * BED + 4]!).toBeGreaterThan(0); } else expect(b[i * BED]!).toBeCloseTo(g[8 * i]!, 5);
  expect(wet).toBeGreaterThan(20);
}, 120000);
it('gives the same stones for a box, whoever asks', () => {
  const [x, y] = aboutPlace('river gravel').eye, of = (b: readonly [number, number, number, number]) => { const w = piecesIn('river gravel', 7, b); return new Map(Array.from({ length: w.length / 22 }, (_, i) => [w[22 * i + 14]!, w.slice(22 * i, 22 * i + 22).join()])); };
  const all = of([x - 2, y - 2, x + 2, y + 2]), part = of([x - 1, y - 1, x + 1, y + 1]); let same = 0; for (const [h, w] of part) if (all.get(h) === w) same++;
  expect(part.size).toBeGreaterThan(5); expect(same / part.size).toBeGreaterThan(0.95);
}, 120000);
