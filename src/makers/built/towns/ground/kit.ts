import { type Affine, type Material, Scene as Base } from '../../../life/alien/living-ground/kit.ts';
export * from '../../../life/alien/living-ground/kit.ts';
export class Scene extends Base {
  readonly herbGrowth = 'whole-plant' as const;
  readonly materialIds = new Map<string, number>();
  private readonly lifts = new Map<number, number>();
  override material(name: string, m: () => Material): number {
    const id = super.material(name, m);
    this.materialIds.set(name, id);
    return id;
  }
  lift(i: number, dz: number): void { this.lifts.set(i, (this.lifts.get(i) ?? 0) + dz); }
  override instances(f: (obj: number, m: Affine) => void): void {
    let i = 0;
    super.instances((obj, m) => {
      const dz = this.lifts.get(i++);
      if (dz) m[11] = m[11]! + dz;
      f(obj, m);
    });
  }
}
