import { across, add, cross, scale, unit } from '../../../core/math/vec';
import { convert, convertVector, positionAt, type Frame } from '../../../core/physics/frames/coordinates';
import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { attemptAsync, failed, succeeded, type Result } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { localEastNorth } from '../../../makers/land/weather/math';
import { dirAsked } from '../../../search/place-asked';
import type { VerbAsk, VerbFault } from '../../../session/plug/contract';
import { placeParts } from '../../../universe/address/place-key';
import { written } from '../../../universe/time/clock';

export async function cloudView(ask: VerbAsk): Promise<Result<object, VerbFault>> {
  const { visit, args: [address = '', ...coords], moment, flags } = ask;
  const heightM = Number(flags.height), cellM = Number(flags.distance), withinS = Number(flags.within);
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.body || parts.value.ground || parts.value.thing)
    return failed({ kind: 'usage', say: 'Give the address of a world.' });
  const body = parts.value.body;
  const dir = dirAsked(coords);
  if (!dir.ok) return dir;
  if (!(heightM >= 0 && cellM > 0 && withinS > 0 && Number.isFinite(heightM + cellM + withinS)))
    return failed({ kind: 'usage', say: 'Give --height and --distance in metres and --within in seconds.' });
  const angles = flags.aim?.split(',').map(v => v.trim());
  const aim = angles && dirAsked([...angles].reverse());
  if (angles && (!aim?.ok || angles.some(v => !v)))
    return failed({ kind: 'usage', say: 'Give --aim bearing,elevation in degrees, with elevation between -90 and 90.' });
  const tools = visit?.tools;
  if (!visit || !tools) return failed({ kind: 'usage', say: 'Open a visit with a camera.' });
  const clouds = await atPlace(ask.take, 'clouds', { address, moment });
  if (!clouds.ok) return clouds;
  const column = clouds.value.column({ direction: [...dir.value], cellM });
  if (!column.ok) return column;
  const { surfaceM, topM, up } = column.value;
  if (!topM && !aim) return failed({ kind: 'nothing-there', address, what: 'cloud at this place and date' });
  const there = await visit.go(address);
  if (!there.ok) return there;
  const travel = async (args: string[]) => {
    const moved = await attemptAsync(() => tools.travel(args, withinS, false),
      why => ({ kind: 'outside-law', law: 'cloud view', says: String(why) } as const));
    return moved.ok ? moved.value : moved;
  };
  const onGround = (frame?: Frame) => frame?.id.endsWith('/' + body + '/ground');
  if (!onGround(visit.camera().place?.at.frame)) {
    const landed = await travel([body, ...coords]);
    if (!landed.ok) return landed;
  }
  const ground = visit.camera().place?.at.frame;
  if (!ground || !onGround(ground)) return failed({ kind: 'part-not-in-yet', what: 'ground frame for ' + address });
  let galaxy: Frame | null = ground;
  while (galaxy && galaxy.kind !== 'galaxy') galaxy = galaxy.parent;
  if (!galaxy) return failed({ kind: 'part-not-in-yet', what: 'galaxy frame for ' + address });
  const lifted = await travel([body]);
  if (!lifted.ok) return lifted;
  const at = positionAt(ground, scale(up, surfaceM + heightM));
  const flyPos = convert(at, galaxy).offset;
  const above = heightM > topM;
  let back = scale(up, above ? 1 : -1), right = across(back);
  if (aim?.ok) {
    const { east, north } = localEastNorth(up);
    const [n, e, z] = aim.value;
    back = scale(add(add(scale(north, n), east, e), up, z), -1);
    right = unit(add(scale(east, n), north, -e));
  }
  const rows = [right, cross(back, right), back].flatMap(axis => unit(convertVector(axis, ground, galaxy)));
  visit.look({ ...visit.camera(), mode: 'fly', winding: 1, flyPos, place: { at, flyPos: [...flyPos] },
    flyQuat: mat3ToQuat(rows), flyVel: [0, 0, 0], goToFlight: null, flyBankRad: 0, aim: undefined });
  return succeeded({ address, momentTicks: written(moment), heightM, cellM, topM, surfaceM, looking: angles
    ? { bearingDeg: Number(angles[0]), elevationDeg: Number(angles[1]) } : above ? 'down' : 'up' });
}
