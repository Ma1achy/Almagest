// #import ../../../shaders/phase.wgsl
// #import ../../march/noise.wgsl

// rows of GALAXY_HEAD: written by tools/build/rows/write.mjs, do not edit
const GALAXY_HEAD_ROWS: u32 = 233u;
const GALAXY_HEAD_PLACE: u32 = 0u;  // radiusLimit, halfZ, dustOn
const GALAXY_HEAD_GAS_GEOM: u32 = 1u;  // rMin, lnSpan, nR, nPhi
const GALAXY_HEAD_GAS_MISC: u32 = 2u;  // liftedHeight, digHeight, dustRise, clouds
const GALAXY_HEAD_MAPS: u32 = 3u;  // gasMap, gasAux, starMap, layerMap
const GALAXY_HEAD_MAP_SIZES: u32 = 4u;  // gasMips, starSize, starMips, layerSize
const GALAXY_HEAD_STAR_MAPS: u32 = 5u;  // tall, tallSize, tallMips
const GALAXY_HEAD_MAP_EXTENTS: u32 = 6u;  // starHalf, layerHalf, calmBase, calmLoss
const GALAXY_HEAD_PARTS: u32 = 7u;  // threads, clouds, groups
const GALAXY_HEAD_HALO_EXT: u32 = 8u;  // haloMass, haloRadius, haloPlaneZ
const GALAXY_HEAD_HALO_DUST: u32 = 9u;  // haloHeight, haloExtentZ, haloStrength, haloFreq
const GALAXY_HEAD_BUBBLE0: u32 = 10u;  // cx, cy, cz, radius
const GALAXY_HEAD_BUBBLE1: u32 = 11u;  // north, south, shell, on
const GALAXY_HEAD_SOLAR0: u32 = 12u;  // ampH2, ampCold, ampWarm, ampLifted
const GALAXY_HEAD_SOLAR1: u32 = 13u;  // planeZ, hH2, hCold, hWarm
const GALAXY_HEAD_SOLAR2: u32 = 14u;  // wallScale, blendRadius, winding, shearMaxR
const GALAXY_HEAD_GAMER_SCALE: u32 = 15u;  // topPeriod, ratio, shear, vertical
const GALAXY_HEAD_GAMER_SHAPE: u32 = 16u;  // strengthOn, coreRadius, driveFull, driveSmall
const GALAXY_HEAD_GAMER_PHASE: u32 = 17u;  // phaseX, phaseY, phaseZ, hand
const GALAXY_HEAD_GAMER_AMP: u32 = 18u;  // 4 rows
const GALAXY_HEAD_GAMER_META: u32 = 22u;  // alpha, octaveRms, decay, filamentBands
const GALAXY_HEAD_SHEAR_TURN: u32 = 23u;  // 4 rows
const GALAXY_HEAD_STELLAR_BAR: u32 = 27u;  // cosBar, sinBar, barLen, barMinor
const GALAXY_HEAD_STELLAR_BULGE: u32 = 28u;  // bulgeRe, bulgeFlat, sersicN, bpPseudobulge
const GALAXY_HEAD_STELLAR_DISC: u32 = 29u;  // height, barEnds
const GALAXY_HEAD_BULGE_FIT: u32 = 30u;  // bn, slope, norm, floorNorm
const GALAXY_HEAD_HALO_GEOM: u32 = 31u;  // haloRe, haloFlat, haloN
const GALAXY_HEAD_HALO_FIT: u32 = 32u;  // bn, slope, norm, floorNorm
const GALAXY_HEAD_GROUPS: u32 = 33u;  // 8 rows
const GALAXY_HEAD_GAS_ROWS: u32 = 41u;  // 128 rows
const GALAXY_HEAD_STAR_PEAKS: u32 = 169u;  // 32 rows
const GALAXY_HEAD_GAS_PEAKS: u32 = 201u;  // 32 rows
// end of the rows of GALAXY_HEAD
// rows of GALAXY_COLOUR: written by tools/build/rows/write.mjs, do not edit
const GALAXY_COLOUR_ROWS: u32 = 239u;
const GALAXY_COLOUR_EXTINCTION: u32 = 0u;  // r, g, b, most
const GALAXY_COLOUR_ALBEDO: u32 = 1u;  // r, g, b, scattered
const GALAXY_COLOUR_PHASE: u32 = 2u;  // r, g, b, qPah
const GALAXY_COLOUR_WARM: u32 = 3u;  // absBolOverV, fluxScale, on
const GALAXY_COLOUR_POPULATIONS: u32 = 4u;  // 8 rows
const GALAXY_COLOUR_HII: u32 = 12u;  // r, g, b
const GALAXY_COLOUR_DIG: u32 = 13u;  // r, g, b
const GALAXY_COLOUR_GROUPS: u32 = 14u;  // 8 rows
const GALAXY_COLOUR_DUST_IR: u32 = 22u;  // 64 rows
const GALAXY_COLOUR_ESCAPE: u32 = 86u;  // r, g, b, known
const GALAXY_COLOUR_MEASURED: u32 = 87u;  // r, g, b
const GALAXY_COLOUR_ESCAPE_PARTS: u32 = 88u;  // 128 rows
const GALAXY_COLOUR_LIT: u32 = 216u;  // known, peakR, peakG, peakB
const GALAXY_COLOUR_GRAIN_OLD: u32 = 217u;  // r, g, b
const GALAXY_COLOUR_GRAIN_YOUNG: u32 = 218u;  // r, g, b
const GALAXY_COLOUR_AGES: u32 = 219u;  // 4 rows
const GALAXY_COLOUR_AGE_SHARES: u32 = 223u;  // 16 rows
// end of the rows of GALAXY_COLOUR

