import type { FirstLightObs } from '../../kinds/early/settings';
import type { WebObs } from '../../kinds/early/web-view';
import type { CameraState } from '../../core/camera';
import type { LookId } from '../../engine/camera/graph/looks';

import {
  RADIATIVE_SPLAT_3D_FLOATS, SHIFT_FLAGS, SplatFlags, SplatEmitterFamily, withClassId, withComponent, withProvenance,
  withLevel, withArchetype, withFamily, withFrame,
} from '../../generated/abi';

import type { DarkObs } from '../../engine/camera/observe/dark-matter-look';
import type { NumbersObs } from '../../engine/camera/observe/numbers';
import type { SenseObs } from '../../engine/camera/senses/sense';
export * from '../../generated/abi';

// Internal volume quadrature records share the 64-byte upload stride with
// point sources. The two spare three-bit tags never enter projected lists.
// Keep the public v2 fixture decoder and its legacy tags unchanged.
export const VolumeKind = { STELLAR: 6, CLUSTER: 7 } as const;

export function packSplatFlags(opts: {
  isDustEmission?: boolean;
  isForegroundStar?: boolean;
  isDustExtinction?: boolean;
  hierarchyLevel?: number;
  frameId?: number;
  emitterFamily?: number;
  archetype?: number;
}): number {
  let f = 0;
  const lvl = opts.hierarchyLevel ?? 0;
  if (opts.isDustEmission) f |= SplatFlags.IS_DUST_EMISSION;
  if (opts.isForegroundStar) f |= SplatFlags.IS_FOREGROUND_STAR;
  if (opts.isDustExtinction) f |= SplatFlags.IS_DUST_EXTINCTION;
  let m = withLevel(f << SHIFT_FLAGS, lvl);
  m = withArchetype(m, opts.archetype ?? 0);
  m = withFamily(m, opts.emitterFamily ?? (opts.isDustEmission ? SplatEmitterFamily.DL07 : SplatEmitterFamily.CONTINUUM));
  return withFrame(m, opts.frameId ?? 0) >>> SHIFT_FLAGS;
}

import type { SurveyPresetId, QualityTierId } from '../../engine/config';
export type { SurveyPresetId, QualityTierId } from '../../engine/config';

export type DiffractionSpikeMode =
  | 'jwst_6plus2'
  | 'hst_4vane'
  | 'roman_6vane'
  | 'euclid_6vane'
  | 'ground_moffat'
  | 'clean';

export type MergerGalaxyType = 'spiral' | 'lenticular' | 'elliptical';
export type SubjectMode = 'galaxy' | 'star' | 'artefact';
export type ArtefactOverlayMode = 'none' | 'trail' | 'ghost' | 'cosmic';
export type StrongLensMode = 'single' | 'quasar_cross' | 'cluster' | 'double_ring';
export type ViewSurveyModeId =
  | 'mode_a'
  | 'sdss'
  | 'decals'
  | 'hst'
  | 'jwst'
  | 'euclid'
  | 'roman'
  | 'galex';

/**
 * Optional Mode A idealised space-telescope optics:
 * - 'off'   = perfect 0-PSF diffraction-free optics
 * - 'hst'   = tight screen-pixel diffraction-limited core + HST 4-vane Fourier PSF spikes
 * - 'jwst'  = tight screen-pixel diffraction-limited core + JWST 6+2 hexagonal Fourier PSF spikes
 * - 'roman' = tight screen-pixel diffraction-limited core + Roman WFI 6-strut 12-ray Fourier PSF spikes
 */
export type ModeATelescopeOpticsId = 'off' | 'hst' | 'jwst' | 'roman';

export type CameraPresetSelectionId = import('../../engine/config').PhysicalCameraPresetId;

/**
 * GPU shader inspection modes:
 * 0 = Photometric Radiative Composite (+ Lensing & Deep Field)
 * 1 = 3D Dust Optical Depth tau_V Heatmap (Inferno)
 * 2 = 3D Foreground Transmittance T_fg RGB Map
 * 3 = Multi-Scale Hierarchy / Octree Cell Level False-Colour
 * 4 = Compositional Archetype & Component ID False-Colour
 * 5 = Tile Primitive Overdraw Heatmap (Turbo)
 * 6 = Pure 3D Volumetric Dust/Gas In-Scattering & Crepuscular God-Ray Field
 */
export type ShaderDebugMode = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type OctreeChannel = 'dust' | 'gas' | 'ionised' | 'stars';

