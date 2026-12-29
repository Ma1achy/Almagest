import { byName } from '../../../core/random/chain';
import { SOUND_RECORDS } from '../../../makers/shared/sound/records/catalogue';
import type { WaterReading } from '../../../makers/land/waters/face';
import { breakingOf, waterNumbers } from '../water-sources';
import { directionAway, farM, heard, placedM, quiet, saidOf, type Around, type Layer, type Sounding } from './here';

const SPOKES = 16, NEAR_M = 60;
const STEPS_M = [3, 6, 12, 25, 50, 100, 200, 400, 800];
// source: PRIOR: one record of surf or stream stands for this much of a shore or a bank.
const PATCH_M = 20;

interface Edge { readonly bearing: number; readonly atM: ReturnType<typeof placedM>; readonly water: WaterReading; readonly awayM: number }

export function waterLayer(here: Around): Layer {
  const { waters } = here;
  if (!waters.ok) return quiet('water', saidOf(waters.error));
  const edges: Edge[] = [], silent = new Set<string>();
  for (let spoke = 0; spoke < SPOKES; spoke++) {
    const bearing = spoke * 2 * Math.PI / SPOKES;
    for (const step of STEPS_M) {
      const direction = directionAway(here, bearing, step);
      const read = waters.value.at({ direction, cellM: Math.max(2, step / 4) });
      if (!read.ok) { silent.add(saidOf(read.error)); break; }
      if (!read.value.surfacePresent) continue;
      const atM = placedM(here, direction, read.value.surfaceLevelM);
      edges.push({ bearing, atM, water: read.value, awayM: farM(here, atM) });
      break;
    }
  }
  if (!edges.length) return quiet('water', silent.size ? [...silent].join('; ') : `no water within ${STEPS_M.at(-1)} m`);
  const sounding: Sounding[] = [];
  const far = new Map<string, Edge[]>();
  for (const edge of edges) {
    const breaking = breakingOf(edge.water);
    if (!breaking) { silent.add(`${edge.water.bodyKind} near by lies still`); continue; }
    if (edge.water.liquid !== 'water' && edge.water.liquid !== 'brine') { silent.add(`no sound law for ${edge.water.liquid} yet`); continue; }
    if (edge.awayM <= NEAR_M) push(here, sounding, silent, `near ${Math.round(edge.bearing * 100)}`, edge, breaking.law, 1, `${edge.water.bodyKind} at ${Math.round(edge.awayM)} m, its own`);
    else {
      const key = `${breaking.law} ${Math.floor(edge.bearing / (Math.PI / 2))}`;
      (far.get(key) ?? far.set(key, []).get(key)!).push(edge);
    }
  }
  for (const [key, group] of far) {
    const law = key.split(' ')[0] as 'stream' | 'surf', middle = group[Math.floor(group.length / 2)]!;
    const patches = Math.max(1, Math.round(group.length * 2 * Math.PI * middle.awayM / SPOKES / PATCH_M));
    push(here, sounding, silent, `far ${key}`, middle, law, patches, `${patches} patches of ${middle.water.bodyKind} about ${Math.round(middle.awayM)} m off, as a sum`);
  }
  return heard(sounding, [...silent].map(why => ({ layer: 'water', why })));
}

function push(here: Around, sounding: Sounding[], silent: Set<string>, name: string, edge: Edge, law: 'stream' | 'surf', count: number, why: string): void {
  const least = SOUND_RECORDS.get(law)!.causes.waveM?.min;
  if (law === 'surf' && least !== undefined && edge.water.wave.significantHeightM < least) { silent.add(`the waves about are under ${least * 100} cm and do not break aloud`); return; }
  const made = waterNumbers(edge.water, law);
  if (!made.ok) { silent.add(saidOf(made.error)); return; }
  sounding.push({
    address: `${here.address}/water/${name}`, kind: 'weather', atM: edge.atM, reachM: Math.max(400, edge.awayM * 3),
    make: { law, seed: byName(here.seed, 'part', `${law} ${name} ${here.address}`), numbers: made.value.numbers, count },
    why: `${why}: ${law === 'surf' ? `${edge.water.wave.significantHeightM.toFixed(1)} m waves every ${edge.water.wave.peakPeriodS.toFixed(1)} s break` : `flows at ${edge.water.flowSpeedMS.toFixed(1)} m/s over stones`}`,
  });
}
