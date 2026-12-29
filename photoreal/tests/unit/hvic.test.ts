import { expect, test } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import src from '../../src/shaders/photometric/volume/hvic.wgsl?raw';
import {
  Hvic, HV_BYTES, HV_GATHER_SLICE, HV_LUT_N, HV_PROBES, HV_RANGES_OFFSET, HV_RECORD_BYTES,
  HV_SIDE, HV_SOURCES, HV_SOURCES_OFFSET, HV_STRIDE,
} from '../../src/photometric/volume/hvic';
import type { VtTree } from '../../src/photometric/volume/tree';

test('double-buffered directional channel and staging agree with host allocation under 40 MB', () => {
  const reflection = new WgslReflect(src);
  const order = reflection.structs.find(s => s.name === 'HvOrder')!;
  const buffer = reflection.structs.find(s => s.name === 'HvData')!;
  expect(order.size).toBe(32);
  expect(buffer.size).toBe(HV_BYTES);
  expect(HV_PROBES).toBe(HV_SIDE * HV_SIDE * 6);
  expect(HV_STRIDE).toBe(15);
  expect(buffer.members.find(m => m.name === 'ranges')!.offset).toBe(HV_RANGES_OFFSET);
  expect(buffer.members.find(m => m.name === 'sources')!.offset).toBe(HV_SOURCES_OFFSET);
  expect(buffer.members.find(m => m.name === 'lut')!.size).toBe(2 * HV_LUT_N * 16);
  expect(buffer.members.find(m => m.name === 'roots')).toBeUndefined();
  expect(buffer.members.find(m => m.name === 'records')!.offset).toBe(HV_BYTES - 2 * 4 * HV_RECORD_BYTES);
  expect(HV_BYTES + 384).toBeLessThan(40_000_000);
});

test('RGB998E6 shared-exponent packing preserves wide dynamic range and sub-percent accuracy', () => {
  const encode = (r: number, g: number, b: number) => {
    const m = Math.max(r, g, b);
    if (m <= 1e-18) return 0;
    const e = Math.max(0, Math.min(63, Math.ceil(Math.log2(m)) + 20));
    const sc = 2 ** (20 - e);
    const ri = Math.max(0, Math.min(511, Math.round(r * 511 * sc)));
    const gi = Math.max(0, Math.min(511, Math.round(g * 511 * sc)));
    const bi = Math.max(0, Math.min(255, Math.round(b * 255 * sc)));
    return (ri | (gi << 9) | (bi << 18) | (e << 26)) >>> 0;
  };
  const decode = (u: number): [number, number, number] => {
    if (u === 0) return [0, 0, 0];
    const sc = 2 ** ((u >>> 26) - 20);
    return [((u & 511) / 511) * sc, (((u >>> 9) & 511) / 511) * sc, (((u >>> 18) & 255) / 255) * sc];
  };
  for (const [r, g, b] of [[1e-5, 2e-5, 3e-5], [0.05, 0.12, 0.08], [42.5, 19.3, 105.7], [1.5e5, 8.2e4, 3.1e4]] as const) {
    const [rr, gg, bb] = decode(encode(r, g, b));
    expect(Math.abs(rr - r) / r).toBeLessThan(0.004);
    expect(Math.abs(gg - g) / g).toBeLessThan(0.004);
    expect(Math.abs(bb - b) / b).toBeLessThan(0.008);
  }
});

test('stretched-z stellar grid has exact 1/128 midplane spacing and round-trips every slice', () => {
  const starZ = (iz: number): [number, number] => {
    const s = iz >= 16 ? 1 : -1;
    const b = iz >= 16 ? iz - 16 : 15 - iz;
    if (b < 8) return [s * (b + 0.5) / 128, 1 / 128];
    if (b < 12) return [s * (0.0625 + (b - 8 + 0.5) / 64), 1 / 64];
    return [s * (0.125 + (b - 12 + 0.5) / 32), 1 / 32];
  };
  const starIz = (z: number): number => {
    const az = Math.abs(z);
    const b = az < 0.0625 ? Math.min(7, Math.floor(az * 128))
      : az < 0.125 ? 8 + Math.min(3, Math.floor((az - 0.0625) * 64))
      : 12 + Math.min(3, Math.floor((az - 0.125) * 32));
    return z >= 0 ? 16 + b : 15 - b;
  };
  let totalThickness = 0;
  for (let iz = 0; iz < 32; iz++) {
    const [z, dz] = starZ(iz);
    expect(starIz(z)).toBe(iz);
    totalThickness += dz;
  }
  expect(totalThickness).toBeCloseTo(0.5, 12);
});

