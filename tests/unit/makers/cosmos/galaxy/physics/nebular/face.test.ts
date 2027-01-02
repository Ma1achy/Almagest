import { expect, it } from 'vitest';
import { NONE } from '../../../../../../../src/universe/common';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import { placeParts } from '../../../../../../../src/universe/address/place-key';
import { YEAR_STEPS } from '../../../../../../../src/universe/time/clock';
import galaxy from '../../../../../../../src/makers/cosmos/galaxy/laws/plug';
import plug from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/plug';

const universe = { seed: 1, how: NONE }, address = 'record/usual-spiral';
const take = facesFor([plug, galaxy], universe)(plug);
async function open(key: string, moment = 0n) {
  const face = await take('nebulae');
  if (!face.ok) throw Error(face.error.kind);
  const answer = await face.value.of({ address: key, moment });
  if (!answer.ok) throw Error(JSON.stringify(answer.error));
  return answer.value;
}

it('resolves the brightest living source even in a merged front and gives every child a place', async () => {
  const { children, near } = await open(address);
  expect(new Set(children.map(child => child.address)).size).toBe(children.length);
  expect(children.every(child => placeParts(child.address).ok)).toBe(true);
  const region = children.find(child => child.form === 'hii-region')!;
  expect(region.source?.massSun).toBe(region.progenitorMassMsun);
  expect(region.address.startsWith(region.source!.address + '>')).toBe(true);
  expect(near(region.atPc, 0, 1)).toEqual([region]);
  for (const kind of ['remnant', 'ionised', 'planetary', 'dark', 'reflection']) expect(children.some(child => child.kind === kind)).toBe(true);
  const args = ['at', region.address];
  const result = await plug.verbs[0]!.answer({ ...universe, args, address, flags: {}, take, moment: 0n });
  expect(result).toEqual({ ok: true, value: region });
});

it('uses the cell footprint for gas and dust and the clock for catalogue nebulae', async () => {
  const key = '10/273/448/247/0';
  const first = await open(key);
  const narrow = first.gas([100, 0, 0], 1), wide = first.gas([100, 0, 0], 2000);
  expect(narrow.ok && wide.ok).toBe(true);
  if (!narrow.ok || !wide.ok) return;
  expect(narrow.value.ionisedCm3).toBeGreaterThan(0);
  expect(narrow.value.darkMsunPc3).toBeGreaterThan(wide.value.darkMsunPc3);
  expect(narrow.value.lightLsunPc3).toBeGreaterThan(wide.value.lightLsunPc3);
  expect(first.gas([0, 0, 0], -1)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  const later = await open(key, YEAR_STEPS * 1000n);
  const shell = first.children.find(child => child.kind === 'planetary')!;
  expect(later.children.find(child => child.address === shell.address)?.radiusPc).not.toBe(shell.radiusPc);
});

it('reads the gas field without opening a stellar census', async () => {
  const args = ['gas', address, '8200', '0', '0', '2'];
  const result = await plug.verbs[0]!.answer({ ...universe, args, address, flags: {}, take, moment: 0n });
  expect(result).toMatchObject({ ok: true, value: { temperatureK: expect.any(Number), smallDustMsunPc3: expect.any(Number) } });
});

it('maps gas at the centre and width of each region through its own plug', async () => {
  const fields = await plug.fields.open();
  const asked = { address, moment: 0n };
  const gas = await take('gas-levels');
  if (!gas.ok) throw Error(gas.error.kind);
  const source = await gas.value.of(asked);
  if (!source.ok) throw Error(source.error.kind);
  const expected = source.value.gas([8200, 0, 0], 2);
  if (!expected.ok) throw Error(expected.error.kind);
  const site = { point: { discKpc: [8.2, 0, 0] }, region: () => ({ sigmaPc: 2 }) };
  const values = [];
  for (const field of fields) {
    const made = await field.from!(asked, take);
    if (!made.ok) throw Error(made.error.kind);
    values.push(made.value(site as Parameters<typeof made.value>[0]));
  }
  const sample = expected.value;
  expect(values).toEqual([sample.cosmicEvCm3, sample.magneticMicroG, sample.molecularCm3, sample.ionisedCm3, sample.dustPerGas]);
});
