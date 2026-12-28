import { expect, it, vi } from 'vitest';
import { Fins } from '../../../../../src/makers/land/terrain-processes/landforms/erosion/towers';

it('fits each rock fin once across a vertical column and repeats the result after eviction', () => {
  const rock = new Fins(13);
  const height = vi.spyOn(rock, 'height');
  const column = () => Array.from({ length: 12 }, (_, z) => rock.solid(-4, 3, z * 3, 0.05));
  const samples = column();
  expect(height.mock.calls.length).toBeGreaterThan(0);
  const reached = new Set(height.mock.calls.map(([x, y]) => [x, y].join(',')));
  expect(height.mock.calls.length, 'Reuse fitted heights within each column').toBe(reached.size);
  for (const offset of [-900, 400, 800]) rock.solid(offset, offset, 2, 0.5);
  expect(column()).toStrictEqual(samples);
  rock.s = 27;
  const changed = column();
  expect(changed).toStrictEqual(Array.from({ length: 12 }, (_, z) => new Fins(27).solid(-4, 3, z * 3, 0.05)));
});
