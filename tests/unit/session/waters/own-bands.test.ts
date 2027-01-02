import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { waterBands } from '../../../../src/makers/land/waters/light/incident';
import { openWaterLight } from '../../../../src/session/waters/light';
import { HOME_SYSTEM_KEY } from '../../../../src/universe/address/home';
import { standIns } from '../../names/stand-in';

const asked = vi.hoisted(() => [] as unknown[]);
vi.mock('../../../../src/engine/simulate/light/air-light', () => ({ withAirLight: async (light: unknown, bands: unknown) => { asked.push(bands); return { ok: true, value: light }; } }));

it('asks a hand for the table of the very bands that the water reads', async () => {
  await openWaterLight(standIns({ light: { incident: () => succeeded({}) } }), { address: HOME_SYSTEM_KEY + '>Earth' as never, moment: 0n });
  expect(asked).toEqual([waterBands]);
});
