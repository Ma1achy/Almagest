import { waterOn } from '../../../../core/physics/matter/weather/wet';
import { sayFault } from '../../../../universe/address/faces';
import { byName } from '../../../../core/random/chain';
import { unit } from '../../../../core/math/vec';
import type { WaterReading } from '../../../../makers/land/waters/face';
import { AS_IT_LIES } from '../../../simulate/matter/surface/solid';
import { breakingOf, waterNumbers } from '../../water-sources';
import { directionAway, farM, heard, placedM, quiet, type Around, type Layer, type Sounding } from '../here';

const SPOKES = 16, NEAR_M = 60;
const STEPS_M = [3, 6, 12, 25, 50, 100, 200, 400, 800];
// source: PRIOR: one independent patch of surf every 20 m along a bank.
const PATCH_M = 20;

interface Edge {
  readonly bearing: number;
  readonly atM: ReturnType<typeof placedM>;
  readonly water: WaterReading;
  readonly awayM: number;
  readonly widthM: number;
  readonly areaM2: number;
}
interface Breaking extends Edge {
  readonly law: 'stream' | 'surf';
  readonly powerW: number;
}

export function waterLayer(here: Around, submerged = false): Layer {
  const { waters } = here;
  if (!waters.ok) return quiet('water', sayFault(waters.error));
  const edges: Edge[] = [], silent = new Set<string>();
  const spokes = here.coarse ? 1 : SPOKES;
  for (let spoke = 0; spoke < spokes; spoke++) {
    const bearing = spoke * 2 * Math.PI / spokes;
    for (const step of STEPS_M) {
      const direction = directionAway(here, bearing, step), cellM = Math.max(2, step / 4);
      const read = waterOn(waters.value, { direction, cellM });
      if (!read.ok) { silent.add(sayFault(read.error)); break; }
      if (!read.value) continue;
      const atM = placedM(here, direction, read.value.surfaceLevelM), widthM = step * 2 * Math.PI / spokes;
      edges.push({ bearing, atM, water: read.value, awayM: farM(here, atM), widthM, areaM2: widthM * cellM });
      break;
    }
  }
  if (!edges.length) return quiet('water', silent.size ? [...silent].join('; ') : `no water within ${STEPS_M.at(-1)} m`);
  const sounding: Sounding[] = [];
  const far = new Map<string, Breaking[]>();
  for (const edge of edges) {
    const { water } = edge;
    if (water.liquid !== 'water' && water.liquid !== 'brine') { silent.add(`no sound law for ${water.liquid} yet`); continue; }
    const name = Math.round(edge.bearing * 100);
    if (water.sound.iceGrindShare > 0 && water.iceThicknessM > 0) {
      // source: PRIOR: one independent fracture per wave at full grinding, over the sampled sheet.
      const rateHz = water.sound.iceGrindShare / water.wave.peakPeriodS;
      sounding.push({
        address: `${here.address}/ice/${name}`, kind: 'weather', atM: edge.atM, reachM: Math.max(400, edge.awayM * 3),
        make: { law: 'ice-crack', seed: byName(here.seed, 'part', `ice ${name} ${here.address}`),
          numbers: { thicknessM: water.iceThicknessM, alongM: edge.widthM, rateHz } },
        why: `${water.iceThicknessM.toFixed(2)} m of ice grinding in waves every ${water.wave.peakPeriodS.toFixed(1)} s`,
      });
    }
    const breaking = breakingOf(water);
    if (!breaking) {
      if (!(water.sound.iceGrindShare > 0)) silent.add(`${water.bodyKind} near by lies still`);
      continue;
    }
    const powerW = breaking.powerWm2 * edge.areaM2;
    if (submerged) {
      const bubbleHz = water.sound.minnaertBubbleHz;
      if (!(bubbleHz > 0)) { silent.add('not in yet: bubble resonance at the surface'); continue; }
      sounding.push({
        address: `${here.address}/bubbles/${name}`, kind: 'weather', atM: edge.atM, reachM: Math.max(NEAR_M, edge.awayM * 3),
        make: { law: 'bubbles', seed: byName(here.seed, 'part', `bubbles ${name} ${here.address}`), numbers: { bubbleHz } },
        powerW, why: `Bubbles at ${Math.round(bubbleHz)} Hz under breaking water, ${powerW.toPrecision(3)} W`,
      });
      continue;
    }
    const patch = { ...edge, law: breaking.law, powerW };
    if (edge.awayM <= NEAR_M) push(here, sounding, silent, `near ${name}`, [patch]);
    else {
      const key = `${breaking.law} ${Math.floor(edge.bearing / (Math.PI / 2))}`;
      (far.get(key) ?? far.set(key, []).get(key)!).push(patch);
    }
  }
  for (const [key, group] of far) push(here, sounding, silent, `far ${key}`, group);
  return heard(sounding, [...silent].map(why => ({ layer: 'water', why })));
}

function push(here: Around, sounding: Sounding[], silent: Set<string>, name: string, group: readonly Breaking[]): void {
  const edge = group[Math.floor(group.length / 2)]!, { law, water, atM, awayM } = edge;
  const made = waterNumbers(water, law);
  if (!made.ok) { silent.add(sayFault(made.error)); return; }
  const { numbers, record } = made.value;
  const powerW = group.reduce((sum, part) => sum + part.powerW, 0);
  const count = Math.max(1, Math.round(group.reduce((sum, part) => sum + part.widthM, 0) / PATCH_M));
  const seed = byName(here.seed, 'part', `${law} ${name} ${here.address}`);
  const source: Sounding = {
    address: `${here.address}/water/${name}`, kind: 'weather', atM, reachM: Math.max(400, awayM * 3),
    make: { law, seed, numbers, count }, powerW,
    why: `${group.length} sectors of ${water.bodyKind}, ${Math.round(awayM)} m off, ${powerW.toPrecision(3)} W`,
  };
  if (record.stuffs?.shore) {
    if (!here.substances.ok) { silent.add(sayFault(here.substances.error)); return; }
    const bed = here.substances.value.at({ direction: unit(atM), heightM: water.bedHeightM, cellM: edge.areaM2 / edge.widthM });
    if (!bed.ok) { silent.add(sayFault(bed.error)); return; }
    source.make.stuffs = { shore: bed.value.recipe };
    source.make.ground = { ...AS_IT_LIES, wet: bed.value.wet, frozen: water.iceCoverShare > 0 };
  }
  sounding.push(source);
}