export interface DebugOverlayConfig {
  shaderDebugMode: ShaderDebugMode;
  showAxesAndDustBox: boolean;
  /** The brick tree (engine/volume/host.ts): nodes coloured by level, styled by residency. */
  showOctree: boolean;
  /** Which content the octree view shows. Stars: the starfield cells until the stars move into the tree (S3). */
  octreeChannel: OctreeChannel;
  /** Retired: the flight reticle is no longer drawn. Kept so generated configs still type-check. */
  showFlyReticle: boolean;
  showCriticalCaustics?: boolean;
}

export interface ProceduralGalaxyParams {
  /** Halo behind the rotation curve (makers/galaxy/physics/potential.ts). Unset keeps the Hernquist halo. */
  haloModel?: 'hernquist' | 'contracted';
  /** Physical scene scale, R_d / 0.55 (kpc). */
  kpcPerUnit?: number;
  /**
   * The Sun's neighbourhood (0..1): the Local Bubble cavity around the Sun
   * (makers/galaxy/subsystems/local-ism.ts). The Milky Way scene sets 1.
   */
  localIsm?: number;
  /** Stored flows placed in the scene (engine/volume/flow.ts). They do not change the galaxy's catalogue. */
  flows?: import('../../engine/volume/flow').FlowSpec[];
  /** This many young-star jets, each in one of the galaxy's young clusters, from the seed. */
  jets?: number;
  /** One studied nebula beside the galaxy (engine/study/index.ts), by its name. */
  study?: string;
  seed: number;
  nStellar: number;
  nDustEmit: number;
  /** Explicit scene-local foreground star splats. */
  nFgStars: number;
  bulge: number;
  bulgeSize: number;
  bulgeFlat: number;
  sersicN: number;
  thick: number;
  halo: number;
  /** Optional independent feature amplitudes and physical population controls. */
  outerRing?: number;
  nuclearRing?: number;
  nuclearBar?: number;
  gasFraction?: number;
  /**
   * Turbulent Alfven Mach number of the cold ISM relative to the mean
   * field (DESIGN.md R5). Below about 1 the structure turns sheet-like
   * and stretched along the field. Default `alfvenMach` in gas.json.
   */
  alfvenMach?: number;
  /** Turbulent driving parameter b, 1/3 solenoidal to 1 compressive (R1). Default `drivingB` in gas.json. */
  drivingB?: number;
  lookbackGyr?: number;
  stellarTimeMyr?: number;
  /**
   * Set on a merger progenitor's spec (never on a scene): the galaxy is emitted to be carried by a
   * tidal flow map. Its legacy H II regions then use the structured, gas-backed nebula profile
   * (clumpy fronts with embedded clusters) instead of a single smooth Gaussian, which saturated
   * into flat, hard-edged ellipses in a starburst.
   */
  tidalProgenitor?: boolean;
  /** Outer minus inner inverse scale length, in units of 1/Rd. */
  discBreak?: number;
  /** Transition radius in intrinsic disc scale lengths. */
  discBreakRadius?: number;
  /** Strength of stellar phase mixing. Omitted on original wire presets. */
  stellarMixing?: number;
  arms: number;
  pitchDeg: number; // Absolute angle for legacy links and conditioning v1.
  pitchOffsetDeg?: number; // Residual from the swing prediction at 2 R_d.
  armStrength: number;
  armWidth: number;
  flocc: number;
  bar: number;
  barLen: number;
  /** Axis ratio b/a of the stellar bar (makers/galaxy/physics/stellar-bar.ts). */
  barWidth?: number;
  /** Measured share of the stars outside the bulge that the bar holds. Without it the law of stellar-bar.ts, from `bar`. */
  barFraction?: number;
  barAngleDeg: number;
  ring: number;
  ringR: number;
  nRings: number;
  dust: number;
  knots: number;
  /** Intrinsic rest-frame SDSS r-band luminosity in units of 10^6 L_{sun,r}. */
  intrinsicLum1e6LsunR: number;
  photometricLit: boolean;
  scaffoldOnly: boolean;
  unrestricted: boolean;

  // --- Stage S0 v3 Compositional Subsystems & IllustrisTNG Baryonic Physics ---
  qualityTier?: QualityTierId;
  enableDiffuseStellar?: boolean;
  enableFractalDust?: boolean;
  enableHiiNebulae?: boolean;
  /** Remnants, wind shells and planetary nebulae, each drawn as itself (kinds/remnant/population.ts, kinds/nebula/pn-gpu.ts). On unless false. */
  smallNebulae?: boolean;
  /** Crafted pillars, globules and lanes in star-forming regions, on top of what the dust gives by itself (makers/galaxy/physics/nebular/crafted.ts). */
  craftedGas?: boolean;
  /** Star-forming clouds drawn together from the disc's own gas (makers/galaxy/physics/gas/gather.ts); off: smooth birth clouds added to it. */
  gatheredClouds?: boolean;
  /** Regions shaped by their past light, outside pressure, venting, supernovae and momentum (makers/galaxy/physics/nebular/front.ts, FrontPast); off: by today's light alone. */
  regionHistory?: boolean;
  /** Fronts frayed by eddies of the gas's own speed against the front's (makers/galaxy/physics/nebular/stir.ts); off: the same share everywhere. */
  liveEddies?: boolean;
  enableStarClusters?: boolean;
  enableCameraStars?: boolean;
  /** Sample the local faint-star luminosity function in camera cells. */
  enablePopulationStars?: boolean;
  /** Real catalogue stars around the Sun (makers/galaxy/scene/solar-neighbourhood.ts). The Milky Way only. */
  solarNeighbourhood?: boolean;

