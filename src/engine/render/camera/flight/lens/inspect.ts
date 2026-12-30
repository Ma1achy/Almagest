import { parsecM } from '../../../../../core/physics/constants';
import {
  childFrame,
  PC_PER_KM,
  positionAt,
  universeFrame,
  type Vec3,
} from '../../../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { Pixels, Radians } from '../../../../../core/units';
import type { AnswerFault, Take } from '../../../../../universe/address/faces';
import { placeParts } from '../../../../../universe/address/place-key';
import type { Common } from '../../../../../universe/common';
import type { Moment } from '../../../../../universe/time/clock';
import { cameraFocalPx, type CameraState } from '../state';
import { inspectTargetThroughLens, walkStarCone } from './cone';
import {
  DEFAULT_WAVELENGTH_UM,
  glassFromSlider,
  glassResolution,
  isGlassPresetId,
  resolveGlassSetting,
  type GlassSetting,
} from './glass';
import { fieldOfViewRad, lockCameraOn, panLockedPixels, zoomLogField } from './lock';
import { foregroundGrid, planStretches } from './stretches';

// source: IAU definition, 648000 / pi arcseconds per radian
const ARCSEC_PER_RAD = 648000 / Math.PI;
const PC_PER_M = PC_PER_KM / 1000;

export type LongLensVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface LongLensVisit {
  camera(): CameraState;
  look(camera: CameraState): void;
}

export interface LongLensVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly moment: Moment;
  readonly address: string | null;
  readonly take: Take;
  readonly visit?: LongLensVisit;
}

export interface LongLensDoctorAsk {
  readonly seed: number;
  readonly address: string | null;
  readonly moment: Moment;
  readonly how: Common;
}

export interface LongLensDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

const misused = (say: string): Result<never, LongLensVerbFault> => failed({ kind: 'usage', say });

function positiveFlag(flags: Readonly<Record<string, string>>, key: string): Result<number | undefined, LongLensVerbFault> {
  const raw = flags[key];
  if (raw === undefined) return succeeded(undefined);
  const value = Number(raw);
  if (!(value > 0 && Number.isFinite(value))) return misused(`Give a positive number for --${key}.`);
  return succeeded(value);
}

function nonNegativeFlag(flags: Readonly<Record<string, string>>, key: string): Result<number | undefined, LongLensVerbFault> {
  const raw = flags[key];
  if (raw === undefined) return succeeded(undefined);
  const value = Number(raw);
  if (!(value >= 0 && Number.isFinite(value))) return misused(`Give a non-negative number for --${key}.`);
  return succeeded(value);
}

function parseObserver(raw: string | undefined): Result<{ readonly address?: string; readonly pc?: Vec3 }, LongLensVerbFault> {
  if (!raw) return succeeded({});
  if (raw.includes('/')) return succeeded({ address: raw });
  const parts = raw.split(',').map(Number);
  if (parts.length !== 3 || !parts.every(Number.isFinite)) {
    return misused('Give --from as a place address or three parsecs x,y,z.');
  }
  return succeeded({ pc: [parts[0]!, parts[1]!, parts[2]!] });
}

function glassFromFlags(
  flags: Readonly<Record<string, string>>,
  base?: GlassSetting,
): Result<GlassSetting | undefined, LongLensVerbFault> {
  const aperture = positiveFlag(flags, 'aperture');
  if (!aperture.ok) return aperture;
  const wavelength = positiveFlag(flags, 'wavelength');
  if (!wavelength.ok) return wavelength;
  const seeing = nonNegativeFlag(flags, 'seeing');
  if (!seeing.ok) return seeing;
  if (aperture.value === undefined && wavelength.value === undefined && seeing.value === undefined) {
    return succeeded(base);
  }
  const setting: GlassSetting = {
    preset: base?.preset ?? (aperture.value !== undefined ? 'space' : 'unlimited'),
    ...(base?.apertureM !== undefined && { apertureM: base.apertureM }),
    ...(base?.seeingArcsec !== undefined && { seeingArcsec: base.seeingArcsec }),
    ...(base?.fillShare !== undefined && { fillShare: base.fillShare }),
    ...(base?.wavelengthUm !== undefined && { wavelengthUm: base.wavelengthUm }),
    ...(aperture.value !== undefined && { apertureM: aperture.value }),
    ...(wavelength.value !== undefined && { wavelengthUm: wavelength.value }),
    ...(seeing.value !== undefined && { seeingArcsec: seeing.value }),
  };
  const checked = resolveGlassSetting(setting);
  return checked.ok ? succeeded(checked.value) : misused(checked.error.say);
}

