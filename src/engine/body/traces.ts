import { groundTrace } from './tile-code';
import { computePipeline } from '../gpu/pipelines';
import { partsKey, readyFor } from './parts';
import type { PartLayer, TracePart } from './trace-part.gpu';

export class BodyTraces {
  readonly sets = new Map<string, GPUComputePipeline>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly refused = new Set<string>();
  private generation = 0;
  private target = '';
  private request = '';
  private reduced = '';

  constructor(private readonly device: GPUDevice, private readonly code: (parts: readonly TracePart[]) => string, private readonly again: () => void) {}

  async whole(): Promise<void> { while (this.pending.size) await Promise.all(this.pending.values()); }
  get tracing() { return this.pending.size > 0; }
  get holding() { return this.pending.has(this.target) || this.refused.has(this.target) && this.pending.has(this.reduced); }

  ask(system: string, parts: TracePart[], extra?: TracePart): void {
    const target = partsKey(parts);
    const request = JSON.stringify([system, target]);
    if (this.request !== request) { this.generation++; this.refused.clear(); this.request = request; }
    this.target = target;
    const essential = parts.filter(p => ['living', 'gas', 'rings', 'ringforms', 'tilted', 'hole', 'birth'].includes(p.id));
    const sheet = essential.filter(p => ['rings', 'ringforms', 'tilted'].includes(p.id));
    let reduced = this.refused.has(partsKey(essential)) && sheet.length ? sheet : essential;
    if (this.refused.has(target)) {
      const optional = parts.filter(p => !essential.includes(p)).reverse();
      const viable = optional.map(p => parts.filter(q => q !== p)).filter(set => !this.refused.has(partsKey(set)));
      reduced = viable.find(set => this.sets.has(partsKey(set))) ?? viable[0] ?? reduced;
    }
    this.reduced = partsKey(reduced);
    if (reduced.length !== parts.length && !this.sets.has(target)) this.make(reduced);
    this.make(parts);
    this.make(groundTrace(parts));
    if (extra) this.make([...parts, extra]);
  }

  choose(wanted: PartLayer[], before: PartLayer[]): PartLayer[] {
    const parts = wanted.map(l => l.part);
    if (this.refused.has(this.target) && this.sets.has(this.reduced)) {
      const ids = this.reduced.split('+');
      return wanted.filter(l => ids.includes(l.part.id));
    }
    const ready = readyFor(parts, k => this.sets.has(k), this.sets.keys(), before.filter(l => wanted.includes(l)).map(l => l.part));
    return wanted.filter(l => ready.includes(l.part));
  }

  private make(parts: readonly TracePart[]): void {
    const key = partsKey(parts), generation = this.generation;
    if (!key || this.sets.has(key) || this.pending.has(key) || this.refused.has(key)) return;
    const label = 'body trace, ' + key;
    const build = async () => {
      try {
        const module = this.device.createShaderModule({ code: this.code(parts), label });
        const pipe = await computePipeline(this.device, label, { label, layout: 'auto', compute: { module, entryPoint: 'body_trace' } }, true);
        this.sets.set(key, pipe);
      } catch (error) {
        if (this.generation === generation) this.refused.add(key);
        console.error('Cannot draw ' + label, error);
      }
    };
    this.pending.set(key, build().finally(() => { this.pending.delete(key); this.again(); }));
  }
}
