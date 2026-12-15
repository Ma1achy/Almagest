import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import fieldWgsl from '../../src/shaders/photometric/dust-field.wgsl?raw';
import densityWgsl from '../../src/shaders/photometric/dust-density.wgsl?raw';
import { defaultDustFieldParams, dustFieldUniform, type TileSampler } from '../../src/photometric/physics/dust/field';
import { dustClumped, dustDensity, dustFieldBand, dustPhases, GAIN_MAX, mapColumn, dustGain, dustS2Band, dustSmooth, FIELD_VARIANCE, gasEmission } from '../../src/photometric/physics/dust/density';
import { buildGasMaps, GAS_MAP_PHI, GAS_MAP_R, GAS_PARAM_VEC4, type GasMaps } from '../../src/photometric/physics/dust/gas-maps';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { findScenario } from '../../src/photometric/presets';

// A smooth periodic tile stands in for the bake on both sides.
const TILE = `fn dust_tile(uvw: vec3f, lod: f32) -> vec4f {
  let s = sin(6.2831853 * uvw);
  return vec4f(1.0 + 0.3 * s.x * s.y, 1.0 + 0.5 * s.y * s.z, 1.0 + 0.7 * s.z * s.x, 1.0 + 0.7 * s.x * s.z) * (1.0 / (1.0 + 0.1 * lod));
}`;
const tile: TileSampler = (uvw, lod) => {
  const s = uvw.map(u => Math.sin(6.2831853 * u));
  const k = 1 / (1 + .1 * lod);
  return [(1 + .3 * s[0]! * s[1]!) * k, (1 + .5 * s[1]! * s[2]!) * k, (1 + .7 * s[2]! * s[0]!) * k, (1 + .7 * s[0]! * s[2]!) * k];
};

function synthetic(): GasMaps {
  const map = new Float32Array(4 * GAS_MAP_R * GAS_MAP_PHI), aux = new Float32Array(map.length);
  for (let i = 0; i < GAS_MAP_R; i++) for (let j = 0; j < GAS_MAP_PHI; j++) {
    const o = 4 * (i * GAS_MAP_PHI + j), a = 2 * Math.PI * j / GAS_MAP_PHI;
    const arm = Math.exp(-8 * (1 - Math.cos(2 * a - .02 * i)));
    map.set([.4 * arm, .2 + .3 * arm, .3, .02], o);
    aux.set([.001 * Math.sin(a), 1e3 * arm, 1e-3 * (1 + arm), .6 * arm], o);
  }
  const params = new Float32Array(4 * GAS_PARAM_VEC4);
  params.set([.01, Math.log(300), GAS_MAP_R, GAS_MAP_PHI, .6, .1, .02, .03, .1, .05, .01, 1, .05, .4, .1, .5]);
  for (let r = 0; r < 64; r++) {
    params.set([.004 + 1e-4 * r, .008, .02, .07 * r], 4 * (4 + 2 * r));
    params.set([2.8, 1.5, .3, .15], 4 * (5 + 2 * r));
  }
  return { params, map, aux, rMin: .01, lnSpan: Math.log(300) };
}

const POINTS: [number, number, number, number][] = [
  [.61, .12, .021, .001], [.3, -.2, .0, .0003], [-1.1, .4, .01, .004], [.05, .02, -.003, .00005], [.62, .1, .05, .02],
];

function runWgsl(m: GasMaps, body: string, n: number) {
  const fp = dustFieldUniform(defaultDustFieldParams(.0625));
  const code = `${fieldWgsl}\n${densityWgsl}\n${TILE}
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @group(0) @binding(1) var<storage, read> gas_data: array<vec4f>;
    @group(0) @binding(2) var<storage, read> aux_data: array<vec4f>;
    @group(0) @binding(3) var<storage, read> u_gas: GasMapParams;
    @group(0) @binding(4) var<storage, read> u_dust_field: DustFieldParams;
    @group(0) @binding(5) var<storage, read> pts: array<vec4f>;
    fn gas_map(i: vec2i) -> vec4f { return gas_data[i.x * i32(u_gas.geom.w) + i.y]; }
    fn gas_aux(i: vec2i) -> vec4f { return aux_data[i.x * i32(u_gas.geom.w) + i.y]; }
    fn dust_shear(r: f32) -> vec2f { return dust_log_spiral_shear(r); }
    @compute @workgroup_size(1) fn main() { ${body} }`;
  const result = new Float32Array(n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1,
    { 0: [result, m.map, m.aux, m.params, fp, Float32Array.from(POINTS.flat())] });
  return result;
}

