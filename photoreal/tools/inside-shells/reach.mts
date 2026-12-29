import { CLOSURE_DEFAULTS } from '../../src/photometric/volume/closure';
import { ClosureShells, type ShellHost } from '../../src/photometric/volume/shells';
import { cameraFocalPx, cameraRotationMatrix, cameraFrame, mat3ToQuat, type CameraState } from '../../src/rosse-core/camera';
import { sunPose } from '../../src/photometric/milky-way';
const g = globalThis as any; g.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8, COPY_SRC: 4, STORAGE: 128 }; g.GPUTextureUsage ??= { STORAGE_BINDING: 8, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 };
const pass: any = new Proxy({}, { get: () => () => undefined }), size = (d: any) => ({ width: d.size[0], height: d.size[1], depthOrArrayLayers: d.size[2] ?? 1, createView: () => ({}), destroy() { } });
const dev: any = { features: new Set(), createBuffer: (d: any) => ({ size: d.size, destroy() { } }), createTexture: size, createSampler: () => ({}), createShaderModule: () => ({}), createBindGroup: () => ({}), createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }), queue: { writeBuffer() { } } };
const tex = size({ size: [48, 30, 128] }), planes = [tex, tex, tex]; let area = 0;
const host: any = { code: '', marchBg: () => ({}), froxelBg: () => ({}), froxelPipe: {}, march: (_p: any, _b: any, _y: number, rows: number, width: number) => { area += rows * width; }, mean: planes, half: planes, depth: tex, frameFroxel: tex, frameFroxelBg: {}, frameObs: {}, froxelTile: 32, jitter: () => [0, 0, 0] };
const make = (opt: any): any => new ClosureShells(dev, 1512, 945, host as ShellHost, { ...CLOSURE_DEFAULTS, inside: true, maxTravel: .042, shellLife: 256, ...opt });
const enc: any = { beginComputePass: () => pass, copyBufferToTexture() { }, copyTextureToTexture() { } }, F = 1512 * 945;
const base = { zoom: 1, paDeg: 0, inclDeg: 0, azDeg: 0, panGal: [0, 0, 0], ...sunPose(0, 0, 40), width: 3024, height: 1890 } as unknown as CameraState;
import { rowCosts } from '../../src/photometric/volume/shells';
const discs = [{ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] }] as any, KPC = 4.72727;
console.log('speed pc/frame | shells, limit | live to kpc | live cost | refresh, mean and p95 | all | against today\'s whole march | worst drift % | px at a near cloud. Costs: units of ROW_COST (fitted to refill times)');
for (const pc of [3.15, 18.9, 45, 90]) for (const n of [6, 8]) for (const mostTravel of [.28, .14, .07]) {
  const s = make({ shells: n, mostTravel }); s.discs = discs; const first: number[] = [], load: number[] = [], live: number[] = [], drift: number[] = []; let whole = 0; let c0: any;
  for (let i = 0; i < 700; i++) {
    const m = cameraRotationMatrix(base), w = i * pc / 1000 / KPC, c = { ...structuredClone(base), flyPos: base.flyPos!.map((x: number, k: number) => k === 0 ? x - (w % .3) : x) } as any; // a line toward the centre, begun anew every 1.4 kpc
    if (w % .3 < (i ? (w - pc / 1000 / KPC) % .3 : 0)) { s.reset(); s.discs = discs; }
    const ok = s.frame({ beginComputePass: () => pass, copyBufferToTexture() { }, copyTextureToTexture() { } } as any, c, new Float32Array(80), 'k', {} as any); c0 = c;
    if (w % .3 < .15 && pc > 40 && w % .3 < 12 * pc / 1000 / KPC || i < 40) continue;
    if (!ok) { whole++; continue; }
    const f = s.stats.first, e = cameraFrame(c).eye; first.push(f); load.push(s.load); live.push(rowCosts(c, 1, 1e-4, s.shells[f].radius, discs).at(-1)!);
    drift.push(Math.max(...s.shells.slice(f).map((h: any) => Math.hypot(...cameraFrame(h.front.camera).eye.map((x: number, k: number) => x - e[k]!)) / h.radius)));
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, p = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))]!, all = rowCosts(c0, 1, 1e-4, 12, discs).at(-1)!, F = p(first, .5), d = p(drift, .95);
  console.log(`${pc} | ${n}, ${mostTravel} | ${(s.shells[F].radius * KPC).toFixed(2)} | ${mean(live).toFixed(1)} | ${mean(load).toFixed(1)}, ${p(load, .95).toFixed(1)} | ${(mean(live) + mean(load)).toFixed(1)} | ${((mean(live) + mean(load)) / all).toFixed(2)} | ${(100 * d).toFixed(0)} | ${(d * cameraFocalPx(c0)).toFixed(0)}${whole ? ` | whole marches ${whole}` : ''}`);
}
