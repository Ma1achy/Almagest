import { CELLS, DEEPEST, direction, nodeAt } from '../../../core/math/geometry/cube';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { PANE_M } from '../../../core/physics/matter/substances/glass';
import { each } from '../../../core/math/geometry/components';
import { clamp } from '../../../core/math/vec';
import { fresnel } from '../../../core/physics/light/fresnel.twin';
import { failed, succeeded, type Result } from '../../../core/result';
import { LIQUID_RECORDS } from '../../../makers/land/waters/liquids';
import type { Answer, AnswerFault, FaceName, PlaceAsked, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';
import { visibleBands } from '../matter/surface/answers';
import { channelsOf, powerW } from '../picture/bands';
import type { ClearOpticalRecord } from './contract';
import { directBeam, beamUnits } from './beam';
import { bandWavelengthsUm, liquidOpticsInBands, opticalRecordFromSubstance } from './optics';
import { buildSpectralWaterMedium } from './spectral-water';

export type ClearVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface ClearVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly address: string | null;
  readonly moment: Moment;
  readonly take: Take;
  readonly live?: { numbers(): Readonly<Record<string, number>> };
}

export interface ClearDoctorAsk {
  readonly address: string | null;
  readonly moment: Moment;
}

export interface ClearDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

export interface ClearFieldSpec {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly scale: 'ground';
  readonly family: 'physics';
  readonly range: readonly [number, number];
  readonly colour: 'linear';
  readonly shape: 'ground';
  readonly finest: string;
  readonly cost: string;
  readonly state: 'used';
  readonly source: string;
  readonly reads: readonly string[];
  readonly faces: readonly FaceName[];
  from(asked: PlaceAsked, take: Take): Promise<Answer<() => number | null>>;
}

function parsePositive(raw: string | undefined, fallback: number): number | undefined {
  if (raw === undefined) return fallback;
  const val = Number(raw);
  return Number.isFinite(val) && val >= 0 ? val : undefined;
}

async function readBandPower(take: Take, place: PlaceAsked): Promise<Answer<[number, number, number]>> {
  const channels = channelsOf(visibleBands);
  if (!channels.ok) return channels;
  const light = await atPlace(take, 'light', place);
  if (!light.ok) return light;
  return powerW(light.value, channels.value);
}

function beamRecord(substance: string): Answer<ClearOpticalRecord> {
  const record = opticalRecordFromSubstance(substance, visibleBands);
  if (record.ok) return record;
  return failed({ kind: 'outside-law', law: 'clear-substance', says: `Unknown substance '${record.error.id}'.` });
}

