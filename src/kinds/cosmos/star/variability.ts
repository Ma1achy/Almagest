import * as det from '../../../core/math/det';
import { gravityM3KgS2 } from '../../../core/physics/constants';
import { luminositySunsFromRT } from '../../../core/physics/light/stellar';
import { draw } from '../../../core/random/chain';
import { DAY, SUN_KG, SUN_M, type Body } from '../../../universe/systems/record';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { spotted } from '../../../makers/cosmos/magnetism/star/spots';

export interface PulsationDomain {
  readonly compactKind?: 'white dwarf' | 'neutron star';
  readonly minTemperatureK: number;
  readonly maxTemperatureK: number;
  readonly minLuminositySun: number;
  readonly maxLuminositySun: number;
  readonly minMassSun: number;
  readonly maxMassSun: number;
  readonly minLogG: number;
  readonly maxLogG: number;
}

export interface PulsationRecord {
  readonly id: string;
  readonly label: string;
  readonly cause: string;
  readonly domain: PulsationDomain;
  readonly riseFraction: number;
  readonly radiusSemiAmp: number;
  readonly temperatureSemiAmp: number;
  readonly temperaturePhaseShift: number;
  readonly secondaryPeriodRatio: number;
  readonly secondaryWeight: number;
  readonly periodS: (massSun: number, radiusSun: number, luminositySun: number, seed: number) => number;
}

export interface VariabilityReading {
  readonly variable: boolean;
  readonly classes: readonly string[];
  readonly causes: readonly string[];
  readonly periodS: number | null;
  readonly periodDays: number | null;
  readonly phase01: number;
  readonly radiusScale: number;
  readonly temperatureScale: number;
  readonly spotTemperatureScale: number;
  readonly luminosityScale: number;
  readonly amplitudeMag: number;
}

const TAU = 2 * Math.PI;
const dynamicalPeriodDays = (qDays: number, massSun: number, radiusSun: number): number =>
  qDays * det.pow(radiusSun, 1.5) / Math.sqrt(Math.max(massSun, 1e-4));

