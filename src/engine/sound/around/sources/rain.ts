import { waterOn } from '../../../../core/physics/matter/weather/wet';
import { sayFault } from '../../../../universe/address/faces';
import { AS_IT_LIES } from '../../../simulate/matter/surface/solid';
import { byName } from '../../../../core/random/chain';
import { directionAway, heard, placedM, quiet, ringFarM, type Around, type Layer, type Sounding } from '../here';

// source: PRIOR: the drops within this of the ears are heard one by one, the rest to the next as a sum.
const NEAR_M = 2, OUT_M = 8;
const WET_LEAST_MMH = 0.05;

export function rainLayer(here: Around): Layer {
  const { weather, life, waters, ground } = here, direction = directionAway(here, 0, 0);
  if (!weather.ok) return quiet('rain', sayFault(weather.error));
  const groundM = here.groundM(direction);
  if (!groundM.ok) return quiet('rain', sayFault(groundM.error));
  const air = weather.value.at({ direction, heightM: Math.max(0, groundM.value + 2), cellM: 100 });
  if (!air.ok) return quiet('rain', sayFault(air.error));
  const { precipitation } = air.value.sky;
  if (precipitation.kind !== 'rain' && precipitation.kind !== 'drizzle') return quiet('rain', precipitation.kind === 'none' ? 'no rain falls here now' : `${precipitation.kind} falls, and has no sound law yet`);
  const rainMmH = precipitation.groundRateMmH;
  if (!(rainMmH >= WET_LEAST_MMH)) return quiet('rain', 'the rain does not reach the ground');
  if (here.coarse) {
    const farM = ringFarM(NEAR_M, OUT_M);
    return heard([{
      address: here.address + '/rain/sum', kind: 'weather', reachM: OUT_M * 6,
      atM: placedM(here, directionAway(here, 0, farM), groundM.value),
      make: { law: 'rain-splash', seed: byName(here.seed, 'part', 'rain ' + here.address), numbers: { rainMmH }, count: Math.PI * (OUT_M ** 2 - NEAR_M ** 2) },
      why: rainMmH.toFixed(2) + ' mm/h of rain, combined splashes',
    }]);
  }
  const sounding: Sounding[] = [], missing = new Set<string>();
  let bedAt: ReturnType<import('../here').Substances['at']> | undefined;
  const patches = [
    { name: 'near', farM: NEAR_M, areaM2: Math.PI * NEAR_M ** 2 },
    { name: 'far', farM: 5, areaM2: Math.PI * (OUT_M ** 2 - NEAR_M ** 2) },
  ];
  for (const [i, patch] of patches.entries()) {
    for (let side = 0; side < 4; side++) {
      const way = directionAway(here, (side + 0.5 * i) * Math.PI / 2, patch.farM), low = here.groundM(way);
      if (!low.ok) { missing.add(sayFault(low.error)); continue; }
      const spot = { direction: way, heightM: low.value, cellM: 2 };
      let law: string, onto: string, heightM = low.value + 0.05;
      const surface: Pick<Sounding['make'], 'stuffs' | 'ground'> = {};
      const water = waters.ok ? waterOn(waters.value, spot) : undefined;
      if (water && !water.ok) missing.add(sayFault(water.error));
      const flooded = water?.ok && water.value && water.value.surfaceLevelM >= low.value ? water.value : undefined;
      const leaves = !flooded && life.ok ? here.coverWeb?.(20) ?? life.value.web({ ...spot, cellM: 20 }) : undefined;
      if (flooded) { law = 'rain-water'; onto = 'water'; heightM = flooded.surfaceLevelM; }
      else if (leaves?.ok && leaves.value.cover.share > 0.5 && leaves.value.cover.heightM > 1) { law = 'rain-leaves'; onto = 'leaves'; heightM = low.value + leaves.value.cover.heightM; }
      else {
        if (!ground.ok) { missing.add(sayFault(ground.error)); continue; }
        if (!here.substances.ok) { missing.add(sayFault(here.substances.error)); continue; }
        const soil = ground.value.at(spot);
        const bed = bedAt ??= here.substances.value.at({ direction, heightM: groundM.value, cellM: 2 * OUT_M });
        if (!soil.ok) { missing.add(sayFault(soil.error)); continue; }
        if (!bed.ok) { missing.add(sayFault(bed.error)); continue; }
        surface.stuffs = { ground: bed.value.recipe };
        surface.ground = { ...AS_IT_LIES, wet: bed.value.wet };
        const bare = soil.value.looseM < 0.05;
        law = bare ? 'rain-rock' : 'rain-soil';
        onto = bare ? `bare ${soil.value.rockId}` : 'earth';
      }
      const count = patch.areaM2 / 4;
      sounding.push({
        address: `${here.address}/rain/${patch.name}/${side}`, kind: 'weather', reachM: patch.farM * 6,
        atM: placedM(here, way, heightM),
        make: { law, ...surface, seed: byName(here.seed, 'part', `rain ${patch.name} ${side} ${here.address}`), numbers: { rainMmH }, count },
        why: `${rainMmH.toFixed(1)} mm/h of rain on ${onto}, ${patch.farM} m off`,
      });
    }
  }
  return heard(sounding, [...missing].map(why => ({ layer: 'rain', why })));
}