test('cap response has unit angular mean including the point limit', () => {
  for (const g of [0, .44194, .52523, .56566, .8]) {
    for (const a of [0, .125, .5, .875, 1]) {
      let mean = 0, first = 0;
      const count = 8192;
      for (let i = 0; i < count; i++) {
        const u = (i + .5) * 2 / count - 1;
        let p = 1, q = u, s = 1, t = a, y = 1, gl = g;
        if (a === 1) y = (1 - g * g) / (1 + g * g - 2 * g * u) ** 1.5;
        else for (let l = 1; l <= 32; l++) {
          const next = ((2 * l + 1) * u * q - l * p) / (l + 1);
          const edge = ((2 * l + 1) * a * t - l * s) / (l + 1);
          y += gl * q * (s - edge) / (1 - a);
          p = q; q = next; s = t; t = edge; gl *= g;
        }
        mean += y / count;
        first += u * y / count;
      }
      expect(mean).toBeCloseTo(1, 4);
      expect(first).toBeCloseTo(g * (1 + a) / 2, 4);
    }
  }
});

test('four positive ordinates preserve vertical flux and intercept oblique chords', () => {
  const mu = [.069431844, .330009478, .669990522, .930568156];
  const weights = [.173927423, .326072577, .326072577, .173927423];
  for (let degree = 0; degree <= 7; degree++) {
    const sum = mu.reduce((acc, m, i) => acc + weights[i]! * m ** degree, 0);
    expect(sum).toBeCloseTo(1 / (degree + 1), 8);
  }
  const hit = (m: number) => -Math.expm1(-.3 / m);
  let truth = 0;
  for (let i = 0; i < 65536; i++) truth += hit((i + .5) / 65536) / 65536;
  const integral = mu.reduce((x, m, i) => x + weights[i]! * hit(m), 0);
  expect(Math.abs(truth - integral)).toBeLessThan(.004);
});

test('80x80 receiver lattice is continuous, covers the Sun at uniform 0.05 pitch, and is exactly invertible', () => {
  const axis = (i: number) => {
    const q = i - 39.5;
    return q * 0.05 + Math.sign(q) * Math.max(0, Math.abs(q) - 35.5) * (0.35625 - 0.05);
  };
  const index = (p: number) => {
    const u = Math.min(Math.abs(p) * 20, 35.5) + Math.max(0, Math.abs(p) - 1.775) / 0.35625;
    return 39.5 + Math.sign(p) * u;
  };
  for (let i = 0; i <= 79; i += 0.25) expect(index(axis(i))).toBeCloseTo(i, 10);
  expect(Math.abs(axis(75))).toBeGreaterThan(1.735); // Sun at 1.7346 inside uniform central grid
});

test('HVIC v4 is enabled by default in production with ?hvic=0 opt-out', async () => {
  const { DustVolume } = await import('../../src/photometric/dust-volume');
  const dv = new DustVolume();
  expect(dv.directional).toBe(true);
});

function mockHvicDevice() {
  const events: { kind: 'write' | 'submit'; offset?: number; u32?: Uint32Array; label?: string }[] = [];
  const device = {
    createBuffer: (desc: GPUBufferDescriptor) => ({ size: desc.size, destroy: () => {} }),
    createPipelineLayout: () => ({}),
    createComputePipeline: (desc: GPUComputePipelineDescriptor) => ({ label: desc.label }),
    createCommandEncoder: (desc?: GPUObjectDescriptorBase) => ({
      label: desc?.label ?? '',
      beginComputePass: () => ({
        setBindGroup: () => {},
        setPipeline: () => {},
        dispatchWorkgroups: () => {},
        end: () => {},
      }),
      finish: () => ({ label: desc?.label ?? '' }),
    }),
    queue: {
      writeBuffer: (_buf: GPUBuffer, offset: number, data: ArrayBufferView) => {
        const copy = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
        events.push({ kind: 'write', offset, u32: copy });
      },
      submit: (cmds: { label?: string }[]) => {
        events.push({ kind: 'submit', label: cmds[0]?.label });
      },
      onSubmittedWorkDone: () => Promise.resolve(),
    },
  } as unknown as GPUDevice;
  return { device, events };
}

