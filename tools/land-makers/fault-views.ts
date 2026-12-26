/** Writes the old pictures' cameras of cloud/faults-and-fire into src/makers/land/views-faults.json. One to three minutes a scene. node --max-old-space-size=6000 --experimental-strip-types tools/land-makers/fault-views.ts [names] */
import { readFileSync, writeFileSync } from 'node:fs';
import type { V3 } from '../../src/makers/land/planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../../src/makers/land/landforms/scene.ts';
import { FAULTS, faultScene, type Fault } from '../../src/makers/land/faults/index.ts';

const file = new URL('../../src/makers/land/views-faults.json', import.meta.url), only = process.argv.slice(2), round = (v: readonly number[], n: number) => v.map(x => +x.toFixed(n));
const NAMES: Record<string, string> = { 'ridge-air': 'Spreading ridge above the sea', 'ridge-high': 'Spreading ridge above the sea', 'ridge-stand': 'Open crack in lava', 'ridge-down': 'Open crack in lava, looking in', columns: 'Cliff of columns', rope: 'Ropy lava', 'rope-close': 'Ropy lava, close', lake: 'Lake of melt', 'rift-air': 'Rift valley', scarp: 'Fault scarp', slip: 'Sideways fault', 'slip-stand': 'Sideways fault, on foot', cone: 'Steep volcano', ash: 'Volcano in eruption', neck: 'Volcanic neck', folds: 'Folded country', 'shield-rim': 'Rim of a giant shield', 'shield-space': 'Giant shield', ice: 'Crack in an ice shell', 'ice-air': 'Ridges on an ice shell', io: 'Plain on a sulphur moon', mud: 'Cracked mud', maar: 'Maar', skylight: 'Opening over a lava tube', wrinkle: 'Wrinkle ridge' };
const views = new Map((JSON.parse(readFileSync(file, 'utf8')) as { id: string }[]).map(v => [v.id, v]));
/** Worlds of planet-geology by their size (makers/land/geology/index.ts): gravity, and the air the old pictures gave them. */
const WORLDS: Record<number, { gravity: number; air?: 'earth' | 'mars' }> = { 6371000: { gravity: 9.81, air: 'earth' }, 3390000: { gravity: 3.71, air: 'mars' }, 1820000: { gravity: 1.8 }, 1560000: { gravity: 1.31 }, 2100000: { gravity: 2.6 } };
for (const id of FAULTS) {
  if (only.length && !only.includes(id)) continue;
  const t = performance.now(), s = faultScene(id as Fault), way = (v: readonly number[]): V3 => [0, 1, 2].map(i => EAST[i]! * v[0]! + NORTH[i]! * v[1]! + PLACE[i]! * v[2]!) as V3, w = WORLDS[s.R]!, name = `fault-${id}`;
  // Dry ground under the level of the sea keeps the sea away.
  views.set(name, { id: name, name: NAMES[id] ?? 'One place from orbit to a stone', made: { site: name, radiusM: s.R, ...w, ...(w.air === 'earth' && s.lowest > -1 ? { wet: true } : {}), ...(s.hot ? { hot: true } : {}) },
    eye: round(way([s.eye[0], s.eye[1], s.eye[2] + s.R]), 4), fwd: round(way(s.fwd), 9), up: round(way(s.up), 9), sun: round(way(s.sun), 9), fov: +(2 * Math.atan(s.half * 0.625) * 180 / Math.PI).toFixed(3) } as { id: string });
  console.log(id, ((performance.now() - t) / 1e3).toFixed(1), 's; lowest dry ground', s.lowest.toFixed(1), s.water ? 'water' : '', s.hot ? 'hot' : '');
  writeFileSync(file, `[\n${[...views.values()].map(v => '  ' + JSON.stringify(v)).join(',\n')}\n]\n`);
}
