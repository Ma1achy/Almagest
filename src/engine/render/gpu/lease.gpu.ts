import { attempt, attemptAsync, failed, type Result } from '../../../core/result';
import { cancelled } from '../../../core/workers/spawn';
import { MemoryPressure, Refused } from './recovery/state';

type LeaseFault = { kind: 'changed' } | { kind: 'mapping'; cause: unknown } | { kind: 'create'; label: string; cause: unknown };

export class Lease {
  active = true;
  relief = 0;
  refusals = 0;
  private readonly pending = new Set<Promise<void>>();

  async settled() { await Promise.all(this.pending); }

  constructor(readonly device: GPUDevice, public tier: number, readonly fail: (error: unknown) => void) {}

  async map(buffer: GPUBuffer): Promise<Result<void, LeaseFault>> {
    const read = await attemptAsync(() => buffer.mapAsync(GPUMapMode.READ), cause => ({ kind: 'mapping', cause } as const));
    if (read.ok && this.active) return read;
    buffer.destroy();
    if (!this.active || !read.ok && cancelled(read.error.cause)) return failed({ kind: 'changed' });
    if (!read.ok) this.fail(new Error('Readback mapping failed. ' + String(read.error.cause), { cause: read.error.cause }));
    return read;
  }

  scope<T>(label: string, create: () => T): Result<T, LeaseFault> {
    if (!this.active) return failed({ kind: 'changed' });
    const filters: GPUErrorFilter[] = ['out-of-memory', 'internal', 'validation'];
    let opened = 0;
    const made = attempt(() => {
      for (const filter of filters) { this.device.pushErrorScope(filter); opened++; }
      return create();
    }, cause => ({ kind: 'create', label, cause } as const));
    const validation = this.validate(label, opened, this.relief);
    this.pending.add(validation);
    void validation.then(() => this.pending.delete(validation), this.fail);
    return made;
  }

  private async validate(label: string, count: number, relief: number) {
    const results = Array.from({ length: count }, () =>
      attemptAsync(() => this.device.popErrorScope(), cause => ({ kind: 'scope', cause } as const)));
    const errors = await Promise.all(results);
    if (!this.active || relief !== this.relief) return;
    for (let i = count - 1; i >= 0; i--) {
      const result = errors[i]!;
      if (result.ok && !result.value) continue;
      this.refusals++;
      if (!result.ok) this.fail(new Refused(label, 'Could not check graphics errors. ' + String(result.error.cause)));
      else if (i === count - 1) this.fail(new MemoryPressure('GPU memory pressure during ' + label));
      else this.fail(new Refused(label, result.value!.message));
      return;
    }
  }
}
