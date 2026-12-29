import { asin, atan2 } from '../../../core/math/det';
import { direction, faceOf } from '../../../core/math/geometry/cube';
import { add, cross, dot, len, scale, sub, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../core/result';
import { systemOf } from '../../../journey/worlds/bodies';
import type { Answer, AnswerFault, Take } from '../../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import type { StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { outward } from '../../star-systems/placement';
import type { Inside, PlaceNode, Region } from '../tree';

const CELLS_ACROSS = 12, FINEST_TILE = 30;

const cellM = (radiusM: number, level: number) => 2 * radiusM / Math.pow(2, level);
const tileWay = (face: number, level: number, i: number, j: number) => direction(face, (2 * i + 1) / Math.pow(2, level) - 1, (2 * j + 1) / Math.pow(2, level) - 1);
export function tileToward(way: Vec3, level: number) {
  const { face, u, v } = faceOf(way), side = Math.pow(2, level);
  const index = (at: number) => Math.max(0, Math.min(side - 1, Math.floor((at + 1) / 2 * side)));
  return { face, level, i: index(u), j: index(v) };
}

export function bodyFixed(record: StarSystem, moment: Moment, body: string) {
  const world = systemOf(record, moment).ground(body, 0n), flip = outward(record);
  const [x, y, z] = [flip(world.x), flip(world.y), flip(world.z)];
  return {
    out: ([a, b, c]: Vec3): Vec3 => add(add(scale(x, a), y, b), z, c),
    in: (v: Vec3): Vec3 => [dot(v, x), dot(v, y), dot(v, z)],
  };
}

export function worldNode(take: Take, moment: Moment, record: StarSystem, body: string, seen: Omit<PlaceNode, 'open' | 'child' | 'regional' | 'axes'>): PlaceNode {
  const made = record.bodies.find(b => b.id === body)!;
  if (made.kind === 'star' || made.make === 'giant' || made.make === 'neptune') return seen;
  const spot = (tile: PlaceKey): Answer<PlaceNode> => {
    const parts = placeParts(tile);
    if (!parts.ok || !parts.value.ground) return failed({ kind: 'nothing-there', address: tile, what: 'a place on the ground' });
    const { face, level, i, j } = parts.value.ground;
    const atM = bodyFixed(record, moment, body).out(scale(tileWay(face, level, i, j), made.radius));
    return succeeded({ address: tile, name: 'Ground', kind: 'ground', brightness: 0, atM, radiusM: 0,
      reachM: cellM(made.radius, level), axes: standingOn(unit(atM)) });
  };
  return {
    ...seen, reachM: Math.max(seen.reachM, made.radius), regional: true,
    open: region => groundInside(take, moment, record, body, seen.address, region),
    child: async address => spot(address),
  };
}

function standingOn(up: Vec3): [Vec3, Vec3, Vec3] {
  const north: Vec3 = Math.abs(up[2]) < .99 ? [0, 0, 1] : [1, 0, 0];
  const south = unit(sub(scale(up, dot(north, up)), north));
  return [cross(south, up), south, up];
}

async function groundInside(take: Take, moment: Moment, record: StarSystem, body: string, address: PlaceKey, region: Region): Promise<Answer<Inside>> {
  const face = await take('ground');
  if (!face.ok) return succeeded({ nodes: [], paths: [], missing: [face.error] });
  const answer = await face.value.of({ address, moment });
  if (!answer.ok) return succeeded({ nodes: [], paths: [], missing: [answer.error] });
  const ground = answer.value, parts = placeParts(address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address, what: 'a world' });
  const fixed = bodyFixed(record, moment, body), R = ground.radiusM;
  const centre = len(region.centreM) > 0 ? unit(fixed.in(region.centreM)) : [1, 0, 0] as Vec3;
  const wide = Math.min(region.radiusM, 2 * R);
  const level = Math.max(0, Math.min(FINEST_TILE, Math.ceil(Math.log2(2 * R * CELLS_ACROSS / wide))));
  const step = cellM(R, level), [east, south] = standingOn(centre);
  const nodes: PlaceNode[] = [], missing: AnswerFault[] = [], seen = new Set<PlaceKey>();
  for (let dy = -CELLS_ACROSS / 2; dy <= CELLS_ACROSS / 2; dy++) for (let dx = -CELLS_ACROSS / 2; dx <= CELLS_ACROSS / 2; dx++) {
    const cell = tileToward(add(add(scale(centre, R), east, dx * step), south, dy * step), level);
    const tile = placeKey({ ...parts.value, ground: cell });
    if (seen.has(tile)) continue;
    seen.add(tile);
    const way = tileWay(cell.face, level, cell.i, cell.j);
    const at = ground.at({ direction: way, cellM: step });
    if (!at.ok) { if (!missing.length) missing.push(at.error); continue; }
    const { heightM, rockId, flowM3S = 0, forms = [] } = at.value;
    
    const what = forms[0]?.id ?? rockId;
    nodes.push({ address: tile, kind: flowM3S > 0 ? 'water' : 'ground', brightness: 0, radiusM: 0, reachM: step,
      name: `${what} ${heightM.toFixed(0)} m, ${degrees(asin(way[2]))} ${degrees(atan2(way[1], way[0]))}`, atM: fixed.out(scale(way, R + heightM)) });
  }
  return succeeded({ nodes, paths: [], missing });
}
const degrees = (rad: number) => (rad * 180 / Math.PI).toFixed(5) + '°';
