import { lightSpeedUmS } from '../../../core/physics/constants';
import type { ExcitedSpectrum } from '../light/adapters/emit/record';

export interface FuelBandSpec {
  readonly name: string;
  readonly um: number;
  readonly fracSigma: number;
  readonly wattsPerM2AtRef: number;
  readonly source: string;
}

export interface FuelProfile {
  readonly id: string;
  readonly label: string;
  readonly heatOfCombustionJKg: number;
  readonly referenceHeatReleaseWm2: number;
  readonly flameTemperatureK: number;
  readonly emberTemperatureK: number;
  readonly emberAreaShare: number;
  readonly flameThicknessM: number;
  readonly sootTauVPerM: number;
  readonly smokeRatio: number;
  readonly smokeVisibleAlbedo: number;
  readonly minOxygenShare: number;
  readonly rainQuenchMmH: number;
  readonly humidityQuench: number;
  readonly bands: readonly FuelBandSpec[];
  readonly source: string;
}

// source: Dry biomass/hydrocarbon heats of combustion (Drysdale 2011 Intro. to Fire Dynamics; Wooster et al. 2021 RSE 267; Belcher & McElwain 2008 Science 321 O2 limit 15%).
export const FUEL_PROFILES: Readonly<Record<'wood' | 'grass' | 'peat' | 'oil-seep' | 'natural-gas', FuelProfile>> = {
  wood: {
    id: 'wood',
    label: 'Wood fire',
    heatOfCombustionJKg: 1.85e7,
    referenceHeatReleaseWm2: 1.2e5,
    flameTemperatureK: 1380,
    emberTemperatureK: 1020,
    emberAreaShare: 0.72,
    flameThicknessM: 1.2,
    sootTauVPerM: 1.2,
    smokeRatio: 1.6,
    smokeVisibleAlbedo: 0.62,
    minOxygenShare: 0.15,
    rainQuenchMmH: 12,
    humidityQuench: 0.92,
    bands: [
      { name: 'K I 766.5/769.9 nm wood flame doublet', um: 0.7682, fracSigma: 0.004, wattsPerM2AtRef: 45, source: 'Wooster et al. 2021 RSE 267, 112694' },
      { name: 'Na I 589.3 nm wood flame doublet', um: 0.5893, fracSigma: 0.005, wattsPerM2AtRef: 14, source: 'Wooster et al. 2021 RSE 267, 112694' },
      { name: 'Hot CO2 4.26 um wood combustion band', um: 4.26, fracSigma: 0.03, wattsPerM2AtRef: 650, source: 'Wooster et al. 2021 RSE 267, 112694' },
    ],
    source: 'Drysdale 2011 + Wooster et al. 2021 + Belcher & McElwain 2008',
  },
  grass: {
    id: 'grass',
    label: 'Grass fire',
    heatOfCombustionJKg: 1.75e7,
    referenceHeatReleaseWm2: 5.0e5,
    flameTemperatureK: 1280,
    emberTemperatureK: 880,
    emberAreaShare: 0.38,
    flameThicknessM: 0.8,
    sootTauVPerM: 0.9,
    smokeRatio: 1.3,
    smokeVisibleAlbedo: 0.65,
    minOxygenShare: 0.15,
    rainQuenchMmH: 5,
    humidityQuench: 0.85,
    bands: [
      { name: 'K I 766.5/769.9 nm grass flame doublet', um: 0.7682, fracSigma: 0.004, wattsPerM2AtRef: 58, source: 'Wooster et al. 2021 RSE 267, 112694' },
      { name: 'Hot CO2 4.26 um grass combustion band', um: 4.26, fracSigma: 0.03, wattsPerM2AtRef: 520, source: 'Wooster et al. 2021 RSE 267, 112694' },
    ],
    source: 'Drysdale 2011 + Wooster et al. 2021',
  },
  peat: {
    id: 'peat',
    label: 'Smouldering peat fire',
    heatOfCombustionJKg: 2.0e7,
    referenceHeatReleaseWm2: 4.5e4,
    flameTemperatureK: 860,
    emberTemperatureK: 780,
    emberAreaShare: 0.88,
    flameThicknessM: 0.25,
    sootTauVPerM: 0.4,
    smokeRatio: 4.5,
    smokeVisibleAlbedo: 0.72,
    minOxygenShare: 0.12,
    rainQuenchMmH: 25,
    humidityQuench: 0.98,
    bands: [
      { name: 'Smouldering CO2 4.26 um peat band', um: 4.26, fracSigma: 0.03, wattsPerM2AtRef: 180, source: 'Rein 2013 Smouldering Fires + Wooster et al. 2021' },
    ],
    source: 'Rein 2013 Smouldering Fires + Drysdale 2011',
  },
  'oil-seep': {
    id: 'oil-seep',
    label: 'Burning oil seep',
    heatOfCombustionJKg: 4.3e7,
    referenceHeatReleaseWm2: 1.4e6,
    flameTemperatureK: 1620,
    emberTemperatureK: 1120,
    emberAreaShare: 0.55,
    flameThicknessM: 1.8,
    sootTauVPerM: 2.8,
    smokeRatio: 3.0,
    smokeVisibleAlbedo: 0.18,
    minOxygenShare: 0.14,
    rainQuenchMmH: 45,
    humidityQuench: 1.0,
    bands: [
      { name: 'C2 Swan 516 nm hydrocarbon band', um: 0.5165, fracSigma: 0.015, wattsPerM2AtRef: 32, source: 'Pearse & Gaydon 1976 + Modest 2013' },
      { name: 'Hot CO2 4.26 um oil flame band', um: 4.26, fracSigma: 0.03, wattsPerM2AtRef: 980, source: 'Modest 2013 Radiative Heat Transfer' },
    ],
    source: 'Drysdale 2011 + Modest 2013 + Bond & Bergstrom 2006',
  },
  'natural-gas': {
    id: 'natural-gas',
    label: 'Natural gas flare',
    heatOfCombustionJKg: 5.0e7,
    referenceHeatReleaseWm2: 1.8e6,
    flameTemperatureK: 1950,
    emberTemperatureK: 720,
    emberAreaShare: 0.12,
    flameThicknessM: 1.4,
    sootTauVPerM: 0.12,
    smokeRatio: 0.3,
    smokeVisibleAlbedo: 0.35,
    minOxygenShare: 0.14,
    rainQuenchMmH: 80,
    humidityQuench: 1.0,
    bands: [
      { name: 'CH* 431 nm blue methane flame band', um: 0.4314, fracSigma: 0.014, wattsPerM2AtRef: 110, source: 'Pearse & Gaydon 1976 CH A-X band' },
      { name: 'C2 Swan 516.5 nm cyan-green band', um: 0.5165, fracSigma: 0.014, wattsPerM2AtRef: 55, source: 'Pearse & Gaydon 1976 C2 Swan system' },
      { name: 'OH* 309 nm UV radical band', um: 0.309, fracSigma: 0.015, wattsPerM2AtRef: 40, source: 'Pearse & Gaydon 1976 OH A-X band' },
      { name: 'Hot CO2 4.26 um gas flame band', um: 4.26, fracSigma: 0.03, wattsPerM2AtRef: 1100, source: 'Modest 2013 Radiative Heat Transfer' },
    ],
    source: 'Drysdale 2011 + Pearse & Gaydon 1976',
  },
};

export function fuelExcitedBands(
  profile: FuelProfile,
  areaM2: number,
  vigour: number,
): readonly ExcitedSpectrum[] {
  if (!(areaM2 > 0 && vigour > 0)) return [];
  return profile.bands.map(b => {
    const nuCenterHz = lightSpeedUmS / b.um;
    return {
      form: 'line' as const,
      name: b.name,
      nuCenterHz,
      sigmaHz: nuCenterHz * b.fracSigma,
      watts: areaM2 * vigour * b.wattsPerM2AtRef,
      basis: 'measured' as const,
      source: b.source,
    };
  });
}
