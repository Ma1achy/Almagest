import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import * as lattice from '../../../../src/core/random/lattice.twin';

// source: the pre-consolidation streams at adcba99ea, negative cells and the high bits of 256 seeds.
const streams = {
  latticeBark: '3ba8683ac5b8483d8843ed70be22faa5c2169a3cd770270beadc3d6e39118bd0',
  latticeDebris: 'c991d47b050d595b205f6fee2df96e90b9ba6d51924afff69073f41aab4e0da6',
  latticeFinish: '65957f96183764a2f4f3103836162b4ad72e5df8083e9fdc74ce2e1376edd477',
  latticeFlight: 'aa91114fa6d050b6bf4482f30d68e027331e48464bbc208bbccf5dde60da8442',
  latticeGas: '3189190410b3b5f87256f2a70677c1df31e09401792ca74387941fab6ad14165',
  latticeMaterial: '2ba7063669880d13c2644f7a9e58463c3845eac2b26d300041fca9d8efca9590',
  latticeMix: 'd9264a1356b0f21b030a03c4ef71bef92b4f5363689657e21108efa121a6d999',
  latticePage: '80f56945fa7c4083f9a5a5bb0e51cfa96acf076fcfd0370f96e44ee921ff5670',
  latticeRing: '5339e6914f5f030c187bc817427b02ca018fa08097c9b650b36be01d65389bc0',
  latticeSkin: '233938991d5fd003793458dcb8be257f4b5a1880ef624dd4052191a2cece31ef',
  latticeStar: 'a9eb8dc32b5201895abcf4e6759a5c4fdd095570a639523c11071137420d7b47',
  latticeSum: '8db4c34c33f7b9c6a64d440c7b2e4297e8356f2e23e1aff7f717546fb7727d0f',
  latticeTerrain: '591e56cc235111341978d0615d5dac99fdcdbf1791c055ee980968299a19ae73',
  latticeWater: '3e9cdffbf416ae8e40d6e0ec57f0f6deb094cf6b46b798f2bbb58b18a64d1d1e',
  latticeWeather: '886a756916f5a089a2eb963b64abf402fffca8afbf6551bab96f9fb894c09168',
  latticeXor: '20c7750e831411282719c5a3c7d61fcad66e00935ccb61a0888d37575d935f19',
};

for (const [name, digest] of Object.entries(streams)) {
  it('keeps every word of ' + name, () => {
    const stream = lattice[name as keyof typeof streams];
    const words = new Uint32Array(256 * 128);
    for (let seed = 0; seed < 256; seed++) for (let k = 0; k < 128; k++) {
      words[seed * 128 + k] = k === 0
        ? stream(-1, -2147483648, 0x7fffffff, seed - 128)
        : stream(Math.imul(k - 64, 0x45a8b37), seed - k, k * seed - 99999, Math.imul(seed, 0x94647aa1));
    }
    expect(createHash('sha256').update(words).digest('hex')).toBe(digest);
  });
}
