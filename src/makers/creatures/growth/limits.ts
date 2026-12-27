import { failed, succeeded, type Result } from '../../../core/result';
import { log, pow } from '../../../universe/det';
import type { BodyBuildFault, BodyKind, CoatWord, LawNote, SpeciesRecord, Vec3, WorldLimitsInput } from './types';

export const EARTH_LIMITS_WORLD: WorldLimitsInput = {
  // source: standard Earth sea-level gravity 9.80665 m/s^2, air density 1.225 kg/m^3, pressure 101325 Pa, O2 0.2095, Sun 5772 K at ~1000 W/m^2 surface peak
  gravityMS2: 9.81,
  airDensityKgM3: 1.225,
  pressurePa: 101325,
  oxygenShare: 0.2095,
  waterShare: 0.6,
  co2Pa: 42,
  temperatureK: 288,
  starTempK: 5772,
  lightFluxWM2: 680,
  foodYieldKgKm2Yr: 450000,
  windSpeedMS: 4.5,
  depthM: 0,
  medium: 'air',
  imaginedLife: true,
};

export interface RawBodyPlanMetrics {
  readonly speciesId: string;
  readonly kind: BodyKind;
  readonly flies: boolean;
  readonly onlyFlies: boolean;
  readonly gas: boolean;
  readonly needsOxygen: boolean;
  readonly still: boolean;
  readonly swims: boolean;
  readonly trophic: SpeciesRecord['trophic'];
  readonly massKg: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly legCount: number;
  readonly limbRadiusM: number;
  readonly limbLengthM: number;
  readonly wingSpanM: number;
  readonly wingAreaM2: number;
  readonly floatRadiusM: number;
  readonly eyeRadiusM: number;
  readonly headRadiusM: number;
  readonly gillShare: number;
  readonly coatWord: CoatWord;
  readonly strictLimits: boolean;
}

export interface CheckedPlanMetrics {
  readonly massKg: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly limbRadiusM: number;
  readonly wingSpanM: number;
  readonly wingAreaM2: number;
  readonly floatRadiusM: number;
  readonly eyeRadiusM: number;
  readonly blind: boolean;
  readonly peakWavelengthNm: number;
  readonly gillShare: number;
  readonly leafPigmentRgb: Vec3;
  readonly boneSafetyFactor: number;
  readonly notes: readonly LawNote[];
}

export function resolveWorldLimits(partial?: Partial<WorldLimitsInput>): WorldLimitsInput {
  if (!partial) return EARTH_LIMITS_WORLD;
  return {
    gravityMS2: partial.gravityMS2 ?? EARTH_LIMITS_WORLD.gravityMS2,
    airDensityKgM3: partial.airDensityKgM3 ?? EARTH_LIMITS_WORLD.airDensityKgM3,
    pressurePa: partial.pressurePa ?? EARTH_LIMITS_WORLD.pressurePa,
    oxygenShare: partial.oxygenShare ?? EARTH_LIMITS_WORLD.oxygenShare,
    waterShare: partial.waterShare ?? EARTH_LIMITS_WORLD.waterShare,
    co2Pa: partial.co2Pa ?? EARTH_LIMITS_WORLD.co2Pa,
    temperatureK: partial.temperatureK ?? EARTH_LIMITS_WORLD.temperatureK,
    starTempK: partial.starTempK ?? EARTH_LIMITS_WORLD.starTempK,
    lightFluxWM2: partial.lightFluxWM2 ?? EARTH_LIMITS_WORLD.lightFluxWM2,
    foodYieldKgKm2Yr: partial.foodYieldKgKm2Yr ?? EARTH_LIMITS_WORLD.foodYieldKgKm2Yr,
    windSpeedMS: partial.windSpeedMS ?? EARTH_LIMITS_WORLD.windSpeedMS,
    ...partial.risingMS !== undefined && { risingMS: partial.risingMS },
    depthM: partial.depthM ?? EARTH_LIMITS_WORLD.depthM,
    medium: partial.medium ?? EARTH_LIMITS_WORLD.medium,
    imaginedLife: partial.imaginedLife ?? EARTH_LIMITS_WORLD.imaginedLife,
  };
}

export function starPeakWavelengthNm(starTempK: number): number {
  // source: Wien displacement law lambda_max = 2.897771955e6 nm*K / T
  const clampedTempK = Math.max(1200, Math.min(30000, starTempK));
  return 2.897771955e6 / clampedTempK;
}

