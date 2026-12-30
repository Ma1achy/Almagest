import { byName } from '../../../../core/random/chain';
import type { ClimateSample } from '../../climate/sample';
import type { PlaceMatterRecord } from '../../minerals/place';
import type { CrustPlace, SurfaceRecipe } from '../../planet-sites/living/gives';
import type { WaterReading } from '../../waters/face';
import type { HeightForm, LandformHere } from './gives';

export interface Causes {
  surface: SurfaceRecipe;
  slope: number;
  looseM: number;
  valley?: { seed: number; widthM: number; ageGyr: number };
  incisionM?: number;
  flowM3S?: number;
  crust: CrustPlace;
  climate: ClimateSample;
  water: WaterReading;
  material: PlaceMatterRecord;
}

export function formsHere(c: Causes): LandformHere[] {
  const { surface, slope, incisionM, flowM3S } = c;
  const seed = surface.land.seed;
  const forms: LandformHere[] = [];
  if (incisionM !== undefined && incisionM > 0) {
    const id = slope > 1 ? 'canyon' : 'river valley';
    const age = c.valley && { ageGyr: c.valley.ageGyr, widthM: c.valley.widthM };
    forms.push({ id, seed: c.valley?.seed ?? byName(seed, 'land', 'river valley'), share: 1,
      parts: [{ name: 'river incision', heightChangeM: -incisionM, ...age }],
      why: `River cut ${incisionM} m of rock` });
  }
  if (flowM3S !== undefined && flowM3S > 0) {
    const id = 'river';
    forms.push({ id, seed: byName(seed, 'land', id), share: 1,
      parts: [{ name: 'channel', dischargeM3S: flowM3S }],
      why: `Discharge of ${flowM3S} m³/s in the channel` });
  }
  return forms;
}

export function heightForms(forms: readonly HeightForm[]): LandformHere[] {
  const changeM = (form: HeightForm) => Math.abs(form.parts[0].heightChangeM);
  const totalM = forms.reduce((sum, form) => sum + changeM(form), 0);
  return forms.map(form => ({ ...form, share: changeM(form) / totalM })).sort((a, b) => b.share - a.share);
}
