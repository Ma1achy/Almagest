import { packHalf2 } from '../../../../core/memory/f16';
import { armProfile } from '../../../../makers/cosmos/galaxy/subsystems/near/starfield';
import { smoothstep01 } from '../../../../core/math/smooth';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import { acceptedMark, groupsPlaced, isAccepted } from '../../../../makers/cosmos/galaxy/generator/index';
import { CLOUD_ROWS, type GasMaps } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { GAS_TABLE, GasParams } from '../../../../makers/cosmos/galaxy/physics/dust/gas/rows';
import { unevenAt, unevenYoung, type UnevenTable } from '../../../../makers/cosmos/galaxy/physics/gas/flow/uneven';
import { youngGroups } from '../../../../makers/cosmos/galaxy/physics/stars/young';
import { discPatches } from '../../../../makers/cosmos/galaxy/physics/stellar/patches';
import { starLayers } from '../../../../makers/cosmos/galaxy/physics/stellar/layers';
import { youngFace } from '../../../../makers/cosmos/galaxy/scene/regions/young-map';
import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';

export interface MipChain {
  readonly data: Float32Array;
  readonly mipCount: number;
}

export function inHalves(texels: Float32Array): Uint32Array {
  const words = new Uint32Array(texels.length / 2);
  for (let i = 0; i < words.length; i++) words[i] = packHalf2(texels[2 * i]!, texels[2 * i + 1]!);
  return words;
}

export function buildMipChain2D(level0: Float32Array, width: number, height: number): MipChain {
  let totalVec4s = 0;
  let mipW = width;
  let mipH = height;
  let mipCount = 0;
  while (true) {
    totalVec4s += mipW * mipH;
    mipCount++;
    if (mipW === 1 && mipH === 1) break;
    mipW = Math.max(1, mipW >> 1);
    mipH = Math.max(1, mipH >> 1);
  }
  const data = new Float32Array(totalVec4s * 4);
  data.set(level0, 0);
  let srcOffset = 0;
  let srcW = width;
  let srcH = height;
  let dstOffset = width * height;
  for (let level = 1; level < mipCount; level++) {
    const dstW = Math.max(1, srcW >> 1);
    const dstH = Math.max(1, srcH >> 1);
    for (let y = 0; y < dstH; y++) {
      const sy0 = Math.min(srcH - 1, y * 2);
      const sy1 = Math.min(srcH - 1, sy0 + 1);
      for (let x = 0; x < dstW; x++) {
        const sx0 = Math.min(srcW - 1, x * 2);
        const sx1 = Math.min(srcW - 1, sx0 + 1);
        const i00 = (srcOffset + sy0 * srcW + sx0) * 4;
        const i10 = (srcOffset + sy0 * srcW + sx1) * 4;
        const i01 = (srcOffset + sy1 * srcW + sx0) * 4;
        const i11 = (srcOffset + sy1 * srcW + sx1) * 4;
        const dst = (dstOffset + y * dstW + x) * 4;
        for (let c = 0; c < 4; c++) {
          data[dst + c] = 0.25 * (data[i00 + c]! + data[i10 + c]! + data[i01 + c]! + data[i11 + c]!);
        }
      }
    }
    srcOffset = dstOffset;
    srcW = dstW;
    srcH = dstH;
    dstOffset += dstW * dstH;
  }
  return { data, mipCount };
}

// source: e0d9805e3 stellar-field.wgsl al_lattice
function stellarLattice(qx: number, qy: number, qz: number): number {
  const bx = Math.floor(qx), by = Math.floor(qy), bz = Math.floor(qz), fx = qx - bx, fy = qy - by, fz = qz - bz;
  const wx = fx * fx * (3 - 2 * fx), wy = fy * fy * (3 - 2 * fy), wz = fz * fz * (3 - 2 * fz), base = (bx + Math.imul(317, by) + Math.imul(65537, bz)) >>> 0;
  const at = (corner: number) => {
    let h = (base + corner) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
    return h * 2.32830644e-10 - 0.5;
  };
  const up = (corner: number) => { const low = at(corner); return low + wz * (at(corner + 65537) - low); };
  const near = up(0), far = up(317), x0 = near + wx * (up(1) - near), x1 = far + wx * (up(318) - far);
  return x0 + wy * (x1 - x0);
}

const OLD_NORM = [0.16566, 0.16458, 0.16016, 0.15561, 0.14963, 0.14116, 0.13064, 0.11854, 0.10645, 0.09656, 0.09] as const;
const YOUNG_NORM = [3.007, 2.975, 2.856, 2.603, 2.283, 1.961, 1.675, 1.443, 1.269, 1.148, 1.071, 1.028, 1.008] as const;
const between = (table: readonly number[], x: number) => { const i = Math.floor(x); return table[i]! + (x - i) * (table[i + 1]! - table[i]!); };