export function leafPigmentForStar(starTempK: number, trophic: SpeciesRecord['trophic']): Vec3 {
  if (trophic === 'windtroph') {
    // source: non-photosynthetic wind-fed melanin/iron-oxide structural pigments, zero chlorophyll green peak
    return [0.24, 0.16, 0.13];
  }
  // source: Kiang et al. 2007, Astrobiology 7(1):222-251 — M-dwarf plants absorb broadly (dark red/black), F-star plants reflect blue/UV screen (amber/pale)
  if (starTempK < 3900) return [0.11, 0.06, 0.09];
  if (starTempK < 4700) return [0.28, 0.11, 0.12];
  if (starTempK > 6800) return [0.46, 0.39, 0.18];
  return [0.17, 0.34, 0.12];
}

// source: src/makers/fauna/aloft/place.ts, HIDE: skins of a leaf's thickness and of a hide's, and what else a float carries as a share of its skin
const LEAF_KG_M2 = 0.07, HIDE_KG_M2 = 0.85, HIDE_FROM_KG = 80, FLOAT_LOAD = 1.8;
export const floatSkinKgM2 = (massKg: number): number => (massKg > HIDE_FROM_KG ? HIDE_KG_M2 : LEAF_KG_M2) * FLOAT_LOAD;
export const floatMassKg = (skinM2: number): number => skinM2 * floatSkinKgM2(skinM2 * LEAF_KG_M2 * FLOAT_LOAD);

export function maxFlierMassForAirKg(gravityMS2: number, airDensityKgM3: number): number {
  if (airDensityKgM3 <= 0.02 || gravityMS2 <= 0) return 0;
  // source: Pennycuick 2008, Modelling the Flying Bird: power to fly over power to hand falls with mass, pull^3 and thin air; Witton and Habib 2010, PLoS ONE 5:e13982: 200 to 250 kg flew on Earth
  const gShare = gravityMS2 / 9.81;
  const rhoShare = airDensityKgM3 / 1.225;
  return 250 * rhoShare * pow(Math.max(0.08, gShare), -2.4);
}

// source: src/makers/fauna/aloft/air.ts, fly: a glider sinks at its speed over 12; it stays up without muscle where the air rises faster
const GLIDE = 12;
const soaringKg = ({ gravityMS2, airDensityKgM3, risingMS = 0 }: WorldLimitsInput, wingM2: number): number => airDensityKgM3 * wingM2 * (risingMS * GLIDE) ** 2 / (2 * gravityMS2);
export const mostFlierKg = (world: WorldLimitsInput, wingM2: number): number => Math.max(maxFlierMassForAirKg(world.gravityMS2, world.airDensityKgM3), soaringKg(world, wingM2));

export function maxFoodMassForWorldKg(
  foodYieldKgKm2Yr: number,
  trophic: SpeciesRecord['trophic'],
  buoyant = false,
): number {
  if (foodYieldKgKm2Yr <= 0) return 0;
  // source: Burness et al. 2001 PNAS 98(25):14518-14523 trophic territory ceiling & Lindeman 1942 ~10% trophic transfer efficiency; pelagic/cloud filter volumes harvest ~45x planar territory
  const trophicEfficiency = trophic === 'carnivore' ? 0.11 : trophic === 'omnivore' ? 0.35 : 1.0;
  const volumeHarvestGain = buoyant ? 45 : 1;
  const foodShare = (foodYieldKgKm2Yr * trophicEfficiency * volumeHarvestGain) / 450000;
  return 42000 * pow(Math.max(0.0001, foodShare), 1.1);
}