describe('dust density function', () => {
  const m = synthetic();
  const fp = defaultDustFieldParams(.0625);

  it('WGSL matches the CPU twin', () => {
    const n = POINTS.length;
    const out = runWgsl(m, `for (var i = 0u; i < ${n}u; i++) {
      let p = pts[i];
      let d = dust_density(p.xyz, p.w);
      let e = gas_emission(p.xyz, p.w);
      result[10u * i] = dust_smooth(p.xyz); result[10u * i + 1u] = d.x; result[10u * i + 2u] = d.y; result[10u * i + 3u] = d.z;
      result[10u * i + 4u] = e.x; result[10u * i + 5u] = e.y; result[10u * i + 6u] = e.z; result[10u * i + 7u] = e.w;
      result[10u * i + 8u] = dust_field_band(p.xyz, p.w, 4.0 * p.w + 0.002);
      result[10u * i + 9u] = dust_s2_band(p.xyz, p.w, 4.0 * p.w + 0.002);
      let c = dust_clumped(p.xyz, p.w);
      result[10u * ${n}u + 3u * i] = c.x; result[10u * ${n}u + 3u * i + 1u] = c.y; result[10u * ${n}u + 3u * i + 2u] = c.z;
    }`, 13 * n);
    for (const [i, p] of POINTS.entries()) {
      const w = [p[0], p[1], p[2]] as const;
      const d = dustDensity(m, fp, tile, w, p[3]), e = gasEmission(m, fp, tile, w, p[3]);
      const g = dustGain(m, fp, w);
      const cpu = [dustSmooth(m, w), ...d, ...e, dustFieldBand(fp, tile, w, g, p[3], 4 * p[3] + .002), dustS2Band(fp, w, g, p[3], 4 * p[3] + .002)];
      const cl = dustClumped(m, fp, tile, w, p[3]);
      for (const [k, v] of cl.entries()) expect(Math.abs(out[10 * n + 3 * i + k]! - v), `point ${i} clumped ${k}`).toBeLessThanOrEqual(2e-4 * Math.abs(v) + 1e-9);
      for (const [k, v] of cpu.entries()) {
        // f32 against f64: relative 2e-4.
        expect(Math.abs(out[10 * i + k]! - v), `point ${i} term ${k}`).toBeLessThanOrEqual(2e-4 * Math.abs(v) + 1e-9);
      }
    }
  });

  it('shares its constants with the WGSL', () => {
    const num = (name: string) => Number(densityWgsl.match(new RegExp(`const ${name}: f32 = ([0-9.e+-]+);`))![1]);
    expect(num('DUST_FIELD_VARIANCE')).toBeCloseTo(FIELD_VARIANCE, 6);
    expect(num('DUST_GAIN_MAX')).toBeCloseTo(GAIN_MAX, 6);
  });

  it('splits the field into bands with unit-mean factors and complementary variance', () => {
    const w = [.61, .12, .021] as const, g = dustGain(m, fp, w);
    const fine = .0003, mid = .003;
    const whole = dustFieldBand(fp, tile, w, g, fine, Infinity);
    const split = dustFieldBand(fp, tile, w, g, fine, mid) * dustFieldBand(fp, tile, w, g, mid, Infinity);
    expect(split).toBeCloseTo(whole, 10);
    const total = dustS2Band(fp, w, g, 0, Infinity);
    expect(dustS2Band(fp, w, g, 0, mid) + dustS2Band(fp, w, g, mid, Infinity)).toBeCloseTo(total, 10);
    // The full field carries the local Mach variance.
    expect(total).toBeCloseTo(g * g * FIELD_VARIANCE, 6);
  });
});

describe('gas maps', () => {
  it('carry the face-on dust column of the gas rules and integrate vertically to it', () => {
    const prm = (findScenario('spiral') as unknown as { params: Parameters<typeof buildGalaxyStructureContext>[0] }).params;
    const ctx = buildGalaxyStructureContext(prm), gas = ctx.gas!;
    const maps = buildGasMaps(gas);
    const k = gas.kpcPerUnit;
    for (const r of [1, 3, 6]) {
      const i = Math.round(Math.log(r / (maps.rMin * k)) / maps.lnSpan * GAS_MAP_R - .5);
      let map = 0, mesh = 0;
      for (let j = 0; j < GAS_MAP_PHI; j++) {
        const o = 4 * (i * GAS_MAP_PHI + j);
        map += maps.map[o]! + maps.map[o + 1]! + maps.map[o + 2]! + maps.map[o + 3]! + maps.aux[o + 3]!;
      }
      for (let j = 0; j < 64; j++) mesh += gas.tauFaceOn(r, 2 * Math.PI * (j + .5) / 64);
      expect(map / GAS_MAP_PHI / (mesh / 64)).toBeCloseTo(1, 1);
      // Vertical integral of rho_smooth through the disc equals the map column.
      const x = r / k, phi = 1.1;
      // Diffuse plus clumped dust.
      const at = (z: number) => {
        const w = [x * Math.cos(phi), x * Math.sin(phi), z] as const;
        return dustSmooth(maps, w) + dustPhases(maps, w).clumped;
      };
      let column = 0;
      const dz = .2 / 1000 / k, n = 40000;
      for (let s = -n; s <= n; s++) column += at(s * dz) * dz;
      const face = mapColumn(maps, x * Math.cos(phi), x * Math.sin(phi));
      expect(column / face).toBeCloseTo(1, 2);
    }
  }, 60000);
});
