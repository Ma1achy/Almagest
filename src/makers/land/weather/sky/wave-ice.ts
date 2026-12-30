import { wavePath } from './scorer';
import { coldTrap, waveAir } from './stratosphere';
import { stuffById } from '../../../../core/physics/matter/substances/face';
import { carbonDioxideIce, constantHeatPa, iceSaturationVapourPressurePa, saturationVapourPressurePa } from '../../../../core/physics/matter/vapour';
import { broken } from '../../../../core/result';
import { dryLapseRateKM, scaleHeightM, vapourFraction } from '../math';
import type { WeatherWorld } from '../records';
import { classifySheetName, type CloudLayer, type ColumnProfileInput } from './cloud-kinds';
import { growCrest, waveGain, type GrainField } from './crest';
import { readProfile } from './precip';

function solid(id: string) {
  const found = stuffById(id);
  if (!found.ok) return broken('Supply optical and mass data for ' + id);
  return { densityKgM3: found.value.grainDensity.value, refractiveIndex: found.value.optics.index.value };
}

function frostAt(world: WeatherWorld, col: ColumnProfileInput, altitudeM: number, upper: boolean) {
  const { vapour } = world;
  const at = (values: Float64Array, zM = altitudeM) => readProfile(col.heightsM, values, zM);
  const { temperatureK, pressurePa, eastMS, northMS } = waveAir(world, col, altitudeM);
  if (!(temperatureK > 0 && pressurePa > 0)) return;
  const shearMS = Math.hypot(eastMS - at(col.windEastMS, col.highBaseM), northMS - at(col.windNorthMS, col.highBaseM));
  // source: Lindzen 1981 gravity wave action flux, amplitude proportional to ρ^(-1/2), capped at overturning mξ = 1.
  const bruntPerS = Math.sqrt(world.gravityMS2 * dryLapseRateKM(world) / temperatureK);
  const gain = waveGain(pressurePa, temperatureK, col.pressurePa[0]!, col.surfaceTemperatureK);
  const liftM = Math.min(col.ridgeWaveAmpM * gain, Math.hypot(eastMS, northMS) / bruntPerS);
  const crest = { gain, altitudeM, temperatureK, pressurePa, liftM, eastMS, northMS, shearMS, wavelengthM: col.ridgeWavelengthM };
  // source: ESTIMATE active nuclei per m³, 1–10 cm⁻³ for upper ice and 10–100 cm⁻³ in tropospheric waves.
  const nucleiPerM3 = upper ? 5e6 : 5e7;
  const grow = (gas: GrainField['crest']['gas'], saturatedPa: (temperatureK: number) => number) => {
    const field = growCrest(world, { ...crest, gas }, saturatedPa);
    return field && { ...field, path: wavePath(world, col, altitudeM) };
  };
  if (upper && world.co2Share) {
    const { triplePointK, triplePressurePa, latentHeatJKg, gasConstantJKgK } = carbonDioxideIce;
    if (temperatureK < triplePointK) {
      const gas = { ...solid('dry ice'), gasConstantJKgK, nucleiPerM3, moleFraction: world.co2Share };
      const field = grow(gas,
        coldK => constantHeatPa(coldK, triplePressurePa, triplePointK, latentHeatJKg / gasConstantJKgK, false));
      if (field) return field;
    }
  }
  const frost = vapour.frost;
  if (!frost || upper && temperatureK >= vapour.triplePointK) return;
  const frozen = upper || temperatureK < vapour.triplePointK;
  const moleFraction = upper ? coldTrap(world, col) : vapourFraction(world, at(col.mixingRatio));
  const material = frozen && 'substance' in frost ? solid(frost.substance)
    : { densityKgM3: frozen && 'densityKgM3' in frost ? frost.densityKgM3 : vapour.liquidDensityKgM3, refractiveIndex: vapour.refractiveIndex };
  const gas = { ...material, transported: upper, gasConstantJKgK: vapour.gasConstantJKgK, nucleiPerM3, moleFraction };
  return grow(gas,
    coldK => frozen ? iceSaturationVapourPressurePa(vapour, coldK) : saturationVapourPressurePa(vapour, coldK));
}

export function waveLayer(grains: GrainField, kindName: string, upper: boolean, iceShare: number): CloudLayer {
  const { samples, crest } = grains;
  let totalWeight = 0, weightedRadiusUm = 0;
  let baseM = Infinity, topM = -Infinity, extinctionPerKm = 0;
  for (const sample of samples) {
    if (!sample.extinctionPerKm) continue;
    const weight = sample.extinctionPerKm * (sample.topM - sample.baseM);
    totalWeight += weight;
    weightedRadiusUm += weight * sample.radiusUm;
    baseM = Math.min(baseM, sample.baseM);
    topM = Math.max(topM, sample.topM);
    extinctionPerKm = Math.max(extinctionPerKm, sample.extinctionPerKm);
  }
  if (!(totalWeight > 0)) return broken('Make a wave layer only from grains with positive optical depth.');
  return {
    grains, radiusUm: weightedRadiusUm / totalWeight, kindName, iceShare, cause: upper ? 'upper-atmosphere' : 'orographic-wave',
    baseM, topM, extinctionPerKm, cover: grains.cover,
    wave: { eastMS: crest.eastMS, northMS: crest.northMS }, cellWidthM: crest.wavelengthM,
    driftEastMS: 0, driftNorthMS: 0, holes: 0, rolls: 0, fray: 0, lumpiness: 0, turrets: 0,
    virgaDepthM: 0, billowHeightM: 0, cavumPits: 0,
  };
}

export function waveLayers(world: WeatherWorld, col: ColumnProfileInput, sheets: CloudLayer[], ridgeHeightM: number, depthScale: number) {
  if (!(col.ridgeWaveAmpM > 0)) return sheets;
  // source: whole-weather cap level and the column's elevated moisture band.
  const capM = ridgeHeightM * 0.95 + 400 * depthScale;
  const midM = col.midBaseM + col.midDepthM / 2;
  const levels = capM < col.midBaseM ? [capM, midM] : [capM];
  for (const altitudeM of levels) {
    const grains = frostAt(world, col, altitudeM, false);
    if (!grains) continue;
    const ice = Number(grains.crest.temperatureK < world.vapour.triplePointK);
    const layer = waveLayer(grains, '', false, ice);
    sheets.push({ ...layer, kindName: classifySheetName(layer, depthScale) });
  }
  // source: ESTIMATE lower stratospheric wave breaking level 1–3 pressure scale heights above the tropopause.
  const scaleM = scaleHeightM(world, col.temperatureK.at(-1)!);
  for (const depth of [1, 2, 3]) {
    const grains = frostAt(world, col, col.tropopauseM + depth * scaleM, true);
    if (grains) sheets.push(waveLayer(grains, 'Nacreous', true, 1));
  }
  return sheets;
}
