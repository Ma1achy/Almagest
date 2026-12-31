import { expect, it } from 'vitest';
import { lookedAt } from '../../../../../../src/engine/render/camera/developed/numbers';
import { observedBands } from '../../../../../../src/engine/render/debug-picture/light/bands';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { galaxyMixture } from '../../../../../../src/engine/render/volume/galaxies/mixture';
import { NEBULA_POINT_FLOATS, nebulaPoints, nebulaWatts } from '../../../../../../src/engine/render/volume/nebulae/points';
import { BASE_GALAXY_RECORDS, proceduralParamsFromRecord } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import type { NebulaNear } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/gives';
import { populationLight } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/diffuse/mixture';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { valueOf } from '../../../../names/value';

const channels = valueOf(channelsOf(observedBands(lookedAt(undefined, 'portrait').obs)));
const region = (address: string, hAlphaErgPerS: number): NebulaNear => ({ address, atPc: [0, 0, 0], radiusPc: 20, kind: 'ionised', form: 'hii-region', ageMyr: 2, hAlphaErgPerS, ionisingPhotonsPerS: hAlphaErgPerS * 7.3e11, seed: 1, oxygenOh12: 8.7 }) as unknown as NebulaNear;
const light = ({ rows }: { rows: Float32Array }, i: number) => [...rows.subarray(NEBULA_POINT_FLOATS * i + 4, NEBULA_POINT_FLOATS * i + 7)];

it('gives the stars still in their gas to the regions they light, each by its H alpha, and counts them as drawn', () => {
  const nebulae = [region('a', 3e38), region('b', 1e38)], watts = nebulaWatts(nebulae, channels);
  const bare = nebulaPoints('k', nebulae, watts, channels), full = nebulaPoints('k', nebulae, watts, channels, 100);
  for (let c = 0; c < 3; c++) {
    const stars = [0, 1].map(i => light(full, i)[c]! - light(bare, i)[c]!);
    expect(stars[0]! / stars[1]!).toBeCloseTo(3, 2);
    expect((full.takenW[c]! - bare.takenW[c]!) / (stars[0]! + stars[1]!)).toBeCloseTo(1, 3);
  }
  const blueOverRed = (rows: number[]) => rows[2]! / rows[0]!;
  expect(blueOverRed(light(full, 0))).toBeGreaterThan(blueOverRed(light(bare, 0)));
});

it('draws them once: what the regions hold is not in the light of the clusters', () => {
  for (const i of [5, 7]) {
    const ctx = buildGalaxyStructureContext(proceduralParamsFromRecord(BASE_GALAXY_RECORDS[i]!), true), { stars, embedded } = galaxyMixture(ctx), all = populationLight(ctx).stars.reduce((sum, { lum1e6LsunR }) => sum + lum1e6LsunR, 0);
    const drawn = stars.reduce((sum, x, at) => sum + (at % 4 === 1 ? x : 0), 0), knots = stars.reduce((sum, x, at) => sum + (at % 4 === 1 && stars[at - 1] === 5 ? x : 0), 0);
    expect(embedded).toBeGreaterThan(0);
    expect((drawn + embedded) / all).toBeCloseTo(1, 6);
    if (process.env.TELL) console.log(i, 'embedded over all', embedded / all, 'over the clusters under 10 Myr', embedded / knots);
  }
});
