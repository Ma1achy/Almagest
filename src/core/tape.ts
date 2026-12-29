/** One recorder for the making of things: a maker marks where a stage ends, the draws of chance say what they drew. Off, a mark costs one test. */

export type StatePicture =
  | { kind: 'height'; width: number; height: number; values: ArrayLike<number> }
  | { kind: 'lines'; /** x0, y0, x1, y1 of each. */ ends: ArrayLike<number> }
  | { kind: 'points'; /** x, y of each. */ at: ArrayLike<number> };

export interface Drawn { count: number; first: number; last: number; /** Addresses asked for more than once, at most eight. */ again: string[] }
export interface Step {
  name: string;
  causes: unknown;
  output: unknown;
  /** By stream. */ draws: Record<string, Drawn>;
  ms: number;
  bytes: number;
  picture?: StatePicture;
}

/** Of the arrays it holds; other values are counted by their text. */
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
  private since = performance.now();
  /** Addresses whose value was changed, with what they give now. */ private readonly given = new Map<string, number>();
  /** `changed`: values to give instead, by `stream#n`, the n-th draw of a stream; the same address then gives it each time. */
  constructor(private readonly changed: ReadonlyMap<string, number> = new Map()) {}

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
    this.steps.push({ name, causes: copy(causes), output: made, draws: this.draws, ms: performance.now() - this.since, bytes: bytesOf(made), picture });
    this.draws = {};
    this.since = performance.now();
  }
}

/** As it stood at the mark: a later stage may change what was handed over. */
function copy(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (ArrayBuffer.isView(value)) return (value as Float32Array).slice();
  if (value instanceof Map) return Object.fromEntries([...value].map(([k, v]) => [k, copy(v)]));
  if (value instanceof Set) return [...value].map(copy);
  if (Array.isArray(value)) return value.map(copy);
  return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v !== 'function').map(([k, v]) => [k, copy(v)]));
}

/** The tape that runs, if any: `tape?.step(...)` in a maker does not even work out its arguments without one. */
export let tape: Tape | undefined;

/** Makes a thing with the recorder on. */
export function record<T>(make: () => T, changed?: ReadonlyMap<string, number>): { made: T; steps: Step[] } {
  const before = tape, own = tape = new Tape(changed);
  try {
    const made = make();
    own.step('made', undefined, made);
    return { made, steps: own.steps };
  } finally {
    tape = before;
  }
}