// source: e0d9805e3 stellar-field.wgsl al_patterns, GAMER eq. 5 and 6
function starPatterns(x: number, y: number, phase: number, shift: number, voxel: number): readonly [number, number] {
  const a = .48 * phase, ca = Math.cos(a), sa = Math.sin(a), qx = ca * x + sa * y + shift, qy = -sa * x + ca * y + shift;
  let disc = 0, young = 0;
  for (let k = 1; k <= 7; k++) {
    const fd = k / 1.15, fs = (20 + 3 * k) / 4, wd = 1 - smoothstep01(.25, 1, voxel * fd), ws = 1 - smoothstep01(.25, 1, voxel * fs);
    if (wd > 0) disc += wd * stellarLattice(qx * fd + k * 13, qy * fd + k * 13, shift * fd + k * 13) / k;
    if (ws > 0) young += ws * stellarLattice(qx * fs - k * 23, qy * fs - k * 23, shift * fs - k * 23) / k;
  }
  const inverse = between(OLD_NORM, Math.min(9.999, Math.max(0, voxel * 10))) / Math.sqrt(.0081 + disc * disc);
  const clusters = Math.max(0, 1 + young) ** 8 / between(YOUNG_NORM, Math.min(11.999, Math.max(0, voxel * 100 - 3)));
  return [1 + (inverse - 1) * .38 * (1 - smoothstep01(.25, 1, voxel)), 1 + (clusters - 1) * (1 - smoothstep01(.04, .15, voxel))];
}

const { ARM_K, ARM_MEAN } = armProfile;
const PATTERN_ROWS = 20, PATTERN_ROW = 12, TURN = 2 * Math.PI;
const LEVEL_ROWS = 255, LEVEL_TURNS = 96;

// source: e0d9805e3 stellar-field.wgsl arms, al_arms, stellar_disc_surface and al_surface, light per area of the old and of the middle-aged stars (or of the pattern of young ones)
export function discSurface(ctx: GalaxyStructureContext, pattern: Float32Array, voxel: number): (x: number, y: number) => readonly [number, number] {
  const n = pattern[8]!, m = Math.max(n, 1), mark = isAccepted(ctx.params) ? acceptedMark(ctx.params) : 0, start = .12 + pattern[12]! * (pattern[2]! - .12), shift = pattern[13]!;
  const strength = mark ? pattern[9]! - mark : 0, sharp = 1.6 / Math.max(pattern[10]!, .06), mean = m * (1 - (1 - 1 / m) ** (sharp + 1)) / (sharp + 1), many = Math.min(1, n);
  const ridgeAt = (r: number, angle: number): readonly [ridge: number, twirl: number] => {
    const u = Math.min(254.999, r * 64), i = Math.floor(u), f = u - i, row = PATTERN_ROWS + PATTERN_ROW * i;
    let ridge = 0, twirl = 0;
    for (let a = 0; a < Math.ceil(n); a++) {
      const t = pattern[row + a]! + f * (pattern[row + PATTERN_ROW + a]! - pattern[row + a]!), turns = (t - angle) / TURN + .5, off = Math.abs(turns - Math.floor(turns) - .5), fade = smoothstep01(a, a + 1, n);
      if (a === 0) twirl = t;
      ridge = Math.max(ridge, (mark ? Math.max(0, 1 - 2 * off) ** sharp : Math.exp(ARM_K * (Math.cos(TURN * Math.min(off * m, .5)) - 1))) * fade);
    }
    return [ridge, twirl];
  };
  const rises = (r: number) => smoothstep01(.7 * start, start + .22, r);
  if (mark) return (x, y) => {
    const r = Math.hypot(x, y), [ridge, twirl] = ridgeAt(r, Math.atan2(y, x)), [old, young] = starPatterns(x, y, twirl, shift, voxel);
    const surface = Math.exp(-r / SCENE_RD) * (1 + (ridge / mean - 1) * many * strength * rises(r) * .9) * old / (TURN * SCENE_RD * SCENE_RD);
    return [surface, surface * young];
  };
  const patches = discPatches(ctx), kpc = ctx.units.kpcPerUnit;
  const read = (r: number, c: number) => {
    const v = Math.min(254.999, Math.max(0, r * 64 - .5)), j = Math.floor(v), at = PATTERN_ROWS + PATTERN_ROW * j + 8 + c;
    return pattern[at]! + (v - j) * (pattern[at + PATTERN_ROW]! - pattern[at]!);
  };
  const look = (r: number, angle: number, cell: number): readonly [number, number] => {
    const [ridge] = ridgeAt(r, angle), arm = (depth: number) => Math.max(.1, 1 + (ridge / ARM_MEAN - 1) * many * depth * rises(r)), [old, middle] = patches(r, angle, cell * kpc);
    return [arm(read(r, 2)) * old, arm(read(r, 3)) * middle];
  };
  // source: cloud/galaxy-real stellar-disc.ts, arms and patches move the light of a ring and add none
  const levels = Array.from({ length: LEVEL_ROWS + 1 }, (_, i) => {
    let old = 0, middle = 0;
    for (let j = 0; j < LEVEL_TURNS; j++) { const [a, b] = look(Math.max(i, .5) / 64, TURN * (j + .5) / LEVEL_TURNS, 0); old += a; middle += b; }
    return [LEVEL_TURNS / old, LEVEL_TURNS / middle] as const;
  });
  return (x, y) => {
    const r = Math.hypot(x, y), falls = Math.exp(-r / SCENE_RD), [old, middle] = look(r, Math.atan2(y, x), voxel), u = Math.min(LEVEL_ROWS - .001, r * 64), i = Math.floor(u);
    const level = (c: 0 | 1) => levels[i]![c] + (u - i) * (levels[i + 1]![c] - levels[i]![c]);
    return [falls * read(r, 0) * old * level(0), falls * read(r, 1) * middle * level(1)];
  };
}

