import { expect, it } from 'vitest';
import { USUAL_UNIVERSE } from '../../../../../../src/core/random/universe';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { askBare } from '../../../../../../src/ui/agent/serve.dev';
import { SECOND, steps, YEAR_S } from '../../../../../../src/universe/time/clock';
import { sessionFor } from '../../../../engine/render/frame/session';

interface Reading {
  readonly address: string;
  readonly pairs: readonly {
    readonly nova: {
      readonly next: { readonly at: string };
      readonly previous: { readonly at: string };
      readonly shell: { readonly radiusM: number; readonly speedMS: number; readonly ageYears: number } | null;
    };
  }[];
}

async function readPair(moment: bigint): Promise<Reading> {
  const session = sessionFor(USUAL_UNIVERSE, defaultCamera(1, 1));
  session.clock.now = moment;
  return (await askBare(session, ['stellar', 'kept', 'dwarf-nova'])).value;
}

it('follows the kept feeding pair from before a nova to its shell', async () => {
  const sample = await readPair(0n);
  expect(sample).toMatchObject({
    address: 'dwarf-nova',
    pairs: [{ eater: 'A', giver: 'B', kind: 'white dwarf', rateKgS: 2e13, throughKgS: 3.2e14, disc: 'outburst' }],
  });
  const time = BigInt(sample.pairs[0]!.nova.next.at);
  const before = await readPair(time - SECOND);
  const eruption = await readPair(time);
  const after = await readPair(time + steps(20 * YEAR_S));
  expect(before.pairs[0]!.nova.next.at).toBe(String(time));
  expect(eruption.pairs[0]!.nova.previous.at).toBe(String(time));
  expect(eruption.pairs[0]!.nova.shell).toBeNull();
  const shell = after.pairs[0]!.nova.shell!;
  expect(shell.ageYears).toBe(20);
  expect(shell.radiusM).toBe(20 * YEAR_S * shell.speedMS);
  expect(await readPair(0n)).toEqual(sample);
});
