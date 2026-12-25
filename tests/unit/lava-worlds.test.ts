/** Io, the magma world and the young planet against the maps of the old picture maker (planet-lava/scene-globe.ts, bake), cell by cell. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fbm } from '../../src/land-makers/planet-lava/fast';
import { LAVA_WORLDS, lavaGlobe, lavaPlace, nearBy, type WorldKind } from '../../src/land-makers/planet-lava/globe';
import { CELLS, STORE } from '../../src/photometric/body/land/cube';
import { lawOf } from '../../src/photometric/body/land/made';
import { makePage } from '../../src/photometric/body/land/page';
import { world } from '../../src/photometric/body/land/relief';

const old = JSON.parse(readFileSync(new URL('../fixtures/land-makers/lava-worlds.json', import.meta.url), 'utf8')) as [WorldKind, number, number, number, number, number, number, number, number][];
const MX = 4096, MY = 2048, px = 2 * Math.PI / MX;
it.each(['io', 'magma', 'young'] as const)('%s: the same ground, warmth and rock cloud', kind => {
  let c = 0, h = 0, T = 0, cl = 0;
  for (const [k, i, j, r, g, b, H, K, C] of old) if (k === kind) {
    const la = Math.PI * (0.5 - (j + 0.5) / MY), lo = 2 * Math.PI * (i + 0.5) / MX, d = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], q = { ...lavaPlace(nearBy(lavaGlobe(kind), d, 1), d, px) }, det = 1 + 0.10 * fbm(d[0]!, d[1]!, d[2]!, 0.006, 3, 0.6, px);
    c = Math.max(c, Math.abs(q.r / det - r), Math.abs(q.g / det - g), Math.abs(q.b / det - b)); h = Math.max(h, Math.abs(q.h - H)); T = Math.max(T, Math.abs(q.T / (1 + 0.25 * (det - 1)) - K)); cl = Math.max(cl, Math.abs(q.cl - C));
  }
  console.log(kind, 'colour', c.toExponential(1), 'height', h.toExponential(1), 'm, warmth', T.toExponential(1), 'K, cloud', cl.toExponential(1));
  // The old map left out what a vent's red ring sends beyond a band of latitudes: 3e-4 of colour, a tenth of a step of the page's bytes.
  expect(c).toBeLessThan(kind === 'io' ? 4e-4 : 1e-6); expect(h).toBeLessThan(0.01); expect(T).toBeLessThan(1e-2); expect(cl).toBeLessThan(1e-6);
});
it('makes pages that meet', () => {
  for (const made of ['io', 'magma', 'young'] as const) for (const level of [2, 7]) {
    const w = world({ seed: 4, gravity: 1.8, oldestGyr: 1, made }, LAVA_WORLDS[made].radiusM), n = 2 ** level, i = Math.floor(.4 * n), j = Math.floor(.6 * n), t = performance.now(), a = makePage(w, 0, level, i, j), ms = performance.now() - t, b = makePage(w, 0, level, i + 1, j);
    let h = 0, k = 0; for (let y = 0; y <= CELLS; y++) { const p = (y + 1) * STORE + 65, q = (y + 1) * STORE + 1; h = Math.max(h, Math.abs(a.midM + a.height[2 * p]! - b.midM - b.height[2 * q]!)); k = Math.max(k, Math.abs(a.height[2 * p + 1]! - b.height[2 * q + 1]!)); }
    console.log(made, level, ms.toFixed(0), 'ms'); expect(h).toBeLessThan(0.01); expect(k).toBeLessThan(0.05);
  }
  expect(lawOf({ made: 'io' }).hot).toBe(-2);
}, 60000);