// source: astrophysical instability strips and period-luminosity/pulsation-constant laws (Breger 2000; Whitelock et al. 2008; Winget & Kepler 2008; Marconi et al. 2015; Stankov & Handler 2005; Humphreys & Davidson 1994).
export const PULSATION_RECORDS: readonly PulsationRecord[] = [
  {
    id: 'classical-cepheid',
    label: 'Classical Cepheid',
    cause: 'He II ionization kappa-mechanism in an intermediate-mass yellow supergiant',
    domain: {
      minTemperatureK: 5400, maxTemperatureK: 6700,
      minLuminositySun: 400, maxLuminositySun: 1e6,
      minMassSun: 2.5, maxMassSun: 30,
      minLogG: 0.2, maxLogG: 2.7,
    },
    riseFraction: 0.25,
    radiusSemiAmp: 0.052,
    temperatureSemiAmp: 0.095,
    temperaturePhaseShift: -0.18,
    secondaryPeriodRatio: 0,
    secondaryWeight: 0,
    periodS: (_m, _r, lum) => DAY * det.pow(lum / 316, 1 / 1.15),
  },
  {
    id: 'type-ii-cepheid',
    label: 'Type II Cepheid',
    cause: 'He II ionization kappa-mechanism in a low-mass post-horizontal-branch giant',
    domain: {
      minTemperatureK: 5200, maxTemperatureK: 6800,
      minLuminositySun: 80, maxLuminositySun: 1e4,
      minMassSun: 0.4, maxMassSun: 1.5,
      minLogG: 0.3, maxLogG: 2.8,
    },
    riseFraction: 0.28,
    radiusSemiAmp: 0.06,
    temperatureSemiAmp: 0.10,
    temperaturePhaseShift: -0.16,
    secondaryPeriodRatio: 0,
    secondaryWeight: 0,
    periodS: (_m, _r, lum) => DAY * 0.6 * det.pow(lum / 45, 0.95),
  },
  {
    id: 'rr-lyrae',
    label: 'RR Lyrae',
    cause: 'He II ionization kappa-mechanism on the horizontal branch',
    domain: {
      minTemperatureK: 6000, maxTemperatureK: 7600,
      minLuminositySun: 25, maxLuminositySun: 100,
      minMassSun: 0.45, maxMassSun: 1.0,
      minLogG: 2.3, maxLogG: 3.5,
    },
    riseFraction: 0.18,
    radiusSemiAmp: 0.075,
    temperatureSemiAmp: 0.09,
    temperaturePhaseShift: -0.20,
    secondaryPeriodRatio: 0,
    secondaryWeight: 0,
    periodS: (m, r) => DAY * Math.min(Math.max(0.056 * det.pow(r, 1.7) * det.pow(m, -0.68), 0.2), 1.0),
  },
  {
    id: 'mira',
    label: 'Mira variable',
    cause: 'H/He ionization pulsation and TiO molecular opacity cycles on the asymptotic giant branch',
    domain: {
      minTemperatureK: 1900, maxTemperatureK: 3600,
      minLuminositySun: 1000, maxLuminositySun: 2e5,
      minMassSun: 0.6, maxMassSun: 10,
      minLogG: -1.5, maxLogG: 0.5,
    },
    riseFraction: 0.42,
    radiusSemiAmp: 0.18,
    temperatureSemiAmp: 0.14,
    temperaturePhaseShift: -0.10,
    secondaryPeriodRatio: 0,
    secondaryWeight: 0,
    periodS: (_m, _r, lum) => DAY * Math.min(Math.max(100 * det.pow(10, (det.log10(lum) - 2.35) / 0.78), 100), 900),
  },
  {
    id: 'semiregular-giant',
    label: 'Semiregular giant',
    cause: 'Multi-mode radial convection and acoustic oscillations in a cool giant envelope',
    domain: {
      minTemperatureK: 2700, maxTemperatureK: 4200,
      minLuminositySun: 120, maxLuminositySun: 1000,
      minMassSun: 0.6, maxMassSun: 15,
      minLogG: -0.5, maxLogG: 1.5,
    },
    riseFraction: 0.48,
    radiusSemiAmp: 0.045,
    temperatureSemiAmp: 0.045,
    temperaturePhaseShift: -0.10,
    secondaryPeriodRatio: 0.54,
    secondaryWeight: 0.45,
    periodS: (m, r) => DAY * Math.min(Math.max(dynamicalPeriodDays(0.09, m, r), 25), 250),
  },
  {
    id: 'delta-scuti',
    label: 'Delta Scuti',
    cause: 'He II ionization p-mode acoustic pulsation in an A or F star',
    domain: {
      minTemperatureK: 6600, maxTemperatureK: 8600,
      minLuminositySun: 4, maxLuminositySun: 60,
      minMassSun: 1.3, maxMassSun: 2.8,
      minLogG: 3.3, maxLogG: 4.35,
    },
    riseFraction: 0.36,
    radiusSemiAmp: 0.015,
    temperatureSemiAmp: 0.025,
    temperaturePhaseShift: -0.12,
    secondaryPeriodRatio: 0.772,
    secondaryWeight: 0.55,
    periodS: (m, r) => DAY * Math.min(Math.max(dynamicalPeriodDays(0.033, m, r), 0.02), 0.3),
  },
  {
    id: 'gamma-doradus',
    label: 'Gamma Doradus',
    cause: 'Convective blocking g-mode oscillations near the F-star transition',
    domain: {
      minTemperatureK: 6800, maxTemperatureK: 7500,
      minLuminositySun: 2.2, maxLuminositySun: 14,
      minMassSun: 1.2, maxMassSun: 1.9,
      minLogG: 3.9, maxLogG: 4.45,
    },
    riseFraction: 0.50,
    radiusSemiAmp: 0.004,
    temperatureSemiAmp: 0.014,
    temperaturePhaseShift: 0,
    secondaryPeriodRatio: 0.86,
    secondaryWeight: 0.50,
    periodS: (_m, _r, _l, seed) => DAY * (0.4 + 2.2 * draw(seed, 'var.gdor-period')),
  },
  {
    id: 'beta-cephei',
    label: 'Beta Cephei',
    cause: 'Iron-group opacity bump kappa-mechanism p-modes in a hot B star',
    domain: {
      minTemperatureK: 19000, maxTemperatureK: 29000,
      minLuminositySun: 2000, maxLuminositySun: 2e5,
      minMassSun: 7, maxMassSun: 25,
      minLogG: 3.2, maxLogG: 4.35,
    },
    riseFraction: 0.48,
    radiusSemiAmp: 0.012,
    temperatureSemiAmp: 0.022,
    temperaturePhaseShift: -0.08,
    secondaryPeriodRatio: 0.89,
    secondaryWeight: 0.45,
    periodS: (m, r) => DAY * Math.min(Math.max(dynamicalPeriodDays(0.035, m, r), 0.08), 0.35),
  },
  {
    id: 'spb',
    label: 'Slowly pulsating B star',
    cause: 'Iron-group opacity bump g-mode gravity waves in a mid-B star',
    domain: {
      minTemperatureK: 11000, maxTemperatureK: 19000,
      minLuminositySun: 80, maxLuminositySun: 8000,
      minMassSun: 2.8, maxMassSun: 9,
      minLogG: 3.4, maxLogG: 4.45,
    },
    riseFraction: 0.50,
    radiusSemiAmp: 0.005,
    temperatureSemiAmp: 0.016,
    temperaturePhaseShift: 0,
    secondaryPeriodRatio: 0.81,
    secondaryWeight: 0.50,
    periodS: (_m, _r, _l, seed) => DAY * (0.6 + 2.6 * draw(seed, 'var.spb-period')),
  },
  {
    id: 'lbv',
    label: 'Luminous blue variable',
    cause: 'Eddington-limit S Doradus envelope expansion and cooling cycle',
    domain: {
      minTemperatureK: 14000, maxTemperatureK: 60000,
      minLuminositySun: 2.5e5, maxLuminositySun: 1e7,
      minMassSun: 25, maxMassSun: 200,
      minLogG: 0.5, maxLogG: 4.2,
    },
    riseFraction: 0.35,
    radiusSemiAmp: 0.22,
    temperatureSemiAmp: 0.20,
    temperaturePhaseShift: 0.50,
    secondaryPeriodRatio: 0.37,
    secondaryWeight: 0.35,
    periodS: (_m, _r, _l, seed) => DAY * (180 + 700 * draw(seed, 'var.lbv-period')),
  },
  {
    id: 'zz-ceti',
    label: 'ZZ Ceti white dwarf',
    cause: 'Hydrogen partial ionization g-mode non-radial pulsation in a cooling white dwarf',
    domain: {
      compactKind: 'white dwarf',
      minTemperatureK: 10800, maxTemperatureK: 12600,
      minLuminositySun: 1e-6, maxLuminositySun: 1,
      minMassSun: 0.2, maxMassSun: 1.44,
      minLogG: 6.5, maxLogG: 9.5,
    },
    riseFraction: 0.45,
    radiusSemiAmp: 0,
    temperatureSemiAmp: 0.032,
    temperaturePhaseShift: 0,
    secondaryPeriodRatio: 0.73,
    secondaryWeight: 0.65,
    periodS: (_m, _r, _l, seed) => 150 + 1050 * draw(seed, 'var.dav-period'),
  },
  {
    id: 'v777-her',
    label: 'V777 Her white dwarf',
    cause: 'Helium partial ionization g-mode pulsation in a hot white dwarf',
    domain: {
      compactKind: 'white dwarf',
      minTemperatureK: 21500, maxTemperatureK: 29000,
      minLuminositySun: 1e-5, maxLuminositySun: 5,
      minMassSun: 0.2, maxMassSun: 1.44,
      minLogG: 6.5, maxLogG: 9.5,
    },
    riseFraction: 0.46,
    radiusSemiAmp: 0,
    temperatureSemiAmp: 0.028,
    temperaturePhaseShift: 0,
    secondaryPeriodRatio: 0.76,
    secondaryWeight: 0.60,
    periodS: (_m, _r, _l, seed) => 120 + 880 * draw(seed, 'var.dbv-period'),
  },
  {
    id: 'gw-vir',
    label: 'GW Vir pre-white dwarf',
    cause: 'Carbon and oxygen partial ionization g-mode pulsation in a very hot degenerate star',
    domain: {
      compactKind: 'white dwarf',
      minTemperatureK: 75000, maxTemperatureK: 170000,
      minLuminositySun: 1e-2, maxLuminositySun: 1e4,
      minMassSun: 0.3, maxMassSun: 1.44,
      minLogG: 5.5, maxLogG: 9.0,
    },
    riseFraction: 0.48,
    radiusSemiAmp: 0,
    temperatureSemiAmp: 0.025,
    temperaturePhaseShift: 0,
    secondaryPeriodRatio: 0.68,
    secondaryWeight: 0.65,
    periodS: (_m, _r, _l, seed) => 300 + 2700 * draw(seed, 'var.dov-period'),
  },
];

