/** Writes the old pictures' cameras of cloud/crags into src/makers/land/terrain-processes/views/crags.json. Under a minute each. node --max-old-space-size=6000 --experimental-strip-types tools/build/land-views/crag-views.ts [names] */
import { readFileSync, writeFileSync } from 'node:fs';
import { type Vector3, cross, dot, unit } from '../../../src/makers/land/terrain-processes/planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../../../src/makers/land/terrain-processes/landforms/scene.ts';
import { CRAGS } from '../../../src/makers/land/terrain-processes/crags/index.ts';
import { cragPlace } from '../../../src/makers/land/terrain-processes/crags/place.ts';

const file = new URL('../../../src/makers/land/terrain-processes/views/crags.json', import.meta.url), only = process.argv.slice(2), round = (v: Vector3, n: number) => v.map(x => +x.toFixed(n));
const NAMES: Record<string, string> = { lake: 'Mountain lake', valley: 'Glacial valley', limestone: 'Wall of limestone', granite: 'Wall of granite', sandstone: 'Wall of red sandstone', schist: 'Wall of folded schist', basalt: 'Wall of basalt columns' };
const views = new Map((JSON.parse(readFileSync(file, 'utf8')) as { id: string }[]).map(v => [v.id, v]));
for (const id of CRAGS) {
  if (only.length && !only.includes(id)) continue;
  const t = performance.now(), name = `crag-${id}`, q = cragPlace(name), s = q.scene, X = s.eye[0] / q.R, Y = s.eye[1] / q.R, up = unit([0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - X * X - Y * Y) + EAST[i]! * X + NORTH[i]! * Y) as Vector3);
  const east = unit(cross(cross(up, EAST), up)), north = cross(up, east), way = (v: readonly number[]): Vector3 => unit([0, 1, 2].map(i => east[i]! * v[0]! + north[i]! * v[1]! + up[i]! * v[2]!) as Vector3), fwd = way(s.fwd);
  views.set(name, { id: name, name: NAMES[id], made: { site: name, radiusM: q.R, gravity: 9.82, air: 'earth', ...(q.lift ? { wet: true } : {}) }, eye: round(up.map(x => x * (q.R + s.eye[2] + q.lift)) as Vector3, 3), fwd: round(fwd, 9), up: round(unit([0, 1, 2].map(i => up[i]! - dot(up, fwd) * fwd[i]!) as Vector3), 9), sun: round(way(s.sun), 9), fov: +(2 * Math.atan(Math.tan(s.across / 2) * 0.625) * 180 / Math.PI).toFixed(3) } as { id: string });
  console.log(id, ((performance.now() - t) / 1e3).toFixed(1), 's; eye over the ground', (s.eye[2] - (q.height(s.eye[0], s.eye[1], 0.01) - q.lift)).toFixed(2), 'm');
  writeFileSync(file, `[\n${[...views.values()].map(v => '  ' + JSON.stringify(v)).join(',\n')}\n]\n`);
}
