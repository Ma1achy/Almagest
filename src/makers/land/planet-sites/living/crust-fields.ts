import { positivePower } from '../../../../core/math/det';
import { broken } from '../../../../core/result';
import { CRUST, PLATE_ROW, crustMapSteps, type CrustMaps, type CrustCauses } from '../../terrain/geology';
import { sat } from '../../terrain/noise';

export function* crustFields(maps: CrustMaps, water: number, causes?: CrustCauses) {
  const { nodes, plates, vents, edges } = maps;
  const count = nodes.length / CRUST.all;
  const field = () => new Float32Array(count);
  const h = field(), thickKm = field(), floorAge = field(), built = field();
  const heat = field(), quakes = field(), range = field(), upliftIndex = field(), speed = field(), edgeKm = field();
  const edge = new Uint8Array(count), plate = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (i && i % 4096 === 0) yield;
    const at = i * CRUST.all;
    h[i] = nodes[at + CRUST.h]!;
    thickKm[i] = nodes[at + CRUST.thickKm]!;
    floorAge[i] = nodes[at + CRUST.floorAge]!;
    built[i] = nodes[at + CRUST.built]!;
    plate[i] = nodes[at + CRUST.plate]!;
    edge[i] = nodes[at + CRUST.edge]!;
    speed[i] = nodes[at + CRUST.speed]!;
    edgeKm[i] = nodes[at + CRUST.edgeKm]!;
    heat[i] = nodes[at + CRUST.heat]!;
    quakes[i] = nodes[at + CRUST.quakes]!;
    upliftIndex[i] = nodes[at + CRUST.uplift]!;
    range[i] = positivePower(sat((upliftIndex[i]! - 6) / 75), .8);
  }
  const list = historyOf(maps, water);
  const ages = { n: maps.coarse, list, ...!list.length && plates.length > PLATE_ROW && causes && { causes } };
  return { n: maps.fine, h, thickKm, floorAge, built, heat, quakes, range, upliftIndex, edge, speed, edgeKm, plate, plates, vents, edges, ages };
}

function historyOf(maps: CrustMaps, water: number) {
  const side = maps.coarse + 1, cells = 6 * side * side;
  // source: geology/rust/src/crust.rs writes the age, a rotation per plate and a plate and height per cell.
  const start = 1 + 9 * (maps.plates.length / PLATE_ROW), width = start + 2 * cells;
  return Array.from({ length: maps.ages.length / width }, (_, k) => {
    const at = k * width, plate = new Uint8Array(cells), h = new Float32Array(cells);
    for (let i = 0; i < cells; i++) {
      const offset = at + start + 2 * i;
      plate[i] = maps.ages[offset]!;
      h[i] = maps.ages[offset + 1]!;
    }
    return { ago: maps.ages[at]!, turn: maps.ages.slice(at + 1, at + start), plate, h, water };
  });
}

export type Age = {
  ago: number;
  turn: Float32Array;
  plate: Uint8Array;
  h: Float32Array;
} & ({ water: number } | { sea: number });

type DatedCrust = { n: number; ages: { n: number; list: Age[]; causes?: CrustCauses } };
const histories = new WeakMap<DatedCrust['ages'], Age[]>();

// source: landforms/plates.rs records the first frame after the first of 110 four-million-year steps
export const oldestMyr = ({ ages }: DatedCrust) => ages.causes ? 436 : ages.list[0]?.ago ?? 0;

export interface HistoryAsk { readonly causes: CrustCauses; readonly coarse: number; readonly fine: number }
export const historyOwed = ({ n, ages }: DatedCrust): HistoryAsk | undefined =>
  ages.causes && !histories.has(ages) ? { causes: ages.causes, coarse: ages.n, fine: n } : undefined;
export function* historySteps({ causes, coarse, fine }: HistoryAsk): Generator<void, Age[]> {
  return historyOf(yield* crustMapSteps(causes, coarse, fine, 10), causes.sea);
}
export function holdHistory({ ages }: DatedCrust, frames: Age[]): void { histories.set(ages, frames); }

export function plateHistory({ ages }: DatedCrust): Age[] {
  return ages.causes ? histories.get(ages) ?? broken('Ask for the past of the plates before a map of it is read') : ages.list;
}

const lifted = new WeakMap<Age, number>();

export function ageSea(age: Age): number {
  if ('sea' in age) return age.sea;
  const had = lifted.get(age);
  if (had !== undefined) return had;
  const { h, water } = age;
  const sea = h.slice().sort()[Math.min(h.length - 1, Math.floor(water * h.length))]!;
  lifted.set(age, sea);
  return sea;
}
