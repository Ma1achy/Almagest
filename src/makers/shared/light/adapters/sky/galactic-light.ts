import { BoundedMap } from '../../../../../core/memory/cache';
import { NU_MAX, NU_MIN, nuOfUm, type Basis } from '../../../../../core/physics/light/spectrum/domain';
import { MILKY_WAY } from '../../../../cosmos/galaxy/catalogue/milky-way';
import { findScenario } from '../../../../cosmos/galaxy/presets/index';
import { broken } from '../../../../../core/result';
import { defaultParams } from '../../../../cosmos/galaxy/presets/procedural/index';
import { lightFor } from '../../../../cosmos/galaxy/physics/galaxy-model';
import type { ProceduralGalaxyParams } from '../../../../cosmos/galaxy/types';
import { COMPONENTS, LINE_NUS, bandPower, galaxySpectrum, type Component, type GalaxySpectrum } from '../../../../cosmos/galaxy/physics/spectrum/galaxy';
import { WATTS_PER_ERG_S, type SpectralBand } from '../../../../../core/physics/light/spectrum/bands';
import type { DirectionClass } from '../../faults';
import { type EmissionPart } from '../../reading';
import type { WebRegionRecord } from '../../records';

const GALAXY_GRID_N = 192;
const SEEN_HZ = [nuOfUm(5), nuOfUm(0.0913)] as const;
const SEEN_STEP_LN = 0.02;
const spread = (from: number, to: number, count: number) => Array.from({ length: count }, (_, i) => i === count - 1 ? to : from * Math.exp((i / (count - 1)) * Math.log(to / from)));
// source: FSPS spectra keep the 4000 A break and the colour of each age only where they are sampled finer than a filter is wide
const SEEN_NUS: readonly number[] = [...spread(...SEEN_HZ, Math.ceil(Math.log(SEEN_HZ[1] / SEEN_HZ[0]) / SEEN_STEP_LN) + 1), ...LINE_NUS.filter(nu => nu > SEEN_HZ[0] && nu < SEEN_HZ[1])].sort((a, b) => a - b);
const GALAXY_NUS: number[] = [
  ...spread(NU_MIN, NU_MAX, GALAXY_GRID_N).filter(nu => nu < SEEN_HZ[0] || nu > SEEN_HZ[1]),
  ...SEEN_NUS, ...LINE_NUS.filter(nu => nu < SEEN_HZ[0] || nu > SEEN_HZ[1]),
].sort((a, b) => a - b);

const SPECTRUM_CACHE = new BoundedMap<string, GalaxySpectrum>(128);

const seenKey = (params: ProceduralGalaxyParams) => JSON.stringify(params) + '/seen';

export const makeSeenSpectrum = (params: ProceduralGalaxyParams): GalaxySpectrum => galaxySpectrum(params, [...SEEN_NUS]);
export const spectrumHeld = (params: ProceduralGalaxyParams): boolean => SPECTRUM_CACHE.has(seenKey(params));
export const keepSpectrum = (params: ProceduralGalaxyParams, spectrum: GalaxySpectrum): void => { SPECTRUM_CACHE.set(seenKey(params), spectrum); };

export function defaultMilkyWayParams(): ProceduralGalaxyParams {
  const scenario = findScenario('milky_way');
  return scenario ? scenario.params : broken('the milky_way scenario is gone from makers/cosmos/galaxy/presets/index');
}

function synthesizeGalaxyParams(r: WebRegionRecord): ProceduralGalaxyParams {
  if (r.galaxyParams) return r.galaxyParams;
  const mStar = Math.max(1e6, r.stellarMassMsun ?? MILKY_WAY.stellarMassMsun);
  const sfr = Math.max(0, r.sfrMsunYr ?? 1.65 * (mStar / MILKY_WAY.stellarMassMsun));
  const quenched = sfr / mStar < 1e-11;
  const base = defaultParams({
    seed: 1719,
    bulge: quenched ? 0.92 : 0.26,
    arms: quenched ? 0 : 2,
    armStrength: quenched ? 0 : 0.72,
    dust: quenched ? 0.01 : 0.74,
    knots: quenched ? 0.02 : 0.85,
    gasFraction: quenched ? 0.005 : 0.16,
    starFormationRate: Math.max(1e-4, sfr),
    jetStrength: r.jetStrength ?? 0,
  });
  base.intrinsicLum1e6LsunR = lightFor(base, mStar) / 1e6;
  return base;
}