function asymmetricWave(phase01: number, riseFraction: number): number {
  const x = ((phase01 % 1) + 1) % 1;
  const r = Math.min(Math.max(riseFraction, 0.05), 0.95);
  const angle = x < r ? (x / r) * Math.PI : Math.PI + ((x - r) / (1 - r)) * Math.PI;
  return -det.cos(angle);
}

function matchesDomain(
  d: PulsationDomain,
  compactKind: 'white dwarf' | 'neutron star' | undefined,
  temperatureK: number,
  luminositySun: number,
  massSun: number,
  logg: number,
): boolean {
  if ((d.compactKind ?? undefined) !== compactKind) return false;
  return temperatureK >= d.minTemperatureK && temperatureK <= d.maxTemperatureK
    && luminositySun >= d.minLuminositySun && luminositySun <= d.maxLuminositySun
    && massSun >= d.minMassSun && massSun <= d.maxMassSun
    && logg >= d.minLogG && logg <= d.maxLogG;
}

export function matchingPulsations(body: Pick<Body, 'make' | 'mass' | 'radius' | 'temperature' | 'compact'>): readonly PulsationRecord[] {
  if (body.make !== 'star' || !(body.radius > 0) || !(body.temperature > 0) || !(body.mass > 0)) return [];
  const massSun = body.mass / SUN_KG;
  const radiusSun = body.radius / SUN_M;
  const luminositySun = luminositySunsFromRT(radiusSun, body.temperature);
  const gravityCgs = 100 * gravityM3KgS2 * body.mass / (body.radius * body.radius);
  const logg = det.log10(Math.max(gravityCgs, 1e-6));
  const compactKind = body.compact?.kind;
  return PULSATION_RECORDS.filter(rec => matchesDomain(rec.domain, compactKind, body.temperature, luminositySun, massSun, logg));
}

