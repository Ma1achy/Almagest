/** The engine's copy of the old kit (src/makers/alien/old/living-ground/kit.ts), and the one thing that boats ask of a scene beyond it. */
import { Scene as Base } from '../../../alien/old/living-ground/kit.ts';
export * from '../../../alien/old/living-ground/kit.ts';
export class Scene extends Base {
  /** Raises a placed thing by dz. */ lift(i: number, dz: number): void { (this as unknown as { ins: Float64Array }).ins[18 * i + 12]! += dz; }
}