export function checkWorldLimits(raw: RawBodyPlanMetrics, world: WorldLimitsInput): Result<CheckedPlanMetrics, BodyBuildFault> {
  const notes: LawNote[] = [];
  if (!(world.gravityMS2 > 0) || !Number.isFinite(world.gravityMS2)) {
    return failed({ kind: 'invalid-species', speciesId: raw.speciesId, reason: 'world gravity must be finite and positive' });
  }
  if (!(raw.massKg > 0) || !(raw.heightM > 0)) {
    return failed({ kind: 'invalid-species', speciesId: raw.speciesId, reason: 'species mass and height must be positive' });
  }

  let massKg = raw.massKg;
  let heightM = raw.heightM;
  let lengthM = raw.lengthM;
  let limbRadiusM = raw.limbRadiusM;
  let wingSpanM = raw.wingSpanM;
  let wingAreaM2 = raw.wingAreaM2;
  let floatRadiusM = raw.floatRadiusM;
  let eyeRadiusM = raw.eyeRadiusM;
  let gillShare = raw.gillShare;

  if (raw.kind === 'lith') {
    const o2Pa = world.oxygenShare * world.pressurePa;
    // source: rock-world/world.ts unfit(): silicone polymers oxidize above 1e4 Pa O2 and hydrolyse in wet air > 1 kg/m^2
    if (o2Pa > 1e4) {
      return failed({ kind: 'chemistry-unfit', speciesId: raw.speciesId, reason: 'oxygen partial pressure above 10 kPa burns silicone chains to silica' });
    }
    if ((world.waterShare ?? 0) > 1) {
      return failed({ kind: 'chemistry-unfit', speciesId: raw.speciesId, reason: 'liquid water column breaks hot silicone chains' });
    }
    if (world.temperatureK < 423 || world.temperatureK > 573) {
      return failed({ kind: 'chemistry-unfit', speciesId: raw.speciesId, reason: 'temperature outside 423..573 K silicone reaction window' });
    }
  }

  if (raw.kind === 'plant' && raw.trophic === 'autotroph' && world.lightFluxWM2 < 0.05) {
    return failed({
      kind: 'starlight-absent-for-plant',
      speciesId: raw.speciesId,
      lightFluxWM2: world.lightFluxWM2,
      reason: 'photosynthetic plant cannot grow below 0.05 W/m^2 starlight compensation point',
    });
  }

  const requiresFood = raw.trophic !== 'autotroph' && raw.trophic !== 'windtroph' && raw.trophic !== 'chemotroph';
  if (requiresFood) {
    if (world.foodYieldKgKm2Yr <= 0.01) {
      return failed({
        kind: 'food-too-scarce',
        speciesId: raw.speciesId,
        massKg,
        maxSupportedMassKg: 0,
        reason: 'world primary production cannot feed heterotrophic body',
      });
    }
    const isBuoyant = world.medium === 'water' || raw.swims || raw.gas;
    const maxFoodMassKg = maxFoodMassForWorldKg(
      world.foodYieldKgKm2Yr,
      raw.trophic,
      isBuoyant,
    );
    if (massKg > maxFoodMassKg) {
      if (raw.strictLimits || massKg > maxFoodMassKg * 12) {
        return failed({
          kind: 'food-too-scarce',
          speciesId: raw.speciesId,
          massKg,
          maxSupportedMassKg: maxFoodMassKg,
          reason: 'body metabolic demand exceeds world food supply ceiling',
        });
      }
      const scale = pow(maxFoodMassKg / massKg, 1 / 3);
      notes.push({
        law: 'size-food',
        action: 'mended',
        before: massKg,
        after: maxFoodMassKg,
        unit: 'kg',
        cause: 'Kleiber M^0.75 demand capped by world food yield (Burness 2001)',
      });
      massKg = maxFoodMassKg;
      heightM *= scale;
      lengthM *= scale;
      limbRadiusM *= scale;
      wingSpanM *= scale;
      wingAreaM2 *= scale * scale;
      eyeRadiusM *= scale;
    } else {
      notes.push({
        law: 'size-food',
        action: 'kept',
        before: massKg,
        after: massKg,
        unit: 'kg',
        cause: 'within trophic territory yield',
      });
    }
  }

  const aerobicAnimal = raw.kind === 'animal' && raw.trophic !== 'chemotroph' && raw.trophic !== 'windtroph' && !raw.gas && raw.needsOxygen;
  if (aerobicAnimal) {
    const oxygenPa = world.oxygenShare * world.pressurePa;
    // source: Deutsch et al. 2015 Science 348:1132-1135 metabolic index & vertebrate hypoxia threshold (~1200 Pa O2 minimum for multicellular aerobes, ~4500 Pa without enlarged gill/lung surface)
    const minSurvivalO2Pa = world.medium === 'water' ? 400 : 1200;
    const comfortableO2Pa = world.medium === 'water' ? 2500 : 6500;
    if (oxygenPa < minSurvivalO2Pa) {
      return failed({
        kind: 'oxygen-too-low',
        speciesId: raw.speciesId,
        oxygenPa,
        requiredPa: minSurvivalO2Pa,
        reason: 'oxygen partial pressure below aerobic metabolic diffusion floor',
      });
    }
    if (oxygenPa < comfortableO2Pa) {
      const neededGill = Math.min(0.65, Math.max(gillShare, 0.12 + 0.42 * (1 - oxygenPa / comfortableO2Pa)));
      notes.push({
        law: 'breath-oxygen',
        action: 'mended',
        before: gillShare,
        after: neededGill,
        unit: 'share',
        cause: 'Fick diffusion gill/lung surface expanded for low oxygen partial pressure',
      });
      gillShare = neededGill;
    } else {
      notes.push({
        law: 'breath-oxygen',
        action: 'kept',
        before: oxygenPa,
        after: oxygenPa,
        unit: 'Pa',
        cause: 'oxygen partial pressure supports active metabolism',
      });
    }
  }

  const flierMaxKg = mostFlierKg(world, wingAreaM2);
  if (raw.flies && !raw.onlyFlies && massKg > flierMaxKg) {
    notes.push({ law: 'wing-air', action: 'mended', before: massKg, after: flierMaxKg, unit: 'kg', cause: 'too heavy to fly in this air: it lives by its other limbs' });
  } else if (raw.flies) {
    if (flierMaxKg < 0.002 || world.airDensityKgM3 <= 0.05) {
      return failed({
        kind: 'air-too-thin-to-fly',
        speciesId: raw.speciesId,
        airDensityKgM3: world.airDensityKgM3,
        massKg,
        maxFlierMassKg: flierMaxKg,
        reason: 'air density too low to generate aerodynamic lift',
      });
    }
    if (massKg > flierMaxKg) {
      if (raw.strictLimits || massKg > flierMaxKg * 4) {
        return failed({
          kind: 'air-too-thin-to-fly',
          speciesId: raw.speciesId,
          airDensityKgM3: world.airDensityKgM3,
          massKg,
          maxFlierMassKg: flierMaxKg,
          reason: 'flight muscle power cannot lift body mass in this air and gravity',
        });
      }
      const scale = pow(flierMaxKg / massKg, 1 / 3);
      notes.push({
        law: 'wing-air',
        action: 'mended',
        before: massKg,
        after: flierMaxKg,
        unit: 'kg',
        cause: 'Pennycuick induced-power flight mass ceiling',
      });
      massKg = flierMaxKg;
      heightM *= scale;
      lengthM *= scale;
      limbRadiusM *= scale;
      eyeRadiusM *= scale;
    }
    // source: Pennycuick 2008 wing loading W/S <= 0.5 * rho * V_cruise^2 * C_L_max with V_cruise <= 26 m/s, C_L_max = 1.45
    const maxWingLoadingPa = 0.5 * world.airDensityKgM3 * 24 * 24 * 1.35;
    const minWingAreaM2 = (massKg * world.gravityMS2) / Math.max(1, maxWingLoadingPa);
    if (wingAreaM2 < minWingAreaM2) {
      const beforeArea = wingAreaM2;
      wingAreaM2 = minWingAreaM2;
      wingSpanM = Math.max(wingSpanM, Math.sqrt(wingAreaM2 * 6.4));
      notes.push({
        law: 'wing-air',
        action: 'mended',
        before: beforeArea,
        after: wingAreaM2,
        unit: 'm2',
        cause: 'wing area enlarged to keep wing loading within stall speed in local air density',
      });
    } else {
      notes.push({
        law: 'wing-air',
        action: 'kept',
        before: wingAreaM2,
        after: wingAreaM2,
        unit: 'm2',
        cause: 'wing loading holds in local air density',
      });
    }
  }

  if (raw.gas && world.medium !== 'water') {
    // source: Archimedes buoyancy of H2 / warm gas envelope: liftKgM3 = max(0, rho_air * 0.86) for non-H2 atmospheres or 0.08 * rho_air for H2 sieved/warmed envelopes (aloft/air.ts)
    const liftKgM3 = world.airDensityKgM3 * 0.35;
    // source: aloft/air.ts floatRadius: (4/3)*pi*r^3 * lift = 4*pi*r^2 * skin*(1+load) => r_min = 3 * skin * 1.8 / lift
    const minFloatRadiusM = liftKgM3 > 1e-4 ? (3 * floatSkinKgM2(massKg)) / liftKgM3 : Infinity;
    if (!Number.isFinite(minFloatRadiusM) || minFloatRadiusM > 2500) {
      return failed({
        kind: 'float-cannot-lift',
        speciesId: raw.speciesId,
        liftKgM3,
        minRadiusM: minFloatRadiusM,
        reason: 'atmosphere too thin for gas envelope to lift its own membrane mass',
      });
    }
    const massRadiusM = pow((3 * massKg) / (4 * Math.PI * Math.max(0.01, liftKgM3)), 1 / 3);
    const neededRadiusM = Math.max(minFloatRadiusM, massRadiusM);
    if (floatRadiusM < neededRadiusM) {
      notes.push({
        law: 'float-air',
        action: 'mended',
        before: floatRadiusM,
        after: neededRadiusM,
        unit: 'm',
        cause: 'Archimedes gas-cell radius sized to displace body and membrane weight',
      });
      floatRadiusM = neededRadiusM;
      heightM = Math.max(heightM, floatRadiusM * 1.6);
      lengthM = Math.max(lengthM, floatRadiusM * 2);
    }
  }

  let boneSafetyFactor = 4.0;
  const buoyant = world.medium === 'water' || raw.swims || raw.gas;
  if (!buoyant) {
    if (raw.kind === 'plant') {
      // source: Greenhill 1881 Proc. Camb. Phil. Soc. 4:65-73 Euler self-buckling of tapered wooden column: H_crit = C * (E / (rho_wood * g))^(1/3) * D^(2/3), E = 10 GPa, rho_wood = 640 kg/m^3
      const woodModulusPa = 1.0e10;
      const woodDensityKgM3 = 640;
      const diameterM = Math.max(0.002, limbRadiusM * 2);
      const critHeightM = 0.79 * pow(woodModulusPa / (woodDensityKgM3 * world.gravityMS2), 1 / 3) * pow(diameterM, 2 / 3);
      const safeHeightM = critHeightM * 0.55;
      if (heightM > safeHeightM) {
        const neededDiameterM = pow(heightM / (0.55 * 0.79 * pow(woodModulusPa / (woodDensityKgM3 * world.gravityMS2), 1 / 3)), 1.5);
        if (neededDiameterM > heightM * 0.55) {
          if (raw.strictLimits) {
            return failed({
              kind: 'bone-crushed',
              speciesId: raw.speciesId,
              stressPa: woodDensityKgM3 * world.gravityMS2 * heightM,
              maxAllowablePa: 4.0e7,
              gravityMS2: world.gravityMS2,
              reason: 'stem would buckle under its own weight in this gravity',
            });
          }
          heightM = Math.min(heightM, safeHeightM);
        } else {
          notes.push({
            law: 'bone-pull',
            action: 'mended',
            before: limbRadiusM,
            after: neededDiameterM * 0.5,
            unit: 'm',
            cause: 'Greenhill 1881 self-buckling law thickened stem for local gravity',
          });
          limbRadiusM = neededDiameterM * 0.5;
        }
      }
      boneSafetyFactor = Math.max(1.5, critHeightM / Math.max(0.05, heightM));
    } else {
      // source: Biewener 1989 Science 245:45-48 & McMahon 1973 Science 179:1201-1204: peak bone stress sigma = F_peak * L_moment / (pi * r^3) + F_peak / (pi * r^2); cortical bone ultimate ~190 MPa, silicone/stone shoulder ~7 MPa
      const supportCols = Math.max(1, raw.legCount > 0 ? Math.ceil(raw.legCount * 0.5) : 1);
      const dynamicFactor = raw.still || raw.kind === 'lith' ? 1.35 : 2.8;
      const peakLoadPerLimbN = (massKg * world.gravityMS2 * dynamicFactor) / supportCols;
      const ultimatePa = raw.kind === 'lith' ? 7.0e6 : raw.coatWord === 'chitin' ? 9.5e7 : 1.9e8;
      const allowablePa = ultimatePa / 2.2;
      const leverM = Math.max(0.005, raw.limbLengthM * 0.18);
      const stressAt = (r: number) => {
        const area = Math.PI * r * r;
        const sectionMod = (Math.PI * r * r * r) * 0.45;
        return peakLoadPerLimbN / area + (peakLoadPerLimbN * leverM) / sectionMod;
      };
      const initialStressPa = stressAt(Math.max(1e-4, limbRadiusM));
      if (initialStressPa > allowablePa) {
        let lo = Math.max(1e-4, limbRadiusM);
        let hi = Math.max(lo * 2, heightM * 0.6);
        while (stressAt(hi) > allowablePa && hi < heightM * 2) hi *= 2;
        for (let iter = 0; iter < 28; iter++) {
          const mid = 0.5 * (lo + hi);
          if (stressAt(mid) > allowablePa) lo = mid;
          else hi = mid;
        }
        const maxAnatomicalRadiusM = Math.max(lengthM, heightM) * 0.28;
        if (raw.strictLimits || hi > maxAnatomicalRadiusM) {
          return failed({
            kind: 'bone-crushed',
            speciesId: raw.speciesId,
            stressPa: initialStressPa,
            maxAllowablePa: allowablePa,
            gravityMS2: world.gravityMS2,
            reason: 'supporting bone cross-section required exceeds body envelope under local gravity',
          });
        }
        notes.push({
          law: 'bone-pull',
          action: 'mended',
          before: limbRadiusM,
          after: hi,
          unit: 'm',
          cause: 'Galileo/Biewener bone bending-plus-compression stress mended to safety factor >= 2.2',
        });
        limbRadiusM = hi;
      } else {
        notes.push({
          law: 'bone-pull',
          action: 'kept',
          before: limbRadiusM,
          after: limbRadiusM,
          unit: 'm',
          cause: 'supporting bone stress within safety factor >= 2.2',
        });
      }
      boneSafetyFactor = ultimatePa / Math.max(1, stressAt(limbRadiusM));
    }
  }

  const peakWavelengthNm = starPeakWavelengthNm(world.starTempK);
  const leafPigmentRgb = leafPigmentForStar(world.starTempK, raw.trophic);
  let blind = raw.kind !== 'animal';
  if (raw.kind === 'animal') {
    // source: Howland et al. 2004 Vision Research 44:2043-2065 vertebrate eye allometry & Warrant and Locket 2004 Biol. Rev. 79:671-712 photon-shot-noise pupil scaling in dim light
    const fluxShare = Math.max(1e-14, world.lightFluxWM2 / 680);
    const logFlux = log(fluxShare) / log(10);
    if (logFlux < -9.5) {
      blind = true;
      if (eyeRadiusM > 0) {
        notes.push({
          law: 'eye-light',
          action: 'mended',
          before: eyeRadiusM,
          after: 0,
          unit: 'm',
          cause: 'Warrant & Locket 2004: below 10^-9.5 daylight eyes regress in favour of mechanoreceptors and chemoreceptors',
        });
      }
      eyeRadiusM = 0;
    } else {
      blind = false;
      const baseEyeM = Math.max(0.0008, 0.0095 * pow(Math.max(0.001, massKg), 0.21));
      const dimGain = logFlux < -0.5 ? 1 + 0.16 * Math.min(6, -0.5 - logFlux) : Math.max(0.75, 1 - 0.08 * (logFlux + 0.5));
      const socketMaxM = Math.max(0.002, raw.headRadiusM * 0.44);
      const targetEyeM = Math.min(socketMaxM, Math.max(raw.eyeRadiusM > 0 ? raw.eyeRadiusM * dimGain : baseEyeM * dimGain, 0.0006));
      if (Math.abs(targetEyeM - eyeRadiusM) > 1e-4) {
        notes.push({
          law: 'eye-light',
          action: 'mended',
          before: eyeRadiusM,
          after: targetEyeM,
          unit: 'm',
          cause: 'pupil aperture scaled to star photon flux within skull socket limit',
        });
        eyeRadiusM = targetEyeM;
      } else {
        notes.push({
          law: 'eye-light',
          action: 'kept',
          before: eyeRadiusM,
          after: eyeRadiusM,
          unit: 'm',
          cause: 'eye aperture matches starlight flux',
        });
      }
    }
  } else if (raw.kind === 'plant') {
    notes.push({
      law: 'pigment-star',
      action: 'kept',
      before: world.starTempK,
      after: peakWavelengthNm,
      unit: 'nm',
      cause: 'Kiang 2007 photosynthetic absorbance tuned to stellar spectrum',
    });
  }

  return succeeded({
    massKg,
    heightM,
    lengthM,
    limbRadiusM,
    wingSpanM,
    wingAreaM2,
    floatRadiusM,
    eyeRadiusM,
    blind,
    peakWavelengthNm,
    gillShare,
    leafPigmentRgb,
    boneSafetyFactor,
    notes,
  });
}
