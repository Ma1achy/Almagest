import { broken } from '../../../../../src/core/result';
import { valueOf } from '../../../names/value';
// source: cloud/wild-worlds a1f5b459d
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { convertVector } from '../../../../../src/core/physics/frames/coordinates';
import { alienGround } from '../../../../../src/makers/life/alien/sites/ground';
import { alienLaid, alienMaker, laidScene } from '../../../../../src/makers/life/alien/maker';
import { type AlienId, LIFE, STUDIO, alienScene, stageOf } from '../../../../../src/makers/life/alien/sites/index';
import { build, height, landOf } from '../../../../../src/makers/life/alien/stage/index.ts';
import { field, readPlace, shot } from '../../../../../src/makers/life/alien/body-plans/place.ts';
import type { Scene } from '../../../../../src/makers/life/alien/living-ground/kit.ts';
import { type IsleView, isleHigh, isleScene } from '../../../../../src/makers/life/alien-seas/isles';
import { tableScene, type TableView } from '../../../../../src/makers/life/alien/sky/isles';
import { DARK, ROCK_PLACES, type RockPlace, rockHigh, rockScene, rockView } from '../../../../../src/makers/life/alien/rock-world/index';
import { rockColour } from '../../../../../src/makers/life/alien/rock-world/surface';
import { alienWorld, planetOf } from '../../../../../src/session/worlds/design/alien-worlds';
import { WILD, wild } from '../../../../../src/makers/life/alien/habitats/record.ts';
import { planet } from '../../../../../src/makers/life/alien/living-ground/sites.ts';
import { PLACES } from '../../../../../src/makers/life/alien/habitats/places.ts';
import { LEVELS, item, wordsOf } from '../../../../../src/engine/simulate/things/laid-kind';
import { WORDS } from '../../../../../src/makers/shared/laid/mesh';
import { inFrame, standing } from '../../../../../src/core/physics/frames/stand';
import { direction } from '../../../../../src/core/math/geometry/cube';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';

interface OldPlace { land: number[][]; n: number; at: number[]; eye: number[]; lamps?: number; fog?: number; lays?: number }
interface OldTable { counts: number[]; faces: number[]; falls: number[][] }
const old = JSON.parse(readFileSync(new URL('./places.reference.json', import.meta.url), 'utf8')) as { belt: number[][]; studio?: Record<string, OldPlace>; life?: Record<string, OldPlace>; lands?: Record<string, OldLand>; isles?: unknown; dark?: Record<string, { items: number; tris: number; lamps: number; light: number; eye: number[]; land: number[][] }>; table?: OldTable; tables?: Record<string, OldTable>; land: Record<string, number[][]>; scenes: Record<string, { count: number; at: number[]; eye: number[] }> };
const sumOf = (sc: Scene): { n: number; at: number[] } => { const at = [0, 0, 0]; let n = 0; const add = (x: number, y: number, z: number) => { n++; at[0]! += x; at[1]! += y; at[2]! += z; }; sc.instances((_o, m) => add(m[3]!, m[7]!, m[11]!)); for (const r of sc.rocks) add(r.stand.x, r.stand.y, r.stand.z); return { n, at }; };
const near = (a: number, b: number, off = 2e-6) => expect(Math.abs(a - b)).toBeLessThan(Math.max(1e-3, off * Math.abs(b)));
interface OldLand { n: number; tris: number; at: number[]; turn: number; lamps: number; lamp: number[]; fog: number; eye: number[]; look: number[]; stems: number; stemAt: number[]; kinds: string[]; water: number[]; land: number[][] }
const long = it.runIf(!!process.env.ALIEN_LONG);
// source: cloud/sea-islands, cloud/rock-world
interface OldIsle { name: string; n: number; tris: number; at: number[]; hides: number; meshes: number; lamps: number; tally: [string, number][]; sunk: number; lean: number[]; land: number[][] }

