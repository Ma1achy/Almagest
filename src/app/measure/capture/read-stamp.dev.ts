import { succeeded, type Result } from '../../../core/result';
import { unusable } from '../../../session/agent-tools/answer';
import type { VerbFault } from '../../../session/plug/contract';

export function readStamp(build: string): Result<unknown, VerbFault> {
  const stamp = window.screenStamp;
  if (!stamp) return unusable('Open the page with ?stamp=1');
  const rows = stamp.rows().map(row => [row.tick, Math.round(row.clock * 1000) / 1000, row.picture]);
  return succeeded({ build, layout: stamp.layout, columns: ['tick', 'clock', 'picture'], rows });
}
