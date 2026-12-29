/**
 * Life of the alien seas on generated worlds: which of the old makers' waters a world's own sea can be, and their life grown for that world (core, alien/seas.rs `elsewhere`): under its star, its pull, its air and
 * warmth, from the seed of its imagined life. A world is asked for its needs; if none fits, nothing alien swims there. The world that is all sea, 4546B, stays outside: it opens by its name.
 */
import type { LaidScene } from '../craft/laid/scene';
import { type Laid, shapesOf } from '../craft/laid/kind';
import { type Planet, wet } from '../photometric/body/living/record';
import { kinOf } from '../alien/kin';
import type { Lamp } from '../engine/surface/lamps';
import type { SeaPlace } from './places';
import { type Heap, type Net, heapsFrom, heapsOf, netOver } from './heaps';
import { onFloor, rockScene } from './rock';
import { seaLamps, seaScene } from './seas';

/** Life that stands on the floor, where that lies between so many metres down; or hangs on the skin of the sea over a floor at least so deep. */
export interface Zone { place: SeaPlace; from: number; to: number; on: 'floor' | 'skin'; /** Its rocks go with it. */ rock?: true }
export interface WildSea { /** As the core reads it, behind the name of a place. */ world: string; zones: readonly Zone[] }
/** Warmth of the sea's skin, K: colder it has ice, warmer the makers grow nothing in it but what their hot springs feed. */
const COLD = 273.5, HOT = 330, RED = 3800, BREATHES = 0.01;

const seas = new WeakMap<Planet, WildSea | null>();
export function wildSea(p: Planet | undefined): WildSea | null {
  if (!p || p.imagined === undefined) return null;
  let s = seas.get(p); if (s === undefined) seas.set(p, s = seaFor(p, p.imagined)); return s;
}
function seaFor(p: Planet, seed: number): WildSea | null {
  if (!wet(p) || p.warmth < COLD || p.warmth > HOT) return null;
  const star = p.past?.star ?? 5772, flux = 1361 * (p.past?.light ?? 1), air = (p.gases.o2 ?? 0) > BREATHES;
  // Under 5 W m-2 nothing lives on light (alien/world.rs `habitable`).
  if (flux < 5) return null;
  const world = Object.entries({ seed, star, flux, gravity: p.gravity, pressure: p.pressure, warmth: p.warmth, day: p.day, locked: Number(!!p.still), oxygen: Number(air), lean: kinOf(seed, star).pigment.lean }).map(([k, v]) => `${k}=${Number(v.toPrecision(k === 'seed' ? 12 : 5))}`).join(',');
  // Without free oxygen purple bacteria take the light, and nothing large swims (murex, `purple`).
  const zones: Zone[] = !air ? [{ place: 'purple', from: 2.5, to: 16, on: 'floor', rock: true }] : [
    { place: star < RED ? 'gaze' : 'shallows', from: 2.5, to: 12, on: 'floor', rock: true }, { place: 'stalks', from: 12, to: 45, on: 'floor', rock: true },
    { place: 'rafts', from: 60, to: 450, on: 'skin' }, { place: 'dark', from: 450, to: Infinity, on: 'floor' },
  ];
  return { world, zones };
}
/** The water over a floor so deep, m. */
export const zoneAt = (s: WildSea, deep: number): Zone | undefined => s.zones.find(z => deep >= z.from && deep < z.to);
/** Its name for the core. */
export const nameOf = (s: WildSea, z: Zone): SeaPlace => `${z.place}@${s.world}` as SeaPlace;

