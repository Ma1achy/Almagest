import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import galaxy from '../../../../../../../src/makers/cosmos/galaxy/laws/plug';
import { recordFromProceduralParams } from '../../../../../../../src/makers/cosmos/galaxy/laws/records';
import { boundClusterShare, maxClusterMass } from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/chain';
import { starCountOf } from '../../../../../../../src/makers/cosmos/galaxy/scene/crowd';
import { buildGalaxyScene } from '../../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import type { StarCluster } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/gives';
import stars from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import { totalOf } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/blocks';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import { NONE } from '../../../../../../../src/universe/common';
import { momentFromDeltaGyr } from '../../../../../../../src/universe/time/now';
import { valueOf } from '../../../../../names/value';

const SEED1_FAILURES: readonly { readonly seed: number; readonly address: string; readonly deltaGyr?: number }[] = [
  { seed: 1, address: '10/273/448/247/0/28069888' },
  { seed: 1, address: '10/273/448/247/0/27279360' },
  { seed: 1, address: '10/273/448/247/0/31985664/30420992' },
  { seed: 1, address: '10/273/448/247/0/32264192' },
  { seed: 1, address: '12/1064/1797/990/1' },
  { seed: 1, address: '12/1110/1767/931/0' },
  { seed: 1, address: '12/1008/1696/896/1' },
  { seed: 1, address: '12/1009/1727/905/0' },
  { seed: 1, address: '12/1149/1799/951/0' },
  { seed: 1, address: '12/1059/1760/936/0' },
  { seed: 1, address: '12/1128/1800/991/0' },
  { seed: 1, address: '12/1011/1759/932/1' },
  { seed: 1, address: '10/273/448/247/0/27279360', deltaGyr: -13.2 },
  { seed: 1, address: '10/273/448/247/0/28327936', deltaGyr: -13.2 },
  { seed: 1, address: '12/1158/1806/916/0', deltaGyr: -12.5 },
  { seed: 1, address: '12/1137/1796/978/0' },
];

const OTHER_SEED_FAILURES: readonly { readonly seed: number; readonly address: string; readonly deltaGyr?: number }[] = [
  { seed: 2, address: '12/-43/36/8/0' },
  { seed: 2, address: '11/-24/9/12/0/30945280' },
  { seed: 2, address: '12/-24/76/-3/1' },
  { seed: 2, address: '12/-43/0/35/0' },
  { seed: 2, address: '12/-22/72/4/0' },
  { seed: 2, address: '12/-34/2/49/0' },
  { seed: 2, address: '12/-5/-12/28/0' },
  { seed: 3, address: '12/1/8/36/2' },
  { seed: 3, address: '12/-10/-30/-67/0' },
];

// source: pre-fix SHA-256 digests of every cluster (address, kind, count, mass, light, age, radius, position, first)
// source: the exact arithmetic of e62d8564f moved no number by more than 6 in 10^8 of itself
const SPIRAL_DIGESTS: readonly { readonly address: string; readonly sha256: string; readonly gcCount: number; readonly ycCount: number }[] = [
  { address: '10/273/448/247/0', sha256: '6a43bbf7656c340a9e25e1ee9b1222a5b55e300f18a08e6ba8ad5dbec380bfd9', gcCount: 178, ycCount: 22085 },
  { address: 'record/milky-way', sha256: '9de0f3847c48c4db97b437e5588f526458b0731a7243b96c72b330faff671357', gcCount: 94, ycCount: 35989 },
  { address: 'record/usual-spiral', sha256: '27d8ce8644e5a81837a3bbaeb8e9bcd97d8f3361d144a536b88244de9275411b', gcCount: 165, ycCount: 19447 },
];

function digestClusters(clusters: readonly StarCluster[]): string {
  const hash = createHash('sha256');
  for (const c of clusters) {
    hash.update(`${c.address}|${c.kind}|${c.count}|${c.massSun}|${c.lightLsunR}|${c.ageGyr}|${c.radiusPc}|${c.atPc.join(',')}|${c.first.join(',')}\n`);
  }
  return hash.digest('hex');
}

