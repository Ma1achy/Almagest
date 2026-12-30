import { byName } from '../../../core/random/chain';
import { directionAway, heard, placedM, quiet, saidOf, type Around, type Layer, type Sounding } from './here';

// source: PRIOR: the drops within this of the ears are heard one by one, the rest to the next as a sum.
const NEAR_M = 2, OUT_M = 8;
const WET_LEAST_MMH = 0.05;

export function rainLayer(here: Around): Layer {
  const { weather, life, waters, ground } = here, direction = directionAway(here, 0, 0);
  if (!weather.ok) return quiet('rain', saidOf(weather.error));
  const groundM = here.groundM(direction);
  if (!groundM.ok) return quiet('rain', saidOf(groundM.error));
  const air = weather.value.at({ direction, heightM: Math.max(0, groundM.value + 2), cellM: 100 });
  if (!air.ok) return quiet('rain', saidOf(air.error));
  const { precipitation } = air.value.sky;
  if (precipitation.kind !== 'rain' && precipitation.kind !== 'drizzle') return quiet('rain', precipitation.kind === 'none' ? 'no rain falls here now' : `${precipitation.kind} falls, and has no sound law yet`);
  const rainMmH = precipitation.groundRateMmH;
  if (!(rainMmH >= WET_LEAST_MMH)) return quiet('rain', 'the rain does not reach the ground');
  const sounding: Sounding[] = [];
  const rate = Math.min(80, Math.max(0.5, Math.round(rainMmH * 2) / 2));
  const patches = [
    { name: 'near', farM: NEAR_M, areaM2: Math.PI * NEAR_M ** 2 },
    { name: 'far', farM: 5, areaM2: Math.PI * (OUT_M ** 2 - NEAR_M ** 2) },
  ];
  for (const [i, patch] of patches.entries()) {
    for (let side = 0; side < 4; side++) {
      const way = directionAway(here, (side + 0.5 * i) * Math.PI / 2, patch.farM), low = here.groundM(way);
      if (!low.ok) continue;
      const spot = { direction: way, heightM: low.value, cellM: 2 };
      let law = 'rain-soil', onto = 'earth';
      const water = waters.ok ? waters.value.at(spot) : undefined;
      const leaves = life.ok ? life.value.web({ ...spot, cellM: 10 }) : undefined;
      if (water?.ok && water.value.surfacePresent && water.value.surfaceLevelM >= low.value) { law = 'rain-water'; onto = 'water'; }
      else if (leaves?.ok && leaves.value.cover.share > 0.5 && leaves.value.cover.heightM > 1) { law = 'rain-leaves'; onto = 'leaves'; }
      else {
        const soil = ground.ok ? ground.value.at(spot) : undefined;
        if (soil?.ok && soil.value.looseM < 0.05) { law = 'rain-rock'; onto = `bare ${soil.value.rockId}`; }
      }
      const count = Math.round(patch.areaM2 / 4);
      sounding.push({
        address: `${here.address}/rain/${patch.name}/${side}`, kind: 'weather', reachM: patch.farM * 6,
        atM: placedM(here, way, low.value + (law === 'rain-leaves' ? 2 : 0.05)),
        make: { law, seed: byName(here.seed, 'part', `rain ${patch.name} ${side} ${here.address}`), numbers: { rainMmH: rate }, count },
        why: `${rainMmH.toFixed(1)} mm/h of rain on ${onto}, ${patch.farM} m off`,
      });
    }
  }
  return heard(sounding);
}