export async function measureClear(ask: ClearVerbAsk): Promise<Result<unknown, ClearVerbFault>> {
  const action = ask.args[0] ?? 'why';
  if (action === 'column') {
    const address = ask.args[1] ?? '';
    const place = placeParts(address);
    // source: makers/land/waters/face.ts, default water sample footprint.
    const cellM = parsePositive(ask.flags.distance, 0.5);
    if (!place.ok || !place.value.ground || !cellM) {
      return failed({ kind: 'usage', say: 'Use optics column GROUND_ADDRESS with a positive --distance in metres.' });
    }
    const { galaxy, star, body, ground: { face, level, i, j } } = place.value;
    if (face < 0 || face >= 6 || level < 0 || level > DEEPEST || i < 0 || j < 0 || Math.max(i, j) >= 2 ** level) {
      return failed({ kind: 'usage', say: 'Choose a ground tile inside its cube face at the stated level.' });
    }
    const waters = await atPlace(ask.take, 'waters', { address: placeKey({ galaxy, star, body }), moment: ask.moment });
    if (!waters.ok) return waters;
    const middle = (cell: number) => nodeAt(level, (cell + 0.5) * CELLS);
    const spot = { direction: direction(face, middle(i), middle(j)), cellM };
    const surface = waters.value.at(spot);
    if (!surface.ok) return surface;
    if (!surface.value.surfacePresent) return failed({ kind: 'nothing-there', address, what: 'water column' });
    const column = (await import('./thickness')).waterColumn(waters.value, spot, surface.value);
    if (!column.ok) return column;
    return succeeded({ address, moment: String(ask.moment), cellM, ...column.value });
  }
  const wavelengthsUm = bandWavelengthsUm(visibleBands);

  if (action === 'slab') {
    const glass = beamRecord('window glass');
    if (!glass.ok) return glass;
    const index = parsePositive(ask.args[1] ?? ask.flags.index, glass.value.refractiveIndex);
    const thicknessM = parsePositive(ask.args[2] ?? ask.flags.thickness, PANE_M);
    const angleDeg = parsePositive(ask.args[3] ?? ask.flags.angle, 0);
    if (index === undefined || index < 1 || thicknessM === undefined || angleDeg === undefined || angleDeg > 89.9) {
      return failed({ kind: 'usage', say: 'Use optics slab INDEX THICKNESS_M [ANGLE_DEG] with index >= 1 and 0 <= angle < 90.' });
    }
    const beam = directBeam({ ...glass.value, refractiveIndex: index }, thicknessM, angleDeg, 2);
    return succeeded({ ...beam, index, wavelengthsUm, units: beamUnits });
  }

  if (action === 'water') {
    const depthM = parsePositive(ask.args[1] ?? ask.flags.distance, 2);
    const chlorophyllMgM3 = parsePositive(ask.args[2], 0.15);
    const siltGM3 = parsePositive(ask.args[3], 0.05);
    if (depthM === undefined || chlorophyllMgM3 === undefined || siltGM3 === undefined) {
      return failed({ kind: 'usage', say: 'Use optics water DEPTH_M [CHLOROPHYLL_MG_M3] [SILT_G_M3].' });
    }
    const matter = { chlorophyllMgM3, cdomPerM: 0.02, siltGM3, chalkPerM: 0 };
    const opt = liquidOpticsInBands(LIQUID_RECORDS.water, matter, visibleBands);
    const spectral = buildSpectralWaterMedium(LIQUID_RECORDS.water, matter);
    const wideExtRgb = spectral.bands.toLinearRgb(spectral.wideExtinctionPerM);
    const normalReflect = fresnel(1, opt.refractiveIndex);
    const snellWindowDeg = (Math.asin(1 / opt.refractiveIndex) * 180) / Math.PI;
    const beamTrans = each(c => Math.exp(-Math.min(80, opt.beamExtinctionPerM[c]! * depthM)));
    const diffuseKd = each(c => opt.absorptionPerM[c]! + opt.molecularScatteringPerM[c]! + 0.35 * opt.particulateScatteringPerM[c]!);
    const diffuseTrans = each(c => Math.exp(-Math.min(80, diffuseKd[c]! * depthM)));
    const clearnessM = 4.8 / Math.max(0.015, Math.min(...opt.beamExtinctionPerM));
    return succeeded({
      depthM,
      refractiveIndex: opt.refractiveIndex,
      snellWindowHalfAngleDeg: snellWindowDeg,
      normalReflectance: normalReflect,
      absorptionPerM: opt.absorptionPerM,
      molecularScatteringPerM: opt.molecularScatteringPerM,
      particulateScatteringPerM: opt.particulateScatteringPerM,
      wideExtinctionPerM: wideExtRgb,
      forwardCutShare: spectral.phase.forwardCutShare,
      beamTransmittance: beamTrans,
      diffuseTransmittance: diffuseTrans,
      visibilityM: clearnessM,
      wavelengthsUm,
      units: {
        depthM: 'm',
        visibilityM: 'm',
        snellWindowHalfAngleDeg: 'deg',
        absorptionPerM: '1/m',
        molecularScatteringPerM: '1/m',
        particulateScatteringPerM: '1/m',
        wideExtinctionPerM: '1/m',
        forwardCutShare: 'share',
        normalReflectance: 'share',
        beamTransmittance: 'share',
        diffuseTransmittance: 'share',
      },
    });
  }

  if (action === 'sheet') {
    const substance = ask.args[1] ?? 'oak leaf';
    const thicknessM = parsePositive(ask.args[2] ?? ask.flags.thickness, 2e-4);
    if (thicknessM === undefined) {
      return failed({ kind: 'usage', say: 'Use optics sheet SUBSTANCE THICKNESS_M.' });
    }
    const rec = beamRecord(substance);
    if (!rec.ok) return rec;
    const beam = directBeam(rec.value, thicknessM, 0, 2);
    const singleScatterAlbedo = each(c => {
      const ext = rec.value.absorptionPerM[c]! + rec.value.scatteringPerM[c]!;
      return ext > 0 ? rec.value.scatteringPerM[c]! / ext : 0;
    });
    return succeeded({
      ...beam, substance, singleScatterAlbedo, wavelengthsUm,
      units: { ...beamUnits, singleScatterAlbedo: 'share' },
    });
  }

  if (action === 'ice') {
    const thicknessM = parsePositive(ask.args[1] ?? ask.flags.thickness, 0.5);
    const angleDeg = parsePositive(ask.args[2] ?? ask.flags.angle, 0);
    if (thicknessM === undefined || angleDeg === undefined || angleDeg > 89.9) {
      return failed({ kind: 'usage', say: 'Use optics ice THICKNESS_M [ANGLE_DEG] with thickness >= 0 and 0 <= angle < 90.' });
    }
    const rec = beamRecord('clear ice');
    if (!rec.ok) return rec;
    const beam = directBeam(rec.value, thicknessM, angleDeg, 1);
    return succeeded({ ...beam, substance: 'clear ice', wavelengthsUm, units: beamUnits });
  }

  if (action !== 'why') {
    return failed({ kind: 'usage', say: 'Use optics why [ADDRESS], optics column GROUND_ADDRESS, optics slab INDEX THICKNESS_M [ANGLE_DEG], optics water DEPTH_M [CHL] [SILT], optics sheet SUBSTANCE THICKNESS_M, or optics ice THICKNESS_M [ANGLE_DEG].' });
  }

  const address = ask.args[1] ?? ask.address;
  if (!address) return failed({ kind: 'usage', say: 'Use optics why ADDRESS.' });
  const watts = await readBandPower(ask.take, { address, moment: ask.moment });
  if (!watts.ok) return watts;

  const waterOpt = liquidOpticsInBands(
    LIQUID_RECORDS.water,
    { chlorophyllMgM3: 0.15, cdomPerM: 0.02, siltGM3: 0.05, chalkPerM: 0 },
    visibleBands,
  );
  const glass = beamRecord('window glass');
  if (!glass.ok) return glass;
  const pane = directBeam(glass.value, PANE_M, 0, 2);
  const frame = ask.live?.numbers();
  return succeeded({
    address,
    moment: String(ask.moment),
    sourceWatts: watts.value,
    waterNormalReflectance: fresnel(1, waterOpt.refractiveIndex),
    waterSnellWindowDeg: (Math.asin(1 / waterOpt.refractiveIndex) * 180) / Math.PI,
    waterOneMetreTransmittance: each(c => Math.exp(-waterOpt.absorptionPerM[c]!)),
    pane4mmTransmittance: pane.beamTransmittance,
    pane4mmReflectance: pane.surfaceReflectance,
    units: {
      sourceWatts: 'W',
      waterNormalReflectance: 'share',
      waterSnellWindowDeg: 'deg',
      waterOneMetreTransmittance: 'share',
      pane4mmTransmittance: 'share',
      pane4mmReflectance: 'share',
    },
    ...(frame?.lightPixels ? {
      pixels: frame.lightPixels,
      tiles: frame.lightTiles,
      passes: frame.lightPasses,
      samples: frame.raySamples,
      maxSamplesPerRay: frame.maxRaySamples,
    } : {}),
  });
}

