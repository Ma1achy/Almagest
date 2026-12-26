/** Writes the old pictures' cameras of the fire landforms (src/makers/land/landforms-fire/shots.ts) into src/makers/land/views-fire.json, where each stands on its solved ground. Some minutes. node --experimental-strip-types tools/land-makers/fire-views.ts [names] */
import { readFileSync, writeFileSync } from 'node:fs';
import { type V3, cross, dot, unit } from '../../src/makers/land/planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../../src/makers/land/landforms/scene.ts';
import { firePlace } from '../../src/makers/land/landforms-fire/place.ts';
import { SHOTS } from '../../src/makers/land/landforms-fire/shots.ts';

const file = new URL('../../src/makers/land/views-fire.json', import.meta.url), only = process.argv.slice(2), round = (v: V3, n: number) => v.map(x => +x.toFixed(n));
const NAMES: Record<string, string> = { strato: 'Stratovolcano', cinder: 'Cinder cone', 'caldera-lake': 'Caldera lake', helens: 'Volcano opened by a landslide', shield: 'Shield volcano', maar: 'Maar', causeway: 'Basalt columns by the sea', neck: 'Volcanic neck', granite: 'Granite domes', traps: 'Stepped lava plateau', spring: 'Hot spring', terraces: 'Sinter terraces', olympus: 'Giant shield, thin air', pancakes: 'Pancake domes', patera: 'Lava crater on a sulphur moon', 'ice-mount': 'Ice volcano', stripes: 'Cracks in an ice moon', triton: 'Nitrogen frost plain', island: 'Volcanic island', 'hot-caldera': 'Caldera with hot springs', spine: 'Lava dome with a spine', smoker: 'Sea-floor chimneys', tuff: 'Tuff cone', sill: 'Sill', layered: 'Layered intrusion', atoll: 'Atoll', chain: 'Island chain', fissure: 'Row of craters', geyser: 'Geyser basin', solfatara: 'Mud pots', tube: 'Lava tube with a fallen roof', corona: 'Corona', tessera: 'Tessera', eruption: 'Stratovolcano, the ground of the eruption' };
const views = new Map((JSON.parse(readFileSync(file, 'utf8')) as { id: string }[]).map(v => [v.id, v]));
for (const [id, o] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(id)) continue;
  const t = performance.now(), q = firePlace(`fire-${id}`), { eye: E, at: T } = q.stand, X = E[0]! / q.R, Y = E[1]! / q.R, up = unit([0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - X * X - Y * Y) + EAST[i]! * X + NORTH[i]! * Y) as V3);
  // The old plane touches the world under the eye: its east and north are taken level there.
  const east = unit(cross(cross(up, EAST), up)), north = cross(up, east), way = (v: readonly number[]): V3 => unit([0, 1, 2].map(i => east[i]! * v[0]! + north[i]! * v[1]! + up[i]! * v[2]!) as V3), fwd = way([T[0]! - E[0]!, T[1]! - E[1]!, T[2]! - E[2]!]), el = o.sun * Math.PI / 180;
  const flux = o.flux ?? 1361, T0 = o.tstar ?? 5772, star = flux === 1361 && T0 === 5772 ? {} : { star: { T: T0, flux, radius: +(0.00465 * Math.sqrt(flux / 1361) * (5772 / T0) ** 2).toPrecision(4) } }, air = !o.air ? 'earth' : o.air.ray === 0 ? undefined : 'mars', name = `fire-${id}`, high = q.height(E[0]!, E[1]!, 0.05) - q.lift;
  if (E[2]! < high + 0.3) console.log(`${name}: its eye was ${(high - E[2]!).toFixed(1)} m under what the finest page shows`);
  views.set(name, { id: name, name: NAMES[id.replace(/-(air|ground|summit|wide|scarp)$/, '')] ?? id, made: { site: name, radiusM: q.R, gravity: +(3.986e14 / 6.371e6 ** 2 * q.R / 6.371e6).toFixed(2), ...star, ...(air ? { air } : {}), ...(q.wet && air === 'earth' ? { wet: true } : {}), ...(q.hot ? { hot: true } : {}) },
    eye: round(up.map(x => x * (q.R + E[2]! + q.lift)) as V3, 3), fwd: round(fwd, 9), up: round(unit([0, 1, 2].map(i => up[i]! - dot(up, fwd) * fwd[i]!) as V3), 9), sun: round(way([Math.cos(el) * Math.sin(o.az), Math.cos(el) * Math.cos(o.az), Math.sin(el)]), 9), fov: o.fov,
    ...(o.disc ? { behind: { way: round(way(o.disc.dir), 9), rad: o.disc.r, ...(o.disc.r > 0.05 ? { giant: true } : {}) } } : {}) } as { id: string });
  console.log(id, ((performance.now() - t) / 1e3).toFixed(1), 's', q.wet ? 'wet' : '', q.hot ? 'hot' : '');
  writeFileSync(file, `[\n${[...views.values()].map(v => '  ' + JSON.stringify(v)).join(',\n')}\n]\n`);
}
