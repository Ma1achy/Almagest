// source: cloud/settlements
import { heldFile } from '../../../../core/loading/wasm';
import { unpackGrid } from '../towns/grid';
import { revived } from '../towns/grown';
import { untold } from '../towns/told';
import { SETTINGS } from '../settlements/land/index.ts';
import { Stage } from '../settlements/stage.ts';
import type { Towns } from '../settlements/towns.ts';
import { VIEWS } from '../settlements/views.ts';
import { quiet, type Family } from './family';
import kept from './towns.json';

export const TOWN_REACH = 19000;
interface Kept { eye: readonly number[]; to: readonly number[]; fov: number; view: Record<string, number | number[]> }
const seen: Readonly<Record<string, Kept>> = kept;
const NAMES = Object.keys(VIEWS).filter(v => v !== 'orbit');
let region: { key: string; towns: Towns } | undefined;
const GROWN = {
  bay: heldFile('towns of the bay', () => new URL('../towns/bay.grown.bin', import.meta.url)),
  dry: heldFile('towns of the dry valley', () => new URL('../towns/dryvale.grown.bin', import.meta.url)),
  wet: heldFile('towns of the wet hills', () => new URL('../towns/wethills.grown.bin', import.meta.url)),
} as const;
export function grown(view: string): Towns {
  const { land, people = SETTINGS[land]!.people } = VIEWS[view]!, key = `${land}|${people}`;
  if (region?.key !== key) {
    region = undefined;
    const raw = GROWN[land as keyof typeof GROWN].loaded();
    region = { key, towns: quiet(() => revived(land, people, untold(new Uint8Array(raw)))) };
  }
  return region.towns;
}

export const NETS = { half: [300, 2000, TOWN_REACH], cells: 97 } as const;
const nets = heldFile('land under the towns', () => new URL('../towns/nets.bin', import.meta.url));
function net(n: number): Int32Array {
  const b = nets.loaded(), long = new Uint32Array(b, 0, NAMES.length * NETS.half.length);
  const offset = long.byteLength + long.subarray(0, n).reduce((a, x) => a + x, 0);
  return unpackGrid(new Uint8Array(b, offset, long[n]!), NETS.cells, NETS.cells);
}
function under(view: string): (x: number, y: number) => number {
  const { eye } = seen[view]!, first = NETS.half.length * NAMES.indexOf(view), have: Int32Array[] = [];
  return (x, y) => {
    const u = x - eye[0]!, v = y - eye[1]!, far = Math.max(Math.abs(u), Math.abs(v));
    const k = far < 0.95 * NETS.half[0] ? 0 : far < 0.95 * NETS.half[1] ? 1 : 2, n = NETS.cells - 1;
    const at = (w: number) => Math.min(Math.max((w / NETS.half[k]! + 1) / 2 * n, 0), n - 1e-3);
    const a = at(u), b = at(v), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j;
    const o = j * NETS.cells + i, all = have[k] ??= net(first + k);
    const r0 = all[o]! * (1 - p) + all[o + 1]! * p;
    const r1 = all[o + NETS.cells]! * (1 - p) + all[o + NETS.cells + 1]! * p;
    return (r0 * (1 - q) + r1 * q) / 10;
  };
}
export const towns: Family = {
  views: NAMES,
  flows: ['river', 'canal', 'paddy'],
  sea: view => VIEWS[view]!.land === 'bay' ? 0 : undefined,
  record(view) {
    const { eye, to, fov, view: sky } = seen[view]!, land = VIEWS[view]!.land;
    const c = SETTINGS[land]!.climate, dry = land === 'dry';
    return {
      ground: {
        cause: {
          T: (c.warm + c.cold) / 2, swing: c.warm - c.cold,
          wet: Math.min(1, 0.25 + 0.4 * c.rain / 1.1), soil: 0.8, age: 90, to: c.wind[1]! - 180,
        },
        seed: SETTINGS[land]!.seed, swell: 0, hummock: 0, rough: 0,
        shape: under(view), ...land === 'bay' && { water: 0 },
      } as never,
      soil: dry ? [0.30, 0.215, 0.135] : [0.09, 0.105, 0.045], rock: null, herbs: [],
      eye: [eye[0]!, eye[1]!], high: 1.6,
      at: [eye[0]!, eye[1]!, eye[2]!], to: [to[0]!, to[1]!], fov, view: { ...sky },
    };
  },
  things(view) {
    const t = grown(view), s = new Stage(t, VIEWS[view]!.year);
    const { eye, to, fov } = seen[view]!;
    quiet(() => s.build({
      ...VIEWS[view]!.shot(t, s),
      eye: [eye[0]!, eye[1]!, eye[2]!], to: [to[0]!, to[1]!], fov,
    }));
    return s.sc;
  },
};