function inFours(texels: Float32Array, size: number): Float32Array {
  const side = size >> 1, out = new Float32Array(4 * side * side);
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) for (let c = 0; c < 4; c++) out[4 * ((i >> 1) * side + (j >> 1)) + c]! += .25 * texels[4 * (i * size + j) + c]!;
  return out;
}

export interface StarMaps { readonly light: Float32Array; readonly tall: Float32Array; readonly knots?: Float32Array }

// source: e0d9805e3 stellar-source.wgsl star_map, uneven-gpu.ts withUneven and young-map.ts youngFace: old stars, knots, skirt, middle-aged stars; then where the young ones stand in their layer
export function buildStarMaps(ctx: GalaxyStructureContext, pattern: Float32Array, size: number, half: number, tallSize = size): StarMaps {
  const light = new Float32Array(4 * size * size), texel = 2 * half / size, surface = discSurface(ctx, pattern, texel), { uneven } = ctx;
  for (let iy = 0, o = 0; iy < size; iy++) {
    const y = (iy + .5) * texel - half;
    for (let ix = 0; ix < size; ix++, o += 4) {
      const x = (ix + .5) * texel - half, own = uneven && unevenAt(uneven, x, y);
      const [old, middle] = own ? surface(x - own.shift[0], y - own.shift[1]) : surface(x, y), share = own ? own.stars : 1;
      light[o] = old * share;
      light[o + 3] = middle * share;
    }
  }
  const young = groupsPlaced(ctx.params) ? youngGroups(ctx) : undefined;
  if (!young) return { light, tall: new Float32Array(4 * tallSize * tallSize) };
  const rows = uneven ? unevenYoung(uneven, young.parts) : young.parts, face = youngFace(rows, size, half, young.stand);
  for (let i = 0; i < size * size; i++) { light[4 * i + 1] = face.light[2 * i]!; light[4 * i + 2] = face.light[2 * i + 1]!; }
  return { light, tall: tallSize === size ? face.tall : inFours(face.tall, size), knots: isAccepted(ctx.params) ? undefined : knotRows(rows, young.stars) };
}

function knotRows(rows: Float32Array, stars: Float32Array): Float32Array {
  const out: number[] = [];
  for (let i = 0; i < rows.length / 5; i++) if (rows[5 * i + 3]! > 0) out.push(rows[5 * i]!, rows[5 * i + 1]!, stars[2 * i + 1]!, rows[5 * i + 2]!, rows[5 * i + 3]!);
  return Float32Array.from(out);
}

export function buildLayerMap(ctx: GalaxyStructureContext, size: number, half: number): Float32Array {
  const step = (2 * half) / size;
  return starLayers(ctx, size * size, i => [((i % size) + 0.5) * step - half, (Math.floor(i / size) + 0.5) * step - half]);
}

