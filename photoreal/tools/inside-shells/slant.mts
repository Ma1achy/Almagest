// How often the slant correction of a copy (dust-shells.wgsl, sh_slant) reaches either end of what it may be, by view and speed, and how
// far the free ratio was from it there: with the scheduler's own copies and the reader's law, no graphics chip.
import { CLOSURE_DEFAULTS } from '../../src/photometric/volume/closure';
import { ClosureShells, type ShellHost } from '../../src/photometric/volume/shells';
import { layerHeights } from '../../src/photometric/volume/layer-heights';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { PRESETS } from '../../src/photometric/procedural';
import { MILKY_WAY_FREE, MILKY_WAY_STRUCTURE } from '../../src/photometric/milky-way';
import { cameraFocalPx, cameraRotationMatrix, cameraFrame, type CameraState } from '../../src/rosse-core/camera';
import { origin, trajectory } from '../../tests/motion-paths';
const g = globalThis as any; g.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8, COPY_SRC: 4, STORAGE: 128 }; g.GPUTextureUsage ??= { STORAGE_BINDING: 8, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 };
const pass: any = new Proxy({}, { get: () => () => undefined }), size = (d: any) => ({ width: d.size[0], height: d.size[1], depthOrArrayLayers: d.size[2] ?? 1, createView: () => ({}), destroy() { } });
const dev: any = { features: new Set(), createBuffer: (d: any) => ({ size: d.size, destroy() { } }), createTexture: size, createSampler: () => ({}), createShaderModule: () => ({}), createBindGroup: () => ({}), createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }), queue: { writeBuffer() { } } };
const tex = size({ size: [48, 30, 128] }), planes = [tex, tex, tex];
const host: any = { code: '', marchBg: () => ({}), froxelBg: () => ({}), froxelPipe: {}, march() { }, mean: planes, half: planes, depth: tex, frameFroxel: tex, frameFroxelBg: {}, frameObs: {}, froxelTile: 32, jitter: () => [0, 0, 0] };
const enc: any = { beginComputePass: () => pass, copyBufferToTexture() { }, copyTextureToTexture() { } };
type V = number[]; const dot = (a: V, b: V) => a.reduce((s, x, i) => s + x * b[i]!, 0), exit = (o: V, d: V, R: number) => { const b = dot(o, d), c = dot(o, o); return Math.max(0, -b + Math.sqrt(Math.max(0, b * b - c + R * R))); };
const slab = (z: number, up: number, len: number, h: number) => { const k = 0.906899682 / h; if (Math.abs(k * up * len) < 1e-6) return len / Math.cosh(k * z) ** 2; return (Math.tanh(k * (z + up * len)) - Math.tanh(k * z)) / (k * up); };
const LOW = 0.5, HIGH = 2, params = { ...PRESETS.spiral, ...MILKY_WAY_STRUCTURE, ...MILKY_WAY_FREE } as any, disc: any = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0], heights: layerHeights(buildGalaxyStructureContext(params)) };
console.log('% of all rays, each counted once a shell: at 0.5 | at 2 | the same counted by column (what is seen of them) | free ratio, farthest | shells they are in. s: where the dust is taken to be, as a part of the way through the shell');
for (const [view, rate] of [['sun', 0], ['sun', 1], ['sun', 6], ['arm', 0], ['arm', 1], ['arm', 6], ['disc', 0], ['disc', 0.035], ['disc', 0.3], ['disc', 1]] as [string, number][]) for (const mostTravel of [0.28, 0.14]) for (const part of [0.1, 0.5]) {
  const from = { ...origin(view, params), width: 3024, height: 1890 } as CameraState, path = trajectory(view, from).map(x => ({ ...x.pose, width: 3024, height: 1890 }) as any);
  const pose = (t: number) => { const i = Math.min(Math.floor(t), 178), f = t - i, a = path[i], b = path[i + 1]; return { ...structuredClone(a), flyPos: a.flyPos.map((x: number, k: number) => x + f * (b.flyPos[k] - x)) }; };
  const s: any = new ClosureShells(dev, 1512, 945, host as ShellHost, { ...CLOSURE_DEFAULTS, inside: true, mostTravel }); s.discs = [disc];
  // seen: a copy shows its rays only from its own eye; all counts weigh dust and stars apart.
  const n = [[0, 0, 0], [0, 0, 0]], w = [[0, 0, 0], [0, 0, 0]], far = [[1, 1], [1, 1]], where = [new Set<number>(), new Set<number>()]; let frames = 0;
  for (let i = 0; i < 150; i++) {
    const c = pose(5 + i * rate), t = 5 + i * rate; if (t > 178) break;
    const ok = s.frame(enc, c, new Float32Array(80), 'k', {} as any); if (!ok || i < 60 && rate < 1) continue; frames++;
    const m = cameraRotationMatrix(c), eye = [...cameraFrame(c).eye], focal = cameraFocalPx(c), tall = disc.heights(Math.hypot(eye[0]!, eye[1]!)) as V, live = s.shells.slice(s.stats.first);
    const off = live.map((h: any) => { const e = cameraFrame(h.front.camera).eye; return eye.map((x, k) => x - e[k]!); });
    for (let y = 0; y < 47; y++) for (let x = 0; x < 24; x++) {
      const u = ((x + .5) / 24 - .5) * 3024 / focal, v = ((y + .5) / 47 - .5) * 1890 / focal, l = 1 / Math.hypot(u, v, 1), d = [0, 1, 2].map(k => (m[k]! * u + m[3 + k]! * v - m[6 + k]!) * l);
      live.forEach((h: any, j: number) => {
        const R = h.radius, next = live[j + 1], s0 = exit(off[j], d, R), s1 = next ? Math.max(s0, exit(off[j + 1], d, next.radius)) : s0 + 14 * R; if (s1 <= s0) return;
        const to = off[j].map((a: number, k: number) => a + d[k]! * (s0 + part * ((next ? s1 : 3 * R) - s0))), len = Math.hypot(...to), q = to.map((a: number) => a / len);
        const end = next ? Math.max(R, exit(off[j + 1].map((a: number, k: number) => a - off[j][k]), q, next.radius)) : 15 * R;
        tall.forEach((H, a) => {
          const here = slab(eye[2]! + d[2]! * s0, d[2]!, s1 - s0, H), there = slab(eye[2]! - off[j][2] + q[2]! * R, q[2]!, end - R, H), r = (here + .02 * H) / (there + .02 * H), at = r <= LOW ? 0 : r >= HIGH ? 1 : -1;
          n[a]![2]!++; w[a]![2]! += here; if (at >= 0) { n[a]![at]!++; w[a]![at]! += here; where[a]!.add(+(R * 4.727).toFixed(2)); }
          far[a]![0] = Math.min(far[a]![0]!, r); far[a]![1] = Math.max(far[a]![1]!, r);
        });
      });
    }
  }
  const pc = (a: V, i: number) => (100 * a[i]! / Math.max(a[2]!, 1e-9)).toFixed(3);
  console.log([`${view} ${rate}, limit ${mostTravel}, s ${part}, ${frames} frames`, ...['dust', 'stars'].map((k, a) => `${k} ${pc(n[a]!, 0)} | ${pc(n[a]!, 1)} | ${pc(w[a]!, 0)}, ${pc(w[a]!, 1)} | ${far[a]!.map(x => x.toFixed(2)).join('-')} | ${[...where[a]!].join(' ')}`)].join(' || '));
}