  /** Boxy/peanut X-shaped pseudobulge strength in [0, 1] (bar buckling). */
  bpPseudobulge?: number;
  /** Local Bubble around the Sun (0 none, 1 measured size); Milky Way only. */
  localBubble?: number;
  /** The thin dust around a galaxy fades out towards the end of its box. On unless false (cut hard there). */
  softHaloEdge?: boolean;
  /** Time since the bar formed, Gyr (default 8, the Milky Way's): how far it has emptied its gas. */
  barAgeGyr?: number;
  /** Milky Way molecular profile: CMZ, inner deficit and 4-6 kpc ring (Heyer & Dame 2015), not an exponential. */
  molecularRing?: number;
  /** Measured molecular share of the gas mass (H2 / (HI + H2), both with helium); overrides the scaling relation. */
  molecularFraction?: number;
  /** Single clouds as thin branching threads; left out: makers/galaxy/generator/index.ts cloudThreads. */
  cloudThreads?: boolean;
  /** Share of the starlight scattered by its dust that is shown, 0 to 1; left out: makers/galaxy/generator/index.ts scatteredLight. */
  scatteredLight?: number;
  /** Young stars of the accepted look at their places or as noise; left out: makers/galaxy/generator/index.ts groupsPlaced. */
  starGroups?: 'placed' | 'pattern';
  /** Maker of the births and glowing regions of the accepted look; left out: makers/galaxy/generator/index.ts showcaseRegions. */
  regionMaker?: 'today' | 'showcase';
  /** Which laws make it (makers/galaxy/generator/index.ts); 'accepted' when left out. */
  generator?: import('./generator').Generator;
  /** Measured star-formation rate, Msun/yr; sets the depletion time mH2 / SFR. */
  starFormationRate?: number;
  /** Measured gas-phase 12 + log(O/H) profile: [centre, dex/kpc] (direct method); overrides the mass-metallicity relation. */
  gasOH?: readonly [number, number];
  /** Starlight by age, from a known history (makers/galaxy/physics/star-ages.ts gives the layout). Sets the scene's mass, and the shares of its bulge and of stars under a billion years; where they stand comes from star-history.ts. */
  ages?: readonly number[];
  births?: readonly import('../../universe/census/returns').BirthStep[];
  /** Outer disc 3D integral-sign S-warp amplitude in [0, 1.5] h_R. */
  warpStrength?: number;
  /** Azimuthal line of nodes of outer disc warp (deg). */
  warpAngleDeg?: number;
  /** How far the disc departs from the even pattern of its type (makers/galaxy/physics/gas/uneven.ts): 0 none, 1 like measured discs, 2 doubled. */
  uneven?: number;
  /** Thickness and warp of the disc in which young stars' places were drawn, set by the first edit of either (makers/galaxy/physics/gas/place-disc.ts). */
  placeThick?: number; placeWarp?: number; placeWarpAngle?: number;
  /** m=1 azimuthal lopsidedness amplitude in [0, 0.7]. */
  lopsidedM1?: number;
  /** TNG50 kinetic-AGN inside-out star-formation quenching radius in h_R (0 = unquenched). */
  quenchRadius?: number;
  /** Central AGN point luminosity & bipolar ionization/dust cone strength in [0, 1]. */
  agnStrength?: number;
  /** Half-opening angle of AGN ionization cone (deg). */
  agnConeDeg?: number;
  /** High-z violent disc instability (VDI) giant star-forming clumpiness in [0, 1]. */
  clumpVdi?: number;
  /** Phase-wrapped apocentre tidal shells (Pop+18) strength in [0, 1]. */
  tidalShells?: number;
  /** 3D Rosetta minor-merger stellar stream strength in [0, 1]. */
  streamStrength?: number;
  /** Major/minor interacting companion separation in h_R (0 = isolated single galaxy). */
  mergerSep?: number;
  /** Companion orbital phase angle (deg) & inclination tilt. */
  mergerAngleDeg?: number;
  /** Companion-to-primary mass ratio in [0.1, 1.0]. */
  mergerMassRatio?: number;
  /** Expanding collisional ring (Cartwheel) strength in [0, 1]. */
  collisionalRing?: number;
  /** Myr since a galaxy went through the disc and sent out the ring (makers/galaxy/scene/displaced.ts RING_MYR when absent). */
  encounterMyr?: number;
  /** Orthogonal polar-ring gas/stellar disc (Smirnov+23) strength in [0, 1]. */
  polarRing?: number;
  /** Polar ring tilt relative to host midplane (deg, typically ~86°). */
  polarTiltDeg?: number;
  /** ICM ram-pressure stripping ("Jellyfish", Yun+19) wake strength in [0, 1]. */
  ramPressure?: number;
  /** ICM wind vector angle in galaxy frame (deg). */
  ramAngleDeg?: number;
  /** Intracluster light (ICL) cD envelope + globular cluster swarm strength in [0, 1]. */
  gcSwarm?: number;

