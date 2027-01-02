import { seedOf } from '../../core/random/universe';
import { galaxyKey } from '../../names/place/where';
import type { BareSession } from '../../session/index';
import { HOME_SYSTEM_KEY, realSkyOver } from '../../universe/address/home';
import { placeKey } from '../../universe/address/place-key';
import { commonIn } from '../../universe/common';

export interface HomeWorld { readonly address: string; readonly name: string }

// source: OURS, the world that a universe opened with: Earth under the real sky, in any other the first one that its visitor stood at
export function homeWorld(session: BareSession) {
  let home: HomeWorld | undefined = realSkyOver({ seed: seedOf(session.obs), how: commonIn(session.obs) }) ? { address: HOME_SYSTEM_KEY + '>Earth', name: 'Earth' } : undefined;
  return (arrived: boolean): HomeWorld | undefined => {
    const { travel } = session, here = travel?.stars.address, body = travel?.stars.system?.bodies.find(one => one.id === travel.target);
    if (!home && arrived && here?.star.in && body) home = { address: placeKey({ galaxy: galaxyKey(here.galaxy), star: here.star.in, body: body.id }), name: body.name || body.id };
    return home;
  };
}
