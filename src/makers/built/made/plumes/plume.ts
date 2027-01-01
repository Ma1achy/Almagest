import { BoundedMap } from '../../../../core/memory/cache';
import type { Vector3 } from '../../../../core/physics/matter/types';
import burners from './burners.json';
import lines from './lines.json';

export interface Plume {
  readonly at: Vector3; readonly dir: Vector3; readonly x: Vector3; readonly y: Vector3;
  readonly mouthM: number; readonly allM: number; readonly exitK: number; readonly densityKgM3: number; readonly soot: number;
  readonly mach: number; readonly over: number; readonly pressurePa: number; readonly ranM: number; readonly longM: number;
  readonly openRad: number; readonly film: number; readonly on: number; readonly wideM: number; readonly seed: number; readonly fuel: number;
  readonly mouths: readonly (readonly number[])[];
  readonly klm: number; readonly litM: number;
}
// source: jet.rs `Jet::lamps`, the warmth of the light of a plume, which goes out to all sides
export const glowK = ({ exitK }: Plume) => Math.min(Math.max(exitK + 300, 1500), 2600);
type Kept<T> = { readonly [K in keyof T]: T[K] extends Vector3 ? readonly number[] : T[K] };
const three = ([x = 0, y = 0, z = 0]: readonly number[]): Vector3 => [x, y, z];
const placed = <T extends object>(one: T & Kept<Pick<Plume, 'at' | 'dir' | 'x' | 'y'>>) => ({ ...one, at: three(one.at), dir: three(one.dir), x: three(one.x), y: three(one.y) });
export interface Burner {
  readonly body: number;
  readonly own: Kept<Pick<Plume, 'at' | 'dir' | 'x' | 'y' | 'mouthM' | 'allM' | 'exitK' | 'densityKgM3' | 'soot' | 'film' | 'fuel' | 'mouths'>> & { readonly speedMS: number };
  // source: rust/src/fume.rs `burner`: pressure, its share of the mouth's, speed at the mouth in Mach, opening, length, reach across, light in klm and how far along it
  readonly pressed: readonly (readonly number[])[];
  // source: rust/src/fume.rs `burner`: seconds after the start, share of the thrust, pressure round it
  readonly burns: readonly (readonly number[])[];
}
export const BURNERS: Readonly<Record<string, readonly Burner[]>> = burners;

// source: jet.rs `Jet::gas`, gas in the pattern of a plume goes at 0.45 of its speed; the pattern begins anew where single precision would coarsen it
const DRIFT = 0.45, PATTERN = 3.6, CELLS = 256;
const ranOf = (speedMS: number, timeS: number, allM: number) => { const once = PATTERN * allM * CELLS, ran = DRIFT * speedMS * timeS; return ran - once * Math.floor(ran / once); };

function rowAt(rows: readonly (readonly number[])[], x: number, key: (row: readonly number[]) => number): readonly number[] {
  const after = rows.findIndex(row => key(row) >= x);
  if (after <= 0) return after ? rows.at(-1)! : rows[0]!;
  const a = rows[after - 1]!, b = rows[after]!, s = (x - key(a)) / (key(b) - key(a));
  return a.map((v, i) => v + (b[i]! - v) * s);
}
// source: jet.rs, the gas of a plume in less than 500 Pa has no shocks and no burning rim
const THIN_PA = 500;
export interface Burning { readonly body: number; readonly plume: Plume }
export function burningAt(craft: string, timeS: number): Burning[] {
  return (BURNERS[craft] ?? []).flatMap(({ body, own, pressed, burns }) => {
    if (timeS < burns[0]![0]! || timeS > burns.at(-1)![0]!) return [];
    const [, on = 0, pa = 0] = rowAt(burns, timeS, row => row[0]!);
    if (!(on > 0)) return [];
    const side = pressed.filter(row => row[0]! < THIN_PA === pa < THIN_PA);
    const [, over = 1, mach = 1, openRad = 0, longM = 1, wideM = 1, klm = 0, litM = 0] = rowAt(side, -Math.log(Math.max(pa, 1e-9)), row => -Math.log(row[0]!));
    const { speedMS, ...rest } = placed(own);
    return [{ body, plume: { ...rest, klm: klm * on, litM, over, mach, openRad, longM, wideM, on, pressurePa: pa, seed: 7, ranM: ranOf(speedMS, timeS, Math.max(own.allM, own.mouthM)) } }];
  });
}
const LINES: Readonly<Record<string, readonly Kept<Plume>[]>> = lines, known = new BoundedMap<string, readonly Plume[]>(16);
export function plumesOfLine(line: string): readonly Plume[] {
  const held = known.get(line) ?? (LINES[line] ?? []).map(one => placed(one));
  known.set(line, held);
  return held;
}