// source: e0d9805e3 uneven-gpu.ts UNEVEN_GAS_WGSL, the gas of an uneven disc: read as far from its own centre as the place is, times the table; every ring keeps its gas
export function unevenGas(gas: GasMaps, t: UnevenTable, side: number): GasMaps {
  const read = (at: number) => gas.params[at]!, rMin = read(GasParams.float('geom', 'rMin')), lnSpan = read(GasParams.float('geom', 'lnSpan')), profile = GasParams.float('profile');
  const map = new Float32Array(gas.map.length), aux = new Float32Array(gas.aux.length), was = new Float64Array(8), now = new Float64Array(8), at = new Float64Array(8);
  const radius = (row: number) => rMin * Math.exp(lnSpan * (row + .5) / side), turn = (row: number) => {
    const x = Math.min(Math.max((row + .5) / side * GAS_TABLE - .5, 0), GAS_TABLE - 1), i = Math.min(Math.floor(x), GAS_TABLE - 2);
    return read(profile + 8 * i + 3) + (x - i) * (read(profile + 8 * (i + 1) + 3) - read(profile + 8 * i + 3));
  };
  const turns = Float64Array.from({ length: side }, (_, row) => turn(row));
  const load = (row: number, phi: number, weight: number) => {
    const place = (phi - turns[row]!) / TURN, v = (place - Math.floor(place)) * side - .5, j = Math.floor(v), f = v - j, a = 4 * (row * side + (j + side) % side), b = 4 * (row * side + (j + 1) % side);
    for (let c = 0; c < 4; c++) {
      at[c]! += weight * (gas.map[a + c]! * (1 - f) + gas.map[b + c]! * f);
      at[4 + c]! += weight * (gas.aux[a + c]! * (1 - f) + gas.aux[b + c]! * f);
    }
  };
  for (let row = 0; row < side; row++) {
    const r = radius(row);
    was.fill(0); now.fill(0);
    for (let j = 0; j < side; j++) {
      const phi = TURN * (j + .5) / side + turns[row]!, x = r * Math.cos(phi), y = r * Math.sin(phi), own = unevenAt(t, x, y), qx = x - own.shift[0], qy = y - own.shift[1], o = 4 * (row * side + j);
      const u = Math.min(side - 1.001, Math.max(0, Math.log(Math.max(Math.hypot(qx, qy), 1e-9) / radius(0)) / lnSpan * side)), i = Math.floor(u), angle = Math.atan2(qy, qx);
      at.fill(0);
      load(i, angle, 1 - (u - i));
      load(i + 1, angle, u - i);
      for (let c = 0; c < 4; c++) map[o + c] = at[c]! * own.gas;
      aux.set([at[4]! + own.height, at[5]! * (1 + (own.births - 1) * .5), at[6]! * own.births, at[7]! * own.gas], o);
      for (let c = 0; c < 4; c++) { was[c]! += gas.map[o + c]!; was[4 + c]! += gas.aux[o + c]!; now[c]! += map[o + c]!; now[4 + c]! += aux[o + c]!; }
    }
    for (let j = 0; j < side; j++) for (let c = 0; c < 8; c++) {
      const o = 4 * (row * side + j) + c % 4, whole = c < 4 ? map : aux;
      if (c !== 4) whole[o]! *= now[c]! > 1e-30 ? Math.min(2, was[c]! / now[c]!) : 1;
    }
  }
  return { ...gas, map, aux };
}

export const CLOUD_FLOATS = 16;
const CLOUD_REACH = Math.sqrt(30);

export interface GalaxyClouds {
  readonly rows: Float32Array;
  readonly halves: Float32Array;
}

// source: good-march vt-prims, each cloud is a mass, a centre and three axes with their widths. Its screen ends at 30 variances.
export function cloudRows(gasMaps: GasMaps): GalaxyClouds {
  const rows: number[] = [], halves: number[] = [];
  for (let o = 0; o + 4 * CLOUD_ROWS <= gasMaps.clouds.length; o += 4 * CLOUD_ROWS) {
    const cloud = gasMaps.clouds.subarray(o, o + CLOUD_FLOATS);
    if (!(cloud[3]! > 0)) continue;
    const widths = [7, 11, 15].map(i => Math.max(cloud[i]!, 1e-5));
    rows.push(...cloud.subarray(0, 7), widths[0]!, ...cloud.subarray(8, 11), widths[1]!, ...cloud.subarray(12, 15), widths[2]!);
    for (let axis = 0; axis < 3; axis++) {
      halves.push(CLOUD_REACH * Math.hypot(...widths.map((width, k) => width * cloud[4 + 4 * k + axis]!)));
    }
  }
  return { rows: Float32Array.from(rows), halves: Float32Array.from(halves) };
}
