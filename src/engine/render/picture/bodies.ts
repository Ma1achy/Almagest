import type { Seconds, UnitInterval } from '../../../core/units';
import { heard } from '../../../core/workers/spawn';
import { passes, type Passing } from '../../run/level/passing';
import type { BodyShaderPart } from './contract';
import { partsKey } from './shader-code';
import { MAX_BODY_SPACES } from './work-bounds';

export interface Body { readonly frame: number; readonly parts: readonly BodyShaderPart[] }
export interface BodyProgram<P> { readonly key: string; readonly parts: readonly BodyShaderPart[]; readonly pipeline: P }
export interface DrawnBody<P> { readonly frame: number; readonly program: BodyProgram<P> }

// source: OURS, each body is marched in a pass of its own, so its program holds the parts of that body alone: one that comes into sight makes no other anew
export function bodiesHeld(offered: readonly BodyShaderPart[], held: readonly { readonly hookId: number; readonly frame: number }[]): Body[] {
  const known = new Set(offered.map(({ hookId }) => hookId)), frames = new Map<number, Set<number>>();
  for (const { hookId, frame } of held) if (known.has(hookId)) {
    const hooks = frames.get(frame);
    if (hooks) hooks.add(hookId); else frames.set(frame, new Set([hookId]));
  }
  return [...frames].slice(0, MAX_BODY_SPACES).map(([frame, hooks]) => ({ frame, parts: offered.filter(({ hookId }) => hooks.has(hookId)) }));
}

const AT_ONCE = 2;
const count = (parts: readonly BodyShaderPart[], among: readonly BodyShaderPart[], of: 'id' | 'hookId') => parts.reduce((sum, part) => sum + Number(among.some(one => one[of] === part[of])), 0);

export class BodyPrograms<P> {
  private readonly made = new Map<string, BodyProgram<P>>();
  private readonly refused = new Set<string>();
  private readonly making = new Set<string>();

  constructor(private readonly make: (parts: readonly BodyShaderPart[]) => Promise<P | undefined>) {}

  // source: OURS, the program that draws most of what the body holds, then most of it in full, then the least beside it
  private best(parts: readonly BodyShaderPart[]): BodyProgram<P> | undefined {
    let most: { program: BodyProgram<P>; score: readonly [number, number, number] } | undefined;
    for (const program of this.made.values()) {
      const score = [count(parts, program.parts, 'hookId'), count(parts, program.parts, 'id'), -program.parts.length] as const;
      if (score[0] && (!most || (score[0] - most.score[0] || score[1] - most.score[1] || score[2] - most.score[2]) > 0)) most = { program, score };
    }
    return most?.program;
  }

  whole({ parts }: Body): boolean { const now = this.best(parts); return !!now && count(parts, now.parts, 'id') === parts.length; }

  drawn(bodies: readonly Body[]): readonly DrawnBody<P>[] {
    return bodies.flatMap(({ frame, parts }) => { const program = this.best(parts); return program ? [{ frame, program }] : []; });
  }

  // source: OURS, a program without clouds is made in half the time of one with them, and draws the world until that one stands
  ask(wanted: readonly (readonly BodyShaderPart[])[], changed: () => void): void {
    for (const parts of wanted) if (parts.length) {
      const now = this.best(parts), bare = parts.map(part => part.cloudless ?? part);
      if (now && count(parts, now.parts, 'id') === parts.length) continue;
      if (!now || count(parts, now.parts, 'hookId') < parts.length) this.start(bare, changed);
      this.start(parts, changed);
    }
  }

  private start(parts: readonly BodyShaderPart[], changed: () => void): void {
    const key = partsKey(parts);
    if (this.making.size >= AT_ONCE || this.made.has(key) || this.refused.has(key) || this.making.has(key)) return;
    this.making.add(key);
    heard(this.make(parts).then(pipeline => {
      this.making.delete(key);
      if (pipeline === undefined) this.refused.add(key); else this.made.set(key, { key, parts, pipeline });
      changed();
    }), 'Could not make the light program of ' + key);
  }

  // source: OURS, matter that is in the scene and not in the picture as it is, for its program is not made yet or was refused
  late(bodies: readonly Body[]): readonly string[] {
    return [...new Set(bodies.flatMap(({ parts }) => {
      const now = this.best(parts), refused = this.refused.has(partsKey(parts));
      return parts.filter(({ id }) => !now?.parts.some(part => part.id === id)).map(({ id }) => id + (refused ? ': the device refused its program' : ': its program is being made'));
    }))];
  }
}

// source: OURS, clouds come in over the coarse ones of the solved air where their program stood later than their world; a world whose whole program stood first has them at once
export class CloudShares {
  private readonly held = new Map<string, { share: UnitInterval; atS?: Seconds }>();

  step(bodies: readonly { readonly id: string; readonly whole: boolean }[], passing: Passing | undefined): string {
    for (const id of this.held.keys()) if (!bodies.some(body => body.id === id)) this.held.delete(id);
    return bodies.map(({ id, whole }) => {
      const had = this.held.get(id), share = whole ? had ? passes(passing?.ofLight, had.share, 1, had.atS) : 1 : 0;
      this.held.set(id, { share, atS: passing?.nowS });
      return share;
    }).join();
  }

  of(id: string): UnitInterval { return this.held.get(id)?.share ?? 1; }
}
