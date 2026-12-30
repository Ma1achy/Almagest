import { expect, it } from 'vitest';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { verbNamed } from '../../../../src/session/plug/register';
import { NONE } from '../../../../src/universe/common';
import { steps } from '../../../../src/universe/time/clock';

const address = '10/263/248/270/0>0/0/0/0/24222>C5';
const river = ['-48.42435041991788', '-156.01211456413472'];
const shore = ['-47.70552734740879', '-155.38569573334863'];
const offshore = ['-47.97978060130087', '-149.52498232822444'];
const stormId = 'low:S:2:1:-1';
// source: rain, waves and runoff follow the climate of 10465e9c8, with the sea's measured reflectance and the heat the soil stores
const landfallS = 43_200;
const dayS = 86_400;
const universe = { seed: 11, how: NONE };
const takes = facesFor(plugs, universe);
const ask = async (name: string, args: string[], timeS: number, flags: Record<string, string> = {}) => {
  const { plug, card } = verbNamed(name)!;
  return card.answer({ ...universe, address: null, moment: steps(timeS), args, flags, take: takes(plug) });
};

it('follows Fenoel from offshore to coastal rain', async () => {
  const fromOrbit = await ask('storm', [address, ...offshore, stormId], landfallS - dayS, { height: '80000' });
  expect(fromOrbit).toMatchObject({ ok: true, value: { id: stormId, name: 'Fenoel' } });
  const landfall = await ask('storm', [address, ...river, stormId], landfallS);
  expect(landfall).toMatchObject({ ok: true, value: { id: stormId, precipitationMmH: expect.closeTo(0.5035, 3) } });
}, 120_000);

it('reads the coastal wind waves where no dated swell reaches the shore during Fenoel', async () => {
  const incoming = await ask('water', ['waves', address, ...shore], landfallS, { distance: '10' });
  expect(incoming).toMatchObject({ ok: true, value: { wave: {
    significantHeightM: expect.closeTo(1.0642, 3), swellSignificantHeightM: 0,
  } } });
}, 120_000);

it('reads routed runoff at landfall and one day later', async () => {
  const atShore = await ask('water', ['runoff', address, ...river], landfallS, { distance: '200000' });
  const aDayLater = await ask('water', ['runoff', address, ...river], landfallS + dayS, { distance: '200000' });
  expect(atShore).toMatchObject({ ok: true, value: { runoffM3S: expect.closeTo(449.13, 1) } });
  expect(aDayLater).toMatchObject({ ok: true, value: { runoffM3S: expect.closeTo(644.76, 1) } });
}, 120_000);
