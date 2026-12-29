// The average by layers, whole and from few rays, over a scene known in closed form: lanes of dust before a sheet of light, and small bright
// knots before that sheet, at a depth of their own (rays.mjs). The engine's passes; only the march is made up.
import { cameraFrame, mat3ToQuat, type CameraState } from '../../src/core/camera';
import { DustLayers, LAYER_EDGES, layerJitter, layerPipes } from '../../src/photometric/reconstruct/layers';
import { viewPose } from '../../src/photometric/reconstruct/motion';
import { BLOCK, raysAtRest, raysInMotion, slideOf } from '../../src/photometric/reconstruct/rays';
import { writeObsCamera } from '../../src/photometric/volume/closure';

export interface Options { w: number; h: number; one: number; spare: number; moving: number; still: number; sideways: number; forward: number; turn: number; grain: number; code: { layers: string; rays: string }; keep: number[] }
const LANES = .22, KNOTS = .55, SHEET = .9, K = [1.2, 1, .8] as const, WHITE = [1, .9, .7] as const, LIGHT = 2 ** -8;
const wave = (x: number, y: number, s: number) => .5 + .5 * Math.sin(x * s + 1.3 * Math.sin(y * s * .7)) * Math.cos(y * s * 1.1 + .8 * Math.sin(x * s * .6));
type V = [number, number, number];
/** Optical depth and light of three sheets along a ray from `eye`: depths, columns, light. `off`: a march's error in the lanes' column. */
function sheets(eye: V, d: V, off = 1) {
  const at = (z: number) => { const t = (z - eye[2]) / d[2]; return [t, eye[0] + t * d[0], eye[1] + t * d[1]] as const; };
  const a = at(-LANES), b = at(-KNOTS), c = at(-SHEET); let knots = 0;
  for (let k = 0; k < 16; k++) { const x = (k - 7.5) * .055, y = .1 * Math.sin(k * 2.4), s = .00035 * (1 + k % 5); knots += 10 * Math.exp(-((b[1] - x) ** 2 + (b[2] - y) ** 2) / (2 * s * s)); }
  return { t: [a[0], b[0], c[0]], tau: [off * (.05 + 1.6 * wave(a[1], a[2], 190) ** 6), 0, .25], light: [0, knots, .2 + .5 * wave(c[1] + 3, c[2], 30)] };
}
/** The picture's light, less by the slant of the ray as in the engine: what each sheet gives behind the dust before it; the last one's light lies evenly in its dust. */
const seen = (s: ReturnType<typeof sheets>, band: number, slant: number) => {
  const k = K[band]!, x = k * s.tau[2]!;
  return slant ** -3 * WHITE[band]! * Math.exp(-k * s.tau[0]!) * (s.light[1]! + s.light[2]! * (1 - Math.exp(-x)) / x);
};
const half = (x: number) => { const y = new Float32Array([Math.min(65000, x)]), b = new Uint32Array(y.buffer)[0]!; return Math.max(0, ((b >>> 23) - 112) << 10 | b >>> 13 & 1023); };
const pack = (c: readonly number[]) => {
  const m = Math.max(...c); if (!(m >= 5.9604645e-8)) return 0;
  const e = Math.min(15, Math.max(-15, Math.floor(Math.log2(m * 1.002)))), q = c.map(x => Math.min(511, Math.floor(x * 2 ** (8 - e) + .5)));
  return (q[0]! | q[1]! << 9 | q[2]! << 18 | Math.min(e + 15, 30) << 27) >>> 0;
};
export async function run(o: Options) {
  const adapter = await navigator.gpu.requestAdapter(), dev = await adapter!.requestDevice(), errors: string[] = [], T = GPUTextureUsage, { w, h } = o;
  dev.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
  const plane = (use = 0) => dev.createTexture({ size: [w, h], format: 'rgba32float', usage: T.TEXTURE_BINDING | T.STORAGE_BINDING | T.COPY_SRC | T.COPY_DST | use });
  const march = [plane(), plane(), plane()], shown = [plane(), plane(), plane()];
  const layers = new DustLayers(dev, w, h, await layerPipes(dev, o.code.layers, o.code.rays), march.map(t => t.createView()), shown.map(t => t.createView()));
  // The marched light is put into its texture by a copy through a pass: it holds no more than what the march would write.
  const put = dev.createComputePipeline({ layout: 'auto', compute: { module: dev.createShaderModule({ code: `@group(0) @binding(0) var<storage, read> from_: array<vec4u>; @group(0) @binding(1) var out: texture_storage_2d<rgba32uint, write>;
    @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { let v = from_[g.y * ${w}u + g.x]; if (g.x < ${w}u && v.x != 0xffffffffu) { textureStore(out, g.xy, v); } }` }), entryPoint: 'main' } });
  const words = dev.createBuffer({ size: 16 * w * h, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const putBg = dev.createBindGroup({ layout: put.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: words } }, { binding: 1, resource: layers.light.createView() }] });
  const pose = (x: number, z: number, yaw: number) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), q = mat3ToQuat([c, 0, s, 0, 1, 0, -s, 0, c]);
    return { inclDeg: 0, azDeg: 0, paDeg: 0, winding: 1, zoom: 1, width: 2 * w, height: 2 * h, baseScale256: 1, panGal: [0, 0, 0], mode: 'fly', flyPos: [x, 0, z], flyQuat: q, fovYDeg: 40, flyBankRad: 0, nearClip: 1e-4 } as unknown as CameraState;
  };
  const view = (camera: CameraState) => { const f = new Float32Array(80); writeObsCamera(f, camera); return { f, origin: cameraFrame(camera).origin }; };
  const shoot = ({ f, origin }: ReturnType<typeof view>, px: number, py: number, off = 1) => {
    const v = [(px - f[3]!) / f[49]!, (py - f[7]!) / f[49]!, -1], row = (i: number) => f[i]! * v[0]! + f[i + 1]! * v[1]! + f[i + 2]! * v[2]!;
    return sheets([...origin] as V, [row(12), row(16), row(20)], off);
  };
  const back = async (b: GPUBuffer) => { await b.mapAsync(GPUMapMode.READ); const x = b.getMappedRange().slice(0); b.destroy(); return x; };
  const read = async (t: GPUTexture) => {
    const row = Math.ceil(16 * w / 256) * 256, b = dev.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [w, h]); dev.queue.submit([e.finish()]);
    const all = new Float32Array(await back(b)), out = new Float32Array(4 * w * h);
    for (let y = 0; y < h; y++) out.set(all.subarray(y * row / 4, y * row / 4 + 4 * w), 4 * w * y);
    return out;
  };
  const list = async (n: number) => { const b = dev.createBuffer({ size: 4 * n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyBufferToBuffer(layers.rays.list, 0, b, 0, 4 * n); dev.queue.submit([e.finish()]); return new Uint32Array(await back(b)); };
  const noise = (seed: number, x: number, y: number) => { let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 1, 1274126177); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 2 ** 32; };
  const out: { n: number; rays: number; whole: number; light: number[]; truth: number[]; lanes: number[]; tent: number[] }[] = [];
  let x = 0, z = 0, yaw = -.5 * o.turn * o.moving, still = 0, past: CameraState | null = null;
  for (let n = 0; n < o.moving + o.still; n++) {
    const goes = n > 0 && n < o.moving;
    if (goes) { x += o.sideways; z -= o.forward; yaw += o.turn; still = 0; } else if (n) still++;
    const camera = pose(x, z, yaw), v = view(camera), j = layerJitter(n + 1), one = layers.begun && past ? raysAtRest(raysInMotion(o.one, slideOf(past, camera, LAYER_EDGES[1])), still) : 1;
    past = camera;
    // Texels without a ray keep what no picture may show.
    const p = [0, 1, 2].map(() => new Float32Array(4 * w * h).fill(1e4)), l = new Uint32Array(4 * w * h).fill(0xffffffff); let marched = 0, whole = 0;
    const texel = (tx: number, ty: number) => {
      const i = 4 * (ty * w + tx), s = shoot(v, 2 * (tx + (j[1] + noise(1, tx, ty)) % 1), 2 * (ty + (j[2] + noise(2, tx, ty)) % 1), 1 + o.grain * (2 * noise(3 + n, tx, ty) - 1)), tau = [0, 0, 0, 0], light: number[][] = [0, 0, 0, 0].map(() => [0, 0, 0]);
      const slant = Math.hypot((2 * tx + 1 - v.f[3]!) / v.f[49]!, (2 * ty + 1 - v.f[7]!) / v.f[49]!, 1);
      s.t.forEach((t, k) => { const d = t * slant, at = LAYER_EDGES.filter(e => d >= e).length; tau[at]! += s.tau[k]!; for (let b = 0; b < 3; b++) light[at]![b]! += WHITE[b]! * (k === 2 ? s.light[2]! : 0); });
      const all = tau[0]! + tau[1]! + tau[2]! + tau[3]!, near = s.t[0]!, far = s.t[2]!, knots = Array.from({ length: 8 }, (_, q) => q / 7 * all <= s.tau[0]! ? near : far);
      new Uint32Array(p[0]!.buffer).set([0, 2, 4, 6].map(k => (half(knots[k]!) | half(knots[k + 1]!) << 16) >>> 0), i);
      p[1]!.set([...WHITE.map((c, b) => c * Math.exp(-K[b]! * s.tau[0]!) * s.light[1]! * LIGHT), s.t[1]!], i); p[2]!.set(tau, i);
      l.set(light.map(c => pack(c.map(a => a * LIGHT))), i); marched++;
    };
    if (one === 1) for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) texel(tx, ty);
    else {
      const e = dev.createCommandEncoder(), rows = layers.rays.allot(e, one, o.spare); dev.queue.submit([e.finish()]);
      for (const r of await list(rows * Math.ceil(w / 16))) {
        if (r === 0xffffffff) continue;
        const cx = (r & 1023) * BLOCK[0], cy = (r >>> 10 & 4095) * BLOCK[1], sub = r >>> 22 & 7, all = (r >>> 25 & 1) === 1; whole += +all / 8;
        for (let ly = 0; ly < 2; ly++) for (let lx = 0; lx < 16; lx++) { const tx = all ? cx + (sub & 1) * 16 + lx : cx + 2 * lx + (sub & 1), ty = all ? cy + (sub >> 1) * 2 + ly : cy + 4 * ly + (sub >> 1); if (tx < w && ty < h) texel(tx, ty); }
      }
    }
    p.forEach((d, i) => dev.queue.writeTexture({ texture: march[i]! }, d, { bytesPerRow: 16 * w }, [w, h])); dev.queue.writeBuffer(words, 0, l);
    const e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(put); c.setBindGroup(0, putBg); c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); c.end();
    layers.encode(e, viewPose(camera), n === 0, 'scene', 1, K, { length: 32, slip: .6, blur: 2, one: o.one, spare: o.spare }, one); dev.queue.submit([e.finish()]);
    if (!o.keep.includes(n)) continue;
    const tilt = (px: number, py: number) => Math.hypot((px - v.f[3]!) / v.f[49]!, (py - v.f[7]!) / v.f[49]!, 1);
    const got = await read(shown[2]!), light: number[] = [], truth: number[] = [], lanes: number[] = [], tent: number[] = [], single = new Float32Array(w * h);
    for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) single[ty * w + tx] = seen(shoot(v, 2 * (tx + noise(1, tx, ty)), 2 * (ty + noise(2, tx, ty)), 1 + o.grain * (2 * noise(3, tx, ty) - 1)), 1, tilt(2 * tx + 1, 2 * ty + 1));
    for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
      let t = 0, k = 0, s = 0;
      for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { const r = shoot(v, 2 * tx + (a + .5) * .4, 2 * ty + (b + .5) * .4); t += seen(r, 1, tilt(2 * tx + 1, 2 * ty + 1)) / 25; k += r.tau[0]! / 25; }
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += (2 - Math.abs(a)) * (2 - Math.abs(b)) / 16 * single[Math.min(h - 1, Math.max(0, ty + b)) * w + Math.min(w - 1, Math.max(0, tx + a))]!;
      light.push(got[4 * (ty * w + tx) + 2]!); truth.push(t); lanes.push(k); tent.push(s);
    }
    out.push({ n, rays: marched / (w * h), whole, light, truth, lanes, tent });
  }
  return { out, errors };
}
(globalThis as Record<string, unknown>).run = run;
