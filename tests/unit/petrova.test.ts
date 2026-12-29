/** The Petrova line against the first pass's own numbers (petrova-old.json: star-life/arc.py on cloud/star-life, seed 1, 1500 strands out and 750 back, the bloom at a cover of .36). */
import { describe, expect, it } from 'vitest';
import type { BodyFrame } from '../../src/photometric/body/frame';
import { eyeOf } from '../../src/photometric/gpu/petrova';
import { farStars, lineLight, lumpAt, makeArc, POINTS, SHADOW, strands, WAY, type ArcAsk, type V3 } from '../../src/star-life/arc';
import { askOf, fieldOf, onOrbit, solAt } from '../../src/star-life/life';
import { planck } from '../../src/star-life/old/cell';
import { APPROVED, petrovaLine } from '../../src/star-life/places';
import { arcRows, ArcRows, petrovaRows, PetrovaRows, spreadOf, spreads, UNIT_K } from '../../src/star-life/petrova';
import { Generator } from '../../src/small/numpy';
import { DAY } from '../../src/star-life/old/cell';
import { facing } from '../../src/ui/travel';
import { steps } from '../../src/universe/clock';
import old from './petrova-old.json';

const scene = petrovaLine(), given = askOf(scene)!, ask: ArcAsk = { ...given, field: fieldOf(given.field) }, sets = [strands(ask, true), strands(ask, false)] as const;
const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** A camera on the place's look, 640 x 360, as the body pass has it. */
const frame = (() => {
  const look = scene.look!, rows = facing(look.fwd, look.up), view = (v: readonly number[]) => rows.map(r => r[0] * v[0]! + r[1] * v[1]! + r[2] * v[2]!) as V3;
  return { order: scene.spheres, eyeKm: scene.spheres.map(s => view(s.position.map((x, i) => (x - look.eye[i]!) / 1e3))), width: 640, height: 360, focal: 180 / Math.tan(look.fov * Math.PI / 360), view } as unknown as BodyFrame;
})();

