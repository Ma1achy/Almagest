export interface BioluminescenceProfile {
  readonly id: string;
  readonly label: string;
  readonly peakUm: number;
  readonly fracSigma: number;
  readonly secondaryUm?: number;
  readonly secondaryShare?: number;
  readonly wattsPerUnit?: number;
  readonly wattsPerM3?: number;
  readonly volumetric: boolean;
  readonly nocturnalOnly: boolean;
  readonly periodS?: number;
  readonly pulseDurationS?: number;
  readonly decayS?: number;
  readonly pulsesPerBurst?: number;
  readonly baselineShare?: number;
  readonly temperatureQ10?: number;
  readonly source: string;
}

// source: Marine & terrestrial bioluminescence spectra and power (Widder 2010 Science 328, 704; Haddock et al. 2010 ARMS 2, 443; Oliveira et al. 2012; Lloyd 1966; Buck 1988).
export const BIOLUMINESCENCE_PROFILES: Readonly<
  Record<'fungi' | 'sea-sparkle' | 'deep-sea-lure' | 'deep-sea-dragonfish' | 'deep-sea-jelly' | 'glow-worm' | 'firefly', BioluminescenceProfile>
> = {
  fungi: {
    id: 'fungi',
    label: 'Bioluminescent fungi',
    peakUm: 0.525,
    fracSigma: 0.048,
    wattsPerUnit: 2.0e-7,
    volumetric: false,
    nocturnalOnly: false,
    source: 'Desjardin et al. 2008 + Oliveira et al. 2012 Curr. Biol. 22 hispidin luciferin (520-530 nm)',
  },
  'sea-sparkle': {
    id: 'sea-sparkle',
    label: 'Sea sparkle dinoflagellates',
    peakUm: 0.474,
    fracSigma: 0.042,
    wattsPerM3: 6.0e-4,
    volumetric: true,
    nocturnalOnly: true,
    source: 'Latz et al. 1994 + Widder 2010 Science 328, 704 Noctiluca/Pyrodinium 474 nm shear-woken glow',
  },
  'deep-sea-lure': {
    id: 'deep-sea-lure',
    label: 'Deep-sea bioluminescent lure',
    peakUm: 0.480,
    fracSigma: 0.040,
    wattsPerUnit: 4.5e-6,
    volumetric: false,
    nocturnalOnly: false,
    periodS: 5.5,
    pulseDurationS: 1.8,
    decayS: 1.2,
    baselineShare: 0.25,
    source: 'Widder 2010 Science 328, 704 + Herring 1983 mesopelagic photophore lures',
  },
  'deep-sea-dragonfish': {
    id: 'deep-sea-dragonfish',
    label: 'Deep-sea red suborbital lure',
    peakUm: 0.705,
    fracSigma: 0.032,
    secondaryUm: 0.475,
    secondaryShare: 0.2,
    wattsPerUnit: 3.0e-6,
    volumetric: false,
    nocturnalOnly: false,
    periodS: 7.0,
    pulseDurationS: 2.2,
    decayS: 1.0,
    baselineShare: 0.15,
    source: 'Widder et al. 1984 Science 225, 512 Malacosteus far-red 705 nm photophore',
  },
  'deep-sea-jelly': {
    id: 'deep-sea-jelly',
    label: 'Bioluminescent deep-sea jelly',
    peakUm: 0.475,
    fracSigma: 0.045,
    wattsPerM3: 2.2e-4,
    volumetric: true,
    nocturnalOnly: false,
    periodS: 3.4,
    pulseDurationS: 0.9,
    decayS: 0.6,
    baselineShare: 0.12,
    source: 'Haddock et al. 2010 Ann. Rev. Mar. Sci. 2, 443 medusa/ctenophore glow',
  },
  'glow-worm': {
    id: 'glow-worm',
    label: 'Glow-worm lure threads',
    peakUm: 0.487,
    fracSigma: 0.044,
    wattsPerUnit: 3.5e-7,
    volumetric: false,
    nocturnalOnly: true,
    source: 'Meyer-Rochow 2007 Luminescence 22 Arachnocampa 487 nm steady glow',
  },
  firefly: {
    id: 'firefly',
    label: 'Firefly courtship flashes',
    peakUm: 0.565,
    fracSigma: 0.038,
    wattsPerUnit: 4.5e-5,
    volumetric: false,
    nocturnalOnly: true,
    periodS: 5.8,
    pulseDurationS: 0.35,
    decayS: 0.18,
    pulsesPerBurst: 2,
    baselineShare: 0,
    temperatureQ10: 2.0,
    source: 'Lloyd 1966 + Buck 1988 Quart. Rev. Biol. 63 firefly flash rhythms and Q10',
  },
};