function spectrumFor(params: ProceduralGalaxyParams, { nuLoHz, nuHiHz }: SpectralBand): GalaxySpectrum {
  if (nuLoHz >= SEEN_HZ[0] && nuHiHz <= SEEN_HZ[1]) return SPECTRUM_CACHE.getOrMake(seenKey(params), () => makeSeenSpectrum(params));
  return SPECTRUM_CACHE.getOrMake(JSON.stringify(params), () => galaxySpectrum(params, GALAXY_NUS));
}

const COMPONENT_META: Readonly<
  Record<Component, { readonly label: string; readonly mechanism: string; readonly direction: DirectionClass; readonly basis: Basis; readonly source: string }>
> = {
  stars: {
    label: 'Stellar populations',
    mechanism: 'Old bulge/disc and young OB stellar photospheres attenuated by galactic dust and gas',
    direction: 'disc',
    basis: 'measured',
    source: 'makers/cosmos/galaxy/physics/spectrum/galaxy.ts + FSPS/MaStar SED',
  },
  dust: {
    label: 'Interstellar dust thermal and PAH emission',
    mechanism: 'Starlight-heated PAH bands and silicate/carbon grain continuum',
    direction: 'disc',
    basis: 'measured',
    source: 'Draine & Li 2007 (galaxy-spectrum.ts)',
  },
  spinning: {
    label: 'Spinning dust anomalous microwave emission',
    mechanism: 'Rotational dipole radiation of ultra-small interstellar grains near 21 GHz',
    direction: 'disc',
    basis: 'measured',
    source: 'Planck 2015 XXV (spectrum/sources.ts)',
  },
  ionised: {
    label: 'Diffuse and H II ionised gas',
    mechanism: 'Lines and continuum of photoionised gas, free-free light of 8000 K gas',
    direction: 'disc',
    basis: 'theory',
    source: 'van Hoof et al. 2014 (spectrum/freefree.ts); Byler et al. 2017',
  },
  hot: {
    label: 'Hot coronal X-ray halo gas',
    mechanism: '2.2e6 K collisionally ionised galactic halo bremsstrahlung and metal lines',
    direction: 'isotropic',
    basis: 'measured',
    source: 'Henley & Shelton 2013 (spectrum/sources.ts HALO_GAS)',
  },
  synchrotron: {
    label: 'Cosmic-ray synchrotron halo and disc',
    mechanism: 'Relativistic cosmic-ray electrons gyrating in microgauss galactic magnetic field',
    direction: 'isotropic',
    basis: 'measured',
    source: 'Orlando & Strong 2013 + Aharonian et al. 2010 (spectrum/cosmic-rays.ts)',
  },
  compton: {
    label: 'Cosmic-ray inverse Compton',
    mechanism: 'Cosmic-ray electrons upscattering CMB, starlight and dust infrared photons',
    direction: 'isotropic',
    basis: 'theory',
    source: 'Blumenthal & Gould 1970 Klein-Nishina kernel (spectrum/cosmic-rays.ts)',
  },
  brems: {
    label: 'Cosmic-ray electron bremsstrahlung',
    mechanism: 'Relativistic electron bremsstrahlung on interstellar H and He',
    direction: 'disc',
    basis: 'theory',
    source: 'Bisschoff et al. 2019 LIS (spectrum/cosmic-rays.ts)',
  },
  pion: {
    label: 'Cosmic-ray hadronic pion decay',
    mechanism: 'Inelastic cosmic-ray proton collisions producing pi0 -> 2gamma',
    direction: 'disc',
    basis: 'measured',
    source: 'Kafexhiu et al. 2014 + Kelner et al. 2006 (spectrum/cosmic-rays.ts)',
  },
  binaries: {
    label: 'Low-mass and high-mass X-ray binaries',
    mechanism: 'Accreting neutron-star and black-hole binaries scaling with M_star and SFR',
    direction: 'isotropic',
    basis: 'measured',
    source: 'Grimm, Gilfanov & Sunyaev 2002 (spectrum/sources.ts XRB)',
  },
};

export function addGalaxyLight(r: WebRegionRecord, band: SpectralBand, parts: EmissionPart[]) {
  const params = synthesizeGalaxyParams(r);
  const gs = spectrumFor(params, band);

  for (const comp of COMPONENTS) {
    const ergS = bandPower(gs, [comp], band.nuLoHz, band.nuHiHz, 'power');
    const watts = WATTS_PER_ERG_S * Math.max(0, ergS);
    if (watts > 0) {
      const meta = COMPONENT_META[comp];
      parts.push({
        name: meta.label,
        family: 'the-web',
        mechanism: meta.mechanism,
        direction: meta.direction,
        watts,
        basis: meta.basis,
        source: meta.source,
      });
    }
  }
  return { gs, params };
}