describe('the Petrova line', () => {
  it('draws whole numbers as NumPy does, from seeds of two words', () => { const g = new Generator([1, 1]), n = Array.from({ length: 3000 }, () => g.integer(44)); expect(Math.min(...n)).toBe(0); expect(Math.max(...n)).toBe(43); });
  it('stands at the record of the first pass', () => { const r = solAt('bloom', .36); expect(r.cover).toBeCloseTo(.3601907935683094, 9); expect(r.arc.flight).toBeCloseTo(207999.28895657312, 3); expect(r.arc.powerOut / 4.623100187657585e23).toBeCloseTo(1, 9); });
  it.each([0, 1] as const)('has the strands of the old program, way %i', k => {
    const was = old.sets[k]!, set = sets[k]; expect(set.length).toBe(k ? 750 : 1500);
    was.W.forEach((W, i) => { const s = set[50 * i]!; old.places.forEach((x, j) => {
      expect(far(s.W[x]!, W[j]!), `strand ${50 * i}, place ${x}`).toBeLessThan(3e-5); expect(far(s.face[x]!, was.face[i]![j]!)).toBeLessThan(1e-3); expect(s.wide[x]! / was.wide[i]![j]!).toBeCloseTo(1, 4);
      expect(s.dens[x]! * lumpAt(WAY[x]!, !k, ask.flight, 0, s.phase) / was.dens[i]![j]!).toBeCloseTo(1, 4); expect(s.push[x]! * (k ? ask.powerBack / ask.back : ask.powerOut / ask.out) / ask.flight / Math.max(was.watt[i]![j]!, 1e-30)).toBeCloseTo(was.watt[i]![j]! ? 1 : 0, 4);
    }); });
  });
  it('is seen from the place of the approved picture, not mirrored', () => {
    const e = eyeOf(scene, frame)!; expect(far(e.eye.eye, [61.9159040913125, -28.13133688816295, 13.818132819102985])).toBeLessThan(1e-6);
    expect(far(e.eye.rows[0], [-.6000556106989933, -.7999582889555293, 0])).toBeLessThan(1e-6); expect(far(e.eye.rows[1], [.1218103646101899, -.09137100488210313, .9883387954241034])).toBeLessThan(1e-6); expect(far(e.eye.rows[2], [.7906298116958347, -.5930582394657178, -.15227089498532778])).toBeLessThan(1e-6);
    expect(far(e.scene.world, [133.66321830922692, -81.94961597025723, 0])).toBeLessThan(1e-3);
  });
  it('sends the light of the old picture, in every part of it', () => {
    // Every kept point laid down whole on a coarse grid: no pixels, no blur, the same light.
    const { eye } = eyeOf(scene, frame)!, made = makeArc(ask), w = old.line148.width, h = old.line148.height, grid = old.line148.cells.map(r => r.map(() => 0)), unit = planck(26e-6, UNIT_K) * .5e-6, p = made.points;
    for (let s = 0; s < made.strands.length / 4; s++) for (let i = 0; i < POINTS - 1; i++) {
      const o = (s * POINTS + i) * 8, light = (o: number, i: number) => { const at = [p[o]!, p[o + 1]!, p[o + 2]!] as V3, to = eye.eye.map((x, k) => x - at[k]!) as V3, l = Math.hypot(...to), out = made.strands[4 * s + 3]! > .5, lump = lumpAt(WAY[3 * i]!, out, ask.flight, 0, made.strands.subarray(4 * s, 4 * s + 3) as unknown as number[]); return lineLight(p[o + 7]! * lump, made.shine[out ? 0 : 1]!, [p[o + 4]!, p[o + 5]!, p[o + 6]!], to.map(x => x / l) as V3) / unit; };
      const a = light(o, i), b = light(o + 8, i + 1), piece = Math.hypot(p[o + 8]! - p[o]!, p[o + 9]! - p[o + 1]!, p[o + 10]! - p[o + 2]!);
      for (let k = 0; k < 16; k++) {
        const t = (k + .5) / 16, d = [0, 1, 2].map(c => p[o + c]! + (p[o + 8 + c]! - p[o + c]!) * t - eye.eye[c]!) as V3, on = (r: V3) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2], z = on(eye.rows[2]); if (z < 1e-4) continue;
        const wide = p[o + 3]! + (p[o + 11]! - p[o + 3]!) * t, share = Math.PI * wide * wide * (a + (b - a) * t) * piece / 16 * (eye.focal / z) ** 2, x = Math.floor((w / 2 + on(eye.rows[0]) / z * eye.focal) / 40), y = Math.floor((h / 2 - on(eye.rows[1]) / z * eye.focal) / 40), row = grid[y]; if (row && x >= 0 && x < row.length) row[x]! += share;
      }
    }
    // Wide strands beside the eye spill over cells: whole rows are held to a tenth or two, the far stream closely.
    const sum = (g: number[][]) => g.flat().reduce((x, y) => x + y, 0); expect(sum(grid) / old.line148.sum).toBeGreaterThan(.8); expect(sum(grid) / old.line148.sum).toBeLessThan(1.25);
    expect(grid[4]!.slice(8, 11).reduce((x, y) => x + y, 0) / old.line148.cells[4]!.slice(8, 11).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 0);
  });
  it('moves by the clock alone: a lump goes on with its cells and comes round', () => {
    const e = eyeOf(scene, frame)!, made = { shine: Float32Array.of(1, 1) }, hour = (d: number) => [...arcRows(e.eye, e.scene, made, steps(Math.abs(d) * DAY) * (d < 0 ? -1n : 1n), 0n)].slice(ArcRows.float('hour'), ArcRows.float('hour') + 3);
    expect(hour(0)).toEqual([0, 0, 0]); expect(hour(.08)[2]).toBeCloseTo(.5, 6); expect(hour(-.04)[2]).toBeCloseTo(.75, 6); expect(hour(1.9)[0]! % 1).toBeCloseTo(0, 5);
    const phase = [1, 2, 3]; expect(lumpAt(.3, true, ask.flight, .5, phase)).not.toBeCloseTo(lumpAt(.3, true, ask.flight, 0, phase), 2);
  });
  it('takes the world round its star with the clock, and the strands with it', () => {
    const later = onOrbit({ ...scene, time: steps(224.7 / 4 * DAY) }), world = later.spheres[1]!.position, d = Math.hypot(...world); expect(Math.atan2(-world[1], world[0])).toBeCloseTo(-.55 + Math.PI / 2, 6); expect(d / 149597870700).toBeCloseTo(.7233, 6);
    const view = { ...frame, order: later.spheres, eyeKm: later.spheres.map(s => frame.view(s.position.map((x, i) => (x - scene.look!.eye[i]!) / 1e3))) } as unknown as BodyFrame, a = eyeOf(scene, frame)!, b = eyeOf(later, view)!;
    expect(far(b.scene.world, a.scene.world)).toBeLessThan(1e-4); expect(far(b.eye.eye, [a.eye.eye[1], -a.eye.eye[0], a.eye.eye[2]])).toBeLessThan(1e-4); expect(b.sky).toEqual(a.sky); expect(onOrbit(later)).toEqual(later); expect(askOf(later)).toEqual(given);
  });
  it('has the far stars of the old film where its frame 148 shows them', () => {
    const s = farStars(APPROVED), [r, u, f] = APPROVED.rows, on = (i: number, v: V3) => s[i]! * v[0] + s[i + 1]! * v[1] + s[i + 2]! * v[2], seen: [number, number, number][] = [];
    for (let i = 0; i < s.length; i += 4) { const z = on(i, f); if (z > .2) seen.push([Math.round(APPROVED.width / 2 + on(i, r) / z * APPROVED.focal), Math.round(APPROVED.height / 2 - on(i, u) / z * APPROVED.focal), s[i + 3]!]); }
    for (const [x, y] of old.stars148) expect(seen.some(q => Math.abs(q[0] - x!) <= 1 && Math.abs(q[1] - y!) <= 1 && q[2] > .05), `star at ${x}, ${y}`).toBe(true);
  });
  it('spreads the halo by the shares of the approved look, at every size', () => {
    for (const [w, h] of [[378, 256], [1280, 720], [3024, 1890]] as const) {
      const s = spreads(w, h, w / 2 / Math.tan(22 * Math.PI / 180)), mean = (a: Float32Array) => a.reduce((x, y, l) => x + y * spreadOf(l) ** 2, 0), sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
      expect(sum(s.glow)).toBeCloseTo(.94, 5); expect(mean(s.glow) / (([[4, .30], [14, .26], [42, .22], [120, .16]] as const).reduce((a, [q, k]) => a + k * (q * w / 1280) ** 2, 0))).toBeCloseTo(1, 1); expect(s.core + sum(s.glare)).toBeCloseTo(1, 5); expect(s.core).toBeGreaterThan(.55);
    }
    const rows = petrovaRows(eyeOf(scene, frame)!.eye, eyeOf(scene, frame)!.scene); expect(rows.length).toBe(4 * PetrovaRows.rows); expect(rows.every(Number.isFinite)).toBe(true); expect(SHADOW).toBeCloseTo(7.854e-11, 14);
  });
});
