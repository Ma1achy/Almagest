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
const checksums = {
  spiral: {
    stars: 'b859dae5689addc4464630ae2436f3375d34394403c96271c13138144a14747d',
    order: 'e90e41df585d597e4368027fa467f367301de8e0a9080900a55700f3a9d33ba7',
    donors: '63ba193ec083ff649fb46f41ad6586ac63045f08bf74e9c7b38f5b4c25dc830a',
    clusters: 'b6a2a25e41f29c261c6b030e229adfa64d892ad4a7792c450ebaf0740aab9e35',
    discs: '84661ad15f47f20b2e5a9def5993c96303c1fb0933e4110458fe4ee5a379cdcb',
  },
  barred: {
    stars: '592c09b85093e04b0be8747374374486eca6999cb0435d15675a125e35cf8910',
    order: '6e78fda343a328784a30168318b19a7d4e04a1a8e99c6ed6f7486dcc686593b9',
    donors: '0e3528d54e4e0fb0270ac64478e9031800ea5646b7100f51c5699e2b70bc489c',
    clusters: '6ec6e9f7337477cca1fe55001e37fef605ce27a2c8022a566ce088bfaa254355',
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
    stars: '04d2f968ee1b0b2ca44467f600033f374063caed53272fcf69e6869e344df739',
    order: 'd7e0c2f285fd2411478555df16a57921259d803bb65e36fc994a2fbe47bcc0d0',
    donors: 'b6fa3a40e1c265d6c18032dae309346b79601a12e1ae706fdbcb277ef96a3675',
    clusters: '5cbd7e6da60363974afba1c85b0edb6c5164ff98c7e9876c1d252b643be5e44d',
    discs: 'c862bd5afed2dc18bba8d26e13132b97dbac1ec1c752dcbd08cc2e75534cc4e2',
  },
  milky_way: {
    stars: 'ee10176698da5de456e79dea638c784614029397bdf492052bed861791c19779',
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
