/** Writes the old pictures' cameras of cloud/planet-lava on the ground (src/makers/land/terrain-processes/lava-places/shots.ts) into src/makers/land/terrain-processes/views/lava.json. A minute or two. node --experimental-strip-types tools/build/land-views/lava-views.ts [names] */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { type Vector3, cross, dot, unit } from '../../../src/makers/land/terrain-processes/planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../../../src/makers/land/terrain-processes/landforms/scene.ts';
import { lavaPlace } from '../../../src/makers/land/terrain-processes/lava-places/place.ts';
import { SHOTS } from '../../../src/makers/land/terrain-processes/lava-places/shots.ts';

const file = new URL('../../../src/makers/land/terrain-processes/views/lava.json', import.meta.url), only = process.argv.slice(2), round = (v: Vector3, n: number) => v.map(x => +x.toFixed(n));
const views = new Map((existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as { id: string }[] : []).map(v => [v.id, v]));
for (const [id, o] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(id)) continue;
  const t = performance.now(), q = lavaPlace(`lava-${id}`), { eye: E, at: T } = q.scene.stand, X = E[0]! / q.R, Y = E[1]! / q.R, up = unit([0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - X * X - Y * Y) + EAST[i]! * X + NORTH[i]! * Y) as Vector3);
  const east = unit(cross(cross(up, EAST), up)), north = cross(up, east), way = (v: readonly number[]): Vector3 => unit([0, 1, 2].map(i => east[i]! * v[0]! + north[i]! * v[1]! + up[i]! * v[2]!) as Vector3), fwd = way([T[0]! - E[0]!, T[1]! - E[1]!, T[2]! - E[2]!]), el = (o.sun ?? -50) * Math.PI / 180, az = o.sunAz ?? 0, name = `lava-${id}`;
  views.set(name, { id: name, name: o.name, made: { site: name, radiusM: q.R, gravity: 9.86, air: 'earth', hot: true },
    eye: round(up.map(x => x * (q.R + E[2]!)) as Vector3, 3), fwd: round(fwd, 9), up: round(unit([0, 1, 2].map(i => up[i]! - dot(up, fwd) * fwd[i]!) as Vector3), 9), sun: round(way([Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el)]), 9), fov: o.fov } as { id: string });
  console.log(id, ((performance.now() - t) / 1e3).toFixed(1), 's; eye', E.map(x => x.toFixed(1)).join(' '), 'over', (E[2]! - q.height(E[0]!, E[1]!, 0.05)).toFixed(2), 'm; lights', q.scene.lights.length / 10, 'clots', q.scene.clots.length / 10, 'bolts', (q.scene.bolts?.length ?? 0) / 10);
  writeFileSync(file, `[\n${[...views.values()].map(v => '  ' + JSON.stringify(v)).join(',\n')}\n]\n`);
}