function readCamera(cam: CameraState): Result<unknown, LongLensVerbFault> {
  const focalPx = cameraFocalPx(cam);
  const fieldRad = fieldOfViewRad(cam);
  const pixelAngleRad = 1 / focalPx;
  const glassRes = glassResolution(focalPx, cam.glass);
  if (!glassRes.ok) return misused(glassRes.error.say);
  const foreground = foregroundGrid(fieldRad);
  const targetM = cam.lock ? Math.max(1, cam.lock.target.frame.unitPc * parsecM) : 1e16;
  const stretches = planStretches({
    nearM: 1,
    farM: Math.max(targetM * 10, 1e21),
    targetM,
    focalPx,
    widthPx: cam.width,
    heightPx: cam.height,
  });
  return succeeded({
    fieldRad,
    fieldDeg: (fieldRad * 180) / Math.PI,
    focalPx,
    pixelAngleRad,
    pixelScaleArcsec: pixelAngleRad * ARCSEC_PER_RAD,
    locked: !!cam.lock,
    targetAddress: cam.lock?.address ?? null,
    panRad: cam.lock ? [...cam.lock.panRad] : [0, 0],
    glass: glassRes.value,
    foreground,
    stretchesCount: stretches.length,
  });
}

export async function longLensVerb({ args, flags, moment, address, take, visit }: LongLensVerbAsk): Promise<Result<unknown, LongLensVerbFault>> {
  const [action, first, second] = args;

  if (action === 'read') {
    if (!visit) return misused('Open a visit before reading the long lens.');
    return readCamera(visit.camera());
  }

  if (action === 'zoom') {
    if (!visit) return misused('Open a visit before zooming the long lens.');
    const factor = Number(first);
    if (!(factor > 0 && Number.isFinite(factor))) return misused('Give a positive zoom ratio.');
    const cam = visit.camera();
    const zoomed = zoomLogField(cam, factor);
    if (!zoomed.ok) return misused(zoomed.error.say);
    visit.look(cam);
    return readCamera(cam);
  }

  if (action === 'pan') {
    if (!visit) return misused('Open a visit before panning the long lens.');
    const dxPx = Number(first);
    const dyPx = Number(second);
    if (!Number.isFinite(dxPx) || !Number.isFinite(dyPx)) return misused('Give dx and dy in pixels.');
    const cam = visit.camera();
    if (!panLockedPixels(cam, dxPx, dyPx)) return misused('Lock the long lens onto a target before panning by pixels.');
    visit.look(cam);
    return readCamera(cam);
  }

  if (action === 'glass') {
    if (!first) return misused('Choose a glass preset (eye, amateur, observatory, giant, space, array, enough, unlimited) or a slider value in [0, 1].');
    const wavelength = positiveFlag(flags, 'wavelength');
    if (!wavelength.ok) return wavelength;
    const seeing = nonNegativeFlag(flags, 'seeing');
    if (!seeing.ok) return seeing;
    const apertureFlag = positiveFlag(flags, 'aperture');
    if (!apertureFlag.ok) return apertureFlag;
    const fieldFlag = positiveFlag(flags, 'field');
    if (!fieldFlag.ok) return fieldFlag;

    let setting: GlassSetting;
    if (isGlassPresetId(first)) {
      const explicitAperture = second !== undefined ? Number(second) : apertureFlag.value;
      if (second !== undefined && !(explicitAperture! > 0 && Number.isFinite(explicitAperture))) {
        return misused('Give a positive aperture diameter in metres.');
      }
      setting = {
        preset: first,
        ...(explicitAperture !== undefined && { apertureM: explicitAperture }),
        ...(wavelength.value !== undefined && { wavelengthUm: wavelength.value }),
        ...(seeing.value !== undefined && { seeingArcsec: seeing.value }),
      };
    } else {
      const numeric = Number(first);
      if (!(numeric >= 0 && numeric <= 1 && Number.isFinite(numeric))) {
        return misused('Give a glass preset name or a slider value between 0 and 1.');
      }
      setting = glassFromSlider(numeric, wavelength.value ?? DEFAULT_WAVELENGTH_UM);
      if (seeing.value !== undefined) setting = { ...setting, seeingArcsec: seeing.value };
    }

    const cam = visit?.camera();
    const focalPx: Pixels = fieldFlag.value !== undefined
      ? (0.5 * (cam?.height ?? 1600)) / Math.tan(0.5 * fieldFlag.value)
      : cam
        ? cameraFocalPx(cam)
        : 1600;
    const reading = glassResolution(focalPx, setting);
    if (!reading.ok) return misused(reading.error.say);
    if (visit && cam) {
      cam.glass = setting;
      visit.look(cam);
    }
    return succeeded(reading.value);
  }

  if (action === 'cone') {
    const targetAddr = first ?? address;
    if (!targetAddr) return misused('Give a galaxy address for cone.');
    const parts = placeParts(targetAddr);
    if (!parts.ok) return misused('Give a valid galaxy address.');
    const fieldArg = second !== undefined ? Number(second) : undefined;
    if (second !== undefined && !(fieldArg! > 0 && Number.isFinite(fieldArg))) {
      return misused('Give a positive field of view in radians.');
    }
    const fieldFlag = positiveFlag(flags, 'field');
    if (!fieldFlag.ok) return fieldFlag;
    const observer = parseObserver(flags.from);
    if (!observer.ok) return observer;
    const glassSet = glassFromFlags(flags, visit?.camera().glass);
    if (!glassSet.ok) return glassSet;

    const treeFace = await take('star-tree');
    if (!treeFace.ok) return treeFace;
    const tree = await treeFace.value.of({ address: parts.value.galaxy, moment });
    if (!tree.ok) return tree;
    if (!tree.value.branches) return failed({ kind: 'part-not-in-yet', what: 'stellar branches' });

    const fieldRad: Radians = fieldArg ?? fieldFlag.value ?? (visit ? fieldOfViewRad(visit.camera()) : 0.01);
    const widthPx = visit?.camera().width ?? 1600;
    const heightPx = visit?.camera().height ?? 1600;
    const focalPx = (0.5 * heightPx) / Math.tan(0.5 * fieldRad);
    const glassRes = glassResolution(focalPx, glassSet.value);
    if (!glassRes.ok) return misused(glassRes.error.say);

    let eyePc: Vec3 = observer.value.pc ?? [0, 0, 0];
    if (observer.value.address) {
      const star = tree.value.branches.star(observer.value.address);
      if (!star.ok) return star;
      eyePc = star.value.atPc;
    }

    const walk = walkStarCone(tree.value.branches, {
      eyePc,
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      focalPx,
      widthPx,
      heightPx,
      glass: glassRes.value,
    }, { maxCells: 4096, maxStars: 1024 });

    return succeeded({
      galaxy: parts.value.galaxy,
      eyePc,
      fieldRad,
      focalPx,
      cellsVisited: walk.cellsVisited,
      cellsOpened: walk.cellsOpened,
      starsExamined: walk.starsExamined,
      kept: walk.stars.length,
      discStars: walk.discStars,
      openSystems: walk.openSystems,
      resolvedLightLsunR: walk.resolvedLightLsunR,
      unresolvedLightLsunR: walk.unresolvedLightLsunR,
      totalConeLightLsunR: walk.totalConeLightLsunR,
      budgetHit: walk.budgetHit,
      stars: walk.stars.slice(0, 32),
    });
  }

  if (action === 'lock' || action === 'why') {
    const targetAddr = first ?? address;
    if (!targetAddr) return misused(`Give a star or body address for ${action}.`);
    const fieldArg = action === 'why' && second !== undefined ? Number(second) : undefined;
    if (action === 'why' && second !== undefined && !(fieldArg! > 0 && Number.isFinite(fieldArg))) {
      return misused('Give a positive field of view in radians.');
    }
    const fieldFlag = positiveFlag(flags, 'field');
    if (!fieldFlag.ok) return fieldFlag;
    const featureFlag = positiveFlag(flags, 'feature');
    if (!featureFlag.ok) return featureFlag;
    const observer = parseObserver(flags.from);
    if (!observer.ok) return observer;
    const glassSet = glassFromFlags(flags, visit?.camera().glass);
    if (!glassSet.ok) return glassSet;

    const cam = visit?.camera();
    const fieldRad = fieldArg ?? fieldFlag.value ?? (cam ? fieldOfViewRad(cam) : undefined);
    const report = await inspectTargetThroughLens(take, {
      address: targetAddr,
      moment,
      ...(observer.value.address !== undefined && { observerAddress: observer.value.address }),
      ...(observer.value.pc !== undefined && { observerPc: observer.value.pc }),
      ...(fieldRad !== undefined && { fieldRad }),
      ...(cam && { widthPx: cam.width, heightPx: cam.height }),
      ...(glassSet.value !== undefined && { glass: glassSet.value }),
      ...(featureFlag.value !== undefined && { featureM: featureFlag.value }),
      lightTime: flags['light-time'] !== undefined,
    });
    if (!report.ok) return report;

    if (action === 'lock') {
      if (!visit || !cam) return misused('Open a visit before locking the long lens.');
      const parts = placeParts(targetAddr);
      if (!parts.ok) return misused('Give a valid star or body address.');
      const universe = universeFrame();
      const galaxyFrame = childFrame(universe, { id: parts.value.galaxy, kind: 'galaxy', unitPc: 1, radius: 1e6 });
      const targetFrame = childFrame(galaxyFrame, { id: targetAddr, kind: 'body', unitPc: PC_PER_M, offset: report.value.targetPc, radius: 1e12 });
      const observerFrame = childFrame(galaxyFrame, { id: `${parts.value.galaxy}/visit-eye`, kind: 'system', unitPc: PC_PER_M, offset: report.value.observerPc, radius: 1e12 });
      const frames = { scene: galaxyFrame, known: [universe, galaxyFrame, observerFrame, targetFrame] };
      cam.flyPos = [...report.value.observerPc];
      cam.place = { at: positionAt(observerFrame, [0, 0, 0]), flyPos: [...cam.flyPos] };
      if (fieldRad !== undefined) cam.fovYDeg = (fieldRad * 180) / Math.PI;
      if (glassSet.value !== undefined) cam.glass = glassSet.value;
      const locked = lockCameraOn(cam, frames, positionAt(targetFrame, [0, 0, 0]), {
        address: targetAddr,
        lightTime: flags['light-time'] !== undefined,
      });
      if (!locked.ok) return misused(locked.error.say);
      visit.look(cam);
    }

    return succeeded(report.value);
  }

  return misused('Choose read, lock, zoom, pan, glass, cone or why.');
}

