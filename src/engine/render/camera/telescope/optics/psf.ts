import { erf } from '../../../../../core/math/integration/erf';
import { computeCameraPixelScaleArcsec } from '../../optics';
import type { PhysicalCameraConfig } from '../../../../run/config/camera';
import { computePolychromaticBandPsf, psfQuadrature } from './spectrum';
import {
  type Kernel,
  registeredFwhm,
  diffractionRadius,
  crop,
  blurPupil,
  integratePixels,
  pixelResponse,
  kernelFwhm,
  windowWeight,
  seeing,
  normalise,
  scatterCross,
  diffuseCharge,
} from './response';
import { broken } from '../../../../../core/result';
import { rayleighArcsec, idealKernel, coreKernel } from './diffraction';
import { REGISTERED_BANDS } from '../../../../../makers/cosmos/galaxy/spectrum/bands.gen';
import { extendSpikes, ocularCorona } from './spikes';
import { effectiveProfile, applyEffective } from '../../observe/effective';
import { bandCamera, type TelescopePreset } from '../pass';

export { erf };

const solved = new Map<string, number>();

const WING_CELLS = 2;
export const NEAR_PX = 24;
export function bandKernel(
  camera: PhysicalCameraConfig,
  wavelengthUm: number,
  pixelScale = computeCameraPixelScaleArcsec(camera),
  maxOffset = Infinity,
  shortest = wavelengthUm,
  narrow = false,
  longest = wavelengthUm,
  pupils?: Map<string, Float32Array>,
  minimumSupport = 0,
): Kernel {
  if (!(wavelengthUm > 0 && camera.apertureDiameterM > 0 && pixelScale > 0))
    broken('Invalid wavelength, aperture or pixel scale', RangeError);
  const registered = registeredFwhm(camera, wavelengthUm);
  const blur = registered ?? camera.seeingFwhmArcsec;
  const diffractionPx = (um:number) => rayleighArcsec(um,camera.apertureDiameterM) / (1.22*pixelScale);
  const widestCore = diffractionPx(longest);
  const resolved = camera.virtualCamera && diffractionPx(wavelengthUm) > .25;
  if (resolved && widestCore <= 32 && !camera.seeingFwhmArcsec)
    return idealKernel(camera,narrow,diffractionPx(wavelengthUm),widestCore,maxOffset);
  if (resolved || widestCore > 32 || camera.seeingFwhmArcsec/pixelScale > 32) {
    const seeingPx = camera.seeingFwhmArcsec/pixelScale;
    return coreKernel(Math.hypot(1.028*diffractionPx(wavelengthUm),seeingPx),
      Math.hypot(1.028*widestCore,seeingPx),maxOffset);
  }
  if (camera.virtualCamera || (.206264806247 * longest <= .1 * camera.apertureDiameterM * pixelScale &&
      blur <= .1 * pixelScale)) {
    const diffraction = .206264806247 * wavelengthUm / (camera.apertureDiameterM * pixelScale);
    const a = .04645782049 * Math.min(diffraction, 1);
    const b = .01435625605 * Math.min(diffraction, 1);
    return { radius: 1, flux: Float64Array.of(b,a,b,a,1-4*(a+b),a,b,a,b) };
  }
  const step = (0.206264806247 * wavelengthUm) / camera.apertureDiameterM / 3;
  const filter = narrow ? undefined : REGISTERED_BANDS.find(b =>
    (b.instrument === camera.instrument || b.instrument === camera.companionInstrument) &&
    b.effectiveWavelengthUm === wavelengthUm);
  const quantiles = filter?.psfWavelengthsUm;
  // source: WISE All-Sky Explanatory Supplement IV.4.g
  if (filter?.id === 'wise.w3') {
    camera = { ...camera, spiderVanes: [...camera.spiderVanes,
      { angleDeg: 0, widthFrac: .005 }, { angleDeg: 90, widthFrac: .005 }] };
  }
  const key = JSON.stringify([camera.presetId, camera.stpsf, wavelengthUm, narrow, quantiles, camera.apertureDiameterM,
    camera.apertureShape, camera.centralObstructionRatio, camera.spiderVanes,
    camera.outerPupilRatio, camera.mirrorPadCount, camera.wavefrontRmsNm, camera.wfiSca, camera.wfiFilterUm, camera.wfiGrism, camera.nircamModule, camera.filterFracBandwidth]);
  let fine = pupils?.get(key);
  if (!fine) {
    fine = computePolychromaticBandPsf(
      { ...camera, seeingFwhmArcsec: 0 }, wavelengthUm, 1024, step, narrow ? 1 : 17, [], 2, quantiles,
    );
    if (pupils) {
      if (pupils.size >= 8) pupils.delete(pupils.keys().next().value!);
      pupils.set(key, fine);
    }
  }
  const disc = diffractionRadius(camera, wavelengthUm, pixelScale);
  const outer = diffractionRadius(camera, longest, pixelScale);
  const ground = camera.seeingFwhmArcsec > 0;
  const native = computeCameraPixelScaleArcsec(camera);
  let extra = registered ? 0 : camera.seeingFwhmArcsec * (wavelengthUm / 0.55) ** -0.2;
  const solution = JSON.stringify([key, registered, native, ground, camera.pixelResponse,
    camera.aureoleEnergyFrac, camera.aureoleBeta, camera.aureoleCorePx]);
  if (registered && solved.has(solution)) extra = solved.get(solution)!;
  else if (registered) {
    const o = 4, cells = Math.ceil(4 * registered / step);
    const delivered = (blur: number) => {
      const sigma = blur / 2.354820045 / step;
      const centre = crop(fine!, 2 * (cells + Math.ceil(4 * sigma + 1) + 2));
      const source = blur && !ground ? blurPupil(centre, sigma) : centre;
      const sub = integratePixels(source, o * step / native, 0, 0, o * (Math.ceil(4 * registered / native) + 4));
      const r = sub.radius, m = 2 * r + 1;
      const f = camera.aureoleEnergyFrac, b = camera.aureoleBeta ?? 2.45, c = o * camera.aureoleCorePx;
      const amplitude = f > 0 ? f * (b - 1) / (Math.PI * c ** 2) / o ** 2 : 0;
      const sum = sub.flux.reduce((a, v) => a + v, 0);
      const incident = sub.flux.map((v, i) => (1 - f) * v / sum +
        (amplitude ? amplitude * (1 + Math.hypot(i % m - r, Math.floor(i / m) - r) ** 2 / c ** 2) ** -b : 0));
      const box = new Float64Array(m * m), rows = new Float64Array(m * m);
      for (let y = 0; y < m; y++)
        for (let x = 0; x < m; x++)
          for (let d = -o / 2; d < o / 2; d++) rows[y * m + x]! += incident[y * m + Math.min(m - 1, Math.max(0, x + d))]!;
      for (let y = 0; y < m; y++)
        for (let x = 0; x < m; x++)
          for (let d = -o / 2; d < o / 2; d++) box[y * m + x]! += rows[Math.min(m - 1, Math.max(0, y + d)) * m + x]!;
      let effective = box;
      if (camera.pixelResponse) {
        const { centre: w0, side, vertical, corner } = pixelResponse(camera.pixelResponse, wavelengthUm);
        const at = (x: number, y: number) => box[Math.min(m - 1, Math.max(0, y)) * m + Math.min(m - 1, Math.max(0, x))]!;
        effective = box.map((v, i) => {
          const x = i % m, y = Math.floor(i / m);
          return w0 * v + side * (at(x - o, y) + at(x + o, y)) + vertical * (at(x, y - o) + at(x, y + o)) +
            corner * (at(x - o, y - o) + at(x + o, y - o) + at(x - o, y + o) + at(x + o, y + o));
        });
      }
      return kernelFwhm({ radius: r, flux: effective }, 4) * native / o;
    };
    extra = Math.sqrt(Math.max(0, registered ** 2 - delivered(0) ** 2));
    for (let i = 0; i < 2 && extra > 0 && !ground; i++)
      extra = Math.sqrt(Math.max(0, extra ** 2 + registered ** 2 - delivered(extra) ** 2));
    if (solved.size >= 64) solved.delete(solved.keys().next().value!);
    solved.set(solution, extra);
  }
  const width = extra / pixelScale;
  const atmosphere = ground && width > 0;
  const bluest = ground ? registeredFwhm(camera, shortest) ?? camera.seeingFwhmArcsec * (shortest / 0.55) ** -0.2 : 0;
  const widest = Math.max(atmosphere ? width : 0, bluest / pixelScale);
  const fraction = camera.aureoleEnergyFrac;
  const core = (camera.aureoleCorePx * computeCameraPixelScaleArcsec(camera)) / pixelScale;
  const beta = camera.aureoleBeta ?? 2.45;
  const limit = camera.aureoleOuterArcsec
    ? camera.aureoleOuterArcsec / pixelScale
    : core * Math.sqrt(Math.max(0, (fraction / 1e-5) ** (1 / (beta - 1)) - 1));
  const support = Math.ceil(Math.max(minimumSupport, limit, 1.25 * outer + 16 * widest, 2));
  const radius = Math.min(maxOffset, support);
  const n = 2 * radius + 1;
  const response = Math.abs(pixelScale / computeCameraPixelScaleArcsec(camera) - 1) < 1e-6
    ? camera.pixelResponse : undefined;
  const extent = radius + Number(!!response);
  const factor = atmosphere ? Math.min(16, Math.max(1, Math.ceil(6 / width))) : 1;
  let source = fine;
  if (width && !atmosphere) {
    const blurKey = key + '|' + extra;
    source = pupils?.get(blurKey) ?? blurPupil(fine, extra / 2.354820045 / step);
    if (pupils && !pupils.has(blurKey)) {
      if (pupils.size >= 8) pupils.delete(pupils.keys().next().value!);
      pupils.set(blurKey, source);
    }
  }
  const light = (factor: number, extent: number, radius: number) => {
    const reach = Math.ceil(Math.min(disc, extent + (atmosphere ? 32 * width : 0)) * factor);
    let k = integratePixels(source, (step * factor) / pixelScale, 0, 0, reach);
    for (let y = -k.radius; y <= k.radius; y++)
      for (let x = -k.radius; x <= k.radius; x++)
        k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]! *= windowWeight(
          Math.hypot(x, y),
          disc * factor,
        );
    if (atmosphere && !camera.aureoleOuterArcsec && camera.apertureShape === 'circular' && camera.spiderVanes.length
        && extra >= 9 * step && extent > disc) {
      const { scales, weights } = psfQuadrature(camera, wavelengthUm, narrow ? 1 : 17, [], quantiles);
      const pitches = scales.map(s => 3 * step * factor / (pixelScale * s));
      const taper = disc + 32 * width;
      const limit = Math.min(extent + 4 * width, taper);
      k = extendSpikes(k, camera, disc * factor, limit * factor, taper * factor, pitches, weights);
    }
    if (!atmosphere) return k;
    const blurred = seeing(k, width * factor);
    k = integratePixels(Float32Array.from(blurred.flux), 1 / factor, 0, 0, radius);
    for (let y = -k.radius; y <= k.radius; y++)
      for (let x = -k.radius; x <= k.radius; x++)
        k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]! *= windowWeight(
          Math.hypot(x, y),
          (blurred.radius - 1) / factor,
        );
    k.flux.forEach((v, i) => { k.flux[i] = Math.max(0, v); });
    return k;
  };
  const parted = atmosphere && factor > WING_CELLS && extent > 2 * NEAR_PX;
  const k = light(parted ? WING_CELLS : factor, extent, radius);
  if (parted) {
    const near = light(factor, NEAR_PX, NEAR_PX), m = 2 * NEAR_PX + 1, wide = 2 * k.radius + 1;
    for (let y = -NEAR_PX; y <= NEAR_PX; y++)
      for (let x = -NEAR_PX; x <= NEAR_PX; x++) {
        const i = (y + k.radius) * wide + x + k.radius, share = windowWeight(Math.hypot(x, y), NEAR_PX);
        k.flux[i] = share * near.flux[(y + NEAR_PX) * m + x + NEAR_PX]! + (1 - share) * k.flux[i]!;
      }
  }
  normalise(k);
  const stride = 2 * extent + 1;
  const incident = new Float64Array(stride * stride);
  const corona = camera.detectorType === 'retina' && core > 0
    ? ocularCorona(core, 3 * step / pixelScale) : undefined;
  const amplitude = fraction > 0 ? (fraction * (beta - 1)) / (Math.PI * core ** 2) : 0;
  for (let y = -extent; y <= extent; y++)
    for (let x = -extent; x <= extent; x++) {
      const halo = amplitude ? amplitude * (1 + (Math.hypot(x, y) / core) ** 2) ** -beta : 0;
      const pupil =
        Math.max(Math.abs(x), Math.abs(y)) <= k.radius
          ? k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]!
          : 0;
      incident[(y + extent) * stride + x + extent] = halo * (corona?.(x,y) ?? 1) + (1 - fraction) * pupil;
    }
  if (response && filter?.cruciform) scatterCross(incident, stride, filter.cruciform);
  const flux = response ? diffuseCharge(incident, stride, response, wavelengthUm) : incident;
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++)
      flux[(y + radius) * n + x + radius]! *= windowWeight(Math.hypot(x, y), support);
  const profile = filter && effectiveProfile(filter.id, camera);
  if (profile) applyEffective({ radius, flux }, profile, pixelScale / native, support);
  return normalise({ radius, flux });
}

