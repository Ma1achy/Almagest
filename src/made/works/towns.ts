/** cloud/settlements: regions grown over a thousand years on solved land, seen in one year of theirs. The old maker lays its own ground, 14 km of it, with fields, roads, quays, trees and hedges as things; the world's land lies just under it. */
import type { V3 } from '../../craft/laid/scene';
import { heldFile } from '../../engine/wasm';
import type { Scene } from '../old/living-ground/kit.ts';
import { World } from '../old/settlements/history.ts';
import { SETTINGS } from '../old/settlements/land.ts';
import { Stage } from '../old/settlements/stage.ts';
import { Towns } from '../old/settlements/towns.ts';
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
/** The years to which the old program let its regions grow. */
const LAST: Readonly<Record<string, number>> = { bay: 2020, dry: 1700, wet: 1700 };
let region: { key: string; towns: Towns } | undefined;
/** A region grown to its last year: everything in it carries its own year. One is kept, for it takes hundreds of megabytes. */
export function grown(view: string): Towns {
  const { land, people = SETTINGS[land]!.people } = views[view]!, key = `${land}|${people}`;
  if (region?.key !== key) { region = undefined; region = { key, towns: quiet(() => { const t = new Towns(new World(land, people)); t.to(LAST[land]!); return t; }) }; }
  return region.towns;
}

/** Heights a little under the maker's ground round each eye, dm, on three squares (tests/unit/made/towns.test.ts writes them). */
export const NETS = { half: [300, 2000, TOWN_REACH], cells: 97 } as const;
const nets = heldFile('land under the towns', () => new URL('../towns/nets.bin', import.meta.url)), EACH = NETS.cells ** 2;
function under(view: string): (x: number, y: number) => number {
  const { eye } = seen[view]!, from = 2 * EACH * NETS.half.length * NAMES.indexOf(view); let all: Int16Array | undefined;
  return (x, y) => {
    all ??= new Int16Array(nets.bytes(), from, EACH * NETS.half.length);
    const u = x - eye[0], v = y - eye[1], far = Math.max(Math.abs(u), Math.abs(v)), k = far < 0.95 * NETS.half[0] ? 0 : far < 0.95 * NETS.half[1] ? 1 : 2, n = NETS.cells - 1, at = (w: number) => Math.min(Math.max((w / NETS.half[k]! + 1) / 2 * n, 0), n - 1e-3), a = at(u), b = at(v), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j, o = EACH * k + j * NETS.cells + i;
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
    quiet(() => s.build(views[view]!.shot(t, s) as never));
    return (s as unknown as { sc: Scene }).sc;
  },
};
