import { expect, it } from 'vitest';
import { NONE } from '../../../../../../src/universe/common';
import { facesFor } from '../../../../../../src/session/plug/faces';
import galaxy from '../../../../../../src/makers/cosmos/galaxy/laws/plug';
import gravity from '../../../../../../src/makers/cosmos/galaxy/physics/plug';
import { galaxyAt } from '../../../../../../src/makers/cosmos/galaxy/laws/place';
import { parse, wordsOf } from '../../../../../../src/ui/verbs.mjs';

const universe = { seed: 1, how: NONE };
const take = facesFor([gravity, galaxy], universe)(gravity);
const address = '10/273/448/247/0', moment = 0n;

it('reads the dated catalogue halo in SI units, and is not worked out at a child, whose pull is asked at the galaxy', async () => {
  const face = await take('gravity'), provider = await take('galaxy');
  expect(face.ok && provider.ok).toBe(true);
  if (!face.ok || !provider.ok) return;
  const field = await face.value.of({ address, moment }), child = await face.value.of({ address: address + '>8/12/3/0/17', moment });
  const laws = await provider.value.of({ address, moment });
  expect(field).toMatchObject({ ok: true });
  if (!field.ok || !laws.ok) return;
  const state = galaxyAt(laws.value, [8.2, 0, 0], moment);
  expect(state.ok).toBe(true);
  if (!state.ok) return;
  const pull = state.value.pull;
  expect(child.ok && child.value.pullMS2([8200, 0, 0])).toMatchObject({ ok: false, error: { kind: 'nothing-there', what: expect.stringContaining(address) } });
  expect(field.value.pullMS2([8200, 0, 0])).toEqual({ ok: true, value: pull.accelerationMPerS2 });
  expect(field.value.potentialM2S2([8200, 0, 0])).toEqual({ ok: true, value: pull.potentialKm2S2 * 1e6 });
  const verb = gravity.verbs[0]!;
  const { args, flags } = parse(wordsOf(verb.example));
  const asked = await verb.answer({ ...universe, flags, take, args, address, moment });
  expect(asked).toMatchObject({ ok: true, value: { darkDensityMsunPc3: pull.darkDensityMsunPc3 } });
  expect(field.value.pullMS2([NaN, 0, 0])).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('passes a missing galaxy provider through the plug', async () => {
  const field = await facesFor([gravity], universe)(gravity)('gravity');
  expect(field.ok && await field.value.of({ address, moment })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'galaxy' } });
});