test('solveAll writes strictly into the inactive bank with one submit per slice header and supports mid-solve cancellation', async () => {
  (globalThis as Record<string, unknown>).GPUBufferUsage ??= { STORAGE: 0x80, COPY_DST: 8, COPY_SRC: 4 };
  const { device, events } = mockHvicDevice();
  const hvic = new Hvic(device, {} as GPUShaderModule, []);
  const makeTree = (systems: number) => ({
    roots: Array.from({ length: systems }, (_, i) => ({ first: i * 8, dims: [2, 2, 2], lo: [0, 0, 0], level: 0 })),
  }) as unknown as VtTree;
  const pkt = [0.1, 0.2, 0.0, 0.01, 0, 1, 0, 0];

  // 1) Initial solve (activeBank = NONE -> solves into bank 0)
  events.length = 0;
  const treeA = makeTree(1);
  const bankA = await hvic.solveAll(
    { tree: treeA, packets: [[pkt]], key: 'A' },
    () => [{}, {}] as [GPUBindGroup, GPUBindGroup],
  );
  expect(bankA).toBe(0);
  // Active bank is NOT flipped until activate() is called atomically with scene commit.
  expect(hvic.activeBankIndex).toBe(0xffffffff);
  expect(hvic.pending).toBe(false);

  // Verify every slice header write (offset 0) is followed by a submit before the next header write.
  let pendingHeader = false;
  let submitCount = 0;
  for (const e of events) {
    if (e.kind === 'write' && e.offset === 0) {
      expect(pendingHeader).toBe(false);
      expect(e.u32![0]).toBe(0xffffffff); // activeBank untouched
      expect(e.u32![4]).toBe(0);          // buildBank = 0
      pendingHeader = true;
    } else if (e.kind === 'submit') {
      expect(pendingHeader).toBe(true);
      pendingHeader = false;
      submitCount++;
    }
  }
  expect(pendingHeader).toBe(false);
  // 1 lut + 1 grid+outer + ceil(38400/6400)=6 gather + 1 ms+pack = 9 submits for 1 galaxy
  expect(submitCount).toBe(1 + 1 + Math.ceil(HV_PROBES / HV_GATHER_SLICE) + 1);
  // Ranges and sources went strictly to bank 0 offsets.
  expect(events.some(e => e.kind === 'write' && e.offset === HV_RANGES_OFFSET)).toBe(true);
  expect(events.some(e => e.kind === 'write' && e.offset === HV_SOURCES_OFFSET)).toBe(true);

  hvic.activate({ tree: treeA, key: 'A' }, 'bands0', bankA!);
  expect(hvic.activeBankIndex).toBe(0);
  expect(hvic.pending).toBe(false);
  expect(hvic.matches(treeA, 'A|bands0')).toBe(true);
  expect(hvic.matches(treeA, 'A|bands1')).toBe(false);

  // 2) Second solve while bank 0 is active -> writes strictly to bank 1, never touches bank 0.
  events.length = 0;
  const treeB = makeTree(2);
  const bankB = await hvic.solveAll(
    { tree: treeB, packets: [[pkt], [pkt]], key: 'B' },
    () => [{}, {}] as [GPUBindGroup, GPUBindGroup],
  );
  expect(bankB).toBe(1);
  expect(hvic.activeBankIndex).toBe(0); // still 0 until activate()
  expect(events.some(e => e.kind === 'write' && e.offset === HV_RANGES_OFFSET)).toBe(false);
  expect(events.some(e => e.kind === 'write' && e.offset === HV_SOURCES_OFFSET)).toBe(false);
  expect(events.some(e => e.kind === 'write' && e.offset === HV_RANGES_OFFSET + 64)).toBe(true);
  expect(events.some(e => e.kind === 'write' && e.offset === HV_SOURCES_OFFSET + HV_SOURCES * 32)).toBe(true);
  for (const e of events) {
    if (e.kind === 'write' && e.offset === 0) {
      expect(e.u32![0]).toBe(0); // activeBank stays 0 on every slice!
      expect(e.u32![4]).toBe(1); // buildBank is strictly 1!
    }
  }

  // 3) Mid-solve cancellation aborts cleanly and leaves activeBank = 0 untouched.
  let checks = 0;
  const cancelledBank = await hvic.solveAll(
    { tree: makeTree(3), packets: [[pkt], [pkt], [pkt]], key: 'C' },
    () => [{}, {}] as [GPUBindGroup, GPUBindGroup],
    { cancelled: () => ++checks >= 3 },
  );
  expect(cancelledBank).toBeNull();
  expect(hvic.activeBankIndex).toBe(0);
  expect(hvic.pending).toBe(false);
  expect(hvic.matches(treeA, 'A|bands0')).toBe(true);
});