  // --- Stage S0 v4 Astrophysical & Full Ma1achy/Rosse Scenario Extensions ---
  /** Spiral & bar chirality (+1 = CCW outward unwinding, -1 = CW outward unwinding). */
  winding?: 1 | -1;
  /** Azimuthal & per-arm structural variation amplitude in [0, 1]. */
  vary?: number;
  /** Prolate 3D spheroid flag for E6/E7 cigar ellipticals (two short axes = bulgeFlat, one long axis). */
  prolate?: boolean;
  /** Generalized-ellipse boxy (< 0) / discy (> 0) isophote parameter a4/a in [-0.06, +0.08]. */
  boxyA4?: number;
  /** Radial isophotal twist amplitude (deg) across 3D MGE elliptical shells. */
  isophoteTwistDeg?: number;
  /** Core-Sérsic break suppression in [0, 0.8] for core-scoured cD ellipticals. */
  coreBreak?: number;
  /** Collimated relativistic synchrotron radio/optical jet strength in [0, 1] (M87 / Her A). */
  jetStrength?: number;
  /** Jet polar tilt angle relative to minor axis (deg). */
  jetTiltDeg?: number;
  /** Phase-wrapped radial-infall shell age t_shell in [20, 140] (controls rung spacing & count). */
  shellTime?: number;
  /** Major-axis alignment of phase-wrapped shell cones (deg). */
  shellAxisDeg?: number;
  /** Number of independent Küpper tidal stellar streams (0, 1, or 2). */
  streamCount?: number;
  /** Outer asymmetric swept tidal tail strength in [0, 1]. */
  outerTail?: number;
  /** Pure noise-clump irregular galaxy mode in [0, 1]. */
  irregularMode?: number;

  // --- Dynamical Two-Galaxy KDK Merger Physics (ported from Rosse src/sim/merger.ts) ---
  /** Enable full two-galaxy dynamical KDK merger simulation (overrides static companion when > 0). */
  mergerActive?: boolean;
  /** Galaxies under each other's gravity, 3 or 4 (makers/galaxy/sim/group-sim.ts); fewer is none. The scene's own galaxy is the heaviest. */
  groupMembers?: number;
  /** Myr since the group was set going, 0 to 3000. */
  groupTimeMyr?: number;
  /** Static group, including the primary. Equal shares of the catalogue and luminosity. */
  placements?: { centre: [number, number, number]; angleDeg: number; scale: number; /** The observation's when absent. */ redshiftZ?: number }[];
  /** Dynamical merger stage in [-1.5, 6.0] (-1 = first approach, 0.9 = parallel tails, 2.6 = Long Tails, 4.5 = Coalescing). */
  mStage?: number;
  /** Interactive timeline playback scrub coordinate in [0, 30] (modulates orbital evolution / quasar delay). */
  mTime?: number;
  /** Pericentre separation in h_R [0.5, 3.0]. */
  mPeri?: number;
  /** Spin-orbit angle of primary disc (deg, 0..180: <90 prograde long tails, >90 retrograde). */
  mSpin1?: number;
  /** Spin-orbit angle of companion disc (deg, 0..180). */
  mSpin2?: number;
  /** Mutual inclination tilt between companion orbital/disc plane and primary (deg, 0..90). */
  mTilt?: number;
  /** Orbital eccentricity [0.75, 1.25] (1.0 = parabolic, >1 = hyperbolic polar collision). */
  mEcc?: number;
  /** Chandrasekhar dynamical friction strength [0.0, 1.0]. */
  mFriction?: number;
  /** Primary & secondary morphological progenitor types. */
  mType1?: MergerGalaxyType;
  mType2?: MergerGalaxyType;
  mArms1?: number;
  mArms2?: number;
  mBar1?: number;
  mBar2?: number;
  /** Deterministic line-of-nodes azimuths in the orbital plane (deg) for reproducible Toomre encounter geometry. */
  mNode1Deg?: number;
  mNode2Deg?: number;

