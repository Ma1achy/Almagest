import { positivePower } from '../../../../core/math/det';
import { CRUST, PLATE_ROW, type CrustMaps } from '../../terrain/geology';
import { sat } from '../../terrain/noise';

export function crustFields(maps: CrustMaps, water: number) {
  const { nodes, plates, vents, edges } = maps;
  const count = nodes.length / CRUST.all;
  const field = () => new Float32Array(count);
  const h = field(), thickKm = field(), floorAge = field(), built = field();
  const heat = field(), quakes = field(), range = field(), upliftIndex = field(), speed = field(), edgeKm = field();
  const edge = new Uint8Array(count), plate = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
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
  const ages = { n: maps.coarse, list: historyOf(maps, water) };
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
    const sea = h.slice().sort()[Math.min(cells - 1, Math.floor(water * cells))]!;
    return { ago: maps.ages[at]!, turn: maps.ages.slice(at + 1, at + start), plate, h, sea };
  });
}
