import { byName, draw } from '../../../core/random/chain';
import { crowdOf } from '../../../makers/shared/sound/crowds';
import { SOUND_RECORDS } from '../../../makers/shared/sound/records/catalogue';
import { deviceSound } from '../../../makers/shared/sound/read-records';
import { directionAway, farM, heard, placedM, quiet, ringFarM, saidOf, type Around, type Layer, type Sounding } from './here';

const TOWN_WITHIN_M = 400, APART = 4;
// source: PRIOR: the share of the people of a town who are out, walking, talking or at a fire, at any one time.
const OUT_SHARE = 0.05;

export function townLayer(here: Around): Layer {
  const { peoples } = here, direction = directionAway(here, 0, 0);
  if (!peoples.ok) return quiet('town', saidOf(peoples.error));
  const groundM = here.groundM(direction);
  if (!groundM.ok) return quiet('town', saidOf(groundM.error));
  const sites = peoples.value.sites({ direction, heightM: groundM.value, cellM: TOWN_WITHIN_M }, TOWN_WITHIN_M, 1);
  if (!sites.ok) return quiet('town', saidOf(sites.error));
  const site = sites.value[0];
  if (!site) return quiet('town', `no settlement within ${TOWN_WITHIN_M} m`);
  const out = Math.ceil(site.populationCount * OUT_SHARE), reachM = Math.max(60, site.urbanRadiusM);
  const crowd = crowdOf('town', out, SOUND_RECORDS), sounding: Sounding[] = [];
  for (const [index, member] of crowd.members.entries()) {
    const id = member.record.id, apart = Math.min(APART, member.count);
    for (let k = 0; k <= apart; k++) {
      const count = k < apart ? 1 : member.count - apart, name = `${id} ${k < apart ? k : 'rest'}`;
      if (count < 1) continue;
      const seed = byName(here.seed, 'part', `${site.address} ${name}`);
      const bearing = 2 * Math.PI * draw(seed, 'sound.bearing');
      const awayM = k < apart ? 4 + 40 * draw(seed, 'sound.away') : ringFarM(30, Math.max(60, reachM));
      const way = directionAway(here, bearing, awayM), low = here.groundM(way);
      if (!low.ok) continue;
      sounding.push({
        address: `${site.address}/sound/${name}`, kind: 'voices', atM: placedM(here, way, low.value + 1.2), reachM: reachM * 3,
        make: { law: id, seed, numbers: member.causes ?? {}, count },
        why: `${k < apart ? 'one' : `${count} more as a sum`} of the ${out} out of ${site.populationCount} in the ${site.tier} about you (${index === 0 ? 'walking' : index === 1 ? 'calling' : 'at a fire'})`,
      });
    }
  }
  return heard(sounding);
}

const VEHICLE_WITHIN_M = 600, VEHICLES_APART = 6;

export function vehicleLayer(here: Around): Layer {
  const { vehicles } = here, direction = directionAway(here, 0, 0);
  if (!vehicles.ok) return quiet('vehicles', saidOf(vehicles.error));
  const picture = vehicles.value.at({ direction, cellM: VEHICLE_WITHIN_M });
  if (!picture.ok) return quiet('vehicles', saidOf(picture.error));
  const about = picture.value.carriers.map(carrier => ({ carrier, awayM: farM(here, carrier.positionM) }))
    .filter(v => v.awayM <= VEHICLE_WITHIN_M && v.carrier.speedMps > 0.2).sort((a, b) => a.awayM - b.awayM || a.carrier.address.localeCompare(b.carrier.address));
  if (!about.length) return quiet('vehicles', 'nothing drives or flies within reach');
  const device = deviceSound('vehicle', [{ what: 'hum', f: 90, loud: 0.6, long: 2, per: 2 }, { what: 'rush', f: 400, loud: 0.5, long: 2, per: 2 }], 2);
  if (!device.ok) return quiet('vehicles', `the vehicle sound could not be made: ${device.error.kind}`);
  return heard(about.slice(0, VEHICLES_APART).map(({ carrier, awayM }) => ({
    address: `${carrier.address}/sound`, kind: 'craft', atM: carrier.positionM, reachM: VEHICLE_WITHIN_M * 3,
    make: { law: device.value.id, record: device.value, seed: byName(here.seed, 'part', `vehicle ${carrier.address}`), numbers: {} },
    why: `a ${carrier.drive} vehicle of ${carrier.material} at ${carrier.speedMps.toFixed(0)} m/s, ${Math.round(awayM)} m off`,
  } as const)));
}