export function groundAndThings(): void {
  describe('ground', () => {
    for (const [id, points] of Object.entries(old.land)) it(`${id} has its old heights and colours`, () => {
      const L = PLACES[id]!.ground(valueOf(wild(id, { imaginedLife: true, imaginedLand: true })), {}), g = alienGround(id as AlienId); let high = 0, hue = 0;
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
      const { scene, view: v } = alienScene(view), at = [0, 0, 0]; let n = 0; scene.instances((_o, m) => { n++; [3, 7, 11].forEach((k, i) => { at[i]! += m[k]!; }); });
      expect(n).toBe(was.count - 4); v.eye.forEach((x, i) => expect(Math.abs(x - was.eye[i]!)).toBeLessThan(1e-4)); at.forEach((x, i) => expect(Math.abs(x - was.at[i]!)).toBeLessThan(0.1));
      const laid = alienLaid(view); expect(laid.reduce((a, l) => a + l.copies.length, 0)).toBe(n); expect(laid.length).toBeLessThan(120);
    });
    it('a nearer level has more of the shape, the last all of it', () => {
      const meshes = laidScene(alienScene(view).scene).meshes, l = alienLaid(view).find(x => 'parts' in x.shape.of && x.shape.of.parts.length === 1 && meshes[x.shape.of.parts[0]!.mesh]!.triangles > 20000)!, made = Array.from({ length: LEVELS }, (_, k) => wordsOf(alienMaker, l.shape.of, k)), tris = made.map(m => m.index.length / 3);
      for (let k = 1; k < LEVELS; k++) expect(tris[k]).toBeGreaterThan(tris[k - 1]!);
      if (!('parts' in l.shape.of)) broken('Expected parts');
      expect(tris[LEVELS - 1]).toBe(meshes[l.shape.of.parts[0]!.mesh]!.triangles);
      const f = new Float32Array(made[0]!.words.buffer); let out = 0; for (let v = 0; v < f.length; v += WORDS) for (let c = 0; c < 3; c++) out = Math.max(out, Math.abs(f[v + c]! - l.shape.mid[c]!) - l.shape.half[c]!); expect(out).toBeLessThan(1e-4);
      expect(item(0, { frame: 'x', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, l).pieces!.length).toBe(l.copies.length);
    });
  });
}

export function studioWorlds(): void {
  describe('places of studio-worlds', () => {
    for (const id of STUDIO) it(`${id}: land, colours and things of the old maker`, () => {
      const s = stageOf(id), was = old.studio![id]!, h = height(s);
      const land = was.land.some(point => point.length > 3) ? landOf(id, s) : undefined;
      for (const [x, y, z, ...colour] of was.land as [number, number, number, ...number[]][]) {
        const ground = h(x, y, 0.3);
        expect(Math.abs(ground - z)).toBeLessThan(0.02 + 1e-5 * Math.abs(z));
        if (colour.length) land!.tone(x, y, ground, 0.2, 0.3).forEach((t, i) => expect(Math.abs(t - colour[i]!)).toBeLessThan(0.02));
      }
      const { scene, eye } = build(id, s, { size: [320, 180], q: 0.05, air: '', disc: t => t.of }), { n, at } = sumOf(scene); eye.forEach((x, i) => near(x, was.eye[i]!));
      expect(was.n - n).toBeGreaterThanOrEqual(0); expect(was.n - n).toBeLessThanOrEqual(8); at.forEach((x, i) => near(x, was.at[i]!)); expect(scene.lamps.length).toBe(was.lamps); expect(scene.fog.length).toBe(was.fog);
    });
  });
}

export function studioLife(): void {
  describe('places of studio-life', () => {
    for (const id of LIFE) it(`${id}: land and who stands where`, () => {
      const p = readPlace(id), was = old.life![id]!; for (const [x, y, z] of was.land as [number, number, number][]) near(field(p.land.layers, x, y, 0), z);
      const { w, view } = shot(p, { level: 0.15, size: [160, 100] }), { n, at } = sumOf(w); (view.eye as number[]).forEach((x, i) => near(x, was.eye[i]!)); expect(was.n - n).toBe(was.lays); at.forEach((x, i) => near(x, was.at[i]!));
    });
  });
}

export function lands(): void {
  describe('places of alien-lands', () => {
    for (const [key, was] of Object.entries(old.lands ?? {})) (key === 'lyre' ? long : it)(`${key}: things, trees, ground and lamps of the old maker`, () => {
      const id = (key.startsWith('floor') ? 'floor' : key) as AlienId, { scene: sc, view } = alienScene(key === id ? { id } : { id, cam: key }), at = [0, 0, 0]; let n = 0, tris = 0, turn = 0;
      sc.instances((o, m) => { n++; [3, 7, 11].forEach((k, i) => { at[i]! += m[k]!; }); for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) turn += Math.abs(m[k]!); for (const p of sc.obj[o]!) if ('mesh' in p) tris += sc.mesh[p.mesh as number]!.nt; });
      if (id === 'umbra') { n--; turn -= 3; tris -= 24 * 720 * 2; }
      const lamp = [0, 0, 0, 0]; for (const l of sc.lamps) { l.p.forEach((v, i) => { lamp[i]! += v; }); lamp[3]! += l.i[0] + l.i[1] + l.i[2]; }
      const stems = sc.trees.flatMap(t => t.stems), stemAt = stems.reduce((t, s) => [t[0]! + s.x, t[1]! + s.y, t[2]! + s.z, t[3]! + s.age], [0, 0, 0, 0]);
      expect({ n, tris, lamps: sc.lamps.length, fog: sc.fog.length, stems: stems.length, kinds: [...new Set(stems.map(s => s.S.name))].sort(), water: sc.waters.map(w => w.z) }).toEqual({ n: was.n, tris: was.tris, lamps: was.lamps, fog: was.fog, stems: was.stems, kinds: was.kinds, water: was.water });
      near(turn, was.turn); for (const [now, then] of [[at, was.at], [lamp, was.lamp], [stemAt, was.stemAt], [view.eye, was.eye], [view.look, was.look]] as const) now.forEach((v, i) => near(v, then[i]!));
      for (const [x, y, z, ...c] of was.land as [number, number, number, ...number[]][]) { const p = sc.bare!.site.at(x, y); near(p.z, z); sc.bare!.colour(x, y, p, 0.3).forEach((v, i) => near(v, c[i]!)); }
    }, key === 'lyre' ? 580000 : 120000);
  });
}

