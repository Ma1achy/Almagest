import { MILKY_WAY } from '../../cosmos/galaxy/catalogue/milky-way';
import { CATALOGUE_V, EXTINCTION_A0, EXTINCTION_H } from '../../cosmos/galaxy/scene/stellar/solar-neighbourhood';
import type { SurveyDifference } from './gives';

// source: Ticket #237 — generated Milky Way against published Galactic surveys
export const MILKY_WAY_SURVEY_DIFFERENCES: readonly SurveyDifference[] = [
  {
    id: 'near-stars-limit',
    what: 'Bright catalogue star completeness',
    generated: `Hipparcos stars overlaid to V = ${CATALOGUE_V} mag (8,785 stars), smooth quintic handover to procedural stars beyond`,
    survey: 'Gaia DR3 complete to G ~ 20.7 mag (~1.8 billion stars); Hipparcos complete to V ~ 7.3 mag',
    error: 'Faint stars beyond V = 6.5 mag are procedural rather than individually matched to Gaia DR3',
    source: 'ESA 1997 (ESA SP-1200); Gaia Collaboration 2023 (A&A 674, A1)',
  },
  {
    id: 'proper-motions',
    what: 'Stellar proper motions',
    generated: 'Static J2000 Hipparcos positions in hipparcos-data.gen.ts',
    survey: 'Measured 5-parameter astrometry (proper motion & parallax) in Hipparcos and Gaia DR3',
    error: 'Constellation shapes do not drift over millennia in the overlaid Hipparcos table',
    source: 'van Leeuwen 2007 (A&A 474, 653); Gaia Collaboration 2023',
  },
  {
    id: 'dust-extinction',
    what: 'Solar neighbourhood visual extinction',
    generated: `Exponential dust layer A0 = ${EXTINCTION_A0} mag/kpc with scale height H = ${EXTINCTION_H} kpc`,
    survey: '3D patchy extinction maps (Local Bubble cavity to ~150 pc, molecular clouds, H ~ 0.125-0.134 kpc)',
    error: '±0.7 mag/kpc plane variation; individual dark clouds (Coalsack, Great Rift) are statistical rather than mapped',
    source: 'Whittet 2003; Marshall et al. 2006 (A&A 453, 635); Lallement et al. 2022 (A&A 661, A147)',
  },
  {
    id: 'spiral-arms',
    what: 'Four-arm logarithmic spiral structure',
    generated: `${MILKY_WAY.arms} symmetric arms, mean pitch ${MILKY_WAY.pitchDeg} deg, Sun at R0 = ${MILKY_WAY.r0Kpc} kpc between Sagittarius-Carina and Perseus`,
    survey: 'VLBI maser parallaxes fit individual arm pitch angles 9-17 deg with spurs and a distinct Local Arm',
    error: '±0.5 kpc arm ridge offset; individual spurs and Orion-Cygnus bridge are procedural',
    source: 'Reid et al. 2019 (ApJ 885, 131); Bland-Hawthorn & Gerhard 2016 (ARA&A 54, 529)',
  },
  {
    id: 'galactic-bar',
    what: 'Boxy/peanut bulge and long bar',
    generated: `Bulge ${(MILKY_WAY.bulgeMassMsun / 1e10).toFixed(2)}e10 Msun, long bar ${(MILKY_WAY.barMassMsun / 1e10).toFixed(2)}e10 Msun, half-length ${MILKY_WAY.barHalfLengthKpc} kpc at ${MILKY_WAY.barAngleDeg} deg`,
    survey: 'VIMOS/VVV + Gaia red clump stars: bar angle 27 ± 2 deg, half-length 5.0 ± 0.2 kpc',
    error: '±2 deg bar angle, ±0.2 kpc half-length; inner nuclear stellar disc and Sgr A* cluster not resolved in macro disc',
    source: 'Wegg & Gerhard 2013 (MNRAS 435, 1874); Wegg, Gerhard & Portail 2015; Sormani et al. 2022',
  },
  {
    id: 'disc-warp',
    what: 'Outer stellar and HI disc warp',
    generated: `z = ${MILKY_WAY.warp.curvaturePerKpc} (R - ${MILKY_WAY.warp.startKpc})^2 sin(phi + ${-MILKY_WAY.warp.nodeDeg} deg) kpc, capped beyond R = 28 kpc`,
    survey: 'Classical Cepheid warp to ~20 kpc and HI 21 cm flare/warp to ~28 kpc',
    error: '±0.3 kpc vertical amplitude; higher-order m=2 HI flare modes simplified',
    source: 'Skowron et al. 2019 (Science 365, 478); Levine, Blitz & Heiles 2006 (ApJ 643, 881)',
  },
  {
    id: 'background-starlight',
    what: 'Diffuse integrated Milky Way starlight',
    generated: 'Procedural disc + Pioneer 10 blue/red all-sky background table',
    survey: 'Pioneer 10 IPP sky maps (beyond zodiacal dust, 3.3-5.2 AU) and Gaia DR3 integrated flux',
    error: '±15% in Galactic plane due to unresolved dust clumps and discrete H II complexes',
    source: 'Toller 1981; Weinberg et al. 1974 (Pioneer 10 IPP); Licquia & Newman 2015',
  },
  {
    id: 'held-out-galaxies',
    what: 'External galaxies outside the Local Group',
    generated: 'Seeded cosmic web halo/disc scaling laws only; real sky layer does not retune general galaxy laws',
    survey: 'SDSS / GAMA / Local Volume surveys held out for validation',
    error: 'Individual external galaxies (M31, M33, LMC/SMC) stay procedural until full Local Group layer is added',
    source: 'Bland-Hawthorn & Gerhard 2016; Karachentsev et al. 2013',
    heldOut: true,
  },
];
