import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import abi from '../../src/shaders/photometric/generated/abi.wgsl?raw';
import types from '../../src/shaders/photometric/splat-types.wgsl?raw';
import spectraSrc from '../../src/shaders/photometric/stellar-spectra.wgsl?raw';
import { ALL_SCENARIOS } from '../../src/photometric/presets';
import { sunPose } from '../../src/photometric/milky-way';
import { FourArySplatHierarchy } from '../../src/photometric/lod-cache';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { RADIATIVE_SPLAT_3D_FLOATS as F, Word, SplatArchetype, metaArchetype, metaComponent } from '../../src/photometric/generated/abi';
import type { CameraState } from '../../src/core/camera';

// The march paints the whole galaxy with spectra summed over the weighted
// catalogue (stellar-spectra.wgsl), so refinement and culling may move light
// between records but never change a population's total.
const camera = (o: Partial<CameraState>) => ({
  inclDeg: 40, azDeg: 0, paDeg: 0, winding: 1, zoom: 1, width: 1280, height: 860, baseScale256: 58.327,
  panGal: [0, 0, 0], flyPos: [0, 0, 0], nearClip: 1.5e-4, ...o,
}) as CameraState;
const lum = (a: number) => a > 20 ? a : Math.log1p(Math.exp(a));
function catalogue(id: string) {
  const s = ALL_SCENARIOS.find(x => x.id === id)!;
  const data = generateProceduralSplats(s.params);
  const h = new FourArySplatHierarchy({ maxLevel: 4, childPoolCapacity: 32768, hashCapacity: 32768,
    maxSpawnsPerFrame: 384, rSplitPx: 26, rFadePx: 52, etaSpread: .3 });
  h.setBaseScene(data.splats, data.count, s.params.seed);
  return { data, h, weights: new Float32Array(data.count + h.childPoolCapacity) };
}

it('keeps the light of catalogue records outside the view', () => {
  const { data, h, weights } = catalogue('milky_way');
  const words = new Uint32Array(data.splats.buffer, data.splats.byteOffset);
  const total = (w: (i: number) => number) => {
    let t = 0;
    for (let i = 0; i < data.count; i++) {
      if (metaArchetype(words[i * F + Word.meta]!) >= SplatArchetype.AGN_OUTFLOW + 1) t += w(i) * lum(data.splats[i * F + Word.log_amp]!);
    }
    return t;
  };
  const all = total(() => 1);
  expect(all).toBeGreaterThan(0);
  for (const l of [0, 90, 180]) {
    const { stats } = h.update(camera(sunPose(l, 0, 40)), weights);
    if (l === 180) expect(stats.culledBricks).toBeGreaterThan(50);
    expect(total(i => weights[i]!) / all).toBeCloseTo(1, 6);
  }
});

// stellar-spectra.wgsl population() and its system test, run as shipped.
const spectra = new WgslExec(new WgslParser().parse(`
${spectraSrc.match(/fn population\(sp: RadiativeSplat3D\)[\s\S]*?\n}/)![0]
  .replace('clips[0].spheroid.w > 0.', 'false').replace(/meta_component\(sp\.meta_word\)/, 'sp.component')
  .replace(/meta_archetype\(sp\.meta_word\)/, 'sp.archetype').replace(/population_member\(sp\.meta_word\)/, 'false')}
struct RadiativeSplat3D { component: u32, archetype: u32, seed_id: u32, pad: u32 }
${abi.match(/const COMPONENT_\w+: u32 = \d+u;/g)!.join('\n')}
${types.match(/const VOLUME_\w+ = \d+u;/g)!.join('\n')}
@group(0) @binding(0) var<storage, read_write> data: array<vec4u>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = data[g.x];
  data[g.x].w = population(RadiativeSplat3D(d.x, d.y, d.z, 0u));
}`));

it('keeps every refined record in its parent population and galaxy', () => {
  for (const id of ['elliptical', 'einstein_lens', 'lens_cluster']) {
    const { data, h, weights } = catalogue(id);
    for (let k = 0; k < 8; k++) h.update(camera({ zoom: 1 + 1e-6 * k }), weights);
    const pool = (h as unknown as { cpuChildPool: Float32Array }).cpuChildPool;
    const sum = (n: number, buf: Float32Array, w: (i: number) => number, into: Map<string, number>) => {
      const u = new Uint32Array(buf.buffer, buf.byteOffset), at: number[] = [];
      for (let i = 0; i < n; i++) if (w(i) > 0) at.push(i);
      const rows = new Uint32Array(4 * at.length);
      at.forEach((i, k) => rows.set([metaComponent(u[i * F + Word.meta]!), metaArchetype(u[i * F + Word.meta]!), u[i * F + Word.seed_id]!, 0], 4 * k));
      if (at.length) spectra.dispatchWorkgroups('main', at.length, { 0: [rows] });
      at.forEach((i, k) => {
        const key = `${rows[4 * k + 3]}/${rows[4 * k + 2]! >>> 24}`;
        into.set(key, (into.get(key) ?? 0) + w(i) * lum(buf[i * F + Word.log_amp]!));
      });
    };
    const roots = new Map<string, number>(), refined = new Map<string, number>();
    sum(data.count, data.splats, () => 1, roots);
    sum(data.count, data.splats, i => weights[i]!, refined);
    sum(h.childPoolCapacity, pool, i => weights[data.count + i]!, refined);
    expect(weights.subarray(data.count).some(w => w > 0)).toBe(true);
    expect([...refined.keys()].sort()).toEqual([...roots.keys()].sort());
    for (const [key, l] of roots) expect(refined.get(key)! / l, `${id} ${key}`).toBeCloseTo(1, 4);
  }
});
