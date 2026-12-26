/**
 * A small, static GPU pass graph: passes declare the resources they read and write, readback
 * taps name the resources a caller may read out, and the executor encodes the enabled passes in
 * declaration order. The order is the contract (it is today's encode order); the declarations
 * document and check the data flow but never reorder anything.
 *
 * GPU objects are not captured here. Passes resolve pipelines, bind groups and buffers from the
 * frame context at encode time, because the renderer recreates them on resize and reallocation.
 */

/** The graph pass each encoder is in: compute and render passes begun on it carry that name. (Debug groups will not do: a pass may leave the encoder it was given.) */
const naming = new WeakMap<GPUCommandEncoder, string>();
function named(enc: GPUCommandEncoder) {
  if (naming.has(enc)) return;
  naming.set(enc, '');
  for (const kind of ['beginComputePass', 'beginRenderPass'] as const) {
    const begin = enc[kind] as ((d?: object) => never) | undefined;
    if (begin) enc[kind] = ((d?: GPUObjectDescriptorBase) => begin.call(enc, { ...d, label: d?.label ? `${naming.get(enc)}: ${d.label}` : naming.get(enc)! })) as never;
  }
}

import type { PassGuard } from './faults';

export type ResourceKind = 'buffer' | 'texture';

/**
 * Where a resource's contents come from when no earlier pass of the same graph wrote them:
 * - `pass`: written by an earlier pass of the graph in every frame that reads it.
 * - `upload`: written by the CPU (queue.writeBuffer / writeTexture) before the graph runs.
 * - `persistent`: carried over from an earlier frame or graph (a conditional pass may skip
 *   rewriting it, so a reader can see the last value written).
 * - `transient`: created by the caller for this execution (a render or readback target).
 */
export type ResourceOrigin = 'pass' | 'upload' | 'persistent' | 'transient';

export interface ResourceDecl {
  readonly kind: ResourceKind;
  readonly origin: ResourceOrigin;
}

export interface PassDecl<C> {
  readonly name: string;
  readonly reads: readonly string[];
  readonly writes: readonly string[];
  /**
   * Passes this one cannot do without: it reads or adds to what they made, in a form only they leave. Where one of them is left out after
   * errors, this one is as well, and what it writes keeps the last good content.
   */
  readonly needs?: readonly string[];
  /** Timestamp-query slots this pass writes; the executor sets their mask bits when timing. */
  readonly timestampSlots?: readonly number[];
  /** Absent means always enabled. */
  readonly enabled?: (ctx: C) => boolean;
  /**
   * May return extra timestamp mask bits for slots it chose at encode time,
   * or `{ skipped }`: declared slots it left unwritten this frame (a cached
   * pass). Their bits stay clear, so the readback reports 0 for them rather
   * than whatever an earlier frame left in the query set.
   */
  readonly encode: (enc: GPUCommandEncoder, ctx: C) => number | PassTimestamps | void;
  /**
   * What the picture is when this pass is left out (faults.ts): 'less': true still, without what the pass adds; 'none': no true picture,
   * since later passes would read what an earlier frame left; or a stand-in that writes the same resources truly, where `when` allows it.
   */
  readonly without?: 'less' | 'none' | { readonly when?: (ctx: C) => boolean; readonly encode: (enc: GPUCommandEncoder, ctx: C) => void };
  /** Why the pass cannot run at all, known before it is tried, such as a shader that the compiler refused. Then it is left out. */
  readonly unable?: (ctx: C) => string;
  /** Puts the picture on the screen: not drawn when there is no true one. */
  readonly shows?: boolean;
}

export interface PassTimestamps {
  readonly extra?: number;
  readonly skipped?: number;
}

export interface TapDecl {
  /** The resource a caller reads back (or presents) for this tap. */
  readonly resource: string;
}

/** What the executor needs from every frame context. */
export interface TimedContext {
  /** True when this execution records timestamp queries. */
  readonly tsOn: boolean;
  /** Leaves out passes that failed, and names the one that fails (faults.ts). */
  readonly guard?: PassGuard;
  /** Shared by all graphs of one frame: `none` names the pass without which there is no true picture. */
  lack?: { none: string };
  /** Called between two passes: the caller may submit what is encoded so far (engine/gpu/submit-budget.ts splitEncoder). */
  readonly between?: () => void;
}

export class PassGraph<C extends TimedContext, T extends string = string> {
  readonly name: string;
  readonly resources: Readonly<Record<string, ResourceDecl>>;
  readonly passes: readonly PassDecl<C>[];
  readonly taps: Readonly<Record<T, TapDecl>>;

