import { expect, it } from 'vitest';
import { clusterRows } from '../../../../../../src/engine/simulate/light/lens/mass/cluster';
import cluster from '../../../../../../src/engine/render/light/lens/cluster.wgsl?raw';
import { compute } from '../../shaders/compute';

const bend = compute(`${cluster}
  @group(0) @binding(2) var<storage, read> cluster_mass: array<ClusterMass>;
  @group(0) @binding(3) var<storage, read> cluster_term: array<vec2f>;
  @group(0) @binding(4) var<uniform> cluster: ClusterHead;`, `
  let arcsec = cluster_bend(vec2f(given[0], given[1]));
  result[0] = arcsec.x;
  result[1] = arcsec.y;`, 2);

// source: clusterBend at 4f913f943 for (1, 2) arcseconds.
it.each([
  ['cluster', -11.444065605866534, 1.0585138733188637],
  ['dark', -11.685690308034712, .30485817387741554],
  ['ring', .9312753660978762, 2.1654833484330536],
] as const)('bends light through the %s mass table', (id, x, y) => {
  const { mass, term, head } = clusterRows(id);
  const angle = bend(Float32Array.of(1, 2), 1, mass, term, head);
  expect(angle[0]).toBeCloseTo(x, 4);
  expect(angle[1]).toBeCloseTo(y, 4);
});
