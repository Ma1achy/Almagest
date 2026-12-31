import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { seaCore } from '../../../src/makers/land/sea/core';
import { lacePyramid } from '../../../src/makers/land/sea/lace';
import { unit, scale, add, sub, dot, cross, len, type Vector3 } from '../../../src/core/math/vec';
import { FlatScene, WATER_VERTEX_WORDS } from '../../../src/engine/render/debug-picture/scene';
import { cornerWaves, pageWaves, waterFaces } from '../../../src/engine/render/waters/record';
import { waterTile } from '../../../src/engine/render/waters/tile';
import { designNamed } from '../../../src/session/worlds/design/index';
import { designWaters } from '../../../src/session/worlds/design/waters';
import { CONE_XYZ } from '../../../src/core/physics/light/filters/cones';
import { texelM, CELLS } from '../../../src/core/math/geometry/cube';
import shots from '../../../src/session/flight/shots.json';
it('dump', async () => {
  const name = process.env.SHOT!, W = +(process.env.WIDE ?? 480), H = W * 9 / 16 | 0, shot = (shots as any)[name];
  const design = designNamed(shot.address.split('>')[0])! as any, got = await designWaters({ address: design.address, moment: 0n } as any, design, design.body) as any; if (!got.ok) throw Error(JSON.stringify(got.error));
  const eye = shot.eye.worldM as Vector3, fwd = unit(shot.eye.direction), upCam = unit(shot.eye.up), right = unit(cross(fwd, upCam)), down = scale(cross(right, fwd), -1);
  const R = 6371000, up = unit(eye), ahead = unit(sub(fwd, scale(up, dot(fwd, up)))), side = cross(ahead, up), sun = shot.lighting.sunDirection as Vector3;
  const lightAt: any = () => ({ ok: true, value: { directNmgy: [100, 100, 100], sun, angularRadiusRad: 0.00465, shadow: 0, skyNmgy: [16, 18, 26], beamNmgy: [100, 100, 100] } });
  const scene = new FlatScene(), t0 = Date.now(); let tiles = 0, bubbles: number | undefined; const known = new Map(), tables = new Map(), tableOf = (w: any) => { const t = tables.get(w.rows) ?? scene.waveTable(w.rows); tables.set(w.rows, t); return t; };
  const at = (a: number, s: number) => scale(unit(add(scale(up, R), add(scale(ahead, a), scale(side, s)))), R);
  // rows of tiles that grow with their distance, sharing their corners
  for (let near = -12, size = 12; near < 60000; near += size, size = Math.max(12, 0.25 * near)) {
    const half = Math.ceil((0.62 * (near + size) + 12) / size);
    for (let k = -half; k < half; k++) {
      const pointsM: Vector3[] = []; for (let y = 0; y <= 4; y++) for (let x = 0; x <= 4; x++) pointsM.push(add(at(near + y / 4 * size, (k + x / 4) * size), scale(up, 0)));
      let level = 0; while (texelM(R, level) * CELLS / 4 > size / 4) level++;
      const bed = pointsM.map(p => scale(unit(p), R - 140));
      const page: any = { tile: { face: 0, level, i: 0, j: 0 }, radiusM: R, pointsM: bed, names: [], shares: new Float32Array() };
      const tile = waterTile(page, got.value, lightAt) as any; if (!tile.ok) throw Error(JSON.stringify(tile.error));
      const waves = pageWaves(got.value, 0n, tile.value) as any; if (!waves.ok) throw Error(JSON.stringify(waves.error));
      (globalThis as any).rip = waves.value.ripples.rows;
      const local = near < 250 ? cornerWaves(got.value, tile.value, waves.value, known) as any : undefined, table = tableOf(waves.value);
      waterFaces(tile.value, tile.value.pointsM, waves.value, table, bubbles ??= scene.waveTable(waves.value.bubbles), (a, b, c) => { for (const v of [a, b, c]) scene.waterVertex(0, v.pointM, v.words); }, local?.value.map((w: any) => ({ waves: w, table: tableOf(w) })));
      tiles++;
    }
  }
  const rip = (globalThis as any).rip as Float32Array;
  const lace = lacePyramid(seaCore.ask(c => c) as any); const laceData = seaCore.ask(core => lacePyramid(core).data) as Float32Array; void lace;
  const corners = scene.water.floats.slice(0, scene.water.count * scene.water.stride), modes = scene.waves.floats.slice(0, scene.waves.count * 4);
  const pad = (n: number) => Math.ceil(n / 4) * 4, store = new Float32Array(pad(corners.length) + pad(modes.length) + pad(rip.length) + pad(laceData.length));
  const at1 = pad(corners.length), at2 = at1 + pad(modes.length), at3 = at2 + pad(rip.length); store.set(corners, 0); store.set(modes, at1); store.set(rip, at2); store.set(laceData, at3);
  // hits
  const fov = shot.lensDeg * Math.PI / 180, focal = H / 2 / Math.tan(fov / 2), grid = new Float32Array(5 * 4 * W * H), stride = WATER_VERTEX_WORDS, n = scene.water.count / 3, depth = new Float64Array(W * H).fill(1e30);
  const P = (i: number): Vector3 => sub([0, 1, 2].map(k => corners[i * stride + k]! + corners[i * stride + 4 + k]!) as Vector3, eye);
  const ray = (x: number, y: number) => unit(add(add(scale(right, (x + 0.5 - W / 2) / focal), scale(down, (y + 0.5 - H / 2) / focal)), fwd));
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [P(3 * t), P(3 * t + 1), P(3 * t + 2)], zs = [a, b, c].map(p => dot(p, fwd)); let x0 = 0, x1 = W - 1, y0 = 0, y1 = H - 1;
    if (Math.max(...zs) <= 0) continue;
    if (Math.min(...zs) > 0.05) { const xs = [a, b, c].map((p, i) => W / 2 + dot(p, right) / zs[i]! * focal), ys = [a, b, c].map((p, i) => H / 2 + dot(p, down) / zs[i]! * focal); x0 = Math.max(0, Math.floor(Math.min(...xs)) - 1); x1 = Math.min(W - 1, Math.ceil(Math.max(...xs)) + 1); y0 = Math.max(0, Math.floor(Math.min(...ys)) - 1); y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)) + 1); }
    const e1 = sub(b, a), e2 = sub(c, a);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = ray(x, y), p = cross(d, e2), det = dot(e1, p); if (Math.abs(det) < 1e-12) continue; const s = scale(a, -1), u = dot(s, p) / det; if (u < 0 || u > 1) continue; const q = cross(s, e1), v = dot(d, q) / det; if (v < 0 || u + v > 1) continue; const z = dot(e2, q) / det; const o = y * W + x; if (z <= 0 || z >= depth[o]!) continue; depth[o] = z; grid[20 * o + 11] = u; grid[20 * o + 15] = v; grid[20 * o + 19] = -(t + 1); }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = ray(x, y), b = dot(eye, d), q = b * b - (dot(eye, eye) - (R - 140) ** 2), o = y * W + x; grid[20 * o] = q > 0 && b < 0 ? -b - Math.sqrt(q) : 0; if (grid[20 * o]! > 0) for (const k of [8, 9, 10]) { grid[20 * o + k] = 1; grid[20 * o + 4 + k] = 5; } }
  const f = eye.map(Math.fround) as unknown as Vector3, prim = new Float32Array(20), pu = new Uint32Array(prim.buffer); prim[4] = 1; pu[5] = 0; prim.set([1, 1, 1, n], 8); pu.set([0, at1 / 4, at2 / 4, at3 / 4], 12);
  const view = new Float32Array(24); view.set([...f, 0, ...eye.map((x, i) => x - f[i]!), 0, ...right, focal, ...down, 1, ...scale(fwd, -1), 0, 0, 0, 0, 0]);
  const dir = '/tmp/work/bench/'; for (const [k, d] of Object.entries({ store, grid, prim, view })) writeFileSync(dir + k + '.bin', new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
  writeFileSync(dir + 'about.json', JSON.stringify({ W, H, focal, sun, up, xyz: CONE_XYZ, name })); console.log('BENCH', name, tiles, 'tiles', n, 'triangles', scene.waves.count, 'rows', (store.byteLength / 1e6).toFixed(0) + 'MB', Date.now() - t0 + 'ms', 'wet pixels', grid.filter((x, i) => i % 20 === 19 && x < 0).length);
}, 300000);
