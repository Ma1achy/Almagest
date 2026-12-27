// STScI STPSF data 2.3.0. See tools/instrument-audit/stpsf for reduction.
import { PHYSICAL_CAMERA_PRESETS } from '../config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../makers/galaxy/spectrum/bands.gen';
import calibration from '../../generated/stpsf.json' with { type: 'json' };
import type { PhysicalCameraConfig } from './optics';

const { maps, masks } = calibration;
const amplitudes = new Map<string, Uint8Array>();
function amplitude(key: keyof typeof masks) {
  const cached = amplitudes.get(key);
  if (cached) return cached;
  const runs = atob(masks[key]);
  const grid = new Uint8Array(512 ** 2);
  let offset = 0;
  for (let i = 0; i < runs.length; i++) {
    const byte = runs.charCodeAt(i);
    let count = 1 + (byte & 15);
    if (count === 16) {
      let extra;
      do {
        extra = runs.charCodeAt(++i);
        count += extra;
      } while (extra === 255);
    }
    grid.fill(byte >> 4, offset, offset + count);
    offset += count;
  }
  if (offset !== grid.length) throw new Error('Invalid STPSF pupil ' + key);
  amplitudes.set(key, grid);
  return grid;
}

// Noll Z4..Z11, in the WFI frame before STPSF inverts both axes.
function fieldCorrection(c: number[], x: number, y: number) {
  const r = x*x + y*y;
  return Math.sqrt(3) * c[1]! * (2*r - 1) +
    Math.sqrt(6) * (2*c[2]!*x*y + c[3]!*(x*x - y*y)) +
    Math.sqrt(8) * ((3*r - 2)*(c[4]!*y + c[5]!*x) +
      c[6]!*y*(3*x*x - y*y) + c[7]!*x*(x*x - 3*y*y)) +
    Math.sqrt(5)*c[8]!*(6*r*r - 6*r + 1);
}

function interpolate(a: Float32Array | Uint8Array, n: number, u: number, v: number) {
  const x = Math.min(n - 1, Math.max(0, u*n - .5));
  const y = Math.min(n - 1, Math.max(0, v*n - .5));
  const i = Math.min(n - 2, Math.floor(x)), j = Math.min(n - 2, Math.floor(y));
  const dx = x - i, dy = y - j, k = i + j*n;
  return (1-dy)*((1-dx)*a[k]! + dx*a[k+1]!) + dy*((1-dx)*a[k+n]! + dx*a[k+n+1]!);
}

function select(cam: PhysicalCameraConfig, um: number): keyof typeof maps | undefined {
  if (cam.stpsf === 'WFI') {
    if (cam.wfiGrism) return cam.wfiGrism;
    um = cam.wfiFilterUm ?? um;
    // Custom wavelengths lack a filter ID. Use the closest optical configuration.
    const bands = REGISTERED_BANDS.filter(b => b.instrument === cam.instrument);
    const nearest = bands.reduce((a,b) =>
      Math.abs(a.effectiveWavelengthUm - um) <= Math.abs(b.effectiveWavelengthUm - um) ? a : b);
    return nearest.id.split('.')[2]!.toUpperCase() as keyof typeof maps;
  }
  if (cam.stpsf === 'MIRI') return 'MIRI';
  if (cam.stpsf !== 'NIRCam') return;
  // Mixed surveys share a detector grid but use the optical train of each band.
  if (REGISTERED_BANDS.some(b => b.instrument === cam.companionInstrument && b.effectiveWavelengthUm === um))
    return 'MIRI';
  return `${um < 2.4 ? 'SW' : 'LW'}${cam.nircamModule ?? ''}`;
}

export function calibratedPupil(cam: PhysicalCameraConfig, um: number) {
  const key = select(cam, um);
  if (!key) return;
  const map = maps[key];
  const roman = 'sca' in map;
  const field = roman && cam.wfiSca !== undefined ? map.sca[cam.wfiSca - 1] : undefined;
  if (roman && cam.wfiSca !== undefined && !field) throw new RangeError('Expected WFI SCA 1..18');
  const mask = amplitude(key === 'MIRI' ? 'MIRI' : !roman ? 'SW' :
    key.startsWith('GRISM') ? 'Grism' : key as keyof typeof masks);
  const n = roman ? 64 : 128;
  const nm = Float32Array.from(atob(map.data), ch => (ch.charCodeAt(0) << 24 >> 24) * map.step);
  if (field) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++)
      nm[j*n+i]! += fieldCorrection(field, 1-(2*i+1)/n, 1-(2*j+1)/n);
  }
  // FITS width = PUPLSCAL * NAXIS1. Preserve the camera's aperture scaling.
  const width = cam.apertureDiameterM * (roman ? 2.36/2.4 : 6.603464/6.5);
  const nominal = PHYSICAL_CAMERA_PRESETS[cam.presetId].wavefrontRmsNm;
  const rms = (field?.[0] ?? map.rms) * cam.wavefrontRmsNm / nominal;
  const sample = (x: number, y: number) => {
    const u = x/width + .5, v = y/width + .5;
    if (u < 0 || v < 0 || u > 1 || v > 1) return { amp: 0, opdUm: 0 };
    return { amp: interpolate(mask, 512, u, v)/15, opdUm: interpolate(nm, n, u, v)*.001 };
  };
  // Restore the field's mean square OPD lost to spatial averaging and quantisation.
  let area = 0, first = 0, second = 0;
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const { amp, opdUm } = sample(((i+.5)/256-.5)*width, ((j+.5)/256-.5)*width);
    area += amp*amp;
    first += amp*amp*opdUm;
    second += amp*amp*opdUm*opdUm;
  }
  // POPPY matrixDFT uses exp(+2πi ux) for forward propagation. Conjugate
  // the pupil for our negative-sign FFT, preserving the asymmetric lobes.
  const scale = -rms * .001 / Math.sqrt(second / area - (first / area) ** 2);
  return { sample, scale, key, rms };
}
