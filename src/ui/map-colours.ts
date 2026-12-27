import { byName } from '../core/chain';
import { PAINT_UM } from '../kinds/planet/land/paint';
import { pack } from '../kinds/planet/maps/flat';
import { perMicron, radiance } from '../core/planck';
import { sentAt, type Sphere } from '../engine/body/scene';
import { colour } from '../engine/body/reflect';
import { encode, oklab, shown, type RGB } from '../engine/camera/observe/dark-matter-look';
import { roundsOf } from '../makers/craft/round';
import { shipId, type SystemMap } from '../session/system-map';
import type { Body, StarSystem } from '../universe/systems/record';
import type { PageEngine as Engine } from './page-engine';
import { GREEN } from './screen';

export function spectrum(read: (um: number) => number): RGB {
  return PAINT_UM.map(read) as RGB;
}

export function portraitLight(b: Body): RGB {
  if (b.kind !== 'star') return spectrum(um => sentAt(colour(b), um));
  return starLight(b.temperature);
}

function starLight(temperatureK: number): RGB {
  if (!temperatureK) return [1, 1, 1];
  const light = spectrum(um => radiance(temperatureK, um) / perMicron(um));
  return light.map(x => x / Math.max(...light)) as RGB;
}

export function sceneLight(b: Pick<Sphere, 'reflects' | 'temperatureK' | 'albedo'>): RGB {
  if (b.albedo === undefined) return starLight(b.temperatureK);
  return spectrum(um => b.reflects ? sentAt(b.reflects, um) : b.albedo!);
}

export function labOf(pixel: number) {
  return oklab([0, 8, 16].map(n => ((pixel >> n) & 255) / 255) as RGB);
}

export function separation(a: RGB, b: RGB) {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

export function trail(colour: number) {
  return Array.from({ length: 8 }, (_, i) => ((colour & 0xffffff) | Math.round(255 * (.24 + .76 * i / 7)) << 24) >>> 0);
}

const green = labOf(GREEN);
function candidate(pixel: number) {
  const lab = labOf(pixel);
  return { pixel, lab, hue: Math.atan2(lab[2], lab[1]), chroma: Math.hypot(lab[1], lab[2]) };
}

const grids: ReturnType<typeof candidate>[][] = [];
/** `fine`: with strengths between, for a system with more bodies than the usual ones keep apart. */
function swatches(fine: boolean) {
  return grids[+fine] ??= [...Array(120).keys()].flatMap(i => [.62, .70, .78, .86, .94].flatMap(light =>
    (fine ? [.08, .12, .16, .21, .26] : [.08, .16, .26]).map(chroma => candidate(pack(shown(light, chroma, 3 * i))))))
    .filter(c => separation(c.lab, green) > .14 && c.chroma > .045);
}
// source: tests/unit/interface/map-colours.test.ts, 206 systems: with the usual strengths those of up to 36 bodies keep 0.075 apart in Oklab, the one of 39 only 0.074.
const MOST_USUAL = 36;

type Palette = Map<string, number>;
interface Source { id: string; about: string | null; distanceM: number; light?: RGB }

function assign(seed: number, sources: Source[], fine = false) {
  const palette: Palette = new Map(), last = new Map<string | null, RGB>(), samples = swatches(fine);
  const gaps = new Float64Array(samples.length).fill(1);
  for (const { id, about, light } of sources) {
    const own = light && candidate(pack(light.map(encode) as RGB));
    const coloured = own && own.chroma > .005;
    const hue = coloured ? own.hue : byName(seed, 'body', id) * 2 * Math.PI / 2 ** 32;
    const neighbour = last.get(about);
    let best = -Infinity, pick = samples[0]!;
    let viable = 0;
    for (let i = 0; i < samples.length; i++) {
      if (!neighbour || separation(samples[i]!.lab, neighbour) >= .2) viable = Math.max(viable, gaps[i]!);
    }
    const minimum = Math.min(.105, viable);
    for (let i = 0; i < samples.length; i++) {
      const c = samples[i]!, gap = gaps[i]!;
      if (gap < minimum) continue;
      const near = neighbour ? separation(c.lab, neighbour) : 1;
      if (near < .2 && viable) continue;
      const quality = Math.min(gap, .125) + Math.min(near, .28) * .5;
      const shift = Math.acos(Math.cos(c.hue - hue));
      const penalty = coloured ? Math.round(shift * 60 / Math.PI) : .055 * (1 - Math.cos(shift));
      const score = quality - penalty + .06 * c.chroma - .04 * Math.abs(c.lab[0] - .81);
      if (score > best) { pick = c; best = score; }
    }
    palette.set(id, pick.pixel);
    last.set(about, pick.lab);
    for (let i = 0; i < samples.length; i++) gaps[i] = Math.min(gaps[i]!, separation(samples[i]!.lab, pick.lab));
  }
  return palette;
}

const order = (a: Source, b: Source) => a.distanceM - b.distanceM || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const palettes = new WeakMap<object, Palette>();
export function systemColours(s: StarSystem, map: SystemMap) {
  const saved = palettes.get(s);
  if (saved && map.ships.every(q => saved.has(q.id))) return saved;
  const sources = s.bodies.map(b => ({ id: b.id, about: b.about, distanceM: b.orbit?.a ?? 0, light: portraitLight(b) }));
  const pairs = s.pairs.filter(p => p.about).map(p => ({ id: p.id, about: p.about, distanceM: p.orbit.a }));
  const ships = s.bodies.flatMap(b => roundsOf(s, b).map((q, i) => ({ id: shipId(b.id, i), about: b.id, distanceM: q.heightM })));
  const extra = map.ships.filter(q => !ships.some(k => k.id === q.id)).map(q => ({ id: q.id, about: q.about, distanceM: q.heightM }));
  const palette = assign(s.spec.seed, [...sources.sort(order), ...pairs.sort(order), ...ships.sort(order), ...extra.sort(order)], sources.length + pairs.length > MOST_USUAL);
  palettes.set(s, palette);
  return palette;
}

export function mapColours(e: Engine): ReadonlyMap<string, number> {
  if (e.record) return systemColours(e.record, e.systemMap()!);
  const scene = e.shownSystem;
  if (!scene) return new Map();
  let saved = palettes.get(scene);
  if (!saved) {
    saved = assign(e.session.params.seed, scene.spheres.map(b => ({ id: b.id, about: null, distanceM: 0,
      light: sceneLight(b) })).sort(order));
    palettes.set(scene, saved);
  }
  return saved;
}
