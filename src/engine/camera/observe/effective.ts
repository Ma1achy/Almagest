// Reduction, units and sources in data/instruments/EFFECTIVE.md.
import profiles from '../../../generated/effective.json' with { type: 'json' };
import { PHYSICAL_CAMERA_PRESETS } from '../../config/physical-cameras.gen';
import type { PhysicalCameraConfig } from '../optics';
import type { Kernel } from '../telescope/psf';

type Profile = (typeof profiles)[keyof typeof profiles];

export function effectiveProfile(id: string, camera: PhysicalCameraConfig) {
  if (!Object.hasOwn(profiles, id)) return;
  // A measured delivered response includes the original hardware. Preserve
  // the physical model for user changes, including a different focus.
  const preset = PHYSICAL_CAMERA_PRESETS[camera.presetId];
  // The scene serializes the nominal focal length in millimetres.
  const focal = preset.focalLengthM;
  if (camera.focalLengthM !== focal && camera.focalLengthM !== focal * 1000 / 1000) return;
  const fields = ['instrument', 'apertureDiameterM', 'pixelSizeUm',
    'centralObstructionRatio', 'outerPupilRatio', 'apertureShape', 'mirrorPadCount',
    'wavefrontRmsNm', 'seeingFwhmArcsec', 'aureoleEnergyFrac', 'aureoleBeta',
    'aureoleCorePx', 'aureoleOuterArcsec', 'filterFracBandwidth', 'stpsf'] as const;
  if (fields.some(k => camera[k] !== preset[k]) ||
      JSON.stringify(camera.spiderVanes) !== JSON.stringify(preset.spiderVanes) ||
      JSON.stringify(camera.pixelResponse) !== JSON.stringify(preset.pixelResponse)) return;
  return profiles[id as keyof typeof profiles];
}

function rays(row: number[], angle: number) {
  let value = row[1]!;
  for (let i = 2; i < row.length; i += 3) {
    const d = Math.sin(angle - row[i]! * Math.PI / 180) * 180 / (Math.PI * row[i + 1]!);
    value += row[i + 2]! * Math.exp(-0.5 * d * d);
  }
  return value;
}

// Offsets are pixel centre minus source position in native pixels. Fractional
// offsets sample the pixel-phase response, including diffusion and pixel box.
export function effectiveValue({ radii, logMean, core, spikes }: Profile, x: number, y: number) {
  const r = Math.hypot(x, y), angle = Math.atan2(y, x);
  let i = 0, hi = radii.length - 1;
  if (r > radii[hi]!) return 0;
  while (hi - i > 1) {
    const mid = (hi + i) >> 1;
    if (radii[mid]! <= r) i = mid;
    else hi = mid;
  }
  const t = (r - radii[i]!) / (radii[hi]! - radii[i]!);
  const mean = Math.exp((1 - t) * logMean[i]! + t * logMean[hi]!);
  let shape = 1;
  if (hi < core.length) {
    const a = core[i]!, b = core[hi]!;
    for (let k = 0; k < a.length; k += 2) {
      const phase = (1 + k / 2) * angle;
      shape += ((1 - t) * a[k]! + t * b[k]!) * Math.cos(phase) +
        ((1 - t) * a[k + 1]! + t * b[k + 1]!) * Math.sin(phase);
    }
  }
  if (spikes.length && r > 3) {
    let j = 0;
    while (j + 1 < spikes.length && spikes[j + 1]![0]! < r) j++;
    const a = spikes[j]!, b = spikes[j + 1];
    const u = b ? Math.max(0, (r - a[0]!) / (b[0]! - a[0]!)) : 0;
    const wing = (1 - u) * rays(a, angle) + (b ? u * rays(b, angle) : 0);
    shape += Math.min(1, r - 3) * (wing - shape);
  }
  return mean * Math.max(0, shape);
}

// A mosaic pixel can span several detector cells. Sum the native response
// by exact box overlap, without convolving the native pixel a second time.
function mosaicValue(profile: Profile, x: number, y: number, pitch: number) {
  const half = pitch / 2;
  let sum = 0;
  for (let j = Math.round(y - half); j <= Math.round(y + half); j++) {
    const dy = Math.min(j + .5, y + half) - Math.max(j - .5, y - half);
    for (let i = Math.round(x - half); i <= Math.round(x + half); i++) {
      const dx = Math.min(i + .5, x + half) - Math.max(i - .5, x - half);
      if (dx > 0 && dy > 0) sum += dx * dy * effectiveValue(profile, i, j);
    }
  }
  return sum;
}

// Replace only the measured part of the delivered PSF. Use equal integrated
// flux under the same cosine window so the extrapolated halo retains its
// energy even for a cropped frame or a mixed instrument output grid.
export function applyEffective(k: Kernel, profile: Profile, pitch: number, support: number) {
  const end = Math.min(profile.radii.at(-1)!, support * pitch);
  const h = Math.min(k.radius, Math.floor(end / pitch));
  const n = 2 * k.radius + 1;
  const samples = new Float64Array((2 * h + 1) ** 2);
  let original = 0, measured = 0, index = 0;
  for (let y = -h; y <= h; y++) for (let x = -h; x <= h; x++) {
    const r = Math.hypot(x, y) * pitch;
    if (r < end) {
      const weight = r <= 0.8 * end ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (5 * r / end - 4));
      const offset = (y + k.radius) * n + x + k.radius;
      const removed = weight * k.flux[offset]!;
      original += removed;
      k.flux[offset]! -= removed;
      const value = pitch <= 1 + 1e-6 ? effectiveValue(profile, x * pitch, y * pitch)
        : mosaicValue(profile, x * pitch, y * pitch, pitch);
      samples[index] = weight * value;
      measured += weight * value;
    }
    index++;
  }
  index = 0;
  for (let y = -h; y <= h; y++) for (let x = -h; x <= h; x++)
    k.flux[(y + k.radius) * n + x + k.radius]! += samples[index++]! * original / measured;
}