  // --- Nearby Dwarf Companions & Subject/Artefact Scenarios ---
  /** Nearby 3D dwarf satellite companion density in [0, 1] (spawns 1..3 dwarf satellites at 4..9 h_R). */
  companions?: number;
  /** Primary scene subject ('galaxy' default, 'star' lone star, 'artefact' calibration exposure). */
  subjectMode?: SubjectMode;
  /** Lone star subject brightness in [0, 1]. */
  starSubjectBright?: number;
}

/** A map of the world one is at, laid on it (body/maps). `over`: maps whose lines lie on it too; `at`: which step of one that has several. */
export interface WorldMapObs { id: string; over?: string[]; at?: number }
export interface ObsState extends DarkObs, NumbersObs, FirstLightObs, WebObs, SenseObs {
  worldMap?: WorldMapObs;
  surveyPreset: SurveyPresetId;
  bandIds: [string, string, string];
  /** Bands with a colour each, in place of the three above, which then name the strongest of each channel (engine/camera/observe/band-colours.ts). */
  bandPalette?: import('../../engine/camera/observe/band-colours').BandColour[];
  bandWavelengthsUm: [number, number, number];
  /** Custom wavelengths only: top-hat width of each channel in ln(wavelength); null or absent is the default 14 % Gaussian. */
  bandWidths?: [number | null, number | null, number | null];
  /** Custom wavelengths on the ideal camera: a black body of this heat, K, shows as white. Absent: each channel is exposed for a galaxy's disc. */
  bandWhiteK?: number;
  /** The colour that white is printed in, for one band shown alone: light of the three display channels. */
  bandTint?: [number, number, number];
  bandLabels: [string, string, string];
  /** Luminosity distance D_L in Mpc (converts intrinsic L_r -> observed nMgy). */
  distanceMpc: number;
  redshiftZ: number;
  exposureScale: number;
  enableDust: boolean;
  /** 0 = canonical linear fg splat output; 1 = HDR display tonemap; 2 = linear full-scene Mode A readback. */
  presentMode: 0 | 1 | 2;
  /** Non-destructive post-process render mode ('mode_a' native clean default, or 'sdss'|'decals'|'hst'|'jwst'|'euclid'|'roman'|'galex' Mode B forward-model preview). */
  viewSurveyMode?: ViewSurveyModeId;
  /** Optional Mode A idealised space-telescope screen-pixel PSF + spider spikes ('off' = perfect 0-PSF optics). */
  telescopeOptics?: ModeATelescopeOpticsId;
  provenanceFilter: -1 | 0 | 1 | 2;
  /** Legacy compatibility field. */
  dustStepsPerSlab?: number;
  /** Shadows of the dust in the light of this many of the brightest star-forming regions (engine/gpu/dust-shafts.ts); unset or 0: none. */
  dustShafts?: number;
  /** Presentation Lupton brightness gain multiplier (default 1.0). */
  displayGainMult?: number;
  /** Meter a view with a star system in it for the galaxy, and let its suns and sunlit ground burn out. */
  exposeForGalaxy?: boolean;
  /** Three changes to every picture, each on unless set to false, so that before and after can be compared one at a time: exposure and
   *  display levels follow the light over time; the meter goes by area, so small bright things count less; wide wings round light far above white. */
  /** The visitor chose the camera or look in use: no scene changes it. */ lookChosen?: boolean;
  exposureGlide?: boolean; meterByArea?: boolean; farWings?: boolean;
  /** Three changes to pictures of worlds that a sun lights, each off unless set, to be judged one at a time (docs/ports/port-engine-light.md): the shadows of land and
   *  clouds in the haze; exposure for the lit subject, with the sun's glare left out and the sky counted for less; the film curve in place of the look's. */
  hazeShadows?: boolean; litExposure?: boolean; litFilm?: boolean;
  /** Optional rest-frame narrowband H-alpha line weight blended into R. */
  halphaNarrowbandWeight?: number;
  /** GPU false-colour shader inspection mode (0 = normal photometric). */
  shaderDebugMode?: ShaderDebugMode;

