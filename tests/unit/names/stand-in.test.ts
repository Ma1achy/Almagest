import { expect, it } from 'vitest';
import { succeeded } from '../../../src/core/result';
import { standIns } from './stand-in';

it('takes the words of a face in a stand-in and refuses others in the types, and says which face is missing', async () => {
  const take = standIns({ ground: { at: () => succeeded({ rockId: 'basalt', reliefM: 25 }) } });
  // @ts-expect-error the ground tells its relief over the figure of its world, and no longer a height
  standIns({ ground: { at: () => succeeded({ rockId: 'basalt', heightM: 25 }) } });
  // @ts-expect-error the same of the one that tells the relief alone
  standIns({ ground: { heightAt: () => succeeded(3) } });
  expect((await take('ground')).ok).toBe(true);
  expect(await take('crust')).toEqual({ ok: false, error: { kind: 'not-in-yet', face: 'crust', asker: 'a test' } });
});
