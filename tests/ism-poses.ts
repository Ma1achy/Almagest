// Standard poses for the ISM statistics baseline (DESIGN §2.1, §6 P0).
// Every pose names its galaxy explicitly, so the baseline does not move
// when the page default changes. The Earth view uses MILKY_WAY_LIKE until
// arch/milky-way lands; then point EARTH_SCENE at its preset and set
// EARTH_KPC_PER_UNIT (hence SUN_POS and SUN_NEAR_CLIP) and R0, z_sun from it.
import { readFileSync } from 'node:fs';

// Read, not imported: Playwright's Node loader rejects bare JSON imports.
const windows = JSON.parse(readFileSync(
  new URL('../src/makers/galaxy/physics/data/ism-reference/earth-windows.json', import.meta.url), 'utf8',
)) as { width: number; longitudes: number[]; signs: number[]; bands: { name: string; bDeg: number[]; height: number }[] };

export interface Scene { preset: string; params: Record<string, unknown> }

/** The external galaxy: the shipped 'spiral' preset, seed pinned. */
export const SPIRAL_SCENE: Scene = { preset: 'spiral', params: { seed: 628, generator: 'measured' } };
// The reference pictures of these poses were made under the measured laws; the accepted look gives the spiral another scale.
/** galaxyScale() of SPIRAL_SCENE; ism-poses.test.ts keeps it in step. Used only to place patches. */
export const SPIRAL_KPC_PER_UNIT = 4.562626693154259;

// A literature Milky Way stand-in on the 'barred' preset, independent of
// arch/milky-way. Disc scale length 2.6 kpc (Bland-Hawthorn & Gerhard
// 2016, arXiv:1602.07702) sets kpcPerUnit = 2.6 / SCENE_RD; R0 = 8.2 kpc
// and z_sun = 25 pc are from the same review. Bar angle 27 deg, pitch
// 12 deg and L_r ~ 5e10 Lsun are round literature values, not fits.
export const EARTH_KPC_PER_UNIT = 2.6 / 0.55;
export const MILKY_WAY_LIKE: Scene = {
  preset: 'barred',
  params: {
    seed: 1952, kpcPerUnit: EARTH_KPC_PER_UNIT, arms: 2, pitchDeg: 12, barAngleDeg: 27,
    intrinsicLum1e6LsunR: 50000, generator: 'measured',
  },
};
export const EARTH_SCENE: Scene = MILKY_WAY_LIKE;
/**
 * Height in pc of the corrugated gas layer (evalCorrugationZ) under the
 * Sun in EARTH_SCENE; ism-poses.test.ts keeps it in step. z_sun is
 * measured from the local layer, so the Sun sits 25 pc above it.
 */
export const SUN_LAYER_PC = -51.13;
/** The Sun on +x of the galaxy, looking in towards l = 0 along -x. */
export const SUN_POS: [number, number, number] = [8.2 / EARTH_KPC_PER_UNIT, 0, (0.025 + SUN_LAYER_PC / 1000) / EARTH_KPC_PER_UNIT];
/** Near clip in scene units (about 10 pc): keeps the local column. */
export const SUN_NEAR_CLIP = 0.01 / EARTH_KPC_PER_UNIT;

export const OBS_LINEAR = {
  autoExposure: false, freezeDetectorNoise: true, motionBlurStrength: 0, displayGainMult: 1,
};

/** Quaternion [x, y, z, w] of a camera whose rows are right, down and back. */
export function quatFromRows(m: number[]): [number, number, number, number] {
  const tr = m[0]! + m[4]! + m[8]!;
  if (tr > 0) {
    const k = 2 * Math.sqrt(tr + 1);
    return [(m[7]! - m[5]!) / k, (m[2]! - m[6]!) / k, (m[3]! - m[1]!) / k, k / 4];
  }
  if (m[0]! > m[4]! && m[0]! > m[8]!) {
    const k = 2 * Math.sqrt(1 + m[0]! - m[4]! - m[8]!);
    return [k / 4, (m[1]! + m[3]!) / k, (m[2]! + m[6]!) / k, (m[7]! - m[5]!) / k];
  }
  if (m[4]! > m[8]!) {
    const k = 2 * Math.sqrt(1 + m[4]! - m[0]! - m[8]!);
    return [(m[1]! + m[3]!) / k, k / 4, (m[5]! + m[7]!) / k, (m[2]! - m[6]!) / k];
  }
  const k = 2 * Math.sqrt(1 + m[8]! - m[0]! - m[4]!);
  return [(m[2]! + m[6]!) / k, (m[5]! + m[7]!) / k, k / 4, (m[3]! - m[1]!) / k];
}

/**
 * Fly camera looking at Galactic (l, b) from the Sun, horizon level, l
 * increasing to the right. Galactic (x, y, z) maps to the scene as
 * (-x, -y, z): same basis as windows.py, rotated 180 degrees about z.
 */
export function skyQuat(lDeg: number, bDeg: number) {
  const l = lDeg * Math.PI / 180, b = bDeg * Math.PI / 180;
  const fwd = [-Math.cos(b) * Math.cos(l), -Math.cos(b) * Math.sin(l), Math.sin(b)];
  const rn = Math.hypot(fwd[0]!, fwd[1]!);
  const right = [-fwd[1]! / rn, fwd[0]! / rn, 0];
  const down = [
    right[1]! * fwd[2]! - right[2]! * fwd[1]!,
    right[2]! * fwd[0]! - right[0]! * fwd[2]!,
    right[0]! * fwd[1]! - right[1]! * fwd[0]!,
  ];
  return quatFromRows([...right, ...down, -fwd[0]!, -fwd[1]!, -fwd[2]!]);
}

export interface EarthWindow { name: string; l: number; band: string; sign: number; bCentre: number; fovY: number; width: number; height: number }

/** Same order and names as windows.windows() in tools/ism-distill. */
export function earthWindows(): EarthWindow[] {
  const out: EarthWindow[] = [];
  for (const band of windows.bands) for (const sign of windows.signs) for (const l of windows.longitudes) {
    const [lo, hi] = band.bDeg as [number, number];
    out.push({
      name: `l${String(l).padStart(3, '0')}_${sign > 0 ? 'n' : 's'}_${band.name}`, l, band: band.name, sign,
      bCentre: sign * (lo + hi) / 2, fovY: hi - lo, width: windows.width, height: band.height,
    });
  }
  return out;
}

/** Inside-disc fly poses of dust.spec.ts on the spiral preset. */
export const INSIDE_POS: [number, number, number] = [1.9, 0, 0.012];
export const INSIDE_LONGITUDES = [0, 90, 180, 270];

/** Face-on and edge-on sampling in pc per pixel (PHANGS-JWST and -MUSE beams). */
export const FACE_ON = [
  { name: 'faceon_25pc', pcPerPx: 25, width: 1024, height: 1024, incl: 0, panKpc: [0, 0] },
  { name: 'faceon_10pc_x', pcPerPx: 10, width: 512, height: 512, incl: 0, panKpc: [4, 0] },
  { name: 'faceon_10pc_y', pcPerPx: 10, width: 512, height: 512, incl: 0, panKpc: [0, 6] },
  { name: 'edgeon_25pc', pcPerPx: 25, width: 1024, height: 384, incl: 90, panKpc: [0, 0] },
] as const;
