import { expect, it } from 'vitest';
import type { FrameReading } from '../../../../../src/engine/render/level/world';
import { surveyed } from '../../../../../src/session/inquiry/survey/index';
import type { BareSelection } from '../../../../../src/session/selection';

it('calls no cell too coarse that has nothing finer, and still tells one that waits for finer ones', () => {
  const facts: Readonly<Record<string, object>> = { steam: { level: 3, finest: true }, cloud: { level: 2, finest: false } };
  const selection = { about: (address: string) => facts[address], homes: { moves: [] } } as unknown as BareSelection;
  const choices = Object.entries({ steam: 479, cloud: 7, page: 3 }).map(([address, errorPx]) => ({ level: 'cells of ' + address, address, errorPx, radiusPx: 90, distanceM: 1 }));
  expect(surveyed(selection, { choices, late: [], chosen: {} } as unknown as FrameReading).coarse)
    .toEqual([{ level: 'cells of cloud', count: 1, address: 'cloud', errorPx: 7 }, { level: 'cells of page', count: 1, address: 'page', errorPx: 3 }]);
});