export function deliveredFwhm(camera: PhysicalCameraConfig, um: number) {
  return registeredFwhm(camera, um) ?? Math.hypot(
    camera.seeingFwhmArcsec * (um / .55) ** -.2, 1.028 * rayleighArcsec(um, camera.apertureDiameterM) / 1.22);
}

export function draftKernels(grid: OpticalGrid, maxOffset = Infinity): Kernel[] {
  const scale = grid.pixelScaleArcsec ?? computeCameraPixelScaleArcsec(grid.camera);
  const primary = grid.survey.wavelengthsUm;
  const waves = [...grid.supplements ?? [], { wavelengths: primary }].flatMap(f => f.wavelengths.map((um, c) => um || primary[c]!));
  const widths = waves.map(um => deliveredFwhm(bandCamera(grid.camera, grid.survey.id, um), um) / scale);
  const widest = Math.max(...widths);
  const cache = new Map<number, Kernel>();
  return widths.map(w => cache.get(w) ?? (cache.set(w, coreKernel(w, widest, maxOffset)), cache.get(w)!));
}

export type OpticalGrid = Pick<TelescopePreset, 'camera'> & {
  bypass?: boolean;
  monochromatic?: boolean;
  farWings?: boolean;
  pixelScaleArcsec?: number;
  survey: Pick<TelescopePreset['survey'], 'bandIds' | 'wavelengthsUm'> & {id?: import('../../../../../makers/cosmos/galaxy/types').SurveyPresetId};
  supplements?: readonly { wavelengths: readonly number[]; narrow: boolean }[];
};
export function telescopeKernels(
  { camera, survey, supplements = [], pixelScaleArcsec, monochromatic = false }: OpticalGrid,
  maxOffset = Infinity,
  pupils?: Map<string, Float32Array>,
) {
  const scale = pixelScaleArcsec ?? computeCameraPixelScaleArcsec(camera);
  const filters = [...supplements, { wavelengths: survey.wavelengthsUm, narrow: monochromatic }];
  const shortest = Math.min(...filters.flatMap((f) => f.wavelengths).filter(Boolean));
  const longest = Math.max(...filters.flatMap((f) => f.wavelengths));
  const optics = new Map<number, PhysicalCameraConfig>();
  for (const w of filters.flatMap(f => f.wavelengths)) {
    if (!w || optics.has(w)) continue;
    const c = bandCamera(camera, survey.id, w);
    optics.set(w,c);
  }
  let shared = 0;
  if ([...optics.values()].some(c => c !== camera)) for (const c of optics.values()) {
    const core = c.aureoleCorePx * computeCameraPixelScaleArcsec(c) / scale;
    const halo = core * Math.sqrt(Math.max(0, (c.aureoleEnergyFrac / 1e-5) ** (1 / ((c.aureoleBeta ?? 2.45) - 1)) - 1));
    shared = Math.max(shared, halo, 1.25 * diffractionRadius(c, longest, scale));
  }
  const cache = new Map<string, Kernel>();
  const kernels = filters.flatMap(({ wavelengths, narrow }) =>
    wavelengths.map((value, c) => {
      const lambda =
        value === 0 && wavelengths !== survey.wavelengthsUm ? survey.wavelengthsUm[c]! : value;
      const key = lambda + ':' + narrow;
      if (!cache.has(key))
        cache.set(key, bandKernel(optics.get(lambda) ?? camera, lambda, scale, maxOffset, shortest, narrow, longest, pupils, shared));
      return cache.get(key)!;
    }),
  );
  const radius = Math.max(...kernels.map(k=>k.radius));
  const padded = new Map<Kernel,Kernel>();
  return kernels.map(k=>{
    if (k.radius===radius) return k;
    const prior=padded.get(k);
    if (prior) return prior;
    const size=2*radius+1, n=2*k.radius+1, pad=radius-k.radius;
    const flux=new Float64Array(size*size);
    for (let y=0; y<n; y++)
      flux.set(k.flux.subarray(y*n,(y+1)*n),(y+pad)*size+pad);
    const result={radius,flux};
    padded.set(k,result);
    return result;
  });
}
