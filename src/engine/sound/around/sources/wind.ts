import { sayFault } from '../../../../universe/address/faces';
import { byName } from '../../../../core/random/chain';
import { SOUND_RECORDS } from '../../../../makers/shared/sound/records/catalogue';
import type { PlaceWeb } from '../../../../makers/life/biospheres/web';
import { directionAway, heard, placedM, quiet, ringFarM, type Around, type Layer, type Sounding } from '../here';

// source: ESTIMATE, annular quadrature of the surroundings from the 5 m recording radius to 250 m, four azimuths per ring.
const INNER_M = 5, DIVIDE_M = 24, OUTER_M = 250, SECTORS = 4;
// source: Fegeant 1999 diffuse stand reference. Integral of 2 pi r dr / r^2, so a uniform stand reproduces its reference level before absorption.
const FIELD = 2 * Math.PI * Math.log(OUTER_M / INNER_M);
function sectors(name: string, innerM: number, outerM: number, cellM: number, offset: number) {
  const areaM2 = Math.PI * (outerM ** 2 - innerM ** 2) / SECTORS;
  return Array.from({ length: SECTORS }, (_, i) => ({
    name: name + ' ' + i, bearing: (i + offset) * 2 * Math.PI / SECTORS, atM: ringFarM(innerM, outerM), areaM2, cellM,
  }));
}
const patches = [...sectors('near', INNER_M, DIVIDE_M, 20, 0.5), ...sectors('far', DIVIDE_M, OUTER_M, 2 * OUTER_M, 0)];
// source: PRIOR: below this a wind stirs nothing that is heard.
const STILL_MPS = 0.5;

interface Stirred { readonly law: 'wind-leaves' | 'wind-needles' | 'wind-grass' | 'wind-rock'; readonly share: number; readonly highM: number; readonly of: string }

function stirredAt(web: PlaceWeb): readonly Stirred[] {
  const { share, heightM } = web.cover;
  if (share < 0.02) return [{ law: 'wind-rock', share: 1, highM: 0.4, of: 'bare ground and rock' }];
  if (heightM < 1.5) return [{ law: 'wind-grass', share, highM: Math.max(0.2, heightM), of: 'low plants' }];
  let needles = 0, broad = 0;
  for (const { record, biomassKgKm2 } of web.species) {
    if (record.role !== 'producer') continue;
    if (record.cladeId === 'clade:flora:conifer') needles += biomassKgKm2;
    else broad += biomassKgKm2;
  }
  const conifers = needles + broad > 0 ? needles / (needles + broad) : 0, highM = Math.min(12, 0.6 * heightM);
  return ([
    { law: 'wind-leaves' as const, share: share * (1 - conifers), highM, of: `broad crowns ${heightM.toFixed(0)} m high` },
    { law: 'wind-needles' as const, share: share * conifers, highM, of: `conifer crowns ${heightM.toFixed(0)} m high` },
  ]).filter(s => s.share > 0.02);
}

export function windLayer(here: Around): Layer {
  const { weather, life } = here;
  if (!weather.ok) return quiet('wind', sayFault(weather.error));
  const groundM = here.groundM(levelDirection(here));
  if (!groundM.ok) return quiet('wind', sayFault(groundM.error));
  const air = weather.value.at({ direction: levelDirection(here), heightM: Math.max(0, groundM.value + 2), cellM: 100 });
  if (!air.ok) return quiet('wind', sayFault(air.error));
  if (air.value.pressurePa === 0) return quiet('wind', 'no air, so nothing moves and nothing carries');
  const { wind } = air.value, speed = wind.speed10mMS;
  if (speed < STILL_MPS) return quiet('wind', `the air is still, ${speed.toFixed(1)} m/s`);
  const windMs = Math.min(35, Math.round(speed * 2) / 2), gustShare = Math.min(0.8, Math.round(10 * wind.unresolvedGustRmsMS / speed) / 10);
  if (here.coarse) {
    if (!here.ground.ok) return quiet('wind', sayFault(here.ground.error));
    const ground = here.ground.value.at({ direction: levelDirection(here), cellM: 2 * DIVIDE_M });
    if (!ground.ok) return quiet('wind', sayFault(ground.error));
    const atM = ringFarM(INNER_M, DIVIDE_M);
    const rock = SOUND_RECORDS.get('wind-rock')!;
    const referenceM = Number(rock.heardAtM);
    return heard([{
      address: here.address + '/wind/sum', kind: 'weather', reachM: OUTER_M,
      atM: placedM(here, directionAway(here, 0, atM), ground.value.reliefM + 0.4),
      make: { law: rock.id, seed: byName(here.seed, 'part', 'wind ' + here.address), numbers: { windMs, gustShare },
        count: Math.PI * (DIVIDE_M ** 2 - INNER_M ** 2) / (FIELD * referenceM ** 2) },
      why: speed.toFixed(1) + ' m/s wind over ' + ground.value.rockId + ', before cover is resolved',
    }]);
  }
  const sounding: Sounding[] = [], silent: { layer: string; why: string }[] = [];
  for (const patch of patches) {
    const direction = directionAway(here, patch.bearing, patch.atM);
    const low = here.groundM(direction);
    if (!low.ok) { silent.push({ layer: 'wind', why: sayFault(low.error) }); continue; }
    if (!life.ok) { silent.push({ layer: 'wind', why: `what grows there is unknown (${sayFault(life.error)})` }); break; }
    const web = here.coverWeb?.(patch.cellM) ?? life.value.web({ direction, heightM: low.value, cellM: patch.cellM });
    if (!web.ok) { silent.push({ layer: 'wind', why: sayFault(web.error) }); continue; }
    for (const stirred of stirredAt(web.value)) {
      const record = SOUND_RECORDS.get(stirred.law)!, heardAtM = typeof record.heardAtM === 'number' ? record.heardAtM : 5;
      const count = stirred.share * patch.areaM2 / (FIELD * heardAtM ** 2);
      if (count < 0.01) continue;
      sounding.push({
        address: `${here.address}/wind/${patch.name}/${stirred.law}`, kind: 'weather',
        foliageM: patch.atM * web.value.cover.share, atM: placedM(here, direction, low.value + stirred.highM), reachM: patch.atM * 4,
        make: { law: stirred.law, seed: byName(here.seed, 'part', `wind ${patch.name} ${stirred.law} ${here.address}`), numbers: { windMs, gustShare }, count },
        why: `${speed.toFixed(1)} m/s of wind in ${stirred.of}, ${Math.round(patch.atM)} m off, ${patch.name.startsWith('far') ? 'as a sum' : 'its own'}`,
      });
    }
  }
  if (!sounding.length && !silent.length) silent.push({ layer: 'wind', why: 'nothing about stirs in this wind' });
  return heard(sounding, silent);
}

const levelDirection = (here: Around) => directionAway(here, 0, 0);