  // --- Stage S0 v3 Cosmological Deep Field & Keeton (2001) Lensing ---
  enableDeepField?: boolean;
  deepFieldDensity?: number;
  /** The seeded catalogue instead of the painted deep field: its galaxies can be flown to (session/universe.ts). */
  universeSky?: boolean;
  /** Seed of that universe (names/universe.ts); absent for the usual one. */
  universeSeed?: number;
  /** How common imagined life and peoples are in it, 0 to 1; absent for none (universe/common.ts). */
  imagined?: number; peoples?: number;
  /** Causes that are not ours in it (universe/common.ts, LAWS). */ planets?: number; wet?: number; metals?: number; began?: number;
  /** Address of the catalogue's galaxy that the scene is, as text; absent for a scene that is no record. */
  universeAt?: string;
  /** Near a star, planet or hole the galaxy round the camera is read from a store by direction (engine/volume/far-sky.ts). */
  farSky?: boolean;
  /** Milky Way foreground stars, independent of the extragalactic field (default on). */
  enableForegroundStars?: boolean;
  spikeMode?: DiffractionSpikeMode;

  enableLensing?: boolean;
  /** Einstein radius theta_E in galaxy angular units (h_R equivalent on sky, 0..3.5). */
  einsteinRadius?: number;
  /** Lens projected minor-to-major axis ratio q_L in [0.2, 0.999]. */
  lensAxisRatioQ?: number;
  /** Non-singular isothermal core radius s_c in [0.0, 0.8]. */
  lensCoreRadius?: number;
  /** Lens major-axis position angle (deg). */
  lensPaDeg?: number;
  /** External tidal shear magnitude gamma_ext in [0.0, 0.35]. */
  shearGamma?: number;
  /** External tidal shear angle phi_gamma (deg). */
  shearPhiDeg?: number;
  /** Dedicated bright structured background source galaxy behind the lens! */
  enableLensedSource?: boolean;
  sourceOffsetX?: number;
  sourceOffsetY?: number;
  sourceScale?: number;
  sourceRedshiftZ?: number;
  /** Multi-configuration strong lensing topology (single galaxy, Einstein cross quasar, cluster, double ring). */
  lensMode?: StrongLensMode;
  /** In the drawn looks the owner's sketch of a galaxy stands behind the lens (engine/drawn/first/lens-ask.ts). */
  lensedDrawing?: boolean;
  /** Whether background source is locked to lens sky vector (true) or world sphere (false, slides across caustics on orbit!). */
  lensLock?: boolean;
  /** Foreground Milky Way Integrated Flux Nebula (IFN) galactic dust cirrus intensity in [0, 1.5] (default 0.15). */
  cirrusStrength?: number;
  /** Physical telescope/detector exposure artefact overlay ('none' | 'trail' | 'ghost' | 'cosmic'). */
  artefactMode?: ArtefactOverlayMode;
  /** Vertical CCD saturation bleed column intensity on extreme bright stars in [0, 1]. */
  ccdBleed?: number;
  /** Lupton (2004) asinh softening parameter Q override (defaults to active survey preset Q). */
  compactBackground?: boolean;
  pressProcessing?: boolean;
  pressShoulder?: number;
  pressDetail?: number;
  pressSaturation?: number;
  luptonQ?: number;

  // --- Stage S0 v5 3D Volumetric Dust/Gas In-Scattering & Crepuscular God-Rays ---
  /** Tier-A 3D dust/PDR forward Mie + reflection-nebula in-scattering strength in [0, 2.5] (default 1.0). */
  volumetricScattering?: number;
  /** Extraplanar dust and ionization cone scattering gain in [0, 2.5] (default 0.85). */
  godRayStrength?: number;
  /** Wrenninge 3-octave multiple-scattering internal cloud glow multiplier in [0.2, 1.6] (default 1.0). */
  multiScatterBoost?: number;

