import { profileMs } from './profile';

export type StatePicture =
  | { kind: 'height'; width: number; height: number; values: ArrayLike<number> }
  | { kind: 'faces'; side: number; values: ArrayLike<number> }
  | { kind: 'lines'; ends: ArrayLike<number> }
  | { kind: 'points'; at: ArrayLike<number> };

export interface Drawn { count: number; first: number; last: number; again: string[] }
export interface Step {
  name: string;
  causes: unknown;
  output: unknown;
  draws: Record<string, Drawn>;
  ms: number;
  bytes: number;
  picture?: StatePicture;
}

export function bytesOf(value: unknown): number {
  if (ArrayBuffer.isView(value)) return value.byteLength;
  let arrays = 0;
  const text = JSON.stringify(value, (_, v) => {
    if (ArrayBuffer.isView(v)) { arrays += v.byteLength; return 0; }
    return typeof v === 'bigint' ? String(v) : typeof v === 'function' ? undefined : v;
  });
  return arrays + (text?.length ?? 0);
}

export class Tape {
  readonly steps: Step[] = [];
  private draws: Record<string, Drawn> = {};
  private readonly seen = new Set<string>();
  private readonly asked = new Map<string, number>();
  private since: number;
  private readonly given = new Map<string, number>();
  constructor(private readonly changed: ReadonlyMap<string, number> = new Map(), private readonly nowMs = profileMs) { this.since = nowMs(); }

  draw(stream: string, address: string, value: number) {
    const key = stream + ' ' + address, n = this.asked.get(stream) ?? 0, change = this.changed.get(stream + '#' + n);
    this.asked.set(stream, n + 1);
    if (change !== undefined) this.given.set(key, change);
    const given = this.given.get(key) ?? value;
    const d = this.draws[stream] ??= { count: 0, first: given, last: given, again: [] };
    d.count++;
    d.last = given;
    if (!this.seen.has(key)) this.seen.add(key);
    else if (d.again.length < 8 && !d.again.includes(address)) d.again.push(address);
    return given;
  }

  step(name: string, causes: unknown, output: unknown, picture?: StatePicture) {
    const made = copy(output);
    this.steps.push({ name, causes: copy(causes), output: made, draws: this.draws, ms: this.nowMs() - this.since, bytes: bytesOf(made), picture });
    this.draws = {};
    this.since = this.nowMs();
  }
}

function copy(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (ArrayBuffer.isView(value)) return (value as Float32Array).slice();
  if (value instanceof Map) return Object.fromEntries([...value].map(([k, v]) => [k, copy(v)]));
  if (value instanceof Set) return [...value].map(copy);
  if (Array.isArray(value)) return value.map(copy);
  return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v !== 'function').map(([k, v]) => [k, copy(v)]));
}

type Writer = Readonly<Pick<Tape, 'draw' | 'step'>>;
let writer: Writer | undefined;
export { writer as tape };

export function record<T>(make: () => T, changed?: ReadonlyMap<string, number>): { made: T; steps: Step[] } {
  const before = writer;
  const own = new Tape(changed);
  writer = Object.freeze({ draw: own.draw.bind(own), step: own.step.bind(own) });
  try {
    const made = make();
    own.step('made', undefined, made);
    return { made, steps: own.steps };
  } finally {
    writer = before;
  }
}
