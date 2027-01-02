import { broken } from '../../../../src/core/result';
import { substance } from '../../../../src/core/physics/matter/substances';
import type { PlaceFacts } from '../../../../src/core/physics/matter/types';
import type { Sheet } from '../../../../src/engine/render/matter/panels.dev';
import { material } from '../../../../src/engine/simulate/matter/endless';

// source: test conditions for the four groups in the 24 December endless sheet, twelve seeds per group
const samples = [
  { label: 'granite', grains: ['quartz', 'orthoclase', 'biotite', 'illite'], kelvin: 285, rainMm: 2, wet: .3 },
  { label: 'dry', grains: ['haematite', 'illite', 'quartz', 'goethite'], kelvin: 310, rainMm: 0, wet: 0 },
  { label: 'wet', grains: ['basalt', 'biotite', 'albite', 'humus'], kelvin: 290, rainMm: 3, wet: 1 },
  { label: 'frost', grains: ['calcite', 'albite', 'quartz', 'salt'], kelvin: 250, rainMm: 0, wet: 0, snowCover: .4 },
];

export function specimenSheet(): Sheet {
  const panels = samples.flatMap(({ label, grains, ...climate }) => Array.from({ length: 12 }, (_, i) => {
    const seed = i + 1;
    const facts: PlaceFacts = { ...climate, gravity: 9.8, imagined: false, ground: grains.map(substance) };
    if (climate.snowCover) facts.iceThicknessM = seed / 10;
    const row = material(seed, facts);
    if (!row.ok) broken(JSON.stringify(row.error));
    return { label: label + ', ' + seed, row: row.value, age: .5, wet: facts.wet, widthM: 1, wall: false };
  }));
  return { title: 'Test inputs only, four mineral mixes and seeds 1 to 12, 1 m across', across: 8, px: 256, panels };
}
