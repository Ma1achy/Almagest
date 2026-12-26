import { expect, it, vi } from 'vitest';
import { FlightWait } from '../../src/app/flight-wait';

const later = () => new Promise(done => setImmediate(done));

it('takes no frame while anything in it waits, however long that is', async () => {
  const wait = new FlightWait(), done = vi.fn(), rows = [17, 9, 9, 0].map(late => ({ late, error: '' }));
  const refresh = vi.fn(() => rows[refresh.mock.calls.length - 1]!), frame = wait.settle({ late: 22, error: '' }, refresh).then(done);
  for (let i = 0; i < 3; i++) { wait.wake(); await later(); expect(done).not.toHaveBeenCalled(); }
  wait.wake();
  await frame;
  expect(done).toHaveBeenCalledExactlyOnceWith(rows[3]);
  expect(refresh).toHaveBeenCalledTimes(4);
});

it('gives a fault back at once', async () => {
  const wait = new FlightWait(), result = { late: 8, error: 'Placement failed' }, frame = wait.settle({ late: 8, error: '' }, () => result);
  wait.wake();
  expect(await frame).toBe(result);
});