export async function longLensDoctor(ask: LongLensDoctorAsk, take?: Take): Promise<LongLensDoctorLine> {
  const slider = ask.how.systems?.['long-lens.glass'] ?? 1;
  const setting = glassFromSlider(slider, DEFAULT_WAVELENGTH_UM);
  const resolved = glassResolution(1600, setting);
  if (!resolved.ok) {
    return { of: 'long lens', state: 'fails', says: resolved.error.say, next: 'long-lens glass unlimited' };
  }
  if (!ask.address || !ask.address.includes('>') || !take) {
    return {
      of: 'long lens',
      state: 'healthy',
      says: `Glass set to ${resolved.value.label}; angular targeting ready.`,
      next: ask.address ? `long-lens cone ${ask.address}` : 'long-lens glass enough',
    };
  }
  const report = await inspectTargetThroughLens(take, {
    address: ask.address,
    moment: ask.moment,
    glass: setting,
  });
  if (!report.ok) {
    const waiting = report.error.kind === 'not-in-yet' || report.error.kind === 'part-not-in-yet';
    return {
      of: 'long lens',
      state: waiting ? 'late' : 'fails',
      says: report.error.kind === 'outside-law' ? report.error.says : `Target check stopped: ${report.error.kind}.`,
      next: `long-lens why ${ask.address}`,
    };
  }
  if (!(report.value.f32ErrorPx < 0.001)) {
    return {
      of: 'long lens',
      state: 'fails',
      says: `Target ray drift ${report.value.f32ErrorPx.toExponential(2)} px exceeds 0.001 px.`,
      next: `long-lens why ${ask.address}`,
    };
  }
  return {
    of: 'long lens',
    state: 'healthy',
    says: `Target steady to ${report.value.f32ErrorPx.toExponential(2)} px (${report.value.subject.stage}, ${resolved.value.label}).`,
    next: `long-lens why ${ask.address}`,
  };
}
