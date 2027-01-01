import * as det from '../../../../core/math/det';
import { ISM_OFFSET, SOLAR_OH } from '../../../../core/physics/light/spectrum/abundances';
import { returnsAt } from '../../../../universe/census/returns';
import { atoms, atomicMassU, atomsPerH, fromMetalsPerH, inventory } from '../../../../universe/elements';
import { solarPerH } from '../../../../universe/time/solar';
import { ALL_ELEMENTS, elementIndex, mixture, type Sources } from './elements';
import { oh12 } from './gas/light/metallicity';
import type { GasProfiles } from './gas/profiles';

const other = ALL_ELEMENTS.filter(e => !(e in atomicMassU));
const oxygenScale = solarPerH('O') * atomicMassU.O / atomicMassU.H;

export function inventoryOfSources(sources: Sources) {
  const weights = mixture(sources);
  const scale = oxygenScale * sources.cc / weights[elementIndex('O')]!;
  const raw = inventory(() => 0);
  for (const e of atoms) {
    if (e === 'H' || e === 'He') continue;
    // source: primitive meteorite abundance, lithium as a trace species following total enrichment
    raw[e] = e === 'Li' ? solarPerH(e) * sources.cc * atomicMassU.Li / atomicMassU.H : weights[elementIndex(e)]! * scale;
  }
  raw.rest = other.reduce((sum, e) => sum + weights[elementIndex(e)]!, 0) * scale;
  const elements = fromMetalsPerH(raw);
  const ironDex = det.log10(atomsPerH(elements, 'Fe') / solarPerH('Fe'));
  return { elements, ironDex };
}

export function birthGas(profiles: GasProfiles, radiusKpc: number, ageGyr = 0, scatterDex = 0) {
  const profile = profiles.masses.metallicity, history = profile?.births;
  if (!history?.length) return;
  const at = returnsAt(history, radiusKpc, ageGyr);
  // source: census-drawn, oxygen at the half-light radius, and abundances.ISM_OFFSET
  const today = oh12(profiles, radiusKpc), reference = oh12(profiles, 1.678 * profiles.rd);
  const oh = today + (at.gradient - 1) * (today - reference) + (at.oxygen - history[history.length - 1]!.oxygen) + scatterDex;
  const cc = det.pow10((oh + ISM_OFFSET - SOLAR_OH));
  const sources = { cc, ia: cc * at.ia, agb: cc * at.agb, r: cc * at.r };
  const { elements, ironDex } = inventoryOfSources(sources);
  return { elements, oh, ironDex, alphaDex: det.log10(cc) - ironDex, delayed: at.ia, winds: at.agb, sources };
}
