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
const checksums = {
  spiral: {
    stars: '7ce94dfac1d6565973889b2e5cea2ed11d86d2ad209275349d24f2cc6cc24903',
    order: 'b08f1472d50613ba15c4198927e844bf36a8d9836cb0a97799e702401f726353',
    donors: '44d0d5ae395657789620850ff861727e5d88f363376746f0f2eb133be800eae1',
    clusters: 'da3e1bd7e1beaba14cfe1abb31e2258c5996b11cd5235f87624f76bfb1c26757',
    discs: '84661ad15f47f20b2e5a9def5993c96303c1fb0933e4110458fe4ee5a379cdcb',
  },
  barred: {
    stars: 'a8a8a7258a3101b44e503718d557eb933146a87a838059b2ef0b08f28531637f',
    order: 'cd95549a92f4f8d2eb905657d0361c299d28bbbe62a1e76122f01ade66f2257d',
    donors: '38d3cdb53141677c044d6111b678ed44d23cf10686933f4be58ec51a19bea747',
    clusters: '59002862f6bc98f8337911719e95a2ab8791f179f363485622f9108b726b7503',
    discs: 'c2c36b86a563c786f58eb5553d6ab0e07389a29a33036bfd1f7c68f1162e6cf1',
  },
  elliptical: {
    stars: '78ab8ed3f4d9045c40e2169a7d2422a4e6e213188efe11a3d403bc9d04fa3668',
    order: 'd241251880815d36f5352144a9866c07d19d2f00624a94c80dc0fc7c1de761a3',
    donors: '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
    clusters: '3645c490182a0107e3b9ed4989cb959e08c16c8391d4fb9dad48d315c5fcb53d',
    discs: '33020840721b02b749a712b89633343d5791f0e7f5b1553f70859c6b0c2c84f5',
  },
  merger: {
    stars: 'cbdae7379f28089d6132cbac54d91c295829ad05ae5b31f4caaa369c9f7acfa3',
    order: 'd7e0c2f285fd2411478555df16a57921259d803bb65e36fc994a2fbe47bcc0d0',
    donors: 'bce6564d1f1d6767f5169b8032f1b2b7eacbbbb8a33b4e7373b0b0e44bedc16a',
    clusters: 'bc9882c69eb51f7b3a8f9f43e1b506dc315a0f3dce690506ce1a6370bce4afb2',
    discs: 'c862bd5afed2dc18bba8d26e13132b97dbac1ec1c752dcbd08cc2e75534cc4e2',
  },
  milky_way: {
    stars: 'da06357625ee86ff2581ce3b76a6f4901328b9112d9fb36515a18e5d59d33c0e',
    order: 'eb1a17db6187e21d62ba8b201bf8874d2583a004e99bff5b533f5d9ecf315f91',
    donors: 'bde2b9189ce0966823b2c111592608df462f7317bf6156b3a14f21c2e1375566',
    clusters: '5c0296a157ce54f5b20d1ab705ce30dbe7f71bfd88ba9899a006fe605c4a767c',
    discs: 'da2becf96ce4ca12e746b63dccd9ddcebb697f60ef61789d024cd51912a38041',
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
