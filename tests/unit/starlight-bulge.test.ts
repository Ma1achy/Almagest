// The table of light on dust is gathered from a grid (starlight-fill.wgsl bake). It must hold the whole of a small
// bulge and a narrow bar: a cusp that falls between the grid's samples lights the dust round it too little.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { findScenario, withGenerator } from '../../src/photometric/presets';
import { STELLAR_PATTERN_FLOATS, stellarPattern } from '../../src/photometric/stellar-volume';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import common from '../../src/shaders/photometric/dust-volume-common.wgsl?raw';
import field from '../../src/shaders/photometric/stellar-field.wgsl?raw';
import fill from '../../src/shaders/photometric/volume/starlight-fill.wgsl?raw';

it('keeps the light of a compact bulge and of a bar on the grid the rays read', () => {
  const height = fill.match(/fn sfb_height[^\n]*\n/)![0], numbers = fill.match(/const SFB(_\w+)?: \w+ = [^\n]*\n/g)!.join('');
  const code = new WgslParser().parse(`
    ${common.slice(0, common.indexOf('fn dv_index'))}
    var<private> stellar_sys: u32;
    @group(0) @binding(0) var<uniform> clips: array<DustClip,4>;
    @group(0) @binding(1) var<storage, read_write> data: array<vec4f>;
    ${field.match(/const SECH2[^\n]*\n/)?.[0] ?? ''}
    ${field.match(/const LENS_AREA[^\n]*\n/)![0]}
    ${field.match(/fn accepted_look\([^\n]*\n/)![0]}
    ${field.match(/fn al_placed\([^\n]*\n/)![0]}
    fn al_bar(p: vec3f, dz: f32) -> f32 { return 0.0; }  // the slender bar of the accepted Milky Way has tests of its own
    ${field.match(/fn sheet\([\s\S]*?\n}/)![0]}
    ${field.slice(field.indexOf('fn bulge_scale()'), field.indexOf('fn halo_density('))}
    ${numbers}
    ${height}
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) {
      // Half the heights and half the turn: both parts are even about the plane and through the centre.
      let na = u32(clips[1].cfg.x); let each = u32(clips[1].cfg.y);
      let k = g.x % 32u + 32u; let j = ((g.x / 32u) % (128u / each)) * each; let i = g.x / (32u * 128u / each);
      let r = SFB_R0 * exp(SFB_LN * (f32(j) + 0.5) / SFB.y);
      let a = (f32(i) + 0.5) * 3.141592654 / f32(na);
      let voxel = r * max(SFB_LN / SFB.y, 6.283185307 / SFB.x);
      let q = 2.0 * (f32(k) + 0.5) / SFB.z - 1.0;
      let own = 2.0 * SFB_H / (SFB.z * (1.0 - q) * (1.0 - q));
      let dz = min(own, max(0.5 * sfb_height(f32(k)), 2e-3));
      let p = vec3f(r * cos(a), r * sin(a), sfb_height(f32(k)));
      // Inside the innermost ring the rays read that ring.
      let ring = select(0.0, 0.5 * SFB_R0 * SFB_R0, j == 0u) + f32(each) * r * r * SFB_LN / SFB.y;
      let v = ring * own * 12.566370614 / f32(na);
      var l = vec2f(0.0);
      if (each == 1u) { l.x = bulge_density(p, voxel, dz); } else { l.y = bar_density(p, dz); }
      data[g.x] = vec4f(l * v, 0.0, 0.0);
    }`);
  const stride = 28 + STELLAR_PATTERN_FLOATS;
  for (const [id, half, bars, laws] of [['spiral', 8, 0, 'measured'], ['barred', 8, 1, 'measured'], ['barred', 8, 1, 'accepted'], ['milky_way', 8, 1, 'measured'], ['real_m33', 16, 0, 'measured']] as const) {
    const clips = new Float32Array(4 * stride);
    clips.set([6, 1, 1, half], 24);
    clips.set(stellarPattern(buildGalaxyStructureContext(withGenerator(findScenario(id)!.params, laws))), 28);
    const share = (part: 0 | 1, angles: number, each: number) => {
      clips.set([angles, each], stride + 24);
      const n = angles * 32 * 128 / each, data = new Float32Array(4 * n);
      new WgslExec(code).dispatchWorkgroups('main', n, { 0: { 0: clips, 1: data } });
      let sum = 0;
      for (let i = 0; i < n; i++) sum += data[4 * i + part]!;
      return sum;
    };
    const bulge = share(0, bars ? 8 : 1, 1)   /* a boxy bulge is not round */;
    const bar = bars ? share(1, 32, 4) : 1;
    expect(bulge, `${id} bulge`).toBeGreaterThan(.96);
    expect(bulge, `${id} bulge`).toBeLessThan(1.05);
    expect(bar, `${id} bar`).toBeCloseTo(1, 1);
  }
});
