import { cosmologyOf, defaultCosmology, firstLightRedshift, type CosmicNumbers } from '../../core/physics/cosmology';
import type { GalaxyCauses } from '../census/causes';
import type { Cosmology as CatalogueLaw } from '../interface';
import { COSMOLOGY, growthAtScaleFactor, snap } from '../time/epochs';
import type { Now } from '../time/now';
import { momentAt, type Moment } from './members';

export type CatalogueCauses = GalaxyCauses & { readonly cosmology?: CosmicNumbers };
const usual = defaultCosmology();

export function catalogueCosmology(causes?: CatalogueCauses) {
  return causes?.cosmology ? cosmologyOf(causes.cosmology) : usual;
}

export class CatalogueEpochs {
  readonly today: Now;
  readonly view: CatalogueLaw;
  readonly secondGrowthToday: number;
  private readonly held = new Map<number, Moment>();
  private readonly times = new WeakMap<Moment, number>();
  private readonly secondGrowth = new WeakMap<Moment, number>();

  constructor(readonly law: ReturnType<typeof cosmologyOf>) {
    this.today = { eta: law.etaNowMpc, a: 1 };
    this.secondGrowthToday = law.growth2(0);
    this.view = law === usual ? COSMOLOGY : {
      eta: scale => law.etaMpc(1 / scale - 1), a: etaMpc => 1 / (1 + law.redshiftAtEtaMpc(etaMpc)),
      age: scale => law.ageGyr(1 / scale - 1), growth: scale => growthAtScaleFactor(scale, law),
      etaNow: law.etaNowMpc, chiMax: law.comovingMpc(firstLightRedshift),
    };
  }

  grid(etaMpc: number) { return this.law === usual ? snap(etaMpc) : etaMpc; }

  at(eta: number): Moment {
    const held = this.held.get(eta);
    if (held) return held;
    if (this.held.size >= 4000) this.held.clear();
    const made = momentAt(this.law.redshiftAtEtaMpc(eta), this.law);
    this.held.set(eta, made);
    this.times.set(made, eta);
    return made;
  }

  etaOf(moment: Moment) {
    if (this.law === usual) return snap(this.law.etaMpc(moment.z));
    return this.times.get(moment) ?? this.law.etaMpc(moment.z);
  }

  displacement(moment: Moment) {
    const held = this.secondGrowth.get(moment);
    if (held !== undefined) return held;
    const made = this.law.growth2(moment.z) - this.secondGrowthToday;
    this.secondGrowth.set(moment, made);
    return made;
  }
}