const GAL_PI: f32 = 3.14159265;
const GAL_TWO_PI: f32 = 6.283185307;
const GAL_SECH2_CONV: f32 = 1.4426950;

fn galHead(base: u32, row: u32) -> vec4f { return volume_store[base + row]; }
fn galHeadU(base: u32, row: u32) -> vec4u { return bitcast<vec4u>(volume_store[base + row]); }

fn galLutScalar(vec4Start: u32, index: u32) -> f32 {
  return volume_store[vec4Start + (index >> 2u)][index & 3u];
}
// source: sum of the levels before one, for a square map whose side is a power of two.
fn galMipOffset(side: u32, level: u32) -> vec2u {
  let w = side >> level;
  return vec2u((4u * (side * side - w * w)) / 3u, w);
}

// source: IEEE 754 half floats, as the maps of the old program were kept; two texels a row.
fn galTexel(map: u32, texel: u32) -> vec4f {
  let row = bitcast<vec4u>(volume_store[map + (texel >> 1u)]);
  let pair = select(row.xy, row.zw, (texel & 1u) == 1u);
  return vec4f(unpack2x16float(pair.x), unpack2x16float(pair.y));
}

fn galSampleLevel(map: u32, first: u32, side: u32, uv: vec2f, wrapX: bool) -> vec4f {
  let size = f32(side);
  let x = select(clamp(uv.x * size - 0.5, 0.0, size - 1.0), uv.x * size - 0.5, wrapX);
  let y = clamp(uv.y * size - 0.5, 0.0, size - 1.0);
  let ix = i32(floor(x));
  let y0 = u32(y);
  let n = i32(side);
  let x0 = u32(((ix % n) + n) % n);
  let x1 = select(min(x0 + 1u, side - 1u), (x0 + 1u) % side, wrapX);
  let y1 = min(y0 + 1u, side - 1u);
  let row0 = first + y0 * side;
  let row1 = first + y1 * side;
  let fx = x - f32(ix);
  return mix(mix(galTexel(map, row0 + x0), galTexel(map, row0 + x1), fx), mix(galTexel(map, row1 + x0), galTexel(map, row1 + x1), fx), y - f32(y0));
}

fn galSampleMip(mapBase: u32, side: u32, mips: u32, uv: vec2f, lod: f32, wrapX: bool) -> vec4f {
  let cl = clamp(lod, 0.0, f32(mips - 1u));
  let l0 = u32(cl);
  let f = cl - f32(l0);
  let m0 = galMipOffset(side, l0);
  let a = galSampleLevel(mapBase, m0.x, m0.y, uv, wrapX);
  if (f <= 1e-4) { return a; }
  let m1 = galMipOffset(side, l0 + 1u);
  return mix(a, galSampleLevel(mapBase, m1.x, m1.y, uv, wrapX), f);
}
