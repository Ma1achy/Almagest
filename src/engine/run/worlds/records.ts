import type { Frame } from '../../../core/physics/frames/coordinates';
import { broken } from '../../../core/result';
import type { StarSystem } from '../../../universe/systems/record';

const byFrame = new WeakMap<Frame, StarSystem>();

export function systemOfFrame(frame: Frame) {
  return byFrame.get(frame) ?? broken('Register the record when making a system frame');
}

export function recordSystem(frame: Frame, record: StarSystem) {
  byFrame.set(frame, record);
  return frame;
}

export class SystemRecords {
  private sent = new Map<string, StarSystem>();

  changes(known: readonly Frame[]) {
    let count = 0, changed = false;
    for (const frame of known) {
      if (frame.kind !== 'system') continue;
      const record = byFrame.get(frame);
      if (!record) continue;
      count++;
      if (this.sent.get(frame.id) !== record) changed = true;
    }
    if (!changed && this.sent.size === count) return;
    this.sent = new Map();
    for (const frame of known) {
      const record = byFrame.get(frame);
      if (record) this.sent.set(frame.id, record);
    }
    return this.sent;
  }
}