export function islands(): void {
  describe('floating islands of the sea', () => {
    const views = (old.isles ?? {}) as Record<IsleView, { eye: number[]; isles: OldIsle[] }>;
    for (const v of Object.keys(views) as IsleView[]) (v === 'raft' || v === 'bog' ? it : long)(`${v}: what grows there is what the old program grew`, () => {
      const was = views[v], s = isleScene(v), first = was.isles[0]!; s.life.eye.forEach((x, i) => near(x, was.eye[i]!, 1e-5));
      const own = s.life.copies.slice(0, was.isles.reduce((a, l) => a + l.n, 0)), at = [0, 0, 0]; for (const c of own.slice(0, first.n)) [3, 7, 11].forEach((k, i) => { at[i]! += c.m[k]!; });
      expect(own.slice(0, first.n).reduce((a, c) => a + s.life.meshes[c.mesh]!.nt, 0)).toBe(first.tris); at.forEach((x, i) => expect(Math.abs(x - first.at[i]!)).toBeLessThan(0.05 + 1e-4 * first.n));
      for (const [x, y, z] of first.land as [number, number, number][]) { const under = z - isleHigh(v, x, y); if (z > -20) expect(under, `${x} ${y}`).toBeGreaterThan(0.05); else if (z > -250 && v !== 'group') expect(under, `${x} ${y}`).toBeGreaterThan(-0.5); if (z > -250 && v !== 'group') expect(under, `${x} ${y}`).toBeLessThan(1.5); }
    }, 300000);
  });
}

export function darkWorld(): void {
  describe('places of the dark world', () => {
    for (const [name, was] of Object.entries(old.dark ?? {}) as [RockPlace, NonNullable<typeof old.dark>[string]][]) {
      const id = DARK[ROCK_PLACES.indexOf(name)];
      it(`${id}: ground and eye of the old program`, () => { const { eye } = rockView(name); eye.forEach((v, i) => near(v, was.eye[i]!, 1e-5)); for (const [x, y, z] of was.land as [number, number, number][]) expect(Math.abs(rockHigh(name, x, y, 0.2) - z)).toBeLessThan(0.01); });
      long(`${id}: its stones and melt`, () => {
        const s = rockScene(name), { triangles, light } = { triangles: [...s.copies].reduce((a, c) => a + s.meshes[c.mesh]!.triangles, 0), light: s.glows.reduce((a, g) => a + g.light[0]! + g.light[1]! + g.light[2]!, 0) }; console.log(id, triangles, was.tris, s.glows.length, was.lamps, light, was.light);
        expect(Math.abs(triangles / was.tris - 1)).toBeLessThan(0.002); expect(Math.abs(s.glows.length - was.lamps)).toBeLessThanOrEqual(2); expect(Math.abs(light / was.light - 1)).toBeLessThan(0.005);
      }, 580000);
    }
  });
  describe('the Sundered Table', () => {
    for (const [view, was] of Object.entries({ wide: old.table!, ...old.tables }) as [TableView, OldTable][]) long(`${view}: has the rocks, plants, bridges and falls of the old program`, () => {
      const { counts, scene } = tableScene(view, { w: '160' }), [rock, trees, vines, roots, faces, bridges, below, falls, all] = counts as [number, number, number, number, number, number, number, number, number]; console.log(view, counts.join(' '), '|', was.counts.join(' '), was.faces.join(' '));
      const [t, v, r, b, land, f, things] = was.counts as [number, number, number, number, number, number, number];
      expect([trees, vines, bridges, falls]).toEqual([t, v, b, f]);
      expect(Math.abs(roots - r)).toBeLessThanOrEqual(0.01 * r); expect(Math.abs(all - below + 1 - (things - land))).toBeLessThanOrEqual(2); expect(Math.abs(below / land - 1)).toBeLessThan(0.01);
      expect(Math.abs(rock - was.faces[0]!)).toBeLessThan(0.006);
      expect(Math.abs(faces - was.faces[1]!)).toBeLessThan(0.006 + 0.015 * was.faces[1]!);
      scene.fog.filter(f => f.kind === 1).forEach((f, i) => f.c.forEach((v, k) => expect(Math.abs(v - was.falls[i]![k + 1]!)).toBeLessThan(0.6)));
    }, 580000);
  });
}

export function worlds(): void {
  describe('worlds', () => {
    for (const id of ['slake', 'sift', 'wheeltide', 'rimesun', 'setting', 'cord'] as const) it(`${id} is a world with ground and light`, () => {
      const s = alienWorld({ id }), g = alienGround(id); expect(s.spheres.some(x => x.id === 'world' && x.land?.place?.maker === id), id).toBe(true); expect(Number.isFinite(g.bed(20, 30, 0.5)) && g.colour(20, 30, g.bed(20, 30, 0.5), 0, 0, 0.5).every(Number.isFinite), id).toBe(true); if (id !== 'rimesun') expect(s.spheres.some(x => x.temperatureK > 0), id).toBe(true);
    });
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
}