  // --- Physically Based Camera, Fourier-Optics Pupil PSF, HDR & Auto-Exposure ---
  /** Unified instrument camera preset ('ideal_space' Mode A default, or HST/JWST/Roman/Euclid/DECam/SDSS/Amateur/Human Eye). */
  filmDevice?: import('../../engine/film/device').FilmId | 'telescope';
  directRadiance?: boolean;
  surveyReplay?: boolean;
  surveyStretch?: boolean;
  exposureProgram?: 'Auto'|'P'|'Av'|'Tv'|'M';
  /** Fires with a photo, never in the live picture; absent: off. Slow: the shutter stays open as long as without it. */
  flash?: 'auto' | 'on' | 'slow';
  /** A flashlight in the hand; absent: off. `degrees`: the whole width of its bright middle. */
  torch?: { lumens: number; degrees: number; kelvin: number } | { watts: number; um: number; degrees: number };
  iso?: number;
  filmProgram?: 'Av'|'Tv'|'P'|'Auto';
  filmIndex?: number;
  filmSeconds?: number;
  filmAperture?: number;
  filmAutomatic?: boolean;
  filmTracking?: boolean;
  /** Held in the hand: automatic exposure keeps to the body's own shutter times. Otherwise it stands on a tripod (engine/film/parameters.ts). */
  filmHandHeld?: boolean;
  filmCrop?: number;
  filmSkyMag?: number;
  filmTemperatureC?: number;
  filmDevelopmentMin?: number;
  /** Light-leak strength multiplier on the body's data; 0 = sealed. */
  filmLeak?: number;
  /** Light-leak style override (engine/film/instant.ts leakFamilies). */
  filmLeakStyle?: string;
  /** Pack or roll age past expiry, years. */
  filmAgeYears?: number;
  /** Mean storage temperature of the film (°C); heat accelerates aging. */
  filmStorageC?: number;
  /** Per-defect multipliers (roller, gaps, pressure, blob, streak, bubbles, crystals, mottle). */
  filmDefects?: Partial<Record<import('../../engine/film/parameters').Defect, number>>;
  /** Peel-apart pull speed relative to a steady pull. */
  filmPullSpeed?: number;
  /** Ejection shielding (0 ejected into the light, 1 frog tongue or dark slide). */
  filmShield?: number;
  /** Develop the print in a pocket (body heat) whatever the ambient temperature. */
  filmPocket?: boolean;
  /** Pod-spread artefact strength (0 = perfect spread, 1 = stock default). */
  filmSpread?: number;
  /** Show the exposed image, the whole print, or the print on a table. */
  filmPresentation?: 'image' | 'print' | 'table';
  /** Print frame edition (white, black, gold, ...). */
  filmFrameEdition?: string;
  /** Background radiation dose for roll film (mR/yr, default 80). */
  filmDoseMRPerYear?: number;
  /** Handling defects, 0-1 each, seeded per exposure like grain: dust specks,
   *  hairs, transport scratches, edge light piping, 120 backing-paper fog,
   *  pressure-plate marks. filmFrameNumber: position on the roll (frames
   *  1-3 carry daylight-loading fog). */
  filmDust?: number;
  filmHair?: number;
  filmScratches?: number;
  filmLightPiping?: number;
  filmBackingFog?: number;
  filmPressureMarks?: number;
  filmFrameNumber?: number;
  /** Index of this exposure in a time-lapse or cine sequence. Each frame of
   *  real film is a fresh piece of emulsion, so its grain is independent.
   *  Unset or 0 keeps the still frame's grain fixed. */
  filmExposureIndex?: number;
  /** Live view as cine: draw new grain whenever the exposure changes (pose,
   *  time, aperture), using the detector exposure seed. Respects
   *  freezeDetectorNoise. Off keeps grain fixed to the gate. */
  filmGrainPerExposure?: boolean;
  /** Mechanical camera rotation relative to the telescope at this visit. */
  rotatorDeg?: number;
  pulseFuv?: number;
  pulseNuv?: number;
  cameraPreset?: CameraPresetSelectionId;
  /** Primary mirror / pupil diameter D in metres (overrides preset default when set). */
  apertureDiameterM?: number;
  /** Effective focal length f in metres (overrides preset default when set). */
  unlockOptics?: boolean;
  zoomLens?: boolean;
  /** User-set focal length at the telescope or lens, before a detector relay. */
  focalLengthM?: number;
  /** Single-frame exposure time t_exp in seconds (overrides preset default when set). */
  exposureTimeSec?: number;
  /** Number of stacked exposures N_exp (overrides preset default when set). */
  gainEPerAdu?: number;
  stackCount?: number;
  /** Full-well capacity in electrons per pixel per exposure (overrides preset default when set). */
  fullWellElectrons?: number;
  /** RMS readout noise in electrons per exposure (overrides preset default when set). */
  readNoiseElectrons?: number;
  /** Sky background surface brightness in AB mag / arcsec^2 (overrides preset default when set). */
  skyMagArcsec2?: number;
  observerLocation?: 'auto' | 'earth' | 'in_situ';
  eclipticLatitudeDeg?: number;
  freezeDetectorNoise?: boolean;
  detectorFrame?: number;
  /** Optional full-well saturation & CCD vertical bleed toggle in Mode A (off by default). */
  enableSaturationBleed?: boolean;
  /** Unset follows the instrument. Keep the saved filmic_aces ID for ACES 2. */
  displayGamut?: 'srgb' | 'display-p3';
  /** Developed look (src/engine/camera/graph/looks.ts) that replaces the camera's own tone curve. */
  look?: LookId;
  /** White of the ideal camera and its looks: by the light in the frame (unset or 'auto'), a sun's, a galaxy's stars', or `whiteKelvin`. */
  whiteBalance?: 'auto' | 'sunlight' | 'starlight' | 'kelvin';
  whiteKelvin?: number;
  /** Put the picture down by hand, on paper or a board (engine/drawn/stage.ts). Off when unset. */
  drawn?: import('../../engine/drawn/stage').DrawnSettings;
  /** Order of what is laid over the finished picture; unset: dark matter, numbers, then the drawing (engine/camera/graph/chain.ts). */
  overlays?: ('DarkMatter' | 'Numbers' | 'WorldMap' | 'Senses' | 'Drawing')[];
  /** With a look: colour the scene's galaxies as if at rest with the viewer, as they are for anyone near them.
   *  Background galaxies, brightness and scale keep the true redshift. */
  showAtRest?: boolean;
  tonemapMode?: 'cinematic_asinh' | 'lupton_asinh' | 'filmic_aces';
  /** Enable GPU log2-luminance histogram auto-exposure. */
  autoExposure?: boolean;
  /** Metering pattern for every automatic exposure, film bodies included. */
  meteringMode?: 'matrix' | 'centre' | 'spot' | 'highlight';
  /** Legacy saved observation field. The telescope meters each image directly. */
  adaptationTimeSec?: number;
  /** Request float16 extended-range HDR WebGPU swapchain where supported by browser/display. */
  preferHdrDisplay?: boolean;
  /** Optional host measurement of peak / reference white. Unity forces SDR. */
  displayHeadroom?: number;
  /** Optional camera-velocity flight motion blur strength in [0, 1] (off = 0 by default). */
  motionBlurStrength?: number;
}

