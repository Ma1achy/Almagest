import { asin, atan2 } from '../../../core/math/det';
import { add, cross, dot, len, scale, sub, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../core/result';
import { tileToward, tileWay, turningAt } from '../../../journey/worlds/turning';
import type { Answer, AnswerFault, Take } from '../../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import type { StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import type { Inside, PlaceNode, Region } from '../tree';

const CELLS_ACROSS = 12, FINEST_TILE = 30;

const cellM = (radiusM: number, level: number) => 2 * radiusM / Math.pow(2, level);
export function worldNode(take: Take, moment: Moment, record: StarSystem, body: string, seen: Omit<PlaceNode, 'open' | 'child' | 'regional' | 'axes'>): PlaceNode {
  const made = record.bodies.find(b => b.id === body)!;
  if (made.kind === 'star' || made.make === 'giant' || made.make === 'neptune') return seen;
  const spot = (tile: PlaceKey): Answer<PlaceNode> => {
    const parts = placeParts(tile);
    if (!parts.ok || !parts.value.ground) return failed({ kind: 'nothing-there', address: tile, what: 'a place on the ground' });
    const { level } = parts.value.ground;
    const atM = turningAt(record, moment, body).out(scale(tileWay(parts.value.ground), made.radius));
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
  return [cross(up, south), south, up];
}

async function groundInside(take: Take, moment: Moment, record: StarSystem, body: string, address: PlaceKey, region: Region): Promise<Answer<Inside>> {
  const face = await take('ground');
  if (!face.ok) return succeeded({ nodes: [], paths: [], missing: [face.error] });
  const answer = await face.value.of({ address, moment });
  if (!answer.ok) return succeeded({ nodes: [], paths: [], missing: [answer.error] });
  const ground = answer.value, parts = placeParts(address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address, what: 'a world' });
  const fixed = turningAt(record, moment, body), R = ground.radiusM;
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
    const way = tileWay(cell);
    const at = ground.at({ direction: way, cellM: step });
    if (!at.ok) { if (!missing.length) missing.push(at.error); continue; }
    const { reliefM, figureRiseM, rockId, flowM3S = 0, forms = [] } = at.value;
    
    const what = forms[0]?.id ?? rockId;
    nodes.push({ address: tile, kind: flowM3S > 0 ? 'water' : 'ground', brightness: 0, radiusM: 0, reachM: step,
      name: `${what} ${reliefM.toFixed(0)} m, ${degrees(asin(way[2]))} ${degrees(atan2(way[1], way[0]))}`, atM: fixed.out(scale(way, R + figureRiseM + reliefM)) });
  }
  return succeeded({ nodes, paths: [], missing });
}
const degrees = (rad: number) => (rad * 180 / Math.PI).toFixed(5) + '°';
