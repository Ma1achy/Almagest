import { sayFault } from '../../../../universe/address/faces';
import { byName, draw } from '../../../../core/random/chain';
import { crowdOf } from '../../../../makers/shared/sound/crowds';
import { SOUND_RECORDS } from '../../../../makers/shared/sound/records/catalogue';
import { len, scale, sub, unit } from '../../../../core/math/vec';
import { FRICTION_SOUND_SHARE } from '../../../../makers/shared/sound/wave/power';
import type { Vehicles } from '../../../../makers/built/vehicles/gives';
import { directionAway, heard, placedM, quiet, ringFarM, type Around, type Layer, type Silent, type Sounding, type Walker } from '../here';

const TOWN_WITHIN_M = 400, APART = 4;
// source: PRIOR: the share of the people of a town who are out, walking, talking or at a fire, at any one time.
const OUT_SHARE = 0.05;

export function townLayer(here: Around): Layer {
  const { peoples } = here, direction = directionAway(here, 0, 0);
  if (!peoples.ok) return quiet('town', sayFault(peoples.error));
  const groundM = here.groundM(direction);
  if (!groundM.ok) return quiet('town', sayFault(groundM.error));
  const sites = peoples.value.sites({ direction, heightM: groundM.value, cellM: TOWN_WITHIN_M }, TOWN_WITHIN_M, 1);
  if (!sites.ok) return quiet('town', sayFault(sites.error));
  const site = sites.value[0];
  if (!site) return quiet('town', `no settlement within ${TOWN_WITHIN_M} m`);
  const out = Math.ceil(site.populationCount * OUT_SHARE), reachM = Math.max(60, site.urbanRadiusM);
  const crowd = crowdOf('town', out, SOUND_RECORDS), sounding: Sounding[] = [];
  const missing = new Set<string>();
  for (const member of crowd.members) {
    const id = member.record.id, apart = Math.min(APART, member.count);
    for (let k = 0; k <= apart; k++) {
      const count = k < apart ? 1 : member.count - apart, name = `${id} ${k < apart ? k : 'rest'}`;
      if (count < 1) continue;
      const seed = byName(here.seed, 'part', `${site.address} ${name}`);
      const bearing = 2 * Math.PI * draw(seed, 'sound.bearing');
      const awayM = k < apart ? 4 + 40 * draw(seed, 'sound.away') : ringFarM(30, Math.max(60, reachM));
      const way = directionAway(here, bearing, awayM), low = here.groundM(way);
      if (!low.ok) { missing.add(sayFault(low.error)); continue; }
      sounding.push({
        address: `${site.address}/sound/${name}`, kind: 'voices', atM: placedM(here, way, low.value + 1.2), reachM: reachM * 3,
        make: { law: id, seed, numbers: member.causes ?? {}, count },
        why: `${k < apart ? 'one' : `${count} more as a sum`} of the ${out} out of ${site.populationCount} in the ${site.tier} about you (${member.record.summary})`,
      });
    }
  }
  return heard(sounding, [...missing].map(why => ({ layer: 'town', why })));
}

const VEHICLE_WITHIN_M = 600, VEHICLES_APART = 6;

export async function trafficAt(vehicles: Vehicles, walker: Walker, seed: number): Promise<Layer> {
  const picture = vehicles.at({ direction: unit(walker.atM), cellM: 2 * VEHICLE_WITHIN_M });
  if (!picture.ok) return quiet('vehicles', sayFault(picture.error));
  const { flow, carriers, parts } = picture.value;
  const moving = [...carriers, ...parts], missing: Silent[] = [];
  const absent = (why: string) => missing.push({ layer: 'vehicles', why });
  for (const group of flow) {
    if (!(group.driveWorkW > 0)) continue;
    if (group.count !== 1) {
      absent(`not in yet: shaft speeds of ${group.count} drives on ${group.way} (${group.driveWorkW} W)`);
      continue;
    }
    const one = vehicles.at({ direction: unit(group.positionM), cellM: 1 });
    if (!one.ok) { absent(sayFault(one.error)); continue; }
    const carrier = [...one.value.carriers, ...one.value.parts].find(c => c.way === group.way);
    if (carrier) moving.push(carrier);
    else absent(`not in yet: drive details on ${group.way}`);
  }
  const near = moving.map(carrier => ({ carrier, awayM: len(sub(carrier.positionM, walker.atM)) }))
    .filter(v => v.awayM <= VEHICLE_WITHIN_M && v.carrier.driveWorkW > 0)
    .sort((a, b) => a.awayM - b.awayM || a.carrier.address.localeCompare(b.carrier.address));
  const sounding: Sounding[] = [];
  for (const { carrier, awayM } of near.slice(0, VEHICLES_APART)) {
    const design = await vehicles.why(carrier.address);
    if (!design.ok) { absent(sayFault(design.error)); continue; }
    if (design.value.kind !== 'working-design') { absent(`not in yet: design for ${carrier.address}`); continue; }
    const { movement, dimensions } = design.value.design.vehicle;
    const shaftHz = movement.shaftRevsPerS ?? movement.turnsPerM * carrier.speedMps;
    if (!(shaftHz > 0)) { absent(`not in yet: driving frequency of ${carrier.address}`); continue; }
    sounding.push({
      address: `${carrier.address}/sound`, kind: 'craft', atM: carrier.positionM, reachM: VEHICLE_WITHIN_M * 3,
      velocityMps: scale(carrier.heading, carrier.speedMps), powerW: carrier.driveWorkW * FRICTION_SOUND_SHARE,
      make: { law: 'drive', seed: byName(seed, 'part', carrier.address),
        numbers: { shaftHz, workW: carrier.driveWorkW, speedMs: carrier.speedMps, widthM: dimensions.widthM } },
      why: `${carrier.drive} at ${shaftHz.toFixed(1)} turns/s doing ${carrier.driveWorkW.toFixed(0)} W of work, ${Math.round(awayM)} m off`,
    });
  }
  if (near.length > VEHICLES_APART) absent('not in yet: combined sound of the more distant drives');
  return sounding.length || missing.length ? heard(sounding, missing) : quiet('vehicles', 'nothing drives or flies within reach');
}

export function vehicleLayer(here: Around): Layer {
  if (!here.vehicles.ok) return quiet('vehicles', sayFault(here.vehicles.error));
  return here.traffic ?? quiet('vehicles', 'not in yet: movements about this position');
}
