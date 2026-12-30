import { expect, it } from 'vitest';
import { defaultCosmology } from '../../../../../../src/core/physics/cosmology';
import { CLUSTERS, clusterRows } from '../../../../../../src/engine/simulate/light/lens/mass/cluster';
import cluster from '../../../../../../src/engine/render/light/lens/cluster.wgsl?raw';
import noise from '../../../../../../src/engine/render/light/lens/sky/noise.wgsl?raw';
import projection from '../../../../../../src/engine/render/light/lens/view/project.wgsl?raw';
import { planckRows } from '../../../../../../src/engine/render/light/lens/sky/planck-rows';
import { radiance } from '../../../../../../src/core/physics/light/planck';
import type { Bands } from '../../../../../../src/core/physics/light/emission/bands';
import { able, runNative } from '../../../../helpers/native';
import { compute } from '../../shaders/compute';

const bend = compute(`${cluster}
  @group(0) @binding(2) var<storage, read> cluster_mass: array<ClusterMass>;
  @group(0) @binding(3) var<storage, read> cluster_term: array<vec2f>;
  @group(0) @binding(4) var<uniform> cluster: ClusterHead;`, `
  let arcsec = cluster_bend(vec2f(given[0], given[1]));
  result[0] = arcsec.x;
  result[1] = arcsec.y;`, 2);

// source: tools/studies/objects/lensing/cluster.py, Cluster and ZS.
it('keeps the lens and source planes on the same light cone', () => {
  const law = defaultCosmology();
  for (const id of ['cluster', 'dark', 'ring'] as const) {
    const { far, layers, wide } = CLUSTERS[id].kept;
    expect(far).toBe(law.comovingMpc(id === 'ring' ? .3 : .35));
    expect(layers).toEqual([.75, 1.1, 1.6, 2.2, 3.2, 5].map(law.comovingMpc));
    for (const lens of wide) expect(lens.at[2]).toBeCloseTo(far, 8);
  }
});

// source: tools/studies/objects/lensing/masses.py, cse_bend at (1, 2) arcseconds.
it.each([
  ['cluster', -11.196777007435884, 1.1366611840724072],
  ['dark', -11.438302652373709, .3836928485355996],
  ['ring', .9181680104753431, 2.1329511001867396],
] as const)('bends light through the %s mass table', (id, x, y) => {
  const { mass, term, head } = clusterRows(id);
  const angle = bend(Float32Array.of(1, 2), 1, mass, term, head);
  expect(angle[0]).toBeCloseTo(x, 4);
  expect(angle[1]).toBeCloseTo(y, 4);
});

it.skipIf(!able)('preserves the Planck band ratios of lensed sources', () => {
  const code = `${noise}\n${cluster}\n${projection.match(/^fn (?:heat|glow)\(.*\}$/gm)!.join('\n')}
    var<private> cluster_mass: array<ClusterMass, 1>;
    var<private> cluster_term: array<vec2f, 1>;
    var<private> cluster_light: array<ClusterLight, 1>;
    var<private> cluster: ClusterHead;
    @group(0) @binding(0) var<storage, read> bent_heat: array<vec4f>;
    @group(0) @binding(1) var<storage, read> temperatures: array<f32>;
    @group(0) @binding(2) var<storage, read_write> colours: array<vec4f>;
    @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) {
      colours[id.x] = vec4f(cluster_colour(temperatures[2u * id.x], temperatures[2u * id.x + 1u]), 0.0);
    }`;
  const wavelengthsUm = [0.63, 0.55, 0.42];
  const bands: Bands = { z: 0, channels: wavelengthsUm.map(wavelengthUm => [[wavelengthUm, 1]]) };
  const cases = [[4200, 1], [10000, 1], [4200, 0.5], [10000, 0.25]] as const;
  const seen = runNative(code, [planckRows(bands), Float32Array.from(cases.flat()), new Float32Array(cases.length * 4)], cases.length);
  for (const [i, [temperatureK, frequencyRatio]] of cases.entries()) {
    // source: monochromatic Planck radiance in the sensor bands, referenced to the projection's 5800 K white.
    const expected = wavelengthsUm.map(wavelengthUm => radiance(temperatureK, wavelengthUm) / radiance(5800, wavelengthUm));
    for (const [band, value] of expected.entries()) {
      const wavelengthUm = wavelengthsUm[band]!;
      const shifted = frequencyRatio === 1 ? value
        : frequencyRatio ** 3 * radiance(temperatureK, wavelengthUm * frequencyRatio) / radiance(5800, wavelengthUm);
      const answer = shifted / expected[1]!;
      expect(seen[i * 4 + band]! / answer).toBeCloseTo(1, 3);
    }
  }
});

it('packs source sizes and frequency shifts consistent with luminosity distance', () => {
  const law = defaultCosmology();
  const { head } = clusterRows('cluster');
  const referenceDiameterMpc = law.angularDiameterMpc(0.75);
  for (const [i, z] of [0.75, 1.1, 1.6, 2.2, 3.2, 5].entries()) {
    const frequencyRatio = head[9 + 4 * i]!;
    const relativeAngle = head[10 + 4 * i]!;
    expect(frequencyRatio).toBeCloseTo(1 / (1 + z), 7);
    // source: Hogg (1999), spectral flux (1+z)Lν/(4π D_L²); integrating intensity uses projected angular area.
    const integrated = frequencyRatio ** 3 * (relativeAngle / referenceDiameterMpc) ** 2;
    const expected = (1 + z) / law.luminosityDistanceMpc(z) ** 2;
    expect(integrated / expected).toBeCloseTo(1, 6);
  }
});
