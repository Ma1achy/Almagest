/** Pulsar nebulae by the formula of tools/objects/nebula-physics/ref/net.py: its random draws come from the old program (net.json), all else is worked out here and on the card. */
import data from './net.json';
import buildSrc from '../../shaders/photometric/study/net-build.wgsl?raw';
import { power } from './debris';
import type { StudyBuild, V3 } from './types';

export const NET_BUILD_WGSL = buildSrc;
/** Directions of the old pictures' map. */
export const NET_N = 1800;
export type NetName = keyof typeof data;
/** net(): spacings of the cells, length of the fingers over the radius, lateness. */
export function netShape(o: { count: number; split: number; age: number }) {
  const a = Math.sqrt(4 * Math.PI / o.count), g = Math.min(1, Math.max(0, o.age));
  return { a, b: a / Math.sqrt(o.split), full: 0.34 * Math.min(1, (1 - Math.exp(-2.6 * g)) / 0.92), late: Math.max(0, Math.min(1, (o.age - 0.5) / 0.5)) };
}
/**
 * The light of a pulsar's wind in its nebula (cloud/compact-look-4: compact-look/web.py, `crab_light` and `crab_xray`): 1.3e36 erg/s of visible light over a radius of 1.7 pc, .38 of it in the lines of the threads, and 4e37 erg/s
 * from .1 to 30 keV, as the Crab's. The study's `fill`, `ring` and `skin` in visible light are 1, 2.4 and .22, in X-rays .03, 16 and 0; WHOLE: what each adds up to over the sky at 1, by its own program.
 * Its spectrum: light a frequency falls as nu^-.2 fresh and nu^-.8 aged, over what the study coloured by hand.
 */
const VISIBLE = 1.3e36 * (1 - .38), HARD = 4e37, WHOLE = { fill: .593, ring: .0246, skin: .0533 } as const, SHOCK = .082, AXIS: V3 = [-.33879, -.10941, -.93448];
function wind(brightness: number, pcPerUnit: number): StudyBuild['channels'] {
  const unit = brightness * pcPerUnit ** 2, seen = (at: [number, number][]) => at.reduce((s, [um, e]) => s + (um > .39 && um < .7 ? e : 0), 0), soft = VISIBLE / (WHOLE.fill + 2.4 * WHOLE.ring + .22 * WHOLE.skin) / unit, hard = HARD / (.03 * WHOLE.fill + 16 * WHOLE.ring) / unit;
  const make = (name: string, slope: number, low: number, high: number) => {
    const a = power(slope, 30, .1), b = power(-.1, 1.24e-2, 4.1e-5), A = low * soft / seen(a), B = high * hard, all = A + B;
    return { name, at: [...a.map(([um, e]) => [um, e * A / all] as [number, number]), ...(B ? b : []).map(([um, e]) => [um, e * B / all] as [number, number])], strength: all };
  };
  return [make('Wind, aged', .2, 1, 0), make('Wind, fresh', .8, 1, .03), make('Shock ring, torus and jets', .8, 2.4, 16)];
}
/** `glow`: with the light of the pulsar's wind. */
export function net(name: NetName, glow = false): StudyBuild {
  const o = data[name], s = netShape(o);
  const brightness = 6e34 / o.level, pcPerUnit = 1.7;
  return { kind: 'net', seed: 0, steps: 128, reach: 1.45 * Math.sqrt(1.35), pcPerUnit, brightness, own: Float32Array.of(s.a, s.b, s.full, s.late, 0, 0, 1, o.stretch, ...glow ? [1, 1, SHOCK, 12, ...AXIS, 0] : []),
    channels: [{ name: 'Low ions', at: [[.6583, .35], [.6548, .12], [.6563, .28], [.6716, .12], [.6731, .13]], strength: 1 }, { name: 'High ions', at: [[.5007, .749], [.4959, .251]], strength: 1 }, ...glow ? wind(brightness, pcPerUnit) : []],
    view: o.view as V3, up: o.up as V3, right: o.right as V3, half: o.half, net: name };
}

export async function makeNet(device: GPUDevice, name: NetName, n = NET_N): Promise<GPUTexture> {
  const o = data[name], s = netShape(o), C = GPUShaderStage.COMPUTE, U = GPUBufferUsage, module = device.createShaderModule({ code: buildSrc, label: 'pulsar nebula, its map' });
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: C, buffer: { type: 'storage' } }] });
  const pipe = await device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module, entryPoint: 'maps' } });
  const J = 128, side = n + 2, stride = Math.ceil(side / 32) * 32, seeds = Float32Array.from([...o.big, ...o.small, ...o.waves]);
  const list = device.createBuffer({ size: seeds.byteLength, usage: U.STORAGE | U.COPY_DST }), cells = device.createBuffer({ size: 16 * stride * J, usage: U.STORAGE | U.COPY_SRC }), job = device.createBuffer({ size: 48, usage: U.UNIFORM | U.COPY_DST });
  device.queue.writeBuffer(list, 0, seeds);
  const map = device.createTexture({ label: 'pulsar nebula', size: [side, side, 2], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  const group = device.createBindGroup({ layout, entries: [job, list, cells].map((buffer, binding) => ({ binding, resource: { buffer } })) });
  for (let y = 0; y < side; y += J) {
    const rows = Math.min(J, side - y), w = new Uint32Array(12); w.set([n, o.count, o.count * o.split, y]); new Float32Array(w.buffer).set([s.a, s.b, s.full, 0.06], 4); w[8] = rows; w[9] = stride; device.queue.writeBuffer(job, 0, w);
    const e = device.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, group); p.dispatchWorkgroups(Math.ceil(side / 8), Math.ceil(rows / 8)); p.end();
    e.copyBufferToTexture({ buffer: cells, bytesPerRow: 8 * stride, rowsPerImage: rows }, { texture: map, origin: [0, y, 0] }, [side, rows, 2]);
    device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone();
  }
  for (const b of [list, cells, job]) b.destroy();
  return map;
}