/** Shapes with their copies on the maker's axes; `high`: for each copy its maker's loose floor under its middle, m; `rock`: the window whose rock it is, about that window's middle. */
export interface Stood { laid: Laid; high: Float32Array; rock?: number }
export interface Grown { stood: readonly Stood[]; lamps: readonly { lamp: Lamp; high: number }[]; heaps: readonly Heap[]; net: Net }
export type Ask = { sea: SeaPlace } | { heaps: SeaPlace };
const grown = new Map<string, Grown>();
/** Where the middle of a copy lies. */
export const middleOf = ({ shape: { mid } }: Laid, m: readonly number[]): [number, number, number] => [0, 1, 2].map(r => m[4 * r]! * mid[0] + m[4 * r + 1]! * mid[1] + m[4 * r + 2]! * mid[2] + m[4 * r + 3]!) as [number, number, number];
/** The windows go over all that lives there. */
const netOf = (all: readonly Laid[]): Net => { const x: [number, number] = [Infinity, -Infinity], y: [number, number] = [Infinity, -Infinity]; for (const l of all) for (const c of l.copies) { const p = middleOf(l, c.m); x[0] = Math.min(x[0], p[0]); x[1] = Math.max(x[1], p[0]); y[0] = Math.min(y[0], p[1]); y[1] = Math.max(y[1], p[1]); } return netOver({ x, y }); };
let cut: { name: SeaPlace; scene: ReturnType<typeof heapsOf> } | undefined;
/** The rock of a sea, window by window. */
function heapScene(name: SeaPlace): ReturnType<typeof heapsOf> {
  if (cut?.name === name) return cut.scene;
  const net = netOf(shapesOf({ sea: name }, seaScene(name), true)), rock = rockScene(name), scene = onFloor(name, c => heapsOf(rock, net, (x, y) => c.sea_high(x, y))); cut = { name, scene }; return scene;
}
/** All life and rock of one water of a world. Growing it takes a minute: a worker's, once; every shore of the world then shares it. */
export function grownIn(s: WildSea, z: Zone): Grown {
  const name = nameOf(s, z), had = grown.get(name); if (had) return had;
  const scene = seaScene(name), all = shapesOf({ sea: name }, scene, true), net = netOf(all), rock = z.rock ? heapScene(name) : undefined, small = seaLamps(scene.life), hung = z.on === 'skin';
  // What hangs on the skin of the sea is told from the skin.
  const o = onFloor(name, (c): Grown => {
    const high = (x: number, y: number) => hung ? 0 : c.sea_high(x, y);
    const stood: Stood[] = [...all.map(laid => ({ laid, high: Float32Array.from(laid.copies, q => { const p = middleOf(laid, q.m); return high(p[0], p[1]); }) })), ...rock ? shapesOf({ heaps: name }, rock, true).map((laid, i) => ({ laid, high: new Float32Array(1), rock: rock.of[i]! })) : []], lamps = small.map(lamp => ({ lamp, high: high(lamp.p[0], lamp.p[1]) }));
    return { stood, lamps, net, heaps: heapsFrom(net, stood, middleOf, lamps.map(l => ({ p: l.lamp.p, high: l.high })), [scene.life.eye[0], scene.life.eye[1]], !!rock) };
  });
  if (grown.size > 3) grown.delete(grown.keys().next().value!); grown.set(name, o); return o;
}
export const sceneOf = (a: Ask): LaidScene => 'sea' in a ? seaScene(a.sea) : heapScene(a.heaps);

/** Rows of a copy turned about the maker's middle by `angle`, made `size` times as large, with its middle at `to`. */
export function movedBy(l: Laid, m: readonly number[], angle: number, size: number, to: readonly number[]): number[] {
  const c = size * Math.cos(angle), s = size * Math.sin(angle), [x, y, z] = l.shape.mid, o: number[] = new Array(12);
  for (let k = 0; k < 3; k++) { const a = m[k]!, b = m[4 + k]!; o[k] = c * a - s * b; o[4 + k] = s * a + c * b; o[8 + k] = size * m[8 + k]!; }
  for (let r = 0; r < 12; r += 4) o[r + 3] = to[r / 4]! - o[r]! * x - o[r + 1]! * y - o[r + 2]! * z; return o;
}