export interface PersistentGalaxyState {
  version:
    | 'galaxy-jepa-s0-v2'
    | 'galaxy-jepa-s0-v3'
    | 'galaxy-jepa-s0-v4'
    | 'galaxy-jepa-s0-v5';
  params: ProceduralGalaxyParams;
  camera: CameraState;
  obs: ObsState;
}

const _CONV_BUF = new ArrayBuffer(4);
const _CONV_F32 = new Float32Array(_CONV_BUF);
const _CONV_U32 = new Uint32Array(_CONV_BUF);

/** Float32 to IEEE-754 binary16 with round-to-nearest, ties-to-even. */
export function f32ToF16Bits(val: number): number {
  _CONV_F32[0] = val;
  const x = _CONV_U32[0] ?? 0;
  const sign = (x >>> 16) & 0x8000;
  const exp32 = (x >>> 23) & 0xff;
  const exp = exp32 - 127 + 15;
  const mant = x & 0x7fffff;
  if (exp32 === 255) return sign | (mant ? 0x7e00 : 0x7c00);
  if (exp >= 31) return sign | 0x7c00;
  if (exp < -10) return sign;
  if (exp <= 0) {
    const sig = mant | 0x800000;
    const shift = 14 - exp;
    const bias = (1 << (shift - 1)) - 1;
    return sign | ((sig + bias + ((sig >>> shift) & 1)) >>> shift);
  }
  const roundedMant = (mant + 0x0fff + ((mant >>> 13) & 1)) >>> 13;
  // When rounding yields 0x400, the carry increments the exponent.
  return sign | ((exp << 10) + roundedMant);
}

/** Raw uint32 matching the lane order of WGSL pack2x16float. */
export function packHalf2x16AsU32(a: number, b: number): number {
  return (f32ToF16Bits(a) | (f32ToF16Bits(b) << 16)) >>> 0;
}

/** Float32 carrier for canonical binary16 pairs. Use the integer form for packed storage. */
export function packHalf2x16AsF32(a: number, b: number): number {
  return u32BitsAsF32(packHalf2x16AsU32(a, b));
}

export function u32BitsAsF32(v: number): number {
  _CONV_U32[0] = v >>> 0;
  return _CONV_F32[0] ?? 0;
}

export function packPopulationBits(
  clsId: number,
  component: number,
  provenance = 0,
  flags = 0,
): number {
  if (!Number.isInteger(flags) || flags < 0 || flags > (0xffffffff >>> SHIFT_FLAGS)) {
    throw new RangeError('Invalid extended splat flags');
  }
  return withProvenance(withComponent(withClassId(flags << SHIFT_FLAGS, clsId), component), provenance);
}

/** Same-type typed-array copies preserve all raw bits, including signalling NaNs. */
export function copySplatRecords(dst: Float32Array, start: number, src: Float32Array, count: number): void {
  const n = count * RADIATIVE_SPLAT_3D_FLOATS;
  if (!Number.isInteger(count) || count < 0 || n > src.length) throw new RangeError('Invalid splat count');
  new Uint32Array(dst.buffer, dst.byteOffset, dst.length).set(
    new Uint32Array(src.buffer, src.byteOffset, n), start * RADIATIVE_SPLAT_3D_FLOATS,
  );
}
