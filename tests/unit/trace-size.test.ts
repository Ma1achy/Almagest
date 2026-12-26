/**
 * How long a visitor waits for a trace goes by how much of it the graphics driver has to lay out: every function again at each place that calls it (tests/unit/engine/inlined.ts). Here every set of parts
 * that a place or a star system asks for is held under a limit. A red line says which set grew, and which functions it holds most of: call them from one place, in a loop (body/living/world.wgsl, `life`).
 * Measured on an M3 with nothing kept from before (tools/perf/compile-time.mjs), 25 December 2026. The words tell a trace that grew, not its seconds: arithmetic is cheap, reads and branches are dear.
 */
import { expect, it } from 'vitest';
import { LAND_VIEWS } from '../../src/photometric/body/land/views';
import { SYSTEMS, systemOf } from '../../src/photometric/body/living/scenes';
import { bodyTraceCode, partsWanted } from '../../src/photometric/body/pass';
import { ORDER } from '../../src/photometric/body/parts';
import { placed, systemFrame } from '../../src/photometric/body/system';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { makeSystem } from '../../src/universe/systems/make';
import { EVEN_RINGS } from '../../src/photometric/body/cut';
import { ringsOf } from '../../src/photometric/body/rings/record';
import type { Ring } from '../../src/universe/systems/record';
import { inlined } from './engine/inlined';
import { parts } from './engine/trace-parts';

/** Thousands of words: of the trace alone, of a system without a living world, with one, and what mist and ground close by may add to either. */
const MOST = { bare: 50, system: 450, living: 800, mist: 230, close: 260 } as const;
/** Every set asked for: the parts of the scene, with things on the ground, which may stand anywhere; views from the suns are a setting. */
function sets(): Map<string, string> {
  const out = new Map([['', 'nothing']]), add = (ids: readonly string[], who: string) => { for (const more of [[], ['close'], ['mist']]) for (const things of [[], ['thingsun']]) { const k = ORDER.filter(id => ids.includes(id) || more.includes(id) || things.includes(id)).join('+'); if (!out.has(k)) out.set(k, who); } };
  for (const s of [...SYSTEMS, ...LAND_VIEWS]) add(partsWanted(systemOf(s.id)!), s.id);
  for (let seed = 1; seed <= 60; seed++) {
    const s = makeSystem({ seed, mass: 0.3 + (seed * 0.37) % 1.4, age: 4.6, metals: 0 }), ids = partsWanted(placed(s, systemFrame(s, sceneFrame(3), [1, 2, 0.1]), 0n, null));
    add(ids, `system ${seed}`); add([...ids, 'living'], `system ${seed}, on a living world`);
  }
  return out;
}
it('no set of parts that a visitor meets is more than its limit', () => {
  const all = [...sets()], over: string[] = [];
  for (const [key, who] of all) {
    const ids = key ? key.split('+') : [], r = inlined(bodyTraceCode(ids.map(id => parts.find(p => p.id === id)!)), 'body_trace'), has = (id: string) => ids.includes(id);
    const most = (!ids.length ? MOST.bare : has('living') ? MOST.living : MOST.system) + (has('mist') ? MOST.mist : 0) + (has('close') ? MOST.close : 0);
    if (r.words > 1000 * most) over.push(`${key || 'bare'} (${who}): ${Math.round(r.words / 1000)} of ${most} thousand; most of it ${[...r.calls].map(([f, n]) => [f, n, n * r.own.get(f)!] as const).sort((a, b) => b[2] - a[2]).slice(0, 5).map(([f, n]) => `${f} x${n}`).join(', ')}`);
  }
  console.log(`${all.length} sets`); expect(all.length).toBeGreaterThan(20); expect(over).toEqual([]);
}, 120000);
it('the heavy ones are called from as few places as they need', () => {
  const calls = inlined(bodyTraceCode(parts.filter(p => ['living', 'close', 'thingsun', 'mist'].includes(p.id))), 'body_trace').calls;
  // Light on a face, the air of a ray, what water mirrors, the ground's matter (with that of balls without life), a step of mist (each kind of air walks and shades).
  for (const [f, most] of [['falls', 1], ['life_air', 1], ['life_mist', 1], ['cloud_mirror', 1], ['water_light', 1], ['air_on', 1], ['land_light', 1], ['land_lie', 2], ['mist_walk', 2], ['mist_look', 4], ['land_about', 2]] as const) expect(calls.get(f), f).toBeLessThanOrEqual(most);
});
it('what is left empty takes no binding with it: the layers bind the same whatever stands there', () => {
  const code = (ids: string[]) => inlined(bodyTraceCode(parts.filter(p => ids.includes(p.id))), 'body_trace').bindings;
  for (const on of [[], ['living'], ['rings'], ['living', 'rings', 'close', 'thingsun'], ['towns', 'sunview']]) for (const cut of ['gas', 'tilted', 'ringforms', 'mist']) expect(code([...on, cut]), `${on.join('+')} with ${cut}`).toEqual(code(on));
});
it('rings whose forms are left out have none', () => {
  for (const like of [undefined, 'saturn', 'uranus', 'neptune', 'rock', 'young', 'wide'] as const) { const r: Ring = { inner: 8e7, outer: 1.4e8, depth: 1, ice: 0.9, seed: 3, ...like && { like } }; expect(ringsOf(r, 6e7).kind === 0, String(like)).toBe(EVEN_RINGS.includes(like)); }
});
