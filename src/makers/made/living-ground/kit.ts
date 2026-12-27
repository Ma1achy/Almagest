import { Scene as Base } from '../../alien/living-ground/kit.ts';
export * from '../../alien/living-ground/kit.ts';
export class Scene extends Base {
    lift(i: number, dz: number): void { (this as unknown as { ins: Float64Array }).ins[18 * i + 12]! += dz; }
}
