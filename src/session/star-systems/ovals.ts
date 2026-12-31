import { dot, scale, unit } from '../../core/math/vec';
import { BoundedMap } from '../../core/memory/cache';
import { attemptAsync } from '../../core/result';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import { ovalFromEnvironment } from '../../kinds/cosmos/aurora/magnetism';
import type { BodyEnvironment } from '../../makers/cosmos/magnetism/face';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';
import type { Axes, SceneOrbits } from './placement';
import { DatedReading } from '../../universe/address/readings';

export async function magnetismAt(take: Take, asked: PlaceAsked): Promise<Answer<BodyEnvironment>> {
  const magnetism = await take('magnetism');
  if (!magnetism.ok) return magnetism;
  const answer = await attemptAsync(() => magnetism.value.of(asked), why => ({ kind: 'not-loaded', face: 'magnetism', why: String(why) } as const));
  return answer.ok ? answer.value : answer;
}

export type BodyOval = (id: string, axes: Axes, inScene: SceneOrbits['flip']) => Sphere['aurora'];

export class DatedOvals {
  private readonly bodies = new BoundedMap<string, DatedReading<BodyEnvironment>>(128);

  constructor(private readonly read: (asked: PlaceAsked) => Promise<Answer<BodyEnvironment>>,
    private readonly settled: (answer: Answer<BodyEnvironment>) => void) {}

  in(system: string, moment: Moment, report?: (answer: Answer<BodyEnvironment> | undefined) => void): BodyOval | undefined {
    const parts = placeParts(system);
    if (!parts.ok || !parts.value.star) return;
    const { galaxy, star } = parts.value;
    return (body, [x, y, z], inScene) => {
      const address = placeKey({ galaxy, star, body });
      const row = this.bodies.getOrMake(address, () => new DatedReading());
      const result = row.at(moment, () => this.read({ address, moment }), this.settled);
      report?.(result);
      if (!result?.ok || result.value.kind !== 'world') return;
      const direction = inScene(unit(scale(result.value.wind.radialVelocityMs, -1)));
      const globe = ovalFromEnvironment(result.value, [dot(x, direction), dot(y, direction), dot(z, direction)]);
      if (globe) return { globe };
    };
  }

  clear() {
    for (const row of this.bodies.values()) row.clear();
    this.bodies.clear();
  }
}
