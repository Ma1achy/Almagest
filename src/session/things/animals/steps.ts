import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { work } from '../../../engine/run/jobs';
import { herdPlan, type FeetAsked, type HerdAsked, type HerdMember, type StepsAsked, type Underfoot } from '../../../engine/simulate/motion/herd/asked';
import { STRETCH, type KeptSteps } from '../../../engine/simulate/motion/herd/kept';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { sayFault } from '../../plug/register';

type Where = Pick<HerdAsked, 'universe' | 'changes' | 'tile'>;
interface Held { steps?: KeptSteps; errorM: number; asked: number }

// source: ESTIMATE, an animal's bones may lie half a pixel from where the solver has them, and none nearer than this is asked for finer steps
const PIXELS = 0.5, NEAREST_M = 1;

const errorAt = (awayM: number, focalPx: number) => 2 ** Math.floor(Math.log2(PIXELS * Math.max(NEAREST_M, awayM) / focalPx));
const stretchOf = (moment: Moment) => (moment - ((moment % STRETCH) + STRETCH) % STRETCH) / STRETCH;

export class AnimalSteps {
  private readonly held = new Map<string, Held>();
  private readonly used = new Set<string>();
  readonly faults = new Set<string>();

  constructor(private readonly wake: () => void) {}

  begin(): void {
    for (const key of this.held.keys()) if (!this.used.has(key)) this.held.delete(key);
    this.used.clear();
  }

  at(member: HerdMember, where: Where, moment: Moment, awayM: number, focalPx: number): KeptSteps | undefined {
    const errorM = errorAt(awayM, focalPx), stretch = stretchOf(moment);
    const now = this.ask(member, where, stretch, errorM);
    this.ask(member, where, stretch + 1n, errorM);
    return now ?? this.held.get(this.keyOf(member, where, stretch - 1n))?.steps;
  }

  private keyOf(member: HerdMember, { changes }: Where, stretch: bigint) { return `${member.address} ${changes} ${stretch}`; }

  private ask(member: HerdMember, where: Where, stretch: bigint, errorM: number): KeptSteps | undefined {
    const key = this.keyOf(member, where, stretch), known = this.held.get(key);
    this.used.add(key);
    if (known && known.asked <= errorM) return known.steps;
    const entry: Held = known ?? { errorM: Infinity, asked: errorM };
    entry.asked = errorM;
    this.held.set(key, entry);
    const { address, body, way, environment, wind, frame } = member, stretched = { address, body, way, from: String(stretch * STRETCH), errorM };
    const run = async (): Promise<Answer<KeptSteps>> => {
      const feet: FeetAsked = { ...stretched, frame, ...where }, underfoot = await work().request<Answer<Underfoot>>(herdPlan, 'feet', feet, 'going');
      if (!underfoot.ok) return underfoot;
      const asked: StepsAsked = { ...stretched, universe: where.universe, changes: where.changes, environment, wind, underfoot: underfoot.value };
      return work().request<Answer<KeptSteps>>(herdPlan, 'steps', asked, 'going');
    };
    heard(attemptAsync(run, (why): AnswerFault => ({ kind: 'not-loaded', face: 'motion', why: String(why) })).then(reply => {
      const steps = reply.ok ? reply.value : reply;
      if (!steps.ok) { this.faults.add(`${address} ${sayFault(steps.error)}`); return; }
      if (errorM < entry.errorM) { entry.steps = steps.value; entry.errorM = errorM; this.wake(); }
    }), 'Steps of ' + address);
    return entry.steps;
  }
}
