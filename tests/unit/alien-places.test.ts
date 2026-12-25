/** The old alien places in the engine: the same ground, the same things and the same sky as their makers had (wild-worlds of cloud/wild-worlds a1f5b459d, run by itself). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { convertVector } from '../../src/core/frames';
import { alienGround } from '../../src/alien/ground';
import { alienLaid, alienMaker, laidScene } from '../../src/alien/maker';
import { type AlienId, LIFE, STUDIO, alienScene, stageOf } from '../../src/alien/places';
import { build, height, landOf } from '../../src/alien/old/studio-worlds/stage.ts';
import { field, readPlace, shot } from '../../src/alien/old/studio-life/place.ts';
import type { Scene } from '../../src/alien/old/living-ground/kit.ts';
import { rockColour } from '../../src/alien/rock';
import { alienWorld, planetOf } from '../../src/alien/worlds';
import { WILD, wild } from '../../src/alien/old/wild-worlds/record.ts';
import { planet } from '../../src/alien/old/living-ground/sites.ts';
import { PLACES } from '../../src/alien/old/wild-worlds/places.ts';
import { LEVELS, item, wordsOf } from '../../src/craft/laid/kind';
import { WORDS } from '../../src/craft/laid/mesh';
import { inFrame, standing } from '../../src/engine/stand';
import { direction } from '../../src/photometric/body/land/cube';
import { systemFrames } from '../../src/photometric/body/scene';

/** Of an old scene: heights (and colours) at points; how many copies, the sum of their places, the eye. */
interface OldPlace { land: number[][]; n: number; at: number[]; eye: number[]; lamps?: number; fog?: number; lays?: number }
const old = JSON.parse(readFileSync(new URL('./alien-places.old.json', import.meta.url), 'utf8')) as { belt: number[][]; studio?: Record<string, OldPlace>; life?: Record<string, OldPlace>; land: Record<string, number[][]>; scenes: Record<string, { count: number; at: number[]; eye: number[] }> };
describe('ground', () => {
  for (const [id, points] of Object.entries(old.land)) it(`${id} has its old heights and colours`, () => {
    const L = PLACES[id]!.ground(wild(id, { imaginedLife: true, imaginedLand: true }), {}), g = alienGround(id as AlienId); let high = 0, hue = 0;
    // Points are kept to seven figures, so heights far out are asked a millimetre beside.
    for (const [x, y, z, ...c] of points as [number, number, number, number, number, number][]) { if (Math.hypot(x, y) > 3000) continue; high = Math.max(high, Math.abs(g.bed(x, y, 0.4) - z)); L.tone(x, y, z, 0.3, 0.4).forEach((v, i) => { hue = Math.max(hue, Math.abs(v - c[i]!)); }); }
    expect(high).toBeLessThan(0.01); expect(hue).toBeLessThan(0.01);
  });
  it('bare rock lies between its two beds', () => { let a = 0; const n = 4000; for (let i = 0; i < n; i++) a += rockColour({ a: [0.4, 0.4, 0.4], b: [0.2, 0.2, 0.2], bed: 5, stain: 0 }, i * 1.7 % 300, i * 0.77 % 300, i * 0.31 % 90, 0.9, 0.2, 0)[1] / n; expect(a).toBeGreaterThan(0.2); expect(a).toBeLessThan(0.36); });
});
it('the land under the floating islands is that of the old planet', () => {
  const S = planet({ lon: 0, lat: 0 }); for (const [x, y, ...was] of old.belt) { const p = S.at(x!, y!); [p.z, p.gx, p.gy, p.T, p.wet, p.soil].forEach((v, i) => expect(Math.abs(v - was[i]!)).toBeLessThan(i ? 0.003 : 0.02)); }
});
describe('things', () => {
  const view = { id: 'mere', cam: 'eye' } as const, was = old.scenes['mere-eye']!;
  it('mere holds every plate, stone and cup of its old picture, where they were', () => {
    // The old scene had four more: the three fans of its ground and its lake, which are the engine's here.
    const { scene, view: v } = alienScene(view), at = [0, 0, 0]; let n = 0; scene.instances((_o, m) => { n++; [3, 7, 11].forEach((k, i) => { at[i]! += m[k]!; }); });
    expect(n).toBe(was.count - 4); v.eye.forEach((x, i) => expect(Math.abs(x - was.eye[i]!)).toBeLessThan(1e-4)); at.forEach((x, i) => expect(Math.abs(x - was.at[i]!)).toBeLessThan(0.1));
    const laid = alienLaid(view); expect(laid.reduce((a, l) => a + l.copies.length, 0)).toBe(n); expect(laid.length).toBeLessThan(120);
  });
  it('a nearer level has more of the shape, the last all of it', () => {
    const meshes = laidScene(alienScene(view).scene).meshes, l = alienLaid(view).find(x => 'parts' in x.shape.of && x.shape.of.parts.length === 1 && meshes[x.shape.of.parts[0]!.mesh]!.triangles > 20000)!, made = Array.from({ length: LEVELS }, (_, k) => wordsOf(alienMaker, l.shape.of, k)), tris = made.map(m => m.index.length / 3);
    for (let k = 1; k < LEVELS; k++) expect(tris[k]).toBeGreaterThan(tris[k - 1]!);
    expect(tris[LEVELS - 1]).toBe(meshes[(l.shape.of as unknown as { parts: { mesh: number }[] }).parts[0]!.mesh]!.triangles);
    const f = new Float32Array(made[0]!.words.buffer); let out = 0; for (let v = 0; v < f.length; v += WORDS) for (let c = 0; c < 3; c++) out = Math.max(out, Math.abs(f[v + c]! - l.shape.mid[c]!) - l.shape.half[c]!); expect(out).toBeLessThan(1e-4);
    expect(item(0, { frame: 'x', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, l).pieces!.length).toBe(l.copies.length);
  });
});
/** Copies of a scene, their number and the sum of their places. */
const sumOf = (sc: Scene): { n: number; at: number[] } => { const at = [0, 0, 0]; let n = 0; const add = (x: number, y: number, z: number) => { n++; at[0]! += x; at[1]! += y; at[2]! += z; }; sc.instances((_o, m) => add(m[3]!, m[7]!, m[11]!)); for (const r of sc.rocks) add(r.stand.x, r.stand.y, r.stand.z); return { n, at }; };
/** Numbers were kept to seven figures. */
const near = (a: number, b: number, off = 2e-6) => expect(Math.abs(a - b)).toBeLessThan(Math.max(1e-3, off * Math.abs(b)));
describe('places of studio-worlds', () => {
  for (const id of STUDIO) it(`${id}: land, colours and things of the old maker`, () => {
    const s = stageOf(id), was = old.studio![id]!, h = height(s); let L: ReturnType<typeof landOf> | null = null; try { L = landOf(id, s); } catch { /* its colours need what stands there */ }
    for (const [x, y, z, ...c] of was.land as [number, number, number, ...number[]][]) { const v = h(x, y, 0.3); expect(Math.abs(v - z)).toBeLessThan(0.02 + 1e-5 * Math.abs(z)); if (L && c.length) L.tone(x, y, v, 0.2, 0.3).forEach((t, i) => expect(Math.abs(t - c[i]!)).toBeLessThan(0.02)); }
    const { scene, eye } = build(id, s, { size: [320, 180], q: 0.05, air: '', disc: t => t.of }), { n, at } = sumOf(scene); eye.forEach((x, i) => near(x, was.eye[i]!));
    // Ground, water and what is dammed are the engine's own here: those are the copies that lay at nothing.
    expect(was.n - n).toBeGreaterThanOrEqual(0); expect(was.n - n).toBeLessThanOrEqual(8); at.forEach((x, i) => near(x, was.at[i]!)); expect(scene.lamps.length).toBe(was.lamps); expect(scene.fog.length).toBe(was.fog);
  }, 60000);
});
describe('places of studio-life', () => {
  for (const id of LIFE) it(`${id}: land and who stands where`, () => {
    const p = readPlace(id), was = old.life![id]!; for (const [x, y, z] of was.land as [number, number, number][]) near(field(p.land.layers, x, y, 0), z);
    const { w, view } = shot(p, { level: 0.15, size: [160, 100] }), { n, at } = sumOf(w); (view.eye as number[]).forEach((x, i) => near(x, was.eye[i]!)); expect(was.n - n).toBe(was.lays); at.forEach((x, i) => near(x, was.at[i]!));
  }, 120000);
});
describe('worlds', () => {
  // A few of them: making a world's air and weather takes seconds.
  for (const id of ['slake', 'sift', 'wheeltide', 'rimesun', 'setting', 'cord'] as const) it(`${id} is a world with ground and light`, () => {
    const s = alienWorld({ id }), g = alienGround(id); expect(s.spheres.some(x => x.id === 'world' && x.land?.place?.maker === id), id).toBe(true); expect(Number.isFinite(g.bed(20, 30, 0.5)) && g.colour(20, 30, g.bed(20, 30, 0.5), 0, 0, 0.5).every(Number.isFinite), id).toBe(true); if (id !== 'rimesun') expect(s.spheres.some(x => x.temperatureK > 0), id).toBe(true);
  }, 60000);
  it('the suns stand where the old sky has them, with its light', () => {
    for (const id of ['limn', 'tethra', 'dyad'] as const) {
      const s = alienWorld({ id }), w = s.spheres.find(x => x.id === 'world')!, { ground } = systemFrames(s).solid.find(x => x.ground.id.endsWith('/world/ground'))!, up = direction(...w.land!.place!.at), turn = standing(up, 0), foot = convertVector([...up] as [number, number, number], ground, s.frame), l = Math.hypot(...foot);
      WILD[id]!.lights.forEach((sun, i) => {
        const b = s.spheres[i]!, d = b.position.map((x, c) => x - w.position[c]! - foot[c]! / l * w.radiusM), far = Math.hypot(...d), on = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const).map(a => { const v = convertVector(inFrame(turn, a) as [number, number, number], ground, s.frame), m = Math.hypot(...v); return v.reduce((q, x, c) => q + x * d[c]!, 0) / m / far; });
        expect(Math.asin(on[2]!) * 180 / Math.PI).toBeCloseTo(sun.el, 3); expect(Math.sin(Math.atan2(on[1]!, on[0]!) - sun.az * Math.PI / 180)).toBeCloseTo(0, 5);
        expect((b.radiusM / far) ** 2 * 5.670e-8 * b.temperatureK ** 4 / 1361).toBeCloseTo(sun.flux, 3);
      });
    }
  });
  it('air is that of the old maker', () => { expect(planetOf('halyard')).toMatchObject({ pressure: 8e5, warmth: 368, gravity: 10.4 }); expect(planetOf('mere').gases).toEqual({ ch4: 0.05 }); });
});
