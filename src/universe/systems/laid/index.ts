import { HOME_GALAXY_KEY, HOME_SYSTEM_STAR, isHomeStar } from '../../address/home';
import { placeKey } from '../../address/place-key';
import type { StarPlace } from '../../address/star-place';
import type { StarSystem } from '../record';
import { solarSystemRecord } from './solar';

const LAID = { sol: solarSystemRecord } as const satisfies Readonly<Record<string, () => StarSystem>>;
export type LaidName = keyof typeof LAID;
export const LAID_TITLES: Readonly<Record<LaidName, string>> = { sol: 'Solar System' };
export const MILKY_WAY = 'Milky Way';

export const laidName = (place: StarPlace | undefined): LaidName | undefined => isHomeStar(place) ? 'sol' : undefined;
export function laidPlace(text: string): string | undefined {
  const [name = '', ...within] = text.split('>'), place = placeCalled(name);
  return place && [place, ...within].join('>');
}
function placeCalled(name: string): string | undefined {
  const asked = name.trim().toLowerCase(), home = { galaxy: HOME_GALAXY_KEY, star: HOME_SYSTEM_STAR };
  if (asked === MILKY_WAY.toLowerCase()) return HOME_GALAXY_KEY;
  if (asked === 'sol' || asked === LAID_TITLES.sol.toLowerCase()) return placeKey(home);
  const body = LAID.sol().bodies.find(one => one.name.toLowerCase() === asked);
  return body && placeKey({ ...home, body: body.id });
}

export function laidSystem(laid: LaidName): StarSystem {
  const record = LAID[laid]();
  return { ...record, spec: { ...record.spec, laid } };
}