export function stellarVariability(
  body: Pick<Body, 'make' | 'mass' | 'radius' | 'temperature' | 'day' | 'compact' | 'feeds'>,
  seed: number,
  moment: Moment,
): VariabilityReading {
  const classes: string[] = [];
  const causes: string[] = [];
  const pulsations = matchingPulsations(body);
  let radiusScale = 1;
  let temperatureScale = 1, spotTemperatureScale = 1;
  let primaryPeriodS: number | null = null;
  let primaryPhase01 = 0;
  let peakLumRatio = 1;

  if (pulsations.length) {
    const rec = pulsations[0]!;
    const massSun = body.mass / SUN_KG;
    const radiusSun = body.radius / SUN_M;
    const luminositySun = luminositySunsFromRT(radiusSun, body.temperature);
    const periodS = rec.periodS(massSun, radiusSun, luminositySun, seed);
    const ph1 = (phase(moment, rate(periodS)) + draw(seed, 'var.phase1')) % 1;
    let rWave = asymmetricWave(ph1, rec.riseFraction);
    let tWave = asymmetricWave(ph1 + rec.temperaturePhaseShift, rec.riseFraction);
    if (rec.secondaryPeriodRatio > 0 && rec.secondaryWeight > 0) {
      const p2 = periodS * rec.secondaryPeriodRatio;
      const ph2 = (phase(moment, rate(p2)) + draw(seed, 'var.phase2')) % 1;
      const w2 = rec.secondaryWeight;
      const norm = 1 / (1 + w2);
      rWave = (rWave + w2 * det.sin(TAU * ph2)) * norm;
      tWave = (tWave + w2 * det.sin(TAU * (ph2 + rec.temperaturePhaseShift))) * norm;
    }
    radiusScale = Math.max(0.5, 1 + rec.radiusSemiAmp * rWave);
    temperatureScale = Math.max(0.5, 1 + rec.temperatureSemiAmp * tWave);
    primaryPeriodS = periodS;
    primaryPhase01 = ph1;
    const sign = det.cos(TAU * rec.temperaturePhaseShift) < 0 ? -1 : 1;
    const rHi = 1 + rec.radiusSemiAmp;
    const tAtRHi = Math.max(0.5, 1 + sign * rec.temperatureSemiAmp);
    const rLo = Math.max(0.5, 1 - rec.radiusSemiAmp);
    const tAtRLo = Math.max(0.5, 1 - sign * rec.temperatureSemiAmp);
    const lumA = rHi * rHi * det.whole(tAtRHi, 4);
    const lumB = rLo * rLo * det.whole(tAtRLo, 4);
    const bolRatio = Math.max(lumA / Math.max(lumB, 1e-4), lumB / Math.max(lumA, 1e-4));
    const visShiftRatio = sign < 0 ? det.whole(rHi / rLo, 2) : 1;
    peakLumRatio = Math.max(bolRatio, visShiftRatio, 1);
    classes.push(rec.label);
    causes.push(rec.cause);
  }

  const spotCover = !body.compact && body.make === 'star' ? spotted(body.temperature, Math.abs(body.day)) : 0;
  if (spotCover >= 0.015 && Number.isFinite(body.day) && Math.abs(body.day) > 0) {
    const rotPeriodS = Math.abs(body.day);
    const rotPhase = (phase(moment, rate(rotPeriodS)) + draw(seed, 'var.spot-phase')) % 1;
    const spotMod = 0.28 * spotCover * det.cos(TAU * rotPhase);
    spotTemperatureScale = det.pow(Math.max(1 - spotMod, 0.5), 0.25);
    temperatureScale *= spotTemperatureScale;
    if (primaryPeriodS === null) {
      primaryPeriodS = rotPeriodS;
      primaryPhase01 = rotPhase;
    }
    peakLumRatio = Math.max(peakLumRatio, (1 + 0.28 * spotCover) / Math.max(1 - 0.28 * spotCover, 0.2));
    classes.push(body.temperature < 4000 ? 'UV Ceti / BY Draconis' : 'BY Draconis');
    causes.push('Starspot rotational modulation and magnetic flare activity');
  }

  if (body.feeds) {
    classes.push('Cataclysmic donor');
    causes.push('Roche-lobe mass transfer onto a compact companion');
  }

  const luminosityScale = radiusScale * radiusScale * det.whole(temperatureScale, 4);
  const amplitudeMag = peakLumRatio > 1 ? 2.5 * det.log10(peakLumRatio) : 0;
  return {
    variable: classes.length > 0,
    classes,
    causes,
    periodS: primaryPeriodS,
    periodDays: primaryPeriodS !== null ? primaryPeriodS / DAY : null,
    phase01: primaryPhase01,
    radiusScale,
    temperatureScale,
    spotTemperatureScale,
    luminosityScale,
    amplitudeMag,
  };
}
