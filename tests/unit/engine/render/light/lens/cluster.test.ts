import { expect, it } from 'vitest';
import { defaultCosmology } from '../../../../../../src/core/physics/cosmology';
import { CLUSTERS, clusterRows } from '../../../../../../src/engine/simulate/light/lens/mass/cluster';
import cluster from '../../../../../../src/engine/render/light/lens/cluster.wgsl?raw';
import { compute } from '../../shaders/compute';

const bend = compute(`${cluster}
  @group(0) @binding(2) var<storage, read> cluster_mass: array<ClusterMass>;
  @group(0) @binding(3) var<storage, read> cluster_term: array<vec2f>;
  @group(0) @binding(4) var<uniform> cluster: ClusterHead;`, `
  let arcsec = cluster_bend(vec2f(given[0], given[1]));
  result[0] = arcsec.x;
  result[1] = arcsec.y;`, 2);

// source: tools/studies/objects/lensing-system/cluster.py, Cluster and ZS.
it('keeps the lens and source planes on the same light cone', () => {
  const law = defaultCosmology();
  for (const id of ['cluster', 'dark', 'ring'] as const) {
    const { far, layers, wide } = CLUSTERS[id].kept;
    expect(far).toBe(law.comovingMpc(id === 'ring' ? .3 : .35));
    expect(layers).toEqual([.75, 1.1, 1.6, 2.2, 3.2, 5].map(law.comovingMpc));
    for (const lens of wide) expect(lens.at[2]).toBeCloseTo(far, 8);
  }
});

// source: tools/studies/objects/lensing-system/masses.py, cse_bend at (1, 2) arcseconds.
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
