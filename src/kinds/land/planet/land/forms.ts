import { dot, len, scale, sub, unit } from '../../../../core/math/vec';
import { byName, inCell } from '../../../../core/random/chain';
import { failed, succeeded } from '../../../../core/result';
import { atPlace } from '../../../../engine/run/fields/addressed';
import { passageRange } from '../../../../makers/land/planet-sites/land/ground/bore';
import { VALLEY_M } from '../../../../makers/land/planet-sites/living/globe';
import { OPENING_M, PASSAGE_REACH_M } from '../../../../makers/land/terrain/landforms/water/channels/passage';
import { formsHere } from '../../../../makers/land/terrain/landforms/causes';
import type { LandformHere, Landforms } from '../../../../makers/land/terrain/landforms/gives';
import type { Answer, Face, Take } from '../../../../universe/address/faces';
import { groundFootprint } from './ground/footprint';

export function formsFrom(take: Take): Face<Landforms> {
  return { async of(asked): Promise<Answer<Landforms>> {
    const ground = await atPlace(take, 'ground', asked);
    if (!ground.ok) return ground;
    const crust = await atPlace(take, 'crust', asked);
    if (!crust.ok) return crust;
    const { surface } = crust.value;
    if (!surface) return failed({ kind: 'part-not-in-yet', what: 'surface causes from the crust' });
    const climate = await atPlace(take, 'climate', asked);
    if (!climate.ok) return climate;
    const waters = await atPlace(take, 'waters', asked);
    if (!waters.ok) return waters;
    const minerals = await atPlace(take, 'minerals', asked);
    if (!minerals.ok) return minerals;
    return succeeded({
      at(spot): Answer<readonly LandformHere[]> {
        const site = ground.value.at(spot);
        if (!site.ok) return site;
        const { normal, reliefM: heightM, figureRiseM, looseM, incisionM, flowM3S } = site.value;
        const direction = unit(spot.direction), here = { ...spot, direction, heightM };
        const plate = crust.value.at(here);
        if (!plate.ok) return plate;
        const air = climate.value.at(here);
        if (!air.ok) return air;
        const water = waters.value.at(here);
        if (!water.ok) return water;
        const material = minerals.value.at(here);
        if (!material.ok) return material;
        const up = dot(direction, normal);
        if (!(up > 0)) return failed({ kind: 'outside-law', law: 'ground slope', says: 'Use an outward ground normal.' });
        const slope = len(sub(direction, unit(normal, up)));
        let valley;
        if (surface.land.planet && incisionM) {
          const { seed } = surface.land;
          const widthM = 2 * VALLEY_M;
          const { tile } = groundFootprint(surface.radiusM, direction, 0, widthM)[0]!;
          const reach = water.value.riverPlace;
          const key = reach ? byName(seed, 'land', 'reach/' + reach.reach)
            : inCell(seed, 'land', tile.face, tile.level, tile.i, tile.j);
          valley = { seed: key, widthM, ageGyr: surface.weathering.age / 1e9 };
        }
        const forms = formsHere({ surface, slope, looseM, incisionM, flowM3S, valley,
          crust: plate.value, climate: air.value, water: water.value, material: material.value });
        if (site.value.forms) forms.unshift(...site.value.forms);
        if (ground.value.passagesNear && spot.cellM <= OPENING_M / 4) {
          const nearby = ground.value.passagesNear(scale(direction, surface.radiusM + figureRiseM + heightM), PASSAGE_REACH_M);
          if (!nearby.ok) return nearby;
          for (const passage of nearby.value) {
            if (passageRange(passage, spot.cellM)(direction) === undefined) continue;
            const name = passage.cause?.kind ?? passage.kind;
            forms.unshift({ id: passage.kind === 'arch' ? passage.kind : passage.form, share: 1, seed: passage.seed, passage,
              parts: [{ name, widthM: 2 * passage.radiusM, ageGyr: passage.cause?.crustAgeGyr, dischargeM3S: passage.stream?.dischargeM3S }],
              why: passage.lining ? name + ' opened a ' + 2 * passage.radiusM + ' m ' + passage.form + ' in ' + passage.lining
                : 'Passage lining not in yet' });
          }
        }
        return forms.length ? succeeded(forms) : failed({ kind: 'part-not-in-yet', what: 'landforms on ' + material.value.rock });
      },
    });
  } };
}