export async function checkClear({ address, moment }: ClearDoctorAsk, take?: Take): Promise<ClearDoctorLine | undefined> {
  const rNormal = fresnel(1, LIQUID_RECORDS.water.refractiveIndex);
  if (!(rNormal > 0 && rNormal < 0.1)) {
    return { of: 'clear', state: 'fails', says: 'Water normal Fresnel reflectance outside physical bounds.' };
  }
  const light = await take?.('light');
  if (light && !light.ok) return { of: 'clear', state: 'fails', says: JSON.stringify(light.error) };
  if (!take || !address) {
    return { of: 'clear', state: 'healthy', says: 'Clear substance records and Fresnel twin verified.' };
  }
  const watts = await readBandPower(take, { address, moment });
  if (!watts.ok) {
    return {
      of: 'clear',
      state: watts.error.kind === 'part-not-in-yet' || watts.error.kind === 'not-in-yet' ? 'late' : 'fails',
      says: JSON.stringify(watts.error),
      next: 'optics why ' + address,
    };
  }
  return {
    of: 'clear',
    state: 'healthy',
    says: `Clear optics ready; band power ${watts.value.map(v => v.toExponential(2)).join(', ')} W, Snell window ${((Math.asin(1 / LIQUID_RECORDS.water.refractiveIndex) * 180) / Math.PI).toFixed(1)} deg.`,
  };
}

export const clearFields: readonly ClearFieldSpec[] = [{
  id: 'ground.clearTransmission',
  name: 'Clear normal transmission',
  unit: 'share',
  scale: 'ground',
  family: 'physics',
  range: [0, 1],
  colour: 'linear',
  shape: 'ground',
  finest: 'Surface interface',
  cost: 'One light-face read per world and date',
  source: 'Fresnel and Beer-Lambert transmission through the 1 m liquid column',
  reads: ['light'],
  faces: ['light'],
  state: 'used',
  async from(asked, take): Promise<Answer<() => number | null>> {
    const light = await atPlace(take, 'light', asked);
    if (!light.ok) return light;
    const waterOpt = liquidOpticsInBands(
      LIQUID_RECORDS.water,
      { chlorophyllMgM3: 0.15, cdomPerM: 0.02, siltGM3: 0.05, chalkPerM: 0 },
      visibleBands,
    );
    const trans = clamp((1 - fresnel(1, waterOpt.refractiveIndex)) * Math.exp(-waterOpt.absorptionPerM[1]!), 0, 1);
    return succeeded(() => trans);
  },
}];
