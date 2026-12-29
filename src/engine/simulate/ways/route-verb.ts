import { failed, succeeded, type Result } from '../../../core/result';
import { directionFromLatLon, WAY_LAYERS } from '../../../makers/built/ways/ground-sample';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import { steps, type Moment } from '../../../universe/time/clock';

const RAD_PER_DEG = Math.PI / 180;

interface RouteRequest {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly take: Take;
  readonly moment: Moment;
}
type RouteFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function routeVerb({ args, flags, take, moment }: RouteRequest): Promise<Result<object, RouteFault>> {
  const [, address, mover, ...coordinates] = args;
  const [fromLat, fromLon, toLat, toLon] = coordinates.map(Number);
  const layer = WAY_LAYERS.find(layer => layer === flags.kind);
  const heightM = flags.height === undefined ? undefined : Number(flags.height);
  const seconds = flags.at === undefined ? undefined : Number(flags.at);
  if (!address || !mover || coordinates.length !== 4 || coordinates.some(word => !word.trim() || !Number.isFinite(Number(word))) ||
      flags.kind !== undefined && !layer || heightM !== undefined && !Number.isFinite(heightM) || seconds !== undefined && !Number.isFinite(seconds))
    return failed({ kind: 'usage', say: 'Give an address, a mover, four coordinates in degrees, and a valid layer, height or clock time if needed.' });
  const ways = await take('ways');
  if (!ways.ok) return ways;
  const opened = await ways.value.of({ address, moment: seconds === undefined ? moment : steps(seconds) });
  if (!opened.ok) return opened;
  const route = await opened.value.between({
    from: directionFromLatLon(fromLat! * RAD_PER_DEG, fromLon! * RAD_PER_DEG),
    to: directionFromLatLon(toLat! * RAD_PER_DEG, toLon! * RAD_PER_DEG),
    mover, layer, heightM,
  });
  return route.ok ? succeeded(route.value) : route;
}
