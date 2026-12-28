import { describe, expect, it } from 'vitest';
import plug from '../../../../../../src/makers/cosmos/galaxy/laws/plug';
import { plugs } from '../../../../../../src/session/plug/cards';
import { plugFaults } from '../../../../../../src/session/plug/register';

const ask = (...args: string[]) => plug.verbs[0]!.answer({ args } as never);

describe('the laws are asked like any system', () => {
  it('is on the register, without a fault', () => {
    expect(plugs.map(p => p.id)).toContain('galaxy-laws');
    expect(plugFaults(plugs)).toEqual([]);
  });
  it('answers for a place and for a field, and says what it cannot', async () => {
    expect(await ask('at', 'milky-way', '8.2', '0', '0')).toMatchObject({ ok: true, value: { radiusKpc: 8.2 } });
    expect(await ask('field', 'milky-way', 'gas.hydrogen', 'face', '4')).toMatchObject({ ok: true, value: { cells: 4, unit: 'per cm^3' } });
    expect(await ask('field', 'milky-way', 'nothing', 'face')).toMatchObject({ ok: false, error: { kind: 'usage' } });
  });
});
