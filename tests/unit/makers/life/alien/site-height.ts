import { casesInPart } from '../../cases';
import { valueOf } from '../../../names/value';
import { readFileSync, writeFileSync } from 'node:fs';
import '../../../../../src/makers/life/alien/ossar/code';
import { expect, it } from 'vitest';
import { alienGlobe, globeLevel } from '../../../../../src/makers/life/alien/sites/globe';
import { ALIENS, alienSoon, type AlienId } from '../../../../../src/makers/life/alien/sites/index';
import { alienBall, firstSite, planetOf } from '../../../../../src/session/worlds/design/alien-worlds';
import { AGE_CASTS, ELSE_CASTS, ageWorld, type AgeCast } from '../../../../../src/ui/search/cast-worlds';
import { livingPlace, type LivingId } from '../../../../../src/makers/life/flora/sites/all';
import { broadAt, deepAt, reachOf, type Maker } from '../../../../../src/makers/land/local-ground/makers';
import { gasScaleM } from '../../../../../src/core/physics/matter/gas-scale';
import { direction, faceOf, texelM } from '../../../../../src/core/math/geometry/cube';
import { groundHeight, world, type Land } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import type { Sphere } from '../../../../../src/engine/simulate/worlds/scene';

type Site = [face: number, u: number, v: number, level: number];
const FILE = new URL('../../../../../src/makers/land/local-ground/kept.json', import.meta.url), ask = process.env.ALIEN_SITES, all = (): Record<string, { at: [number, number, number]; level: number }> => JSON.parse(readFileSync(FILE, 'utf8')), kept = (): Record<string, Site> => { const o = all(); return Object.fromEntries(IDS.filter(id => o[id]).map(id => [id, [...o[id]!.at, o[id]!.level]])); }, short = (x: number, n: number) => Math.round(x * n) / n;
const AGES = [...AGE_CASTS, ...ELSE_CASTS], isAge = (id: string): boolean => id.startsWith('l-'), IDS: readonly string[] = [...ALIENS, ...AGES.map(c => `l-${c}`)];
const ballOf = (id: string): Sphere => isAge(id) ? valueOf(ageWorld(id.slice(2) as AgeCast)).spheres.find(s => s.id === 'world')! : alienBall({ id: id as AlienId });
function seaOf(id: string): number | null {
  const m = id as Maker, r = 0.9 * reachOf(m), at = Array.from({ length: 8 }, (_, k) => [r * Math.cos(k * Math.PI / 4), r * Math.sin(k * Math.PI / 4)]).flat(), deep = deepAt(m, at), top = broadAt(m, at), wet = [...deep ?? []].flatMap((d, i) => d > 0.5 ? [top[i]!] : []);
  return wet.length > 4 ? wet[0]! : null;
}
const lands = new Map<string, (d: Vector3) => number>();
function bare({ place: _, ...land }: Land, R: number): (d: Vector3) => number { const k = JSON.stringify([land, R]); let f = lands.get(k); if (!f) { if (lands.size > 2) lands.clear(); lands.set(k, f = groundHeight(world(land as Land, R), Math.max(0, Math.round(Math.log2(texelM(R, 0) / 100))))); } return f; }
const unit = (p: readonly number[]): Vector3 => { const m = Math.hypot(...p); return [p[0]! / m, p[1]! / m, p[2]! / m]; };
const MOST = 1500;
function round(h: (d: Vector3) => number, d: Vector3, R: number): { mid: number; lo: number; hi: number } {
  const l = Math.hypot(d[0], d[1]), e = [-d[1] / l, d[0] / l, 0], n = [-d[2] * e[1]!, d[2] * e[0]!, l], mid = h(d), all = [mid];
  for (const m of [1500, 6000, 15000]) for (let k = 0; k < 8; k++) { const c = Math.cos(k * Math.PI / 4) * m / R, s = Math.sin(k * Math.PI / 4) * m / R; all.push(h(unit(d.map((x, i) => x + e[i]! * c + n[i]! * s)))); }
  return { mid, lo: Math.min(...all), hi: Math.max(...all) };
}
function look(id: string): Site | null {
  const ball = ballOf(id), R = ball.radiusM; if (!ball.land?.place) return null;
  const first = isAge(id) ? { at: [0, 0.31, 0.27] as [number, number, number] } : firstSite(id as AlienId), globe = !isAge(id) && globeLevel(id as AlienId);
  if (globe !== false && globe !== null) return [...first.at, short(globe, 1000)];
  const h = bare(ball.land, R), sea = seaOf(id), d0 = direction(first.at[0], first.at[1], first.at[2]), a = Math.asin(d0[2]), o0 = Math.atan2(d0[1], d0[0]); let best: { cost: number; site: Site } | null = null;
  for (let k = 0; k < 120; k++) {
    const o = o0 + 2 * Math.PI * k / 120, f = faceOf([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]), at: [number, number, number] = [f.face, short(f.u, 1e6), short(f.v, 1e6)], { mid, lo, hi } = round(h, direction(at[0], at[1], at[2]), R);
    const cost = sea !== null ? 10 * Math.max(0, hi + 30) + Math.max(0, 300 + mid) : Math.abs(mid - 80) + (hi - lo) + 5 * Math.max(0, 5 - mid) + 0.5 * Math.max(0, -lo);
    if (!best || cost < best.cost) best = { cost, site: [...at, short(sea !== null ? -sea : mid, 1000)] };
  }
  return best!.site;
}
const seenFrom = (id: string) => { const { view: v, sky } = livingPlace(id as LivingId), mist = Object.fromEntries((['mist', 'mistg', 'fog'] as const).filter(k => sky[k] !== undefined).map(k => [k, sky[k]])), fine = (p: readonly number[]) => p.map(x => short(x, 1e5)); return { eye: fine(v.eye), look: fine(v.look), fov: v.fov, ...Object.keys(mist).length && { sky: mist } }; };

