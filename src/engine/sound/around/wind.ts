import { byName } from '../../../core/random/chain';
import { SOUND_RECORDS } from '../../../makers/shared/sound/records/catalogue';
import type { PlaceWeb } from '../../../makers/life/biospheres/web';
import { directionAway, heard, placedM, quiet, ringFarM, saidOf, type Around, type Layer, type Sounding } from './here';

const NEAR_M = 12, FAR_FROM_M = 24, FAR_TO_M = 250, NEAR_SECTORS = 4, FAR_SECTORS = 4;
// source: PRIOR: beyond the near ring the leaves are heard through the trunks and add this share of what a wood is within.
const FAR_SHARE = 0.3;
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
  if (!weather.ok) return quiet('wind', saidOf(weather.error));
  const groundM = here.groundM(levelDirection(here));
  if (!groundM.ok) return quiet('wind', saidOf(groundM.error));
  const air = weather.value.at({ direction: levelDirection(here), heightM: Math.max(0, groundM.value + 2), cellM: 100 });
  if (!air.ok) return quiet('wind', saidOf(air.error));
  if (air.value.pressurePa === 0) return quiet('wind', 'no air, so nothing moves and nothing carries');
  const { wind } = air.value, speed = wind.speed10mMS;
  if (speed < STILL_MPS) return quiet('wind', `the air is still, ${speed.toFixed(1)} m/s`);
  const windMs = Math.min(35, Math.round(speed * 2) / 2), gustShare = Math.min(0.8, Math.round(10 * wind.unresolvedGustRmsMS / speed) / 10);
  const sounding: Sounding[] = [], silent: { layer: string; why: string }[] = [];
  const patches = [
    ...Array.from({ length: NEAR_SECTORS }, (_, i) => ({ name: `near ${i}`, bearing: (i + 0.5) * 2 * Math.PI / NEAR_SECTORS, farM: NEAR_M, of: 1 / NEAR_SECTORS, atM: NEAR_M })),
    ...Array.from({ length: FAR_SECTORS }, (_, i) => ({ name: `far ${i}`, bearing: i * 2 * Math.PI / FAR_SECTORS, farM: ringFarM(FAR_FROM_M, FAR_TO_M), of: FAR_SHARE / FAR_SECTORS, atM: ringFarM(FAR_FROM_M, FAR_TO_M) })),
  ];
  for (const patch of patches) {
    const direction = directionAway(here, patch.bearing, patch.farM);
    const low = here.groundM(direction);
    if (!low.ok) { silent.push({ layer: 'wind', why: saidOf(low.error) }); continue; }
    if (!life.ok) { silent.push({ layer: 'wind', why: `what grows there is unknown (${saidOf(life.error)})` }); break; }
    const web = life.value.web({ direction, heightM: low.value, cellM: 20 });
    if (!web.ok) { silent.push({ layer: 'wind', why: saidOf(web.error) }); continue; }
    for (const stirred of stirredAt(web.value)) {
      const record = SOUND_RECORDS.get(stirred.law)!, heardAtM = typeof record.heardAtM === 'number' ? record.heardAtM : 5;
      const count = stirred.share * patch.of * (patch.atM / heardAtM) ** 2;
      if (count < 0.01) continue;
      sounding.push({
        address: `${here.address}/wind/${patch.name}/${stirred.law}`, kind: 'weather',
        atM: placedM(here, direction, low.value + stirred.highM), reachM: patch.atM * 4,
        make: { law: stirred.law, seed: byName(here.seed, 'part', `wind ${patch.name} ${stirred.law} ${here.address}`), numbers: stirred.law === 'wind-rock' ? { windMs, gustShare, rockM: 0.45 } : { windMs, gustShare }, count: Math.round(count * 100) / 100 },
        why: `${speed.toFixed(1)} m/s of wind in ${stirred.of}, ${Math.round(patch.atM)} m off, ${patch.name.startsWith('far') ? 'as a sum' : 'its own'}`,
      });
    }
  }
  if (!sounding.length && !silent.length) silent.push({ layer: 'wind', why: 'nothing about stirs in this wind' });
  return heard(sounding, silent);
}

const levelDirection = (here: Around) => directionAway(here, 0, 0);
