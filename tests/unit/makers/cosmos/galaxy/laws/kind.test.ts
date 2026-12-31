import { expect, it } from 'vitest';
import { bandAroundUm } from '../../../../../../src/core/physics/light/spectrum/bands';
import { catalogueGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { discKind } from '../../../../../../src/makers/cosmos/galaxy/laws/structure/shape';
import { galaxySpectrum, bandPower } from '../../../../../../src/makers/cosmos/galaxy/physics/spectrum/galaxy';
import { addGalaxyLight } from '../../../../../../src/makers/shared/light/adapters/sky/galactic-light';
import type { EmissionPart } from '../../../../../../src/makers/shared/light/reading';
import { nuOfUm } from '../../../../../../src/core/physics/light/spectrum/domain';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

const spiral = async () => valueOf(await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address: '10/273/448/247/0', moment: 0n }));

it('names a galaxy that is drawn with arms a spiral', async () => {
  const { record } = await spiral();
  expect(record.drawn!.arms).toBe(2);
  expect(record.shape.kind).toBe('spiral');
  const plain = { armCount: 0, flocculence: 0, barStrength: 0 };
  expect([discKind(true, plain), discKind(false, plain), discKind(true, { ...plain, armCount: 2 })]).toEqual(['lenticular', 'irregular', 'spiral']);
});

it('gives the visible light of a galaxy as its finely sampled stars do', async () => {
  const { record } = await spiral(), lo = nuOfUm(1), hi = nuOfUm(.35), step = .004;
  const fine = galaxySpectrum(record.drawn!, Array.from({ length: Math.ceil(Math.log(hi / lo) / step) }, (_, i) => lo * Math.exp(i * step)));
  for (const um of [.44, .55, .65]) {
    const band = valueOf(bandAroundUm(um, .03)), parts: EmissionPart[] = [];
    addGalaxyLight({ target: 'galaxy', galaxyParams: record.drawn } as never, band, parts);
    const got = parts.find(({ name }) => name === 'Stellar populations')!.watts, right = 1e-7 * bandPower(fine, ['stars'], band.nuLoHz, band.nuHiHz);
    expect(Math.abs(got / right - 1)).toBeLessThan(.02);
  }
});
