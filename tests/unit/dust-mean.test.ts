import { expect, it } from 'vitest';
import { DustVolume } from '../../src/engine/volume/dust-volume';

// Record the actual bindings and encoded work across two row submits.
// A frame-zero layer cache must capture the tent, not the raw march.
it('publishes the first tent directly and keeps the right layer across phases', () => {
  const dust = new DustVolume();
  const tex = (name: string) => ({ createView: () => name });
  const plane = (name: string) => [0, 1, 2].map(i => tex(name + i));
  // half and mean: layers of one array each (dust-volume.ts Plane).
  const layers = (name: string) => [0, 1, 2].map(i => ({ texture: tex(name + 0), origin: [0, 0, i], view: name + i }));
  const half = layers('half'), mean = layers('mean');
  const trace: string[] = [];
  const enc = {
    beginComputePass: () => ({
      setPipeline() {}, dispatchWorkgroups() {}, end() {},
      setBindGroup(index: number, bg: Record<number, string>) {
        if (index === 0) trace.push(bg[12] ? bg[27] + '>' + bg[12] : bg[0] + '>' + bg[3]);
      },
    }),
    copyTextureToTexture(src: { texture: ReturnType<typeof tex>; view?: string }, dst: typeof src) {
      const named = (x: typeof src) => x.view ?? x.texture.createView();
      trace.push(named(src) + '>' + named(dst));
    },
  };
  Object.assign(dust, {
    device: { createBindGroup: ({ entries }: GPUBindGroupDescriptor) =>
      Object.fromEntries(Array.from(entries, e => [e.binding, e.resource])) },
    spatialPipe: { getBindGroupLayout() {} }, vt: { bindGroup() {}, lightFrame() {}, eyeLight: tex('light') },
    half, mean, starMap: tex('star'), starLayers: tex('layers'),
    regionTex: tex('regions'), regionLayout: {},
    accBufs: [{}, {}, {}], bandCount: 2, bandHeight: 2, halfW: 4, halfH: 4,
    bandBgs: { get: () => ({}) }, kept: new Map([[0, { tex: plane('saved') }]]),
  });
  const b = {} as GPUBuffer;
  dust.bind(b, b, b, b, b, b, {} as GPUTextureView, {} as GPUSampler);
  const volume = dust as unknown as {
    lastFrame: number;
    encodeUnits(e: typeof enc, groups: [number, number][]): void;
    keep(e: typeof enc, layer: number, key: string, frames: number): void;
  };
  function phase(j: number) {
    volume.lastFrame = j;
    volume.encodeUnits(enc, [[j, 0]]);
    volume.encodeUnits(enc, [[j, 1]]);
    volume.keep(enc, 0, 'layer', j + 1);
    return trace.splice(0);
  }
  const saved = (src: string) => [0, 1, 2].map(i => src + i + '>saved' + i);
  expect(phase(0)).toEqual(['half0>mean0', 'half0>mean0', 'mean0>half0', ...saved('half')]);
  expect(phase(1)).toEqual(['half0>mean0', 'half0>mean0', 'mean0>half0', ...saved('mean')]);
  expect(phase(2)).toEqual(['mean0>half0', 'mean0>half0',
    'half0>mean0', 'half1>mean1', 'half2>mean2', 'mean0>half0', ...saved('mean')]);
});

it('uploads a leading weight that goes dark while the shadow grows', () => {
  const dust = new DustVolume();
  dust.noteStellarWeights(Float32Array.of(1, 1), 2);
  expect(dust.noteStellarWeights(Float32Array.of(0, 1, 0), 3)).toEqual({ first: 0, end: 3 });
  expect(dust.noteStellarWeights(Float32Array.of(0, 1, 0, 0, 0), 5)).toEqual({ first: 3, end: 5 });
});

it('mirrors the uploaded weight span through shrink, regrowth and a shifted view', () => {
  const dust = new DustVolume();
  const w = Float32Array.of(9, 1, 0, 0, 1, 1).subarray(1);
  expect(dust.noteStellarWeights(w, 5)).toEqual({ first: 0, end: 5 });
  w.set([.5, 1, 0], 1);
  expect(dust.noteStellarWeights(w, 5)).toEqual({ first: 1, end: 4 });
  expect(dust.noteStellarWeights(w, 5)).toEqual({ first: 5, end: 0 });
  expect(dust.noteStellarWeights(w, 2)).toEqual({ first: 2, end: 0 });
  expect(dust.noteStellarWeights(w, 5)).toEqual({ first: 2, end: 5 });
  w[0] = 0;
  expect(dust.noteStellarWeights(w, 5)).toEqual({ first: 0, end: 1 });
});
