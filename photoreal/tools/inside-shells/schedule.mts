// What the shells' schedule marches, frame by frame, without a GPU: node schedule.mjs (see run below). Prints for each leg the share of frames
// with entering rays, the part of the picture they are, and shell texels a frame in whole pictures.
import { CLOSURE_DEFAULTS } from '../../src/photometric/volume/closure';
import { ClosureShells, type ShellHost } from '../../src/photometric/volume/shells';
import { cameraFocalPx, cameraRotationMatrix, cameraFrame, mat3ToQuat, type CameraState } from '../../src/rosse-core/camera';
import { sunPose } from '../../src/photometric/milky-way';
const g = globalThis as any; g.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8, COPY_SRC: 4, STORAGE: 128 }; g.GPUTextureUsage ??= { STORAGE_BINDING: 8, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 };
const pass: any = new Proxy({}, { get: () => () => undefined }), size = (d: any) => ({ width: d.size[0], height: d.size[1], depthOrArrayLayers: d.size[2] ?? 1, createView: () => ({}), destroy() { } });
const dev: any = { features: new Set(), createBuffer: (d: any) => ({ size: d.size, destroy() { } }), createTexture: size, createSampler: () => ({}), createShaderModule: () => ({}), createBindGroup: () => ({}), createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }), queue: { writeBuffer() { } } };
const tex = size({ size: [48, 30, 128] }), planes = [tex, tex, tex]; let area = 0;
const host: any = { code: '', marchBg: () => ({}), froxelBg: () => ({}), froxelPipe: {}, march: (_p: any, _b: any, _y: number, rows: number, width: number) => { area += rows * width; }, mean: planes, half: planes, depth: tex, frameFroxel: tex, frameFroxelBg: {}, frameObs: {}, froxelTile: 32, jitter: () => [0, 0, 0] };
const s: any = new ClosureShells(dev, 1512, 945, host as ShellHost, { ...CLOSURE_DEFAULTS, inside: true, ...JSON.parse(process.env.OPT ?? '{}') });
if (!process.env.FLAT) s.discs = [{ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] }];
const enc: any = { beginComputePass: () => pass, copyBufferToTexture() { }, copyTextureToTexture() { } }, F = 1512 * 945;
const base = { zoom: 1, paDeg: 0, inclDeg: 0, azDeg: 0, panGal: [0, 0, 0], ...sunPose(0, 0, 40), width: 3024, height: 1890 } as unknown as CameraState;
const legs: number[][] = JSON.parse(process.env.LEGS ?? '[[60,1],[40,1,7.8],[40,1,40],[40,1],[30,1,40],[30,0.05],[60,1]]'), v = +(process.env.V ?? 0.000667); let y = 0, turn = 0;
// Part of the picture whose far ends the copies do not hold.
const open = (c: CameraState, from: number) => { const r = cameraRotationMatrix(c), f = cameraFocalPx(c), e = cameraFrame(c).eye; let n = 0; const X = 40, Y = 25;
  for (let a = 0; a < X; a++) for (let b = 0; b < Y; b++) { const ax = ((a + .5) / X - .5) * c.width / f, ay = ((b + .5) / Y - .5) * c.height / f, d = [0, 1, 2].map(i => r[i]! * ax + r[3 + i]! * ay - r[6 + i]!), l = Math.hypot(...d);
    if (s.shells.slice(from).some((h: any) => { const p = h.front.camera, m = cameraRotationMatrix(p), k = cameraFocalPx(p) * h.front.scale, q = cameraFrame(p).eye; return [h.radius, 1e6].some(R => { const u = d.map((x, i) => x * R / l + e[i]! - q[i]!), dot = (o: number) => u[0]! * m[o]! + u[1]! * m[o + 1]! + u[2]! * m[o + 2]!, z = -dot(6); return z <= 0 || Math.abs(k * dot(0) / z) > c.width / 2 - 4 || Math.abs(k * dot(3) / z) > c.height / 2 - 4; }); })) n++; }
  return n / X / Y; };
if (process.env.PLAN) { const go = s.start.bind(s); s.start = (j: number, c: any, n: number, ...a: any[]) => { console.log(`frame ${s.clock} shell ${j} in ${n}`); go(j, c, n, ...a); }; }
for (const [n, speed, px = 0] of legs) { const O: number[] = [], L: number[] = [], G: number[] = [], A: number[] = [], N: number[] = []; let whole = 0;
  for (let i = 0; i < n!; i++) { y += speed! * v; const c = { ...structuredClone(base), flyPos: process.env.AHEAD ? [base.flyPos![0] - y, base.flyPos![1], base.flyPos![2]] : [base.flyPos![0], base.flyPos![1] + y, base.flyPos![2]] } as CameraState; turn += px / cameraFocalPx(c);
    const m = cameraRotationMatrix(c), C = Math.cos(turn), S = Math.sin(turn), R = new Float64Array(9); for (let k = 0; k < 3; k++) { R[k] = C * m[k]! + S * m[6 + k]!; R[3 + k] = m[3 + k]!; R[6 + k] = C * m[6 + k]! - S * m[k]!; } c.flyQuat = mat3ToQuat(R as any) as any;
    area = 0; const f0 = s.stats.fills, say = process.env.AGES ? s.shells.map((h: any) => h.front.camera ? (100 * Math.hypot(...cameraFrame(h.front.camera).eye.map((e: number, k: number) => e - cameraFrame(c).eye[k]!)) / h.radius).toFixed(0) : '-').join(' ') : ''; if (say) console.log(`frame ${s.clock + 1} speed ${speed} drift % of the radius: ${say}`);
    const ok = s.frame(enc, c, new Float32Array(80), 'k', {}); L.push(s.load); if (ok) G.push(Math.max(...s.shells.slice(s.stats.first).map((h: any) => s.age(h.front, c, h.radius, 0.3) * s.travel * 100))); if (!ok) { whole++; O.push(1); A.push(0); continue; } const fill = s.stats.fills - f0; O.push(fill ? Math.max(0.001, open(c, s.stats.first)) : 0); A.push(area / F - 1 - fill); N.push(s.stats.first); }
  console.log(`${speed} speed, ${px} px turn: whole ${whole}, first ${s.stats.first}, scale ${s.scale.toFixed(2)}, copies made in ${s.shells.map((x: any) => x.slices)}`); console.log('  open %', O.map(x => Math.ceil(100 * x)).join(' ')); console.log('  first ', N.join(' ')); console.log('  load  ', L.map(x => x.toFixed(1)).join(' ')); console.log('  age % ', G.map(x => x.toFixed(0)).join(' ')); console.log('  texels', A.map(x => x.toFixed(1)).join(' ')); }
