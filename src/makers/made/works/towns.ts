/** cloud/settlements: regions grown over a thousand years on solved land, seen in one year of theirs. The old maker lays its own ground, 14 km of it, with fields, roads, quays, trees and hedges as things; the world's land lies just under it. */
import type { V3 } from '../../craft/laid/scene';
import { heldFile } from '../../../core/wasm';
import { unpackGrid } from '../towns/grid';
import { revived } from '../towns/grown';
import { untold } from '../towns/told';
import type { Scene } from '../old/living-ground/kit.ts';
import { SETTINGS } from '../old/settlements/land.ts';
import { Stage } from '../old/settlements/stage.ts';
import type { Towns } from '../old/settlements/towns.ts';
import { VIEWS } from '../old/settlements/views.ts';
import { quiet, type Family } from './family';
import kept from './towns.json';

/** How far such a place goes, m: past the old maker's own ground. */
export const TOWN_REACH = 19000;
interface View { land: string; year: number; people?: string; shot(t: Towns, s: Stage): { eye: V3; to: [number, number]; fov: number } }
interface Kept { eye: V3; to: [number, number]; fov: number; view: Record<string, number | number[]> }
const views = VIEWS as unknown as Readonly<Record<string, View>>, seen = kept as unknown as Readonly<Record<string, Kept>>;
/** All but the one from space, whose eye stands 400 km up. */
const NAMES = Object.keys(views).filter(v => v !== 'orbit');
let region: { key: string; towns: Towns } | undefined;
const GROWN = { bay: heldFile('towns of the bay', () => new URL('../towns/bay.grown.bin', import.meta.url)), dry: heldFile('towns of the dry valley', () => new URL('../towns/dryvale.grown.bin', import.meta.url)), wet: heldFile('towns of the wet hills', () => new URL('../towns/wethills.grown.bin', import.meta.url)) } as const;
/** A region as it had grown by its last year: everything in it carries its own year. One is kept, for it takes hundreds of megabytes. */
export function grown(view: string): Towns {
  const { land, people = SETTINGS[land]!.people } = views[view]!, key = `${land}|${people}`;
  if (region?.key !== key) { region = undefined; region = { key, towns: quiet(() => revived(land, people, untold(new Uint8Array(GROWN[land as keyof typeof GROWN].bytes())))) }; }
  return region.towns;
}

/** Heights a little under the maker's ground round each eye, dm, on three squares (tests/unit/made/towns.test.ts writes them). */
export const NETS = { half: [300, 2000, TOWN_REACH], cells: 97 } as const;
const nets = heldFile('land under the towns', () => new URL('../towns/nets.bin', import.meta.url));
/** One of the packed squares: the file begins with the length of each. */
function net(n: number): Int32Array { const b = nets.bytes(), long = new Uint32Array(b, 0, NAMES.length * NETS.half.length); return unpackGrid(new Uint8Array(b, long.byteLength + long.subarray(0, n).reduce((a, x) => a + x, 0), long[n]!), NETS.cells, NETS.cells); }
function under(view: string): (x: number, y: number) => number {
  const { eye } = seen[view]!, first = NETS.half.length * NAMES.indexOf(view), have: Int32Array[] = [];
  return (x, y) => {
    const u = x - eye[0], v = y - eye[1], far = Math.max(Math.abs(u), Math.abs(v)), k = far < 0.95 * NETS.half[0] ? 0 : far < 0.95 * NETS.half[1] ? 1 : 2, n = NETS.cells - 1, at = (w: number) => Math.min(Math.max((w / NETS.half[k]! + 1) / 2 * n, 0), n - 1e-3), a = at(u), b = at(v), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j, o = j * NETS.cells + i, all = have[k] ??= net(first + k);
    return ((all[o]! * (1 - p) + all[o + 1]! * p) * (1 - q) + (all[o + NETS.cells]! * (1 - p) + all[o + NETS.cells + 1]! * p) * q) / 10;
  };
}
export const towns: Family = {
  views: NAMES,
  flows: ['river', 'canal', 'paddy'],
  // Only the bay has a sea in sight.
  sea: view => views[view]!.land === 'bay' ? 0 : undefined,
  record(view) {
    const { eye, to, fov, view: sky } = seen[view]!, c = SETTINGS[views[view]!.land]!.climate, dry = views[view]!.land === 'dry';
    return {
      ground: { cause: { T: (c.warm + c.cold) / 2, swing: c.warm - c.cold, wet: Math.min(1, 0.25 + 0.4 * c.rain / 1.1), soil: 0.8, age: 90, to: c.wind[1]! - 180 }, seed: SETTINGS[views[view]!.land]!.seed, swell: 0, hummock: 0, rough: 0, shape: under(view), ...views[view]!.land === 'bay' && { water: 0 } } as never,
      soil: dry ? [0.30, 0.215, 0.135] : [0.09, 0.105, 0.045], rock: null, herbs: [], eye: [eye[0], eye[1]], high: 1.6, at: [...eye] as [number, number, number], to: [...to] as [number, number], fov, view: { ...sky },
    };
  },
  things(view) {
    const t = grown(view), s = new Stage(t, views[view]!.year);
    const { eye, to, fov } = seen[view]!;
    // From where the old picture was taken.
    quiet(() => s.build({ ...views[view]!.shot(t, s), eye: [...eye], to: [...to], fov } as never));
    return (s as unknown as { sc: Scene }).sc;
  },
};
