/** The hole's disc by its core's own march, with the eye and the axes the engine's layer would use: node look.mjs OUT WIDTH ABOVE DISTANCE FOV [eye]. Writes light in three bands, or as an eye sees it in linear screen colours, and the share let through. */
import fs from 'node:fs';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/milky-way';
import { bodyFrame } from '../../src/engine/body/frame';
import type { Bands } from '../../src/core/bands';
import { gravityM, makeTables, useCore } from '../../src/kinds/black-hole/index';
import { eyeOf } from '../../src/engine/body/disc-view';
import type { V3 } from '../../src/core/sunlight';
import { fedHole, systemFrames } from '../../src/engine/body/scene';
import { flightFrames } from '../../src/universe/scene-frames';
import { place } from '../../tests/body/poses';

const [out, width, above, far, fov, eye] = process.argv.slice(2) as [string, string, string, string, string, string?], w = +width, h = Math.round(w * .5625), a = +above * Math.PI / 180;
const s = fedHole(), hole = s.spheres[0]!.hole!, rg = gravityM(hole.disc.massSun), bands: Bands = { channels: [[[.62, 1]], [[.54, 1]], [[.45, 1]]], z: 0 }, to: V3 = [Math.cos(a), 0, Math.sin(a)];
const camera = Object.assign(defaultCamera(w, h), place(s, K, to.map(x => x * +far * rg) as V3, to.map(x => -x) as V3, [0, 0, 1], +fov)) as CameraState, f = bodyFrame(s, camera, flightFrames(K, systemFrames(s)), bands);
const e = eyeOf(f.eyeKm[0]!, [0, 1, 2].map(i => f.view(hole.axes.slice(3 * i, 3 * i + 3))), rg / 1e3), b = fs.readFileSync(new URL('src/kinds/black-hole/hole-disc.wasm', 'file://' + process.cwd() + '/'));
useCore(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
const made = await makeTables(hole.disc), light = new Float32Array(4 * w * h); made.bands(eye ? null : bands);
for (let y = 0; y < h; y++) {
  // Two rays a pixel, set apart as the layer sets them.
  const rays: number[] = [];
  for (let x = 0; x < w; x++) for (const [i, j] of [[0, 0], [.2549, .0698]] as const) { const X = (x + .5 + i - w / 2) / f.focal, Y = (h / 2 - y - .5 + j) / f.focal, d = [0, 1, 2].map(k => e.fwd[k]! + X * e.right[k]! + Y * e.up[k]!), l = Math.hypot(...d); rays.push(...e.eye, ...d.map(v => v / l), 1e5); }
  const o = made.look(rays, .35, .2, false, .7 / f.focal); for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) light[4 * (y * w + x) + c] = (o[8 * x + c]! + o[8 * x + 4 + c]!) / 2;
}
fs.writeFileSync(out, light); console.log(w, h, f.focal);