export function siteCatalogue(): void {
  it.runIf(process.env.ALIEN_SEEN)('writes the cameras alone', () => { const o = all() as Record<string, object>; for (const id of IDS.filter(isAge)) o[id] = { ...seenFrom(id), ...o[id] }; writeFileSync(FILE, `{\n${Object.keys(o).map(k => `${JSON.stringify(k)}:${JSON.stringify(o[k])}`).join(',\n')}\n}\n`); });
  it.runIf(ask)('writes', async () => {
    const had = kept(); await Promise.all(ALIENS.map(id => alienSoon(id)));
    for (const id of ask === '1' ? IDS.filter(x => !(x in had)) : ask!.split(',')) { const s = look(id); if (!s) continue; const o = { ...all(), [id]: { ...isAge(id) && seenFrom(id), at: s.slice(0, 3), level: s[3] } } as Record<string, unknown>;   writeFileSync(FILE, `{\n${Object.keys(o).map(k => `${JSON.stringify(k)}:${JSON.stringify(o[k])}`).join(',\n')}\n}\n`); }
  }, 7_200_000);
  it('each has the air its maker told, to six hundredths of its pressure', () => {
    const had = kept();
    for (const id of IDS) {
      const b = ballOf(id), told = isAge(id) ? b.planet! : planetOf(id as AlienId); if (!b.land?.place) continue;
      expect(had[id], id).toHaveLength(4); if (b.air) expect(Math.abs(Math.log(b.air.pressurePa / told.pressure) - had[id]![3] / gasScaleM(b.air, b.gravity!)), id).toBeLessThan(0.06);
    }
  });
}

export function siteHeights(url: string): void {
  const files = import.meta.glob('./parts/heights/**/*.test.ts');
  for (const id of casesInPart(IDS, files, url)) {
    const quick = ['folk-seat', 'latch-door', 'l-hell-creek'].includes(id);
    it.runIf(process.env.ALIEN_SITES_ALL || quick)(`${id} lies on even land of that height, or in the sea if it has one`, () => {
      const b = ballOf(id); if (!b.land?.place || !isAge(id) && alienGlobe(id as AlienId)) return;
      const s = kept()[id]!, sea = seaOf(id), { mid, lo, hi } = round(bare(b.land, b.radiusM), direction(s[0], s[1], s[2]), b.radiusM);
      if (sea !== null) { expect(s[3]).toBeCloseTo(-sea, 2); expect(mid).toBeLessThan(0); } else { expect(s[3]).toBeCloseTo(mid, 0); expect(hi - lo).toBeLessThan(MOST * 9.81 / b.gravity!); }
    });
  }
}