  constructor(
    name: string,
    resources: Readonly<Record<string, ResourceDecl>>,
    passes: readonly PassDecl<C>[],
    taps: Readonly<Record<T, TapDecl>>,
  ) {
    this.name = name;
    this.resources = resources;
    this.passes = passes;
    this.taps = taps;
    validateGraph(this);
  }

  /**
   * Encode every enabled pass in order; returns the timestamp mask bits they set.
   * `range` encodes only the passes from `after` (exclusive) through `through`
   * (inclusive), so a caller can submit and wait in between.
   */
  execute(enc: GPUCommandEncoder, ctx: C, range?: { after?: string; through?: string }): number {
    let tsMask = 0;
    named(enc);
    let on = !range?.after, encoded = false;
    const absent = new Set<string>();
    for (const pass of this.passes) {
      if (!on) {
        on = pass.name === range!.after;
        continue;
      }
      const off = pass.enabled && !pass.enabled(ctx);
      if (!off && pass.shows && ctx.lack?.none) absent.add(pass.name);
      const orphan = !off && pass.needs?.some(n => absent.has(n));
      if (!off && !absent.has(pass.name) && (orphan || ctx.guard?.skips(pass.name) || pass.unable?.(ctx))) {
        const { without } = pass, plain = `${pass.name}, plain`;
        if (!orphan && typeof without === 'object' && (without.when?.(ctx) ?? true) && !ctx.guard?.skips(plain)) {
          naming.set(enc, plain);
          if (ctx.guard) ctx.guard.run(plain, () => without.encode(enc, ctx)); else without.encode(enc, ctx);
          encoded = true;
          if (pass.name === range?.through) break;
          continue;
        }
        absent.add(pass.name);
        if (without !== 'less' && ctx.lack) ctx.lack.none ||= pass.name;
      }
      if (off || absent.has(pass.name)) {
        if (pass.name === range?.through) break;
        continue;
      }
      if (encoded) ctx.between?.();
      encoded = true;
      // The name goes into what goes wrong: by the label into the device's own message, by the text into a thrown one.
      naming.set(enc, pass.name);
      let bits: ReturnType<typeof pass.encode>;
      try {
        bits = ctx.guard ? ctx.guard.run(pass.name, () => pass.encode(enc, ctx)) : pass.encode(enc, ctx);
      } catch (error) {
        if (error instanceof TypeError || error instanceof ReferenceError) error.message = `pass '${pass.name}': ${error.message}`;
        throw error;
      }
      const r = typeof bits === 'number' ? { extra: bits } : bits ?? {};
      tsMask |= r.extra ?? 0;
      if (ctx.tsOn && pass.timestampSlots) {
        for (const slot of pass.timestampSlots) {
          if (((r.skipped ?? 0) & (1 << slot)) === 0) tsMask |= 1 << slot;
        }
      }
      if (pass.name === range?.through) break;
    }
    return tsMask;
  }

  /** Names of the passes `execute` would encode for this context, in order. */
  plan(ctx: C, through?: string): string[] {
    const names: string[] = [];
    for (const pass of this.passes) {
      if (!pass.enabled || pass.enabled(ctx)) names.push(pass.name);
      if (pass.name === through) break;
    }
    return names;
  }

  tap(name: T): TapDecl {
    return this.taps[name];
  }
}

/**
 * Static checks, run once at construction: every name is declared, pass names are unique, a
 * `pass`-origin resource is written before any pass reads it, and every tap is written by a
 * pass. A conditional writer satisfies a later reader only when the reader shares its condition,
 * which the graph cannot see; such resources are declared `persistent` instead.
 */
export function validateGraph<C extends TimedContext>(graph: PassGraph<C, string>): void {
  const where = `Pass graph '${graph.name}'`;
  const seen = new Set<string>();
  const written = new Set<string>();
  for (const pass of graph.passes) {
    if (seen.has(pass.name)) throw new Error(`${where}: duplicate pass '${pass.name}'`);
    seen.add(pass.name);
    for (const r of [...pass.reads, ...pass.writes]) {
      if (!(r in graph.resources)) {
        throw new Error(`${where}: pass '${pass.name}' names undeclared resource '${r}'`);
      }
    }
    for (const r of pass.reads) {
      if (graph.resources[r]!.origin === 'pass' && !written.has(r)) {
        throw new Error(`${where}: pass '${pass.name}' reads '${r}' before any pass writes it`);
      }
    }
    for (const n of pass.needs ?? []) if (!seen.has(n)) throw new Error(`${where}: pass '${pass.name}' needs '${n}', which does not come before it`);
    for (const r of pass.writes) written.add(r);
  }
  for (const [tap, decl] of Object.entries(graph.taps) as [string, TapDecl][]) {
    if (!written.has(decl.resource)) {
      throw new Error(`${where}: tap '${tap}' reads '${decl.resource}', which no pass writes`);
    }
  }
}
