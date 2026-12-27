import { describe, expect, it } from 'vitest';
import { defaultDustFieldParams, type TileSampler } from '../../../../../../src/makers/galaxy/physics/dust/field';
import { cloudColumn, cloudDensity, dustFieldBand, dustPhases, mapColumn, dustGain, dustS2Band, dustSmooth, FIELD_VARIANCE } from '../../../../../../src/makers/galaxy/physics/dust/density';
import { buildGasMaps, GAS_MAP_PHI, GAS_MAP_R, GAS_PARAM_VEC4, packClouds, type GasMaps } from '../../../../../../src/makers/galaxy/physics/dust/gas/maps';
import { namedClouds } from '../../../../../../src/makers/galaxy/physics/dust/named-clouds';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/galaxy/subsystems/galaxy-field';
import { findScenario } from '../../../../../../src/makers/galaxy/presets/index';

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
  // Named clouds: a sphere on the first point, a tilted ellipsoid near the
  // third, and one far from every point.
  const c = Math.cos(.5), s = Math.sin(.5);
  const clouds = packClouds([
    { centre: [.6, .12, .02], mass: 2e-4, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], sigma: [.004, .004, .004], gasMsun: 0, rKpc: 0, name: 'a' },
    { centre: [-1.1, .41, .012], mass: 5e-4, axes: [[c, s, 0], [-s * .6, c * .6, .8], [s * .8, -c * .8, .6]], sigma: [.02, .008, .003], gasMsun: 0, rKpc: 0, name: 'b' },
    { centre: [3, 3, 0], mass: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], sigma: [.01, .01, .01], gasMsun: 0, rKpc: 0, name: 'c' },
  ]);
  params[4 * (GAS_PARAM_VEC4 - 1)] = 3;
  return { params, map, aux, clouds, rMin: .01, lnSpan: Math.log(300) };
}

describe('dust density function', () => {
  const m = synthetic();
  const fp = defaultDustFieldParams(.0625);

  it('keeps the mass of each named cloud at every footprint and projects it face-on', () => {
    // Integrate the second cloud (tilted ellipsoid) over a box, sharp and blurred.
    const c = [-1.1, .41, .012], h = .1, n = 60, d = 2 * h / n;
    for (const footprint of [0, .01]) {
      let mass = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++)
        mass += cloudDensity(m, [c[0]! - h + (i + .5) * d, c[1]! - h + (j + .5) * d, c[2]! - h + (k + .5) * d], footprint) * d ** 3;
      expect(mass / 5e-4).toBeCloseTo(1, 3);
    }
    // Face-on column: the vertical integral of the density.
    let column = 0;
    const dz = 1e-4;
    for (let z = -.1; z < .1; z += dz) column += cloudDensity(m, [-1.105, .405, z], 0) * dz;
    expect(column / cloudColumn(m, -1.105, .405)).toBeCloseTo(1, 4);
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
    const maps = buildGasMaps(gas), bare = buildGasMaps(gas, ctx, GAS_MAP_R, GAS_MAP_PHI, false);
    const k = gas.kpcPerUnit;
    for (const r of [1, 3, 6]) {
      const i = Math.round(Math.log(r / (maps.rMin * k)) / maps.lnSpan * GAS_MAP_R - .5);
      // Named clouds take their dust from the clumped map nearby: compare
      // the map without them; the next test keeps their mass in the books.
      let map = 0, mesh = 0;
      for (let j = 0; j < GAS_MAP_PHI; j++) {
        const o = 4 * (i * GAS_MAP_PHI + j);
        map += bare.map[o]! + bare.map[o + 1]! + bare.map[o + 2]! + bare.map[o + 3]! + bare.aux[o + 3]!;
      }
      for (let j = 0; j < 64; j++) mesh += gas.tauFaceOn(r, 2 * Math.PI * (j + .5) / 64);
      expect(map / GAS_MAP_PHI / (mesh / 64)).toBeCloseTo(1, 1);
      // Vertical integral of rho_smooth through the disc equals the map column.
      const x = r / k, phi = 1.1;
      // Diffuse plus clumped dust.
      const at = (z: number) => {
        const w = [x * Math.cos(phi), x * Math.sin(phi), z] as const;
        return dustSmooth(maps, w) + dustPhases(maps, w).clumped + cloudDensity(maps, w, 0);
      };
      let column = 0;
      const dz = .2 / 1000 / k, n = 40000;
      for (let s = -n; s <= n; s++) column += at(s * dz) * dz;
      const face = mapColumn(maps, x * Math.cos(phi), x * Math.sin(phi));
      expect(column / face).toBeCloseTo(1, 2);
    }
  }, 60000);

  it('moves clumped dust into named clouds without changing its mass', () => {
    const prm = (findScenario('milky_way') as unknown as { params: Parameters<typeof buildGalaxyStructureContext>[0] }).params;
    const ctx = buildGalaxyStructureContext(prm), gas = ctx.gas!;
    const n = 128, a = buildGasMaps(gas, ctx, n, n, false), b = buildGasMaps(gas, ctx, n, n);
    const area = (i: number) => Math.PI * a.rMin ** 2 * (Math.exp(2 * a.lnSpan * (i + 1) / n) - Math.exp(2 * a.lnSpan * i / n)) / n;
    let before = 0, after = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      before += a.aux[4 * (i * n + j) + 3]! * area(i);
      after += b.aux[4 * (i * n + j) + 3]! * area(i);
    }
    const clouds = namedClouds(gas, ctx);
    let named = 0;
    // All but the clouds measured round the Sun, which stand for the smooth layer there.
    const near = b.params[4 * GAS_PARAM_VEC4 - 1]!;
    for (let k = 0; k < b.params[4 * (GAS_PARAM_VEC4 - 1)]! - near; k++) named += b.clouds[16 * k + 3]!;
    expect((after + named) / before).toBeCloseTo(1, 4);
    expect(named).toBeGreaterThan(0);
    // The 17 measured complexes round the Sun, and none in a galaxy without it.
    expect(clouds.length).toBe(17);
    const other = buildGalaxyStructureContext((findScenario('spiral') as unknown as { params: Parameters<typeof buildGalaxyStructureContext>[0] }).params);
    expect(namedClouds(other.gas!, other)).toEqual([]);
  }, 60000);
});
