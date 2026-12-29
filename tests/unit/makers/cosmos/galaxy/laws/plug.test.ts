import { describe, expect, it } from 'vitest';
import { buildLocalInventory } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import plug from '../../../../../../src/makers/cosmos/galaxy/laws/plug';
import { plugs } from '../../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { plugFaults } from '../../../../../../src/session/plug/register';
import { HOME } from '../../../../../../src/universe/address/home';
import { returnsAt } from '../../../../../../src/universe/census/returns';
import { NONE } from '../../../../../../src/universe/common';
import { FURTHEST_GYR } from '../../../../../../src/universe/time/limit';
import { keyOf } from '../../../../../../src/universe/rows';
import { YEAR_STEPS } from '../../../../../../src/universe/time/clock';
import { valueOf } from '../../../../names/value';

const universe = { seed: 1, how: NONE };
const address = keyOf(HOME);
const take = facesFor(plugs, universe)(plug);
const askAt = (moment: bigint, ...args: string[]) => plug.verbs[0]!.answer({
  ...universe, args, flags: {}, address, moment, take,
});
const ask = (...args: string[]) => askAt(0n, ...args);

describe('the laws are asked like any system', () => {
  it('is on the register, without a fault', () => {
    expect(plugs.map(p => p.id)).toContain('galaxy-laws');
    expect(plugFaults(plugs)).toEqual([]);
  });
  it('answers for a place and for a field, and says what it cannot', async () => {
    expect(await ask('at', 'milky-way', '8.2', '0', '0')).toMatchObject({ ok: true, value: { radiusKpc: 8.2 } });
    expect(await ask('field', 'milky-way', 'gas.hydrogen', 'face', '4')).toMatchObject({ ok: true, value: { cells: 4, unit: 'per cm^3' } });
    expect(await ask('field', 'milky-way', 'nothing', 'face')).toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(await ask('sing')).toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(await ask('at', 'none', '1', '2', '3')).toMatchObject({ ok: false, error: { kind: 'nothing-there', address: 'none' } });
    expect(await ask('at', 'milky-way', '8', '0', '0')).toMatchObject({ ok: true });
    expect(await ask('field', 'milky-way', 'field', 'edge', '4')).toMatchObject({ ok: true, value: { cells: 4 } });
  });
  it('asks the seeded catalogue at the visit date for explicit or visited addresses', async () => {
    const named = await ask('at', address, '8', '0', '0');
    expect(named).toMatchObject({ ok: true, value: { radiusKpc: 8 } });
    expect(await ask('at', 'here', '8', '0', '0')).toEqual(named);
    expect(await ask('at', '8', '0', '0')).toEqual(named);
    const slice = await ask('field', address, 'stars.mass', 'face', '4');
    expect(slice).toMatchObject({ ok: true, value: { cells: 4, unit: 'Msun/pc^3' } });
    expect(await ask('field', 'stars.mass', 'face', '4')).toEqual(slice);
    const earlier = await askAt(-1_000_000_000n * YEAR_STEPS, 'at', address, '8', '0', '0');
    expect(earlier).toMatchObject({ ok: true });
    expect(earlier).not.toEqual(named);
    const after = BigInt(FURTHEST_GYR) * 1_000_000_000n * YEAR_STEPS;
    expect(await askAt(after, 'at', address, '8', '0', '0')).toMatchObject({
      ok: false, error: { kind: 'outside-law', law: 'galaxy-evolution' },
    });
  });
  it('reports the delayed elements from the same birth history as the local inventory', async () => {
    const face = valueOf(await take('galaxy'));
    const laws = valueOf(await face.of({ address, moment: 0n }));
    const history = laws.params.births!;
    const ageGyr = history[0]!.oldGyr - 0.001;
    const radiiKpc = [0, laws.record.shape.discScaleKpc];
    for (const radiusKpc of radiiKpc) {
      const { sources } = buildLocalInventory(laws, radiusKpc, 0, 0.3, -ageGyr, 0);
      const returned = returnsAt(history, radiusKpc, ageGyr);
      expect(returned.r).toBe(0);
      expect(sources.r).toBe(sources.cc * returned.r);
      expect(sources.ia).toBe(sources.cc * returned.ia);
      expect(sources.agb).toBe(sources.cc * returned.agb);
    }
  });
});
