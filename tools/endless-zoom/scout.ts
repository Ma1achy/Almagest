/** Small pictures of the regions seen from home: npx vite-node tools/endless-zoom/scout.ts GALAXY OUT region... (one-world's `scout` looks from places near them) */
import { mkdirSync, readFileSync } from 'node:fs';
import { galaxy, type V3 } from '../objects/one-world/galaxy';
import { writeShot, lookAt, type Region } from '../objects/one-world/shots';
import { galaxyFrame } from '../objects/one-world/address';
import { at } from '../../src/core/camera/frames';
const HERE: V3 = [1.4622566805003276, -0.706309622416897, -0.02692161409492662];
const [dir, out, ...ids] = process.argv.slice(2).filter(x => !x.endsWith('scout.ts')) as string[], g = galaxy(4711), b = readFileSync(`${dir}/tables.f32`), tables = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), regions = JSON.parse(readFileSync(`${dir}/regions.json`, 'utf8')) as Region[];
mkdirSync(out!, { recursive: true });
for (const i of ids) { const r = regions[+i]!, d = r.centre.map((x, k) => x - HERE[k]!) as V3, D = Math.hypot(...d) * g.pc; writeShot(g, tables, regions, { name: `r${i}`, eye: at(galaxyFrame(g), HERE), ...lookAt(d, [0, 0, 1]), fov: 3.2 * r.radius / D, size: [256, 144], sub: 1, spp: 1, mag: 6 }, out!); }