describe('cluster mass and light budgets', () => {
  it('follows Kruijssen (2012) / Adamo et al. (2015) for bound share and Weidner, Kroupa & Larsen (2004) for epoch cluster top', () => {
    expect(boundClusterShare(0)).toBe(0);
    const low = boundClusterShare(1e-3);
    const mid = boundClusterShare(1e-2);
    const high = boundClusterShare(1e-1);
    const burst = boundClusterShare(1);
    expect(low).toBeGreaterThan(0.03);
    expect(low).toBeLessThan(0.08);
    expect(mid).toBeGreaterThan(0.10);
    expect(mid).toBeLessThan(0.20);
    expect(high).toBeGreaterThan(0.25);
    expect(high).toBeLessThan(0.45);
    expect(burst).toBeGreaterThan(high);
    expect(burst).toBeLessThan(0.68);
    expect(maxClusterMass(0, 1e-2)).toBe(0);
    expect(maxClusterMass(1e-4, 1e-3)).toBeLessThan(200);
    expect(maxClusterMass(1e-2, 1e-2)).toBeGreaterThan(maxClusterMass(1e-4, 1e-3));
    expect(maxClusterMass(1, 1e-2)).toBeGreaterThan(1e6);
  });

  it('splits merger star formation rate across progenitors without inflating dwarf stellar mass', async () => {
    const face = valueOf(await facesFor([galaxy], { seed: 1, how: NONE })(galaxy)('galaxy'));
    const laws = valueOf(await face.of({ address: '12/1137/1796/978/0', moment: 0n }));
    const parentSfr = laws.params.starFormationRate!;
    expect(parentSfr).toBeGreaterThan(0);
    const scene = buildGalaxyScene(laws.params);
    expect(scene.galaxies).toHaveLength(2);
    const sfrSum = scene.galaxies.reduce((sum, part) => sum + (part.spec.params.starFormationRate ?? 0), 0);
    expect(Math.abs(sfrSum - parentSfr) / parentSfr).toBeLessThan(1e-12);
    const massSum = scene.galaxies.reduce((sum, part) => sum + recordFromProceduralParams(part.spec.params).causes.stellarMassMsun, 0);
    expect(Math.abs(massSum - laws.record.causes.stellarMassMsun) / laws.record.causes.stellarMassMsun).toBeLessThan(1e-9);
  });

  async function checkBudget(items: readonly { readonly seed: number; readonly address: string; readonly deltaGyr?: number }[]) {
    const facesBySeed = new Map<number, ReturnType<typeof facesFor>>();
    const facesOf = (seed: number) => {
      let found = facesBySeed.get(seed);
      if (!found) facesBySeed.set(seed, found = facesFor([galaxy, stars], { seed, how: NONE }));
      return found;
    };
    for (const item of items) {
      const moment = item.deltaGyr === undefined ? 0n : momentFromDeltaGyr(item.deltaGyr);
      const take = facesOf(item.seed);
      const laws = valueOf(await valueOf(await take(galaxy)('galaxy')).of({ address: item.address, moment }));
      const tree = valueOf(await valueOf(await take(stars)('star-tree')).of({ address: item.address, moment }));
      const branches = tree.branches!;
      const base = valueOf(branches.block(0, 0, 0, 0));
      const single = totalOf([base, ...branches.clusters]);
      const cells = totalOf(branches.cells);
      const remaining = {
        count: cells.count - base.count,
        massSun: cells.massSun - base.massSun,
        lightLsunR: cells.lightLsunR - base.lightLsunR,
      };
      const recordMass = laws.record.causes.stellarMassMsun;
      const recordLight = laws.record.rBandLightLsun;
      const recordCount = Math.round(starCountOf(laws.structure));

      expect(remaining.count, `${item.seed}:${item.address}`).toBeGreaterThan(0);
      expect(remaining.massSun, `${item.seed}:${item.address}`).toBeGreaterThan(0);
      expect(remaining.lightLsunR, `${item.seed}:${item.address}`).toBeGreaterThan(0);
      expect(single.count + remaining.count, `${item.seed}:${item.address}`).toBe(recordCount);
      expect(Math.abs(single.massSun + remaining.massSun - recordMass) / recordMass, `${item.seed}:${item.address}`).toBeLessThan(1e-9);
      expect(Math.abs(single.lightLsunR + remaining.lightLsunR - recordLight) / recordLight, `${item.seed}:${item.address}`).toBeLessThan(1e-9);
    }
  }

  it('keeps single and remaining stars inside every surveyed seed-1 failing dwarf, high-z galaxy and merger to 1e-9', () => checkBudget(SEED1_FAILURES));

  it('keeps single and remaining stars inside every surveyed seed-2 and seed-3 failing dwarf and merger to 1e-9', () => checkBudget(OTHER_SEED_FAILURES));

  it('keeps large spirals bit-identical in every cluster and conserves their budgets to 1e-9', async () => {
    const take = facesFor([galaxy, stars], { seed: 1, how: NONE });
    const galaxyFace = valueOf(await take(galaxy)('galaxy'));
    const treeFace = valueOf(await take(stars)('star-tree'));
    for (const expected of SPIRAL_DIGESTS) {
      const laws = valueOf(await galaxyFace.of({ address: expected.address, moment: 0n }));
      const tree = valueOf(await treeFace.of({ address: expected.address, moment: 0n }));
      const branches = tree.branches!;
      const gcCount = branches.clusters.filter(c => c.kind === 'globular-cluster').length;
      const ycCount = branches.clusters.filter(c => c.kind === 'young-cluster').length;
      expect(gcCount, expected.address).toBe(expected.gcCount);
      expect(ycCount, expected.address).toBe(expected.ycCount);
      expect(digestClusters(branches.clusters), expected.address).toBe(expected.sha256);
      const sum = totalOf([...branches.cells, ...branches.clusters]);
      expect(sum.count, expected.address).toBe(Math.round(starCountOf(laws.structure)));
      expect(Math.abs(sum.massSun - laws.record.causes.stellarMassMsun) / laws.record.causes.stellarMassMsun, expected.address).toBeLessThan(1e-9);
      expect(Math.abs(sum.lightLsunR - laws.record.rBandLightLsun) / laws.record.rBandLightLsun, expected.address).toBeLessThan(1e-9);
    }
  });
});
