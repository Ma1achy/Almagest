/** Writes the old pictures' cameras of the land kinds and of the rock look (src/makers/land/land-kinds, rock-look) into src/makers/land/views-kinds.json, where each stands on its ground. node --experimental-strip-types tools/land-makers/kind-views.ts [names] */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { type V3, cross, dot, unit } from '../../src/makers/land/planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../../src/makers/land/landforms/scene.ts';
import { LAND_KINDS, landKind } from '../../src/makers/land/land-kinds/place.ts';

const file = new URL('../../src/makers/land/views-kinds.json', import.meta.url), only = process.argv.slice(2), round = (v: V3, n: number) => v.map(x => +x.toFixed(n)), D = Math.PI / 180;
/** Same place under another sky or in a clip, and the sample balls: not places. */
const LEFT = /-over$|^rock-(clip-|balls)|^rock-(slot-canyon|sea-cliff|causeway)$/, plain = (id: string) => { const s = id.replace(/^(kind|rock)-(m-|w-)?/, '').replace(/-/g, ' '); return s[0]!.toUpperCase() + s.slice(1); };
/** Worlds in the sky (makers/land/land-kinds/lands/worlds.ts, ball): azimuth and height, and half their width, degrees. */
const BEHIND: Record<string, readonly [number, number, number]> = { 'kind-w-europa-ridges': [70, 6.5, 5.9], 'kind-w-enceladus-stripes': [112, 9, 14], 'kind-w-io-sulphur': [66, 9, 9.6], 'kind-w-triton-cantaloupe': [70, 14, 3.9] };
/** Sunlight there, W m-2: the old pictures were metered by their own light. */
const FLUX: Record<string, number> = { mars: 589, europa: 50.3, io: 50.3, enceladus: 14.8, titan: 14.8, triton: 1.5, pluto: 0.9 };
const views = new Map((existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as { id: string }[] : []).map(v => [v.id, v]));
for (const id of LAND_KINDS) {
  if (LEFT.test(id) || only.length && !only.includes(id)) continue;
  const t = performance.now(), q = landKind(id), L = q.land, c = L.cam, X = c.x / q.R, Y = c.y / q.R, up = unit([0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - X * X - Y * Y) + EAST[i]! * X + NORTH[i]! * Y) as V3), east = unit(cross(cross(up, EAST), up)), north = cross(up, east);
  const way = (az: number, el: number): V3 => unit([0, 1, 2].map(i => (east[i]! * Math.cos(az * D) + north[i]! * Math.sin(az * D)) * Math.cos(el * D) + up[i]! * Math.sin(el * D)) as V3), fwd = way(c.yaw, c.pitch), ground = q.height(c.x, c.y, Math.max(q.c0, 0.02)), W = L.W ?? 1600, H = L.H ?? 900;
  const flux = Object.entries(FLUX).find(([k]) => id.includes(k))?.[1] ?? 1361, T = id === 'kind-biomes-red-star' ? 3200 : 5772, star = flux === 1361 && T === 5772 ? {} : { star: { T, flux, radius: +(0.00465 * Math.sqrt(flux / 1361) * (5772 / T) ** 2).toPrecision(4) } };
  const air = L.sky.kind === 'none' ? undefined : L.sky.air?.base === 'mars' ? 'mars' : id.includes('titan') ? 'titan' : L.sky.kind === 'glow' ? 'thick' : (L.sky.air?.mie ?? 0) > 8e-6 ? 'dusty' : 'earth', b = BEHIND[id], second = L.sky.suns?.[0];
  views.set(id, { id, name: plain(id), made: { site: id, radiusM: q.R, gravity: +(id.includes('-w-') ? { 1561: 1.31, 252: 0.113, 1822: 1.8, 2575: 1.352, 1353: 0.78, 1188: 0.62, 6052: 8.87, 3390: 3.71 }[Math.round(q.R / 1e3)] ?? 9.81 : 9.81), ...star, ...(air ? { air } : {}), ...(L.water ? { wet: true } : {}), ...(L.own ? { hot: true } : {}) },
    eye: round(up.map(x => x * (q.R + ground + c.up)) as V3, 4), fwd: round(fwd, 9), up: round(unit([0, 1, 2].map(i => up[i]! - dot(up, fwd) * fwd[i]!) as V3), 9), sun: round(way(L.sun[1], L.sun[0]), 9), fov: +(2 * Math.atan(Math.tan(c.fov * D / 2) * H / W) / D).toFixed(4),
    ...(b ? { behind: { way: round(way(b[0], b[1]), 9), rad: +(b[2] * D).toFixed(5), ...(id.includes('triton') || id.includes('enceladus') || id.includes('europa') || id.includes('-io-') ? { giant: true } : {}) } } : {}),
    ...(second ? { second: { way: round(way(second.az, second.el), 9), rad: second.size ?? 0.00465, share: second.power } } : {}) } as { id: string });
  console.log(id, ((performance.now() - t) / 1e3).toFixed(1), 's', air ?? 'no air', L.water ? 'wet' : '', 'ground', ground.toFixed(2));
  writeFileSync(file, `[\n${[...views.values()].map(v => '  ' + JSON.stringify(v)).join(',\n')}\n]\n`);
}
