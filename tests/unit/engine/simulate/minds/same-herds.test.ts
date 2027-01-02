import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { tileSpot } from '../../../../../src/engine/simulate/minds/inventory';
import motion from '../../../../../src/engine/simulate/motion/plug';
import { placeParts } from '../../../../../src/universe/address/place-key';
import { sessionFor } from '../../render/frame/session';

// source: OURS, the herds of 7051420af at 100000 s of the clock; three of A2 renewed when the slope and the sea round a place came to be read in cells of 300 m (an animal more, or one a step aside); four of A2 renewed when trees of other worlds and of made scenes left the plants of Earth-like ones (c52742222); a tile with the number of its nearest animals, at most 400, and the words of where each stands and what it does
const A2 = [
  ['5/13/2689/3847', 3, 'cc8a6c3ed876'],
  ['0/13/5591/4585', 400, '28233eacdad7'],
  ['2/13/6557/3906', 111, '96b000e702a3'],
  ['5/13/2224/3499', 392, 'f463917e8579'],
  ['5/13/3084/4002', 1, '31cb0aeeb05e'],
  ['2/13/6890/3350', 53, '212041ebbe65'],
  ['5/13/2493/3727', 53, '9f3dc26096ce'],
  ['0/13/5833/4668', 400, '0fa758267bd0'],
  ['2/13/6674/3696', 115, 'cbe3c530895c'],
  ['2/13/6490/4036', 400, '6322ba43da50'],
] as const;
const A1 = [
  ['0/13/4096/4096', 11, '87a3ddb0c586'],
  ['2/13/5987/5380', 2, '37eb54c88cc5'],
  ['2/13/5770/6443', 1, '5fc9c0069f7c'],
  ['2/13/6165/4799', 3, 'c44954bd572e'],
  ['0/13/4305/4162', 2, 'b4e015be8d57'],
  ['2/13/6051/5154', 2, '812033db0e11'],
  ['2/13/5815/6172', 1, '20c1b3ace2bd'],
  ['2/13/6245/4586', 1, '60c922811bd0'],
  ['2/13/5951/5524', 2, '3e5edcb5f880'],
  ['2/13/5745/6618', 1, 'dca2e872e8f7'],
] as const;

it.each([['10/273/448/247/0>11/0/1/0/43>A2', A2], ['10/35/-9/-16/0>9/0/1/1/69>A1', A1]])('sows the same herds as before at ten places of %s, in whatever order they are visited', async (world, places) => {
  const moment = 100000n << 32n, take = (await sessionFor(1, defaultCamera()).faces()).take({ ...motion, id: 'survey', reads: ['ground', 'minds', 'life'] } as never);
  const ground = await atPlace(take, 'ground', { address: world, moment });
  if (!ground.ok) expect.fail(JSON.stringify(ground.error));
  const asked = { address: world, moment }, [one, other] = await Promise.all([atPlace(take, 'life', asked), atPlace(take, 'life', asked)]);
  if (!one.ok || !other.ok) expect.fail('the life of ' + world);
  expect(one.value, 'who asks at once for the life of a world shares it').toBe(other.value);
  for (let k = 0; k < 40; k++) {
    const z = 1 - 2 * (k + 0.5) / 40, r = Math.sqrt(1 - z * z), spot = { direction: [r * Math.cos(2.4 * k), r * Math.sin(2.4 * k), z] as [number, number, number], cellM: [10, 21, 300, 5000][k % 4]! };
    const { reliefAt, at } = ground.value, alone = reliefAt!(spot), whole = at(spot);
    if (!alone.ok || !whole.ok) expect.fail('a height');
    expect(alone.value, 'a height alone is that of the whole place').toBe(whole.value.reliefM);
  }
  for (const [tile, count, words] of [...places].reverse()) {
    const address = `${world}>ground ${tile}`, parts = placeParts(address), minds = await atPlace(take, 'minds', { address, moment });
    if (!parts.ok || !parts.value.ground || !minds.ok) expect.fail(address);
    const herds = await minds.value.herds!(), spot = tileSpot(address, parts.value.ground, ground.value.radiusM);
    if (!herds.ok) expect.fail(JSON.stringify(herds.error));
    const near = herds.value.near({ direction: spot.direction, cellM: spot.cellM }, 2000, 400);
    if (!near.ok) expect.fail(JSON.stringify(near.error));
    const kind = near.value[0]!.species, alone = herds.value.near({ direction: spot.direction, cellM: spot.cellM }, 2000, 400, { of: species => species === kind });
    if (count < 400) expect.soft(alone.ok && alone.value.map(({ address: of }) => of), 'a kind asked for alone').toEqual(near.value.filter(({ species }) => species === kind).map(({ address: of }) => of));
    const told = near.value.map(({ address: of, atM, doing }) => `${of.split('/').slice(-4).join('/')}@${atM.slice(0, 2).map(v => v.toFixed(1)).join()}:${doing}`).join(' ');
    expect.soft([near.value.length, createHash('sha256').update(told).digest('hex').slice(0, 12)], address).toEqual([count, words]);
  }
}, 600_000);
