/** Who swims in the alien seas, by the maker's rules (src/alien-seas/swim.ts): at the clock's zero each stands where the maker put it, later none jumps, and all come back. */
import { describe, expect, it } from 'vitest';
import { seaLife, type SeaPlace, seaSwims } from '../../../src/alien-seas/seas';
import { comeOf, grad2, hash, poseOf, spotOf, STAGES, turnTo, type Mover, type Swimming } from '../../../src/alien-seas/swim';
import { jointsOf, lampsAt, strokeScene, swimmersOf } from '../../../src/alien-seas/swimmers';
import { wordsOf } from '../../../src/craft/laid/kind';
import { moment } from '../../../src/universe/clock';
import { jointed, turned } from '../../../src/engine/joints';

const off = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, k) => v - b[k]!));
const pose = (s: Swimming, m: Mover, t: number) => { const g = s.swarms[m.swarm]!, at = moment(BigInt(Math.round(t * 1024)) << 22n), k = s.swarms.findIndex(q => q.hunt && q.seed === g.seed && g.role === 0), h = k < 0 ? undefined : s.swarms[k]; return poseOf(g, g.role === 0 ? spotOf(g, m.i) : undefined, m.i, comeOf(g, at), h && { of: h, come: comeOf(h, at) }); };
it('the noise comes round and is the plain one before', () => { for (let k = 0; k < 200; k++) { const x = k * 0.37 - 30, y = k * 0.21 - 9; expect(grad2(x, y, 5, 3.3, 80)).toBeCloseTo(grad2(x, y + 3.3, 5), 9); expect(grad2(x, y, 5, 83.3, 80)).toBeCloseTo(grad2(x, y + 3.3, 5), 9); } expect(hash(1, 2, 3, 4)).toBe(hash(1, 2, 3, 4)); });
describe('those that swim', () => {
  it.each(['shallows', 'dark', 'climb-midnight', 'gaze', 'rafts'] as const satisfies readonly SeaPlace[])('in %s', name => {
    const t0 = performance.now(), { life, swims } = seaSwims(name), ms = performance.now() - t0; expect(swims.movers.length).toBeGreaterThan(3);
    // Nobody is lost: with them there are as many copies and lamps as in the picture.
    const whole = seaLife(name); expect(life.copies.length + swims.movers.length).toBe(whole.copies.length); expect(life.embers.length + swims.movers.reduce((a, m) => a + m.lamps.length, 0)).toBe(whole.embers.length);
    let worst = 0, lean = 0, jump = 0, far = 0; const by = [0, 0, 0]; for (const m of swims.movers) {
      const g = swims.swarms[m.swarm]!, p0 = pose(swims, m, 0), o = [m.m[3]!, m.m[7]!, m.m[11]!], x = [m.m[0]!, m.m[4]!, m.m[8]!].map(v => v / Math.hypot(m.m[0]!, m.m[4]!, m.m[8]!)); worst = Math.max(worst, off(p0.p, o)); by[g.role]!++; if (!g.bell && Math.abs(x[0]! * p0.x[0] + x[1]! * p0.x[1] + x[2]! * p0.x[2]) < 0.99) { lean++; if (lean < 4) console.log(`SWIM ${name} leans: ${JSON.stringify({ x: x.map(v => +v.toFixed(3)), mine: p0.x.map(v => +v.toFixed(3)), i: m.i, role: g.role, count: g.count, len: +g.len.toFixed(3), u: +g.u.toFixed(4), bend: +g.bend.toFixed(3), heave: +g.heave.toFixed(3) })}`); }
      for (let k = 0; k < STAGES; k++) expect(life.meshes[m.first + k]!.nv).toBe(life.meshes[m.first]!.nv);
      const p1 = pose(swims, m, 0.1), sp = (g.hunt?.u ?? 0) + g.u; jump = Math.max(jump, off(p1.p, p0.p) / 0.1 / (sp + 0.3 * g.len + 0.05)); for (const t of [40, 700, 1e7]) far = Math.max(far, off(pose(swims, m, t).p, o)); const q = turnTo(p0, p1); expect(Math.hypot(...q)).toBeCloseTo(1, 6); expect(off(turned(p0.x, q), p1.x)).toBeLessThan(1e-6);
    }
    const first = [...new Set(swims.movers.map(m => m.first))], tris = first.reduce((a, k) => a + life.meshes[k]!.nt, 0), points = first.reduce((a, k) => a + life.meshes[k]!.nv, 0), t1 = performance.now(); for (let k = 0; k < 10; k++) for (const m of swims.movers) pose(swims, m, k);
    console.log(`SWIM ${name}: ${swims.swarms.length} groups, ${swims.movers.length} swim (${by.join(' ')}), ${first.length} strokes of ${tris} triangles, ${(points * STAGES * 16 / 1e6).toFixed(1)} MB; off by ${worst.toFixed(4)} m, ${lean} look elsewhere, speed ${jump.toFixed(2)} of theirs, ${far.toFixed(0)} m off at most; ${(ms / 1000).toFixed(0)} s, ${((performance.now() - t1) / 10 / swims.movers.length * 1000).toFixed(2)} us each`);
    expect(worst).toBeLessThan(0.02); expect(lean).toBe(0); expect(jump).toBeLessThan(3); expect(far).toBeLessThan(110);
    // As things of the engine: each on its own joint, inside the ball that is said to hold it; a stroke's shapes made as one.
    const things = swimmersOf(name); let out = 0, zero = 0, words = 0; expect(new Set(things.flatMap(g => g.goes.who.map(w => JSON.stringify(w.o)))).size).toBeGreaterThan(0.9 * new Set(swims.movers.map(m => JSON.stringify([m.m[3], m.m[7], m.m[11]]))).size);
    for (const g of things) for (const t of [0, 3.7, 250, 9000]) { const j = jointsOf(g.goes, moment(BigInt(Math.round(t * 1024)) << 22n)); g.goes.who.forEach((w, k) => { const p = jointed(j, k, [0, 0, 0]); out = Math.max(out, off(p, g.at) + 0.5 * g.goes.swarms[w.swarm]!.len - g.reachM); if (!t) zero = Math.max(zero, off(p, w.o)); }); }
    expect(zero).toBeLessThan(1e-4); expect(out).toBeLessThan(0); expect(things.reduce((a, g) => a + lampsAt(g.goes, moment(0n)).length, 0)).toBe(swims.movers.reduce((a, m) => a + m.lamps.length, 0));
    const most = things.reduce((a, g) => Math.max(a, g.reachM), 0), made = wordsOf({ version: '', scene: strokeScene }, things[0]!.laid.shape.of, 3); words = made.words.length; expect(words % (6 + 4 * (STAGES - 1))).toBe(0); expect(things.every(g => g.laid.copies.every(c => Number.isInteger(c.beats) && c.beats! > 0))).toBe(true);
    console.log(`SWIM ${name}: ${things.length} things, the widest round ${most.toFixed(0)} m, one shape ${(words / 250).toFixed(0)} KB`);
  }, 900_000);
});
