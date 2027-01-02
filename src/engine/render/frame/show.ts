import { profileMs } from '../../../core/tape/profile';
import type { FrameReading } from '../level/world';
import type { Hosts } from './hosts';

export function showFrame<F>(hosts: Pick<Hosts<F>, 'prepare' | 'draw' | 'readings'>, frame: F, reading?: FrameReading) {
  const begin = profileMs();
  hosts.prepare(frame);
  const placed = profileMs();
  const drawn = hosts.draw(frame);
  const submitted = profileMs();
  if (reading) {
    reading.drawn = drawn;
    reading.hostBytes = 0;
    for (const host of hosts.readings) reading.hostBytes += host.bytes;
    reading.ms.place = placed - begin;
    reading.ms.draw = submitted - placed;
    reading.ms.count = profileMs() - submitted;
  }
  return drawn;
}
