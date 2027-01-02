import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { firstStars, galaxyJobs, madeGalaxy } from '../../../../../src/engine/render/web/galaxy-work';
import { gasDiscsOf } from '../../../../../src/engine/render/volume/light/galaxy-midplanes';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { defaultParams, makeGalaxyPopulation, PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';

const cases = {
  spiral: PRESETS.spiral,
  barred: PRESETS.barred,
  elliptical: PRESETS.elliptical,
  merger: PRESETS.antennae_merger,
  milky_way: findScenario('milky_way').params,
};

// source: Packed rows and IEEE-754 values from the original galaxy maker for the inputs below.
// source: the stars of spiral, barred, merger and Milky Way changed with 1e92702e0, the lens of the bar and few young stars beside it;
// those of the Milky Way also with dcb043bcb, births on the ridges of its shocks, 207248539, the real stars near the Sun on their side, and f6e77e50e, its mirror
// source: the exact arithmetic of e62d8564f moved no number of the five by more than a part in 10^11
const checksums = {
  spiral: {
    stars: 'b859dae5689addc4464630ae2436f3375d34394403c96271c13138144a14747d',
    order: 'e90e41df585d597e4368027fa467f367301de8e0a9080900a55700f3a9d33ba7',
    donors: '7ba786dd029f27d91670d448ea76a17eb5a0b7eb96ee5b4eb4eb2633989735ce',
    clusters: 'e43a89dfffc347ea173ec6412d61d3baa7f94666b85d52323699ff645dfd7dbf',
    discs: 'ff827988dade3641db197b035cade5dcc32c08a38952f121d5fb44d561e24cdb',
  },
  barred: {
    stars: '592c09b85093e04b0be8747374374486eca6999cb0435d15675a125e35cf8910',
    order: '6e78fda343a328784a30168318b19a7d4e04a1a8e99c6ed6f7486dcc686593b9',
    donors: 'cb8c861a19175f69bceaf6219fea3bed36c5ac905e78afa896ced2a4cc24e850',
    clusters: 'e3ab922021a10e0808c8cc6949e03f91941668b2f5a14f29aeeb8284b87d2755',
    discs: 'c2c36b86a563c786f58eb5553d6ab0e07389a29a33036bfd1f7c68f1162e6cf1',
  },
  elliptical: {
    stars: '78ab8ed3f4d9045c40e2169a7d2422a4e6e213188efe11a3d403bc9d04fa3668',
    order: 'd241251880815d36f5352144a9866c07d19d2f00624a94c80dc0fc7c1de761a3',
    donors: '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
    clusters: '3645c490182a0107e3b9ed4989cb959e08c16c8391d4fb9dad48d315c5fcb53d',
    discs: '2a42cd70adf8d2aff6cd5555593689d33e2335ee095d794f69612c85eb8b419a',
  },
  merger: {
    stars: '04d2f968ee1b0b2ca44467f600033f374063caed53272fcf69e6869e344df739',
    order: 'd7e0c2f285fd2411478555df16a57921259d803bb65e36fc994a2fbe47bcc0d0',
    donors: '08416d04da3473518c0e47fc95c37a6361e14176a15beab98cce3b6fe270648a',
    clusters: '0ecd9d3e9f8ecb14e852b76a2b7fa2572771d73a7d6dbe93fbaa265b775008e9',
    discs: '6b01475118481fcf5a0dcd879ef766a59f2622765825229447b57b4762c6a748',
  },
  milky_way: {
    stars: 'ee10176698da5de456e79dea638c784614029397bdf492052bed861791c19779',
    order: 'af42cae619ecb289defba004271f03a07ade54e2ce71ce33b0dbcf060a2ebbca',
    donors: '4c2c813e34c58eb9ed616c8acfc544b97449df36312271f6ccee11f8af09bae9',
    clusters: '89aa57aaf86da8d0fdb0fba8c3e9d5922df6ce795cd914b4bfc76fc829138d9c',
    discs: '19d98584c559d98534567b568744caf080db7ce8668fbcb2c82df6b8f009b2f1',
  },
};

function bits(value: object): string {
  return createHash('sha256').update(JSON.stringify(value, (_, row) => {
    if (ArrayBuffer.isView(row)) return Buffer.from(row.buffer, row.byteOffset, row.byteLength).toString('hex');
    if (typeof row === 'number') {
      const bytes = Buffer.alloc(8);
      bytes.writeDoubleLE(row);
      return bytes.toString('hex');
    }
    return row;
  })).digest('hex');
}

it.each(Object.keys(cases) as (keyof typeof cases)[])('preserves the %s galaxy records bit for bit', { timeout: 120_000 }, name => {
  const params = defaultParams({ ...cases[name], nStellar: 1200, smallNebulae: false, enableFractalDust: false, nDustEmit: 0 });
  const made = madeGalaxy(params);
  const data = makeGalaxyPopulation(params, { obRootDonorSceneRevision: name });
  expect({
    stars: bits(made.stars),
    order: bits(made.order),
    donors: bits(data.obRootDonors ?? []),
    clusters: bits(data.structureCtx.clusters ?? []),
    discs: bits(gasDiscsOf(data)),
  }).toEqual(checksums[name]);
  expect(made.data).not.toHaveProperty('residuals');
  if (params.nFgStars === 0) expect(made.data.foreground).toBeUndefined();
});

it('delivers the first 256 marks and pauses while making the fine galaxy', () => {
  const params = defaultParams({ ...PRESETS.elliptical, nStellar: 1200 });
  const ask = { address: 'elliptical', epoch: 'today', params };
  const first = galaxyJobs.jobs.first.run(ask);
  const full = firstStars(params);
  expect(first.places.length).toBe(3 * 256);
  expect(first.places).toEqual(full.places.slice(0, first.places.length));

  const steps = galaxyJobs.jobs.made.steps(ask);
  const paused = steps.next();
  expect(paused.done).toBe(false);
  let next = steps.next();
  while (!next.done) next = steps.next();
  const whole = madeGalaxy(params);
  expect(bits(next.value.stars)).toBe(bits(whole.stars));
  expect(bits(next.value.order)).toBe(bits(whole.order));
  expect(bits(next.value.discs)).toBe(bits(whole.discs));
});
