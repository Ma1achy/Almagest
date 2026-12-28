/** The water landforms of cloud/landforms-water as made ground, against what the old picture maker's own drawer had at the same places (fixture: height, liquid, colour of dry ground). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import worldWgsl from '../../../../../../src/kinds/land/planet/living/world.wgsl?raw';
import { waterPlace } from '../../../../../../src/makers/land/terrain-processes/landforms-water/place';
import { EAST, NORTH, PLACE } from '../../../../../../src/makers/land/terrain-processes/landforms/scene';
import { CELLS, STORE, faceOf, texelM } from '../../../../../../src/core/math/cube';
import { lawOf } from '../../../../../../src/makers/land/planet-sites/made/index';
import { onOld } from '../../../../../../src/makers/land/planet-sites/site-place';
import { LAND_VIEWS, landScene } from '../../../../../../src/kinds/land/planet/land/views';
import { makePage } from '../../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';

const old = JSON.parse(readFileSync(new URL('../../../../../fixtures/land-makers/water.json', import.meta.url), 'utf8')) as { id: string; at: number[][] }[];
it.each(old)('$id: the same heights, shore and colours', ({ id, at }) => {
  const q = waterPlace(`water-${id}`), o = { sent: new Float64Array(3), rough: 0, soil: false, water: 0 }; let high = 0, sent = 0, wet = 0;
  for (const [x, y, fp, h, w, ...rgb] of at as [number, number, number, number, number, ...number[]][]) {
    const z = Math.max(h, w); high = Math.max(high, Math.abs(q.height(x, y, fp) - q.lift - z)); q.paint(x, y, z + q.lift, 0.3, fp, o);
    if (w > h) { wet++; expect(Math.min(...o.sent)).toBeGreaterThanOrEqual(0); expect(Math.max(...o.sent)).toBeLessThanOrEqual(1); } else { expect(o.water).toBe(0); rgb.forEach((v, k) => { sent = Math.max(sent, Math.abs(v - o.sent[k]!)); }); }
  }
  console.log(id, at.length, 'places,', wet, 'wet; height off', high, 'm, colour off', sent); expect(high).toBeLessThan(1e-9); expect(sent).toBeLessThan(1e-9);
}, 120000);
it('lies in the pages where the plane says, with its water', () => {
  const q = waterPlace('water-coast'), R = q.region.R, half = q.region.n * q.region.dx / 2, w = world({ seed: 1, gravity: 9.81, oldestGyr: 1, made: { site: 'water-coast', radiusM: R, gravity: 9.81, wet: true, air: 'earth' } }, R);
  let shown = 0, dry = 0;
  for (const [X, Y] of [[400, 300], [700, 900], [1200, 1300]] as const) for (const level of [14, 17]) {
    const x = (X - half) / R, y = (Y - half) / R, d = onOld([0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - x * x - y * y) + EAST[i]! * x + NORTH[i]! * y) as Vector3), { face, u, v } = faceOf(d), n = 2 ** level, i = Math.floor((u + 1) / 2 * n), j = Math.floor((v + 1) / 2 * n), t = performance.now(), p = makePage(w, face, level, i, j), ms = performance.now() - t;
    const a = Math.round(((u + 1) / 2 * n - i) * CELLS) + 1, b = Math.round(((v + 1) / 2 * n - j) * CELLS) + 1, k = b * STORE + a, h = p.midM + p.height[2 * k]!, own = q.height(X, Y, texelM(R, level)), wet = p.state[4 * k + 2]!;
    console.log(X, Y, 'level', level, ms.toFixed(0), 'ms; page', h.toFixed(2), 'own', own.toFixed(2), 'water', wet);
    expect(Math.abs(h - own)).toBeLessThan(3 * texelM(R, level)); if (wet > 100) shown++; else if (!wet) dry++;
  }
  expect(shown).toBeGreaterThan(0); expect(dry).toBeGreaterThan(0);
}, 120000);
it('gives the methane rivers a mirror of their own, and leaves water as it was', () => {
  const s = landScene(LAND_VIEWS.find(v => v.id === 'water-titan-air')!), p = s.spheres[1]!.planet!; expect(p.liquid).toEqual({ index: 1.28, freezes: 90.7 }); expect(p.warmth).toBeGreaterThan(p.liquid!.freezes + 2); expect(s.spheres[1]!.air).toBeDefined();
  expect(lawOf(s.spheres[1]!.land!)).toEqual({ surge: 1, width: -1, hot: 0 }); expect(landScene(LAND_VIEWS.find(v => v.id === 'water-meander-air')!).spheres[1]!.planet!.liquid).toBeUndefined();
});
it('mirrors by the old law of the methane rivers, at every look down', () => {
  // The old picture maker's (makers/land/terrain-processes/landforms-water/view.ts, liquid), for its liquid of 1.28.
  const n = 1.28, was = (c: number) => { const st = Math.sqrt(Math.max(0, 1 - (1 - c * c) / (n * n))), s = (c - n * st) / (c + n * st), p = (n * c - st) / (n * c + st); return Math.max((s * s + p * p) / 2, 0.8 * ((n - 1) / (n + 1)) ** 2); };
  const at = worldWgsl.indexOf('fn fresnel_('), code = worldWgsl.slice(at, worldWgsl.indexOf('\n}', at) + 2), look = Array.from({ length: 40 }, (_, i) => 0.03 + 0.97 * i / 39), out = new Float32Array(40);
  new WgslExec(new WgslParser().parse(`${code}
@group(0) @binding(0) var<storage, read> look: array<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = fresnel_(look[id.x], 1.28); }`)).dispatchWorkgroups('main', [40, 1, 1], { 0: { 0: new Float32Array(look), 1: out } });
  let worst = 0; look.forEach((c, i) => { worst = Math.max(worst, Math.abs(out[i]! - was(c))); }); console.log('mirror off by at most', worst.toExponential(1), '; straight down', out[39]!.toFixed(4)); expect(worst).toBeLessThan(0.01);
});
