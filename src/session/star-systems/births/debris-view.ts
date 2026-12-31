import { BoundedMap } from '../../../core/memory/cache';
import { attemptAsync } from '../../../core/result';
import { drawDebris } from '../../../engine/render/births/debris';
import { cameraFocalPx, cameraPlace } from '../../../engine/render/camera/flight/state';
import type { FlatScene } from '../../../engine/render/debug-picture/scene';
import type { WorldAsk, WorldHost } from '../../../engine/render/level/open-world';
import type { SmallBodies } from '../../../makers/cosmos/small-bodies/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import { sayFault } from '../../plug/register';
import type { FormationScene } from './dated';
import { orbitFrame } from '../placement';
import { DatedReading } from '../../../universe/address/readings';

export class DebrisView {
  private readonly readings = new BoundedMap<string, DatedReading<SmallBodies>>(128);
  private readonly refused = new Set<string>();
  private readonly waiting = new Set<string>();

  constructor(private readonly host: Pick<WorldHost, 'take' | 'wake'>) {}

  get faults() { return [...this.refused]; }
  get late() { return this.waiting.size ? ['Ring and belt pieces'] : []; }

  clear() { this.waiting.clear(); this.refused.clear(); }

  private async read(asked: PlaceAsked): Promise<Answer<SmallBodies>> {
    const face = await this.host.take('small-bodies');
    if (!face.ok) return face;
    const result = await attemptAsync(() => face.value.of(asked), why => ({ kind: 'not-loaded', face: 'small-bodies', why: String(why) } as const));
    return result.ok ? result.value : result;
  }

  private answer(asked: PlaceAsked) {
    const { address, moment } = asked;
    const parts = placeParts(address);
    if (!parts.ok || !parts.value.star) return;
    const reading = this.readings.getOrMake(address, () => new DatedReading<SmallBodies>());
    const found = reading.at(moment, () => this.read(asked), () => { this.host.wake(); });
    if (!found) { this.waiting.add(address); return; }
    this.waiting.delete(address);
    if (!found.ok) { this.refuse(found.error); return; }
    return found.value;
  }

  private refuse(fault: AnswerFault) { this.refused.add(sayFault(fault)); }

  begin({ request: { frames, time } }: WorldAsk) {
    this.clear();
    for (const frame of frames.known) if (frame.kind === 'system') this.answer({ address: frame.id, moment: time });
  }

  draw(out: FlatScene, scene: FormationScene, { request: { camera, frames } }: WorldAsk) {
    if (!scene.orbitAxes || !scene.spheres.length) return;
    const found = this.answer({ address: scene.frame.id, moment: scene.time });
    if (found) drawDebris(out, scene, orbitFrame(scene.frame, scene.orbitAxes), cameraPlace(camera, frames), cameraFocalPx(camera), found, fault => this.refuse(fault));
  }
}
