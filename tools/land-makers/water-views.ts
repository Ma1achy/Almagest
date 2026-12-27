/**
 * Writes the old pictures' cameras of the water landforms (src/makers/land/landforms-water/channels/scenes.ts) into src/makers/land/views/water.json, where each stands on its made ground.
 * The rules for standing on a cover and at a brink are the old picture maker's (landforms-water/draw.ts). Makes every map: some minutes. node --experimental-strip-types tools/land-makers/water-views.ts [names]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { type V3, cross, dot, unit } from '../../src/makers/land/planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../../src/makers/land/landforms/scene.ts';
import { DRY, type Region } from '../../src/makers/land/landforms-water/region.ts';
import { waterPlace } from '../../src/makers/land/landforms-water/place.ts';
import { WATER } from '../../src/makers/land/landforms-water/channels/scenes.ts';
import type { View } from '../../src/makers/land/landforms-water/view.ts';

const file = new URL('../../src/makers/land/views/water.json', import.meta.url), only = process.argv.slice(2);
let views = JSON.parse(readFileSync(file, 'utf8')) as { id: string }[];
const NAMES: Record<string, string> = { meander: 'Winding river', braid: 'Braided river', glacier: 'Glacier', fjord: 'Fjord', snout: 'Glacier snout', karst: 'Karst towers', coast: 'Cliff coast', delta: 'Delta', arch: 'Sea arch', terraces: 'River terraces', incised: 'Cut-in river bends', travertine: 'Travertine pools', calving: 'Calving ice front', shelf: 'Ice shelf', joined: 'Joined valleys', badlands: 'Badlands', scabland: 'Flood-scoured land', marspolar: 'Layered polar ice, thin air', pluto: 'Nitrogen ice plain', frozen: 'Frozen ground', atoll: 'Atoll', barrier: 'Barrier reef', fan: 'Alluvial fans', lagoon: 'Lagoon', falls: 'Waterfall', till: 'Glacial hills', titan: 'Methane rivers', marspits: 'Pits in dry ice', canyon: 'Layered canyon' };
const round = (v: V3, n: number) => v.map(x => +x.toFixed(n));
function stand(r: Region, v: View): View {
  const n = r.n, h = (i: number) => r.rock[i]! + r.soil[i]! + r.ice[i]!;
  if (v.on) {
    const c = r.cover[v.on]!, f = r.cover.forest, w = Math.ceil(8 / r.dx); let b = 1e18, k = -1;
    for (let y = w; y < n - w; y++) for (let x = w; x < n - w; x++) {
      const i = y * n + x, d = ((x + 0.5) * r.dx - v.eye[0]) ** 2 + ((y + 0.5) * r.dx - v.eye[1]) ** 2; if (d >= b || c[i]! < 0.6 || r.water[i]! > h(i)) continue;
      if (f) { let t = 0; for (let q = -w; q <= w; q++) for (let p = -w; p <= w; p++) t = Math.max(t, f[i + q * n + p]!); if (t > 0.02) continue; }
      b = d; k = i;
    }
    if (k < 0) throw new Error(`nowhere to stand: ${v.on}`);
    v = { ...v, eye: [(k % n + 0.5) * r.dx, (((k / n) | 0) + 0.5) * r.dx, v.eye[2]] };
  }
  if (v.brink) {
    const at = (x: number, y: number) => h(Math.min(n - 1, Math.max(0, y / r.dx | 0)) * n + Math.min(n - 1, Math.max(0, x / r.dx | 0))), d = Math.hypot(v.at[0] - v.eye[0], v.at[1] - v.eye[1]), ux = (v.at[0] - v.eye[0]) / d, uy = (v.at[1] - v.eye[1]) / d;
    let t = 0; while (t < d * 0.7 && at(v.eye[0] + ux * (t + 3 * r.dx), v.eye[1] + uy * (t + 3 * r.dx)) > at(v.eye[0] + ux * t, v.eye[1] + uy * t) - 2.2 * r.dx) t += r.dx * 0.5;
    v = { ...v, eye: [v.eye[0] + ux * t, v.eye[1] + uy * t, v.eye[2]] };
  }
  return v;
}
for (const [id, s] of Object.entries(WATER)) {
  if (only.length && !only.includes(id)) continue;
  const t = performance.now(), q = waterPlace(`water-${id}`), r = q.region, half = r.n * r.dx / 2, wet = r.water.some(w => w > DRY / 2);
  const z = (x: number, y: number) => { const i = Math.max(0, Math.min(r.n - 1, Math.floor(y / r.dx))) * r.n + Math.max(0, Math.min(r.n - 1, Math.floor(x / r.dx))); return Math.max(r.rock[i]! + r.soil[i]! + r.ice[i]!, r.water[i]!); };
  for (const v0 of s.views) {
    const v = stand(r, v0), air = v.air === 'pluto' ? undefined : v.air ?? 'earth', X = (v.eye[0] - half) / r.R, Y = (v.eye[1] - half) / r.R, up = unit([0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - X * X - Y * Y) + EAST[i]! * X + NORTH[i]! * Y) as V3);
    // The old plane touches the world under the eye: its east and north are taken level there.
    const east = unit(cross(cross(up, EAST), up)), north = cross(up, east), way = (x: number, y: number, h: number): V3 => unit([0, 1, 2].map(i => east[i]! * x + north[i]! * y + up[i]! * h) as V3);
    const eye = v.eye[2] + z(v.eye[0], v.eye[1]), fwd = way(v.at[0] - v.eye[0], v.at[1] - v.eye[1], v.at[2] + z(v.at[0], v.at[1]) - eye), az = v.sun[0] / 57.29578, el = v.sun[1] / 57.29578, high = q.height(v.eye[0], v.eye[1], 0.05) - q.lift;
    const level = unit([0, 1, 2].map(i => up[i]! - dot(up, fwd) * fwd[i]!) as V3), name = `water-${id}-${v.name}`;
    if (eye < high + 0.3) console.log(`${name}: its eye was ${(high - eye).toFixed(1)} m under what the finest page shows`);
    views = views.filter(x => x.id !== name); views.push({ id: name, name: NAMES[id] ?? id, made: { site: `water-${id}`, radiusM: r.R, gravity: r.g, ...(air ? { air } : {}), ...(wet && (air === 'earth' || air === 'titan') ? { wet: true } : {}) },
      eye: round(up.map(x => x * (r.R + eye + q.lift)) as V3, 3), fwd: round(fwd, 9), up: round(level, 9), sun: round(way(Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)), 9), fov: v.fov } as { id: string });
  }
  console.log(id, ((performance.now() - t) / 1e3).toFixed(1), 's', wet ? 'wet' : 'dry');
  writeFileSync(file, `[\n${views.map(v => '  ' + JSON.stringify(v)).join(',\n')}\n]\n`);
}
