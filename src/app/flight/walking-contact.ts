import { cross, dot, len, scale, sub, unit, type Vector3 } from '../../core/math/vec';
import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
import { SAME_EYE_M, wishOfSteps, type Steps } from '../../engine/simulate/solid/feet';
import type { WalkingContact } from '../../engine/simulate/solid/face';
import { viewOf, visitor, type Visitor } from '../../engine/simulate/solid/visitor';
import type { AnswerFault, PlaceAsked } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';
import { EYES } from '../../engine/render/camera/flight/over-ground';

interface WalkingAsk extends PlaceAsked {
  readonly ahead: Vector3;
  readonly right: Vector3;
  readonly move: Steps;
  readonly gravityMS2: number;
}
export interface WalkingFrame { readonly eyeM: Vector3; readonly floating: boolean; readonly speedMS: number }
type ReadContact = (asked: PlaceAsked) => Promise<Result<WalkingContact, AnswerFault>>;

export class FlightContact {
  private held?: { readonly address: PlaceAsked['address']; readonly moment: Moment; readonly contact: WalkingContact; readonly changes?: { readonly version: number }; readonly version?: number };
  private line = Promise.resolve();
  private visit = 0;
  private walker?: { readonly address: string; readonly who: Visitor };
  speedMS = 0;

  constructor(private readonly read: ReadContact, private readonly changes?: () => { readonly version: number }) {}

  clear(): void {
    this.visit++;
    this.line = Promise.resolve();
    this.walker = undefined;
    this.held = undefined;
    this.speedMS = 0;
  }

  private async opened({ address, moment }: PlaceAsked): ReturnType<ReadContact> {
    const { held } = this;
    const visit = this.visit;
    if (held?.address === address && held.moment === moment) {
      const changes = this.changes?.();
      if (held.changes === changes && held.version === changes?.version) return succeeded(held.contact);
    }
    const read = await this.read({ address, moment });
    if (read.ok && visit === this.visit) {
      const changes = this.changes?.();
      this.held = { address, moment, contact: read.value, changes, version: changes?.version };
    }
    return read;
  }

  enqueue(ask: WalkingAsk, eye: () => Vector3 | undefined, publish: (frame: Result<WalkingFrame, AnswerFault>) => void): Promise<void> {
    const visit = this.visit;
    return this.line = this.line.then(async () => {
      if (visit !== this.visit || !eye()) return;
      const opened = await attemptAsync(() => this.opened(ask), why => ({ kind: 'not-loaded', face: 'contact', why: String(why) } as const));
      const eyeM = eye();
      if (visit !== this.visit || !eyeM) return;
      const result = !opened.ok ? opened : opened.value;
      if (!result.ok) { publish(result); return; }
      const moved = await this.move(result.value, eyeM, ask, visit);
      if (visit === this.visit && eye()) publish(moved);
    });
  }

  private async move(contact: WalkingContact, eyeM: Vector3, { address, ahead, right, move, gravityMS2 }: WalkingAsk, visit: number): Promise<Result<WalkingFrame, AnswerFault>> {
    const had = this.walker;
    const who = had?.address === address && len(sub(viewOf(had.who).eye, eyeM)) <= SAME_EYE_M
      ? { ...had.who } : { ...visitor(eyeM, ahead), high: EYES };
    who.ahead = unit(ahead);
    const top = unit(cross(right, who.ahead));
    who.top = dot(top, eyeM) < 0 ? scale(top, -1) : top;
    const hand = dot(cross(who.ahead, who.top), right) < 0 ? -1 : 1;
    const moved = await contact.step(who, wishOfSteps(move, hand), gravityMS2, EYES);
    if (!moved.ok) return failed(moved.error);
    const speedMS = len(moved.value.v);
    if (visit === this.visit) {
      this.walker = { address, who: moved.value };
      this.speedMS = speedMS;
    }
    return succeeded({ eyeM: viewOf(moved.value).eye, floating: moved.value.swims, speedMS });
  }
}
